#!/usr/bin/env bash
set -Eeuo pipefail

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

# shellcheck source=lib/common.sh
source "$DIR/lib/common.sh"
# shellcheck source=lib/supervisor.sh
source "$DIR/lib/supervisor.sh"
# shellcheck source=lib/detect-os.sh
source "$DIR/lib/detect-os.sh"
# shellcheck source=lib/detect-dependencies.sh
source "$DIR/lib/detect-dependencies.sh"
# shellcheck source=lib/install-dependencies.sh
source "$DIR/lib/install-dependencies.sh"
# shellcheck source=lib/database.sh
source "$DIR/lib/database.sh"
# shellcheck source=lib/redis.sh
source "$DIR/lib/redis.sh"
# shellcheck source=lib/services.sh
source "$DIR/lib/services.sh"
# shellcheck source=lib/networking.sh
source "$DIR/lib/networking.sh"
# shellcheck source=lib/admin.sh
source "$DIR/lib/admin.sh"
# shellcheck source=lib/cloudflare.sh
source "$DIR/lib/cloudflare.sh"
# shellcheck source=lib/panel.sh
source "$DIR/lib/panel.sh"
# shellcheck source=lib/node.sh
source "$DIR/lib/node.sh"
# shellcheck source=lib/update.sh
source "$DIR/lib/update.sh"
# shellcheck source=lib/repair.sh
source "$DIR/lib/repair.sh"
# shellcheck source=lib/diagnostics.sh
source "$DIR/lib/diagnostics.sh"
# shellcheck source=lib/backup.sh
source "$DIR/lib/backup.sh"
# shellcheck source=lib/backup_restore.sh
source "$DIR/lib/backup_restore.sh"

show_help() {
  cat <<'HELP'
SILENTPANEL installer and manager

Usage:
  silentpanel                         Open the interactive manager menu
  silentpanel install panel           Install or update the panel
  silentpanel install node            Install a node (server host)
  silentpanel install cloudflared     Install and connect a Cloudflare Tunnel (alias: cloudflare)
  silentpanel install domain          Reconfigure panel domain and Let's Encrypt SSL
  silentpanel update                  Update SILENTPANEL safely
  silentpanel repair                  Diagnose and repair the installation
  silentpanel requirements            Check system requirements
  silentpanel status                  Show installation status
  silentpanel logs [service]          Show service logs
  silentpanel backup                  Back up config and database
  silentpanel restore                 Restore from a backup
  silentpanel start|stop|restart      Control panel services
  silentpanel uninstall               Uninstall SILENTPANEL

Common environment variables for non-interactive use:
  Panel:   REPO_URL, APP_DIR, ACCESS_METHOD (cloudflare|proxy|ip|later),
           PANEL_DOMAIN, ADMIN_USERNAME, ADMIN_EMAIL, ADMIN_PASSWORD,
           CLOUDFLARE_TUNNEL_TOKEN, CF_API_TOKEN, CREATE_SWAP=yes,
           DB_RESET_PASSWORD=yes
  Node:    PANEL_URL, ENROLLMENT_TOKEN, PUBLIC_ADDRESS, NODE_NAME, NODE_LOCATION
  Update:  GIT_BRANCH
  Repair:  REPAIR_AUTO=yes
  Restore: RESTORE_FILE, RESTORE_CONFIRM=yes
  Uninstall: UNINSTALL_CONFIRM=yes, UNINSTALL_REMOVE_DATA=1

Examples:
  sudo ACCESS_METHOD=ip ADMIN_USERNAME=admin ADMIN_EMAIL=admin@example.com \
    ADMIN_PASSWORD='StrongPass123' bash installer/install.sh install panel
  sudo PANEL_URL=https://panel.example.com/api/v1 ENROLLMENT_TOKEN=... \
    PUBLIC_ADDRESS=1.2.3.4 bash installer/install.sh install node
HELP
}

