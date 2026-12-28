#!/usr/bin/env bash
# Interactive panel installation wizard.

install_panel_packages() {
  install_postgres
  install_redis
  install_nginx
  install_certbot
}

clone_or_update_repo() {
  local repo_url="$1"
  export REPO_URL="$repo_url"
  if [ -d "$APP_DIR/.git" ]; then
    ok "Using existing repository at ${APP_DIR}"
    if git_repo "$APP_DIR" fetch --all --prune >/dev/null 2>&1; then
      if [ "${SKIP_REPO_PULL:-0}" = "1" ]; then
        info "Skipping repository pull (SKIP_REPO_PULL=1)"
      elif ! prepare_git_update "$APP_DIR"; then
        warn "Local changes prevent updating ${APP_DIR}. Keeping the current checked-out code."
      elif ! git_repo "$APP_DIR" pull --ff-only >/dev/null 2>&1; then
        warn "Could not fast-forward ${APP_DIR}. Keeping the current checked-out code."
      else
        ok "Repository updated"
      fi
    else
      warn "Could not fetch repository updates. Using existing checkout."
    fi
  elif [ -f "$APP_DIR/package.json" ]; then
    ok "Reusing existing application directory ${APP_DIR}"
  elif [ -d "$APP_DIR" ] && [ "$(ls -A "$APP_DIR" 2>/dev/null | wc -l)" -gt 0 ]; then
    die "${APP_DIR} exists and is not empty, but it is not a SILENTPANEL checkout or installation. Choose another directory or empty it first."
  else
    [ -n "$repo_url" ] || die "REPO_URL is required to download SILENTPANEL"
    log "Cloning ${repo_url} into ${APP_DIR}"
    mkdir -p "$(dirname "$APP_DIR")"
    git clone "$repo_url" "$APP_DIR" || die "git clone failed. Check REPO_URL and network access."
    ok "Repository cloned"
  fi
}

write_app_env() {
  local env_file="$APP_DIR/.env"
  if [ ! -f "$env_file" ]; then
    if [ -f "$APP_DIR/.env.example" ]; then
      cp "$APP_DIR/.env.example" "$env_file"
    else
      : >"$env_file"
    fi
  fi
  # Remove template marker lines from older templates.
  awk '!/^\[TEMPLATE\]$/' "$env_file" >"${env_file}.tmp" && mv "${env_file}.tmp" "$env_file"

  local jwt enc
  jwt="$(env_get JWT_SECRET "$env_file")"
  if [ -z "$jwt" ] || [ "${#jwt}" -lt 32 ] || printf '%s' "$jwt" | grep -qi "change-me"; then
    jwt="$(gen_secret)"
  fi
  enc="$(env_get SILENTPANEL_ENCRYPTION_KEY "$env_file")"
  if [ -z "$enc" ] || printf '%s' "$enc" | grep -qi "change-me"; then
    enc="$(gen_enc_key)"
  fi

  env_set JWT_SECRET "$jwt" "$env_file"
  env_set SILENTPANEL_ENCRYPTION_KEY "$enc" "$env_file"
  env_set DATABASE_URL "$DATABASE_URL" "$env_file"
  env_set REDIS_URL "$REDIS_URL" "$env_file"
  env_set PORT "3001" "$env_file"
  env_set NEXT_PUBLIC_API_URL "/api/v1" "$env_file"
  env_set VITE_API_BASE_URL "/api/v1" "$env_file"
  env_set WEB_ORIGIN "$WEB_ORIGIN_VALUE" "$env_file"
  chmod 600 "$env_file"
  ok "Environment file prepared (${env_file}, mode 600)"
}

maybe_create_swap() {
  local ram swap_avail
  ram="$(total_ram_mb)"
  swap_avail="$(total_swap_mb)"
  if [ "${ram:-0}" -lt 2048 ] && [ "${swap_avail:-0}" -lt 512 ]; then
    warn "Low memory detected: ${ram} MB RAM and no swap."
    warn "Building the frontend may fail with less than 2 GB RAM and no swap."
    local create=0
    if [ "${CREATE_SWAP:-}" = "yes" ]; then
      create=1
    elif can_prompt && confirm "Create a 2 GB swap file now to make builds more stable?"; then
      create=1
    fi
    if [ "$create" -eq 1 ]; then
      if [ ! -f /swapfile ]; then
        fallocate -l 2G /swapfile 2>/dev/null || dd if=/dev/zero of=/swapfile bs=1M count=2048 status=none || die "Could not allocate swap file"
        chmod 600 /swapfile
        mkswap /swapfile >/dev/null || die "mkswap failed"
        swapon /swapfile || die "swapon failed"
        if ! grep -q '^/swapfile ' /etc/fstab 2>/dev/null; then
          printf '/swapfile none swap sw 0 0\n' >>/etc/fstab
        fi
      else
        swapon /swapfile 2>/dev/null || true
      fi
      ok "Swap enabled (2 GB)"
    else
      warn "Continuing without swap. Use --max-old-space-size and close other services if the build fails."
    fi
  fi
}

