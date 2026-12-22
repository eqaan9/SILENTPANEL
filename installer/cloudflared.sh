#!/usr/bin/env bash
set -euo pipefail

read -rp "Cloudflare Tunnel token: " CF_TUNNEL_TOKEN

echo "==> Installing cloudflared"
curl -fsSL https://pkg.cloudflare.com/cloudflare-main.gpg | gpg --dearmor -o /usr/share/keyrings/cloudflare-main.gpg
echo "deb [signed-by=/usr/share/keyrings/cloudflare-main.gpg] https://pkg.cloudflare.com/cloudflared any main" > /etc/apt/sources.list.d/cloudflared.list
apt-get update
apt-get install -y cloudflared

echo "==> Installing tunnel service"
cloudflared service install "$CF_TUNNEL_TOKEN"
systemctl enable --now cloudflared

echo "Tunnel connected. In Cloudflare Zero Trust, add public hostnames:"
echo "  panel.yourdomain.com -> http://localhost:3000"
echo "  api.yourdomain.com   -> http://localhost:3001"