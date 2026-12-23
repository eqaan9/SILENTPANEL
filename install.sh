#!/usr/bin/env bash
# SILENTPANEL one-command installer entrypoint.
# Usage: curl -fsSL https://raw.githubusercontent.com/eqaan9/SILENTPANEL/main/install.sh | sudo bash
set -Eeuo pipefail

REPO_URL="${REPO_URL:-https://github.com/eqaan9/SILENTPANEL.git}"
INSTALLER_DIR="${INSTALLER_DIR:-/opt/silentpanel-installer}"

if [ "$(id -u)" -ne 0 ]; then
  echo "This installer must run as root. Use: sudo bash" >&2
  exit 1
fi

# When piped (curl | bash), reconnect stdin to the terminal if one is available.
if [ ! -t 0 ] && (exec </dev/tty) 2>/dev/null; then
  exec </dev/tty
fi

if [ ! -t 0 ] && [ "$#" -eq 0 ]; then
  cat >&2 <<'EOF'
SILENTPANEL needs a terminal for the interactive menu, but no terminal is attached.

Run a non-interactive command instead:
  Panel install:
    curl -fsSL https://raw.githubusercontent.com/eqaan9/SILENTPANEL/main/install.sh | sudo \
      REPO_URL=https://github.com/eqaan9/SILENTPANEL.git ACCESS_METHOD=ip \
      ADMIN_USERNAME=admin ADMIN_EMAIL=admin@example.com ADMIN_PASSWORD='YourStrongPass1' \
      bash -s -- install panel

  Node install:
    curl -fsSL https://raw.githubusercontent.com/eqaan9/SILENTPANEL/main/install.sh | sudo \
      PANEL_URL=https://panel.example.com/api/v1 ENROLLMENT_TOKEN=<token> \
      PUBLIC_ADDRESS=<node-ip> bash -s -- install node

  Help:
    curl -fsSL https://raw.githubusercontent.com/eqaan9/SILENTPANEL/main/install.sh | sudo bash -s -- --help
EOF
  exit 1
fi

install_prerequisites() {
  local missing=()
  command -v git >/dev/null 2>&1 || missing+=(git)
  command -v curl >/dev/null 2>&1 || missing+=(curl)
  [ -f /etc/ssl/certs/ca-certificates.crt ] || missing+=(ca-certificates)
  if [ "${#missing[@]}" -gt 0 ]; then
    export DEBIAN_FRONTEND=noninteractive
    apt-get update -qq
    apt-get install -y --no-install-recommends "${missing[@]}"
  fi
}

install_prerequisites

if [ -d "$INSTALLER_DIR/.git" ]; then
  echo "[*] Updating installer files in ${INSTALLER_DIR}"
  if git -C "$INSTALLER_DIR" fetch -q --depth 1 origin >/dev/null 2>&1; then
    git -C "$INSTALLER_DIR" reset --hard -q FETCH_HEAD >/dev/null 2>&1 || true
  else
    echo "[!] Could not fetch installer updates; using the existing copy." >&2
  fi
elif [ -f "$INSTALLER_DIR/installer/install.sh" ]; then
  echo "[*] Using existing installer at ${INSTALLER_DIR}"
else
  echo "[*] Downloading SILENTPANEL installer files"
  mkdir -p "$(dirname "$INSTALLER_DIR")"
  if ! git clone -q "$REPO_URL" "$INSTALLER_DIR"; then
    echo "[X] Could not clone ${REPO_URL}. Check REPO_URL and network access." >&2
    exit 1
  fi
fi

if [ ! -f "$INSTALLER_DIR/installer/install.sh" ]; then
  echo "[X] Installed files are incomplete: ${INSTALLER_DIR}/installer/install.sh is missing." >&2
  exit 1
fi

exec bash "$INSTALLER_DIR/installer/install.sh" "$@"
