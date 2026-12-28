#!/usr/bin/env bash
# Systemd services and environment files for the panel.

ensure_service_user() {
  if ! getent group "$SERVICE_USER" >/dev/null 2>&1; then
    groupadd --system "$SERVICE_USER" 2>/dev/null || true
  fi
  if ! id -u "$SERVICE_USER" >/dev/null 2>&1; then
    useradd --system --gid "$SERVICE_USER" --home-dir "$APP_DIR" --shell /usr/sbin/nologin "$SERVICE_USER" \
      || die "Could not create service user '${SERVICE_USER}'"
  fi
  ok "Service user '${SERVICE_USER}' is ready"
}

# write_panel_env_files: create systemd environment files from APP_DIR/.env.
write_panel_env_files() {
  local env_file="$APP_DIR/.env"
  [ -f "$env_file" ] || die "Missing environment file: ${env_file}"
  local web_origin next_public port
  web_origin="$(env_get WEB_ORIGIN "$env_file")"
  web_origin="${web_origin:-http://localhost:3000}"
  next_public="$(env_get NEXT_PUBLIC_API_URL "$env_file")"
  next_public="${next_public:-/api/v1}"
  port="$(env_get PORT "$env_file")"
  port="${port:-3001}"

  mkdir -p /etc/silentpanel
  chmod 750 /etc/silentpanel
  umask 027
  {
    printf 'NODE_ENV=production\n'
    printf 'PORT=%s\n' "$port"
    printf 'WEB_ORIGIN=%s\n' "$web_origin"
    printf 'NEXT_PUBLIC_API_URL=%s\n' "$next_public"
    local key val
    for key in DATABASE_URL REDIS_URL JWT_SECRET SILENTPANEL_ENCRYPTION_KEY OPENAI_API_KEY OPENAI_MODEL STRIPE_SECRET_KEY CURSEFORGE_API_KEY; do
      val="$(env_get "$key" "$env_file")"
      [ -n "$val" ] && printf '%s=%s\n' "$key" "$val"
    done
  } >"${SILENTPANEL_DIR:-/etc/silentpanel}/api.env"
  {
    printf 'NODE_ENV=production\n'
    printf 'PORT=3000\n'
    printf 'WEB_ORIGIN=%s\n' "$web_origin"
    printf 'NEXT_PUBLIC_API_URL=%s\n' "$next_public"
    printf 'VITE_API_BASE_URL=%s\n' "$next_public"
  } >"${SILENTPANEL_DIR:-/etc/silentpanel}/web.env"

  chown root:"$SERVICE_USER" "${SILENTPANEL_DIR:-/etc/silentpanel}/api.env" "${SILENTPANEL_DIR:-/etc/silentpanel}/web.env"
  chmod 640 "${SILENTPANEL_DIR:-/etc/silentpanel}/api.env" "${SILENTPANEL_DIR:-/etc/silentpanel}/web.env"
  umask 022

  # Build-time env for Vite. The browser calls /api/v1 on the same origin.
  printf 'VITE_API_BASE_URL=%s\n' "$next_public" >"$APP_DIR/apps/web/.env.production"
  printf 'NEXT_PUBLIC_API_URL=%s\n' "$next_public" >>"$APP_DIR/apps/web/.env.production"
  chown "$SERVICE_USER:$SERVICE_USER" "$APP_DIR/apps/web/.env.production" 2>/dev/null || true
  chmod 640 "$APP_DIR/apps/web/.env.production"
}

panel_service_start_api() {
  local node_bin
  node_bin="$(command -v node)" || die "node is not installed"
  export PATH="/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin"
  if systemd_running; then
    timeout 60 systemctl restart silentpanel-api
    return $?
  fi
  sp_stop silentpanel-api
  sp_start silentpanel-api "$APP_DIR/apps/api" /etc/silentpanel/api.env "$SERVICE_USER" "$(sp_log_file silentpanel-api)" "$node_bin dist/main.js"
}

