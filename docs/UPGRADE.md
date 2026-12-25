# Upgrade

Run `silentpanel update` or `bash installer/update.sh` as root. It backs up config and the database, pulls the repository, installs dependencies, applies Prisma migrations, rebuilds the API and web apps, restarts services and checks health.

## What the UI integration changed

- Web frontend: `apps/web` is now the SILENTPANEL React 19 / Vite / Tailwind UI with a typed API client. It still builds to `apps/web/dist` and is served by `silentpanel-web` on port `3000`. No Next.js runtime is required.
- API: build with `npm run build --workspace=@silentpanel/api`.
- Database: new migration `20261225160000_panel_preferences_enrollment` adds `User.preferences`, node network fields and `EnrollmentToken.nodeId`. The earlier `20261225120000_locations` migration creates `Location`. Existing users, servers, nodes and backups are not dropped.
- Node installer: accepts `CONNECTION_MODE=outbound|direct`; `PUBLIC_ADDRESS` is required only for `direct` nodes.

## Manual upgrade steps

```bash
cd /path/to/SILENTPANEL
git pull
npm install
npx prisma generate --schema packages/database/prisma/schema.prisma
npx prisma migrate deploy --schema packages/database/prisma/schema.prisma
npm run build --workspace=@silentpanel/api
npm run build --workspace=@silentpanel/web
systemctl restart silentpanel-api silentpanel-web
curl -fsS https://<panel-domain>/api/v1/health
```

For an API-only local run, set `DATABASE_URL` and `JWT_SECRET` from the panel config (`/etc/silentpanel/api.env` on installed panels) and start `node apps/api/dist/main.js` with `PORT`. For the web preview set `VITE_API_BASE_URL` to the panel API base or leave it unset to call `/api/v1` on the same origin. The node agent needs no change for existing direct nodes; re-enroll a node only to use outbound enrollment without a public address.

Always keep the database backup created by the updater until the new version passes health checks.
