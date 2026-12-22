#!/usr/bin/env bash
set -euo pipefail

read -rp "Cloudflare API token: " CF_TOKEN
read -rp "Zone name (e.g. example.com): " ZONE
read -rp "Subdomain for panel (e.g. panel): " SUBDOMAIN
read -rp "Server public IP: " IP

ZONE_ID=$(curl -s -X GET "https://api.cloudflare.com/client/v4/zones?name=${ZONE}" \
  -H "Authorization: Bearer ${CF_TOKEN}" -H "Content-Type: application/json" | \
  python3 -c 'import sys,json;d=json.load(sys.stdin);print(d["result"][0]["id"] if d.get("result") else "")')

if [ -z "$ZONE_ID" ]; then
  echo "Zone not found"
  exit 1
fi

FQDN="${SUBDOMAIN}.${ZONE}"
curl -s -X POST "https://api.cloudflare.com/client/v4/zones/${ZONE_ID}/dns_records" \
  -H "Authorization: Bearer ${CF_TOKEN}" -H "Content-Type: application/json" \
  --data "{\"type\":\"A\",\"name\":\"${FQDN}\",\"content\":\"${IP}\",\"ttl\":300,\"proxied\":true}" | python3 -m json.tool

echo ""
echo "DNS record created for ${FQDN} -> ${IP}"
echo "Update /opt/silentpanel/.env:"
echo "  NEXT_PUBLIC_API_URL=https://${FQDN}/api/v1"
echo "Then restart: systemctl restart silentpanel-web silentpanel-api"