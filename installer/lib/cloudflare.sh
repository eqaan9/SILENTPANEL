#!/usr/bin/env bash
# Cloudflare Tunnel helpers (remotely-managed, token-based tunnels).
# This module never prints or logs tunnel tokens or API tokens.

CF_CONFIG_DIR="/etc/cloudflared"
CF_ENV_FILE="/etc/silentpanel/cloudflared.env"
CF_UNIT_FILE="/etc/systemd/system/cloudflared.service"
CF_LOG_FILE="/var/log/silentpanel/cloudflared.log"
CF_TUNNEL_SERVICE="http://localhost:80"
CF_TUNNEL_TOKEN_VALUE=""
CF_LAST_ERROR=""
CF_API_RESPONSE=""
CF_API_HTTP_CODE=""

# ---------------------------------------------------------------------------
# Detection (systemd-aware)
# ---------------------------------------------------------------------------

cf_journal() {
  local since="${1:-}"
  if systemd_running; then
    if [ -n "$since" ]; then
      journalctl -u cloudflared --since "@${since}" --no-pager -n 200 2>/dev/null || true
    else
      journalctl -u cloudflared --no-pager -n 200 2>/dev/null || true
    fi
    return 0
  fi
  [ -f "$CF_LOG_FILE" ] || return 0
  if [ -n "$since" ]; then
    tail -n 400 "$CF_LOG_FILE" 2>/dev/null | awk -v t="$since" '
      match($0, /^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9:]{8}/) {
        cmd = "date -d \"" substr($0, 1, 19) "\" +%s 2>/dev/null"
        cmd | getline ts; close(cmd)
        if (ts + 0 >= t + 0) print
        next
      }
      { print }
    ' || true
  else
    tail -n 200 "$CF_LOG_FILE" 2>/dev/null || true
  fi
}

cf_journal_has_registration() {
  local since="${1:-}"
  cf_journal "$since" | awk '
    BEGIN { state = 0 }
    tolower($0) ~ /registered tunnel connection/ { state = 1 }
    tolower($0) ~ /unregistered tunnel connection/ { state = 0 }
    tolower($0) ~ /provided tunnel token is not valid/ { state = 0 }
    tolower($0) ~ /failed to (run|connect) the tunnel/ { state = 0 }
    END { exit (state == 1 ? 0 : 1) }
  '
}

cloudflared_token_configured() {
  [ -s "$CF_ENV_FILE" ] && grep -qE '^TUNNEL_TOKEN=.+' "$CF_ENV_FILE"
}

# True when the service is active and the logs show a tunnel registration.
# Works with systemd (journald) and with the built-in background supervisor.
cloudflared_connected() {
  service_active cloudflared || return 1
  cf_journal_has_registration
}

cloudflared_service_state() {
  if service_active cloudflared; then
    if cloudflared_connected; then
      printf 'active (connected)'
    else
      printf 'active (connection not confirmed)'
    fi
  elif systemd_running; then
    if [ -f "$CF_UNIT_FILE" ] || systemctl cat cloudflared.service >/dev/null 2>&1; then
      printf 'inactive'
    else
      printf 'not installed'
    fi
  elif declare -F sp_status_label >/dev/null 2>&1; then
    sp_status_label cloudflared
  else
    printf 'not installed'
  fi
}

cloudflared_connection_state() {
  if cloudflared_connected; then
    printf 'connected'
  else
    printf 'not connected'
  fi
}

cf_detect() {
  CF_INSTALLED=0; CF_SYSTEMD=0; CF_TOKEN=0; CF_SERVICE=0; CF_CONNECTED=0
  if cloudflared_installed; then CF_INSTALLED=1; fi
  if systemd_running; then CF_SYSTEMD=1; fi
  if cloudflared_token_configured; then CF_TOKEN=1; fi
  if service_active cloudflared; then CF_SERVICE=1; fi
  if cloudflared_connected; then CF_CONNECTED=1; fi
  printf "  %-24s %s\n" "cloudflared binary" "$([ "$CF_INSTALLED" -eq 1 ] && echo installed || echo missing)"
  printf "  %-24s %s\n" "process manager" "$([ "$CF_SYSTEMD" -eq 1 ] && echo systemd || echo 'built-in supervisor')"
  printf "  %-24s %s\n" "cloudflared service" "$(cloudflared_service_state)"
  printf "  %-24s %s\n" "tunnel token" "$([ "$CF_TOKEN" -eq 1 ] && echo stored || echo 'not stored')"
  printf "  %-24s %s\n" "tunnel connection" "$(cloudflared_connection_state)"
}

# ---------------------------------------------------------------------------
# Token helpers
# ---------------------------------------------------------------------------

