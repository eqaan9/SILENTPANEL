# SILENTPANEL

Self-hosted Minecraft hosting control panel. The web app never controls Docker
directly; all node actions go through the Go agent on each node.

## One-command install

```bash
curl -fsSL https://raw.githubusercontent.com/eqaan9/SILENTPANEL/main/install.sh | sudo bash
```

The installer opens an interactive menu:

```text
1. Install Panel
2. Install Node
3. Configure Cloudflare DNS
4. Install Cloudflare Tunnel
5. Update SILENTPANEL
6. Repair Installation
7. Check System Requirements
8. View Installation Status
9. Uninstall SILENTPANEL
10. Exit
```

## Supported systems

- Ubuntu 22.04 or 24.04
- Debian 12 or newer
- Root access
- Recommended VPS: 2 GB RAM (1 GB with swap), 2 CPU cores, 10 GB free disk

Unsupported distributions are rejected with clear instructions.

## Panel installation

Choose `1. Install Panel`. The wizard asks:

1. **Installation directory** — default `/opt/silentpanel`. Press ENTER to use it.
2. **Access method** — Cloudflare Tunnel, existing reverse proxy, public IP HTTP, or configure later.
3. **Domain** — for example `panel.example.com` (needed for Cloudflare or reverse proxy).
4. **Administrator account** — username (example `admin`), email (example `admin@example.com`), and a strong password.

PostgreSQL, Redis, Node.js, Git, Prisma Client, migrations, builds, systemd
services and Nginx are set up automatically. Existing valid settings and data
are reused. The database is never reset.

Non-interactive example:

```bash
sudo ACCESS_METHOD=ip \
  ADMIN_USERNAME=admin \
  ADMIN_EMAIL=admin@example.com \
  ADMIN_PASSWORD='YourStrongPass123' \
  bash installer/install.sh install panel
```

## Node installation

1. Open the panel as an administrator and go to **Nodes**.
2. Click **Generate enrollment token**.
3. Run the generated command on the node server. Example:

```bash
sudo PANEL_URL=https://panel.example.com/api/v1 \
  ENROLLMENT_TOKEN=<token> \
  PUBLIC_ADDRESS=203.0.113.10 \
  bash installer/install.sh install node
```

The wizard installs Docker, a matching Go toolchain, builds `silentagent`,
enrolls it, starts the service and verifies it. Installing the agent is
separate from registering the node: the enrollment token connects them.

## Cloudflare

### DNS (API token)

Menu option `3` asks for a Cloudflare API token with **Zone:Read** and
**Zone:DNS:Edit** permissions, your zone (example `example.com`), the panel
domain (example `panel.example.com`), and the server public IP. It detects and
reuses an existing record or asks before changing it. The token is stored in
`/etc/silentpanel/cloudflare.token` with mode 600 and is never printed.

### Tunnel

Menu option `4` checks whether `cloudflared` is installed and authenticated.
It never confuses "installed" with "logged in". If needed it installs
`cloudflared` from Cloudflare's repository, starts `cloudflared tunnel login`
(open the printed URL in a browser), creates or reuses a tunnel, routes DNS,
and verifies the service. If you skip Cloudflare, use public IP HTTP or your
own reverse proxy.

## Domain and SSL

Use the domain command (the menu handles Cloudflare DNS and tunnel):

```bash
sudo silentpanel install domain
```

Enter the domain (example `panel.example.com`) and a Let's Encrypt email.
DNS must point to the server first. The installer checks DNS before requesting
the certificate and verifies HTTPS after.

## Manage the panel

After installation:

```bash
sudo silentpanel
```

Useful commands:

- `sudo silentpanel status` — service, database, Redis and build status
- `sudo silentpanel requirements` — OS, CPU, RAM, disk, ports, network
- `sudo silentpanel logs` — recent API and web logs
- `sudo silentpanel logs silentpanel-api` — logs for one service
- `sudo silentpanel update` — safe update
- `sudo silentpanel repair` — diagnose and repair
- `sudo silentpanel backup` / `sudo silentpanel restore`
- `sudo silentpanel uninstall`

## Update

Menu option `5` or `sudo silentpanel update`. The updater backs up `.env` and
the database, fetches the current branch, installs changed dependencies,
regenerates Prisma Client, applies safe migrations (never a reset), rebuilds,
restarts, and checks health. `.env` is not overwritten. If a step fails, the
previous commit and config backup are shown as recovery steps.

## Repair

Menu option `6` or `sudo silentpanel repair`. It checks packages, Node.js,
PostgreSQL, Redis, Nginx, database connection, Prisma Client, pending
migrations, build output, environment variables, systemd units, permissions,
ports, and Cloudflare status. It offers safe fixes and never deletes data.

## Uninstall

Menu option `9` or `sudo silentpanel uninstall`. Services, Nginx config and
the CLI are removed. The PostgreSQL database is preserved. You can choose
whether to remove the application directory.

## Service and log commands

```bash
systemctl status silentpanel-api
systemctl status silentpanel-web
journalctl -u silentpanel-api -n 100 --no-pager
journalctl -u silentpanel-web -n 100 --no-pager
journalctl -u silentagent -n 100 --no-pager
journalctl -u cloudflared -n 100 --no-pager
cat /var/log/silentpanel-installer.log
```

## Troubleshooting

- **Wrong OS**: only Ubuntu 22.04/24.04 and Debian 12+ are supported.
- **Build fails on low memory**: enable swap (the installer offers this) or add RAM.
- **Port 3000 or 3001 in use**: check `ss -ltnp | grep -E '3000|3001'`.
- **API unhealthy**: `journalctl -u silentpanel-api -n 100 --no-pager` and `sudo silentpanel repair`.
- **Database errors**: check `DATABASE_URL` in `/opt/silentpanel/.env` and `systemctl status postgresql`.
- **Cloudflare not verified**: run `cloudflared tunnel login`, then menu option 4 again.

More details are in `docs/`.
