# Installation

## Supported systems

- Ubuntu 22.04 or 24.04
- Debian 12 or newer
- x86_64 or arm64
- Root access

Other distributions are rejected with instructions. Do not force the installer
on an unsupported system.

## Recommended VPS

- 2 GB RAM or more (1 GB works with 2 GB swap)
- 2 CPU cores
- 10 GB free disk
- Open ports 80 and 443 (and 8443 for a node)

## One-command install

```bash
curl -fsSL https://raw.githubusercontent.com/eqaan9/SILENTPANEL/main/install.sh | sudo bash
```

This opens the installation manager:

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

Choose `1` to install the panel. The wizard explains each step:

1. Installation directory (default `/opt/silentpanel`).
2. Access method: Cloudflare Tunnel, existing reverse proxy, public IP HTTP, or configure later.
3. Cloudflare Tunnel (if selected): detect `cloudflared`, install it if missing,
   connect a tunnel with a hidden token if needed, then ask for the panel domain
   (for example `panel.example.com`). Automatic DNS/tunnel routing uses an
   optional API token with Account - Cloudflare Tunnel - Edit, Zone - Read and
   Zone - DNS - Edit permissions, requested only at this stage.
4. PostgreSQL: created and configured automatically, or reused if valid.
5. Redis: installed and checked automatically.
6. First administrator: username, email and strong password.
7. Summary and confirmation.
8. Automatic install: packages, Node.js, repository, npm packages, Prisma Client,
   migrations, first administrator, builds, systemd services, Nginx, health checks.
   For Cloudflare, the installer checks `https://<panel-domain>/api/v1/health`.

## Non-interactive panel install

```bash
sudo ACCESS_METHOD=ip \
  ADMIN_USERNAME=admin \
  ADMIN_EMAIL=admin@example.com \
  ADMIN_PASSWORD='YourStrongPass123' \
  bash installer/install.sh install panel
```

With a domain and an existing reverse proxy:

```bash
sudo ACCESS_METHOD=proxy PANEL_DOMAIN=panel.example.com \
  ADMIN_USERNAME=admin ADMIN_EMAIL=admin@example.com \
  ADMIN_PASSWORD='YourStrongPass123' \
  bash installer/install.sh install panel
```

For a Cloudflare Tunnel with a connected tunnel, set `PANEL_DOMAIN` and optionally
`CF_API_TOKEN` for automatic DNS/tunnel routing. If no tunnel is connected yet,
set `CLOUDFLARE_TUNNEL_TOKEN` (non-interactive) or run interactively.

```bash
sudo ACCESS_METHOD=cloudflare PANEL_DOMAIN=panel.example.com \
  CLOUDFLARE_TUNNEL_TOKEN='<tunnel-token>' \
  ADMIN_USERNAME=admin ADMIN_EMAIL=admin@example.com \
  ADMIN_PASSWORD='YourStrongPass123' \
  bash installer/install.sh install panel
```

The installer checks that systemd is running. Containers without systemd are
rejected with a clear message because persistent services cannot run there.

## Node install

1. In the panel, open **Nodes** and generate an enrollment token.
2. Run the shown command on the node server, for example:

```bash
sudo PANEL_URL=https://panel.example.com/api/v1 \
  ENROLLMENT_TOKEN=<token> \
  PUBLIC_ADDRESS=<node-public-ip> \
  bash installer/install.sh install node
```

The node wizard installs Docker, a matching Go toolchain, builds
`silentagent`, enrolls it with the panel, and verifies the agent is running.

## Services and logs

- API: `systemctl status silentpanel-api`
- Web: `systemctl status silentpanel-web`
- Logs: `silentpanel logs` or `journalctl -u silentpanel-api -u silentpanel-web -n 100 --no-pager`
- Installer log: `/var/log/silentpanel-installer.log`
- App runs as the dedicated system user `silentpanel`, not root.
