# Playit.gg Tunnel Integration

This document describes the per-server Playit.gg integration in SILENTPANEL. It is written against the official Playit documentation and agent source checked on **2026-12-24**.

> **Status: implemented, but end-to-end connection NOT verified in this workspace.**
> The workspace has no usable Docker socket, no PostgreSQL role, no Playit account and no node without public IPv4. The Go agent compiles with Go 1.26 (`go build ./...`, `go vet ./...`, `go test ./...` pass). The API and web typechecks and the production web build pass. The full acceptance workflow below must be run on a real node without public IPv4 before calling the integration complete.

## Official Playit facts used

- The agent runs on the machine that hosts the game server. For Docker on Linux, the official image is `ghcr.io/playit-cloud/playit-agent:latest` and the documented command uses `--network host` and a restart policy.
- The Docker agent needs an agent secret key. Playit's README links to `https://playit.gg/account/setup/wizard/new-account/docker/docker-name` to generate it. The agent claims the machine to the Playit account by that key (or by `playit setup` / a setup code in newer 2.x builds).
- Tunnels are created in the Playit dashboard at `https://playit.gg/account/tunnels` by choosing a tunnel type, a local origin (`127.0.0.1:<port>` with host networking) and a public endpoint.
- Playit's documented public API (`https://docs.playit.gg/api-reference`, API key with `Api-Key` header) only lists firewall endpoints (`/firewalls/update`, `/firewall/patch`, `/tunnels/firewall/assign`). It does **not** document tunnel creation or listing. SILENTPANEL therefore does not call any invented tunnel provisioning endpoint. Earlier code that called `/v1/tunnels/create` was removed.
- Supported Playit games include **Minecraft Java** (TCP) and **Minecraft Bedrock** variants. Bedrock uses a different protocol (RakNet/NetherNet) and the Bedrock (NetherNet) guide requires a WaterdogPE proxy and an experimental tunnel type. A Java tunnel does not carry Bedrock traffic.
- The agent opens outbound connections; no inbound port publishing is required. Nodes must allow outbound DNS and TCP 443 to `playit.gg`/Playit control and relay endpoints (agent logs show control relays using UDP 5525). Restricting outbound traffic can prevent the agent from connecting even when the panel is reachable.
- Successful agent logs include `playit connected; tunnels loaded ... tunnel_count=N ... account_status="verified"`. Authentication failures show messages such as `failed to authenticate`.

## What was added

### Data model (`20261224090000_playit_nodes`)

- `PlayitAgent`: one per node (`nodeId` unique). Stores agent status, encrypted secret key (`secretEncrypted`), container name, last check time, last error, provider reachability, tunnel count and last reported Playit tunnel count. Secrets are encrypted with AES-256-GCM using `INTEGRATIONS_KEY` (falls back to `JWT_SECRET`).
- `Tunnel` extensions: `agentId`, `name`, `protocol`, `edition`, `tunnelOnline`, `serverReachable`, `verified`, `lastCheckAt`, `lastError`, `updatedAt`. Tunnel rows are per server and are linked to the shared node agent.
- `Tunnel.status` keeps the existing enum. Verified online tunnels are `active`; unverified links are `pending`; checked failures are `error`; removed associations are `deleted`. The finer states are exposed with the live agent status and flags.

### Node agent (Go)

New file `agent/cmd/silentagent/playit.go` and routes in `main.go`:

- `GET /playit/status` (signed): inspects the real `silentpanel-playit` Docker container on the node. Checks:
  - Docker availability and container existence/running state,
  - secret key file / container env,
  - recent container logs for `playit connected; tunnels loaded` and auth failures,
  - outbound reachability to `playit.gg:443`,
  - local port reachability from the node host (`127.0.0.1:<port>` TCP dial) so container-published Minecraft ports are tested from the agent's runtime environment. Bedrock/UDP ports are not checked because the panel does not manage Bedrock tunnels.
- `POST /playit/install` (signed): pulls the official image first, writes the secret key to a `0600` file under `/var/lib/silentpanel-agent/playit/`, removes the old container, creates `silentpanel-playit` with host networking, `RestartPolicy=unless-stopped`, and mounts the secret read-only as `SECRET_KEY_FILE`. If create or start fails, the secret file is removed. The secret is never returned or logged.
- `POST /playit/remove` (signed): stops and removes the container and deletes the secret file.
- `POST /playit/test` (signed): runs the status checks and, for Java/TCP, performs a real Minecraft Server List Ping handshake + status request against the public hostname/port. Returns latency, version, MOTD, player counts or the connection error. For UDP/NetherNet it reports that automatic public testing is not available and must be checked from an external client.

### API

