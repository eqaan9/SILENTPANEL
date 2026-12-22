#!/usr/bin/env bash
set -euo pipefail
# SILENTPANEL one-line installer entrypoint.
# Usage: curl -fsSL https://raw.githubusercontent.com/USERNAME/SILENTPANEL/main/install.sh | sudo bash

REPO_URL="${REPO_URL:-https://github.com/eqaan9/SILENTPANEL.git}"
INSTALL_DIR="${INSTALL_DIR:-/opt/silentpanel-installer}"

if [ "$(id -u)" -ne 0 ]; then
  echo "Run as root: sudo bash"
  exit 1
fi

if [ ! -d "$INSTALL_DIR/.git" ]; then
  git clone "$REPO_URL" "$INSTALL_DIR"
else
  git -C "$INSTALL_DIR" pull --ff-only || true
fi

exec bash "$INSTALL_DIR/installer/install.sh" "$@"
