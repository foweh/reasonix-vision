/** GLM 全盘文件地图的数据结构：路径、hash、摘要、角色一行 JSON；地图只按需查询。 */
export type FileEntryKind = "file" | "dir";
export type FileEntryStatus = "ok" | "pending" | "skipped" | "failed" | "stale";
export type FileRole =
  | "source"
  | "doc"
  | "config"
  | "data"
  | "media"
  | "binary"
  | "secret"
  | "generated"
  | "other";

export interface FileMapEntry {
  /** 固定版本号，便于以后迁移。 */
  v: 1;
  /** 扫描根目录（绝对路径，只在本机地图里出现）。 */
  root: string;
  /** 绝对路径；导出项目地图时不要写。 */
  path: string;
  /** 相对 root 的路径，统一用 `/`。 */
  rel: string;
  kind: FileEntryKind;
  /** 扩展名，带点；目录为空。 */
  ext: string;
  /** 字节数；目录为 0。 */
  size: number;
  mtimeMs: number;
  /** `sha256:...`；目录/secret 可为空。 */
  hash: string;
  hashKind: "full" | "sampled" | "none";
  role: FileRole;
  /** 一句话职责；目录写“这一层放什么”。 */
  summary: string;
  /** 代码符号名（无行号；行号用 navkeeper locate）。 */
  symbols: string[];
  status: FileEntryStatus;
  /** 摘要来源：glm-4-flash / local / manual。 */
  model: string;
  updatedAt: string;
}

export interface FileMapManifest {
  v: 1;
  roots: string[];
  excludeDirs: string[];
  createdAt: string;
  lastScanAt: string;
  fileCount: number;
  dirCount: number;
  pendingCount: number;
}

export interface FileMapState {
  date: string;
  glmCalls: number;
  glmBudget: number;
  lastRunAt: string;
  lastError: string;
  consecutiveFailures: number;
}

export interface ScanStats {
  total: number;
  added: number;
  modified: number;
  unchanged: number;
  removed: number;
  skipped: number;
}

export interface UpdateStats extends ScanStats {
  summarized: number;
  pending: number;
  glmCalls: number;
  errors: string[];
}

export interface FileMapHit {
  entry: FileMapEntry;
  score: number;
  /** 命中原因，便于模型判断可信度。 */
  why: string;
}

export interface SummarizeInput {
  path: string;
  rel: string;
  role: FileRole;
  ext: string;
  size: number;
  head: string;
}

export interface SummarizeResult {
  summary: string;
  role: FileRole;
  symbols: string[];
}

export interface FileSummarizer {
  readonly model: string;
  readonly available?: boolean;
  summarize(input: SummarizeInput, signal?: AbortSignal): Promise<SummarizeResult | null>;
  /** 可选批量；一次请求最多 5 个文件，省免费额度。 */
  summarizeMany?(
    inputs: readonly SummarizeInput[],
    signal?: AbortSignal,
  ): Promise<Array<SummarizeResult | null>>;
}
