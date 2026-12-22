#!/usr/bin/env bash
set -euo pipefail
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "$DIR/lib/common.sh"
require_root
ensure_apt
detect_os

PANEL_URL="${PANEL_URL:-}"
ENROLLMENT_TOKEN="${ENROLLMENT_TOKEN:-}"
NODE_NAME="${NODE_NAME:-$(hostname)}"
PUBLIC_ADDRESS="${PUBLIC_ADDRESS:-}"
NODE_LOCATION="${NODE_LOCATION:-}"

if [ -z "$PANEL_URL" ] || [ -z "$ENROLLMENT_TOKEN" ]; then
  read -rp "PANEL_URL (e.g. https://panel.example.com/api/v1): " PANEL_URL
  read -rp "ENROLLMENT_TOKEN: " ENROLLMENT_TOKEN
fi
[ -z "$PANEL_URL" ] && die "PANEL_URL required"
[ -z "$ENROLLMENT_TOKEN" ] && die "ENROLLMENT_TOKEN required"
if [ -z "$PUBLIC_ADDRESS" ]; then
  read -rp "PUBLIC_ADDRESS (this node's public IP): " PUBLIC_ADDRESS
fi
[ -z "$PUBLIC_ADDRESS" ] && die "PUBLIC_ADDRESS required"

log "Installing Docker"
apt_install ca-certificates curl gnupg
install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/ubuntu/gpg | gpg --dearmor -o /etc/apt/keyrings/docker.gpg 2>/dev/null || true
chmod a+r /etc/apt/keyrings/docker.gpg
. /etc/os-release
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.gpg] https://download.docker.com/linux/${ID} ${VERSION_CODENAME} stable" > /etc/apt/sources.list.d/docker.list
apt_install docker-ce docker-ce-cli containerd.io docker-compose-plugin
systemctl enable --now docker

log "Installing Go"
if ! command -v go >/dev/null 2>&1; then
  apt_install golang-go git
fi

REPO_URL="${REPO_URL:-}"
if [ -z "$REPO_URL" ]; then
  read -rp "Repository URL (for agent source): " REPO_URL
fi
APP_DIR="${APP_DIR:-/opt/silentpanel}"
if [ ! -d "$APP_DIR" ]; then
  git clone "$REPO_URL" "$APP_DIR"
fi
cd "$APP_DIR/agent"
export PATH=/usr/local/go/bin:/usr/lib/go/bin:$PATH
go build -o /usr/local/bin/silentagent ./cmd/silentagent
chmod +x /usr/local/bin/silentagent

log "Creating agent service"
cat >/etc/systemd/system/silentagent.service <<EOF
[Unit]
Description=SILENTPANEL Node Agent
After=network.target docker.service
Requires=docker.service

[Service]
Type=simple
Environment=PANEL_URL=${PANEL_URL}
Environment=ENROLLMENT_TOKEN=${ENROLLMENT_TOKEN}
Environment=NODE_NAME=${NODE_NAME}
Environment=PUBLIC_ADDRESS=${PUBLIC_ADDRESS}
Environment=NODE_LOCATION=${NODE_LOCATION}
ExecStart=/usr/local/bin/silentagent
Restart=always
RestartSec=5
StandardOutput=journal
StandardError=journal

[Install]
WantedBy=multi-user.target
EOF

systemctl daemon-reload
systemctl enable --now silentagent

ok "Node installation complete."
echo "  Check: systemctl status silentagent"

