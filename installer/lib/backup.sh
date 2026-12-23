#!/usr/bin/env bash
# Backup and restore for configuration and PostgreSQL data.

run_backup() {
  require_root
  local app_dir="${APP_DIR:-/opt/silentpanel}"
  local backup_dir="${BACKUP_DIR:-/var/backups/silentpanel}"
  local env_file="$app_dir/.env"
  [ -f "$env_file" ] || die "Environment file not found: ${env_file}"
  local ts tmp out db_status="not included"
  ts="$(date +%Y%m%d_%H%M%S)"
  umask 077
  mkdir -p "$backup_dir"
  chmod 700 "$backup_dir"
  tmp="$(mktemp -d)"
  trap 'rm -rf "${tmp:-}"' RETURN

  cp "$env_file" "$tmp/config.env"
  chmod 600 "$tmp/config.env"

  local db_url
  db_url="$(env_get DATABASE_URL "$env_file")"
  if [ -n "$db_url" ] && command_exists pg_dump; then
    log "Dumping PostgreSQL database"
    if pg_dump --clean --if-exists "$db_url" >"$tmp/database.sql" 2>"$tmp/db.err"; then
      chmod 600 "$tmp/database.sql"
      db_status="included"
      ok "Database dump created"
    else
      rm -f "$tmp/database.sql"
      warn "Database dump failed: $(head -1 "$tmp/db.err" 2>/dev/null || echo 'unknown error')"
      db_status="failed (configuration only)"
    fi
  else
    warn "pg_dump or DATABASE_URL unavailable; database dump skipped"
  fi

  out="${backup_dir}/silentpanel_${ts}.tar.gz"
  if ! tar -czf "$out" -C "$tmp" .; then
    die "Could not create backup archive ${out}"
  fi
  chmod 600 "$out"
  ok "Backup created: ${out} (database: ${db_status})"
  echo "  Restore with: sudo silentpanel restore"
}
