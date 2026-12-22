#!/usr/bin/env bash
set -euo pipefail

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=lib/common.sh
source "$DIR/lib/common.sh"

# Resolve installer dir if run via curl bootstrap
if [ ! -f "$DIR/panel.sh" ]; then
  REPO_URL="${REPO_URL:-}"
  if [ -z "$REPO_URL" ]; then
    read -rp "Repository URL (git clone URL): " REPO_URL
  fi
  INSTALL_DIR="${INSTALL_DIR:-/opt/silentpanel-installer}"
  if [ ! -d "$INSTALL_DIR/.git" ]; then
    git clone "$REPO_URL" "$INSTALL_DIR"
  else
    git -C "$INSTALL_DIR" pull --ff-only || true
  fi
  DIR="$INSTALL_DIR/installer"
  source "$DIR/lib/common.sh"
fi

banner

show_status() { bash "$DIR/status.sh"; }
run_panel() { bash "$DIR/panel.sh"; }
run_node() { bash "$DIR/node.sh"; }
run_cf() { bash "$DIR/cloudflare.sh"; }
run_cfd() { bash "$DIR/cloudflared.sh"; }
run_domain() { bash "$DIR/domain.sh"; }
run_all() {
  run_panel
  run_node
  run_cf
  run_cfd
  run_domain
}
run_update() { bash "$DIR/update.sh"; }
run_repair() { bash "$DIR/repair.sh"; }
run_backup() { bash "$DIR/backup.sh"; }
run_restore() { bash "$DIR/restore.sh"; }
run_uninstall() { bash "$DIR/uninstall.sh"; }

# Non-interactive flags
if [ "${1:-}" != "" ]; then
  case "$1" in
    install) shift; case "${1:-all}" in
      panel) run_panel ;; node) run_node ;; cloudflare) run_cf ;; cloudflared) run_cfd ;; domain) run_domain ;; all) run_all ;; *) die "Unknown component: $1" ;; esac ;;
    update) run_update ;;
    repair) run_repair ;;
    status) show_status ;;
    restart) systemctl restart silentpanel-api silentpanel-web 2>/dev/null || true; ok "Restarted" ;;
    stop) systemctl stop silentpanel-api silentpanel-web 2>/dev/null || true; ok "Stopped" ;;
    start) systemctl start silentpanel-api silentpanel-web 2>/dev/null || true; ok "Started" ;;
    backup) run_backup ;;
    restore) run_restore ;;
    uninstall) run_uninstall ;;
    logs) journalctl -u silentpanel-api -u silentpanel-web -n 100 --no-pager ;;
    *) die "Unknown command: $1" ;;
  esac
  exit 0
fi

while true; do
  echo ""
  echo "  1. Install SILENTPANEL Panel"
  echo "  2. Install Node"
  echo "  3. Install Cloudflare Integration"
  echo "  4. Install Cloudflared Tunnel"
  echo "  5. Configure Domain & SSL"
  echo "  6. Install All Components"
  echo "  7. Update SILENTPANEL"
  echo "  8. Repair Installation"
  echo "  9. Check System Status"
  echo " 10. Backup & Restore"
  echo " 11. Uninstall SILENTPANEL"
  echo "  0. Exit"
  echo ""
  read -rp "Select an option: " mode
  case "$mode" in
    1) run_panel ;;
    2) run_node ;;
    3) run_cf ;;
    4) run_cfd ;;
    5) run_domain ;;
    6) run_all ;;
    7) run_update ;;
    8) run_repair ;;
    9) show_status ;;
    10) echo "  a. Backup"; echo "  b. Restore"; read -rp "Choice: " c; case "$c" in a) run_backup ;; b) run_restore ;; *) warn "Invalid" ;; esac ;;
    11) run_uninstall ;;
    0) exit 0 ;;
    *) warn "Invalid option" ;;
  esac
done
