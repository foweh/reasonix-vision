#!/usr/bin/env bash
# vision.8 smoke: build, typecheck, tests, sidecar 0-token webai/GLM RPC.
set -euo pipefail
cd "$(dirname "$0")/.."

echo "== 1. version =="
VERSION=$(node -p "require('./package.json').version")
echo "version: $VERSION"
test "$VERSION" = "0.53.1-vision.9"

echo "== 2. build =="
npx tsup >/dev/null
npm --prefix dashboard run build >/dev/null
npx tsc --noEmit
npx tsc --noEmit -p dashboard
npm run lint >/dev/null

echo "== 3. dashboard assets =="
test -f dashboard/dist/app.js
grep -q "网页 AI" dashboard/dist/app.js
grep -q "外包监工" dashboard/dist/app.js
grep -q "webai-shell" dashboard/dist/app.css
grep -q "GLM 助手" dashboard/dist/app.js
echo "dashboard: $(du -h dashboard/dist/app.js | cut -f1) app.js"

echo "== 4. unit + mock E2E =="
npx vitest run tests/webai-router.test.ts tests/webai-human.test.ts tests/webai-sites.test.ts tests/webai-bridge.test.ts tests/glm-cache.test.ts tests/webai-cdp-mock.test.ts tests/auto-effort.test.ts tests/delegation-classify.test.ts tests/delegation-artifacts.test.ts tests/delegation-review.test.ts tests/delegation-service.test.ts tests/delegation-panel.test.tsx tests/delegation-commit.test.ts tests/file-map.test.ts 2>&1 | tail -8

echo "== 5. file-map blackbox =="
bash scripts/file-map-blackbox.sh | tail -2

echo "== 6. sidecar 0-token RPC =="
python3 - <<'PY'
import json, os, subprocess, tempfile, time, queue, threading
from pathlib import Path
root=Path.cwd(); cli=root/'dist/cli/index.js'
home=tempfile.mkdtemp(prefix='rx7-smoke-'); (Path(home)/'.reasonix').mkdir()
(Path(home)/'.reasonix/config.json').write_text('{"apiKey":"sk-smoke-not-real"}')
p=subprocess.Popen(['node',str(cli),'desktop','--dir',str(root)],stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,text=True,bufsize=1,env={**os.environ,'HOME':home})
q=queue.Queue(); threading.Thread(target=lambda:[q.put(l) for l in p.stdout],daemon=True).start()
deadline=time.time()+25; ready=False
while time.time()<deadline:
    try: ev=json.loads(q.get(timeout=.5))
    except queue.Empty: continue
    if ev.get('type')=='$ready': ready=True; break
assert ready, 'sidecar not ready'
for cmd,nonce in [({'cmd':'webai_status'},1),({'cmd':'glm_get'},2),({'cmd':'webai_bridge_start'},3)]:
    p.stdin.write(json.dumps(cmd)+'\n'); p.stdin.flush()
    while True:
        ev=json.loads(q.get(timeout=90))
        if cmd['cmd']=='glm_get' and ev.get('type')=='$glm_result':
            print('glm_get OK:',ev.get('raw','')[:120]); break
        if cmd['cmd']!='glm_get' and ev.get('type')=='$slash_info' and ev.get('command') in (cmd['cmd'], 'webai_bridge'):
            print(cmd['cmd'],'OK:',ev.get('text','')[:120]); break
        if ev.get('type')=='$error':
            raise AssertionError(ev)
p.stdin.close(); p.wait(timeout=8)
PY

echo "== 7. 功能中心按钮黑盒 =="
python3 scripts/panel-blackbox.py | tail -3

echo "== 8. 网页 AI / GLM 按钮黑盒 =="
python3 scripts/webai-blackbox.py | tail -3

echo "SMOKE PASS ($VERSION)"
