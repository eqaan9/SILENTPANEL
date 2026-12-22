#!/usr/bin/env bash
set -euo pipefail
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "$DIR/lib/common.sh"
require_root

APP_DIR="${APP_DIR:-/opt/silentpanel}"
cd "$APP_DIR" || die "App dir missing: $APP_DIR"

cp .env apps/web/.env 2>/dev/null || true
cp .env apps/api/.env 2>/dev/null || true

log "Repairing dependencies"
npm install

log "Regenerating Prisma client"
cd packages/database
npx prisma generate
npx prisma migrate deploy
cd "$APP_DIR"

log "Rebuilding"
npm run build

log "Fixing permissions"
SERVICE_USER="${SERVICE_USER:-silentpanel}"
chown -R "$SERVICE_USER:$SERVICE_USER" "$APP_DIR" 2>/dev/null || true

log "Restarting services"
systemctl daemon-reload
systemctl restart silentpanel-api silentpanel-web 2>/dev/null || true
sleep 3

if health_check "http://127.0.0.1:3001/api/v1/health" 30; then
  ok "Repair complete, API healthy"
else
  err "API still unhealthy; check journalctl -u silentpanel-api"
  exit 1
fi