panel_service_start_web() {
  local npm_bin
  npm_bin="$(command -v npm)" || die "npm is not installed"
  export PATH="/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin"
  if systemd_running; then
    timeout 60 systemctl restart silentpanel-web
    return $?
  fi
  sp_stop silentpanel-web
  sp_start silentpanel-web "$APP_DIR/apps/web" /etc/silentpanel/web.env "$SERVICE_USER" "$(sp_log_file silentpanel-web)" "$npm_bin run preview"
}

restart_panel_services() {
  if systemd_running; then
    systemctl restart silentpanel-api silentpanel-web 2>/dev/null || true
  else
    panel_service_start_api >/dev/null 2>&1 || true
    panel_service_start_web >/dev/null 2>&1 || true
  fi
}

install_panel_services() {
  local node_bin npm_bin
  node_bin="$(command -v node)" || die "node is not installed"
  npm_bin="$(command -v npm)" || die "npm is not installed"

  if ! systemd_running; then
    mkdir -p "$SP_SUPERVISOR_DIR" "$SP_LOG_DIR"
    ok "systemd is not running; panel services will use the built-in background supervisor"
    return 0
  fi

  cat >/etc/systemd/system/silentpanel-api.service <<EOF
[Unit]
Description=SILENTPANEL API
After=network.target

[Service]
Type=simple
User=${SERVICE_USER}
Group=${SERVICE_USER}
WorkingDirectory=${APP_DIR}/apps/api
Environment=NODE_ENV=production
Environment=PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
EnvironmentFile=/etc/silentpanel/api.env
ExecStart=${node_bin} dist/main.js
Restart=always
RestartSec=5
StandardOutput=journal
StandardError=journal
NoNewPrivileges=true
PrivateTmp=true

[Install]
WantedBy=multi-user.target
EOF

  cat >/etc/systemd/system/silentpanel-web.service <<EOF
[Unit]
Description=SILENTPANEL Web
After=network.target

[Service]
Type=simple
User=${SERVICE_USER}
Group=${SERVICE_USER}
WorkingDirectory=${APP_DIR}/apps/web
Environment=NODE_ENV=production
Environment=PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
EnvironmentFile=/etc/silentpanel/web.env
ExecStart=${npm_bin} run preview
Restart=always
RestartSec=5
StandardOutput=journal
StandardError=journal
NoNewPrivileges=true
PrivateTmp=true

[Install]
WantedBy=multi-user.target
EOF

  systemctl daemon-reload
  systemctl enable silentpanel-api silentpanel-web >/dev/null 2>&1 || true
  ok "Systemd services installed"
}

start_panel_services() {
  panel_service_start_api || die "Failed to start silentpanel-api"
  if ! health_check "http://127.0.0.1:$(env_get PORT "$APP_DIR/.env" 2>/dev/null || echo 3001)/api/v1/health" 40; then
    err "API health check failed"
    if systemd_running; then journalctl -u silentpanel-api -n 40 --no-pager >&2 || true; else tail -n 40 "$(sp_log_file silentpanel-api)" >&2 2>/dev/null || true; fi
    return 1
  fi
  ok "API is healthy"
  panel_service_start_web || die "Failed to start silentpanel-web"
  local i
  for i in $(seq 1 30); do
    if curl -fsS --max-time 5 http://127.0.0.1:3000/ >/dev/null 2>&1; then
      ok "Web frontend is responding"
      return 0
    fi
    sleep 1
  done
  err "Web frontend did not respond on port 3000"
  if systemd_running; then journalctl -u silentpanel-web -n 40 --no-pager >&2 || true; else tail -n 40 "$(sp_log_file silentpanel-web)" >&2 2>/dev/null || true; fi
  return 1
}

install_cli() {
  cat >/usr/local/bin/silentpanel <<'CLI'
#!/usr/bin/env bash
exec bash /opt/silentpanel-installer/installer/install.sh "$@"
CLI
  if [ ! -f /opt/silentpanel-installer/installer/install.sh ]; then
    cat >/usr/local/bin/silentpanel <<CLI
#!/usr/bin/env bash
exec bash "${APP_DIR:-/opt/silentpanel}/installer/install.sh" "\$@"
CLI
  fi
  chmod +x /usr/local/bin/silentpanel
}
