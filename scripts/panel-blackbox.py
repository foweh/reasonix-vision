#!/usr/bin/env python3
"""Black-box test for Reasonix 0.53.1-vision.6 功能中心 (15 panels).

Spawns the real `reasonix desktop` sidecar over stdin/stdout JSON-RPC, sends the
exact RPC each frontend button sends, and asserts every one returns a
`$slash_result` / expected event without `$error`.

Run:  python3 scripts/panel-blackbox.py
Exit: 0 = all pass; 1 = failure (prints which button).
"""
from __future__ import annotations

import json
import os
import queue
import subprocess
import sys
import tempfile
import threading
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CLI = ROOT / "dist" / "cli" / "index.js"

# (panel, button id, RPC payload, expected command/type)
CASES = [
    ("cost", "cost-now", {"cmd": "slash", "command": "cost", "nonce": 1}, "$slash_result"),
    ("usage", "usage-stats", {"cmd": "slash", "command": "stats", "nonce": 2}, "$slash_result"),
    ("check", "check-type", {"cmd": "slash", "command": "check typecheck", "nonce": 3}, "$slash_result"),
    ("code-nav", "code-status", {"cmd": "slash", "command": "codenv", "nonce": 4}, "$slash_result"),
    ("doctor", "doctor-run", {"cmd": "slash", "command": "doctor", "nonce": 5}, "$slash_result"),
    ("filesearch", "filesearch-run", {"cmd": "slash", "command": "filesearch budget", "nonce": 6}, "$slash_result"),
    ("jobs", "jobs-list", {"cmd": "slash", "command": "jobs", "nonce": 7}, "$slash_result"),
    ("context", "context-now", {"cmd": "slash", "command": "context", "nonce": 8}, "$slash_result"),
    ("memory", "memory-list", {"cmd": "slash", "command": "memory list", "nonce": 9}, "$slash_result"),
    ("skills", "skills-list", {"cmd": "slash", "command": "skill list", "nonce": 10}, "$slash_result"),
    ("hooks", "hooks-list", {"cmd": "slash", "command": "hooks", "nonce": 11}, "$slash_result"),
    ("plans", "plans-list", {"cmd": "slash", "command": "plans", "nonce": 12}, "$slash_result"),
    ("rollback", "checkpoint-list", {"cmd": "slash", "command": "checkpoint list", "nonce": 13}, "$slash_result"),
    ("image", "image-attach", {"cmd": "slash", "command": "image desktop/src-tauri/icons/128x128.png", "nonce": 14}, "$slash_result"),
    ("session-io", "session-scan", {"cmd": "session_import_scan", "nonce": 15}, "$session_import_sources"),
    ("session-io", "session-export", {"cmd": "session_export", "nonce": 16}, "$slash_result"),
]


def main() -> int:
    if not CLI.exists():
        print(f"missing build: {CLI} (run npx tsup first)")
        return 1
    home = tempfile.mkdtemp(prefix="rx-blackbox-")
    cfg = Path(home) / ".reasonix"
    cfg.mkdir(parents=True)
    (cfg / "config.json").write_text('{"apiKey":"sk-blackbox-not-real","model":"deepseek-chat"}')

    proc = subprocess.Popen(
        ["node", str(CLI), "desktop", "--dir", str(ROOT)],
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        bufsize=1,
        env={**os.environ, "HOME": home},
    )
    assert proc.stdin and proc.stdout
    lines: queue.Queue[str] = queue.Queue()

    def reader() -> None:
        for line in proc.stdout:
            lines.put(line.rstrip("\n"))

    threading.Thread(target=reader, daemon=True).start()

    # Wait for $ready (bootstrap loads skills / memory / MCP registry).
    ready = False
    deadline = time.time() + 25
    while time.time() < deadline:
        try:
            ev = json.loads(lines.get(timeout=0.5))
        except queue.Empty:
            continue
        if ev.get("type") == "$ready":
            ready = True
            break
    if not ready:
        print("FAIL: sidecar never became ready")
        proc.kill()
        return 1

    for _, _, payload, _ in CASES:
        proc.stdin.write(json.dumps(payload, ensure_ascii=False) + "\n")
        proc.stdin.flush()

    seen: dict[int, list[dict]] = {}
    by_type: dict[str, dict] = {}
    deadline = time.time() + 40
    while time.time() < deadline:
        try:
            ev = json.loads(lines.get(timeout=0.5))
        except queue.Empty:
            continue
        if ev.get("type") == "$error":
            print(f"FAIL: $error while running buttons: {ev.get('message')}")
            proc.kill()
            return 1
        if ev.get("type") == "$session_import_sources":
            by_type["$session_import_sources"] = ev
        nonce = ev.get("nonce")
        if nonce is not None:
            seen.setdefault(int(nonce), []).append(ev)
        if len(by_type) >= 1 and len(seen) >= len(CASES) - 1:
            break

    failures = []
    for panel, button, payload, expected in CASES:
        nonce = int(payload["nonce"])
        events = seen.get(nonce, [])
        ev = next((e for e in events if e.get("type") == expected), None)
        if ev is None and expected == "$session_import_sources":
            ev = by_type.get(expected)
        if ev is None:
            failures.append(f"{panel}/{button}: no {expected} (got {[e.get('type') for e in events]})")
            continue
        if ev.get("type") == "$slash_result" and not ev.get("ok") and button != "session-export":
            failures.append(f"{panel}/{button}: ok=false text={ev.get('text')!r}")
            continue
        text = (ev.get("text") or "")
        print(f"PASS {panel:12s} {button:16s} {text.splitlines()[0][:72] if text else ev.get('type')}")

    try:
        proc.stdin.write('{"cmd":"abort"}\n')
        proc.stdin.flush()
        proc.stdin.close()
    except Exception:
        pass
    proc.wait(timeout=8)
    if failures:
        print("\nFAILURES:")
        for f in failures:
            print(" -", f)
        return 1
    print(f"\nALL PASS: {len(CASES)} buttons, 15 panels")
    return 0


if __name__ == "__main__":
    sys.exit(main())
