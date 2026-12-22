#!/usr/bin/env bash
set -euo pipefail

if [ "$(id -u)" -ne 0 ]; then
  echo "Run as root: sudo bash panel.sh"
  exit 1
fi

APP_DIR="/opt/silentpanel"
REPO_URL="${REPO_URL:-}"
if [ -z "$REPO_URL" ]; then
  echo "Set REPO_URL to your repository URL (e.g. https://github.com/org/silentpanel.git)"
  exit 1
fi
NODE_VERSION="20"

echo "==> Installing system packages"
apt-get update
apt-get install -y curl git build-essential postgresql postgresql-contrib redis-server ca-certificates gnupg

echo "==> Installing Node.js ${NODE_VERSION}"
curl -fsSL https://deb.nodesource.com/setup_${NODE_VERSION}.x | bash -
apt-get install -y nodejs

echo "==> Preparing database"
DB_PASS="$(openssl rand -hex 16)"
sudo -u postgres psql -c "CREATE USER silentpanel WITH PASSWORD '${DB_PASS}';" 2>/dev/null || true
sudo -u postgres psql -c "CREATE DATABASE silentpanel OWNER silentpanel;" 2>/dev/null || true

echo "==> Cloning repository"
if [ ! -d "$APP_DIR" ]; then
  git clone "$REPO_URL" "$APP_DIR"
fi
cd "$APP_DIR"

echo "==> Installing dependencies"
npm install

echo "==> Environment"
if [ ! -f .env ]; then
  cp .env.example .env
  JWT=$(openssl rand -hex 32)
  ENC=$(openssl rand -base64 32)
  sed -i "s/^JWT_SECRET=.*/JWT_SECRET=${JWT}/" .env
  sed -i "s/^SILENTPANEL_ENCRYPTION_KEY=.*/SILENTPANEL_ENCRYPTION_KEY=${ENC}/" .env
  echo "Created .env — review DATABASE_URL and NEXT_PUBLIC_API_URL"
  sed -i "s#^DATABASE_URL=.*#DATABASE_URL=postgresql://silentpanel:${DB_PASS}@localhost:5432/silentpanel#" .env
fi

echo "==> Database migrations"
cd packages/database
npx prisma migrate deploy
cd "$APP_DIR"

echo "==> Building"
npm run build

echo "==> Systemd services"
cat >/etc/systemd/system/silentpanel-api.service <<EOF
[Unit]
Description=SILENTPANEL API
After=network.target postgresql.service redis.service

[Service]
Type=simple
WorkingDirectory=$APP_DIR/apps/api
EnvironmentFile=$APP_DIR/.env
ExecStart=/usr/bin/node dist/main.js
Restart=always
User=root

[Install]
WantedBy=multi-user.target
EOF

cat >/etc/systemd/system/silentpanel-web.service <<EOF
[Unit]
Description=SILENTPANEL Web
After=network.target silentpanel-api.service

[Service]
Type=simple
WorkingDirectory=$APP_DIR/apps/web
EnvironmentFile=$APP_DIR/.env
ExecStart=/usr/bin/npm run start
Restart=always
User=root

[Install]
WantedBy=multi-user.target
EOF

systemctl daemon-reload
systemctl enable --now silentpanel-api silentpanel-web

echo "Panel installation complete."
echo "API: http://$(hostname -I | awk '{print $1}'):3001"
echo "Web: http://$(hostname -I | awk '{print $1}'):3000"