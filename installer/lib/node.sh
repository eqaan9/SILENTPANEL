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
  systemctl enable docker >/dev/null 2>&1 || true
  timeout 30 systemctl start --no-block docker >/dev/null 2>&1 || true
  local i
  for i in $(seq 1 40); do
    if docker info >/dev/null 2>&1; then break; fi
    sleep 1
  done
  docker info >/dev/null 2>&1 || die "Docker daemon is not responding. Check: systemctl status docker"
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
    info "Panel URL is the API address shown on the panel Nodes page."
    panel_url="$(ask_required "Panel URL (example: https://panel.example.com/api/v1)")"
  fi
  panel_url="$(normalize_panel_url "$panel_url")"
  validate_url "$panel_url" || die "PANEL_URL must start with http:// or https://"
  if [ -z "$enrollment_token" ]; then
    info "Enrollment token: generate it in the panel under Nodes -> Generate enrollment token."
    enrollment_token="$(ask_secret "Enrollment token (hidden)")"
  fi
  [ -n "$enrollment_token" ] || die "ENROLLMENT_TOKEN is required"
  if [ "$connection_mode" = "direct" ] && [ -z "$public_address" ]; then
    public_address="$(ask "Public IP address of this node" "$(public_ip)")"
  fi
  if [ "$connection_mode" = "direct" ]; then
    [ -n "$public_address" ] || die "PUBLIC_ADDRESS is required for direct connection mode"
  fi
  if can_prompt && [ -z "${NODE_NAME:-}" ]; then
    node_name="$(ask "Node name" "$node_name")"
  fi

  section "Summary"
  echo "  Panel API URL   : ${panel_url}"
  echo "  Node name       : ${node_name}"
  echo "  Connection mode : ${connection_mode}"
  echo "  Public address  : ${public_address:-not set (outbound)}"
  echo "  Location        : ${node_location:-not set}"
  echo "  Installation    : ${APP_DIR}"
  echo "  Components      : Docker Engine, Go toolchain (if needed), silentagent service"
  if can_prompt; then
    confirm "Start node installation now?" || { info "Cancelled."; return 0; }
  fi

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

  umask 027
  {
    printf 'PANEL_URL=%s\n' "$panel_url"
    printf 'ENROLLMENT_TOKEN=%s\n' "$enrollment_token"
    printf 'NODE_NAME=%s\n' "$node_name"
    printf 'PUBLIC_ADDRESS=%s\n' "$public_address"
    printf 'NODE_LOCATION=%s\n' "$node_location"
    printf 'CONNECTION_MODE=%s\n' "$connection_mode"
  } >/etc/silentpanel/agent.env
  chown root:"$SERVICE_USER" /etc/silentpanel/agent.env
  chmod 640 /etc/silentpanel/agent.env
  umask 022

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

  log "Verifying agent enrollment and local health"
  local i creds_ok=0
  for i in $(seq 1 40); do
    if [ -s /var/lib/silentpanel-agent/agent.json ]; then
      creds_ok=1
      break
    fi
    sleep 1
  done
  if [ "$creds_ok" -ne 1 ]; then
    err "Agent did not finish enrollment. Check the enrollment token and panel URL."
    journalctl -u silentagent -n 40 --no-pager >&2 || true
    return 1
  fi
  if ! health_check "http://127.0.0.1:8443/health" 15; then
    err "Agent is enrolled but its local health endpoint is not responding."
    journalctl -u silentagent -n 40 --no-pager >&2 || true
    return 1
  fi

  section "Node installation complete"
  ok "silentagent is running and enrolled"
  if ! systemctl is-active --quiet silentagent; then
    err "silentagent service is not active"
    return 1
  fi
  echo "  Service        : systemctl status silentagent"
  echo "  Logs           : journalctl -u silentagent -n 100 --no-pager"
  if [ "$connection_mode" = "direct" ]; then
    echo "  Agent endpoint : http://${public_address}:8443 (authenticated by HMAC signature)"
  else
    echo "  Agent endpoint : outbound enrollment and heartbeats only; open inbound port 8443 for remote server management"
  fi
  echo "  Node ID        : $(python3 -c 'import json; print(json.load(open("/var/lib/silentpanel-agent/agent.json")).get("nodeId",""))' 2>/dev/null || echo unknown)"
  info "The node appears online in the panel after the next heartbeat (about 30 seconds)."
}
