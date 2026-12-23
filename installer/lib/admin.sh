#!/usr/bin/env bash
# Initial administrator creation using the application's existing auth models.

collect_admin_info() {
  # Respect values supplied through the environment for non-interactive installs.
  ADMIN_USERNAME="${ADMIN_USERNAME:-}"
  ADMIN_EMAIL="${ADMIN_EMAIL:-}"
  ADMIN_PASSWORD="${ADMIN_PASSWORD:-}"

  if [ -n "$ADMIN_USERNAME" ] && [ -n "$ADMIN_EMAIL" ] && [ -n "$ADMIN_PASSWORD" ]; then
    validate_username "$ADMIN_USERNAME" || die "ADMIN_USERNAME is invalid (3-32 chars: letters, numbers, . _ -)."
    validate_email "$ADMIN_EMAIL" || die "ADMIN_EMAIL is invalid."
    validate_password "$ADMIN_PASSWORD" || die "ADMIN_PASSWORD is too weak. Use at least 8 characters with a letter and a number."
    return 0
  fi

  require_tty || {
    err "Administrator details are required for a new installation."
    err "Set ADMIN_USERNAME, ADMIN_EMAIL and ADMIN_PASSWORD, then run again."
    return 1
  }

  section "Administrator account"
  info "This creates the first owner account for the panel."
  info "Example username: admin"
  info "Example email: admin@example.com"
  info "Password: use at least 8 characters with a letter and a number."

  local username email password confirm_password
  while true; do
    username="$(ask_required "Administrator username" "admin")"
    validate_username "$username" && break
    warn "Username must be 3-32 characters: letters, numbers, dot, underscore or dash."
  done
  while true; do
    email="$(ask_required "Administrator email" "")"
    validate_email "$email" && break
    warn "Enter a valid email address, for example admin@example.com"
  done
  while true; do
    password="$(ask_secret "Administrator password (hidden)")"
    if ! validate_password "$password"; then
      warn "Password must be at least 8 characters and include a letter and a number."
      continue
    fi
    confirm_password="$(ask_secret "Confirm password (hidden)")"
    [ "$password" = "$confirm_password" ] && break
    warn "Passwords do not match."
  done

  ADMIN_USERNAME="$username"
  ADMIN_EMAIL="$email"
  ADMIN_PASSWORD="$password"
}

create_initial_admin() {
  local script="$APP_DIR/scripts/bootstrap-admin.js"
  [ -f "$script" ] || die "Admin bootstrap script is missing: ${script}"
  [ -n "${ADMIN_USERNAME:-}" ] && [ -n "${ADMIN_EMAIL:-}" ] && [ -n "${ADMIN_PASSWORD:-}" ] || {
    info "No administrator credentials supplied; skipping admin creation."
    return 0
  }

  log "Creating administrator account '${ADMIN_USERNAME}'"
  local output
  if ! output="$(
    cd "$APP_DIR" || exit 1
    NODE_PATH="$APP_DIR/apps/api/node_modules:$APP_DIR/node_modules" \
    DATABASE_URL="$DATABASE_URL" \
    ADMIN_USERNAME="$ADMIN_USERNAME" \
    ADMIN_EMAIL="$ADMIN_EMAIL" \
    ADMIN_PASSWORD="$ADMIN_PASSWORD" \
    node scripts/bootstrap-admin.js 2>&1
  )"; then
    err "Administrator creation failed: ${output}"
    return 1
  fi
  ok "${output}"
}

# True when the database already has at least one user row.
database_has_users() {
  psql "$DATABASE_URL" -tAc 'SELECT COUNT(*) FROM "User"' 2>/dev/null | grep -Eq '^[1-9]'
}
