# SILENTPANEL Platform Guide

This document describes the admin panel, player panel, themes and the real backend behaviour added in the platform upgrade. Anything marked **not implemented** is shown honestly in the UI and has no fake buttons or placeholder data.

## Administration

Admin pages are available at `/admin` to accounts with role `owner` or `administrator`. Each page reads live API data.

| Group | Pages | Backend |
| --- | --- | --- |
| Overview | Dashboard, Activity, System Health | `/admin/overview`, `/admin/audit-logs`, `/admin/system/health` |
| Infrastructure | Nodes, Locations, Allocations, Node Monitoring, Network | `/nodes`, `/allocations`, `/admin/monitoring` |
| Server Management | All Servers, Create Server, Templates, Eggs, Migration | `/servers`, `/minecraft/*`, `/servers/:id/clone` |
| Users & Access | Users, Roles, Subusers, Invitations, Audit Logs | `/admin/users`, `/admin/roles`, `/servers/:id/subusers`, `/admin/invitations` |
| Network & Domains | Domains, DNS Records, Cloudflare, Tunnels, Reverse Proxy, SSL | `/domains`, `/integrations/cloudflare`, `/admin/tunnels` |
| Platform | Marketplace, Plugins, Themes, Backups, Schedules | `/marketplace`, `/themes`, `/admin/backups`, `/admin/schedules` |
| System | General Settings, Database, Storage, API, AI, Email, Auth, Logs, Maintenance | `/admin/settings`, `/ai/status`, `/admin/settings` |

Role permissions are stored in the `Permission` table and seeded by `scripts/bootstrap-admin.js` and `prisma/seed.ts`. The admin routes require the `owner` or `administrator` role; permission lists are returned by `/auth/me` and `/users/me/permissions`.

## Player panel and themes

Each server has a Minecraft-influenced player view at `/servers/:id` with tabs: Console, File Manager, Marketplace, Backups, Players, Settings, Network, Schedules, Activity, AI. Every tab calls a real backend endpoint.

Themes are seeded in the database (`Theme` table) with seven themes: Obsidian, Emerald, Nether, Ender, Diamond, Frost and Minimal. The active theme is stored per user (`UserTheme`), applied as CSS variables from the theme manifest, and kept in `localStorage` for the login screen. The user can toggle sword cursor, particles and reduced motion. Effects turn off for reduced motion, low-power devices and small screens.

## Nodes and servers

- Enrollment tokens can only be created by admins (`POST /enrollment/tokens`).
- A node is online only when its last heartbeat is less than 2 minutes old.
- Node capacity (CPU cores, RAM, disk) is display metadata. Docker enforces per-container memory and CPU limits on the agent.
- Server creation requires an online node and a free allocation. The node agent creates the container before the API saves the server; on failure the server row is rolled back and the allocation is freed.
- Containers use `itzg/minecraft-server:java<N>` with a named volume `sp-data-<serverId>:/data` and `ENABLE_RCON=TRUE`.
- Start, stop, restart and kill return the state reported by the agent. A 30-second sync job updates states for containers created by the panel.
- Server settings map to itzg environment variables via `/servers/:id/settings`. Changes apply after a restart.
- Console commands use `rcon-cli` inside the container through `POST /servers/:id/command`. Socket.IO joins and commands check ownership or subuser permission.
- File manager paths are rooted at `/data` inside the container.
- Backups are tar.gz archives stored in `/data/.silentpanel-backups` with SHA-256 checksum and size. Restore verifies the checksum first.
- Schedules support start, stop, restart, backup and console command with standard 5-field cron (UTC).

## Environment variables

| Variable | Purpose |
| --- | --- |
| `JWT_SECRET` | Required. 32+ characters in production. |
| `DATABASE_URL` | Required PostgreSQL URL. |
| `WEB_ORIGIN` | Allowed browser origin for CORS and socket connections. |
| `INTEGRATIONS_KEY` | Optional key for encrypting stored Cloudflare/Playit secrets. Falls back to `JWT_SECRET`. |
| `OPENAI_API_KEY` / `AI_MODEL` / `AI_PROVIDER` | AI provider (`openai`, `openai-compatible`, `gemini`, `openrouter`, `ollama`). |
| `GEMINI_API_KEY` / `OPENROUTER_API_KEY` | Keys for those providers. |
| `EXPOSE_RESET_TOKEN` | Set to `true` to show the reset link on the forgot-password page when no mail delivery exists. |

## Known limitations (honest list)

- **Agent build** was not compiled in this workspace (no Go toolchain). Build it with Go 1.26 on the node (`npm run node` or installer).
- **Disk quotas** per server are not enforced by Docker in this setup. The disk value is a limit shown in the UI and stored in the database.
- **Cross-node migration** copies configuration only; world files are not copied automatically.
- **Custom templates and eggs** are not stored in the database. Templates/Eggs pages show the real built-in software presets.
- **S3 / remote backup storage** is not implemented. Backups are local to the node volume.
- **Email delivery** is not implemented. Password reset tokens are created but not sent.
- **API keys** have a database model but no endpoints yet; use JWT bearer auth.
- **2FA sessions** are recorded for listing and revocation, but access tokens remain valid until their 15-minute expiry after revocation.
- **Billing** is not active; no payment provider is integrated.
- **Alerts** for monitoring are not implemented; only metrics and status are recorded.
- **Reverse proxy / SSL management** remains in the installer (Nginx + Certbot); there is no UI to edit host configuration.
