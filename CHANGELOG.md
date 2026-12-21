# Changelog

All notable changes to PulseBeacon are documented here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and the project uses [Semantic Versioning](https://semver.org/).

## [1.0.0] - 2026-12-21

### Added

- Five monitor types: HTTP(S) with status/keyword/JSON-path assertions, TCP
  connect, DNS record checks, TLS certificate expiry, and heartbeat (push)
  monitors with period + grace.
- Scheduler with per-monitor intervals, timeouts, and confirmation thresholds
  before an incident opens.
- Incident lifecycle: auto open/close, acknowledge, public timeline updates,
  manual resolve, MTTR.
- Maintenance windows that suppress incidents/alerts and appear on status
  pages.
- Multiple public status pages with 90-day uptime bars, public JSON, and RSS.
- Analytics: uptime 24h/7d/30d/90d, response-time p50/p95/p99, SLO targets
  with error-budget remaining, incident counts.
- HMAC-signed alert webhooks with retries, delivery log, and per-monitor
  routing.
- Accounts with admin/editor/viewer roles, scrypt passwords, hashed session
  and API tokens, audit log, rate limiting, security headers.
- SSRF guard blocking private/loopback/link-local targets by default
  (`ALLOW_PRIVATE_TARGETS=1` opt-in).
- Flagship PWA dashboard (dark/light, responsive, installable) that also
  runs as a seeded in-browser live demo on GitHub Pages.
- REST API, CLI (`list`/`add`/`check`/`status`/`export`/`import`),
  backup/restore, CSV export.
- Docker image (GHCR), docker-compose, CI on Node 20/22/24, Pages demo
  deployment, and release tarballs with SHA256 checksums.
- 82 automated tests with the Node.js built-in test runner; zero runtime
  dependencies.