cf_token_field() {
  local field="$1"
  python3 -c '
import base64, json, sys
field = sys.argv[1]
raw = sys.stdin.read().strip()
if not raw:
    sys.exit(1)
raw = raw.replace("+", "-").replace("/", "_")
raw += "=" * (-len(raw) % 4)
try:
    data = json.loads(base64.urlsafe_b64decode(raw.encode()).decode())
except Exception:
    sys.exit(1)
val = data.get(field, "")
if not isinstance(val, str) or not val:
    sys.exit(1)
print(val)
' "$field"
}

cf_validate_token() {
  local token="$1"
  [ -n "$token" ] || return 1
  [[ "$token" =~ ^[A-Za-z0-9_+/=-]+$ ]] || return 1
  local account tunnel secret
  account="$(printf '%s' "$token" | cf_token_field a 2>/dev/null || true)"
  tunnel="$(printf '%s' "$token" | cf_token_field t 2>/dev/null || true)"
  secret="$(printf '%s' "$token" | cf_token_field s 2>/dev/null || true)"
  [ -n "$account" ] && [ -n "$tunnel" ] && [ -n "$secret" ] || return 1
  [[ "$tunnel" =~ ^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$ ]] || return 1
  return 0
}

cf_stored_token() {
  [ -f "$CF_ENV_FILE" ] || return 0
  awk -F= '$1=="TUNNEL_TOKEN"{sub(/^[^=]*=/,""); print; exit}' "$CF_ENV_FILE"
}

cf_tunnel_id_from_stored_token() {
  local token
  token="$(cf_stored_token || true)"
  [ -n "$token" ] || return 0
  printf '%s' "$token" | cf_token_field t 2>/dev/null || true
}

cf_prompt_tunnel_token() {
  local token="${CLOUDFLARE_TUNNEL_TOKEN:-${TUNNEL_TOKEN:-}}"
  if [ -z "$token" ]; then
    if can_prompt; then
      section "Cloudflare Tunnel token"
      info "Open the Cloudflare dashboard: Zero Trust / Networking > Tunnels."
      info "Create a Cloudflared tunnel or open your tunnel, then copy the tunnel token."
      info "The token starts with 'eyJ' and is on the tunnel Overview page or connector setup screen."
      while true; do
        token="$(ask_secret "Tunnel token (hidden)")"
        if cf_validate_token "$token"; then
          break
        fi
        warn "That is not a valid Cloudflare tunnel token."
        can_prompt || return 1
      done
    else
      err "A Cloudflare tunnel token is required."
      err "Set CLOUDFLARE_TUNNEL_TOKEN (or TUNNEL_TOKEN) and run again."
      return 1
    fi
  elif ! cf_validate_token "$token"; then
    err "The supplied Cloudflare tunnel token is not valid."
    return 1
  fi
  CF_TUNNEL_TOKEN_VALUE="$token"
  return 0
}

# ---------------------------------------------------------------------------
# Installation of cloudflared
# ---------------------------------------------------------------------------

cf_cloudflared_usable() {
  cloudflared_installed && cloudflared --version >/dev/null 2>&1
}

cf_try_apt_repo() {
  local err="" key_tmp
  mkdir -p /etc/apt/keyrings
  key_tmp="$(mktemp)"
  if ! err="$(curl -fsSL --max-time 30 https://pkg.cloudflare.com/cloudflare-main.gpg -o "$key_tmp" 2>&1)"; then
    rm -f "$key_tmp"
    CF_LAST_ERROR="package repository unreachable (could not download package key): ${err:-unknown error}"
    return 1
  fi
  if ! err="$(gpg --dearmor --yes -o /etc/apt/keyrings/cloudflare-main.gpg "$key_tmp" 2>&1)"; then
    rm -f "$key_tmp"
    CF_LAST_ERROR="could not import package key: ${err:-unknown error}"
    return 1
  fi
  rm -f "$key_tmp"
  chmod a+r /etc/apt/keyrings/cloudflare-main.gpg
  printf 'deb [signed-by=/etc/apt/keyrings/cloudflare-main.gpg] https://pkg.cloudflare.com/cloudflared any main\n' \
    >/etc/apt/sources.list.d/cloudflared.list

  if ! err="$(apt-get update -qq 2>&1)"; then
    rm -f /etc/apt/sources.list.d/cloudflared.list
    apt-get update -qq >/dev/null 2>&1 || true
    CF_LAST_ERROR="package repository unreachable: $(printf '%s' "$err" | tail -n 3 | tr '\n' ' ')"
    return 1
  fi
  if ! err="$(apt-get install -y --no-install-recommends cloudflared 2>&1)"; then
    CF_LAST_ERROR="package installation failed: $(printf '%s' "$err" | tail -n 3 | tr '\n' ' ')"
    return 1
  fi
  if ! cf_cloudflared_usable; then
    CF_LAST_ERROR="package installation finished but the cloudflared command is missing or broken"
    return 1
  fi
  ok "cloudflared installed from the Cloudflare package repository: $(cloudflared --version 2>/dev/null | head -1)"
  return 0
}

