#!/usr/bin/env bash
# Cloudflare DNS (API token) and cloudflared tunnel helpers.

CF_CONFIG_DIR="/etc/cloudflared"
CF_TOKEN_FILE="/etc/silentpanel/cloudflare.token"

cf_detect() {
  CF_INSTALLED=0; CF_AUTH=0; CF_TUNNEL=0; CF_SERVICE=0
  cloudflared_installed && CF_INSTALLED=1
  cloudflared_authenticated && CF_AUTH=1
  cloudflared_tunnel_configured && CF_TUNNEL=1
  cloudflared_service_active && CF_SERVICE=1
  printf "  %-24s %s\n" "cloudflared binary" "$([ "$CF_INSTALLED" -eq 1 ] && echo installed || echo missing)"
  printf "  %-24s %s\n" "Cloudflare login" "$([ "$CF_AUTH" -eq 1 ] && echo authenticated || echo 'not authenticated')"
  printf "  %-24s %s\n" "Tunnel config" "$([ "$CF_TUNNEL" -eq 1 ] && echo present || echo missing)"
  printf "  %-24s %s\n" "cloudflared service" "$([ "$CF_SERVICE" -eq 1 ] && echo active || echo inactive)"
}

cf_install_cloudflared() {
  if cloudflared_installed; then
    ok "cloudflared is already installed"
    return 0
  fi
  log "Installing cloudflared from the official Cloudflare package repository"
  install_base_packages
  mkdir -p /etc/apt/keyrings
  if ! curl -fsSL https://pkg.cloudflare.com/cloudflare-main.gpg -o /tmp/cloudflare-main.gpg; then
    die "Could not download the Cloudflare package key. Check network access."
  fi
  gpg --dearmor --yes -o /etc/apt/keyrings/cloudflare-main.gpg /tmp/cloudflare-main.gpg || die "Could not import Cloudflare package key"
  rm -f /tmp/cloudflare-main.gpg
  chmod a+r /etc/apt/keyrings/cloudflare-main.gpg
  echo "deb [signed-by=/etc/apt/keyrings/cloudflare-main.gpg] https://pkg.cloudflare.com/cloudflared any main" \
    >/etc/apt/sources.list.d/cloudflared.list
  apt_install cloudflared
  cloudflared_installed || die "cloudflared installation failed"
  ok "cloudflared installed: $(cloudflared --version 2>/dev/null | head -1)"
}

cf_login() {
  if cloudflared_authenticated; then
    ok "Cloudflare is already authenticated"
    return 0
  fi
  install_base_packages
  cloudflared_installed || die "cloudflared is not installed"
  require_tty || {
    err "Cloudflare login needs a browser and a terminal."
    err "Run 'cloudflared tunnel login' on this server, then run the installer again."
    return 1
  }
  section "Cloudflare authentication"
  info "cloudflared will print a URL. Open it in a browser, pick your domain, and approve access."
  info "No password is collected by this installer."
  if ! cloudflared tunnel login; then
    warn "Cloudflare login did not complete."
    info "You can retry with: cloudflared tunnel login"
    return 1
  fi
  if ! cloudflared_authenticated; then
    warn "Login certificate was not found. Authentication is not complete."
    info "Retry with: cloudflared tunnel login"
    return 1
  fi
  ok "Cloudflare authentication verified"
}

cf_list_tunnels_json() {
  cloudflared tunnel list --output json 2>/dev/null || cloudflared tunnel list -o json 2>/dev/null || true
}

cf_find_tunnel_id() {
  local name="$1" json
  json="$(cf_list_tunnels_json)"
  [ -n "$json" ] || return 0
  printf '%s' "$json" | python3 -c '
import json, sys
name = sys.argv[1]
try:
    data = json.load(sys.stdin)
except Exception:
    sys.exit(0)
if not isinstance(data, list):
    data = data.get("result", []) if isinstance(data, dict) else []
for t in data:
    if isinstance(t, dict) and t.get("name") == name:
        print(t.get("id", ""))
        break
' "$name"
}

