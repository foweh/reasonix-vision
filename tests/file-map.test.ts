import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { formatHits, queryMap, queryTerms } from "../src/glm/file-map-query.js";
import { extractSymbols, scanTree } from "../src/glm/file-map-scanner.js";
import { FileMapService } from "../src/glm/file-map-service.js";
import { FileMapStore } from "../src/glm/file-map-store.js";
import { registerFileMapTool } from "../src/glm/file-map-tool.js";
import type {
  FileMapEntry,
  FileSummarizer,
  SummarizeInput,
  SummarizeResult,
} from "../src/glm/file-map-types.js";
import { ToolRegistry } from "../src/tools.js";

const tempDirs: string[] = [];

async function tempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "reasonix-file-map-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  for (const dir of tempDirs) await rm(dir, { recursive: true, force: true }).catch(() => {});
  tempDirs.length = 0;
});

function fakeSummarizer(calls: { count: number }, available = true): FileSummarizer {
  return {
    model: "fake-glm",
    available,
    summarizeMany: async (inputs: readonly SummarizeInput[]) => {
      calls.count += 1;
      return inputs.map(
        (input): SummarizeResult => ({
          summary: `GLM:${input.rel}`,
          role: input.role,
          symbols: [],
        }),
      );
    },
  };
}

function entry(partial: Partial<FileMapEntry> & Pick<FileMapEntry, "path" | "rel">): FileMapEntry {
  return {
    v: 1,
    root: "/tmp/root",
    kind: "file",
    ext: ".ts",
    size: 10,
    mtimeMs: 1,
    hash: "sha256:x",
    hashKind: "full",
    role: "source",
    summary: "源码",
    symbols: [],
    status: "ok",
    model: "local",
    updatedAt: "2026-11-28T00:00:00.000Z",
    ...partial,
  };
}

describe("file map scanner", () => {
  it("扫描文件/目录，排除 node_modules，secret 不读内容", async () => {
    const root = await tempDir();
    await mkdir(join(root, "src", "ui"), { recursive: true });
    await mkdir(join(root, "node_modules", "x"), { recursive: true });
    await writeFile(join(root, "src", "ui", "glm-panel.tsx"), "export function GlmPanel() {}\n");
    await writeFile(join(root, ".env"), "SECRET=1\n");
    await writeFile(join(root, "node_modules", "x", "a.js"), "export const x = 1;\n");
    const result = await scanTree(root);
    expect(result.entries.some((e) => e.rel === "src/ui/glm-panel.tsx")).toBe(true);
    expect(result.entries.some((e) => e.rel.includes("node_modules"))).toBe(false);
    const secret = result.entries.find((e) => e.rel === ".env");
    expect(secret?.role).toBe("secret");
    expect(secret?.status).toBe("skipped");
    expect(secret?.hash).toBe("");
  });

  it("不跟随符号链接", async () => {
    const root = await tempDir();
    await writeFile(join(root, "real.txt"), "hello\n");
    await symlink(join(root, "real.txt"), join(root, "link.txt")).catch(() => {});
    const result = await scanTree(root);
    expect(result.entries.some((e) => e.rel === "link.txt")).toBe(false);
  });

  it("抽取常见符号名", () => {
    expect(
      extractSymbols("export function GlmPanel() {}\nclass A {}\nconst b = () => 1;"),
    ).toContain("GlmPanel");
    expect(extractSymbols("def load(path):\n  pass\n")).toContain("load");
  });

  it("大文件走采样 hash，二进制只记元数据", async () => {
    const root = await tempDir();
    await writeFile(join(root, "big.bin"), Buffer.alloc(2 * 1024 * 1024));
    await writeFile(join(root, "pic.png"), "not-a-real-png");
    const result = await scanTree(root);
    const big = result.entries.find((e) => e.rel === "big.bin");
    expect(big?.hashKind).toBe("sampled");
    const pic = result.entries.find((e) => e.rel === "pic.png");
    expect(pic?.status).toBe("skipped");
    expect(pic?.summary).toContain("媒体文件");
  });
});

describe("file map query", () => {
  const entries = [
    entry({
      path: "/tmp/root/src/ui/glm-panel.tsx",
      rel: "src/ui/glm-panel.tsx",
      symbols: ["GlmPanel"],
    }),
    entry({
      path: "/tmp/root/src/ui/button.tsx",
      rel: "src/ui/button.tsx",
      summary: "按钮组件",
      symbols: ["Button"],
    }),
    entry({ path: "/tmp/root/.env", rel: ".env", role: "secret", status: "skipped" }),
  ];

  it("精确符号优先", () => {
    const hits = queryMap(entries, "GlmPanel", 3);
    expect(hits[0]?.entry.rel).toBe("src/ui/glm-panel.tsx");
  });

  it("中文概念命中摘要/路径，且过滤 secret", () => {
    const hits = queryMap(entries, "按钮 在哪", 3);
    expect(hits[0]?.entry.rel).toBe("src/ui/button.tsx");
    expect(hits.every((h) => h.entry.role !== "secret")).toBe(true);
  });

  it("中文双字切词", () => {
    expect(queryTerms("面板在哪")).toContain("面板");
    expect(formatHits("nothing", [])).toContain("未命中");
  });
});