cf_release_asset_base() {
  local arch="${ARCH:-}"
  [ -n "$arch" ] || arch="$(dpkg --print-architecture 2>/dev/null || true)"
  case "$arch" in
    amd64|x86_64) printf 'cloudflared-linux-amd64' ;;
    arm64|aarch64) printf 'cloudflared-linux-arm64' ;;
    arm|armv7l|armhf) printf 'cloudflared-linux-arm' ;;
    386|i386|i686) printf 'cloudflared-linux-386' ;;
    *) return 1 ;;
  esac
}

cf_release_expected_sha() {
  local asset="$1"
  curl -fsSL --max-time 20 https://api.github.com/repos/cloudflare/cloudflared/releases/latest 2>/dev/null \
    | python3 -c '
import json, re, sys
asset = sys.argv[1]
try:
    data = json.load(sys.stdin)
except Exception:
    sys.exit(1)
body = data.get("body") or ""
m = re.search(re.escape(asset) + r":\s*([0-9a-fA-F]{64})", body)
if not m:
    sys.exit(1)
print(m.group(1).lower())
' "$asset" 2>/dev/null || true
}

cf_download_release_asset() {
  local asset="$1" dest="$2" url expected actual
  url="https://github.com/cloudflare/cloudflared/releases/latest/download/${asset}"
  if ! curl -fsSL --retry 2 --max-time 300 "$url" -o "$dest"; then
    CF_LAST_ERROR="could not download ${url}"
    return 1
  fi
  expected="$(cf_release_expected_sha "$asset")"
  if [ -n "$expected" ]; then
    actual="$(sha256sum "$dest" | awk '{print $1}')"
    if [ "$actual" != "$expected" ]; then
      CF_LAST_ERROR="checksum mismatch for ${asset}"
      return 1
    fi
    ok "Verified official SHA256 checksum for ${asset}"
  else
    warn "Could not read the official checksum for ${asset}; the download used HTTPS only."
  fi
  return 0
}

cf_try_release_deb() {
  local base deb_asset tmpdir deb deb_arch host_arch err
  if ! base="$(cf_release_asset_base)"; then
    CF_LAST_ERROR="unsupported CPU architecture for Cloudflare release files"
    return 1
  fi
  deb_asset="${base}.deb"
  tmpdir="$(mktemp -d)"
  deb="${tmpdir}/${deb_asset}"
  if ! cf_download_release_asset "$deb_asset" "$deb"; then
    rm -rf "$tmpdir"
    return 1
  fi
  if ! command_exists dpkg-deb; then
    rm -rf "$tmpdir"
    CF_LAST_ERROR="dpkg-deb is not available"
    return 1
  fi
  deb_arch="$(dpkg-deb -f "$deb" Architecture 2>/dev/null || true)"
  host_arch="$(dpkg --print-architecture 2>/dev/null || true)"
  if [ -n "$deb_arch" ] && [ "$deb_arch" != "all" ] && [ -n "$host_arch" ] && [ "$deb_arch" != "$host_arch" ]; then
    rm -rf "$tmpdir"
    CF_LAST_ERROR="release package architecture ${deb_arch} does not match this system (${host_arch})"
    return 1
  fi
  if ! err="$(dpkg -i "$deb" 2>&1)"; then
    rm -rf "$tmpdir"
    CF_LAST_ERROR="release package install failed: $(printf '%s' "$err" | tail -n 3 | tr '\n' ' ')"
    return 1
  fi
  rm -rf "$tmpdir"
  if ! cf_cloudflared_usable; then
    CF_LAST_ERROR="release package installed but the cloudflared command is missing or broken"
    return 1
  fi
  ok "cloudflared installed from the official Cloudflare .deb release: $(cloudflared --version 2>/dev/null | head -1)"
  return 0
}

