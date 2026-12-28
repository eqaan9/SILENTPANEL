#!/usr/bin/env bash
# SILENTPANEL node (server host) installation wizard.

install_docker() {
  if command_exists docker; then
    ok "Docker is already installed"
  else
    log "Installing Docker Engine"
    install_base_packages
    install -m 0755 -d /etc/apt/keyrings
    if ! curl -fsSL "https://download.docker.com/linux/${OS_ID}/gpg" -o /tmp/docker.gpg; then
      die "Could not download the Docker package key"
    fi
    gpg --dearmor --yes -o /etc/apt/keyrings/docker.gpg /tmp/docker.gpg || die "Could not import Docker key"
    rm -f /tmp/docker.gpg
    chmod a+r /etc/apt/keyrings/docker.gpg
    echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.gpg] https://download.docker.com/linux/${OS_ID} ${OS_CODENAME} stable" \
      >/etc/apt/sources.list.d/docker.list
    apt_install docker-ce docker-ce-cli containerd.io docker-compose-plugin
  fi
  if systemd_running; then
    systemctl enable docker >/dev/null 2>&1 || true
    timeout 30 systemctl start --no-block docker >/dev/null 2>&1 || true
  else
    if ! docker info >/dev/null 2>&1; then
      if command_exists dockerd; then
        sp_stop dockerd
        sp_start dockerd "/" "" "root" "$(sp_log_file dockerd)" "dockerd" || true
      else
        service docker start >/dev/null 2>&1 || true
      fi
    fi
  fi
  local i
  for i in $(seq 1 40); do
    if docker info >/dev/null 2>&1; then break; fi
    sleep 1
  done
  docker info >/dev/null 2>&1 || die "Docker daemon is not responding. Start dockerd and retry."
  ok "Docker is running"
}

version_ge() {
  # version_ge <required> <current>
  [ "$(printf '%s\n%s\n' "$1" "$2" | sort -V | head -1)" = "$1" ]
}

ensure_go_for_agent() {
  local mod="$APP_DIR/agent/go.mod"
  [ -f "$mod" ] || die "Agent source not found: ${mod}"
  local required
  required="$(awk '$1 == "go" { print $2; exit }' "$mod")"
  required="${required:-1.22.0}"
  local current="0"
  if command_exists go; then
    current="$(go version | awk '{print $3}' | sed 's/^go//')"
  fi
  local goarch="amd64"
  [ "$ARCH" = "arm64" ] && goarch="arm64"

  if command_exists go && version_ge "$required" "$current"; then
    ok "Reusing Go ${current} (agent requires >= ${required})"
    return 0
  fi

  local version="go${required}"
  local filename="${version}.linux-${goarch}.tar.gz"
  local url="https://go.dev/dl/${filename}"
  log "Installing Go ${required} from ${url}"
  if ! curl -fsSL "$url" -o "/tmp/${filename}"; then
    die "Could not download Go ${required}. Check network access to go.dev."
  fi

  # Verify the SHA256 checksum from the official Go download metadata.
  local expected
  expected="$(curl -fsS "https://go.dev/dl/?mode=json" 2>/dev/null | python3 -c '
import json, sys
target = sys.argv[1]
try:
    data = json.load(sys.stdin)
except Exception:
    sys.exit(0)
for release in data:
    for f in release.get("files", []):
        if f.get("filename") == target:
            print(f.get("sha256", ""))
            sys.exit(0)
' "$filename" 2>/dev/null || true)"
  if [ -n "$expected" ]; then
    if ! printf '%s  %s\n' "$expected" "/tmp/${filename}" | sha256sum -c - >/dev/null 2>&1; then
      rm -f "/tmp/${filename}"
      die "Go download checksum verification failed"
    fi
    ok "Go download checksum verified"
  else
    warn "Could not fetch Go checksum metadata; continuing with HTTPS download"
  fi

  rm -rf /usr/local/go
  tar -C /usr/local -xzf "/tmp/${filename}" || die "Could not extract Go archive"
  rm -f "/tmp/${filename}"
  ln -sf /usr/local/go/bin/go /usr/local/bin/go
  ln -sf /usr/local/go/bin/gofmt /usr/local/bin/gofmt
  export PATH="/usr/local/go/bin:${PATH}"
  ok "Installed $(go version)"
}

