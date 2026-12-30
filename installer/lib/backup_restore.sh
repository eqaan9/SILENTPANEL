#!/usr/bin/env bash
# Restore configuration and database from a backup archive.

run_restore() {
  require_root
  local app_dir="${APP_DIR:-/opt/silentpanel}"
  local bfile="${RESTORE_FILE:-}"
  if [ -z "$bfile" ]; then
    require_tty || { err "Set RESTORE_FILE=/path/to/backup.tar.gz for non-interactive restore."; return 1; }
    bfile="$(ask_required "Backup file path")"
  fi
  [ -f "$bfile" ] || die "Backup file not found: ${bfile}"

  local tmp
  tmp="$(mktemp -d)"
  trap 'rm -rf "${tmp:-}"' RETURN
  if ! tar -xzf "$bfile" -C "$tmp"; then
    die "Could not extract backup archive: ${bfile}"
  fi

  local cfg="" dbf=""
  [ -f "$tmp/config.env" ] && cfg="$tmp/config.env"
  [ -f "$tmp/.env" ] && cfg="$tmp/.env"
  [ -f "$tmp/database.sql" ] && dbf="$tmp/database.sql"
  if [ -z "$cfg" ] && [ -z "$dbf" ]; then
    # Support the older archive layout.
    cfg="$(ls "$tmp"/sp_cfg_*.tar.gz 2>/dev/null | head -1 || true)"
    if [ -n "$cfg" ]; then
      tar -xzf "$cfg" -C "$tmp" 2>/dev/null || true
      [ -f "$tmp/.env" ] && cfg="$tmp/.env" || cfg=""
    fi
    dbf="$(ls "$tmp"/sp_db_*.sql 2>/dev/null | head -1 || true)"
  fi
  [ -n "$cfg" ] || [ -n "$dbf" ] || die "Backup does not contain a config or database dump"

  if [ "$(id -u)" -eq 0 ] && [ -z "${RESTORE_CONFIRM:-}" ]; then
    require_tty || { err "Set RESTORE_CONFIRM=yes to confirm a destructive restore."; return 1; }
    warn "This replaces ${app_dir}/.env and imports the database dump into DATABASE_URL."
    confirm "Continue with restore?" || { info "Restore cancelled."; return 0; }
  elif [ "${RESTORE_CONFIRM:-}" != "yes" ]; then
    die "Restore needs confirmation. Set RESTORE_CONFIRM=yes or run interactively."
  fi

  mkdir -p "$app_dir"
  local ts
  ts="$(date +%Y%m%d_%H%M%S)"
  if [ -f "$app_dir/.env" ]; then
    cp "$app_dir/.env" "$app_dir/.env.pre_restore_${ts}"
    chmod 600 "$app_dir/.env.pre_restore_${ts}"
  fi
  if [ -n "$cfg" ]; then
    log "Restoring environment file"
    cp "$cfg" "$app_dir/.env"
    chmod 600 "$app_dir/.env"
    ok "Environment file restored"
  fi

  local db_url=""
  [ -f "$app_dir/.env" ] && db_url="$(env_get DATABASE_URL "$app_dir/.env")"
  if [ -n "$dbf" ]; then
    [ -n "$db_url" ] || die "DATABASE_URL is missing; cannot import the database dump"
    log "Importing database dump"
    if ! psql "$db_url" -v ON_ERROR_STOP=1 --single-transaction -f "$dbf" >/dev/null; then
      die "Database import failed. The previous .env backup is ${app_dir}/.env.pre_restore_${ts}"
    fi
    ok "Database restored"
  fi

  if [ -d "$app_dir/apps/api" ] && [ -f "$app_dir/.env" ]; then
    APP_DIR="$app_dir" SERVICE_USER="${SERVICE_USER:-silentpanel}"
    if id -u "$SERVICE_USER" >/dev/null 2>&1; then
      chown "$SERVICE_USER:$SERVICE_USER" "$app_dir/.env" 2>/dev/null || true
    fi
    write_panel_env_files || true
    if systemd_running && [ -f /etc/systemd/system/silentpanel-api.service ]; then
      systemctl restart silentpanel-api silentpanel-web 2>/dev/null || warn "Could not restart panel services"
    elif ! systemd_running && [ -f "$(sp_script_file silentpanel-api)" ]; then
      restart_panel_services
    fi
    if service_active silentpanel-api || [ -f /etc/systemd/system/silentpanel-api.service ]; then
      if health_check "http://127.0.0.1:3001/api/v1/health" 30; then
        ok "API healthy after restore"
      else
        warn "API did not become healthy after restore. Check the panel API log."
      fi
    else
      info "Panel services are not installed; restored files only."
    fi
  fi
  ok "Restore complete"
}

uninstall_panel() {
  require_root
  section "Uninstall SILENTPANEL"
  local app_dir="${APP_DIR:-/opt/silentpanel}"
  local remove_data=0
  if [ "${UNINSTALL_CONFIRM:-}" = "yes" ]; then
    remove_data="${UNINSTALL_REMOVE_DATA:-0}"
  else
    require_tty || { err "Set UNINSTALL_CONFIRM=yes for non-interactive uninstall."; return 1; }
    warn "This stops and removes SILENTPANEL services, Nginx config and the CLI command."
    warn "The PostgreSQL database is preserved."
    confirm "Uninstall SILENTPANEL from this server?" || { info "Uninstall cancelled."; return 0; }
    if confirm "Also remove the application directory ${app_dir}?"; then remove_data=1; fi
  fi

  if systemd_running; then
    systemctl stop silentpanel-api silentpanel-web silentagent cloudflared 2>/dev/null || true
    systemctl disable silentpanel-api silentpanel-web silentagent 2>/dev/null || true
  else
    sp_stop silentpanel-api
    sp_stop silentpanel-web
    sp_stop silentagent
    sp_stop cloudflared
  fi
  rm -f /etc/systemd/system/silentpanel-api.service \
        /etc/systemd/system/silentpanel-web.service \
        /etc/systemd/system/silentagent.service
  if systemd_running; then systemctl daemon-reload 2>/dev/null || true; fi
  rm -f "$(sp_script_file silentpanel-api)" "$(sp_script_file silentpanel-web)" "$(sp_script_file silentagent)" "$(sp_script_file cloudflared)" 2>/dev/null || true

  if [ -f /etc/nginx/sites-available/silentpanel ]; then
    rm -f /etc/nginx/sites-enabled/silentpanel /etc/nginx/sites-available/silentpanel
    if nginx -t >/dev/null 2>&1; then
      if systemd_running; then systemctl reload nginx 2>/dev/null || true; else nginx -s reload 2>/dev/null || true; fi
    fi
  fi
  rm -f /usr/local/bin/silentpanel
  rm -f /etc/silentpanel/api.env /etc/silentpanel/web.env /etc/silentpanel/agent.env

  if [ "$remove_data" = "1" ] || [ "$remove_data" = "true" ]; then
    if [ -d "$app_dir" ] && [ "$app_dir" != "/" ] && [[ "$app_dir" == /* ]]; then
      rm -rf "$app_dir"
      ok "Removed application directory ${app_dir}"
    fi
  else
    info "Kept application directory ${app_dir}"
  fi
  ok "Uninstall complete. The PostgreSQL database was preserved."
  info "To remove the database later: sudo -u postgres dropdb silentpanel && sudo -u postgres dropuser silentpanel"
}
