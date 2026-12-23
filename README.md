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
3. Install / Connect Cloudflare Tunnel
4. Update SILENTPANEL
5. Repair Installation
6. Check System Requirements
7. View Installation Status
8. Uninstall SILENTPANEL
9. Exit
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
3. **Cloudflare Tunnel** — when selected, the installer checks for `cloudflared`, installs it if missing, connects a tunnel with a hidden token if needed, and only then asks for the panel domain (for example `panel.example.com`).
4. **Domain** — the panel hostname used to open SILENTPANEL (needed for Cloudflare or reverse proxy).
5. **Administrator account** — username (example `admin`), email (example `admin@example.com`), and a strong password.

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

The installer supports a token-based (remotely-managed) Cloudflare Tunnel. You
can connect the tunnel before installing SILENTPANEL, or let the panel wizard
connect it.

### Install / Connect Cloudflare Tunnel (menu option 3)

1. Detects whether `cloudflared` is installed and reuses it if present.
2. Installs `cloudflared` if missing. It tries Cloudflare's package repository
   first, then official Cloudflare release files from GitHub if the repository
   is unreachable. It stops with the real error if the binary is still missing.
3. Asks for the tunnel token with hidden input. Get it from the Cloudflare
   dashboard: **Zero Trust / Networking > Tunnels**, create a Cloudflared
   tunnel (or open your tunnel), and copy the token from the Overview page or
   connector setup screen.
4. Connects the tunnel as a systemd service and checks the journal for a real
   registered connection before reporting success.

This option does not ask for a domain, does not ask for a DNS API token, and
does not change DNS records. The tunnel token is stored in
`/etc/silentpanel/cloudflared.env` with mode 600 and is never printed or logged.
If a tunnel is already connected, the installer shows its status and lets you
keep or replace it.

### Panel installation with Cloudflare Tunnel

Choose `1. Install Panel` and access method `1. Cloudflare Tunnel`. The wizard
installs or reuses `cloudflared`, connects a tunnel if needed, and then asks for
the panel domain (for example `panel.example.com`). A tunnel token only
connects the tunnel; it does not allow DNS or tunnel route changes. To route
the panel hostname automatically, the wizard can use an optional Cloudflare API
token with these permissions:

- **Account - Cloudflare Tunnel - Edit** (or Cloudflare One Connector: cloudflared - Edit)
- **Zone - Read**
- **Zone - DNS - Edit**

Without an API token, the wizard shows the exact dashboard steps to add a
Public Hostname that forwards to `http://localhost:80` and the matching CNAME
record. At the end it tests `https://<panel-domain>/api/v1/health` and reports
only what was actually verified.

### Domain roles

- **Panel hostname** — the address used to open SILENTPANEL (asked only during
  panel installation or explicit domain reconfiguration).
- **Server hostname** — a customer domain or subdomain for a Minecraft server,
  managed inside the panel (Domains page and Cloudflare integration).
- **Node address and port** — the actual node connection endpoint from the
  panel Nodes/Allocations pages.

The installer does not configure customer DNS records.

## Domain and SSL

Use the domain command to reconfigure the panel hostname and Let's Encrypt SSL:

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

Menu option `4` or `sudo silentpanel update`. The updater backs up `.env` and
the database, fetches the current branch, installs changed dependencies,
regenerates Prisma Client, applies safe migrations (never a reset), rebuilds,
restarts, and checks health. `.env` is not overwritten. If a step fails, the
previous commit and config backup are shown as recovery steps.

## Repair

Menu option `5` or `sudo silentpanel repair`. It checks packages, Node.js,
PostgreSQL, Redis, Nginx, database connection, Prisma Client, pending
migrations, build output, environment variables, systemd units, permissions,
ports, and Cloudflare status. It offers safe fixes and never deletes data.

## Uninstall

Menu option `8` or `sudo silentpanel uninstall`. Services, Nginx config and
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
- **Cloudflare tunnel not verified**: run option 3 in `sudo silentpanel`, check the token and network, and confirm the tunnel is connected in the Cloudflare dashboard.
- **cloudflared package repository fails**: the installer falls back to official Cloudflare release files. Read the reported error and check HTTPS access to `pkg.cloudflare.com` and `github.com`.

More details are in `docs/`.
