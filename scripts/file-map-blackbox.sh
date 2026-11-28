#!/usr/bin/env bash
# Black-box checks for `reasonix map` (no GLM network call).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
TMP="$(mktemp -d)"
LOG="$(mktemp -d)"
trap 'rm -rf "$TMP" "$LOG"' EXIT
MAP="$TMP/.map"
export REASONIX_FILE_MAP_DIR="$MAP"

mkdir -p "$TMP/src/ui"
printf 'export function GlmPanel() {\n  return <div>GLM</div>;\n}\n' > "$TMP/src/ui/glm-panel.tsx"
printf 'export function Button() {\n  return <button />;\n}\n' > "$TMP/src/ui/button.tsx"
printf '# 验收文档\n' > "$TMP/README.md"
printf 'SECRET=1\n' > "$TMP/.env"
mkdir -p "$TMP/node_modules/x"
printf 'ignored\n' > "$TMP/node_modules/x/a.js"

run() {
  if [[ -x "$ROOT/dist/cli/index.js" ]]; then
    node "$ROOT/dist/cli/index.js" map "$@"
  else
    node "$ROOT/node_modules/.bin/tsx" "$ROOT/src/cli/index.ts" map "$@"
  fi
}

echo "== scan =="
run scan --root "$TMP" | tee "$LOG/scan.txt"
grep -q 'files=4' "$LOG/scan.txt"

echo "== find symbol =="
run find "GlmPanel" --root "$TMP" | tee "$LOG/find.txt"
grep -q 'src/ui/glm-panel.tsx' "$LOG/find.txt"

echo "== find Chinese concept =="
run find "button 在哪" --root "$TMP" | tee "$LOG/find-cn.txt"
grep -q 'src/ui/button.tsx' "$LOG/find-cn.txt"

echo "== update with zero GLM budget =="
run update --root "$TMP" --max-glm 0 | tee "$LOG/update0.txt"
grep -q 'summarized=0' "$LOG/update0.txt"

echo "== touch only: no re-summary =="
touch "$TMP/src/ui/button.tsx"
run scan --root "$TMP" | tee "$LOG/scan2.txt"
grep -q 'modified=0' "$LOG/scan2.txt"

echo "== change one file =="
printf 'export function GlmPanelV2() {\n  return <div>GLM2</div>;\n}\n' > "$TMP/src/ui/glm-panel.tsx"
run scan --root "$TMP" | tee "$LOG/scan3.txt"
grep -q 'modified=1' "$LOG/scan3.txt"

echo "== status =="
run status --root "$TMP" | tee "$LOG/status.txt"
grep -q 'exists=true' "$LOG/status.txt"

echo "== secret is marked, not summarized =="
grep -q '"role":"secret"' "$MAP/entries.jsonl"
if grep -q 'SECRET=1' "$MAP/entries.jsonl"; then
  echo "FAIL: .env content leaked into map" >&2
  exit 1
fi

echo "FILE-MAP BLACKBOX PASS"
