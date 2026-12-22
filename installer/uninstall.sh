#!/usr/bin/env bash
set -euo pipefail
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "$DIR/lib/common.sh"
require_root

APP_DIR="${APP_DIR:-/opt/silentpanel}"
read -rp "This will stop services and remove app dir. Keep data? (y/N): " keep
systemctl stop silentpanel-api silentpanel-web silentagent 2>/dev/null || true
systemctl disable silentpanel-api silentpanel-web silentagent 2>/dev/null || true
rm -f /etc/systemd/system/silentpanel-api.service /etc/systemd/system/silentpanel-web.service /etc/systemd/system/silentagent.service
systemctl daemon-reload

if [ "$keep" != "y" ]; then
  rm -rf "$APP_DIR"
  warn "Removed $APP_DIR"
else
  ok "Kept $APP_DIR"
fi
rm -f /usr/local/bin/silentpanel
ok "Uninstall complete (database preserved)"