# Set up a locally-managed cloudflared tunnel for the panel domain.
cf_setup_tunnel() {
  local domain="${1:-}"
  local tunnel_name="${CF_TUNNEL_NAME:-silentpanel}"

  if ! validate_domain "$domain"; then
    die "Invalid domain: ${domain:-empty}. Example: panel.example.com"
  fi

  cf_install_cloudflared
  cf_detect
  if [ "$CF_AUTH" -ne 1 ]; then
    cf_login || die "Cloudflare authentication is required before tunnel setup."
  fi

  local existing_cfg=""
  [ -f "$CF_CONFIG_DIR/config.yml" ] && existing_cfg="$CF_CONFIG_DIR/config.yml"
  [ -f "$CF_CONFIG_DIR/config.yaml" ] && existing_cfg="$CF_CONFIG_DIR/config.yaml"
  if [ -n "$existing_cfg" ]; then
    if grep -q "hostname: ${domain}$" "$existing_cfg" 2>/dev/null && [ "$CF_SERVICE" -eq 1 ]; then
      ok "Tunnel already configured for ${domain}"
      if systemctl is-active --quiet cloudflared; then
        ok "cloudflared service is active"
      fi
      return 0
    fi
    if can_prompt && ! confirm "An existing cloudflared config was found. Reconfigure it for ${domain}?"; then
      info "Kept existing tunnel configuration."
      return 0
    fi
    cp "$existing_cfg" "${existing_cfg}.bak.$(date +%s)"
  fi

  local uuid=""
  uuid="$(cf_find_tunnel_id "$tunnel_name")"
  if [ -n "$uuid" ]; then
    ok "Reusing existing tunnel '${tunnel_name}' (${uuid})"
  else
    log "Creating tunnel '${tunnel_name}'"
    local created
    if ! created="$(cloudflared tunnel create "$tunnel_name" 2>&1)"; then
      err "Could not create tunnel: ${created}"
      return 1
    fi
    uuid="$(printf '%s' "$created" | grep -oE '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}' | tail -1)"
    [ -n "$uuid" ] || uuid="$(cf_find_tunnel_id "$tunnel_name")"
    [ -n "$uuid" ] || die "Tunnel was created but its ID could not be determined. Run: cloudflared tunnel list"
    ok "Created tunnel '${tunnel_name}' (${uuid})"
  fi

  local creds_src="${HOME:-/root}/.cloudflared/${uuid}.json"
  [ -f "$creds_src" ] || die "Tunnel credentials file not found: ${creds_src}"
  mkdir -p "$CF_CONFIG_DIR"
  chmod 700 "$CF_CONFIG_DIR"
  cp "$creds_src" "$CF_CONFIG_DIR/${uuid}.json"
  chmod 600 "$CF_CONFIG_DIR/${uuid}.json"
  local cert_src=""
  for cert_src in "${HOME:-/root}/.cloudflared/cert.pem" /root/.cloudflared/cert.pem; do
    if [ -s "$cert_src" ]; then
      cp "$cert_src" "$CF_CONFIG_DIR/cert.pem"
      chmod 600 "$CF_CONFIG_DIR/cert.pem"
      break
    fi
  done

  cat >"$CF_CONFIG_DIR/config.yml" <<EOF
# Managed by the SILENTPANEL installer.
tunnel: ${uuid}
credentials-file: ${CF_CONFIG_DIR}/${uuid}.json
ingress:
  - hostname: ${domain}
    service: http://localhost:80
  - service: http_status:404
EOF
  chmod 600 "$CF_CONFIG_DIR/config.yml"

  log "Routing DNS ${domain} to tunnel '${tunnel_name}'"
  local route_out=""
  if route_out="$(cloudflared tunnel route dns "$tunnel_name" "$domain" 2>&1)"; then
    if printf '%s' "$route_out" | grep -qiE "already|exists"; then
      ok "Existing DNS route reused for ${domain}"
    else
      ok "DNS route created for ${domain}"
    fi
  elif printf '%s' "$route_out" | grep -qiE "already exists|exists"; then
    ok "DNS route already exists for ${domain}"
  else
    warn "DNS route command reported an error: $(printf '%s' "$route_out" | head -1)"
    warn "Check the CNAME record for ${domain} in the Cloudflare dashboard."
  fi

  if systemctl list-unit-files 2>/dev/null | grep -q '^cloudflared\.service'; then
    timeout 60 systemctl restart cloudflared || die "Could not restart cloudflared"
  else
    log "Installing cloudflared service"
    cloudflared service install >/dev/null 2>&1 || die "cloudflared service install failed"
  fi
  systemctl enable cloudflared >/dev/null 2>&1 || true
  timeout 30 systemctl start --no-block cloudflared >/dev/null 2>&1 || true
  sleep 3

  if ! systemctl is-active --quiet cloudflared; then
    err "cloudflared service is not active"
    journalctl -u cloudflared -n 30 --no-pager >&2 || true
    return 1
  fi

  local i connected=0 cf_logs=""
  for i in $(seq 1 20); do
    cf_logs="$(journalctl -u cloudflared --no-pager -n 80 2>/dev/null || true)"
    if printf '%s' "$cf_logs" | grep -qi "Registered tunnel connection"; then
      connected=1; break
    fi
    sleep 1
  done
  if [ "$connected" -eq 1 ]; then
    ok "Tunnel is connected and verified for https://${domain}"
  else
    warn "cloudflared is running, but a tunnel connection was not confirmed yet."
    warn "Check logs: journalctl -u cloudflared -n 50 --no-pager"
  fi
}