run_panel() {
  require_root
  ensure_supported_os
  detect_os
  require_systemd || return 1

  APP_DIR="${APP_DIR:-/opt/silentpanel}"
  export APP_DIR
  local repo_url="${REPO_URL:-https://github.com/eqaan9/SILENTPANEL.git}"
  local access_method="${ACCESS_METHOD:-}"
  local domain="${PANEL_DOMAIN:-}"
  local existing=0

  section "SILENTPANEL Panel installation wizard"
  if [ -d "$APP_DIR/.git" ] || [ -f "$APP_DIR/.env" ]; then
    existing=1
    info "Existing installation detected at ${APP_DIR}. Existing data and valid settings will be reused."
    detect_install_state
  fi

  log "Detected OS: $(os_summary)"
  log "Resources: $(cpu_cores) CPU cores, $(total_ram_mb) MB RAM, $(disk_avail_gb) GB free disk"
  if [ "$(total_ram_mb)" -lt 2048 ]; then
    warn "This VPS has less than 2 GB RAM. Installation can work, but builds may be slow or fail without swap."
  fi
  if [ "$(disk_avail_gb)" -lt 5 ]; then
    warn "Less than 5 GB free disk space. At least 5 GB is recommended."
  fi

  # Step 1: installation directory
  section "Step 1 - Installation location"
  info "SILENTPANEL files and the built application go in this directory."
  info "Default: /opt/silentpanel"
  if can_prompt; then
    local dir_input
    while true; do
      dir_input="$(ask "Installation directory" "$APP_DIR")"
      if [[ "$dir_input" = /* ]] && [[ "$dir_input" != "/" ]]; then
        APP_DIR="$dir_input"
        break
      fi
      warn "Enter an absolute path such as /opt/silentpanel"
    done
    export APP_DIR
  fi

  # Step 2: access method + domain
  section "Step 2 - Domain and access"
  info "How will users open the panel?"
  info "  1. Cloudflare Tunnel (install/connect a tunnel, then ask for the panel domain)"
  info "  2. Existing reverse proxy (your proxy forwards to this server)"
  info "  3. Public IP with HTTP (no domain yet)"
  info "  4. Configure later"
  if can_prompt && [ -z "$access_method" ]; then
    local choice
    while true; do
      choice="$(ask "Choose 1-4" "3")"
      case "$choice" in
        1) access_method="cloudflare" ;;
        2) access_method="proxy" ;;
        3) access_method="ip" ;;
        4) access_method="later" ;;
        *) warn "Enter a number from 1 to 4"; continue ;;
      esac
      break
    done
  fi
  access_method="${access_method:-later}"
  case "$access_method" in
    cloudflare|proxy|ip|later) ;;
    *) die "Invalid ACCESS_METHOD '${access_method}'. Use cloudflare, proxy, ip or later." ;;
  esac

  local cf_route_configured=0
  if [ "$access_method" = "cloudflare" ]; then
    section "Cloudflare Tunnel detection"
    cf_detect
    if [ "$CF_INSTALLED" -ne 1 ]; then
      info "cloudflared is not installed. Installing it now."
      if ! cf_install_cloudflared; then
        err "Panel installation stopped: cloudflared could not be installed."
        return 1
      fi
      cf_detect
    else
      ok "cloudflared is already installed"
    fi
    if [ "$CF_CONNECTED" -ne 1 ]; then
      info "cloudflared is installed, but no tunnel is connected."
      if ! cf_prompt_tunnel_token; then
        err "Panel installation stopped: a valid Cloudflare tunnel token is required."
        return 1
      fi
      if ! cf_connect_tunnel "$CF_TUNNEL_TOKEN_VALUE"; then
        unset CF_TUNNEL_TOKEN_VALUE
        err "Panel installation stopped: the Cloudflare Tunnel is not connected."
        return 1
      fi
      unset CF_TUNNEL_TOKEN_VALUE
    else
      ok "Cloudflare Tunnel is already connected"
    fi
  fi

  if [ "$access_method" = "cloudflare" ] || [ "$access_method" = "proxy" ]; then
    if [ -z "$domain" ]; then
      require_tty || die "PANEL_DOMAIN is required for ${access_method} access. Example: panel.example.com"
      info "Panel domain:"
      info "Example: panel.example.com"
      while true; do
        domain="$(ask_required "Panel domain")"
        validate_domain "$domain" && break
        warn "Enter a valid domain, for example panel.example.com"
      done
    fi
    validate_domain "$domain" || die "Invalid PANEL_DOMAIN: ${domain}"
    if [ "$access_method" = "cloudflare" ]; then
      cf_route_panel_domain "$domain"
      cf_route_configured="${CF_ROUTE_CONFIGURED:-0}"
    else
      info "Your existing reverse proxy should forward https://${domain} to http://127.0.0.1:80 on this server."
    fi
  fi

  # Step 3: database
  section "Step 3 - PostgreSQL database"
  info "SILENTPANEL stores users, servers and settings in PostgreSQL."
  info "The installer creates the database and user if missing, and reuses working settings if present."
  if postgres_installed; then
    printf "  PostgreSQL: installed / service: %s\n" "$(postgres_active && echo active || echo inactive)"
  else
    printf "  PostgreSQL: not installed (will be installed)\n"
  fi
  if postgres_active; then
    printf "  Database '%s': %s\n" "${DB_NAME:-silentpanel}" "$(db_exists silentpanel && echo exists || echo missing)"
    printf "  User '%s': %s\n" "${DB_USER:-silentpanel}" "$(db_role_exists silentpanel && echo exists || echo missing)"
  fi

  # Step 4: Redis
  section "Step 4 - Redis"
  info "Redis is used for queues and live features. It is installed and started automatically."
  printf "  Redis: %s / service: %s\n" "$(redis_installed && echo installed || echo 'not installed')" "$(redis_active && echo active || echo inactive)"

  # Step 5: admin
  section "Step 5 - Administrator account"
  local skip_admin=0
  if [ -n "${ADMIN_USERNAME:-}" ] && [ -n "${ADMIN_EMAIL:-}" ] && [ -n "${ADMIN_PASSWORD:-}" ]; then
    collect_admin_info || return 1
  elif can_prompt; then
    collect_admin_info || return 1
  else
    # Non-interactive without admin env vars: allowed only if users already exist.
    if [ "$existing" -eq 1 ] && [ -f "$APP_DIR/.env" ] && postgres_active; then
      # shellcheck disable=SC1090
      load_env_file "$APP_DIR/.env"
      DATABASE_URL="${DATABASE_URL:-$(env_get DATABASE_URL "$APP_DIR/.env")}"
      if [ -n "$DATABASE_URL" ] && database_has_users; then
        info "Existing users detected; skipping administrator creation."
        skip_admin=1
      else
        die "Administrator details are required. Set ADMIN_USERNAME, ADMIN_EMAIL and ADMIN_PASSWORD."
      fi
    else
      die "Administrator details are required for a new installation. Set ADMIN_USERNAME, ADMIN_EMAIL and ADMIN_PASSWORD."
    fi
  fi

  # Step 6: summary
  section "Step 6 - Installation summary"
  local web_origin
  web_origin="$(access_origin_for_method "$access_method" "$domain")"
  WEB_ORIGIN_VALUE="$web_origin"
  echo "  Installation directory : ${APP_DIR}"
  echo "  Access method          : ${access_method}"
  if [ -n "$domain" ]; then echo "  Domain                 : ${domain}"; fi
  echo "  Public URL             : ${web_origin}"
  echo "  Database               : PostgreSQL $(postgres_installed && echo installed || echo 'to install') (user/db: silentpanel)"
  echo "  Redis                  : $(redis_installed && echo installed || echo 'to install')"
  if [ "$access_method" = "cloudflare" ]; then
    echo "  Cloudflare             : tunnel connected; panel route $([ "$cf_route_configured" -eq 1 ] && echo automatic || echo manual)"
  else
    echo "  Cloudflare             : not used"
  fi
  echo "  Administrator          : ${ADMIN_USERNAME:-existing users kept}"
  echo "  Components to install  : missing system packages, Node.js if needed, Prisma Client, API, Web, systemd services, Nginx"
  echo "  Components reused      : existing compatible packages, database, Redis, Cloudflare login, repository checkout"
  echo "  Repository             : ${repo_url}"
  if can_prompt; then
    confirm "Start installation now?" || { info "Installation cancelled."; return 0; }
  fi

  # Step 7: execute
  section "Step 7 - Installing"
  maybe_create_swap
  install_base_packages
  install_panel_packages
  install_nodejs
  clone_or_update_repo "$repo_url"

  setup_postgres_database
  setup_redis

  write_app_env
  export DATABASE_URL REDIS_URL
  export NODE_OPTIONS="$(build_node_options)"

  log "Installing npm dependencies"
  if ! (cd "$APP_DIR" && npm install --no-audit --no-fund); then
    die "npm install failed. Check the network connection and the log: ${LOG_FILE}"
  fi
  ok "npm dependencies installed"

  run_migrations

  if [ "$skip_admin" -eq 1 ]; then
    info "Administrator creation skipped (existing users found)"
  else
    create_initial_admin || die "Could not create the administrator account"
    unset ADMIN_PASSWORD
  fi

  log "Building shared package, API and web frontend (memory: ${NODE_OPTIONS})"
  if ! (cd "$APP_DIR" && VITE_API_BASE_URL=/api/v1 NEXT_PUBLIC_API_URL=/api/v1 npm run build); then
    err "Build failed."
    info "On low-memory VPS, enable swap and run the installer again, or run 'silentpanel repair'."
    die "Build failed. No services were started."
  fi
  [ -f "$APP_DIR/apps/api/dist/main.js" ] || die "API build output missing: apps/api/dist/main.js"
  [ -f "$APP_DIR/apps/web/dist/index.html" ] || die "Web build output missing: apps/web/dist/index.html"
  ok "Build completed"

  ensure_service_user
  chown -R "$SERVICE_USER:$SERVICE_USER" "$APP_DIR"
  chmod 600 "$APP_DIR/.env"
  write_panel_env_files
  install_panel_services

  local nginx_domain=""
  if [ "$access_method" = "cloudflare" ] || [ "$access_method" = "proxy" ]; then
    nginx_domain="$domain"
  fi
  configure_nginx "$nginx_domain"

  start_panel_services || die "Panel services failed to start. Check the API/web logs."
  configure_firewall
  install_cli

  # Verify through Nginx as well.
  local public_ok=0
  if health_check "http://127.0.0.1/api/v1/health" 15; then
    ok "Reverse proxy health check passed"
  else
    warn "Direct API health passed, but the Nginx path did not respond yet. Check: nginx -t && systemctl status nginx"
  fi
  if [ "$access_method" = "cloudflare" ]; then
    info "Checking public panel URL https://${domain}/api/v1/health"
    if health_check "https://${domain}/api/v1/health" 45; then
      ok "Panel is reachable at https://${domain}"
      public_ok=1
    else
      warn "Panel is running, but https://${domain} did not respond through Cloudflare yet."
      warn "Check the tunnel Public Hostname (service ${CF_TUNNEL_SERVICE}) and the DNS record for ${domain}."
      info "Manual routing steps:"
      cf_print_manual_routing_instructions "$domain"
    fi
  fi

  section "Installation complete"
  ok "SILENTPANEL Panel is installed at ${APP_DIR}"
  case "$access_method" in
    cloudflare|proxy)
      if [ "$access_method" = "cloudflare" ] && [ "$public_ok" -ne 1 ]; then
        echo "  Panel URL : https://${domain} (not reachable through Cloudflare yet)"
      else
        echo "  Panel URL : https://${domain}"
      fi
      ;;
    ip) echo "  Panel URL : http://$(public_ip)/" ;;
    later) echo "  Panel URL : http://$(public_ip)/ (configure a domain later with 'sudo silentpanel install domain')" ;;
  esac
  [ -n "${ADMIN_USERNAME:-}" ] && [ "$skip_admin" -eq 0 ] && echo "  Admin user: ${ADMIN_USERNAME}"
  echo "  Manage    : sudo silentpanel"
  if systemd_running; then
    echo "  Logs      : journalctl -u silentpanel-api -u silentpanel-web -n 100 --no-pager"
  else
    echo "  Logs      : tail -n 100 /var/log/silentpanel/silentpanel-api.log /var/log/silentpanel/silentpanel-web.log"
  fi
  echo "  Log file  : ${LOG_FILE}"
}
