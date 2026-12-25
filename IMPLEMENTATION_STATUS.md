# SILENTPANEL — UI Integration Status

This file is the implementation checklist for integrating the supplied `silentpanel-dashboard-ui.zip` design into the real SILENTPANEL platform. Existing database records are preserved; no production seed reset was run for this work.

## Done and verified

- [x] Replaced the old web UI in `apps/web` with the supplied React 19 / Vite / Tailwind design, assets, artwork, themes and responsive shell.
- [x] Typed API client (`apps/web/src/lib/api.ts`) with bearer token, elevated admin token header, consistent errors and file download helper. Default API base is same-origin `/api/v1`; Vite dev proxies `/api` to the local API.
- [x] Removed the demo data layer: seeded users/servers/nodes/locations, demo credentials, browser-stored auth/roles, simulated power/console/files/backups/enrollment/telemetry, fake telemetry simulator and fake provisioning progress are no longer used by the app.
- [x] Auth flow: register, login, logout, profile update, password reset/forgot endpoints, session expiry handling, user dashboard as the default landing page.
- [x] Separate admin workspace: account menu entry, email/password re-verification, 15-minute elevated admin JWT in `sessionStorage`, `x-admin-token` enforced by `AdminGuard`, regular users rejected with 403 from admin endpoints. Returning to the user workspace clears the elevation token.
- [x] Admin guard enforced on backend for admin overview, users, settings, nodes mutations/enrollment token and server create/update admin fields.
- [x] Per-user theme/preferences persistence via `User.preferences` (`GET/PATCH /auth/preferences`); localStorage only for non-sensitive preferences; reduced motion, particles and low-performance controls.
- [x] Node wizard creates the real node record first, generates a short-lived enrollment token bound to that node, builds an install command from the real installer URL and arguments, supports copy and regeneration, polls real node status, and shows pending/online/offline/failed state, last heartbeat and agent version.
- [x] Node installer accepts `CONNECTION_MODE`; `PUBLIC_ADDRESS` is required only for `direct` nodes. Outbound nodes can enroll/heartbeat without a public IPv4 address.
- [x] Real server/node telemetry endpoints with retained history (`GET /servers/:id/metrics?minutes=`, `GET /nodes/:id/health?minutes=`); frontend polls real APIs, supports 5/15/60 minute ranges, pauses while hidden and shows stale/offline errors.
- [x] Server creation form uses maintained provider APIs for Paper (`fill.papermc.io`), Purpur, Fabric, Forge and Vanilla versions, validates node capacity, picks/validates a free allocation, accepts EULA, and creates through the agent. Server state is `installing`/`offline` until agent confirms.
- [x] Server workspace tabs wired: Overview, Console (`/logs`, `/command`), Files (list/read/write/mkdir/rename/delete/upload/download), Backups (create/restore/verify/download/delete), Players (overview + kick/ban/unban/whitelist/op), Add-ons (Modrinth/CurseForge search, versions, install/uninstall, manual JAR upload), Settings (identity, startup, appearance/icon/MOTD), Subusers.
- [x] Server Appearance: 64x64 icon validation/resize/upload/remove and two-line MOTD editor with legacy color/format codes, live preview, presets, persistence in server settings and `server.properties` writes through the agent; restart requirement shown.
- [x] Offline-mode (cracked player) setting with warning, stored in server properties.
- [x] Admin workspace: Overview, Servers, Nodes (locations inside infrastructure), Users, Settings. Real totals, server/node/user/location CRUD, dependency-aware delete blocking for nodes/locations/users with owned servers, last-admin protection, suspend/reconnect, subuser permission enforcement.
- [x] Database migrations applied; existing rows preserved.
- [x] API and web production builds pass; Vite preview serves `index.html` and SPA routes with HTTP 200.

## API/backend changes

- `auth`: `POST /auth/verify-admin` returns short-lived elevated admin token; `GET/PATCH /auth/preferences`; `PATCH /auth/me`; no password hashes in responses.
- `servers`: elevated-admin context, create with joinAddress/description, metrics minutes window, logs, icon upload/remove, players overview/actions, subuser permission checks, admin settings updates, `DELETE /servers/:id` and suspend/unsuspend wired.
- `subusers`: permission patch endpoint; permission list includes control/power/network/subusers.
- `nodes`: enrollment token bound to existing node, real install command, installer arg consistency, admin guard on mutations; non-admin list returns own-server nodes plus online enrolled capacity nodes for the server creation selector.
- `enrollment`: heartbeat promotes pending node and updates last heartbeat/agent version; complete updates the bound node.
- `locations`: full CRUD with node/server counts and dependency-aware delete.
- `admin`: overview and monitoring, user PATCH (username/email/role/suspended, last-owner protection), user delete with owned-server transfer, create user with role.
- `audit`: `GET /activity` for recent events.
- `backups`: real download endpoint; restore/verify/list/delete.
- `minecraft`: dynamic versions for Paper/Purpur/Fabric/Forge/Vanilla/Spigot fallback with 10-minute cache and honest provider errors.
- `settings`: panel settings persisted; admin-only updates; real defaults.
- `main.ts`: BigInt JSON serialization for Prisma byte counters (fixes `/servers` 500).
- `installer/lib/node.sh`: `CONNECTION_MODE` support; conditional `PUBLIC_ADDRESS`; env file and summary updated.