panel_node_summary() {
  # panel_node_summary <panel_url>
  curl -fsSk "${1}/enrollment/summary" 2>/dev/null || true
}

panel_login() {
  # panel_login <panel_url> <email> <password> -> prints accessToken on stdout, returns 0 on success
  local panel_url="$1" email="$2" password="$3"
  local resp
  resp="$(curl -fsSk -X POST "${panel_url}/auth/login" -H 'Content-Type: application/json' \
    -d "{\"email\":\"${email}\",\"password\":\"${password}\"}" 2>/dev/null)" || return 1
  printf '%s' "$resp" | python3 -c 'import json,sys; print(json.load(sys.stdin).get("accessToken","").strip())' 2>/dev/null
}

verify_admin_token() {
  # verify_admin_token <panel_url> <access_token> <email> <password> -> prints adminToken
  local panel_url="$1" access_token="$2" email="$3" password="$4"
  local resp
  resp="$(curl -fsSk -X POST "${panel_url}/auth/verify-admin" \
    -H "Authorization: Bearer ${access_token}" -H 'Content-Type: application/json' \
    -d "{\"email\":\"${email}\",\"password\":\"${password}\"}" 2>/dev/null)" || return 1
  printf '%s' "$resp" | python3 -c 'import json,sys; print(json.load(sys.stdin).get("adminToken","").strip())' 2>/dev/null
}

manage_panel_nodes() {
  local panel_url="$1"
  local email="${ADMIN_EMAIL:-}" password="${ADMIN_PASSWORD:-}"
  if [ -z "$email" ] && can_prompt; then
    email="$(ask "Admin email for ${panel_url}" "")"
  fi
  if [ -z "$password" ] && can_prompt; then
    password="$(ask_secret "Admin password (hidden)")"
  fi
  [ -n "$email" ] && [ -n "$password" ] || { warn "Admin credentials are required to manage nodes."; return 0; }

  local access_token admin_token
  access_token="$(panel_login "$panel_url" "$email" "$password")"
  if [ -z "$access_token" ]; then
    err "Login failed. Check admin email/password."
    return 0
  fi
  admin_token="$(verify_admin_token "$panel_url" "$access_token" "$email" "$password")"
  if [ -z "$admin_token" ]; then
    err "Admin verification failed."
    return 0
  fi

  while true; do
    local nodes_json
    nodes_json="$(curl -fsSk "${panel_url}/nodes" -H "Authorization: Bearer ${access_token}" -H "x-admin-token: ${admin_token}" 2>/dev/null)" || { err "Could not fetch nodes."; return 0; }
    echo ""
    python3 - "$nodes_json" <<'PY'
import json, sys
try:
    nodes = json.loads(sys.argv[1])
except Exception:
    print("Could not parse node list.")
    sys.exit(0)
if not nodes:
    print("No nodes found.")
    sys.exit(0)
print("  #   Status      Name")
for i, n in enumerate(nodes, 1):
    print(f"  {i:<3} {str(n.get('status','?')):<10} {n.get('name','?')}")
PY
    echo ""
    local choice
    if ! can_prompt; then break; fi
    read -r -p "Enter node number to delete (0 to cancel): " choice || break
    [ "$choice" = "0" ] || [ -z "$choice" ] && break
    local node_id node_name
    node_id="$(python3 -c 'import json,sys; nodes=json.loads(sys.argv[1]); i=int(sys.argv[2])-1; print(nodes[i]["id"] if 0<=i<len(nodes) else "")' "$nodes_json" "$choice" 2>/dev/null)"
    node_name="$(python3 -c 'import json,sys; nodes=json.loads(sys.argv[1]); i=int(sys.argv[2])-1; print(nodes[i].get("name","") if 0<=i<len(nodes) else "")' "$nodes_json" "$choice" 2>/dev/null)"
    [ -n "$node_id" ] || { warn "Invalid selection."; continue; }
    if ! confirm "Delete node '${node_name}'?"; then continue; fi
    local del_resp del_code
    del_code="$(curl -sk -o /tmp/sp_del.out -w '%{http_code}' -X DELETE "${panel_url}/nodes/${node_id}" -H "Authorization: Bearer ${access_token}" -H "x-admin-token: ${admin_token}" 2>/dev/null)"
    if [ "$del_code" = "200" ] || [ "$del_code" = "204" ]; then
      ok "Node '${node_name}' deleted."
    else
      err "Delete failed (HTTP ${del_code}): $(cat /tmp/sp_del.out 2>/dev/null)"
    fi
  done
  rm -f /tmp/sp_del.out
}