cf_try_release_binary() {
  local base tmpdir bin err
  if ! base="$(cf_release_asset_base)"; then
    CF_LAST_ERROR="unsupported CPU architecture for Cloudflare release files"
    return 1
  fi
  tmpdir="$(mktemp -d)"
  bin="${tmpdir}/${base}"
  if ! cf_download_release_asset "$base" "$bin"; then
    rm -rf "$tmpdir"
    return 1
  fi
  if ! err="$(install -m 0755 "$bin" /usr/local/bin/cloudflared 2>&1)"; then
    rm -rf "$tmpdir"
    CF_LAST_ERROR="could not install release binary: ${err}"
    return 1
  fi
  rm -rf "$tmpdir"
  if ! cf_cloudflared_usable; then
    CF_LAST_ERROR="release binary installed but the cloudflared command is missing or broken"
    return 1
  fi
  ok "cloudflared installed from the official Cloudflare binary release: $(cloudflared --version 2>/dev/null | head -1)"
  return 0
}

# cf_install_cloudflared: install from the official package repository, then
# fall back to the official Cloudflare release artifacts. Returns non-zero if
# the binary is still missing. Never disables TLS verification.
cf_install_cloudflared() {
  if cf_cloudflared_usable; then
    ok "cloudflared is already installed: $(cloudflared --version 2>/dev/null | head -1)"
    return 0
  fi
  if cloudflared_installed; then
    warn "A cloudflared command exists but does not run. Trying a fresh install."
  fi
  install_base_packages
  CF_LAST_ERROR=""
  if cf_try_apt_repo; then
    return 0
  fi
  local repo_err="$CF_LAST_ERROR"
  warn "Cloudflare package repository install failed: ${repo_err}"
  info "Trying the official Cloudflare release files from GitHub."
  if cf_try_release_deb; then
    return 0
  fi
  local deb_err="$CF_LAST_ERROR"
  warn "Cloudflare .deb release install failed: ${deb_err}"
  if cf_try_release_binary; then
    return 0
  fi
  local bin_err="$CF_LAST_ERROR"
  err "Could not install cloudflared from any official Cloudflare source."
  err "  Package repository : ${repo_err}"
  err "  Release .deb       : ${deb_err}"
  err "  Release binary     : ${bin_err}"
  err "Check HTTPS access to pkg.cloudflare.com and github.com, then retry."
  return 1
}

# ---------------------------------------------------------------------------
# Connect the tunnel
# ---------------------------------------------------------------------------

cf_install_unit() {
  local bin
  cf_cloudflared_usable || return 1
  bin="$(command -v cloudflared)"
  cat >"$CF_UNIT_FILE" <<EOF
# Managed by the SILENTPANEL installer.
[Unit]
Description=Cloudflare Tunnel (cloudflared)
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
EnvironmentFile=${CF_ENV_FILE}
ExecStart=${bin} tunnel --no-autoupdate run
Restart=always
RestartSec=5
NoNewPrivileges=true
PrivateTmp=true
StandardOutput=journal
StandardError=journal

[Install]
WantedBy=multi-user.target
EOF
  chmod 644 "$CF_UNIT_FILE"
  systemctl daemon-reload
  systemctl enable cloudflared >/dev/null 2>&1 || true
}

cf_save_token() {
  local token="$1" tmp
  mkdir -p /etc/silentpanel
  chmod 750 /etc/silentpanel 2>/dev/null || true
  umask 077
  tmp="$(mktemp /etc/silentpanel/.cloudflared.env.XXXXXX)"
  printf 'TUNNEL_TOKEN=%s\n' "$token" >"$tmp"
  chmod 600 "$tmp"
  mv -f "$tmp" "$CF_ENV_FILE"
  chmod 600 "$CF_ENV_FILE"
  umask 022
}

