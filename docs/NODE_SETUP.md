# Node Setup

A node runs Minecraft servers in Docker and reports to the panel.

## Prerequisites

- A supported Linux host with systemd and root access.
- Docker Engine (the node installer installs it when missing).
- Go is installed by the node installer when the host does not meet the agent's version requirement.
- Outbound HTTPS/TCP access from the node to the panel URL.

## Connection modes

### Direct mode

Use `CONNECTION_MODE=direct` when the panel can reach the node on its agent port (default `8443`).

Required installer values:

- `PANEL_URL` — the panel API URL, for example `https://panel.example.com/api/v1`.
- `ENROLLMENT_TOKEN` — generated from **Admin Workspace → Nodes** for that node record.
- `PUBLIC_ADDRESS` — the node's reachable IPv4 address or hostname.
- `NODE_NAME` and optional `NODE_LOCATION`.

The panel must be able to reach `http://<PUBLIC_ADDRESS>:<servicePort>` (default `8443`) for server management, console, files, backups and live metrics.

### Outbound mode

Use `CONNECTION_MODE=outbound` (the default) when the node has no public IPv4 address. `PUBLIC_ADDRESS` is optional in this mode.

The agent enrolls and sends heartbeats outbound to the panel without an inbound public IPv4 address. **Limitation:** the current agent still exposes its authenticated management API on port `8443` for panel-to-node operations (console, files, backups, power and most telemetry). A true reverse management tunnel is not implemented yet. A node behind NAT can enroll and appear in the panel, but remote server management needs a route to the agent port, for example a VPN, port mapping or the node's public address.

## Wizard flow

1. In **Admin Workspace → Nodes**, create the node with name, location, capacity and connection mode.
2. The panel creates the node record first.
3. Choose **Generate enrollment token** (or open the node's enrollment panel).
4. Copy the generated install command. It contains the real installer URL, `PANEL_URL`, short-lived `ENROLLMENT_TOKEN`, node name, location and `CONNECTION_MODE`. `PUBLIC_ADDRESS` is added only when the node has an address.
5. Run the command on the node host with root privileges.
6. The agent enrolls once, stores credentials in `/var/lib/silentpanel-agent/agent.json` and starts the `silentagent` systemd service.
7. The panel moves the node from **pending** to **online** after its first heartbeat. Last heartbeat and agent version are shown on the node page.

Expired instructions can be regenerated from the same page. Enrollment tokens are stored hashed on the backend and are not returned in normal node or resource responses.

## Non-interactive examples

Direct node:

```bash
curl -fsSL https://raw.githubusercontent.com/eqaan9/SILENTPANEL/main/install.sh | \
  PANEL_URL=https://panel.example.com/api/v1 \
  ENROLLMENT_TOKEN='<token-from-panel>' \
  NODE_NAME='fra-1' NODE_LOCATION='eu-fra-1' \
  PUBLIC_ADDRESS='203.0.113.10' CONNECTION_MODE=direct \
  bash -s -- install node
```

Outbound node without public IPv4 (enrollment and heartbeat only, see limitation above):

```bash
curl -fsSL https://raw.githubusercontent.com/eqaan9/SILENTPANEL/main/install.sh | \
  PANEL_URL=https://panel.example.com/api/v1 \
  ENROLLMENT_TOKEN='<token-from-panel>' \
  NODE_NAME='home-nat' CONNECTION_MODE=outbound \
  bash -s -- install node
```

The installer writes `/etc/silentpanel/agent.env` with mode `640` and does not print the token in normal status output. Keep the token secret: it is single-use and expires.
