#!/usr/bin/env bash
# PostgreSQL setup for the panel database. Reuses working credentials.

DB_NAME="${DB_NAME:-silentpanel}"
DB_USER="${DB_USER:-silentpanel}"

# setup_postgres_database: sets DATABASE_URL and DB_STATUS.
# It never resets an existing password unless the user confirms.
setup_postgres_database() {
  install_postgres
  local env_file="$APP_DIR/.env"
  local existing_url="" url
  existing_url="$(env_get DATABASE_URL "$env_file")"

  if [ -n "$existing_url" ] && [[ "$existing_url" != *CHANGE_ME* ]] && psql "$existing_url" -tAc 'SELECT 1' >/dev/null 2>&1; then
    DATABASE_URL="$existing_url"
    DB_STATUS="reused existing database connection"
    ok "Reusing existing PostgreSQL database connection"
    return 0
  fi

  local role_exists=0 db_exists_flag=0
  if db_role_exists "$DB_USER"; then role_exists=1; fi
  if db_exists "$DB_NAME"; then db_exists_flag=1; fi

  local pass=""
  if [ "$role_exists" -eq 1 ]; then
    warn "PostgreSQL user '${DB_USER}' already exists."
    if [ "${DB_RESET_PASSWORD:-}" = "yes" ]; then
      pass="$(gen_db_pass)"
    elif can_prompt && confirm "Reset the password for PostgreSQL user '${DB_USER}'? Existing apps using the old password will break"; then
      pass="$(gen_db_pass)"
    else
      die "PostgreSQL user '${DB_USER}' exists but its password could not be reused. Put the working DATABASE_URL in ${env_file}, or re-run with DB_RESET_PASSWORD=yes to reset the password."
    fi
    runuser -u postgres -- psql -v ON_ERROR_STOP=1 -c "ALTER USER \"${DB_USER}\" WITH PASSWORD '${pass}';" >/dev/null || die "Could not update PostgreSQL user password"
    ok "Updated password for PostgreSQL user '${DB_USER}'"
  else
    pass="$(gen_db_pass)"
    runuser -u postgres -- psql -v ON_ERROR_STOP=1 -c "CREATE USER \"${DB_USER}\" WITH PASSWORD '${pass}';" >/dev/null || die "Could not create PostgreSQL user"
    ok "Created PostgreSQL user '${DB_USER}'"
  fi

  if [ "$db_exists_flag" -eq 0 ]; then
    runuser -u postgres -- psql -v ON_ERROR_STOP=1 -c "CREATE DATABASE \"${DB_NAME}\" OWNER \"${DB_USER}\";" >/dev/null || die "Could not create database"
    ok "Created PostgreSQL database '${DB_NAME}'"
  else
    ok "Reusing existing PostgreSQL database '${DB_NAME}'"
  fi
  runuser -u postgres -- psql -v ON_ERROR_STOP=1 -d "$DB_NAME" -c "GRANT ALL PRIVILEGES ON DATABASE \"${DB_NAME}\" TO \"${DB_USER}\"; GRANT ALL ON SCHEMA public TO \"${DB_USER}\";" >/dev/null || true

  url="postgresql://${DB_USER}:${pass}@127.0.0.1:5432/${DB_NAME}"
  if ! psql "$url" -tAc 'SELECT 1' >/dev/null 2>&1; then
    die "Database connection test failed for user '${DB_USER}'. Check PostgreSQL logs."
  fi
  DATABASE_URL="$url"
  DB_STATUS="configured (user and database ready)"
  ok "Database connection verified"
}

# Run a Prisma command from the installed app with DATABASE_URL exported.
run_prisma() {
  local args=("$@")
  [ -x "$APP_DIR/node_modules/.bin/prisma" ] || die "Prisma CLI is missing. Run npm install in ${APP_DIR}."
  (
    cd "$APP_DIR/packages/database" || exit 1
    DATABASE_URL="$DATABASE_URL" "$APP_DIR/node_modules/.bin/prisma" "${args[@]}"
  )
}

run_migrations() {
  log "Validating Prisma schema"
  run_prisma validate >/dev/null || die "Prisma schema validation failed"
  ok "Prisma schema is valid"

  log "Generating Prisma Client"
  run_prisma generate >/dev/null || die "Prisma Client generation failed"
  ok "Prisma Client generated"

  log "Applying database migrations"
  if ! run_prisma migrate deploy; then
    die "Database migrations failed. The database was not reset. Check DATABASE_URL and PostgreSQL logs."
  fi
  ok "Database migrations applied"
}