describe("file map service", () => {
  it("scan 后可按 root 查询，update 用 mock GLM 批量摘要", async () => {
    const root = await tempDir();
    const mapDir = join(root, ".map");
    await mkdir(join(root, "src"), { recursive: true });
    await writeFile(join(root, "src", "glm-panel.tsx"), "export function GlmPanel() {}\n");
    await writeFile(join(root, "README.md"), "# 文件地图\n");
    const calls = { count: 0 };
    const service = new FileMapService({
      root,
      store: new FileMapStore(mapDir),
      summarizer: fakeSummarizer(calls),
    });
    const scan = await service.scan();
    expect(scan.files).toBe(2);
    expect(await service.find("GlmPanel")).toHaveLength(1);
    const update = await service.update();
    expect(update.locked).toBe(false);
    expect(update.summarized).toBe(2);
    expect(calls.count).toBe(1);
    const entries = await new FileMapStore(mapDir).loadEntries();
    expect(entries.find((e) => e.rel === "src/glm-panel.tsx")?.summary).toBe(
      "GLM:src/glm-panel.tsx",
    );
    expect(entries.find((e) => e.rel === "README.md")?.status).toBe("ok");
  });

  it("预算为 0 时不调 GLM；未变文件不重复调", async () => {
    const root = await tempDir();
    const mapDir = join(root, ".map");
    await writeFile(join(root, "a.ts"), "export function A() {}\n");
    const calls = { count: 0 };
    const service = new FileMapService({
      root,
      store: new FileMapStore(mapDir),
      summarizer: fakeSummarizer(calls),
    });
    await service.scan();
    const first = await service.update({ maxGlm: 0 });
    expect(first.summarized).toBe(0);
    expect(calls.count).toBe(0);
    const second = await service.update();
    expect(second.summarized).toBe(1);
    expect(calls.count).toBe(1);
    const third = await service.update();
    expect(third.summarized).toBe(0);
    expect(calls.count).toBe(1);
  });

  it("日预算 250 用完后同一自然日不再调 GLM", async () => {
    const root = await tempDir();
    const mapDir = join(root, ".map");
    await writeFile(join(root, "a.ts"), "export function A() {}\n");
    const calls = { count: 0 };
    const store = new FileMapStore(mapDir);
    const service = new FileMapService({ root, store, summarizer: fakeSummarizer(calls) });
    await service.scan();
    const state = await store.loadState();
    state.glmCalls = state.glmBudget;
    await store.saveState(state);
    const blocked = await service.update({ maxGlm: 1 });
    expect(blocked.summarized).toBe(0);
    expect(calls.count).toBe(0);
  });

  it("改一个文件只新增一条摘要；删除后标记 stale", async () => {
    const root = await tempDir();
    const mapDir = join(root, ".map");
    const file = join(root, "a.ts");
    await writeFile(file, "export function A() {}\n");
    const calls = { count: 0 };
    const service = new FileMapService({
      root,
      store: new FileMapStore(mapDir),
      summarizer: fakeSummarizer(calls),
    });
    await service.scan();
    await service.update();
    await writeFile(file, "export function A2() {}\n");
    const changed = await service.update();
    expect(changed.summarized).toBe(1);
    expect(calls.count).toBe(2);
    await rm(file);
    const next = await service.scan();
    expect(next.stats.removed).toBe(1);
    expect((await service.find("A2")).length).toBe(0);
  });

  it("单实例锁拒绝第二个写者", async () => {
    const dir = await tempDir();
    const first = await new FileMapStore(dir).acquireLock();
    expect(first).not.toBeNull();
    expect(await new FileMapStore(dir).acquireLock()).toBeNull();
    await first?.();
  });

  it("无 GLM key 时保留 pending，但地图仍可查询", async () => {
    const root = await tempDir();
    await writeFile(join(root, "a.ts"), "export function A() {}\n");
    const service = new FileMapService({
      root,
      store: new FileMapStore(join(root, ".map")),
      summarizer: fakeSummarizer({ count: 0 }, false),
    });
    await service.scan();
    const update = await service.update();
    expect(update.pending).toBe(1);
    expect((await service.find("A"))[0]?.entry.rel).toBe("a.ts");
  });
});

describe("file_map tool", () => {
  it("返回摘要，不返回正文/整图", async () => {
    const root = await tempDir();
    await writeFile(join(root, "glm-panel.tsx"), "export function GlmPanel() {}\n");
    const service = new FileMapService({
      root,
      store: new FileMapStore(join(root, ".map")),
      summarizer: fakeSummarizer({ count: 0 }),
    });
    await service.scan();
    await service.update();
    const registry = new ToolRegistry();
    registerFileMapTool(registry, {
      rootDir: root,
      mapDir: join(root, ".map"),
      summarizer: fakeSummarizer({ count: 0 }),
    });
    const out = await registry.dispatch("file_map", JSON.stringify({ query: "GlmPanel" }));
    expect(out).toContain("glm-panel.tsx");
    expect(out).not.toContain("export function");
  });

  it("没有地图时给扫描提示", async () => {
    const root = await tempDir();
    const registry = new ToolRegistry();
    registerFileMapTool(registry, { rootDir: root, mapDir: join(root, "missing-map") });
    const out = await registry.dispatch("file_map", JSON.stringify({ query: "x" }));
    expect(out).toContain("reasonix map scan");
  });
});
