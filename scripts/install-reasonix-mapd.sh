#!/usr/bin/env bash
# Install a low-priority user timer for the local file map.
# Usage: bash scripts/install-reasonix-mapd.sh [--root "$HOME"] [--enable]
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
SCAN_ROOT="${HOME}"
ENABLE=0
while [ "$#" -gt 0 ]; do
  case "$1" in
    --root) SCAN_ROOT="$2"; shift 2 ;;
    --enable) ENABLE=1; shift ;;
    *) echo "unknown arg: $1" >&2; exit 2 ;;
  esac
done

if [ ! -f "$ROOT_DIR/dist/cli/index.js" ]; then
  echo "缺少 $ROOT_DIR/dist/cli/index.js；先运行 npm run build" >&2
  exit 2
fi
if ! command -v systemctl >/dev/null; then
  echo "没有 systemd；请用 cron: @reboot sleep 600; nice -n 19 ionice -c3 node $ROOT_DIR/dist/cli/index.js map update --root $SCAN_ROOT --max-glm 250 --idle" >&2
  exit 2
fi

UNIT_DIR="$HOME/.config/systemd/user"
mkdir -p "$UNIT_DIR"
ESCAPED_ROOT="${SCAN_ROOT//\"/\\\"}"
EXEC="/usr/bin/env node $ROOT_DIR/dist/cli/index.js map update --root \"$ESCAPED_ROOT\" --max-glm 250 --idle"
sed "s|__REASONIX_MAP_EXEC__|$EXEC|" "$ROOT_DIR/scripts/systemd/reasonix-mapd.service" > "$UNIT_DIR/reasonix-mapd.service"
cp "$ROOT_DIR/scripts/systemd/reasonix-mapd.timer" "$UNIT_DIR/reasonix-mapd.timer"
systemctl --user daemon-reload
if [ "$ENABLE" = "1" ]; then
  systemctl --user enable --now reasonix-mapd.timer
  echo "enabled: reasonix-mapd.timer"
else
  echo "installed: $UNIT_DIR/reasonix-mapd.service"
  echo "enable: systemctl --user enable --now reasonix-mapd.timer"
fi
