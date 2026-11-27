#!/usr/bin/env bash
# Smoke test for Reasonix 0.53.1-vision.6 — no model call, no real API key.
set -euo pipefail
cd "$(dirname "$0")/.."

echo "== 1. version =="
VERSION=$(node -p "require('./package.json').version")
echo "version: $VERSION"
test "$VERSION" = "0.53.1-vision.6"

echo "== 2a. build backend =="
npx tsup >/dev/null

echo "== 2b. build dashboard =="
npm --prefix dashboard run build >/dev/null

echo "== 2. typecheck (backend + dashboard) =="
npx tsc --noEmit
npx tsc --noEmit -p dashboard

echo "== 3. build dashboard =="
test -f dashboard/dist/app.js
grep -q "功能中心" dashboard/dist/app.js
test -f dashboard/dist/app.css
echo "dashboard assets: $(du -h dashboard/dist/app.js | cut -f1) app.js"

echo "== 4. backend entrypoint =="
node dist/cli/index.js --version

echo "== 5. slash RPC ready (no model call) =="
python3 - <<'PY'
import json, os, subprocess, tempfile, time, queue, threading
from pathlib import Path
root=Path.cwd(); cli=root/'dist/cli/index.js'
home=tempfile.mkdtemp(prefix='rx-smoke-'); (Path(home)/'.reasonix').mkdir()
(Path(home)/'.reasonix/config.json').write_text('{"apiKey":"sk-smoke-not-real"}')
p=subprocess.Popen(['node',str(cli),'desktop','--dir',str(root)],stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,text=True,bufsize=1,env={**os.environ,'HOME':home})
q=queue.Queue()
threading.Thread(target=lambda:[q.put(l) for l in p.stdout],daemon=True).start()
deadline=time.time()+20; ready=False
while time.time()<deadline:
    try: ev=json.loads(q.get(timeout=.5))
    except queue.Empty: continue
    if ev.get('type')=='$ready': ready=True; break
assert ready, 'sidecar not ready'
p.stdin.write(json.dumps({'cmd':'slash','command':'status','nonce':1})+'\n'); p.stdin.flush()
while True:
    ev=json.loads(q.get(timeout=15))
    if ev.get('nonce')==1:
        assert ev['type']=='$slash_result' and ev['ok'], ev
        assert '$¥' not in ev['text'], ev['text']
        print('slash/status OK, no double currency symbol')
        break
p.stdin.close(); p.wait(timeout=8)
PY

echo "== 6. button black-box round 1 =="
python3 scripts/panel-blackbox.py

echo "== 7. button black-box round 2 =="
python3 scripts/panel-blackbox.py

echo "SMOKE PASS ($VERSION)"
