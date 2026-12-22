#!/usr/bin/env bash
set -euo pipefail
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "$DIR/lib/common.sh"
require_root

APP_DIR="${APP_DIR:-/opt/silentpanel}"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/silentpanel}"
mkdir -p "$BACKUP_DIR"
TS=$(date +%Y%m%d_%H%M%S)
OUT="$BACKUP_DIR/silentpanel_${TS}.tar.gz"

log "Backing up configuration"
tar -czf "/tmp/sp_cfg_${TS}.tar.gz" -C "$APP_DIR" .env 2>/dev/null || true

log "Backing up database"
if [ -f "$APP_DIR/.env" ]; then
  source "$APP_DIR/.env" 2>/dev/null || true
fi
DB_URL="${DATABASE_URL:-postgresql://silentpanel:silentpanel@localhost:5432/silentpanel}"
# parse
PGPASSWORD=$(echo "$DB_URL" | sed -n 's#.*://[^:]*:\([^@]*\)@.*#\1#p')
DBNAME=$(echo "$DB_URL" | sed -n 's#.*/\([^?]*\).*#\1#p')
DBUSER=$(echo "$DB_URL" | sed -n 's#.*://\([^:]*\):.*#\1#p')
DBHOST=$(echo "$DB_URL" | sed -n 's#.*@\([^:/]*\).*#\1#p')
export PGPASSWORD
pg_dump -h "${DBHOST:-localhost}" -U "${DBUSER:-silentpanel}" "${DBNAME:-silentpanel}" > "/tmp/sp_db_${TS}.sql" 2>/dev/null || warn "pg_dump failed"

tar -czf "$OUT" -C /tmp "sp_cfg_${TS}.tar.gz" "sp_db_${TS}.sql" 2>/dev/null || true
rm -f "/tmp/sp_cfg_${TS}.tar.gz" "/tmp/sp_db_${TS}.sql"
ok "Backup created: $OUT"