run_cloudflared_menu() {
  require_root
  detect_os
  section "Cloudflare Tunnel"
  info "This installs cloudflared (if missing), logs in to Cloudflare, creates or reuses"
  info "a tunnel, and routes your panel domain to this server."
  cf_detect
  local domain="${PANEL_DOMAIN:-}"
  if ! can_prompt; then
    [ -n "$domain" ] || die "PANEL_DOMAIN is required in non-interactive mode. Example: PANEL_DOMAIN=panel.example.com"
  elif [ -z "$domain" ]; then
    while true; do
      domain="$(ask_required "Panel domain (example: panel.example.com)")"
      validate_domain "$domain" && break
      warn "Enter a valid domain, for example panel.example.com"
    done
  fi
  confirm "Set up the Cloudflare Tunnel for ${domain}?" || { info "Cancelled."; return 0; }
  cf_install_cloudflared
  cf_login || return 1
  cf_setup_tunnel "$domain"
}

# Token-based DNS configuration (Zone:DNS:Edit + Zone:Read).
cf_configure_dns() {
  require_root
  section "Cloudflare DNS"
  info "This creates or updates one A record using a Cloudflare API token."
  info "Required token permission: Zone - DNS - Edit, plus Zone - Read."
  install_base_packages

  local token="${CF_API_TOKEN:-}"
  if [ -z "$token" ] && [ -s "$CF_TOKEN_FILE" ]; then
    token="$(cat "$CF_TOKEN_FILE")"
    info "Using the stored Cloudflare API token from ${CF_TOKEN_FILE}"
  fi
  if [ -z "$token" ]; then
    require_tty || { err "Set CF_API_TOKEN for non-interactive DNS setup."; return 1; }
    token="$(ask_secret "Cloudflare API token (hidden)")"
  fi
  [ -n "$token" ] || die "Cloudflare API token is required"

  local verify
  verify="$(curl -fsS --max-time 10 "https://api.cloudflare.com/client/v4/user/tokens/verify" -H "Authorization: Bearer ${token}" 2>/dev/null || true)"
  if ! printf '%s' "$verify" | python3 -c 'import json,sys; d=json.load(sys.stdin); sys.exit(0 if d.get("success") and d.get("result",{}).get("status")=="active" else 1)' 2>/dev/null; then
    die "Cloudflare token verification failed. Check the token and its permissions."
  fi
  ok "Cloudflare API token verified"

  local zone="${CF_ZONE:-}" fqdn="${PANEL_DOMAIN:-}" ip="${PUBLIC_ADDRESS:-}"
  if [ -z "$zone" ] && can_prompt; then
    zone="$(ask_required "Cloudflare zone (your root domain, example: example.com)")"
  fi
  if [ -z "$fqdn" ] && can_prompt; then
    fqdn="$(ask_required "Full domain for the panel (example: panel.example.com)")"
  fi
  [ -n "$zone" ] || die "CF_ZONE is required (example: example.com)"
  [ -n "$fqdn" ] || fqdn="$zone"
  validate_domain "$fqdn" || die "Invalid domain: ${fqdn}"
  if [ -z "$ip" ]; then
    ip="$(public_ip)"
    if can_prompt; then
      ip="$(ask "Server public IP" "$ip")"
    fi
  fi
  [ -n "$ip" ] || die "Could not determine the server public IP. Set PUBLIC_ADDRESS."

  local zone_json zone_id
  zone_json="$(curl -fsS --max-time 10 "https://api.cloudflare.com/client/v4/zones?name=${zone}" -H "Authorization: Bearer ${token}")" || die "Cloudflare zone lookup failed"
  zone_id="$(printf '%s' "$zone_json" | python3 -c 'import json,sys; d=json.load(sys.stdin); r=d.get("result") or []; print(r[0]["id"] if r else "")')"
  [ -n "$zone_id" ] || die "Zone '${zone}' was not found in this Cloudflare account."

  local rec_json rec_id rec_content
  rec_json="$(curl -fsS --max-time 10 "https://api.cloudflare.com/client/v4/zones/${zone_id}/dns_records?type=A&name=${fqdn}" -H "Authorization: Bearer ${token}")" || die "Cloudflare DNS record lookup failed"
  rec_id="$(printf '%s' "$rec_json" | python3 -c 'import json,sys; d=json.load(sys.stdin); r=d.get("result") or []; print(r[0]["id"] if r else "")')"
  rec_content="$(printf '%s' "$rec_json" | python3 -c 'import json,sys; d=json.load(sys.stdin); r=d.get("result") or []; print(r[0].get("content","") if r else "")')"

  if [ -n "$rec_id" ]; then
    if [ "$rec_content" = "$ip" ]; then
      ok "DNS record already exists: ${fqdn} -> ${ip}"
    else
      warn "A record for ${fqdn} already exists and points to ${rec_content}."
      if can_prompt && confirm "Update it to point to ${ip}?"; then
        curl -fsS --max-time 10 -X PATCH "https://api.cloudflare.com/client/v4/zones/${zone_id}/dns_records/${rec_id}" \
          -H "Authorization: Bearer ${token}" -H "Content-Type: application/json" \
          --data "{\"type\":\"A\",\"name\":\"${fqdn}\",\"content\":\"${ip}\",\"ttl\":300,\"proxied\":true}" >/dev/null \
          || die "Could not update the DNS record"
        ok "Updated DNS record: ${fqdn} -> ${ip}"
      else
        info "Kept the existing DNS record."
      fi
    fi
  else
    log "Creating DNS record ${fqdn} -> ${ip}"
    curl -fsS --max-time 10 -X POST "https://api.cloudflare.com/client/v4/zones/${zone_id}/dns_records" \
      -H "Authorization: Bearer ${token}" -H "Content-Type: application/json" \
      --data "{\"type\":\"A\",\"name\":\"${fqdn}\",\"content\":\"${ip}\",\"ttl\":300,\"proxied\":true}" >/dev/null \
      || die "Could not create the DNS record"
    ok "Created DNS record: ${fqdn} -> ${ip}"
  fi

  # Verify the record actually exists now.
  local check
  check="$(curl -fsS --max-time 10 "https://api.cloudflare.com/client/v4/zones/${zone_id}/dns_records?type=A&name=${fqdn}" -H "Authorization: Bearer ${token}" 2>/dev/null || true)"
  if printf '%s' "$check" | python3 -c 'import json,sys; d=json.load(sys.stdin); r=d.get("result") or []; sys.exit(0 if any(x.get("content")==sys.argv[1] for x in r) else 1)' "$ip" 2>/dev/null; then
    ok "Verified DNS record: ${fqdn} -> ${ip}"
  else
    warn "DNS record could not be verified. Check the Cloudflare dashboard."
  fi

  mkdir -p /etc/silentpanel
  umask 077
  printf '%s' "$token" >"$CF_TOKEN_FILE"
  chmod 600 "$CF_TOKEN_FILE"
  umask 022
  ok "Cloudflare API token stored with mode 600 (not printed)"
  info "After DNS is active, configure SSL with the domain option or Cloudflare proxy."
}