normalize_panel_url() {
  local url="$1"
  url="${url%/}"
  if [[ "$url" != */api/v1 ]]; then
    if [[ "$url" =~ ^https?://[^/]+$ ]]; then
      url="${url}/api/v1"
    fi
  fi
  printf '%s' "$url"
}

panel_preview() {
  # panel_preview <panel_url> <token>
  # Prints the JSON body. Returns 0 ok, 2 token rejected, 3 old panel, 1 other error.
  local panel_url="$1" token="$2" body_file code payload
  body_file="$(mktemp)"
  payload="$(python3 -c 'import json,sys; print(json.dumps({"token": sys.argv[1]}))' "$token")"
  code="$(curl -sk --max-time 12 -o "$body_file" -w '%{http_code}' -X POST "${panel_url}/enrollment/preview" \
    -H 'Content-Type: application/json' --data-binary "$payload" 2>/dev/null || echo 000)"
  cat "$body_file" 2>/dev/null || true
  rm -f "$body_file"
  case "$code" in
    200|201) return 0 ;;
    400|401|403) return 2 ;;
    404|405) return 3 ;;
    *) return 1 ;;
  esac
}

preview_field() {
  python3 -c 'import json,sys
try:
    d=json.loads(sys.argv[1])
except Exception:
    sys.exit(0)
v=d.get(sys.argv[2])
if v is None:
    sys.exit(0)
if isinstance(v,bool):
    print("true" if v else "false")
else:
    print(v)' "$1" "$2" 2>/dev/null || true
}