# cf_connect_tunnel <token> [timeout-seconds]
cf_connect_tunnel() {
  local token="$1" wait_seconds="${2:-40}"
  if ! cf_cloudflared_usable; then
    err "cloudflared is not installed. Install it before connecting the tunnel."
    return 1
  fi
  if ! cf_validate_token "$token"; then
    err "The Cloudflare tunnel token is not valid."
    return 1
  fi

  local had_env=0 had_unit=0 backup_env="" backup_unit="" tmp
  if [ -f "$CF_ENV_FILE" ]; then
    had_env=1
    backup_env="$(mktemp)"
    cp -p "$CF_ENV_FILE" "$backup_env"
  fi
  if [ -f "$CF_UNIT_FILE" ]; then
    had_unit=1
    backup_unit="$(mktemp)"
    cp -p "$CF_UNIT_FILE" "$backup_unit"
  fi

  cf_save_token "$token"
  local cf_bin start_ts i connected=0
  cf_bin="$(command -v cloudflared)"
  start_ts="$(date +%s)"
  if systemd_running; then
    if ! cf_install_unit; then
      err "Could not install the cloudflared systemd service."
      [ "$had_env" -eq 1 ] && mv -f "$backup_env" "$CF_ENV_FILE" && chmod 600 "$CF_ENV_FILE"
      return 1
    fi
    timeout 30 systemctl restart cloudflared >/dev/null 2>&1 || true
  else
    mkdir -p /var/log/silentpanel
    touch "$CF_LOG_FILE"
    if declare -F sp_stop >/dev/null 2>&1; then
      sp_stop cloudflared
      start_ts="$(date +%s)"
      sp_start cloudflared "/" "$CF_ENV_FILE" root "$CF_LOG_FILE" "$cf_bin tunnel --no-autoupdate run" || {
        err "Could not start cloudflared under the built-in background supervisor."
        return 1
      }
    else
      nohup "$cf_bin" tunnel --no-autoupdate run >>"$CF_LOG_FILE" 2>&1 &
      echo $! >/run/silentpanel-cloudflared.pid 2>/dev/null || true
    fi
  fi

  for i in $(seq 1 "$wait_seconds"); do
    if service_active cloudflared 2>/dev/null || [ -n "${pid_alive:-}" ]; then
      if cf_journal_has_registration "$start_ts"; then
        connected=1
        break
      fi
    fi
    sleep 1
  done

  if [ "$connected" -eq 1 ]; then
    ok "Cloudflare Tunnel is connected and verified"
    [ -n "$backup_env" ] && rm -f "$backup_env"
    [ -n "$backup_unit" ] && rm -f "$backup_unit"
    return 0
  fi

  err "Cloudflare Tunnel connection was not verified."
  local logs
  logs="$(cf_journal "$start${token}|[redacted]|g")"
  if [ -n "$logs" ]; then
    printf '%s\n' "$logs" >&2
  fi

  if [ "$had_env" -eq 1 ]; then
    mv -f "$backup_env" "$CF_ENV_FILE"
    chmod 600 "$CF_ENV_FILE"
    if [ "$had_unit" -eq 1 ]; then
      mv -f "$backup_unit" "$CF_UNIT_FILE"
    fi
    if systemd_running; then
      timeout 30 systemctl restart cloudflared >/dev/null 2>&1 || true
    elif declare -F sp_stop >/dev/null 2>&1; then
      sp_stop cloudflared
      sp_start cloudflared "/" "$CF_ENV_FILE" root "$CF_LOG_FILE" "$cf_bin tunnel --no-autoupdate run" >/dev/null 2>&1 || true
    fi
    warn "Restored the previous tunnel configuration."
  else
    rm -f "$CF_ENV_FILE" "$CF_UNIT_FILE"
    if systemd_running; then
      systemctl stop cloudflared >/dev/null 2>&1 || true
      systemctl disable cloudflared >/dev/null 2>&1 || true
      systemctl daemon-reload >/dev/null 2>&1 || true
    elif declare -F sp_stop >/dev/null 2>&1; then
      sp_stop cloudflared
    fi
    [ -n "$backup_unit" ] && rm -f "$backup_unit"
    [ -n "$backup_env" ] && rm -f "$backup_env"
  fi
  err "Check the tunnel token and retry with option 3 in 'sudo silentpanel'."
  return 1
}

# ---------------------------------------------------------------------------
# Menu option 3: install and connect a tunnel (no domain, DNS or API token)
# ---------------------------------------------------------------------------

run_cloudflared_menu() {
  require_root
  ensure_supported_os
  detect_os
  section "Cloudflare Tunnel"
  info "This installs cloudflared if missing, connects a Cloudflare Tunnel with a tunnel token,"
  info "and checks the real connection status. It does not change DNS records."
  cf_detect
  if ! systemd_running; then
    info "systemd is not running; cloudflared will run under the built-in background supervisor."
  fi

  if [ "$CF_CONNECTED" -eq 1 ]; then
    ok "A Cloudflare Tunnel is already connected."
    local replace=0
    if [ "${CLOUDFLARE_TUNNEL_REPLACE:-}" = "yes" ]; then
      replace=1
    elif can_prompt; then
      if ! ask_yes_no "Keep the current tunnel connection?" "y"; then
        replace=1
      fi
    fi
    if [ "$replace" -ne 1 ]; then
      info "Kept the existing tunnel connection."
      return 0
    fi
    info "Replacing the tunnel connection. The old token is restored if the new connection fails."
  fi

  if ! cf_install_cloudflared; then
    err "cloudflared is missing. Tunnel setup stopped before token entry."
    return 1
  fi
  cf_prompt_tunnel_token || return 1
  if ! cf_connect_tunnel "$CF_TUNNEL_TOKEN_VALUE"; then
    unset CF_TUNNEL_TOKEN_VALUE
    return 1
  fi
  unset CF_TUNNEL_TOKEN_VALUE

  section "Tunnel status"
  cf_detect
  ok "Cloudflare Tunnel setup complete."
  info "Add a Public Hostname for this tunnel in the Cloudflare dashboard when you install the panel."
  return 0
}

