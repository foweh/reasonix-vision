#!/usr/bin/env python3
"""Black-box test for vision.7 网页 AI / GLM panel buttons (0 token RPC)."""
from __future__ import annotations
import json, os, queue, subprocess, tempfile, threading, time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CLI = ROOT / "dist" / "cli" / "index.js"
CASES = [
    ("webai", "status", {"cmd": "webai_status"}, "$slash_info", "webai_status"),
    ("webai", "bridge-start", {"cmd": "webai_bridge_start"}, "$slash_info", "webai_bridge"),
    ("webai", "bridge-stop", {"cmd": "webai_bridge_stop"}, "$slash_info", "webai_bridge"),
    ("webai", "use-model", {"cmd": "webai_use_model", "site": "doubao"}, "$slash_info", "webai_use_model"),
    ("glm", "get-config", {"cmd": "glm_get"}, "$glm_result", None),
    ("glm", "find-docs", {"cmd": "glm_find_docs", "query": "token 账本"}, "$glm_result", None),
    ("glm", "file-map", {"cmd": "glm_file_map"}, "$glm_result", None),
    ("glm", "cache-clear", {"cmd": "glm_cache_clear"}, "$glm_result", None),
    ("glm", "save-config", {"cmd": "glm_config_save", "apiKey": "test-not-real"}, "$glm_result", None),
]

def main() -> int:
    if not CLI.exists():
        print("missing build; run npx tsup")
        return 1
    home = tempfile.mkdtemp(prefix="rx-webai-blackbox-")
    cfg = Path(home) / ".reasonix"; cfg.mkdir(parents=True)
    (cfg / "config.json").write_text('{"apiKey":"sk-blackbox-not-real"}')
    fixture = Path(tempfile.mkdtemp(prefix="rx-delegation-fixture-"))
    (fixture / "index.html").write_text('<!doctype html><html><head><title>t</title><link rel="stylesheet" href="styles.css"></head><body>x<script src="app.js"></script></body></html>')
    (fixture / "styles.css").write_text("body{}")
    (fixture / "app.js").write_text("console.log('ok')")
    (fixture / "server.js").write_text("const http=require('http');http.createServer((q,s)=>{if(q.url==='/health'){s.end('ok');return}s.end('ok')}).listen(process.env.PORT||3000)")
    (fixture / "README.md").write_text("运行：node server.js")
    CASES.append(("delegation", "review", {"cmd": "delegation_review", "dir": str(fixture)}, "$delegation_review", None))
    proc = subprocess.Popen(["node", str(CLI), "desktop", "--dir", str(ROOT)], stdin=subprocess.PIPE,
        stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, bufsize=1,
        env={**os.environ, "HOME": home})
    assert proc.stdin and proc.stdout
    q: queue.Queue[str] = queue.Queue()
    threading.Thread(target=lambda: [q.put(l) for l in proc.stdout], daemon=True).start()
    deadline = time.time() + 25
    while time.time() < deadline:
        try: ev = json.loads(q.get(timeout=.5))
        except queue.Empty: continue
        if ev.get("type") == "$ready": break
    else:
        print("FAIL: sidecar not ready"); proc.kill(); return 1

    failures = []
    for panel, button, payload, etype, command in CASES:
        proc.stdin.write(json.dumps(payload, ensure_ascii=False) + "\n"); proc.stdin.flush()
        deadline = time.time() + 20; ev = None
        while time.time() < deadline:
            try: candidate = json.loads(q.get(timeout=.5))
            except queue.Empty: continue
            if candidate.get("type") == "$error":
                ev = candidate; break
            if candidate.get("type") == etype and (command is None or candidate.get("command") == command):
                ev = candidate; break
        if ev is None:
            failures.append(f"{panel}/{button}: no {etype}/{command}"); continue
        if ev.get("type") == "$error":
            failures.append(f"{panel}/{button}: {ev.get('message')}"); continue
        print(f"PASS {panel:6s} {button:13s} {(ev.get('text') or ev.get('raw') or ev.get('type'))[:72]}")
    try:
        proc.stdin.write('{"cmd":"abort"}\n'); proc.stdin.flush(); proc.stdin.close()
    except Exception: pass
    proc.wait(timeout=8)
    if failures:
        print("FAILURES:"); [print(" -", f) for f in failures]; return 1
    print(f"ALL PASS: {len(CASES)} webai/GLM buttons")
    return 0

if __name__ == "__main__":
    raise SystemExit(main())
