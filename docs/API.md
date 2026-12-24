# SILENTPANEL — API Contracts

Base URL: `/api/v1`

All responses use `{ data, error, meta }` envelope.

## Auth

- `POST /auth/register` — create account (if enabled).
- `POST /auth/login` — returns access + refresh token.
- `POST /auth/refresh` — rotate refresh token.
- `POST /auth/logout` — revoke session.
- `GET /auth/me` — current user.
- `POST /auth/2fa/setup` / `POST /auth/2fa/verify` / `POST /auth/2fa/disable`.

## Users (Admin)

- `GET /admin/users`, `POST`, `PATCH /:id`, `DELETE /:id`.
- `POST /admin/users/:id/suspend`, `POST /admin/users/:id/unsuspend`.
- `POST /admin/users/:id/reset-password`.

## Nodes

- `GET /nodes`, `POST /nodes`, `GET /nodes/:id`, `PATCH /nodes/:id`, `DELETE /nodes/:id`.
- `POST /nodes/:id/maintenance`, `POST /nodes/:id/reconnect`.
- `GET /nodes/:id/health`, `GET /nodes/:id/allocations`.
- `POST /nodes/enroll` (admin) — create enrollment token.

## Servers

- `GET /servers`, `POST /servers`, `GET /servers/:id`, `PATCH /servers/:id`, `DELETE /servers/:id`.
- `POST /servers/:id/start|stop|restart|kill|reinstall|clone|suspend|unsuspend`.
- `GET /servers/:id/resources`, `GET /servers/:id/console` (WS).
- Files: `GET /servers/:id/files`, `POST .../files`, `PATCH .../files`, `DELETE .../files`, upload/download.
- Backups: `GET /servers/:id/backups`, `POST`, `POST /:backup/restore`, `DELETE`.
- Schedules: `GET /servers/:id/schedules`, `POST`, `PATCH`, `DELETE`.

## Marketplace

- `GET /marketplace/search?provider=modrinth|curseforge&...`
- `GET /marketplace/projects/:provider/:id`
- `POST /servers/:id/marketplace/install`
- `GET /servers/:id/installed-plugins`, `GET /servers/:id/installed-mods`

## Networking (Playit)

- `GET /servers/:id/network`, `PATCH /servers/:id/network` (connection method `direct` or `playit`).
- `GET /servers/:id/tunnels`, `POST /servers/:id/tunnels`, `POST /servers/:id/tunnels/check`.
- `POST /tunnels/:id/check`, `DELETE /tunnels/:id?confirm=true` (removes the association only).
- Admin: `GET /admin/tunnels`, `POST /admin/tunnels/:id/diagnose`, `POST /admin/tunnels/:id/remove`.
- Admin: `POST /admin/nodes/:nodeId/playit/check`, `/playit/install`, `/playit/remove`.
- Playit tunnel creation is dashboard-driven; no tunnel-provisioning API is called. See `docs/PLAYIT.md`.

## Domains

- `GET /domains`, `POST /domains`, `PATCH /:id`, `DELETE /:id`.
- `POST /domains/:id/verify`, `POST /domains/:id/dns-check`.

## Cloudflare

- `POST /integrations/cloudflare/connect`, `GET /integrations/cloudflare/zones`.
- `POST /integrations/cloudflare/dns`, etc.

## Themes

- `GET /themes`, `GET /themes/:id`, `POST /themes/install`, `POST /themes/:id/activate`.
- `GET /users/me/theme`, `PATCH`.

## Admin

- `GET /admin/overview`, `GET /admin/audit-logs`, `GET /admin/system/health`.

## Webhooks

- `GET /webhooks`, `POST`, `PATCH`, `DELETE`.
- Outgoing signed events.

## Node Agent API (agent side, called by backend)

- `GET /health`, `GET /system`.
- `POST /servers` (create container), `POST /servers/:id/start|stop|...`.
- `GET /servers/:id/console` (WS stream), `GET /servers/:id/stats`.
- Files, backups endpoints.