run_node() {
  require_root
  ensure_supported_os
  detect_os
  require_systemd || return 1

  APP_DIR="${APP_DIR:-/opt/silentpanel}"
  export APP_DIR
  local repo_url="${REPO_URL:-https://github.com/eqaan9/SILENTPANEL.git}"

  section "SILENTPANEL Node installation wizard"
  info "A node runs Minecraft servers in Docker and reports to the panel."
  info "Installing a node is separate from installing the panel."

  local panel_url="${PANEL_URL:-}"
  local enrollment_token="${ENROLLMENT_TOKEN:-}"
  local node_name="${NODE_NAME:-$(hostname)}"
  local public_address="${PUBLIC_ADDRESS:-}"
  local node_location="${NODE_LOCATION:-}"
  local connection_mode="${CONNECTION_MODE:-outbound}"
  case "$connection_mode" in direct|outbound) ;; *) die "CONNECTION_MODE must be direct or outbound" ;; esac

  if [ -z "$panel_url" ] || [ -z "$enrollment_token" ] || { [ "$connection_mode" = "direct" ] && [ -z "$public_address" ]; }; then
    require_tty || {
      if [ "$connection_mode" = "direct" ]; then
        err "PANEL_URL, ENROLLMENT_TOKEN and PUBLIC_ADDRESS are required in non-interactive mode for direct nodes."
        err "Example: PANEL_URL=https://panel.example.com/api/v1 ENROLLMENT_TOKEN=... PUBLIC_ADDRESS=1.2.3.4 CONNECTION_MODE=direct"
      else
        err "PANEL_URL and ENROLLMENT_TOKEN are required in non-interactive mode."
        err "Example: PANEL_URL=https://panel.example.com/api/v1 ENROLLMENT_TOKEN=... CONNECTION_MODE=outbound"
      fi
      return 1
    }
  fi
  if [ -z "$panel_url" ]; then
    # Reuse the panel URL from the previous installation so the user only needs
    # to paste a new token.
    local saved_panel_url=""
    if [ -r /etc/silentpanel/agent.env ]; then
      saved_panel_url="$(sed -n 's/^PANEL_URL=//p' /etc/silentpanel/agent.env | head -1)"
    fi
    if [ -n "$saved_panel_url" ]; then
      panel_url="$(ask "Panel URL" "$saved_panel_url")"
    else
      info "Panel URL is the API address shown on the panel Nodes page."
      panel_url="$(ask_required "Panel URL (example: https://panel.example.com/api/v1)")"
    fi
  fi
  panel_url="$(normalize_panel_url "$panel_url")"
  validate_url "$panel_url" || die "PANEL_URL must start with http:// or https://"

  # Preflight: panel API must be reachable.
  if curl -fsSk "${panel_url}/health" >/dev/null 2>&1; then
    ok "Panel API is reachable"
  else
    warn "Panel API did not respond to health check at ${panel_url}/health"
  fi

  # Show existing node counts.
  local _summary
  _summary="$(panel_node_summary "$panel_url")"
  if [ -n "$_summary" ]; then
    info "Existing nodes on panel:"
    python3 - "$_summary" <<'PY'
import json, sys
try:
    d = json.loads(sys.argv[1])
    print(f"  Total: {d.get('total',0)}  Online: {d.get('online',0)}  Offline: {d.get('offline',0)}  Pending: {d.get('pending',0)}")
except Exception:
    pass
PY
  fi

  if can_prompt; then
    if confirm "Manage existing nodes (view/delete) before install?"; then
      manage_panel_nodes "$panel_url"
    fi
  fi

  if [ -z "$enrollment_token" ]; then
    info "Enrollment token: generate it in the panel under Nodes -> Generate enrollment token."
    info "Paste the token below. The installer detects the node details automatically."
    enrollment_token="$(ask_secret "Enrollment token (hidden)")"
  fi
  [ -n "$enrollment_token" ] || die "ENROLLMENT_TOKEN is required"

  # Auto-detect node details from the enrollment token.
  local preview_json="" preview_rc=0
  preview_json="$(panel_preview "$panel_url" "$enrollment_token")" || preview_rc=$?
  case "$preview_rc" in
    0)
      PANEL_API_NEW=1
      local p_name p_mode p_loc p_addr p_enrolled p_bound
      p_name="$(preview_field "$preview_json" name)"
      p_mode="$(preview_field "$preview_json" connectionMode)"
      p_loc="$(preview_field "$preview_json" location)"
      p_addr="$(preview_field "$preview_json" publicAddress)"
      p_enrolled="$(preview_field "$preview_json" alreadyEnrolled)"
      p_bound="$(preview_field "$preview_json" bound)"
      [ -n "$p_name" ] && node_name="$p_name"
      [ -n "$p_mode" ] && connection_mode="$p_mode"
      [ -n "$p_loc" ] && node_location="$p_loc"
      [ -n "$p_addr" ] && public_address="$p_addr"
      ok "Enrollment token is valid"
      if [ "$p_bound" = "false" ]; then
        warn "This token is not linked to an existing node. Enrollment will create a new node."
      fi
      info "Detected from token: name=${node_name}, mode=${connection_mode}, location=${node_location:-not set}, address=${public_address:-not set}"
      if [ "$p_enrolled" = "true" ]; then
        warn "This node was enrolled before. The agent will enroll again with the new token."
      fi
      ;;
    2)
      die "Enrollment token is invalid, expired or already used. Generate a new token in the panel and run the installer again."
      ;;
    3)
      PANEL_API_NEW=0
      err "The panel API at ${panel_url} is an old build. It has no node preview, status or command endpoint."
      err "Update the PANEL VPS first:"
      echo "  1. On the panel VPS run: sudo silentpanel update"
      echo "  2. If that command is missing, run on the panel VPS:"
      echo "     cd /opt/silentpanel && sudo git pull --ff-only origin main && sudo npm install && sudo npm run build && sudo systemctl restart silentpanel-api silentpanel-web"
      echo "  3. In the panel, delete the old pending node and create a new enrollment token."
      echo "  4. Run this node installer again with the new token."
      if [ "$connection_mode" = "direct" ]; then
        die "Stopped: direct nodes need the updated panel API."
      fi
      warn "Continuing in legacy mode: the node can show online with heartbeat, but remote server management needs the updated panel."
      ;;
    *)
      PANEL_API_NEW=0
      warn "Could not validate the enrollment token (panel API returned an error). Continuing with provided values."
      ;;
  esac

  if [ "$connection_mode" = "direct" ] && [ -z "$public_address" ]; then
    public_address="$(public_ip)"
    [ -n "$public_address" ] || die "PUBLIC_ADDRESS is required for direct connection mode"
    info "Detected public address: ${public_address}"
  fi
  if [ "$connection_mode" = "direct" ]; then
    [ -n "$public_address" ] || die "PUBLIC_ADDRESS is required for direct connection mode"
  fi

  local ram_total ram_avail disk_total disk_free ip_now
  ram_total="$(free -m | awk '/^Mem:/{print $2}')"
  ram_avail="$(free -m | awk '/^Mem:/{print $7}')"
  disk_total="$(df -BG / | awk 'NR==2{gsub("G","",$2); print $2}')"
  disk_free="$(df -BG / | awk 'NR==2{gsub("G","",$4); print $4}')"
  ip_now="$(public_ip)"

  section "Summary"
  echo "  Panel API URL   : ${panel_url} ($([ "$PANEL_API_NEW" = "1" ] && echo "up to date" || echo "OLD - update needed"))"
  echo "  Node name       : ${node_name}"
  echo "  Connection mode : ${connection_mode}"
  echo "  Public address  : ${public_address:-not set (outbound)}"
  echo "  Location        : ${node_location:-not set (set it in the panel)}"
  echo "  Hostname        : $(hostname)"
  echo "  OS              : $(os_summary)"
  echo "  CPU             : $(cpu_cores) cores"
  echo "  RAM             : ${ram_total:-?} MB total ($(( ${ram_total:-0} - ${ram_avail:-0} )) MB used)"
  echo "  Disk            : ${disk_free:-?} GB free of ${disk_total:-?} GB"
  echo "  Public IP       : ${ip_now:-unknown}"
  echo "  Installation    : ${APP_DIR}"
  echo "  Components      : Docker Engine, Go toolchain (if needed), silentagent service"
  info "Starting node installation automatically."

  section "Installing node"
  install_base_packages
  install_docker

  clone_or_update_repo "$repo_url"
  ensure_service_user
  ensure_go_for_agent

  log "Building silentagent"
  if ! (cd "$APP_DIR/agent" && PATH="/usr/local/go/bin:${PATH}" GOTOOLCHAIN=auto go build -buildvcs=false -o /usr/local/bin/silentagent ./cmd/silentagent); then
    die "Agent build failed. Check the Go output above."
  fi
  chmod +x /usr/local/bin/silentagent
  ok "silentagent built"

  # Docker socket access for the service user.
  if getent group docker >/dev/null 2>&1; then
    usermod -aG docker "$SERVICE_USER" 2>/dev/null || true
  fi
  mkdir -p /etc/silentpanel /var/lib/silentpanel-agent
  chmod 750 /etc/silentpanel
  chown "$SERVICE_USER:$SERVICE_USER" /var/lib/silentpanel-agent
  chmod 700 /var/lib/silentpanel-agent

  # A token always means a fresh enrollment. Remove stale node credentials so
  # the agent never keeps polling with an old secret (that leaves the node
  # stuck in pending).
  if [ -f /var/lib/silentpanel-agent/agent.json ]; then
    cp -f /var/lib/silentpanel-agent/agent.json /var/lib/silentpanel-agent/agent.json.bak 2>/dev/null || true
    rm -f /var/lib/silentpanel-agent/agent.json
    info "Removed old agent credentials; the agent will enroll with the new token."
  fi

  umask 027
  {
    printf 'PANEL_URL=%s\n' "$panel_url"
    printf 'ENROLLMENT_TOKEN=%s\n' "$enrollment_token"
    printf 'NODE_NAME=%s\n' "$node_name"
    printf 'PUBLIC_ADDRESS=%s\n' "$public_address"
    printf 'NODE_LOCATION=%s\n' "$node_location"
    printf 'CONNECTION_MODE=%s\n' "$connection_mode"
    printf 'SILENTPANEL_CREDS=%s\n' "/var/lib/silentpanel-agent/agent.json"
  } >/etc/silentpanel/agent.env
  chown root:"$SERVICE_USER" /etc/silentpanel/agent.env
  chmod 640 /etc/silentpanel/agent.env
  umask 022

  if systemd_running; then
    cat >/etc/systemd/system/silentagent.service <<EOF
