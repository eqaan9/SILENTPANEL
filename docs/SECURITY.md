# SILENTPANEL — Security Model

## 1. Authentication

- Passwords hashed with Argon2id (memory 64MB, iterations 3, parallelism 4).
- Optional TOTP 2FA (RFC 6238). Backup codes stored hashed.
- JWT access token (short-lived, 15 min) + rotating refresh token (7 days).
- Refresh tokens stored hashed in the database, revoked on logout.
- Session records track device, IP and last activity.

## 2. Authorization

- RBAC with built-in roles: Owner, Administrator, Moderator, Support, Customer.
- Custom roles with granular permissions.
- Per-server permissions: view, console, files, backups, settings, delete.
- Every controller action checks permissions via guards.
- Node agent enforces ownership and resource boundaries independently.

## 3. Transport

- HTTPS only in production. Caddy / NGINX terminates TLS.
- HSTS, secure cookies, SameSite.
- WebSockets authenticated via token in handshake.
- Backend-to-agent: mTLS + signed request + nonce + timestamp (replay window 60s).

## 4. Data Protection

- Integration credentials encrypted at rest with AES-256-GCM.
- Encryption key from SILENTPANEL_ENCRYPTION_KEY env var, never committed.
- Database backups encrypted.
- No secrets in frontend bundles.
- Audit log for all admin and sensitive actions.

## 5. Input Validation

- class-validator DTOs on every endpoint.
- zod schemas shared between web and api via packages/shared.
- Prisma parameterized queries (no raw SQL with user input).
- File manager: strict path normalization, reject traversal, chroot to server dir.

## 6. Containers

- Non-privileged.
- Dropped Linux capabilities.
- seccomp default profile.
- CPU, memory, disk, PID limits.
- No Docker socket exposed to containers or frontend.
- Agent validates every container operation.

## 7. Rate Limiting

- Redis-backed rate limiter per IP and per user.
- Stricter limits on auth endpoints.
- Agent endpoints rate limited per node.

## 8. Replay Protection (agent)

- Each request carries X-Silent-Timestamp, X-Silent-Nonce, X-Silent-Signature.
- Signature = HMAC-SHA256(secret, method + path + timestamp + nonce + body hash).
- Agent rejects requests older than 60s or with reused nonce (nonce cache in Redis/agent memory).

## 9. CSRF

- Double-submit cookie + header token for browser mutations.
- SameSite=Lax cookies.

## 10. Secrets Management

- All secrets via environment variables.
- .env.example documents required vars.
- Installer generates strong random secrets.
- Never log secrets.