# ---------------------------------------------------------------------------
# Panel hostname routing (only used during panel installation)
# ---------------------------------------------------------------------------

cf_api_error_message() {
  printf '%s' "${CF_API_RESPONSE:-}" | python3 -c '
import json, sys
try:
    data = json.load(sys.stdin)
    errors = data.get("errors") or []
    if errors:
        print("; ".join(str(e.get("message", e)) for e in errors))
except Exception:
    pass
' 2>/dev/null || true
}

# cf_api_request <method> <path> <api_token> [json_file]
cf_api_request() {
  local method="$1" path="$2" token="$3" data_file="${4:-}" hdr raw code
  hdr="$(mktemp)"
  chmod 600 "$hdr"
  printf 'header = "Authorization: Bearer %s"\n' "$token" >"$hdr"
  local args=(-sS --max-time 20 -X "$method" -K "$hdr" -H "Content-Type: application/json" -w '\n%{http_code}')
  if [ -n "$data_file" ]; then
    args+=(--data-binary "@${data_file}")
  fi
  if ! raw="$(curl "${args[@]}" "https://api.cloudflare.com/client/v4${path}" 2>&1)"; then
    rm -f "$hdr"
    CF_API_RESPONSE="$raw"
    CF_API_HTTP_CODE="000"
    return 1
  fi
  rm -f "$hdr"
  code="${raw##*$'\n'}"
  CF_API_HTTP_CODE="$code"
  CF_API_RESPONSE="${raw%$'\n'*}"
  [ "$code" = "200" ] || [ "$code" = "201" ]
}

cf_print_manual_routing_instructions() {
  local domain="$1" tunnel_id
  tunnel_id="$(cf_tunnel_id_from_stored_token || true)"
  echo "  Cloudflare dashboard > Zero Trust / Networking > Tunnels"
  echo "  Select your tunnel > Public Hostname > Add a public hostname"
  echo "    Subdomain/domain : ${domain}"
  echo "    Service          : HTTP"
  echo "    URL              : localhost:80"
  echo "  Cloudflare creates the tunnel DNS CNAME when you save the public hostname."
  if [ -n "$tunnel_id" ]; then
    echo "  Manual DNS option : CNAME ${domain} -> ${tunnel_id}.cfargotunnel.com (proxied)"
  fi
}

