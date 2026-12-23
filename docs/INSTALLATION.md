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
3. Configure Cloudflare DNS
4. Install Cloudflare Tunnel
5. Update SILENTPANEL
6. Repair Installation
7. Check System Requirements
8. View Installation Status
9. Uninstall SILENTPANEL
10. Exit
```

Choose `1` to install the panel. The wizard explains each step:

1. Installation directory (default `/opt/silentpanel`).
2. Access method: Cloudflare Tunnel, existing reverse proxy, public IP HTTP, or configure later.
3. PostgreSQL: created and configured automatically, or reused if valid.
4. Redis: installed and checked automatically.
5. First administrator: username, email and strong password.
6. Summary and confirmation.
7. Automatic install: packages, Node.js, repository, npm packages, Prisma Client,
   migrations, first administrator, builds, systemd services, Nginx, health checks.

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

For a Cloudflare Tunnel, run interactively so you can complete
`cloudflared tunnel login` in a browser.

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
