#!/usr/bin/env bash
# Built-in background supervisor for environments without systemd (for example
# containers). It keeps a process alive with a small restart loop and a PID file.
# Functions are no-ops when systemd is running; callers branch on systemd_running.

SP_SUPERVISOR_DIR="/usr/local/lib/silentpanel"
SP_LOG_DIR="/var/log/silentpanel"

sp_pid_file() { printf '/run/silentpanel-%s.pid' "$1"; }
sp_script_file() { printf '%s/supervise-%s.sh' "$SP_SUPERVISOR_DIR" "$1"; }
sp_log_file() { printf '%s/%s.log' "$SP_LOG_DIR" "$1"; }

sp_active() {
  local name="$1" pidfile pid
  pidfile="$(sp_pid_file "$name")"
  [ -f "$pidfile" ] || return 1
  pid="$(cat "$pidfile" 2>/dev/null || true)"
  [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null
}

# sp_start <name> <workdir> <envfile> <user> <logfile> <command...>
# Creates a supervised background loop and starts it. Returns 0 when started.
sp_start() {
  local name="$1" workdir="$2" envfile="$3" user="$4" logfile="$5"
  shift 5
  local cmd="$*"
  mkdir -p "$SP_SUPERVISOR_DIR" "$SP_LOG_DIR"
  local script pidfile
  script="$(sp_script_file "$name")"
  pidfile="$(sp_pid_file "$name")"
  [ -n "$logfile" ] || logfile="$(sp_log_file "$name")"
  # The supervisor loop runs as the service user. Pre-create files that live in
  # root-owned folders (/run, /var/log) and give them to that user, otherwise
  # the PID file cannot be written and start detection fails.
  rm -f "$pidfile"
  touch "$pidfile" "$logfile" 2>/dev/null || true
  if [ "$(id -u)" -eq 0 ] && [ -n "$user" ] && [ "$user" != "root" ] && id -u "$user" >/dev/null 2>&1; then
    chown "$user" "$pidfile" "$logfile" 2>/dev/null || true
  fi
  cat >"$script" <<EOF
#!/usr/bin/env bash
echo \$\$ > $(printf '%q' "$pidfile")
trap 'pkill -TERM -P \$\$ 2>/dev/null || true; kill 0 2>/dev/null || true; exit 0' TERM INT
while true; do
  (
    export PATH="/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin"
    set -a
    [ -f $(printf '%q' "$envfile") ] && . $(printf '%q' "$envfile")
    set +a
    cd $(printf '%q' "$workdir") || exit 1
    exec $cmd
  ) >>$(printf '%q' "$logfile") 2>&1 &
  child=\$!
  wait \$child 2>/dev/null || true
  sleep 3
done
EOF
  chmod 755 "$script" 2>/dev/null || true
  if [ "$(id -u)" -eq 0 ] && [ -n "$user" ] && [ "$user" != "root" ] && id -u "$user" >/dev/null 2>&1; then
    if command -v runuser >/dev/null 2>&1; then
      setsid runuser -u "$user" -- bash "$script" >/dev/null 2>&1 &
    elif command -v su >/dev/null 2>&1; then
      setsid su -s /bin/bash "$user" -c "bash $(printf '%q' "$script")" >/dev/null 2>&1 &
    else
      setsid bash "$script" >/dev/null 2>&1 &
    fi
  else
    setsid bash "$script" >/dev/null 2>&1 &
  fi
  local i
  for i in $(seq 1 25); do
    if sp_active "$name"; then return 0; fi
    sleep 0.2
  done
  return 1
}

sp_stop() {
  local name="$1" pidfile pid i
  pidfile="$(sp_pid_file "$name")"
  if [ -f "$pidfile" ]; then
    pid="$(cat "$pidfile" 2>/dev/null || true)"
    if [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null; then
      kill -TERM "-$pid" 2>/dev/null || kill -TERM "$pid" 2>/dev/null || true
      for i in $(seq 1 25); do
        kill -0 "$pid" 2>/dev/null || break
        sleep 0.2
      done
      kill -KILL "-$pid" 2>/dev/null || kill -KILL "$pid" 2>/dev/null || true
    fi
    rm -f "$pidfile"
  fi
  pkill -f "$(sp_script_file "$name")" 2>/dev/null || true
  rm -f "$pidfile" 2>/dev/null || true
  return 0
}

sp_status_label() {
  local name="$1"
  if sp_active "$name"; then printf 'active'; return 0; fi
  if [ -f "$(sp_script_file "$name")" ]; then printf 'inactive'; return 0; fi
  printf 'not installed'
}
