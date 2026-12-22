#!/usr/bin/env bash
set -euo pipefail
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "$DIR/lib/common.sh"
require_root

APP_DIR="${APP_DIR:-/opt/silentpanel}"
read -rp "Domain (e.g. panel.example.com): " DOMAIN
[ -z "$DOMAIN" ] && die "Domain required"
read -rp "Email for Let's Encrypt: " EMAIL
[ -z "$EMAIL" ] && die "Email required"

log "Validating DNS"
IP=$(dig +short "$DOMAIN" | tail -1)
PUB=$(curl -s https://api.ipify.org || hostname -I | awk '{print $1}')
if [ "$IP" != "$PUB" ]; then
  warn "DNS for $DOMAIN resolves to ${IP:-none}, server IP is $PUB"
  read -rp "Continue anyway? (y/N): " c
  [ "$c" != "y" ] && exit 1
fi

log "Updating Nginx server_name"
sed -i "s/server_name _;/server_name ${DOMAIN};/" /etc/nginx/sites-available/silentpanel
nginx -t && systemctl reload nginx

log "Requesting SSL certificate"
certbot --nginx -d "$DOMAIN" --non-interactive --agree-tos -m "$EMAIL" --redirect

# Update .env
if [ -f "$APP_DIR/.env" ]; then
  set_env NEXT_PUBLIC_API_URL "https://${DOMAIN}/api/v1" "$APP_DIR/.env"
  set_env WEB_ORIGIN "https://${DOMAIN}" "$APP_DIR/.env"
fi

ok "Domain & SSL configured for https://${DOMAIN}"
info "Rebuild frontend: cd $APP_DIR && npm run build --workspace=@silentpanel/web && systemctl restart silentpanel-web"