- `GET /servers/:id/network` — allocations, local address and port, node, connection method, live agent status, tunnel associations, public address (only from a confirmed tunnel), diagnostics and Playit dashboard links.
- `PATCH /servers/:id/network` — set connection method `direct` or `playit`.
- `POST /servers/:id/tunnels/check` — run live node/agent/local port/public endpoint checks without saving.
- `POST /servers/:id/tunnels` — associate a user-confirmed public hostname/port with a server after live checks. Validates ownership, allocation port, Java/TCP protocol, hostname, duplicate public address, node online and agent state. Runs the public Minecraft ping and stores the verified result.
- `GET /servers/:id/tunnels`, `POST /tunnels/:id/check`, `DELETE /tunnels/:id?confirm=true` — list, re-test and remove associations. Removing an association does not call Playit and does not touch the shared agent or other servers. If the server's connection method was Playit, it resets to Direct when no associations remain.
- Admin only (`AdminGuard`):
  - `GET /admin/tunnels` — agents by node, tunnel associations, last checks, diagnostics and summary.
  - `POST /admin/nodes/:nodeId/playit/check|install|remove` — agent diagnostics, installation/reconfiguration and removal. Removal requires `{ "confirm": true }` and warns that all tunnels on the node stop.
  - `POST /admin/tunnels/:id/diagnose`, `POST /admin/tunnels/:id/remove` — diagnose and unlink with confirmation.
- A 45-second background job re-verifies non-deleted tunnel associations from the node agent. Reads of the server network page and admin list also refresh live agent/tunnel state.
- Stored credentials are not returned by any API. `GET /integrations/:provider` now returns connection metadata only.

### Frontend

- **Server → Networking** (`/servers/:id/network`): allocations table, local address, public connection address, Direct/Playit.gg method selector, agent and tunnel status, copy buttons, test connection, remove association with confirmation, and a **Set up Playit.gg** wizard.
- **Guided wizard**: confirm local port and protocol (Java/TCP; Bedrock shown as unsupported with explanation), check node/agent/provider, install/reconfigure the agent (administrators only; non-admins see an instruction to ask an admin), open Playit dashboard links, checklist for creating a Minecraft Java tunnel with origin `127.0.0.1:<port>`, enter public hostname/port, test and save, then show the player address and live verification result. It never shows the agent secret after submission.
- **Server overview** (`/servers/:id`): **Join Server** card with public hostname/port, copy address, agent status, tunnel status, Minecraft server status and player count when running, and a link to Networking. A saved but unverified address is clearly labelled and warns not to share it until verified.
- **Admin → Infrastructure → Tunnels** (`/admin/tunnels`): summary cards, per-node agent cards with install/reconfigure/remove/check actions, tunnel association table with node, server, provider, local target, public address, agent/tunnel status, last check, diagnosis and removal.
- **Player console** (`/servers/:id/console`): restyled terminal matching the reference design.

## Failure codes and messages

The API returns diagnostics with a stable `code`, `title`, `message` and an `action` hint. The UI renders them as coloured notices.

| Code | Meaning |
| --- | --- |
| `NODE_OFFLINE` | Node has no heartbeat in the last 2 minutes (or is in maintenance). |
| `AGENT_UNAVAILABLE` | Node is online but the panel cannot reach the node agent API on port 8443. |
| `ACCOUNT_CLAIM_INCOMPLETE` | Agent is not installed, or is installed without a secret key (claim not finished). |
| `AGENT_CONFIGURATION_ERROR` | Playit rejected the stored agent secret. |
| `AGENT_CONNECTING` | Container is running but has not logged a connected session yet. |
| `PROVIDER_UNAVAILABLE` | Node cannot reach `playit.gg:443`. |
| `LOCAL_SERVER_NOT_LISTENING` | Minecraft server is not running, or nothing listens on the local port from the node host. |
| `UNSUPPORTED_PROTOCOL` | Edition/protocol not supported (e.g. Bedrock NetherNet on a Java panel). |
| `PUBLIC_ENDPOINT_PENDING` | No public hostname/port has been confirmed yet. |
| `TUNNEL_CONNECTED_SERVER_UNREACHABLE` | Agent is online and local port is reachable, but the public address did not answer as Minecraft. |
| `PUBLIC_TEST_UNSUPPORTED` | Protocol has no automatic public test; check from an external client. |
| `TUNNEL_ERROR` / `TUNNEL_PENDING` | Stored check failure, shown by the admin list. |

Tunnel verification requires all of: node heartbeat fresh, agent connected (from container logs), local port reachable from the node host, and a successful Minecraft Java status response through the public hostname/port. No status is set to online from a database row alone.

## Provider limitations and account requirements

