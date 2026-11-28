import type { ToolRegistry } from "../tools.js";
import { formatHits } from "./file-map-query.js";
import { FileMapService } from "./file-map-service.js";
import { FileMapStore } from "./file-map-store.js";
import type { FileSummarizer } from "./file-map-types.js";

export interface FileMapToolOptions {
  rootDir: string;
  /** 测试注入；默认按本机 key 建 GLM 摘要器。 */
  summarizer?: FileSummarizer;
  mapDir?: string;
}

/** `file_map`：返回 top-N 路径+摘要；只读、不返回正文/整图、不自动建图。 */
export function registerFileMapTool(registry: ToolRegistry, opts: FileMapToolOptions): void {
  const service = new FileMapService({
    root: opts.rootDir,
    store: opts.mapDir ? new FileMapStore(opts.mapDir) : undefined,
    summarizer: opts.summarizer,
  });
  registry.register({
    name: "file_map",
    description:
      "Use BEFORE broad read/search when you only know what a file does or roughly where it is. Returns up to 5 path+one-line summaries from the local file map. For exact identifiers use search_content/navkeeper locate; this tool does not read file bodies and never dumps the whole map.",
    readOnly: true,
    parallelSafe: true,
    stormExempt: true,
    parameters: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description: "What you are looking for, e.g. 'GLM 面板在哪' or '改按钮的点击行为'.",
        },
        limit: {
          type: "integer",
          description: "Max hits (1..8). Default 5.",
        },
      },
      required: ["query"],
    },
    fn: async (args: { query: string; limit?: number }) => {
      const status = await service.status().catch(() => null);
      if (!status?.exists || status.files === 0) {
        return "No file map yet. Run `reasonix map scan --root <dir>` first.";
      }
      const hits = await service.find(args.query, args.limit ?? 5);
      return formatHits(args.query, hits);
    },
  });
}