# cf_api_configure_panel_route <domain> <cloudflare_api_token>
# Requires Account - Cloudflare Tunnel - Edit (or Read),
# Zone - Read and Zone - DNS - Edit. The tunnel token alone is not enough.
cf_api_configure_panel_route() {
  local domain="$1" api_token="$2"
  local tunnel_token account_id tunnel_id
  tunnel_token="$(cf_stored_token || true)"
  if [ -z "$tunnel_token" ]; then
    err "The stored tunnel token is missing, so the tunnel ID cannot be read."
    err "Add the public hostname manually in the Cloudflare dashboard."
    return 1
  fi
  account_id="$(printf '%s' "$tunnel_token" | cf_token_field a 2>/dev/null || true)"
  tunnel_id="$(printf '%s' "$tunnel_token" | cf_token_field t 2>/dev/null || true)"
  if [ -z "$account_id" ] || [ -z "$tunnel_id" ]; then
    err "Could not read the tunnel ID from the stored tunnel token."
    return 1
  fi

  if ! cf_api_request GET "/user/tokens/verify" "$api_token"; then
    local msg
    msg="$(cf_api_error_message)"
    err "Cloudflare API token verification failed: ${msg:-HTTP ${CF_API_HTTP_CODE}}"
    return 1
  fi
  if ! printf '%s' "$CF_API_RESPONSE" | python3 -c 'import json,sys; d=json.load(sys.stdin); sys.exit(0 if d.get("success") and d.get("result",{}).get("status")=="active" else 1)' 2>/dev/null; then
    err "Cloudflare API token is not active."
    return 1
  fi
  ok "Cloudflare API token verified"

  if ! cf_api_request GET "/accounts/${account_id}/cfd_tunnel/${tunnel_id}/configurations" "$api_token"; then
    local msg
    msg="$(cf_api_error_message)"
    err "Could not read the tunnel configuration: ${msg:-HTTP ${CF_API_HTTP_CODE}}"
    err "The API token needs Account - Cloudflare Tunnel - Edit (or Read) for this account."
    return 1
  fi

  local cfg_tmp payload current_service
  cfg_tmp="$(mktemp)"
  payload="$(mktemp)"
  chmod 600 "$cfg_tmp" "$payload"
  printf '%s' "$CF_API_RESPONSE" >"$cfg_tmp"
  current_service="$(printf '%s' "$CF_API_RESPONSE" | python3 -c '
import json, sys
domain = sys.argv[1]
try:
    data = json.load(sys.stdin)
    ingress = ((data.get("result") or {}).get("config") or {}).get("ingress") or []
    for rule in ingress:
        if isinstance(rule, dict) and rule.get("hostname") == domain:
            print(rule.get("service", ""))
            break
except Exception:
    pass
' "$domain" 2>/dev/null || true)"

  if [ -n "$current_service" ] && [ "$current_service" != "$CF_TUNNEL_SERVICE" ] && [ "$current_service" != "http://127.0.0.1:80" ]; then
    warn "Tunnel already routes ${domain} to ${current_service}."
    if can_prompt && confirm "Replace the route for ${domain} with ${CF_TUNNEL_SERVICE}?"; then
      :
    else
      rm -f "$cfg_tmp" "$payload"
      err "Kept the existing tunnel route for ${domain}; panel routing was not changed."
      return 1
    fi
  fi

  python3 - "$domain" "$cfg_tmp" >"$payload" <<'PY'
import json, sys
domain, cfg_path = sys.argv[1], sys.argv[2]
try:
    data = json.load(open(cfg_path))
except Exception:
    data = {}
config = ((data.get("result") or {}).get("config") or {})
ingress = config.get("ingress")
if not isinstance(ingress, list):
    ingress = []
catchall = [r for r in ingress if isinstance(r, dict) and not r.get("hostname") and not r.get("path")]
new_rules = [r for r in ingress if isinstance(r, dict) and r.get("hostname") != domain and r not in catchall]
new_rules.append({"hostname": domain, "service": "http://localhost:80"})
new_rules.append(catchall[-1] if catchall else {"service": "http_status:404"})
out = {"config": {"ingress": new_rules}}
if isinstance(config.get("originRequest"), dict):
    out["config"]["originRequest"] = config["originRequest"]
print(json.dumps(out))
PY
  rm -f "$cfg_tmp"

  if ! cf_api_request PUT "/accounts/${account_id}/cfd_tunnel/${tunnel_id}/configurations" "$api_token" "$payload"; then
    local msg
    msg="$(cf_api_error_message)"
    rm -f "$payload"
    err "Could not update the tunnel route: ${msg:-HTTP ${CF_API_HTTP_CODE}}"
    err "The API token needs Account - Cloudflare Tunnel - Edit for this account."
    return 1
  fi
  rm -f "$payload"
  ok "Tunnel route configured: ${domain} -> ${CF_TUNNEL_SERVICE}"

  local candidate="$domain" zone_id="" zone_err=""
  while true; do
    if cf_api_request GET "/zones?name=${candidate}" "$api_token"; then
      zone_id="$(printf '%s' "$CF_API_RESPONSE" | python3 -c 'import json,sys; r=(json.load(sys.stdin).get("result") or []); print(r[0].get("id","") if r else "")' 2>/dev/null || true)"
      if [ -n "$zone_id" ]; then
        break
      fi
      if [[ "$candidate" == *.*.* ]]; then
        candidate="${candidate#*.}"
        continue
      fi
      break
    else
      zone_err="$(cf_api_error_message)"
      break
    fi
  done
  if [ -n "$zone_err" ]; then
    err "Cloudflare zone lookup failed: ${zone_err:-HTTP ${CF_API_HTTP_CODE}}"
    err "The API token needs Zone - Read access."
    return 1
  fi
  if [ -z "$zone_id" ]; then
    err "No Cloudflare zone was found for ${domain}."
    err "The domain must be in the same Cloudflare account and the token needs Zone - Read."
    return 1
  fi

  local target="${tunnel_id}.cfargotunnel.com"
  local rec_id="" rec_type="" rec_content=""
  if ! cf_api_request GET "/zones/${zone_id}/dns_records?name=${domain}" "$api_token"; then
    local msg
    msg="$(cf_api_error_message)"
    err "Could not list DNS records for ${domain}: ${msg:-HTTP ${CF_API_HTTP_CODE}}"
    return 1
  fi
  rec_id="$(printf '%s' "$CF_API_RESPONSE" | python3 -c 'import json,sys; r=(json.load(sys.stdin).get("result") or []); print(r[0].get("id","") if r else "")' 2>/dev/null || true)"
  rec_type="$(printf '%s' "$CF_API_RESPONSE" | python3 -c 'import json,sys; r=(json.load(sys.stdin).get("result") or []); print(r[0].get("type","") if r else "")' 2>/dev/null || true)"
  rec_content="$(printf '%s' "$CF_API_RESPONSE" | python3 -c 'import json,sys; r=(json.load(sys.stdin).get("result") or []); print(r[0].get("content","") if r else "")' 2>/dev/null || true)"

  local dns_payload
  dns_payload="$(mktemp)"
  chmod 600 "$dns_payload"
  printf '{"type":"CNAME","name":"%s","content":"%s","proxied":true,"ttl":1}\n' "$domain" "$target" >"$dns_payload"

  if [ -n "$rec_id" ]; then
    if [ "$rec_type" = "CNAME" ] && [ "$rec_content" = "$target" ]; then
      ok "DNS record already points to the tunnel: ${domain} -> ${target}"
    else
      warn "A DNS record for ${domain} already exists (${rec_type} ${rec_content})."
      if can_prompt && confirm "Replace it with CNAME ${domain} -> ${target} (proxied)?"; then
        if ! cf_api_request PUT "/zones/${zone_id}/dns_records/${rec_id}" "$api_token" "$dns_payload"; then
          local msg
          msg="$(cf_api_error_message)"
          rm -f "$dns_payload"
          err "Could not update the DNS record: ${msg:-HTTP ${CF_API_HTTP_CODE}}"
          err "The API token needs Zone - DNS - Edit."
          return 1
        fi
        ok "Updated DNS record: ${domain} -> ${target}"
      else
        rm -f "$dns_payload"
        err "Kept the existing DNS record for ${domain}; DNS routing was not changed."
        return 1
      fi
    fi
  else
    if ! cf_api_request POST "/zones/${zone_id}/dns_records" "$api_token" "$dns_payload"; then
      local msg
      msg="$(cf_api_error_message)"
      rm -f "$dns_payload"
      err "Could not create the DNS record: ${msg:-HTTP ${CF_API_HTTP_CODE}}"
      err "The API token needs Zone - DNS - Edit."
      return 1
    fi
    ok "Created DNS record: ${domain} -> ${target} (proxied)"
  fi
  rm -f "$dns_payload"

  if cf_api_request GET "/zones/${zone_id}/dns_records?name=${domain}" "$api_token"; then
    if printf '%s' "$CF_API_RESPONSE" | python3 -c '
import json, sys
domain, target = sys.argv[1], sys.argv[2]
data = json.load(sys.stdin)
records = data.get("result") or []
sys.exit(0 if any(r.get("type") == "CNAME" and r.get("content") == target for r in records) else 1)
' "$domain" "$target" 2>/dev/null; then
      ok "Verified DNS route: ${domain} -> ${target}"
    else
      warn "DNS record could not be verified yet. Check the Cloudflare dashboard."
    fi
  else
    warn "DNS record verification request failed. Check the Cloudflare dashboard."
  fi
  return 0
}

