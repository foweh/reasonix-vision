import { cpus, homedir, loadavg } from "node:os";
import { resolve } from "node:path";
import { formatHits } from "../../glm/file-map-query.js";
import { FileMapService } from "../../glm/file-map-service.js";

export interface MapCommandOptions {
  action: string;
  query?: string;
  root?: string;
  maxGlm?: number;
  maxFiles?: number;
  limit?: number;
  global?: boolean;
  idle?: boolean;
}

function rootOf(opts: MapCommandOptions): string {
  const raw = opts.root?.trim();
  if (!raw) return process.cwd();
  if (raw === "~") return homedir();
  if (raw.startsWith("~/")) return resolve(homedir(), raw.slice(2));
  return resolve(raw);
}

export function canRunIdle(): boolean {
  const count = Math.max(1, cpus().length);
  return (loadavg()[0] ?? 0) / count <= 0.3;
}

export async function mapCommand(opts: MapCommandOptions): Promise<number> {
  const service = new FileMapService({ root: rootOf(opts), maxFiles: opts.maxFiles });
  if (opts.action === "scan") {
    const result = await service.scan();
    const s = result.stats;
    process.stdout.write(
      `files=${result.files} dirs=${result.dirs} added=${s.added} modified=${s.modified} ` +
        `unchanged=${s.unchanged} removed=${s.removed} skipped=${result.skipped}\n`,
    );
    return 0;
  }
  if (opts.action === "update") {
    if (opts.idle && !canRunIdle()) {
      process.stdout.write("idle=skip load>30%\n");
      return 0;
    }
    const result = await service.update({ maxGlm: opts.maxGlm });
    process.stdout.write(
      `files=${result.total} added=${result.added} modified=${result.modified} ` +
        `summarized=${result.summarized} pending=${result.pending} glmCalls=${result.glmCalls}` +
        `${result.locked ? " locked=1" : ""}\n`,
    );
    for (const error of result.errors) process.stderr.write(`error: ${error}\n`);
    return result.errors.length > 0 ? 1 : 0;
  }
  if (opts.action === "find") {
    const query = opts.query?.trim();
    if (!query) {
      process.stderr.write('usage: reasonix map find "<query>" [--root <dir>] [--limit 5]\n');
      return 2;
    }
    const status = await service.status();
    if (!status.exists) {
      process.stderr.write("No file map yet. Run `reasonix map scan --root <dir>` first.\n");
      return 1;
    }
    const hits = await service.find(query, opts.limit ?? 5, opts.global ? "/" : service.root);
    process.stdout.write(`${formatHits(query, hits)}\n`);
    return hits.length > 0 ? 0 : 1;
  }
  if (opts.action === "status") {
    const status = await service.status();
    process.stdout.write(
      `root=${status.root}\nmapDir=${status.mapDir}\nexists=${status.exists} files=${status.files} ` +
        `dirs=${status.dirs} pending=${status.pending} stale=${status.stale} ` +
        `glmCalls=${status.glmCalls}/${status.glmBudget} lastScanAt=${status.lastScanAt}` +
        `${status.lastError ? ` lastError=${status.lastError}` : ""}\n`,
    );
    return status.exists ? 0 : 1;
  }
  process.stderr.write("usage: reasonix map <scan|update|find|status> ...\n");
  return 2;
}
