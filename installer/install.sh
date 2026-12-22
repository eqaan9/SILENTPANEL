#!/usr/bin/env bash
set -euo pipefail

# Resolve script directory (works when run locally or via curl | bash with REPO_URL)
DIR="$(cd "$(dirname "${BASH_SOURCE[0]:-$0}")" 2>/dev/null && pwd)" 2>/dev/null || DIR=""
if [ -z "${DIR:-}" ] || [ ! -f "$DIR/panel.sh" ]; then
  REPO_URL="${REPO_URL:-}"
  if [ -z "$REPO_URL" ]; then
    read -rp "Repository URL (git clone URL): " REPO_URL
  fi
  INSTALL_DIR="/opt/silentpanel-installer"
  if [ ! -d "$INSTALL_DIR/.git" ]; then
    git clone "$REPO_URL" "$INSTALL_DIR"
  else
    git -C "$INSTALL_DIR" pull --ff-only || true
  fi
  DIR="$INSTALL_DIR/installer"
fi

show_status() {
  echo "=== SILENTPANEL status ==="
  systemctl is-active silentpanel-api 2>/dev/null || true
  systemctl is-active silentpanel-web 2>/dev/null || true
  systemctl is-active silentagent 2>/dev/null || true
  systemctl is-active cloudflared 2>/dev/null || true
}

update_all() {
  if [ -d /opt/silentpanel/.git ]; then
    git -C /opt/silentpanel pull --ff-only
    cd /opt/silentpanel
    npm install
    npm run build
    systemctl restart silentpanel-api silentpanel-web 2>/dev/null || true
  fi
  if [ -d /opt/silentpanel-installer/.git ]; then
    git -C /opt/silentpanel-installer pull --ff-only || true
  fi
  echo "Update complete."
}

while true; do
  echo ""
  echo "===== SILENTPANEL Installer ====="
  echo "1) Install Panel"
  echo "2) Install Node"
  echo "3) Configure Cloudflare DNS"
  echo "4) Install Cloudflare Tunnel (Zero Trust)"
  echo "5) Update"
  echo "6) Status"
  echo "7) Exit"
  read -rp "Select option [1-6]: " mode
  case "$mode" in
    1) bash "$DIR/panel.sh" ;;
    2) bash "$DIR/node.sh" ;;
    3) bash "$DIR/cloudflare.sh" ;;
    4) bash "$DIR/cloudflared.sh" ;;
    5) update_all ;;
    6) show_status ;;
    7) exit 0 ;;
    *) echo "Invalid option" ;;
  esac
done