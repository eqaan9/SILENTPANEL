#!/usr/bin/env bash
# Shared helpers for the SILENTPANEL installer.
# This file only defines functions and constants. Entry scripts set strict mode.

if [ -t 1 ]; then
  C_RESET=$'\033[0m'; C_BOLD=$'\033[1m'; C_RED=$'\033[31m'; C_GREEN=$'\033[32m'
  C_YELLOW=$'\033[33m'; C_BLUE=$'\033[34m'; C_CYAN=$'\033[36m'; C_MAGENTA=$'\033[35m'
else
  C_RESET=""; C_BOLD=""; C_RED=""; C_GREEN=""; C_YELLOW=""; C_BLUE=""; C_CYAN=""; C_MAGENTA=""
fi

LOG_FILE="${SILENTPANEL_INSTALLER_LOG:-/var/log/silentpanel-installer.log}"

_log() {
  local level="$1"; shift
  [ -n "${LOG_FILE:-}" ] || return 0
  local dir can_write=0
  dir="$(dirname "$LOG_FILE")"
  if [ -w "$LOG_FILE" ]; then
    can_write=1
  elif [ ! -e "$LOG_FILE" ] && mkdir -p "$dir" 2>/dev/null && [ -w "$dir" ]; then
    can_write=1
  fi
  if [ "$can_write" -eq 1 ]; then
    printf '[%s] %s %s\n' "$(date '+%Y-%m-%d %H:%M:%S')" "$level" "$*" >>"$LOG_FILE" 2>/dev/null || true
  fi
  return 0
}

log()   { printf "${C_BLUE}[*]${C_RESET} %s\n" "$*"; _log INFO "$*"; }
info()  { printf "${C_CYAN}[i]${C_RESET} %s\n" "$*"; _log INFO "$*"; }
ok()    { printf "${C_GREEN}[OK]${C_RESET} %s\n" "$*"; _log OK "$*"; }
warn()  { printf "${C_YELLOW}[!]${C_RESET} %s\n" "$*" >&2; _log WARN "$*"; }
err()   { printf "${C_RED}[X]${C_RESET} %s\n" "$*" >&2; _log ERROR "$*"; }
die()   { err "$*"; exit 1; }

section() {
  printf "\n${C_BOLD}${C_CYAN}== %s ==${C_RESET}\n" "$*"
  _log INFO "== $* =="
}

banner() {
  printf "\n${C_MAGENTA}${C_BOLD}"
  cat <<'BANNER'
+--------------------------------------------------+
|              SILENTPANEL INSTALLER               |
|            Minecraft Hosting Platform            |
+--------------------------------------------------+
BANNER
  printf "${C_RESET}\n"
}

require_root() {
  if [ "$(id -u)" -ne 0 ]; then
    die "This command must run as root. Use: sudo bash $0"
  fi
}

# Reconnect stdin to the terminal when the script is piped (curl | bash).
ensure_tty() {
  if [ ! -t 0 ] && [ -r /dev/tty ] && [ -w /dev/tty ]; then
    exec </dev/tty
  fi
}

is_interactive() { [ -t 0 ]; }

can_prompt() { [ -t 0 ]; }

require_tty() {
  if ! can_prompt; then
    err "This operation needs an interactive terminal."
    err "Run it from a terminal, or provide the documented environment variables."
    return 1
  fi
}

# ask <prompt> [default]
ask() {
  local prompt="$1" default="${2:-}" answer=""
  if [ -n "$default" ]; then
    printf "%s [%s]: " "$prompt" "$default" >&2
  else
    printf "%s: " "$prompt" >&2
  fi
  if ! IFS= read -r answer; then answer=""; fi
  if [ -z "$answer" ]; then answer="$default"; fi
  printf '%s' "$answer"
}

ask_required() {
  local prompt="$1" default="${2:-}" answer=""
  while true; do
    answer="$(ask "$prompt" "$default")"
    if [ -n "$answer" ]; then printf '%s' "$answer"; return 0; fi
    warn "A value is required."
    can_prompt || return 1
  done
}

# ask_yes_no <prompt> [default: n|y]
ask_yes_no() {
  local prompt="$1" default="${2:-n}" answer="" suffix="[y/N]"
  [ "$default" = "y" ] && suffix="[Y/n]"
  printf "%s %s: " "$prompt" "$suffix" >&2
  if ! IFS= read -r answer; then answer=""; fi
  if [ -z "$answer" ]; then answer="$default"; fi
  case "$answer" in y|Y|yes|YES) return 0 ;; *) return 1 ;; esac
}

ask_secret() {
  local prompt="$1" answer=""
  printf "%s: " "$prompt" >&2
  IFS= read -rs answer || answer=""
  printf '\n' >&2
  printf '%s' "$answer"
}

