#!/usr/bin/env bash
# Install missing system dependencies. Existing compatible packages are reused.

install_base_packages() {
  local missing=()
  command_exists curl || missing+=("curl")
  command_exists git || missing+=("git")
  command_exists gpg || missing+=("gnupg")
  command_exists gcc || missing+=("build-essential")
  command_exists openssl || missing+=("openssl")
  command_exists python3 || missing+=("python3")
  package_installed ca-certificates || missing+=("ca-certificates")
  package_installed lsb-release || missing+=("lsb-release")
  if [ "${#missing[@]}" -gt 0 ]; then
    log "Installing base packages: ${missing[*]}"
    apt_install "${missing[@]}"
  else
    ok "Base packages are already installed"
  fi
}

install_postgres() {
  if postgres_installed; then
    ok "PostgreSQL is already installed"
  else
    log "Installing PostgreSQL"
    apt_install postgresql postgresql-contrib
  fi
  if systemd_running; then
    systemctl enable postgresql >/dev/null 2>&1 || true
    timeout 30 systemctl start --no-block postgresql >/dev/null 2>&1 || true
  else
    local pg_ver
    pg_ver="$(ls /etc/postgresql 2>/dev/null | sort -V | tail -1 || true)"
    if [ -n "$pg_ver" ] && command_exists pg_ctlcluster; then
      pg_ctlcluster "$pg_ver" main start >/dev/null 2>&1 || true
    fi
    service postgresql start >/dev/null 2>&1 || true
  fi
  local i
  for i in $(seq 1 30); do
    if pg_isready -q 2>/dev/null; then break; fi
    sleep 1
  done
  pg_isready -q || die "PostgreSQL did not become ready. Start it with: pg_ctlcluster <version> main start"
  ok "PostgreSQL is running"
}

install_redis() {
  if redis_installed; then
    ok "Redis is already installed"
  else
    log "Installing Redis"
    apt_install redis-server
  fi
  if systemd_running; then
    systemctl enable redis-server >/dev/null 2>&1 || true
    timeout 30 systemctl start --no-block redis-server >/dev/null 2>&1 || true
  else
    if ! redis-cli ping 2>/dev/null | grep -q PONG; then
      redis-server /etc/redis/redis.conf --daemonize yes >/dev/null 2>&1 || service redis-server start >/dev/null 2>&1 || true
    fi
  fi
  local i
  for i in $(seq 1 30); do
    if redis-cli ping 2>/dev/null | grep -q PONG; then break; fi
    sleep 1
  done
  redis-cli ping 2>/dev/null | grep -q PONG || die "Redis did not respond to ping."
  ok "Redis is running"
}

install_nginx() {
  if package_installed nginx; then
    ok "Nginx is already installed"
  else
    log "Installing Nginx"
    apt_install nginx
  fi
  if systemd_running; then
    systemctl enable nginx >/dev/null 2>&1 || true
    timeout 30 systemctl start --no-block nginx >/dev/null 2>&1 || true
  else
    if ! port_listening 80 && ! pgrep -x nginx >/dev/null 2>&1; then
      nginx >/dev/null 2>&1 || service nginx start >/dev/null 2>&1 || true
    fi
  fi
  local i
  for i in $(seq 1 20); do
    if service_active nginx || port_listening 80; then break; fi
    sleep 1
  done
  if ! service_active nginx && ! port_listening 80; then
    die "Nginx did not start. Check: nginx -t"
  fi
  ok "Nginx is running"
}

install_certbot() {
  if command_exists certbot; then
    ok "Certbot is already installed"
  else
    log "Installing Certbot"
    apt_install certbot python3-certbot-nginx
  fi
}

install_nodejs() {
  local major
  major="$(node_major)"
  if node_installed && [ "${major:-0}" -ge "$MIN_NODE_MAJOR" ]; then
    ok "Reusing existing Node.js $(node_version) and npm $(npm_version)"
    return 0
  fi
  if node_installed; then
    warn "Node.js $(node_version) is older than required (>= v${MIN_NODE_MAJOR}). Installing Node.js ${REQUIRED_NODE_MAJOR}."
  else
    log "Installing Node.js ${REQUIRED_NODE_MAJOR}"
  fi
  command_exists curl || install_base_packages
  if ! curl -fsSL "https://deb.nodesource.com/setup_${REQUIRED_NODE_MAJOR}.x" | bash -; then
    die "Could not add the NodeSource repository. Check network access and try again."
  fi
  apt_install nodejs
  command_exists node || die "Node.js installation failed: node command not found"
  command_exists npm || die "npm installation failed: npm command not found"
  local new_major
  new_major="$(node_major)"
  [ "${new_major:-0}" -ge "$MIN_NODE_MAJOR" ] || die "Installed Node.js $(node_version) is still too old"
  ok "Installed Node.js $(node_version) and npm $(npm_version)"
}
