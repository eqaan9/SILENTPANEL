#!/usr/bin/env bash
# Shared installer helpers for SILENTPANEL.

# Colors
if [ -t 1 ]; then
  C_RESET="\033[0m"; C_BOLD="\033[1m"; C_RED="\033[31m"; C_GREEN="\033[32m"
  C_YELLOW="\033[33m"; C_BLUE="\033[34m"; C_CYAN="\033[36m"; C_MAGENTA="\033[35m"
else
  C_RESET=""; C_BOLD=""; C_RED=""; C_GREEN=""; C_YELLOW=""; C_BLUE=""; C_CYAN=""; C_MAGENTA=""
fi

log()   { printf "${C_BLUE}[*]${C_RESET} %s\n" "$*"; }
info()  { printf "${C_CYAN}[i]${C_RESET} %s\n" "$*"; }
ok()    { printf "${C_GREEN}[✓]${C_RESET} %s\n" "$*"; }
warn()  { printf "${C_YELLOW}[!]${C_RESET} %s\n" "$*"; }
err()   { printf "${C_RED}[✗]${C_RESET} %s\n" "$*" >&2; }
die()   { err "$*"; exit 1; }

banner() {
  printf "\n${C_MAGENTA}${C_BOLD}"
  cat <<'BANNER'
╔══════════════════════════════════════════════════╗
║              SILENTPANEL INSTALLER               ║
║            Minecraft Hosting Platform            ║
╚══════════════════════════════════════════════════╝
BANNER
  printf "${C_RESET}\n"
}

require_root() {
  if [ "$(id -u)" -ne 0 ]; then die "Run as root: sudo bash $0"; fi
}

detect_os() {
  if [ -f /etc/os-release ]; then
    . /etc/os-release
    OS_ID="${ID:-unknown}"
    OS_VER="${VERSION_ID:-unknown}"
    OS_CODENAME="${VERSION_CODENAME:-}"
  else
    die "Cannot detect OS: /etc/os-release missing"
  fi
  ARCH="$(dpkg --print-architecture 2>/dev/null || uname -m)"
  case "$ARCH" in
    amd64|x86_64) ARCH=amd64 ;;
    arm64|aarch64) ARCH=arm64 ;;
  esac
}

ensure_apt() {
  detect_os
  case "$OS_ID" in
    ubuntu|debian) ;;
    *) die "Unsupported OS: $OS_ID. Ubuntu/Debian required." ;;
  esac
}

apt_install() {
  export DEBIAN_FRONTEND=noninteractive
  apt-get update -qq
  apt-get install -y -qq "$@" >/dev/null 2>&1 || apt-get install -y "$@"
}

gen_secret() { openssl rand -hex 32; }
gen_db_pass() { openssl rand -base64 24 | tr -d '/+=' | head -c 24; }
gen_enc_key() { openssl rand -base64 32 | tr -d '\n'; }

APP_DIR="${APP_DIR:-/opt/silentpanel}"
SERVICE_USER="${SERVICE_USER:-silentpanel}"

create_service_user() {
  if ! id -u "$SERVICE_USER" >/dev/null 2>&1; then
    useradd --system --home-dir "$APP_DIR" --shell /usr/sbin/nologin "$SERVICE_USER" 2>/dev/null || true
  fi
}

check_disk() {
  local avail
  avail=$(df -BG / | awk 'NR==2{gsub("G","",$4);print $4}')
  if [ "${avail:-0}" -lt 5 ]; then warn "Low disk space: ${avail}GB available (recommend >=5GB)"; fi
}

check_ram() {
  local mem
  mem=$(free -m | awk '/^Mem:/{print $2}')
  if [ "${mem:-0}" -lt 1024 ]; then warn "Low RAM: ${mem}MB (recommend >=2GB)"; fi
}

set_env() {
  # set_env KEY VALUE FILE
  local key="$1" val="$2" file="$3"
  if grep -q "^${key}=" "$file" 2>/dev/null; then
    # use | delimiter to be safe with slashes
    sed -i "s|^${key}=.*|${key}=${val}|" "$file"
  else
    printf '%s=%s\n' "$key" "$val" >> "$file"
  fi
}

health_check() {
  local url="$1" tries="${2:-30}"
  for i in $(seq 1 "$tries"); do
    if curl -fsS "$url" >/dev/null 2>&1; then return 0; fi
    sleep 1
  done
  return 1
}
path_safe() { :; }
