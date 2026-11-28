/** `code_nav` — LSP-backed definition / references / hover, bounded so it costs less than reading files. */

import { existsSync } from "node:fs";
import { isAbsolute, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { clientFor, resolveServer } from "../lsp/client.js";
import type { ToolRegistry } from "../tools.js";

const MAX_LOCATIONS = 100;
const MAX_CHARS = 16_000;

const DESCRIPTION =
  "Exact code navigation through the project's language server: `definition`, `references`, or `hover`. Returns path:line:column (1-based) lines, grouped per file, capped at 100 locations / 16k chars. Cheaper and more precise than grepping + reading whole files when you need a symbol's definition or every call site — prefer it for refactors. Text search still wins for plain strings.";

export interface LspToolOpts {
  rootDir: string;
}

function resolvePath(rootDir: string, path: string): string {
  return resolve(rootDir, path);
}

export function registerLspTools(registry: ToolRegistry, opts: LspToolOpts): void {
  const { rootDir } = opts;

  registry.register({
    name: "code_nav",
    description: DESCRIPTION,
    readOnly: true,
    parallelSafe: false,
    stormExempt: true,
    parameters: {
      type: "object",
      properties: {
        operation: {
          type: "string",
          enum: ["definition", "references", "hover"],
          description:
            "definition = where the symbol is declared; references = every use (declaration included); hover = type/doc text.",
        },
        file_path: {
          type: "string",
          description: "File containing the cursor (relative to project root or absolute).",
        },
        line: { type: "number", description: "1-based line of the symbol." },
        character: { type: "number", description: "1-based UTF-16 column of the symbol." },
      },
      required: ["operation", "file_path", "line", "character"],
    },
    fn: async (args: { operation: string; file_path: string; line: number; character: number }) => {
      const file = resolvePath(rootDir, args.file_path);
      if (!existsSync(file)) return JSON.stringify({ error: `file not found: ${args.file_path}` });
      const spec = resolveServer(file);
      if ("error" in spec) return JSON.stringify({ error: spec.error });
      const line = Number(args.line);
      const character = Number(args.character);
      if (!Number.isFinite(line) || line < 1 || !Number.isFinite(character) || character < 1) {
        return JSON.stringify({ error: "line and character are 1-based positive integers" });
      }
      const client = clientFor(rootDir, spec);
      const nav = { file, line: line - 1, character: character - 1 };
      try {
        if (args.operation === "hover") {
          const text = await client.hover(nav);
          return JSON.stringify({ file: rel(rootDir, file), hover: text ?? null });
        }
        const locations =
          args.operation === "references"
            ? await client.findReferences(nav)
            : await client.goToDefinition(nav);
        return JSON.stringify(renderLocations(rootDir, locations));
      } catch (err) {
        return JSON.stringify({ error: (err as Error).message });
      }
    },
  });
}

function rel(rootDir: string, abs: string): string {
  const relPath = relative(rootDir, abs);
  const out = relPath.startsWith("..") || isAbsolute(relPath) ? abs : relPath;
  // 输出统一用 `/`，Windows 的 `\` 在多平台上难以比较和展示。
  return sep === "/" ? out : out.split(sep).join("/");
}

function renderLocations(
  rootDir: string,
  locations: ReadonlyArray<{
    uri: string;
    range: { start: { line: number; character: number } };
  }>,
): { count: number; truncated: boolean; files: Array<{ path: string; hits: string[] }> } {
  const byFile = new Map<string, string[]>();
  let rendered = 0;
  let truncated = false;
  for (const loc of locations) {
    if (rendered >= MAX_LOCATIONS) {
      truncated = true;
      break;
    }
    let abs: string;
    try {
      abs = fileURLToPath(loc.uri);
    } catch {
      // 非标准 URI 才退回手工剥离，避免 `file:///C:/…` 在 Windows 下拼出畸形路径。
      abs = decodeURIComponent(loc.uri.replace(/^file:\/\//, ""));
    }
    const path = rel(rootDir, abs);
    const hit = `${loc.range.start.line + 1}:${loc.range.start.character + 1}`;
    const list = byFile.get(path) ?? [];
    list.push(hit);
    byFile.set(path, list);
    rendered += 1;
  }
  const files: Array<{ path: string; hits: string[] }> = [];
  let chars = 0;
  for (const [path, hits] of byFile) {
    const block = { path, hits };
    const size = path.length + hits.join(",").length;
    if (chars + size > MAX_CHARS) {
      truncated = true;
      break;
    }
    chars += size;
    files.push(block);
  }
  return { count: rendered, truncated, files };
}
