#!/usr/bin/env python3
"""多条件找文件：关键词 + 时间 + 路径 + 后缀，输出只留命中行。

用法：
  smart_search.py "ACCESS_TOKEN" --path . --since 1d --top 5
  smart_search.py "daily budget" --path src --ext ts --since 7d
  smart_search.py "120000" --exact --top 3
"""
import argparse, os, re, sys, time

SKIP = {"node_modules", ".git", "dist", "build", ".next", "coverage", "__pycache__", ".venv", "venv", "index"}
NAME_OK = {"Dockerfile", "Makefile", ".env", ".gitignore", ".gitattributes", "LICENSE", "README"}
TEXT_EXT = {".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".py", ".go", ".rs", ".c", ".h", ".cpp", ".java", ".md", ".json", ".yaml", ".yml", ".toml", ".txt", ".sh", ".html", ".css"}
MAX_BYTES = 2 * 1024 * 1024

def parse_since(text):
    if not text:
        return None
    m = re.fullmatch(r"(\d+)([smhdw])", text.strip())
    if not m:
        raise SystemExit("--since 只支持 30m / 6h / 3d / 2w")
    return time.time() - int(m.group(1)) * {"s":1,"m":60,"h":3600,"d":86400,"w":604800}[m.group(2)]

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("keyword")
    ap.add_argument("--path", default=".")
    ap.add_argument("--since", default="")
    ap.add_argument("--top", type=int, default=5)
    ap.add_argument("--ext", default="")
    ap.add_argument("--exact", action="store_true")
    ap.add_argument("--ignore-case", action="store_true")
    ap.add_argument("--all", default="", help="同一行必须同时包含的多个词，用空格或逗号分隔")
    args = ap.parse_args()

    since = parse_since(args.since)
    exts = {e if e.startswith(".") else "." + e for e in args.ext.split(",") if e}
    flags = 0 if args.exact else re.IGNORECASE
    if args.ignore_case:
        flags = re.IGNORECASE
    pattern = re.compile(re.escape(args.keyword) if args.exact else args.keyword, flags)
    all_terms = [t for t in re.split(r"[\s,]+", args.all.strip()) if t]
    all_patterns = [re.compile(re.escape(t), flags) for t in all_terms]

    hits = []
    for root, dirs, files in os.walk(args.path):
        dirs[:] = [d for d in dirs if d not in SKIP]
        for name in files:
            ext = os.path.splitext(name)[1].lower()
            if name not in NAME_OK and (ext not in TEXT_EXT or (exts and ext not in exts)):
                continue
            full = os.path.join(root, name)
            try:
                st = os.stat(full)
                if since and st.st_mtime < since:
                    continue
                if st.st_size > MAX_BYTES:
                    continue
                with open(full, "r", encoding="utf-8", errors="ignore") as fh:
                    for no, line in enumerate(fh, 1):
                        if pattern.search(line) and all(allp.search(line) for allp in all_patterns):
                            hits.append((st.st_mtime, full, no, line.strip()[:200]))
                            break
            except OSError:
                continue

    hits.sort(key=lambda item: item[0], reverse=True)
    if not hits:
        print(f"NO_HIT keyword={args.keyword!r} since={args.since or '-'} path={args.path}")
        return 1
    for idx, (mtime, path, no, line) in enumerate(hits[: args.top], 1):
        age = (time.time() - mtime) / 3600
        print(f"{idx}. {path}:{no}  [{age:.1f}h前]  {line}")
    return 0

if __name__ == "__main__":
    sys.exit(main())
