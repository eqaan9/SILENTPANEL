# SILENTPANEL Installer

The installer is a modular Bash library. The public entrypoint is `install.sh`
at the repository root. It installs the prerequisites needed to fetch the
installer, downloads or updates the installer files, and starts
`installer/install.sh`.

## Layout

```text
install.sh                  Root one-line entrypoint (safe with curl | bash)
installer/
  install.sh                Main menu, CLI dispatch and module loader
  lib/
    common.sh               Logging, prompts, validation, env helpers
    detect-os.sh            OS support checks (Ubuntu/Debian)
    detect-dependencies.sh  Dependency and install-state detection
    install-dependencies.sh Install missing packages and Node.js
    database.sh             PostgreSQL user/database setup and Prisma steps
    redis.sh                Redis detection, install and connectivity test
    cloudflare.sh           Cloudflare Tunnel install, token connection and panel routing
    panel.sh                Panel installation wizard
    node.sh                 Node wizard (Docker, Go, silentagent)
    services.sh             Service user, env files and systemd units
    networking.sh           Nginx, domain, TLS and firewall rules
    admin.sh                First administrator account creation
    update.sh               Backup, code update, migrate, build, restart
    repair.sh               Diagnosis and safe repair actions
    diagnostics.sh          Requirements, status and logs
    backup.sh               Config and database backup
    backup_restore.sh       Restore and uninstall
  README.md
```

The old top-level `panel.sh`, `node.sh`, `cloudflare.sh`, `cloudflared.sh`,
`domain.sh`, `update.sh`, `repair.sh`, `status.sh`, `backup.sh`, `restore.sh`
and `uninstall.sh` files are thin wrappers for compatibility.

## Non-interactive use

Every prompt can be answered with environment variables. Run
`sudo silentpanel --help` or `bash installer/install.sh --help` for the full
list. Important variables:

| Component | Variables |
| --- | --- |
| Panel | `REPO_URL`, `APP_DIR`, `ACCESS_METHOD=cloudflare\|proxy\|ip\|later`, `PANEL_DOMAIN`, `CLOUDFLARE_TUNNEL_TOKEN`, `CF_API_TOKEN`, `ADMIN_USERNAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` |
| Cloudflare Tunnel | `CLOUDFLARE_TUNNEL_TOKEN` (or `TUNNEL_TOKEN`), `CLOUDFLARE_TUNNEL_REPLACE=yes` |
| Node | `PANEL_URL`, `ENROLLMENT_TOKEN`, `PUBLIC_ADDRESS`, `NODE_NAME`, `NODE_LOCATION` |
| Update | `GIT_BRANCH` |
| Repair | `REPAIR_AUTO=yes` |
| Restore | `RESTORE_FILE`, `RESTORE_CONFIRM=yes` |

## Logs

Installer output is written to `/var/log/silentpanel-installer.log`.
