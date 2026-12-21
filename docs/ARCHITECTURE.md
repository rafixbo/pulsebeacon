# PulseBeacon architecture

PulseBeacon is a single Node.js (>= 20) process with **zero runtime
dependencies**. Everything — HTTP server, scheduler, checker, storage,
alerting, CLI — is built on the standard library.

```
            ┌──────────────────────────── PulseBeacon process ───────────────────────────┐
            │                                                                            │
  Browser ──┤  public/  (PWA UI, also runs standalone as the GitHub Pages demo)          │
  API/CLI ──┤  src/server.js   REST API · auth · rate limits · security headers          │
  Jobs ─────┤  heartbeat pings (token in path)                                           │
            │        │                                                                   │
            │  src/engine.js   result processing: thresholds, incidents, maintenance     │
            │        │                                                                   │
            │  src/scheduler   due-monitor sweep every 5s (inside engine.js)            │
            │  src/checker.js  HTTP · TCP · DNS · TLS · heartbeat checks                │
            │  src/ssrf.js     private-target guard (DNS-aware)                          │
            │  src/alerts.js   HMAC-signed webhooks with retry + delivery log            │
            │  src/analytics.js uptime · percentiles · SLO error budget · 90-day bars   │
            │  src/statuspage.js public status JSON + RSS                                │
            │  src/auth.js     scrypt passwords · hashed sessions/tokens · roles        │
            │  src/store.js    atomic JSON persistence (write temp + rename)            │
            │        │                                                                   │
            │  data/pulsebeacon.json  (one file; back it up, move it, done)              │
            └────────────────────────────────────────────────────────────────────────────┘
```

## Modules

| File | Responsibility |
| --- | --- |
| `src/server.js` | HTTP server, static UI, REST API routing, cookie/Bearer auth, per-IP rate limits, security headers (CSP, nosniff, frame denial). |
| `src/engine.js` | Applies check results: confirmation thresholds, incident open/close, maintenance suppression, audit entries, scheduler sweep. |
| `src/checker.js` | The five check types and their assertions (status, keyword present/absent, JSON path equals, DNS value contains, TLS days-to-expiry, heartbeat period + grace). |
| `src/ssrf.js` | Blocks private/loopback/link-local/CGNAT/benchmarking targets, including hostnames that resolve inward, unless `ALLOW_PRIVATE_TARGETS=1`. |
| `src/analytics.js` | Uptime windows (24h/7d/30d/90d), response p50/p95/p99, SLO + error-budget remaining, 90-day daily bars, MTTR. Pure functions, heavily unit-tested. |
| `src/alerts.js` | Webhook payloads, HMAC-SHA256 signing, retry with backoff, delivery log, per-monitor channel routing. |
| `src/auth.js` | scrypt password hashing, hashed session/API tokens, role ranking (viewer < editor < admin). |
| `src/statuspage.js` | Public status view model (targets never exposed) and RSS 2.0 feed generation with XML escaping. |
| `src/backup.js` | Backup export/validation, monitors/checks CSV. |
| `src/validate.js` | Input validation and clamping for monitors, status pages, maintenance windows. |
| `src/store.js` | In-memory state + atomic JSON file persistence with collection caps. |
| `src/cli.js` / `bin/pulsebeacon.js` | `list`, `add`, `check`, `status`, `export`, `import` against the same data file. |
| `public/` | The PWA dashboard (dark/light, responsive). With no backend reachable it switches to `public/demo.js`, a seeded in-browser engine with the same API shapes. |

## Data model

One JSON document with collections: `users`, `sessions`, `tokens`,
`monitors`, `checks` (capped at 20,000), `incidents`, `maintenance`,
`webhooks`, `deliveries` (capped at 1,000), `statusPages`, `audit` (capped
at 1,000). Saves are debounced and atomic (write to a temp file, then
rename), so a crash cannot leave a half-written database.

## Check lifecycle

1. The scheduler sweeps every 5 seconds for due monitors (interval elapsed,
   not paused; heartbeats are swept once a minute for overdue pings).
2. `runCheck` executes the check with a per-monitor timeout. HTTP checks
   follow redirects and cap the response body read at 512 KB.
3. `processResult` records the check, then:
   - maintenance window active → status `maintenance`, no incident/alert;
   - success → status `up`, any open incident auto-resolves, `monitor.up`
     webhook fires;
   - failure → consecutive-failure counter increments; at the confirmation
     threshold the monitor goes `down`, an incident opens, and
     `monitor.down` webhooks fire (HMAC-signed, retried, logged).

## Security model

- Passwords: scrypt with per-user salt. Sessions and API tokens: random
  32/24-byte values, only SHA-256 hashes stored; shown once at creation.
- Roles enforced server-side on every route; viewers are read-only.
- SSRF guard on every outbound check target (literal IPs, local names, and
  DNS resolution results), opt-in override for LAN monitoring.
- Rate limits on auth, heartbeat, and API routes; security headers on every
  response; input validation/clamping on every write.
- Webhook secrets are stored server-side (required for HMAC signing), never
  returned by the API after creation, and included in backups — treat backup
  files as secrets.

## Scaling notes

Designed for a single small server watching up to a few hundred monitors.
The JSON store and in-process scheduler are deliberate simplicity trade-offs:
backup is `cp`, upgrades are a new container, and there is no database to
operate. Multi-node/multi-region checking is a roadmap item, not a v1 claim.
