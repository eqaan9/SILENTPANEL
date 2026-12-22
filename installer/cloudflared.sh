#!/usr/bin/env bash
set -euo pipefail
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "$DIR/lib/common.sh"
require_root

read -rsp "Cloudflare Tunnel token: " CF_TUNNEL_TOKEN; echo
[ -z "$CF_TUNNEL_TOKEN" ] && die "Token required"

log "Installing cloudflared"
if ! command -v cloudflared >/dev/null 2>&1; then
  curl -fsSL https://pkg.cloudflare.com/cloudflare-main.gpg | gpg --dearmor -o /usr/share/keyrings/cloudflare-main.gpg
  echo "deb [signed-by=/usr/share/keyrings/cloudflare-main.gpg] https://pkg.cloudflare.com/cloudflared any main" > /etc/apt/sources.list.d/cloudflared.list
  apt_install cloudflared
fi

log "Installing tunnel service"
cloudflared service install "$CF_TUNNEL_TOKEN"
systemctl enable --now cloudflared

ok "Tunnel connected."
info "In Cloudflare Zero Trust, add public hostnames:"
echo "  panel.yourdomain.com -> http://localhost:3000"
echo "  api.yourdomain.com   -> http://localhost:3001"