[Unit]
Description=SILENTPANEL Node Agent
After=network.target docker.service
Requires=docker.service

[Service]
Type=simple
User=${SERVICE_USER}
Group=${SERVICE_USER}
EnvironmentFile=/etc/silentpanel/agent.env
Environment=SILENTPANEL_CREDS=/var/lib/silentpanel-agent/agent.json
ExecStart=/usr/local/bin/silentagent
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
    systemctl enable silentagent >/dev/null 2>&1 || true
    systemctl restart silentagent || die "Could not start silentagent"
  else
    sp_stop silentagent
    sp_start silentagent "$APP_DIR/agent" /etc/silentpanel/agent.env "$SERVICE_USER" "$(sp_log_file silentagent)" /usr/local/bin/silentagent || die "Could not start silentagent"
    ok "systemd is not running; silentagent is running under the built-in background supervisor"
  fi

  log "Verifying agent enrollment and local health"
  local i creds_ok=0
  for i in $(seq 1 120); do
    if [ -s /var/lib/silentpanel-agent/agent.json ]; then
      creds_ok=1
      break
    fi
    sleep 1
  done
  if [ "$creds_ok" -ne 1 ]; then
    err "Agent did not finish enrollment. Check the enrollment token and panel URL."
    if systemd_running; then journalctl -u silentagent -n 40 --no-pager >&2 || true; else tail -n 40 "$(sp_log_file silentagent)" >&2 2>/dev/null || true; fi
    return 1
  fi
  if ! health_check "http://127.0.0.1:8443/health" 15; then
    err "Agent is enrolled but its local health endpoint is not responding."
    if systemd_running; then journalctl -u silentagent -n 40 --no-pager >&2 || true; else tail -n 40 "$(sp_log_file silentagent)" >&2 2>/dev/null || true; fi
    return 1
  fi

  # Verify the node shows up in the panel and report its status.
  local _node_id _agent_secret
  _node_id="$(python3 -c 'import json; print(json.load(open("/var/lib/silentpanel-agent/agent.json")).get("nodeId",""))' 2>/dev/null || true)"
  _agent_secret="$(python3 -c 'import json; print(json.load(open("/var/lib/silentpanel-agent/agent.json")).get("agentSecret",""))' 2>/dev/null || true)"
  if [ -n "$_node_id" ]; then
    if [ "${PANEL_API_NEW:-0}" = "1" ]; then
      info "Verifying node status on panel (node ${_node_id})"
      local _st="unknown" _http_code=""
      for i in $(seq 1 15); do
        _http_code="$(curl -sk --max-time 6 -o /tmp/sp_status.out -w '%{http_code}' "${panel_url}/enrollment/nodes/${_node_id}/status" 2>/dev/null)"
        if [ "$_http_code" = "200" ]; then
          _st="$(python3 -c 'import json; print(json.load(open("/tmp/sp_status.out")).get("status","unknown"))' 2>/dev/null || echo unknown)"
        else
          _st="unknown"
        fi
        echo "  attempt ${i}: ${_st} (HTTP ${_http_code})"
        [ "$_st" = "online" ] && break
        sleep 2
      done
      rm -f /tmp/sp_status.out
      if [ "$_st" = "online" ]; then
        ok "Node is online in the panel"
      else
        warn "Node is not confirmed online yet (status: ${_st})."
        warn "Panel answer: $(cat /tmp/sp_status.out 2>/dev/null || true)"
        warn "Agent log (last 20 lines):"
        if systemd_running; then journalctl -u silentagent -n 20 --no-pager 2>/dev/null | sed 's/^/    /' || true; else tail -n 20 "$(sp_log_file silentagent)" 2>/dev/null | sed 's/^/    /' || true; fi
        warn "Check: curl -sk ${panel_url}/enrollment/nodes/${_node_id}/status"
      fi
    else
      info "Sending legacy heartbeat to the old panel API (node ${_node_id})"
      if curl -fsSk --max-time 8 -X POST "${panel_url}/enrollment/heartbeat/${_node_id}" \
        -H 'Content-Type: application/json' \
        -d "{\"secret\":\"${_agent_secret}\",\"agentVersion\":\"0.3.0\"}" >/dev/null 2>&1; then
        ok "Legacy heartbeat accepted. The node should now be online in the panel."
      else
        warn "Legacy heartbeat failed. Check the panel URL and node credentials."
      fi
      warn "Old panel API: outbound remote management starts working only after the panel is updated."
    fi
  fi

  section "Node installation complete"
  ok "silentagent is running and enrolled"
  if ! service_active silentagent; then
    err "silentagent service is not active"
    return 1
  fi
  if systemd_running; then
    echo "  Service        : systemctl status silentagent"
    echo "  Logs           : journalctl -u silentagent -n 100 --no-pager"
  else
    echo "  Service        : background supervisor (pid $(cat "$(sp_pid_file silentagent)" 2>/dev/null || echo unknown))"
    echo "  Logs           : tail -n 100 /var/log/silentpanel/silentagent.log"
  fi
  if [ "$connection_mode" = "direct" ]; then
    echo "  Public address : ${public_address:-not set}"
  echo "  Agent endpoint : http://${public_address}:8443 (authenticated by HMAC signature)"
  else
    echo "  Agent endpoint : outbound command channel (no inbound port needed)"
  fi
  echo "  Connection mode: ${connection_mode}"
  echo "  Location       : ${node_location:-not set}"
  echo "  RAM            : ${ram_total:-?} MB"
  echo "  Node ID        : $(python3 -c 'import json; print(json.load(open("/var/lib/silentpanel-agent/agent.json")).get("nodeId",""))' 2>/dev/null || echo unknown)"
  if [ "${PANEL_API_NEW:-0}" = "1" ]; then
    info "The node should now appear online in the panel."
  else
    warn "Update the panel VPS with 'sudo silentpanel update', then create a new token and run this installer again."
  fi
}
