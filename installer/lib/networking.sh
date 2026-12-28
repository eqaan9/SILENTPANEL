#!/usr/bin/env bash
# Nginx, domain, SSL and firewall configuration.

access_origin_for_method() {
  local method="$1" domain="${2:-}"
  case "$method" in
    cloudflare|proxy)
      printf 'https://%s' "$domain"
      ;;
    ip)
      printf 'http://%s' "$(public_ip)"
      ;;
    later)
      printf 'http://%s' "$(public_ip)"
      ;;
    *)
      printf 'http://localhost:3000'
      ;;
  esac
}

write_nginx_config() {
  local domain="${1:-}"
  local server_name="_"
  if [ -n "$domain" ]; then server_name="$domain"; fi

  cat >/etc/nginx/sites-available/silentpanel <<EOF
# Managed by the SILENTPANEL installer.
server {
    listen 80;
    listen [::]:80;
    server_name ${server_name};

    client_max_body_size 512m;

    location /api/ {
        proxy_pass http://127.0.0.1:3001;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
    }

    location /socket.io/ {
        proxy_pass http://127.0.0.1:3001;
        proxy_http_version 1.1;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_read_timeout 86400;
    }

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
    }
}
EOF
  ln -sf /etc/nginx/sites-available/silentpanel /etc/nginx/sites-enabled/silentpanel
  if [ -L /etc/nginx/sites-enabled/default ] || [ -f /etc/nginx/sites-enabled/default ]; then
    rm -f /etc/nginx/sites-enabled/default
  fi
}

configure_nginx() {
  local domain="${1:-}"
  install_nginx
  write_nginx_config "$domain"
  nginx -t >/dev/null 2>&1 || { nginx -t; die "Nginx configuration test failed"; }
  reload_nginx || die "Could not reload Nginx"
  ok "Nginx reverse proxy is configured"
}

reload_nginx() {
  if systemd_running; then
    timeout 30 systemctl reload nginx && return 0
    timeout 30 systemctl restart nginx && return 0
    return 1
  fi
  if pgrep -x nginx >/dev/null 2>&1; then
    nginx -s reload >/dev/null 2>&1 || nginx >/dev/null 2>&1 || return 1
  else
    nginx >/dev/null 2>&1 || service nginx start >/dev/null 2>&1 || return 1
  fi
  return 0
}

configure_firewall() {
  if command_exists ufw; then
    local status
    status="$(ufw status 2>/dev/null | head -1 || true)"
    if printf '%s' "$status" | grep -qi "Status: active"; then
      ufw allow 80/tcp >/dev/null 2>&1 || true
      ufw allow 443/tcp >/dev/null 2>&1 || true
      ok "Firewall allows ports 80 and 443"
    else
      info "UFW is installed but inactive; no firewall rules changed"
    fi
  fi
}

# Menu option: configure domain + Let's Encrypt SSL for an existing panel.
configure_domain_menu() {
  require_root
  detect_os
  local env_file="$APP_DIR/.env"
  [ -f "$env_file" ] || die "SILENTPANEL is not installed at ${APP_DIR}. Install the panel first."
  load_env_file "$env_file"

  require_tty || return 1
  info "This sets the Nginx domain and requests a free Let's Encrypt certificate."
  info "DNS must point to this server before continuing."
  local domain email ip pub
  while true; do
    domain="$(ask_required "Domain (example: panel.example.com)")"
    validate_domain "$domain" && break
    warn "Enter a valid domain name, for example panel.example.com"
  done
  while true; do
    email="$(ask_required "Email for Let's Encrypt notices")"
    validate_email "$email" && break
    warn "Enter a valid email address"
  done

  ip="$(getent ahostsv4 "$domain" 2>/dev/null | awk 'NR==1{print $1}')"
  [ -n "$ip" ] || ip="$(dig +short "$domain" 2>/dev/null | tail -1)"
  pub="$(public_ip)"
  if [ -z "$ip" ] || [ "$ip" != "$pub" ]; then
    warn "DNS for ${domain} resolves to '${ip:-none}', but this server's IP is '${pub:-unknown}'."
    confirm "Continue anyway?" || { info "Cancelled."; return 0; }
  fi
  confirm "Configure Nginx and request a certificate for ${domain}?" || { info "Cancelled."; return 0; }

  install_certbot
  write_nginx_config "$domain"
  nginx -t >/dev/null 2>&1 || { nginx -t; die "Nginx configuration test failed"; }
  reload_nginx || die "Could not reload Nginx"

  log "Requesting TLS certificate"
  if ! certbot --nginx -d "$domain" --non-interactive --agree-tos -m "$email" --redirect; then
    die "Certbot failed. Check that DNS points to this server and port 80 is reachable."
  fi

  env_set WEB_ORIGIN "https://${domain}" "$env_file"
  local api_url
  api_url="$(env_get NEXT_PUBLIC_API_URL "$env_file")"
  if [ -z "$api_url" ] || [[ "$api_url" == http* ]]; then
    env_set NEXT_PUBLIC_API_URL "/api/v1" "$env_file"
  fi
  write_panel_env_files

  restart_panel_services || true
  local i
  for i in $(seq 1 20); do
    if curl -fsS --max-time 5 "https://${domain}/api/v1/health" >/dev/null 2>&1; then
      ok "Verified HTTPS access at https://${domain}"
      ok "Panel URL: https://${domain}"
      return 0
    fi
    sleep 1
  done
  warn "Certificate installed, but HTTPS health check did not pass yet."
  warn "Check: curl -v https://${domain}/api/v1/health"
  return 1
}
