#!/usr/bin/env bash
set -euo pipefail
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "$DIR/lib/common.sh"

echo "=== SILENTPANEL status ==="
for svc in silentpanel-api silentpanel-web silentagent cloudflared nginx postgresql redis-server; do
  if systemctl is-active --quiet "$svc" 2>/dev/null; then st=active; else st=inactive; fi
  printf "%-22s %s\n" "$svc" "$st"
done
echo ""
echo "=== Health ==="
curl -s http://127.0.0.1:3001/api/v1/health || echo "API unreachable"
echo ""
echo "=== Disk ==="
df -h / | tail -1
echo "=== Memory ==="
free -h | head -2