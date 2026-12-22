#!/usr/bin/env bash
set -euo pipefail
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "$DIR/lib/common.sh"
require_root

read -rp "Backup file path: " BFILE
[ -f "$BFILE" ] || die "File not found: $BFILE"

TMPD=$(mktemp -d)
tar -xzf "$BFILE" -C "$TMPD"

log "Restoring configuration"
if ls "$TMPD"/sp_cfg_*.tar.gz >/dev/null 2>&1; then
  tar -xzf "$TMPD"/sp_cfg_*.tar.gz -C /tmp 2>/dev/null || true
  if [ -f /tmp/.env ]; then
    APP_DIR="${APP_DIR:-/opt/silentpanel}"
    cp /tmp/.env "$APP_DIR/.env"
  fi
fi

log "Restoring database"
if ls "$TMPD"/sp_db_*.sql >/dev/null 2>&1; then
  APP_DIR="${APP_DIR:-/opt/silentpanel}"
  source "$APP_DIR/.env" 2>/dev/null || true
  DB_URL="${DATABASE_URL:-postgresql://silentpanel:silentpanel@localhost:5432/silentpanel}"
  PGPASSWORD=$(echo "$DB_URL" | sed -n 's#.*://[^:]*:\([^@]*\)@.*#\1#p')
  DBNAME=$(echo "$DB_URL" | sed -n 's#.*/\([^?]*\).*#\1#p')
  DBUSER=$(echo "$DB_URL" | sed -n 's#.*://\([^:]*\):.*#\1#p')
  DBHOST=$(echo "$DB_URL" | sed -n 's#.*@\([^:/]*\).*#\1#p')
  export PGPASSWORD
  psql -h "${DBHOST:-localhost}" -U "${DBUSER:-silentpanel}" -d "${DBNAME:-silentpanel}" < "$TMPD"/sp_db_*.sql
fi

rm -rf "$TMPD"
ok "Restore complete"
