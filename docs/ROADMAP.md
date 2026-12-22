# SILENTPANEL — Implementation Roadmap

## Phase 1 — Architecture, Monorepo, Database, Auth, Design System
- Monorepo scaffolding (pnpm workspaces).
- Prisma schema + first migration.
- NestJS skeleton with auth module.
- Next.js skeleton with design system (Tailwind, shadcn, theme).
- Shared types package.

## Phase 2 — Backend API + Go Node Agent
- Full NestJS modules for nodes, servers, allocations.
- SilentAgent Go daemon: health, system info, Docker lifecycle.

## Phase 3 — Docker Server Lifecycle + Resource Management
- Container create/start/stop/kill, stats, port allocation.

## Phase 4 — Minecraft Server Management
- Server types, Java catalogue, creation wizard, states.

## Phase 5 — File Manager + Live Console
- File CRUD, upload/download, editor, WS console.

## Phase 6 — Multi-Node + VPS Installer
- Enrollment flow, installer scripts.

## Phase 7 — Playit + Networking Providers
- Playit integration, tunnel management.

## Phase 8 — Cloudflare + Custom Domains
- Cloudflare wizard, DNS management, domain manager.

## Phase 9 — Mod/Plugin Marketplace
- Modrinth + CurseForge, install workflow.

## Phase 10 — Theme Marketplace + Extensions
- Theme SDK, install/activate, custom CSS.

## Phase 11 — Admin, Monitoring, Backups
- Admin center, metrics, backups/restore.

## Phase 12 — AI Assistant + Billing (optional)
- AI page, billing-ready architecture.

## Phase 13 — Security Hardening + Performance + Tests
- Security tests, e2e, production hardening.

Each phase ends with tests, docs and a status report.