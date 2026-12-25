# Performance baseline (post-upgrade)

Captured 2026-12-25.

## Bundle size (web)
- `index-*.js`: 489 KB raw / 158 KB gzip
- `useTelemetry-*.js`: 432 KB raw / 128 KB gzip
- Build: Vite, code-split routes lazy-loaded.

## Polling
- Web data provider poll interval: 15 s (visibility-aware).
- Node agent heartbeat interval: 15 s.
- Node offline detection timeout: 60 s.
- Node status notifier interval: 30 s.

## Database / API
- E2E suite: 11 suites / 40 tests pass.
- Node offline transitions recorded as audit log entries.
- Allocation and tunnel flows covered by e2e tests.

## Notes
- Lazy-loaded route chunks keep initial bundle smaller than pre-upgrade full bundle.
- Before/after numbers for query latency were not captured; rerun with `EXPLAIN` if needed.
