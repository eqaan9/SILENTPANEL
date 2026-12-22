#!/usr/bin/env bash
set -euo pipefail

if [ "$(id -u)" -ne 0 ]; then
  echo "Run as root: sudo bash node.sh"
  exit 1
fi

PANEL_URL="${PANEL_URL:-}"
ENROLLMENT_TOKEN="${ENROLLMENT_TOKEN:-}"
NODE_NAME="${NODE_NAME:-$(hostname)}"
PUBLIC_ADDRESS="${PUBLIC_ADDRESS:-}"
NODE_LOCATION="${NODE_LOCATION:-}"

if [ -z "$PANEL_URL" ] || [ -z "$ENROLLMENT_TOKEN" ]; then
  read -rp "PANEL_URL (e.g. https://panel.example.com/api/v1): " PANEL_URL
  read -rp "ENROLLMENT_TOKEN: " ENROLLMENT_TOKEN
fi
if [ -z "$PUBLIC_ADDRESS" ]; then
  read -rp "PUBLIC_ADDRESS (this node's public IP): " PUBLIC_ADDRESS
fi

echo "==> Installing Docker"
apt-get update
apt-get install -y ca-certificates curl gnupg
install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/ubuntu/gpg | gpg --dearmor -o /etc/apt/keyrings/docker.gpg
chmod a+r /etc/apt/keyrings/docker.gpg
. /etc/os-release
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.gpg] https://download.docker.com/linux/${ID} ${VERSION_CODENAME} stable" > /etc/apt/sources.list.d/docker.list
apt-get update
apt-get install -y docker-ce docker-ce-cli containerd.io

echo "==> Building SilentAgent"
apt-get install -y golang git
REPO_URL="${REPO_URL:-}"
if [ -z "$REPO_URL" ]; then
  echo "Set REPO_URL to your repository URL"
  exit 1
fi
if [ ! -d /opt/silentpanel ]; then
  git clone "$REPO_URL" /opt/silentpanel
fi
cd /opt/silentpanel/agent
go build -o /usr/local/bin/silentagent ./cmd/silentagent

echo "==> Systemd service"
cat >/etc/systemd/system/silentagent.service <<EOF
[Unit]
Description=SILENTPANEL Node Agent
After=network.target docker.service
Requires=docker.service

[Service]
Type=simple
Environment=PANEL_URL=$PANEL_URL
Environment=ENROLLMENT_TOKEN=$ENROLLMENT_TOKEN
Environment=NODE_NAME=$NODE_NAME
Environment=PUBLIC_ADDRESS=$PUBLIC_ADDRESS
Environment=NODE_LOCATION=$NODE_LOCATION
ExecStart=/usr/local/bin/silentagent
Restart=always

[Install]
WantedBy=multi-user.target
EOF

systemctl daemon-reload
systemctl enable --now silentagent

echo "Node installation complete. Check status: systemctl status silentagent"