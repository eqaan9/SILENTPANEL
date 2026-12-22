#!/usr/bin/env bash
set -euo pipefail

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "$DIR/lib/common.sh"

require_root
ensure_apt
detect_os

APP_DIR="${APP_DIR:-/opt/silentpanel}"
REPO_URL="${REPO_URL:-}"
NODE_VERSION="${NODE_VERSION:-22}"

banner
log "Detected OS: $OS_ID $OS_VER ($ARCH)"

if [ -z "$REPO_URL" ]; then
  read -rp "Repository URL (git clone URL): " REPO_URL
fi
[ -z "$REPO_URL" ] && die "REPO_URL required"

check_disk
check_ram

# ---------- System packages ----------
log "Installing system packages"
apt_install curl git build-essential ca-certificates gnupg lsb-release \
  postgresql postgresql-contrib redis-server nginx certbot python3-certbot-nginx \
  python3 openssl

# ---------- Node.js ----------
log "Installing Node.js $NODE_VERSION"
if ! command -v node >/dev/null 2>&1 || [ "$(node -v | cut -d. -f1 | tr -d v)" -lt "$NODE_VERSION" ]; then
  curl -fsSL "https://deb.nodesource.com/setup_${NODE_VERSION}.x" | bash -
  apt_install nodejs
fi
node -v

# ---------- PostgreSQL ----------
log "Configuring PostgreSQL"
systemctl enable --now postgresql
DB_NAME="silentpanel"
DB_USER="silentpanel"
DB_PASS="$(gen_db_pass)"
runuser -u postgres -- psql -tAc "SELECT 1 FROM pg_roles WHERE rolname='${DB_USER}'" | grep -q 1 || \
  runuser -u postgres -- psql -c "CREATE USER ${DB_USER} WITH PASSWORD '${DB_PASS}';"
runuser -u postgres -- psql -tAc "SELECT 1 FROM pg_database WHERE datname='${DB_NAME}'" | grep -q 1 || \
  runuser -u postgres -- psql -c "CREATE DATABASE ${DB_NAME} OWNER ${DB_USER};"
runuser -u postgres -- psql -c "GRANT ALL PRIVILEGES ON DATABASE ${DB_NAME} TO ${DB_USER};" >/dev/null

# ---------- Redis ----------
log "Configuring Redis"
systemctl enable --now redis-server

# ---------- Clone repo ----------
log "Cloning repository"
if [ ! -d "$APP_DIR" ]; then
  git clone "$REPO_URL" "$APP_DIR"
fi
cd "$APP_DIR"
git pull --ff-only 2>/dev/null || true

# ---------- Environment ----------
log "Creating environment"
if [ ! -f .env ]; then
  cp .env.example .env
fi
JWT="$(gen_secret)"
ENC="$(gen_enc_key)"
set_env JWT_SECRET "$JWT" .env
set_env SILENTPANEL_ENCRYPTION_KEY "$ENC" .env
set_env DATABASE_URL "postgresql://${DB_USER}:${DB_PASS}@localhost:5432/${DB_NAME}" .env
set_env REDIS_URL "redis://localhost:6379" .env
set_env PORT "3001" .env
set_env NEXT_PUBLIC_API_URL "/api/v1" .env
set_env WEB_ORIGIN "http://localhost:3000" .env
chmod 600 .env

# ---------- Dependencies ----------
log "Installing dependencies"
npm install

# ---------- Prisma ----------
log "Database migrations"
cd packages/database
npx prisma generate
npx prisma migrate deploy
cd "$APP_DIR"

# ---------- Frontend env ----------
cp .env apps/web/.env 2>/dev/null || true
cp .env apps/api/.env 2>/dev/null || true

# ---------- Build ----------
log "Building applications"
npm run build

# ---------- Service user ----------
create_service_user
chown -R "$SERVICE_USER:$SERVICE_USER" "$APP_DIR" 2>/dev/null || true

# ---------- Systemd ----------
log "Creating systemd services"
cat >/etc/systemd/system/silentpanel-api.service <<EOF
[Unit]
Description=SILENTPANEL API
After=network.target postgresql.service redis-server.service

[Service]
Type=simple
User=${SERVICE_USER}
WorkingDirectory=${APP_DIR}/apps/api
EnvironmentFile=${APP_DIR}/.env
ExecStart=/usr/bin/node dist/main.js
Restart=always
RestartSec=5
StandardOutput=journal
StandardError=journal

[Install]
WantedBy=multi-user.target
EOF

cat >/etc/systemd/system/silentpanel-web.service <<EOF
[Unit]
Description=SILENTPANEL Web
After=network.target silentpanel-api.service

[Service]
Type=simple
User=${SERVICE_USER}
WorkingDirectory=${APP_DIR}/apps/web
EnvironmentFile=${APP_DIR}/.env
ExecStart=/usr/bin/npm run start
Restart=always
RestartSec=5
StandardOutput=journal
StandardError=journal

[Install]
WantedBy=multi-user.target
EOF

systemctl daemon-reload
systemctl enable silentpanel-api silentpanel-web

# ---------- Nginx ----------
log "Configuring Nginx"
cat >/etc/nginx/sites-available/silentpanel <<'NGINX'
server {
    listen 80 default_server;
    listen [::]:80 default_server;
    server_name _;

    location /api/ {
        proxy_pass http://127.0.0.1:3001/;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    location /socket.io/ {
        proxy_pass http://127.0.0.1:3001/socket.io/;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_read_timeout 86400;
    }

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
NGINX
ln -sf /etc/nginx/sites-available/silentpanel /etc/nginx/sites-enabled/silentpanel
rm -f /etc/nginx/sites-enabled/default
nginx -t
systemctl enable --now nginx

# ---------- Start services ----------
log "Starting services"
systemctl restart silentpanel-api
sleep 3
systemctl restart silentpanel-web
sleep 3

# ---------- Health checks ----------
log "Running health checks"
if health_check "http://127.0.0.1:3001/api/v1/health" 30; then
  ok "API health check passed"
else
  err "API health check failed"
  journalctl -u silentpanel-api -n 30 --no-pager
  exit 1
fi

# ---------- Firewall ----------
if command -v ufw >/dev/null 2>&1; then
  ufw allow 80/tcp >/dev/null 2>&1 || true
  ufw allow 443/tcp >/dev/null 2>&1 || true
  ufw allow 3000/tcp >/dev/null 2>&1 || true
  ufw allow 3001/tcp >/dev/null 2>&1 || true
fi

# ---------- silentpanel CLI ----------
log "Installing silentpanel command"
cat >/usr/local/bin/silentpanel <<'CLI'
#!/usr/bin/env bash
exec bash /opt/silentpanel-installer/installer/install.sh "$@"
CLI
chmod +x /usr/local/bin/silentpanel
# fallback if installer dir differs
if [ ! -d /opt/silentpanel-installer ]; then
  cat >/usr/local/bin/silentpanel <<'CLI'
#!/usr/bin/env bash
exec bash /opt/silentpanel/installer/install.sh "$@"
CLI
  chmod +x /usr/local/bin/silentpanel
fi

IP="$(hostname -I | awk '{print $1}')"
echo ""
ok "SILENTPANEL Panel installation complete."
echo "  API:  http://${IP}/api/v1/health"
echo "  Web:  http://${IP}/"
echo "  Manage: sudo silentpanel"

