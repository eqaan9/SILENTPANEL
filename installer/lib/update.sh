#!/usr/bin/env bash
# Safe update workflow. Keeps .env, backs up before changes, never resets data.

refresh_nginx_domain() {
  local current=""
  if [ -f /etc/nginx/sites-available/silentpanel ]; then
    current="$(awk '/server_name /{gsub(/;/,""); print $2; exit}' /etc/nginx/sites-available/silentpanel 2>/dev/null || true)"
    [ "$current" = "_" ] && current=""
  fi
  printf '%s' "$current"
}

run_update() {
  require_root
  ensure_supported_os
  detect_os
  require_systemd || return 1
  local app_dir="${APP_DIR:-/opt/silentpanel}"
  APP_DIR="$app_dir"
  export APP_DIR
  local env_file="$app_dir/.env"

  section "Update SILENTPANEL"
  info "This backs up config and database, pulls the latest code, installs changed dependencies,"
  info "applies safe migrations, rebuilds, and restarts services. Your .env is not overwritten."
  [ -d "$app_dir/.git" ] || die "Not a git checkout: ${app_dir}"
  [ -f "$env_file" ] || die "Environment file missing: ${env_file}"

  if can_prompt; then
    confirm "Update SILENTPANEL in ${app_dir} now?" || { info "Update cancelled."; return 0; }
  fi

  local prev_commit branch
  prev_commit="$(git_repo "$app_dir" rev-parse --short HEAD)"
  branch="$(git_repo "$app_dir" rev-parse --abbrev-ref HEAD)"
  [ -n "${GIT_BRANCH:-}" ] && branch="$GIT_BRANCH"
  info "Current commit: ${prev_commit} (branch: ${branch})"

  section "Backup"
  run_backup || warn "Backup step reported a problem; continuing with an extra config backup"
  mkdir -p /var/backups/silentpanel
  local cfg_backup="/var/backups/silentpanel/env_${prev_commit}_$(date +%Y%m%d_%H%M%S).bak"
  umask 077; cp "$env_file" "$cfg_backup"; chmod 600 "$cfg_backup"; umask 022
  ok "Configuration saved: ${cfg_backup}"

  section "Checking local changes"
  if ! prepare_git_update "$app_dir"; then
    die "Update stopped before fetching. Previous commit ${prev_commit} is unchanged."
  fi
  ok "No blocking local changes"

  section "Fetching code"
  if ! git_repo "$app_dir" fetch --all --prune; then
    die "git fetch failed. Check network access and repository permissions."
  fi
  if [ -n "${GIT_BRANCH:-}" ] && [ "$branch" != "$(git_repo "$app_dir" rev-parse --abbrev-ref HEAD)" ]; then
    git_repo "$app_dir" checkout "$branch" || die "Could not switch to branch ${branch}"
  fi
  if ! git_repo "$app_dir" pull --ff-only origin "$branch"; then
    die "git pull --ff-only failed. Local changes or diverged history exist. Previous commit ${prev_commit} is unchanged."
  fi
  ok "Code updated to $(git_repo "$app_dir" rev-parse --short HEAD)"

  section "Dependencies and database"
  local node_options
  node_options="$(build_node_options)"
  export NODE_OPTIONS="$node_options"
  if ! (cd "$app_dir" && npm install --no-audit --no-fund); then
    die "npm install failed. Code is at the new commit, services were not restarted. Recovery: cd ${app_dir} && git checkout ${prev_commit} && npm install"
  fi
  ok "Dependencies installed"

  load_env_file "$env_file"
  local db_url
  db_url="$(env_get DATABASE_URL "$env_file")"
  [ -n "$db_url" ] || die "DATABASE_URL is missing from ${env_file}"
  export DATABASE_URL="$db_url"

  if ! run_migrations; then
    die "Migration failed. No destructive reset was run. Previous commit: ${prev_commit}. Config backup: ${cfg_backup}"
  fi
  # Seed roles, permissions, themes and default settings without touching existing data.
  if ! (cd "$app_dir" && DATABASE_URL="$db_url" node scripts/bootstrap-admin.js >/dev/null); then
    warn "Platform seed step failed; existing data is intact. Check scripts/bootstrap-admin.js output."
  fi

  section "Build"
  if ! (cd "$app_dir" && VITE_API_BASE_URL=/api/v1 NEXT_PUBLIC_API_URL=/api/v1 npm run build); then
    err "Build failed. Services were not restarted."
    info "Recovery: cd ${app_dir} && git checkout ${prev_commit} && VITE_API_BASE_URL=/api/v1 NEXT_PUBLIC_API_URL=/api/v1 npm run build"
    die "Update failed at build step. Previous config backup: ${cfg_backup}"
  fi
  [ -f "$app_dir/apps/api/dist/main.js" ] || die "API build output missing"
  [ -f "$app_dir/apps/web/dist/index.html" ] || die "Web build output missing"
  ok "Build completed"

  section "Restart and verify"
  ensure_service_user
  chown -R "$SERVICE_USER:$SERVICE_USER" "$app_dir"
  chmod 600 "$env_file"
  write_panel_env_files
  install_panel_services
  configure_nginx "$(refresh_nginx_domain)"
  if ! start_panel_services; then
    err "Services did not become healthy after update."
    info "Recovery: cd ${app_dir} && git checkout ${prev_commit} && npm install && npm run build && systemctl restart silentpanel-api silentpanel-web"
    die "Update failed health checks. Config backup: ${cfg_backup}"
  fi
  ok "Update complete (${prev_commit} -> $(git_repo "$app_dir" rev-parse --short HEAD))"
}