confirm() {
  local prompt="${1:-Continue?}"
  ask_yes_no "$prompt" "n"
}

validate_domain() {
  local d="$1"
  [[ "$d" =~ ^([A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]{2,}$ ]]
}

validate_email() {
  local e="$1"
  [[ "$e" =~ ^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$ ]]
}

validate_username() {
  local u="$1"
  [[ "$u" =~ ^[A-Za-z0-9_.-]{3,32}$ ]]
}

validate_password() {
  local p="$1"
  [ "${#p}" -ge 8 ] || return 1
  [[ "$p" =~ [A-Za-z] ]] || return 1
  [[ "$p" =~ [0-9] ]] || return 1
  case "$p" in
    password|password123|12345678|qwerty123|admin123) return 1 ;;
  esac
  return 0
}

validate_port() {
  local p="$1"
  [[ "$p" =~ ^[0-9]+$ ]] && [ "$p" -ge 1 ] && [ "$p" -le 65535 ]
}

validate_url() {
  local u="$1"
  [[ "$u" =~ ^https?://[^[:space:]]+$ ]]
}

random_hex() {
  local bytes="${1:-32}"
  if command -v openssl >/dev/null 2>&1; then
    openssl rand -hex "$bytes"
  else
    head -c "$bytes" /dev/urandom | od -An -tx1 | tr -d ' \n'
  fi
}

gen_secret() { random_hex 32; }

gen_db_pass() {
  # URL-safe password (letters and digits only). Avoid pipelines that can SIGPIPE.
  local raw=""
  if command_exists openssl; then
    raw="$(openssl rand -hex 24)"
  else
    raw="$(head -c 48 /dev/urandom | od -An -tx1 | tr -d ' \n')"
  fi
  printf '%s' "${raw:0:24}"
}

gen_enc_key() {
  if command -v openssl >/dev/null 2>&1; then
    openssl rand -base64 32 | tr -d '\n'
  else
    head -c 32 /dev/urandom | base64 | tr -d '\n'
  fi
}

# env_get <key> <file>
env_get() {
  local key="$1" file="$2"
  [ -f "$file" ] || return 0
  awk -F= -v k="$key" '$1 == k { sub(/^[^=]*=/, ""); print; exit }' "$file"
}

# env_set <key> <value> <file>
env_set() {
  local key="$1" val="$2" file="$3" tmp
  mkdir -p "$(dirname "$file")"
  [ -f "$file" ] || : >"$file"
  tmp="$(mktemp)"
  awk -v k="$key" -v v="$val" '
    BEGIN { found = 0 }
    $0 ~ "^" k "=" { print k "=" v; found = 1; next }
    { print }
    END { if (!found) print k "=" v }
  ' "$file" >"$tmp"
  cat "$tmp" >"$file"
  rm -f "$tmp"
}

# load_env_file <file>: exports KEY=VALUE lines without shell evaluation.
load_env_file() {
  local file="$1" line key val
  [ -f "$file" ] || return 0
  while IFS= read -r line || [ -n "$line" ]; do
    case "$line" in ''|'#'*) continue ;; esac
    key="${line%%=*}"
    val="${line#*=}"
    [ "$key" = "$line" ] && continue
    [[ "$key" =~ ^[A-Za-z_][A-Za-z0-9_]*$ ]] || continue
    export "$key=$val"
  done <"$file"
}

detect_os_codename() {
  if [ -f /etc/os-release ]; then
    # shellcheck disable=SC1091
    . /etc/os-release
    printf '%s' "${VERSION_CODENAME:-}"
  fi
}

public_ip() {
  local ip=""
  ip="$(curl -fsS --max-time 6 https://api.ipify.org 2>/dev/null || true)"
  if [ -z "$ip" ]; then
    ip="$(hostname -I 2>/dev/null | awk '{print $1}')"
  fi
  printf '%s' "$ip"
}

# True only when systemd is really running (not just installed).
systemd_running() {
  command_exists systemctl || return 1
  [ -d /run/systemd/system ] || return 1
  local state
  state="$(systemctl is-system-running 2>/dev/null || true)"
  case "$state" in
    running|degraded|starting|initializing) return 0 ;;
  esac
  return 1
}

require_systemd() {
  if systemd_running; then return 0; fi
  warn "systemd is not running on this system (for example a container)."
  warn "SILENTPANEL will use its built-in background supervisor for its services."
  return 0
}

# service_active checks systemd when available, otherwise the built-in
# background supervisor PID files.
service_active() {
  local svc="$1"
  if systemd_running; then
    systemctl is-active --quiet "$svc" 2>/dev/null
    return $?
  fi
  if declare -F sp_active >/dev/null 2>&1; then
    sp_active "$svc"
    return $?
  fi
  return 1
}

