#!/usr/bin/env bash
set -euo pipefail
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "$DIR/lib/common.sh"
require_root

APP_DIR="${APP_DIR:-/opt/silentpanel}"
[ -d "$APP_DIR/.git" ] || die "Not a git checkout: $APP_DIR"

log "Backing up .env"
cp "$APP_DIR/.env" "/tmp/silentpanel.env.bak.$(date +%s)" 2>/dev/null || true

log "Backing up database"
bash "$DIR/backup.sh" || warn "Backup failed, continuing"

log "Pulling latest"
cd "$APP_DIR"
git pull --ff-only
cp .env apps/web/.env 2>/dev/null || true
cp .env apps/api/.env 2>/dev/null || true

log "Installing dependencies"
npm install

log "Migrating database"
cd packages/database
npx prisma generate
npx prisma migrate deploy
cd "$APP_DIR"

log "Rebuilding"
npm run build

log "Restarting services"
systemctl restart silentpanel-api silentpanel-web 2>/dev/null || true
sleep 3

if health_check "http://127.0.0.1:3001/api/v1/health" 30; then
  ok "Update complete, API healthy"
else
  err "API unhealthy after update"
  exit 1
fi
