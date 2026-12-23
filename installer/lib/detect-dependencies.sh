#!/usr/bin/env bash
# Dependency and installation state detection.

APP_DIR="${APP_DIR:-/opt/silentpanel}"
SERVICE_USER="${SERVICE_USER:-silentpanel}"
MIN_NODE_MAJOR=20
REQUIRED_NODE_MAJOR="${REQUIRED_NODE_MAJOR:-22}"

node_installed() { command_exists node; }
node_major() {
  command_exists node || { echo 0; return; }
  node -v 2>/dev/null | sed 's/^v//' | cut -d. -f1
}
node_version() { node -v 2>/dev/null || echo "not installed"; }
npm_version() { npm -v 2>/dev/null || echo "not installed"; }
node_compatible() {
  local major
  major="$(node_major)"
  [ "${major:-0}" -ge "$MIN_NODE_MAJOR" ] && command_exists npm
}

postgres_installed() { command_exists psql || package_installed postgresql; }
postgres_active() {
  service_active postgresql && return 0
  runuser -u postgres -- pg_isready -q 2>/dev/null || pg_isready -q 2>/dev/null
}
redis_installed() { command_exists redis-server || package_installed redis-server; }
redis_active() {
  service_active redis-server && return 0
  command_exists redis-cli && redis-cli ping 2>/dev/null | grep -q PONG
}

db_role_exists() {
  postgres_active || return 1
  runuser -u postgres -- psql -tAc "SELECT 1 FROM pg_roles WHERE rolname='${1:-silentpanel}'" 2>/dev/null | grep -q 1
}
db_exists() {
  postgres_active || return 1
  runuser -u postgres -- psql -tAc "SELECT 1 FROM pg_database WHERE datname='${1:-silentpanel}'" 2>/dev/null | grep -q 1
}

prisma_client_generated() {
  [ -d "$APP_DIR/node_modules/.prisma/client" ] || [ -d "$APP_DIR/packages/database/node_modules/.prisma/client" ]
}

migrations_table_exists() {
  postgres_active || return 1
  runuser -u postgres -- psql -d silentpanel -tAc "SELECT 1 FROM information_schema.tables WHERE table_name='_prisma_migrations'" 2>/dev/null | grep -q 1
}

env_file_present() { [ -f "$APP_DIR/.env" ]; }

cloudflared_installed() { command_exists cloudflared; }

# Authentication means a valid cert.pem from `cloudflared tunnel login`.
cloudflared_authenticated() {
  [ -s "${HOME:-/root}/.cloudflared/cert.pem" ] || [ -s /root/.cloudflared/cert.pem ] || [ -s /etc/cloudflared/cert.pem ]
}

cloudflared_tunnel_configured() {
  [ -s /etc/cloudflared/config.yml ] || [ -s /etc/cloudflared/config.yaml ]
}

cloudflared_service_active() { service_active cloudflared; }

# Print a human-readable detection table for the panel installer.
detect_panel_dependencies() {
  section "Dependency detection"
  local line
  line() { printf "  %-24s %s\n" "$1" "$2"; }
  local os_line node_line npm_line git_line psql_line redis_line nginx_line
  os_line="$(os_summary 2>/dev/null || echo unknown)"
  if node_installed; then node_line="$(node_version) (compatible: $([ "$(node_major)" -ge "$MIN_NODE_MAJOR" ] && echo yes || echo no))"; else node_line="not installed"; fi
  npm_line="$(npm_version)"
  git_line="$(command_exists git && git --version || echo 'not installed')"
  psql_line="$(postgres_installed && echo installed || echo 'not installed') / service: $(postgres_active && echo active || echo inactive)"
  redis_line="$(redis_installed && echo installed || echo 'not installed') / service: $(redis_active && echo active || echo inactive)"
  nginx_line="$(package_installed nginx && echo installed || echo 'not installed') / service: $(service_active nginx && echo active || echo inactive)"
  line "Operating system" "$os_line"
  line "Node.js" "$node_line"
  line "npm" "$npm_line"
  line "Git" "$git_line"
  line "PostgreSQL" "$psql_line"
  line "Redis" "$redis_line"
  line "Nginx" "$nginx_line"
  line "curl" "$(command_exists curl && echo installed || echo 'not installed')"
  line "build-essential" "$(command_exists gcc && echo installed || echo 'not installed')"
  line "OpenSSL" "$(command_exists openssl && openssl version 2>/dev/null || echo 'not installed')"
  line "Python 3" "$(command_exists python3 && python3 --version 2>&1 || echo 'not installed')"
  line "cloudflared" "$(cloudflared_installed && echo installed || echo 'not installed')"
  line "Cloudflare auth" "$(cloudflared_authenticated && echo authenticated || echo 'not authenticated')"
}

detect_install_state() {
  section "Existing installation detection"
  local line
  line() { printf "  %-24s %s\n" "$1" "$2"; }
  line "Install directory" "$APP_DIR $([ -d "$APP_DIR" ] && echo '(present)' || echo '(missing)')"
  line "Environment file" "$(env_file_present && echo present || echo missing)"
  line "Node dependencies" "$([ -d "$APP_DIR/node_modules" ] && echo installed || echo missing)"
  line "Prisma client" "$(prisma_client_generated && echo generated || echo missing)"
  line "API build" "$([ -f "$APP_DIR/apps/api/dist/main.js" ] && echo present || echo missing)"
  line "Web build" "$([ -f "$APP_DIR/apps/web/.next/BUILD_ID" ] && echo present || echo missing)"
  line "API service" "$(service_active silentpanel-api && echo active || echo inactive)"
  line "Web service" "$(service_active silentpanel-web && echo active || echo inactive)"
  line "Nginx" "$(service_active nginx && echo active || echo inactive)"
  if postgres_active; then
    line "Database silentpanel" "$(db_exists silentpanel && echo exists || echo missing)"
    line "Database user" "$(db_role_exists silentpanel && echo exists || echo missing)"
  fi
}