service_status_label() {
  local svc="$1"
  if systemd_running; then
    if systemctl is-active --quiet "$svc" 2>/dev/null; then
      printf 'active'
    elif systemctl cat "${svc}.service" >/dev/null 2>&1; then
      printf 'inactive'
    else
      printf 'not installed'
    fi
    return 0
  fi
  if declare -F sp_status_label >/dev/null 2>&1; then
    sp_status_label "$svc"
  else
    printf 'not checked (systemd not running)'
  fi
}

# Start/stop/reload helpers that work with or without systemd.
sp_service_restart() {
  local svc="$1"
  if systemd_running; then
    timeout 60 systemctl restart "$svc" 2>/dev/null
    return $?
  fi
  return 1
}

command_exists() { command -v "$1" >/dev/null 2>&1; }

package_installed() { dpkg -s "$1" >/dev/null 2>&1; }

port_listening() {
  local port="$1"
  if command_exists ss; then
    ss -ltn 2>/dev/null | awk '{print $4}' | grep -Eq "[:.]${port}$"
  else
    return 1
  fi
}

total_ram_mb() { free -m | awk '/^Mem:/{print $2}'; }
total_swap_mb() { free -m | awk '/^Swap:/{print $2}'; }
cpu_cores() { nproc 2>/dev/null || echo 1; }
disk_avail_gb() { df -BG / | awk 'NR==2{gsub("G","",$4); print $4}'; }

apt_install() {
  export DEBIAN_FRONTEND=noninteractive
  if ! apt-get update -qq; then
    die "apt-get update failed. Check your network and package sources."
  fi
  if ! apt-get install -y --no-install-recommends "$@"; then
    die "Package installation failed: $*"
  fi
}

health_check() {
  local url="$1" tries="${2:-30}" i
  for i in $(seq 1 "$tries"); do
    if curl -fsS --max-time 5 "$url" >/dev/null 2>&1; then return 0; fi
    sleep 1
  done
  return 1
}

# Build memory options for low-memory VPS nodes.
build_node_options() {
  local ram
  ram="$(total_ram_mb)"
  if [ "${ram:-0}" -lt 2048 ]; then
    printf '%s' "--max-old-space-size=1280"
  elif [ "${ram:-0}" -lt 3072 ]; then
    printf '%s' "--max-old-space-size=2048"
  else
    printf '%s' "--max-old-space-size=4096"
  fi
}

log_cmd() {
  _log INFO "RUN: $*"
  "$@"
}

# Run git against an application directory owned by the service user.
git_repo() {
  local dir="$1"; shift
  git -c safe.directory="$dir" -C "$dir" "$@"
}

# Returns success when a path is a generated build artifact that may be discarded
# during an update without risking source code or deployment configuration.
is_known_generated_artifact() {
  case "$1" in
    *.tsbuildinfo) return 0 ;;
    dist|dist/*) return 0 ;;
    node_modules|node_modules/*) return 0 ;;
    .next|.next/*) return 0 ;;
    .cache|.cache/*) return 0 ;;
    *.log) return 0 ;;
    apps/api/dist|apps/api/dist/*) return 0 ;;
    apps/web/dist|apps/web/dist/*) return 0 ;;
    *) return 1 ;;
  esac
}

# Prepare a git checkout for a fast-forward update.
# Reverts only known generated artifacts. Stops on genuine tracked changes.
prepare_git_update() {
  local dir="$1"
  local -a changed=() generated=() genuine=()
  local file

  while IFS= read -r file; do
    [ -n "$file" ] || continue
    changed+=("$file")
  done < <({ git_repo "$dir" diff --name-only 2>/dev/null || true; git_repo "$dir" diff --cached --name-only 2>/dev/null || true; } | sort -u)

  for file in ${changed[@]+"${changed[@]}"}; do
    if is_known_generated_artifact "$file"; then
      generated+=("$file")
    else
      genuine+=("$file")
    fi
  done

  if [ "${#generated[@]}" -gt 0 ]; then
    info "Reverting generated build artifacts before update:"
    for file in "${generated[@]}"; do
      info "  $file"
      git_repo "$dir" checkout HEAD -- "$file" >/dev/null 2>&1 || warn "Could not revert generated artifact: $file"
    done
  fi

  if [ "${#genuine[@]}" -gt 0 ]; then
    err "Update stopped: tracked files have local changes."
    err "Review or commit these files before updating:"
    for file in "${genuine[@]}"; do
      err "  - $file"
    done
    return 1
  fi
  return 0
}
