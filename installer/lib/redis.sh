#!/usr/bin/env bash
# Redis setup for the panel.

setup_redis() {
  install_redis
  local env_file="$APP_DIR/.env"
  local url
  url="$(env_get REDIS_URL "$env_file")"
  if [ -z "$url" ] || [[ "$url" != redis://* ]]; then
    url="redis://127.0.0.1:6379"
  fi
  if ! redis-cli -u "$url" ping 2>/dev/null | grep -q PONG; then
    if [ "$url" != "redis://127.0.0.1:6379" ]; then
      warn "Configured Redis URL did not respond; falling back to local Redis"
      url="redis://127.0.0.1:6379"
    fi
    redis-cli -u "$url" ping 2>/dev/null | grep -q PONG || die "Cannot connect to Redis at configured URL"
  fi
  REDIS_URL="$url"
  REDIS_STATUS="ready (${url%%@*}@...)"
  ok "Redis connection verified"
}
