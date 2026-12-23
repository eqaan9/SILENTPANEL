# Cloudflare

SILENTPANEL uses token-based (remotely-managed) Cloudflare Tunnels.

## Install / Connect Cloudflare Tunnel (menu option 3)

This option can run before or after installing the panel:

1. Checks whether `cloudflared` is installed. Reuses it if it works.
2. Installs `cloudflared` if missing:
   - First tries the official Cloudflare package repository (`pkg.cloudflare.com`).
   - If the repository is unreachable or installation fails, reports the real
     error and tries the official Cloudflare release files from GitHub (`.deb`,
     then the official binary for the current CPU architecture).
   - Verifies the binary exists and runs. If all official sources fail, the
     operation stops with a retry message.
3. Asks for the tunnel token with hidden input. Get it from the Cloudflare
   dashboard: **Zero Trust / Networking > Tunnels**, create a Cloudflared
   tunnel (or open your tunnel), and copy the token from the Overview page or
   connector setup screen.
4. Writes a root-only environment file and systemd unit, starts
   `cloudflared`, and verifies a real connection in the journal
   (`Registered tunnel connection`).

This option does not ask for a domain or DNS API token and does not create or
change DNS records. If a tunnel is already connected, it shows the status and
offers to keep or replace the connection. A failed replacement restores the
previous token and unit.

The tunnel token is stored in `/etc/silentpanel/cloudflared.env` with mode 600.
It is never printed or logged.

## Panel installation with Cloudflare

Choose **Install Panel** and access method **Cloudflare Tunnel**:

1. Detect `cloudflared`; install it if missing.
2. Detect whether a tunnel is connected; if not, ask for the tunnel token.
3. Only after the tunnel is connected, ask for the panel domain
   (example: `panel.example.com`).
4. Configure the panel hostname and routing:
   - A tunnel token only connects the tunnel. It does not grant DNS or tunnel
     route permissions.
   - Automatic routing uses an optional Cloudflare API token with:
     - **Account - Cloudflare Tunnel - Edit** (or Cloudflare One Connector: cloudflared - Edit)
     - **Zone - Read**
     - **Zone - DNS - Edit**
   - The installer updates the tunnel configuration so the panel domain
     forwards to `http://localhost:80`, and creates or reuses the proxied CNAME
     to `<tunnel-id>.cfargotunnel.com`. Existing different routes or records
     are changed only after confirmation.
   - Without an API token, the installer shows the exact dashboard steps
     (Public Hostname: HTTP `localhost:80`; Cloudflare creates the CNAME).
5. Continue with PostgreSQL, Redis, administrator creation, build and startup.
6. Check `https://<panel-domain>/api/v1/health`.

## Systemd and containers

`cloudflared` runs as a systemd service. Before reporting service state, the
installer checks that systemd is actually running. In a container without
systemd, it reports the limitation and does not claim that services are active.

## Domain roles inside SILENTPANEL

- **Panel hostname**: the address used to open SILENTPANEL.
- **Server hostname**: the customer domain or subdomain for a Minecraft server.
- **Node address and port**: the server connection endpoint shown on the Nodes
  and Allocations pages.

The installer only sets the panel hostname. Customer server domains belong
inside the panel. Existing panel features:

- `/domains` page and `/domains` API: users can add domains with type
  `game`, `panel` or `node`, verify DNS resolution, and delete them.
- `/cloudflare` page and integration API: a user can save a Cloudflare API
  token and list/create/delete DNS records in their zones.
- Server **Network** page: Playit tunnel creation for a server.

Current gaps in customer domain management (not replaced by installer DNS
settings): domains are not linked to a specific server or allocation, the
Domains page does not expose the DNS record editor (API exists), and there is
no automatic CNAME/tunnel mapping when a server domain is added.
