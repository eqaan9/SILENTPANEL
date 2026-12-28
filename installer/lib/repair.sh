#!/usr/bin/env bash
# Repair workflow: diagnose safely, then offer targeted fixes.

REPAIR_ENV_INCOMPLETE=0
REPAIR_NODE_MODULES=0
REPAIR_PRISMA=0
REPAIR_MIGRATIONS=0
REPAIR_BUILD=0
REPAIR_SERVICES=0
REPAIR_PERMS=0
REPAIR_DB_FAIL=0
REPAIR_NGINX=0
REPAIR_BASE=0
REPAIR_COUNT=0

repair_check() {
  local label="$1" status="$2"
  if [ "$status" = "ok" ]; then
    printf "  ${C_GREEN}[OK]${C_RESET} %s\n" "$label"
  else
    printf "  ${C_RED}[X]${C_RESET}  %s\n" "$label"
    REPAIR_COUNT=$((REPAIR_COUNT + 1))
  fi
}

run_repair() {
  require_root
  ensure_supported_os
  detect_os
  require_systemd || return 1
  local app_dir="${APP_DIR:-/opt/silentpanel}"
  APP_DIR="$app_dir"
  export APP_DIR
  local env_file="$app_dir/.env"

  section "Repair SILENTPANEL"
  info "This checks dependencies, services, database, builds, env files, permissions and ports."
  [ -d "$app_dir" ] || die "SILENTPANEL is not installed at ${app_dir}."
  [ -f "$env_file" ] || die "Environment file missing: ${env_file}"

  REPAIR_COUNT=0
  REPAIR_ENV_INCOMPLETE=0 REPAIR_NODE_MODULES=0 REPAIR_PRISMA=0 REPAIR_MIGRATIONS=0
  REPAIR_BUILD=0 REPAIR_SERVICES=0 REPAIR_PERMS=0 REPAIR_DB_FAIL=0 REPAIR_NGINX=0 REPAIR_BASE=0

  local missing_base=()
  command_exists curl || missing_base+=(curl)
  command_exists git || missing_base+=(git)
  command_exists gcc || missing_base+=(build-essential)
  command_exists openssl || missing_base+=(openssl)
  command_exists python3 || missing_base+=(python3)
  if [ "${#missing_base[@]}" -eq 0 ]; then repair_check "Base packages" ok; else repair_check "Missing base packages: ${missing_base[*]}" fail; REPAIR_BASE=1; fi

  if node_compatible; then repair_check "Node.js $(node_version) and npm $(npm_version)" ok; else repair_check "Node.js is missing or older than v20" fail; REPAIR_NODE_MODULES=1; fi

  if postgres_active; then repair_check "PostgreSQL service active" ok; else repair_check "PostgreSQL service is not active" fail; fi
  if redis_active; then repair_check "Redis service active" ok; else repair_check "Redis service is not active" fail; fi
  if service_active nginx; then repair_check "Nginx service active" ok; else repair_check "Nginx service is not active" fail; REPAIR_NGINX=1; fi

  load_env_file "$env_file" 2>/dev/null || true
  local db_url
  db_url="$(env_get DATABASE_URL "$env_file")"
  if [ -n "$db_url" ] && psql "$db_url" -tAc 'SELECT 1' >/dev/null 2>&1; then
    repair_check "Database connection" ok
    DATABASE_URL="$db_url"
  else
    repair_check "Database connection failed (check DATABASE_URL and PostgreSQL)" fail
    REPAIR_DB_FAIL=1
  fi

  if [ -d "$app_dir/node_modules" ]; then repair_check "npm dependencies installed" ok; else repair_check "npm dependencies missing" fail; REPAIR_NODE_MODULES=1; fi
  if prisma_client_generated; then repair_check "Prisma Client generated" ok; else repair_check "Prisma Client not generated" fail; REPAIR_PRISMA=1; fi

  if [ "$REPAIR_DB_FAIL" -eq 0 ] && [ -x "$app_dir/node_modules/.bin/prisma" ]; then
    if run_prisma migrate status >/tmp/sp_mig_status 2>&1; then
      repair_check "Database migrations up to date" ok
    else
      repair_check "Pending or failed database migrations" fail
      REPAIR_MIGRATIONS=1
    fi
  fi

  if [ -f "$app_dir/apps/api/dist/main.js" ] && [ -f "$app_dir/apps/web/dist/index.html" ]; then
    repair_check "API and web build output present" ok
  else
    repair_check "Build output missing (API or web)" fail
    REPAIR_BUILD=1
  fi

  local jwt_invalid=0
  local jwt
  jwt="$(env_get JWT_SECRET "$env_file")"
  if [ -z "$jwt" ] || [ "${#jwt}" -lt 32 ]; then jwt_invalid=1; fi
  if [ "$jwt_invalid" -eq 0 ] && [ -n "$db_url" ] && [ -n "$(env_get REDIS_URL "$env_file")" ] && [ -n "$(env_get PORT "$env_file")" ] && [ -n "$(env_get WEB_ORIGIN "$env_file")" ]; then
    repair_check "Required environment variables" ok
  else
    repair_check "Required environment variables missing or weak (JWT_SECRET/DATABASE_URL/REDIS_URL/PORT/WEB_ORIGIN)" fail
    REPAIR_ENV_INCOMPLETE=1
  fi

  if [ -f /etc/systemd/system/silentpanel-api.service ] && [ -f /etc/systemd/system/silentpanel-web.service ]; then
    repair_check "Systemd units present" ok
  else
    repair_check "Systemd unit files missing" fail
    REPAIR_SERVICES=1
  fi
  [ -f /etc/silentpanel/api.env ] && [ -f /etc/silentpanel/web.env ] || REPAIR_SERVICES=1

  if service_active silentpanel-api && service_active silentpanel-web; then
    repair_check "API and web services active" ok
  else
    repair_check "API or web service inactive" fail
    REPAIR_SERVICES=1
  fi

  local owner mode
  owner="$(stat -c '%U' "$app_dir" 2>/dev/null || echo unknown)"
  mode="$(stat -c '%a' "$env_file" 2>/dev/null || echo unknown)"
  if [ "$owner" = "${SERVICE_USER:-silentpanel}" ] && [ "$mode" = "600" ]; then
    repair_check "File ownership and .env permissions" ok
  else
    repair_check "Permissions need repair (owner=${owner}, .env mode=${mode})" fail
    REPAIR_PERMS=1
  fi

  local conflict=0 p
  for p in 3000 3001; do
    if port_listening "$p"; then
      if [ "$p" = "3001" ] && ! service_active silentpanel-api; then conflict=1; fi
      if [ "$p" = "3000" ] && ! service_active silentpanel-web; then conflict=1; fi
    fi
  done
  if [ "$conflict" -eq 0 ]; then repair_check "No port conflicts on 3000/3001" ok; else repair_check "Port 3000 or 3001 is used by another process" fail; fi

  echo ""
  echo "  Cloudflare: binary=$(cloudflared_installed && echo installed || echo missing), token=$(cloudflared_token_configured && echo stored || echo 'not stored'), service=$(service_status_label cloudflared), connection=$(cloudflared_connection_state)"

  if [ "$REPAIR_COUNT" -eq 0 ]; then
    ok "No problems detected."
    return 0
  fi

  info "Detected ${REPAIR_COUNT} problem(s)."
  local do_repair=0
  if [ "${REPAIR_AUTO:-}" = "yes" ]; then
    do_repair=1
  elif can_prompt && confirm "Attempt safe repairs for detected issues?"; then
    do_repair=1
  fi
  if [ "$do_repair" -ne 1 ]; then
    info "No changes made. Re-run with REPAIR_AUTO=yes or from a terminal to repair."
    return 0
  fi

  section "Repairing"
  if [ "$REPAIR_BASE" -eq 1 ]; then install_base_packages; fi
  if ! node_compatible; then install_nodejs; fi
  install_postgres
  install_redis
  install_nginx
  if [ "$REPAIR_DB_FAIL" -eq 1 ]; then
    warn "Database connection could not be repaired automatically. Fix DATABASE_URL in ${env_file}."
  fi

  if [ "$REPAIR_ENV_INCOMPLETE" -eq 1 ]; then
    local val
    val="$(env_get JWT_SECRET "$env_file")"
    if [ -z "$val" ] || [ "${#val}" -lt 32 ]; then env_set JWT_SECRET "$(gen_secret)" "$env_file"; fi
    [ -n "$(env_get REDIS_URL "$env_file")" ] || env_set REDIS_URL "redis://127.0.0.1:6379" "$env_file"
    [ -n "$(env_get PORT "$env_file")" ] || env_set PORT "3001" "$env_file"
    [ -n "$(env_get WEB_ORIGIN "$env_file")" ] || env_set WEB_ORIGIN "http://$(public_ip)" "$env_file"
    [ -n "$(env_get NEXT_PUBLIC_API_URL "$env_file")" ] || env_set NEXT_PUBLIC_API_URL "/api/v1" "$env_file"
    chmod 600 "$env_file"
    ok "Recovered missing or weak environment settings (existing values kept)"
  fi

  export NODE_OPTIONS="$(build_node_options)"
  load_env_file "$env_file"
  export DATABASE_URL="$(env_get DATABASE_URL "$env_file")"

  if [ "$REPAIR_NODE_MODULES" -eq 1 ] || [ ! -d "$app_dir/node_modules" ]; then
    log "Installing npm dependencies"
    (cd "$app_dir" && npm install --no-audit --no-fund) || die "npm install failed during repair"
  fi
  if [ "$REPAIR_PRISMA" -eq 1 ] || [ "$REPAIR_MIGRATIONS" -eq 1 ]; then
    if [ -n "$DATABASE_URL" ]; then
      log "Generating Prisma Client and applying migrations"
      run_prisma generate >/dev/null || die "prisma generate failed during repair"
      # Never reset; only apply safe migrations.
      run_prisma migrate deploy || warn "Migrations failed; database was not reset"
      (cd "$app_dir" && DATABASE_URL="$DATABASE_URL" node scripts/bootstrap-admin.js >/dev/null) || warn "Platform seed step failed; existing data is intact"
      [ -f /tmp/sp_mig_status ] && rm -f /tmp/sp_mig_status
    fi
  fi
  if [ "$REPAIR_BUILD" -eq 1 ] || [ ! -f "$app_dir/apps/api/dist/main.js" ] || [ ! -f "$app_dir/apps/web/dist/index.html" ]; then
    log "Rebuilding applications"
    (cd "$app_dir" && VITE_API_BASE_URL=/api/v1 NEXT_PUBLIC_API_URL=/api/v1 npm run build) || die "Build failed during repair"
  fi

  ensure_service_user
  if [ "$REPAIR_PERMS" -eq 1 ]; then
    chown -R "$SERVICE_USER:$SERVICE_USER" "$app_dir"
    chmod 600 "$env_file"
    ok "Fixed file ownership and .env permissions"
  fi

  write_panel_env_files
  if systemd_running && { [ "$REPAIR_SERVICES" -eq 1 ] || [ ! -f /etc/systemd/system/silentpanel-api.service ]; }; then
    install_panel_services
  elif systemd_running; then
    systemctl daemon-reload
  else
    install_panel_services
  fi
  configure_nginx "$(refresh_nginx_domain)"
  if start_panel_services; then
    ok "Repair complete. Services are healthy."
  else
    err "Repair finished but services are not healthy."
    if systemd_running; then err "Check logs: journalctl -u silentpanel-api -u silentpanel-web -n 80 --no-pager"; else err "Check logs: tail -n 80 /var/log/silentpanel/silentpanel-api.log /var/log/silentpanel/silentpanel-web.log"; fi
    return 1
  fi
}
