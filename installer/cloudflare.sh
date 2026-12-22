#!/usr/bin/env bash
set -euo pipefail
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "$DIR/lib/common.sh"
require_root

read -rsp "Cloudflare API token: " CF_TOKEN; echo
read -rp "Zone name (e.g. example.com): " ZONE
read -rp "Subdomain for panel (e.g. panel): " SUBDOMAIN
read -rp "Server public IP: " IP

[ -z "$CF_TOKEN" ] && die "Token required"
[ -z "$ZONE" ] && die "Zone required"

log "Looking up zone"
ZONE_ID=$(curl -s -X GET "https://api.cloudflare.com/client/v4/zones?name=${ZONE}" \
  -H "Authorization: Bearer ${CF_TOKEN}" -H "Content-Type: application/json" | \
  python3 -c 'import sys,json;d=json.load(sys.stdin);print(d["result"][0]["id"] if d.get("result") else "")')

[ -z "$ZONE_ID" ] && die "Zone not found: $ZONE"

FQDN="${SUBDOMAIN}.${ZONE}"
log "Creating DNS record ${FQDN} -> ${IP}"
curl -s -X POST "https://api.cloudflare.com/client/v4/zones/${ZONE_ID}/dns_records" \
  -H "Authorization: Bearer ${CF_TOKEN}" -H "Content-Type: application/json" \
  --data "{\"type\":\"A\",\"name\":\"${FQDN}\",\"content\":\"${IP}\",\"ttl\":300,\"proxied\":true}" | python3 -m json.tool

# Store token securely for panel (optional)
mkdir -p /etc/silentpanel
printf '%s' "$CF_TOKEN" > /etc/silentpanel/cloudflare.token
chmod 600 /etc/silentpanel/cloudflare.token

ok "DNS record created for ${FQDN} -> ${IP}"
info "Update panel .env:"
echo "  NEXT_PUBLIC_API_URL=https://${FQDN}/api/v1"
echo "  WEB_ORIGIN=https://${FQDN}"
info "Then rebuild web and restart services."
