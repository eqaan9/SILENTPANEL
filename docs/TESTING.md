# Testing SILENTPANEL

## Go node agent

Go 1.26 is required (the agent `go.mod` targets Go 1.26). Run from `agent/`:

```bash
go build ./...
go vet ./...
go test ./...
```

The tests in `agent/cmd/silentagent/playit_test.go` cover Playit log parsing (connected marker, tunnel count, auth errors), secret file permissions (`0600`), log trimming, VarInt encoding and Minecraft packet length.

## API end-to-end tests

`apps/api/test/*.e2e.spec.ts` call a running API over HTTP. They need a migrated database with test accounts:

| Account | Password | Role | Purpose |
| --- | --- | --- | --- |
| alice@example.com | password123 | owner | owns test server, can call admin routes |
| bob@example.com | password123 | customer | must be denied other users' servers and admin routes |
| admin@example.com | adminpass123 | owner | admin Playit checks |

If `admin@example.com` does not exist, create it with:

```bash
ADMIN_USERNAME=admin ADMIN_EMAIL=admin@example.com ADMIN_PASSWORD=adminpass123 node scripts/bootstrap-admin.js
```

Start the API on a test port, then run Jest:

```bash
cd apps/api
PORT=3101 node dist/main.js &
API_URL=http://localhost:3101/api/v1 npx jest --runInBand
```

Build the API first with `npm run build --workspace=@silentpanel/shared && npm run build --workspace=@silentpanel/api`.

The tunnel suite creates temporary tunnel rows directly in PostgreSQL as fixtures and deletes them afterwards. It also needs `DATABASE_URL` (read from `apps/api/.env` when not already set).

### What the tunnel and Playit tests cover

- Auth required on every tunnel, network and admin Playit route.
- Unknown server returns 404; non-owner returns 403.
- Network response shape uses real local port and shows no fake public address when no tunnel is verified.
- Connection method must be `direct` or `playit`; `playit` is rejected until a tunnel exists.
- Live check reports `NODE_OFFLINE` and `PUBLIC_ENDPOINT_PENDING` for an offline node and never reports the agent as online.
- Bedrock is rejected with an explanation.
- Associate validation: port not assigned, unsupported Bedrock, missing hostname, missing port, offline node.
- Admin routes return 403 for non-admins and 404 for unknown nodes.
- Admin tunnel overview never returns `secretEncrypted`, `secretKey` or a stored secret value.
- `GET /integrations/playit` returns metadata only.
- Removing a tunnel requires confirmation, rejects non-owners, and leaves other tunnels on the same server untouched.

## Playit acceptance tests

The checklist in `docs/PLAYIT.md` requires a real node without a public IPv4 address, Docker access on that node and a Playit account with an agent secret key. It is not covered by the automated tests in this repository.