# cf_route_panel_domain <domain>: ask for extra permissions only at this stage.
cf_route_panel_domain() {
  local domain="$1"
  section "Panel hostname and Cloudflare routing"
  info "Panel hostname: ${domain} (the address used to open SILENTPANEL)."
  info "A tunnel token only connects the tunnel. It does not grant DNS or tunnel route permissions."
  if [ -n "${CF_API_TOKEN:-}" ]; then
    if cf_api_configure_panel_route "$domain" "$CF_API_TOKEN"; then
      CF_ROUTE_CONFIGURED=1
      return 0
    fi
    warn "Automatic Cloudflare routing did not complete."
    cf_print_manual_routing_instructions "$domain"
    CF_ROUTE_CONFIGURED=0
    return 0
  fi
  if can_prompt; then
    info "Automatic routing needs a Cloudflare API token with these permissions:"
    info "  Account - Cloudflare Tunnel - Edit (or Cloudflare One Connector: cloudflared - Edit)"
    info "  Zone - Read"
    info "  Zone - DNS - Edit"
    info "Create one at Cloudflare dashboard > My Profile > API Tokens > Create Token."
    local answer api_token
    answer="$(ask "Configure DNS and tunnel route automatically with an API token? (y/N)" "N")"
    case "$answer" in
      y|Y|yes|YES)
        api_token="$(ask_secret "Cloudflare API token (hidden)")"
        if [ -n "$api_token" ] && cf_api_configure_panel_route "$domain" "$api_token"; then
          unset api_token
          CF_ROUTE_CONFIGURED=1
          return 0
        fi
        unset api_token
        warn "Automatic routing did not complete. Finish the route manually in the dashboard."
        ;;
    esac
  fi
  info "Manual routing steps:"
  cf_print_manual_routing_instructions "$domain"
  CF_ROUTE_CONFIGURED=0
  return 0
}