## Migrations

- `packages/database/prisma/migrations/20261225120000_locations` — creates the `Location` table.
- `packages/database/prisma/migrations/20261225160000_panel_preferences_enrollment` — adds `User.preferences`, node `diskType`, `sftpAddress`, `sftpPort`, `servicePort`, `tlsStatus` and `EnrollmentToken.nodeId`.

Apply with `npx prisma migrate deploy --schema packages/database/prisma/schema.prisma`. Do not use `migrate reset` or seed a production database.

## Removed demo/mock code

- Removed old prototype components, seed data, `DemoProvider`, telemetry simulator, virtual file tree, simulated console/power/backups/enrollment, fake provisioning progress and demo credentials from `apps/web`.
- Removed `hashDemoPassword`, `DemoDataBadge` and `resetDemo`.
- Removed demo reset UI from admin settings and demo account hints from auth screens.
- Kept localStorage only for token/session and non-sensitive UI preferences.

## Tests run in this pass

- `apps/web`: `npx tsc --noEmit -p tsconfig.json` passed; `npm run build` passed.
- `apps/api`: `npm run build --workspace=@silentpanel/api` passed.
- `bash -n installer/lib/node.sh` passed.
- Live API smoke against local `127.0.0.1:3101` and PostgreSQL:
  - login returns no password hash; `/auth/me` returns no password hash.
  - `/auth/verify-admin` returns admin token; `/admin/overview` is 200 with token and 403 without.
  - regular user registration, regular user `/admin/overview`, `/admin/users`, other-user server detail/metrics and node creation are 403.
  - node create returns real node; enrollment-token command contains real token and `CONNECTION_MODE=outbound`, omits `PUBLIC_ADDRESS`; test node deleted.
  - `/servers` returned 200 with 5 existing servers; server detail, metrics, players overview, backups, subusers, settings all 200.
  - `/minecraft/versions?software=...` returned live versions for paper/purpur/fabric/forge/vanilla/spigot.
  - `/auth/preferences` PATCH persisted theme in PostgreSQL.
  - preview server served `/` and `/login` with 200.

## Not verified / limitations

- UI was not visually reviewed in a browser in this pass (no screenshot walkthrough); layouts, dialogs, themes and mobile views should be checked manually.
- No live Minecraft/Docker node was online for this pass. Real power actions, console streaming, file upload/download against a container, backup create/restore, player actions, add-on downloads, icon/MOTD writes to a running container and provisioning through the agent were not exercised end to end. The console logs endpoint returned an expected error for the offline test server.
- Outbound-only nodes: enrollment and heartbeat work outbound, but the agent still exposes its authenticated management API on port 8443; there is no reverse management tunnel yet. Remote management of a pure NAT node needs a route/VPN/port mapping to that port.
- CurseForge search/install requires `CURSEFORGE_API_KEY`; without it the UI/API reports an honest error.
- SMTP/email verification and Discord alert delivery are stored as settings only; no external mail/webhook sender is implemented.
- Forge version list is Minecraft version level from Forge promos; exact Forge build selection is handled by the container image.

## Build and run

```bash
npm install
npx prisma generate --schema packages/database/prisma/schema.prisma
npx prisma migrate deploy --schema packages/database/prisma/schema.prisma
npm run build --workspace=@silentpanel/api
npm run build --workspace=@silentpanel/web
```

Local run:

```bash
set -a; . ./.env; set +a
PORT=3101 node apps/api/dist/main.js
# in another shell:
cd apps/web && npm run dev     # http://127.0.0.1:3000, proxies /api to 127.0.0.1:3101
# production preview of dist:
npm run preview --workspace=@silentpanel/web
```

Installed deployment: use `silentpanel update` or `bash installer/update.sh` as root; see `docs/INSTALLATION.md`, `docs/UPGRADE.md` and `docs/NODE_SETUP.md`.
