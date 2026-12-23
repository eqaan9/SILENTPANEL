#!/usr/bin/env bash
# Operating system detection and validation.

detect_os() {
  if [ ! -f /etc/os-release ]; then
    die "Cannot detect the operating system: /etc/os-release is missing."
  fi
  local id version codename pretty
  # shellcheck disable=SC1091
  . /etc/os-release
  OS_ID="${ID:-unknown}"
  OS_VER="${VERSION_ID:-unknown}"
  OS_CODENAME="${VERSION_CODENAME:-}"
  OS_PRETTY="${PRETTY_NAME:-$OS_ID $OS_VER}"
  case "$(uname -m)" in
    x86_64|amd64) ARCH="amd64" ;;
    aarch64|arm64) ARCH="arm64" ;;
    *) ARCH="$(uname -m)" ;;
  esac

  case "$OS_ID" in
    ubuntu|debian) ;;
    *)
      err "Unsupported operating system: ${OS_PRETTY}."
      err "SILENTPANEL supports Ubuntu 22.04/24.04 and Debian 12 (or newer)."
      err "Install one of these systems on a fresh VPS, then run the installer again."
      exit 1
      ;;
  esac

  local major="${OS_VER%%.*}"
  if [ "$OS_ID" = "ubuntu" ] && [ "${major:-0}" -lt 22 ]; then
    die "Ubuntu ${OS_VER} is not supported. Use Ubuntu 22.04 or 24.04."
  fi
  if [ "$OS_ID" = "debian" ] && [ "${major:-0}" -lt 12 ]; then
    die "Debian ${OS_VER} is not supported. Use Debian 12 or newer."
  fi
  export OS_ID OS_VER OS_CODENAME OS_PRETTY ARCH
}

ensure_supported_os() {
  detect_os
}

os_summary() {
  printf '%s (%s)' "${OS_PRETTY:-$OS_ID $OS_VER}" "$ARCH"
}