menu_loop() {
  while true; do
    banner
    echo "SILENTPANEL INSTALLATION MANAGER"
    echo ""
    echo "  1. Install Panel"
    echo "  2. Install Node"
    echo "  3. Install / Connect Cloudflare Tunnel"
    echo "  4. Update SILENTPANEL"
    echo "  5. Repair Installation"
    echo "  6. Check System Requirements"
    echo "  7. View Installation Status"
    echo "  8. Uninstall SILENTPANEL"
    echo "  9. Exit"
    echo ""
    local choice=""
    if ! IFS= read -r -p "Select an option: " choice; then
      echo ""
      exit 0
    fi
    echo ""
    case "$choice" in
      1) run_panel || warn "Panel installation did not complete. Check the messages above." ;;
      2) run_node || warn "Node installation did not complete. Check the messages above." ;;
      3) run_cloudflared_menu || warn "Cloudflare Tunnel setup did not complete." ;;
      4) run_update || warn "Update did not complete. Check the messages above." ;;
      5) run_repair || warn "Repair reported remaining issues." ;;
      6) show_requirements ;;
      7) show_status ;;
      8) uninstall_panel || warn "Uninstall did not complete." ;;
      9|0|q|Q) info "Goodbye."; exit 0 ;;
      *) warn "Invalid option. Enter a number from 1 to 9." ;;
    esac
    echo ""
    read -r -p "Press ENTER to return to the menu..." _ || exit 0
  done
}

_ERR_SHOWN=0
trap 'rc=$?; if [ "${_ERR_SHOWN:-0}" -eq 0 ]; then _ERR_SHOWN=1; err "Installer stopped with an error (exit ${rc}). Log: ${LOG_FILE}"; fi' ERR

if [ "$#" -gt 0 ]; then
  cmd="$1"; shift
  case "$cmd" in
    --help|-h|help) show_help ;;
    install)
      component="${1:-}"; shift || true
      rc=0
      case "$component" in
        panel) run_panel || rc=$? ;;
        node) run_node || rc=$? ;;
        cloudflare|cloudflared) run_cloudflared_menu || rc=$? ;;
        domain) configure_domain_menu || rc=$? ;;
        all)
          run_panel || rc=$?
          if [ "$rc" -eq 0 ]; then run_node || rc=$?; fi
          ;;
        "") die "Component required: panel, node, cloudflared, domain or all" ;;
        *) die "Unknown component: ${component}" ;;
      esac
      exit "$rc"
      ;;
    menu) ensure_tty; require_tty || die "No interactive terminal. Use 'silentpanel --help'."; menu_loop ;;
    update) rc=0; run_update || rc=$?; exit "$rc" ;;
    repair) rc=0; run_repair || rc=$?; exit "$rc" ;;
    requirements|check) show_requirements ;;
    status) show_status ;;
    logs) show_logs "${1:-silentpanel-api}" ;;
    logs-all) show_all_logs ;;
    backup) rc=0; run_backup || rc=$?; exit "$rc" ;;
    restore) rc=0; run_restore || rc=$?; exit "$rc" ;;
    uninstall) rc=0; uninstall_panel || rc=$?; exit "$rc" ;;
    restart)
      if systemd_running; then
        systemctl restart silentpanel-api silentpanel-web || die "Could not restart services"
      fi
      start_panel_services || die "Services failed health checks after restart"
      ;;
    stop)
      if systemd_running; then
        systemctl stop silentpanel-web silentpanel-api || die "Could not stop services"
      else
        sp_stop silentpanel-web
        sp_stop silentpanel-api
      fi
      ok "Services stopped"
      ;;
    start)
      start_panel_services || die "Services failed health checks after start"
      ;;
    *) die "Unknown command: ${cmd}. Run with --help for usage." ;;
  esac
  exit 0
fi

ensure_tty
require_tty || die "No interactive terminal. Use 'silentpanel --help' for non-interactive commands."
menu_loop
