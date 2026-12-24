#!/usr/bin/env bash
# System requirement checks, status view and logs.

show_requirements() {
  detect_os
  section "System requirements"
  local ram_mb swap_mb disk_gb cpu
  ram_mb="$(total_ram_mb)"; swap_mb="$(total_swap_mb)"; disk_gb="$(disk_avail_gb)"; cpu="$(cpu_cores)"
  echo "  Operating system : $(os_summary)"
  echo "  Kernel           : $(uname -r)"
  echo "  CPU cores        : ${cpu}"
  echo "  RAM              : ${ram_mb} MB"
  echo "  Swap             : ${swap_mb} MB"
  echo "  Free disk (/)    : ${disk_gb} GB"
  if curl -fsS --max-time 6 https://github.com >/dev/null 2>&1; then
    echo "  Network          : reachable"
  else
    echo "  Network          : cannot reach github.com (check network)"
  fi

  echo ""
  echo "  Ports:"
  local p
  for p in 80 443 3000 3001 8443; do
    if port_listening "$p"; then
      echo "    ${p}: in use"
    else
      echo "    ${p}: free"
    fi
  done

  echo ""
  if ! systemd_running; then
    echo "  Systemd          : not running (services cannot be checked or managed)"
    warn "systemd is not running in this environment (for example a container without systemd)."
    warn "Persistent services such as the API, web app and cloudflared cannot run here."
  fi
  echo "  Relevant services:"
  local svc
  for svc in postgresql redis-server nginx silentpanel-api silentpanel-web silentagent cloudflared; do
    printf "    %-18s %s\n" "$svc" "$(service_status_label "$svc")"
  done

  echo ""
  local warnings=0
  if [ "${ram_mb:-0}" -lt 2048 ]; then
    warn "RAM is below 2 GB. Builds may need swap."
    warnings=$((warnings + 1))
  fi
  if [ "${swap_mb:-0}" -lt 512 ] && [ "${ram_mb:-0}" -lt 2048 ]; then
    warn "No swap configured on a low-memory system. Installation may fail during the build."
    warnings=$((warnings + 1))
  fi
  if [ "${disk_gb:-0}" -lt 10 ]; then
    warn "Less than 10 GB free disk. 10 GB or more is recommended."
    warnings=$((warnings + 1))
  fi
  if [ "$warnings" -eq 0 ]; then
    ok "System meets the recommended requirements."
  fi
}

show_status() {
  section "SILENTPANEL status"
  local svc
  printf "  %-20s %s\n" "systemd" "$(systemd_running && echo running || echo 'not running (service state unavailable)')"
  for svc in silentpanel-api silentpanel-web silentagent cloudflared nginx postgresql redis-server; do
    printf "  %-20s %s\n" "$svc" "$(service_status_label "$svc")"
  done

  echo ""
  echo "  API (port 3001): $(curl -fsS --max-time 5 http://127.0.0.1:3001/api/v1/health 2>/dev/null || echo 'unreachable')"
  echo "  Via Nginx (80) : $(curl -fsS --max-time 5 http://127.0.0.1/api/v1/health 2>/dev/null || echo 'unreachable')"
  local web_code
  web_code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 5 http://127.0.0.1:3000/ 2>/dev/null || echo '000')"
  echo "  Web (port 3000): HTTP ${web_code}"

  local app_dir="${APP_DIR:-/opt/silentpanel}"
  local env_file="$app_dir/.env"
  echo ""
  if [ -f "$env_file" ]; then
    local db_url
    db_url="$(env_get DATABASE_URL "$env_file")"
    if [ -n "$db_url" ] && command_exists psql && psql "$db_url" -tAc 'SELECT 1' >/dev/null 2>&1; then
      echo "  Database       : connected"
    else
      echo "  Database       : connection failed"
    fi
  else
    echo "  Environment    : missing (${env_file})"
  fi
  if command_exists redis-cli && redis-cli ping 2>/dev/null | grep -q PONG; then
    echo "  Redis          : PONG"
  else
    echo "  Redis          : not responding"
  fi
  echo "  API build      : $([ -f "$app_dir/apps/api/dist/main.js" ] && echo present || echo missing)"
  echo "  Web build      : $([ -f "$app_dir/apps/web/dist/index.html" ] && echo present || echo missing)"
  echo "  Prisma Client  : $(prisma_client_generated && echo generated || echo missing)"
  echo ""
  local cf_bin="missing" cf_token="not stored"
  cloudflared_installed && cf_bin="installed"
  cloudflared_token_configured && cf_token="stored"
  echo "  Cloudflare     : binary=${cf_bin}, token=${cf_token}, service=$(service_status_label cloudflared), connection=$(cloudflared_connection_state)"
  echo ""
  echo "  Disk / Memory:"
  df -h / | tail -1
  free -h | head -2
}

show_logs() {
  local svc="${1:-silentpanel-api}"
  if ! systemd_running; then
    warn "systemd/journald is not running; service logs are unavailable."
    return 1
  fi
  journalctl -u "$svc" -n 100 --no-pager 2>/dev/null || warn "No logs found for ${svc}"
}

show_all_logs() {
  journalctl -u silentpanel-api -u silentpanel-web -u silentagent -u cloudflared -n 100 --no-pager 2>/dev/null || true
}