- A Playit account is required. The agent must be claimed with a secret key generated in the Playit dashboard; the panel does not create Playit accounts or claim agents automatically.
- Tunnel creation is manual in the Playit dashboard because Playit has no documented public tunnel-provisioning API. The panel guides the user, links to the dashboard, and verifies the result.
- The agent is installed on the Minecraft node via Docker (`silentpanel-playit`), not on the panel server. The node needs Docker and outbound access to Playit.
- Only **Minecraft Java (TCP)** tunnels are managed. Bedrock (NetherNet/RakNet) needs a different tunnel type and a proxy (WaterdogPE); this panel runs Java `itzg/minecraft-server` containers only. Extra ports (Simple Voice Chat, etc.) are not provisioned automatically.
- Playit tunnel types have plan limits (some tunnel types require Premium). The panel does not check plan entitlements; Playit dashboard errors are shown to the user.
- The panel does not delete tunnels from the Playit account. Removing an association only unlinks it in SILENTPANEL; the operator should delete the tunnel in Playit if it is no longer needed.
- Automatic public reachability testing requires a Java (TCP) tunnel and outbound TCP from the node. Some home networks cannot reach their own public endpoint (NAT loopback); in that case the panel reports the test failure and the operator must test from an external Minecraft client.
- Agent `tunnel_count` comes from the Playit log line and is the count for the whole shared agent, not per server.

## Acceptance test checklist (run on a real node without public IPv4)

Do not mark the integration complete until all steps pass on real hardware.

1. Enroll a node (Docker + silentagent running), create an allocation, create a Java server, start it and wait for `Done` in the console.
2. In **Admin → Infrastructure → Tunnels**, open Playit agent setup, generate a Docker agent secret key, and click **Install agent on node**. Confirm the container runs (`docker ps` shows `silentpanel-playit`), logs include `playit connected; tunnels loaded`, and the panel shows **Online**.
3. On the server, open **Networking → Set up Playit.gg**. Confirm step 2 shows node online, provider reachable, agent online, and local port reachable.
4. In the Playit dashboard, create a tunnel of type **Minecraft Java** with origin `127.0.0.1:<local port>` (or the node's private address if required), and copy its public hostname and port. Also test the Playit agent's own claim/setup flow if using a 2.x agent with a setup code, and note the exact UI labels for this doc.
5. Enter the public hostname/port in the wizard. **Test public address** must show a real Minecraft response (version, latency); **Save & verify** must mark the tunnel **Online & verified**.
6. From an external Minecraft Java client on another network, join the public address and confirm the world loads.
7. Restart the Minecraft server from the panel. Confirm the tunnel works again after the server finishes starting (the agent container stays running; local port becomes reachable again).
8. Reboot the node. Confirm silentagent recovers, the Playit agent container restarts (`unless-stopped`), the panel refreshes status and the tunnel works again.
9. Create a second server on the same node with its own Playit tunnel. Remove the first server's tunnel association (and the server). Confirm the second server's tunnel stays verified and its players stay connected.
10. Confirm a non-owner/non-admin account gets 403 when calling `/servers/:id/tunnels`, `/servers/:id/network` (PATCH), `/tunnels/:id`, and `/admin/nodes/:nodeId/playit/*`.
11. Confirm no API response or log contains the secret key (`GET /admin/tunnels`, `GET /servers/:id/network`, `GET /integrations/playit`, node logs, panel logs).
12. Record provider errors, actual Playit dashboard labels and any changes needed in this document.

### Tests completed in this workspace

- `npm run generate` (Prisma client with new models) — passed.
- `npm run lint --workspace=@silentpanel/api` — passed.
- `npm run lint --workspace=@silentpanel/web` — passed.
- `NEXT_PUBLIC_API_URL=/api/v1 npm run build` — passed.
- Go agent (Go 1.26.0): `go build ./...`, `go vet ./...`, `go test ./...` and `gofmt` — passed. Unit tests cover Playit log parsing (connected, tunnel count, auth errors), secret file permissions, and Minecraft ping packet helpers.
- Database migrations `20261223120000_platform_upgrade` and `20261224090000_playit_nodes` applied to the local PostgreSQL database.
- API e2e tests (Jest, 9 suites, 35 tests) passed against the local API and PostgreSQL. See `docs/TESTING.md` for setup and coverage. This includes tunnel auth/ownership checks, offline and Bedrock diagnostics, secret non-exposure, confirm-required removal and unrelated tunnel preservation.
- Live Playit node steps (running the compiled agent on a Docker host, Docker agent installation, real Playit claim, external client join, node reboot, real tunnel verification): **not run** in this workspace. Docker socket access was denied to the current user, there is no Playit account/secret key and no public node without IPv4. Items 1-12 above remain open.

## Troubleshooting

- `docker logs silentpanel-playit` shows the agent log. Look for `playit connected; tunnels loaded` (online) or `failed to authenticate` (bad/expired secret; generate a new key in Playit and reconfigure).
- If the agent shows **Connecting** forever on a node without IPv6, this is a known Playit issue when IPv6 relay selection fails; restrict the agent/host to IPv4 or upgrade the agent, then restart the container.
- Make sure the tunnel's local origin uses port `127.0.0.1:<local port>` where `<local port>` is the allocation port published by Docker on the node host.
