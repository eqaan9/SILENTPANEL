# SILENTPANEL — Architecture

## 1. Purpose

SILENTPANEL is a distributed Minecraft hosting management platform. It has three
layers: a web application, a backend API, and a node agent that runs on each host
VPS. The web app never talks to Docker directly. All container work goes through
the node agent.

## 2. Layers

### A. Web Application (`apps/web`)

- Next.js 14+ (App Router), React, TypeScript.
- Tailwind CSS + shadcn/ui.
- Framer Motion for motion.
- React Three Fiber for 3D hero visuals.
- Lucide icons.
- Talks only to the backend API over HTTPS and WebSockets.
- Holds no secrets. API keys for third-party services stay on the backend.

### B. Backend (`apps/api`)

- NestJS, TypeScript.
- PostgreSQL via Prisma ORM.
- Redis for cache, sessions and BullMQ queues.
- WebSockets (Socket.IO) for live console and events.
- BullMQ for background jobs (backups, schedules, installs).
- Owns authentication, authorization, RBAC, audit logging.
- Owns all integration credentials (encrypted at rest).

### C. Node Agent (`agent`)

- Go daemon named SilentAgent.
- Runs on each node VPS under systemd.
- Docker Engine API for container lifecycle.
- Exposes a strongly authenticated HTTPS API on a private port.
- Short-lived credentials, signed requests, replay protection, mTLS.
- Never exposes Docker socket to the web app or to user containers.

## 3. Communication Flows

```
Browser  --HTTPS/WS-->  Backend API  --signed HTTPS-->  SilentAgent  --Docker API-->  Containers
                            |
                            +---> PostgreSQL
                            +---> Redis / BullMQ
                            +---> S3 backup storage
```

- Browser never reaches the agent.
- Backend reaches the agent with a short-lived signed token plus mTLS.
- Agent pushes heartbeats and metrics to the backend over a signed channel.

## 4. Monorepo Layout

```
SILENTPANEL/
  apps/
    web/                 Next.js web app
    api/                 NestJS backend
  packages/
    shared/              Shared types, zod schemas, constants
    database/            Prisma schema and migrations
    ui/                  Shared UI components (shadcn-based)
  agent/                 Go SilentAgent
  installer/             Bash installer scripts
  docs/                  Architecture, API, security, roadmap
  tests/                 Integration and e2e tests
```

## 5. Security Model (summary)

See docs/SECURITY.md. Key points:

- Argon2id password hashing.
- Optional TOTP 2FA.
- JWT access tokens + rotating refresh tokens.
- RBAC: Owner, Administrator, Moderator, Support, Customer, custom roles.
- Per-server permissions.
- CSRF protection for cookie auth.
- Rate limiting via Redis.
- All inputs validated with class-validator / zod.
- Prisma prevents SQL injection.
- Path traversal protection in file manager.
- Encrypted integration credentials (AES-256-GCM, key from env).
- mTLS + signed requests + replay protection between backend and agent.
- Containers run non-privileged, with seccomp, dropped caps, resource limits.

## 6. Data Model (summary)

See packages/database/prisma/schema.prisma. Core entities: User, Role, Permission,
Node, Server, Allocation, Backup, Schedule, AuditLog, Integration, Theme, etc.

## 7. API Surface

See docs/API.md. Versioned under /api/v1. Separate Client API, Application API,
Admin API, Node Agent API, Webhook API.

## 8. Observability

Structured JSON logs (pino). Health endpoints. Metrics via Prometheus format.
BullMQ dashboard. Node heartbeats. Error tracking hooks.