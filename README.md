<p align="center">
  <img src="docs/banner.png" alt="PulseBeacon — self-hosted uptime monitoring, public status pages, and incident management" width="100%">
</p>

<p align="center">
  <a href="https://github.com/rafixbo/pulsebeacon/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/rafixbo/pulsebeacon/actions/workflows/ci.yml/badge.svg"></a>
  <a href="https://github.com/rafixbo/pulsebeacon/releases"><img alt="Release" src="https://img.shields.io/github/v/release/rafixbo/pulsebeacon"></a>
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-blue.svg"></a>
  <img alt="Node >= 20" src="https://img.shields.io/badge/node-%3E%3D20-339933.svg">
  <img alt="Zero runtime dependencies" src="https://img.shields.io/badge/runtime%20deps-0-brightgreen.svg">
  <a href="https://rafixbo.github.io/pulsebeacon/"><img alt="Live demo" src="https://img.shields.io/badge/live%20demo-GitHub%20Pages-6558e8.svg"></a>
</p>

# PulseBeacon

**Self-hosted uptime monitoring, public status pages, and incident management
in one zero-dependency container.**

Indie developers and small teams either pay a SaaS monitor for checks faster
than five minutes, SSL/DNS/heartbeat monitors, login seats, and status pages —
or self-host and give up roles and a management API. PulseBeacon gives you
both worlds: no monitor caps, no interval caps, no seat caps, and your data
stays on your server. Research and competitor analysis:
[docs/RESEARCH.md](docs/RESEARCH.md).

**[▶ Try the live demo](https://rafixbo.github.io/pulsebeacon/)** — the real
dashboard running on simulated data in your browser. Every view works;
nothing is sent anywhere.

<p align="center">
  <img src="docs/screenshots/dashboard.png" alt="PulseBeacon dashboard: status hero, stat cards, open incident, monitor list with 90-day uptime bars and sparklines" width="100%">
</p>

## Features

| | |
| --- | --- |
| **5 monitor types** | HTTP(S) with status, keyword present/absent, and JSON-path assertions · TCP connect · DNS records · TLS certificate expiry · heartbeat (push) jobs with period + grace |
| **Smart incidents** | Confirmation threshold before paging, auto open/close, acknowledge, public timeline updates, manual resolve, MTTR |
| **Maintenance windows** | Suppress incidents/alerts during deploys; shown on status pages |
| **Public status pages** | Multiple pages, pick visible monitors, 90-day uptime bars, incident history, **JSON + RSS** feeds |
| **SLO analytics** | Uptime 24h/7d/30d/90d, response p50/p95/p99, SLO target + **error budget remaining** |
| **Signed webhooks** | HMAC-SHA256 signatures, retries, delivery log, per-monitor routing — plug into chat, n8n, or your own service |
| **Roles & API** | Admin/editor/viewer accounts (no shared login), REST API with hashed bearer tokens, CLI |
| **Secure by default** | SSRF guard blocks private targets, scrypt passwords, hashed tokens, rate limits, CSP headers, audit log |
| **Flagship PWA** | Dark/light themes, responsive phone→desktop, installable, keyboard-friendly, SVG icons |
| **Truly zero-dependency** | Node.js standard library only. One JSON data file. Backup is a file copy |

## Screenshots

| Monitor detail with SLO error budget | Public status page |
| --- | --- |
| ![Monitor detail](docs/screenshots/monitor-detail.png) | ![Public status page](docs/screenshots/status-page.png) |
| **Light theme** | **Mobile** |
| ![Light theme dashboard](docs/screenshots/dashboard-light.png) | ![Mobile dashboard](docs/screenshots/mobile.png) |

Real headless-browser captures of the live demo UI (simulated data).

## Quick start

### Docker (recommended)

```bash
docker run -d --name pulsebeacon --restart unless-stopped \
  -p 3001:3001 -v pulsebeacon-data:/data \
  ghcr.io/rafixbo/pulsebeacon:latest
```

Or with Compose: `docker compose up -d` using the included
[docker-compose.yml](docker-compose.yml).

### Node.js (>= 20)

```bash
git clone https://github.com/rafixbo/pulsebeacon.git
cd pulsebeacon
npm start          # no install step — zero dependencies
```

Open <http://localhost:3001> and create the first (admin) account.
Registration closes automatically afterwards.

## Configuration

| Environment variable | Default | Meaning |
| --- | --- | --- |
| `PORT` | `3001` | HTTP port |
| `DATA_FILE` | `data/pulsebeacon.json` (`/data/pulsebeacon.json` in Docker) | Where all state lives |
| `ALLOW_PRIVATE_TARGETS` | unset (blocked) | Set to `1` to monitor localhost/LAN/private targets. Leave off on internet-facing servers — it disables the SSRF guard |
| `ALLOW_REGISTRATION` | unset (closed) | Set to `1` to allow open sign-up; new users get the viewer role |

Put PulseBeacon behind HTTPS (Caddy, nginx, Traefik) before exposing it, and
run it somewhere independent of the services it monitors — a monitor on the
same box cannot tell you the box is down.

## REST API

Authenticate with a session cookie (browser) or
`Authorization: Bearer pb_...` (API token from Settings). Roles are enforced
per route: viewers read, editors write, admins manage users/backups/audit.

| Method & path | Role | Description |
| --- | --- | --- |
| `GET /api/health` | public | Liveness + setup state |
| `POST /api/auth/register` · `login` · `logout` | public | First user becomes admin; registration then closes |
| `GET /api/me` | viewer | Current user |
| `GET /api/overview` | viewer | Dashboard aggregate: counts, monitors + analytics, incidents |
| `GET/POST /api/monitors` | viewer/editor | List (with analytics) / create (heartbeat returns its ping token once) |
| `GET/PUT/DELETE /api/monitors/:id` | viewer/editor | Detail with checks + incidents / update / delete |
| `POST /api/monitors/:id/check` | editor | Run one check now |
| `POST /api/monitors/:id/rotate-heartbeat` | editor | Rotate a heartbeat ping token |
| `POST /api/heartbeat/:id/:token` | token | Heartbeat ping (GET also works) |
| `GET /api/incidents` | viewer | Incident list |
| `POST /api/incidents/:id/ack` · `/updates` · `/resolve` | editor | Acknowledge, post public update, resolve |
| `GET/POST/PUT/DELETE /api/maintenance[/:id]` | viewer/editor | Maintenance windows |
| `GET/POST/PUT/DELETE /api/status-pages[/:id]` | viewer/editor | Status page management |
| `GET /api/public/status/:slug` · `/rss` | public | Public status JSON / RSS feed |
| `GET/POST/DELETE /api/webhooks[/:id]`, `POST /api/webhooks/:id/test` | viewer/editor | Alert webhooks (secret shown once) + delivery log |
| `GET/POST/PUT/DELETE /api/users[/:id]` | admin | Team and roles |
| `GET/POST/DELETE /api/tokens[/:id]` | viewer | Your API tokens (secret shown once) |
| `GET /api/export` · `/api/export/monitors.csv` · `/api/export/checks.csv` | admin | Backup JSON / CSV exports |
| `POST /api/import` | admin | Restore a backup (replaces all data) |
| `GET /api/audit` | admin | Audit log |

Example:

```bash
curl -H "Authorization: Bearer pb_..." https://status.example.com/api/overview
curl -X POST -H "Authorization: Bearer pb_..." -H "content-type: application/json" \
  -d '{"name":"API","type":"http","target":"https://api.example.com/health","jsonPath":"status","jsonEquals":"ok"}' \
  https://status.example.com/api/monitors
```

## CLI

```bash
node bin/pulsebeacon.js list
node bin/pulsebeacon.js add --name "API" --type http --target https://api.example.com/health --interval 30
node bin/pulsebeacon.js add --name "Backup" --type heartbeat --period 86400
node bin/pulsebeacon.js check mon_xxx
node bin/pulsebeacon.js status
node bin/pulsebeacon.js export backup.json
node bin/pulsebeacon.js import backup.json
```

The CLI reads/writes the same `DATA_FILE` as the server.

## How it works

One Node process: scheduler sweep → checker (HTTP/TCP/DNS/TLS/heartbeat) →
confirmation thresholds → incidents → HMAC-signed webhooks, with atomic JSON
persistence. Full details in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md);
day-to-day usage in [docs/USER-GUIDE.md](docs/USER-GUIDE.md).

## Honest limits

- **Single node, one vantage point.** No multi-region confirmation in v1; if
  the PulseBeacon host or its network fails, checks reflect that.
- **JSON file storage** with capped history (20,000 checks) — built for up
  to a few hundred monitors, not a distributed database.
- **Alerts are webhooks** in v1 (chat bridges, n8n, PagerDuty-style relays,
  your own endpoint). Native email/Telegram/SMS senders are on the roadmap.
- Release tarballs are SHA256-checksummed but not code-signed.

## FAQ

**How is this different from Uptime Kuma?**
Roles instead of one shared login, a real management REST API + CLI instead
of Socket.IO-only automation, SLO error budgets, and zero runtime
dependencies. Kuma has far more notification integrations today — if you need
90+ native senders, use Kuma or bridge PulseBeacon webhooks.

**Can it monitor my LAN / homelab?**
Yes — set `ALLOW_PRIVATE_TARGETS=1`. It is off by default so an
internet-facing instance cannot be turned into an SSRF probe.

**Where is my data?**
One JSON file (`DATA_FILE`). Back it up with the export button, the CLI, or
`cp`. Nothing phones home; the only outbound traffic is your checks and
webhooks.

**Does the demo store anything?**
No. The GitHub Pages demo simulates data in your browser tab and forgets it
on reload.

**What happens if PulseBeacon itself goes down?**
Nothing alerts you — that is true of every single-node monitor. Run it on a
different host/provider than the things it watches, and consider a heartbeat
monitor in a second tool watching PulseBeacon.

## Roadmap

- Native alert channels (email, Telegram, Slack/Discord formatting)
- Multi-region check confirmation via lightweight agents
- Public status-page subscriptions (email) and custom domains/themes
- Prometheus metrics endpoint
- Optional SQLite storage driver for larger histories

## Development

```bash
npm test       # 82 tests, built-in Node test runner, no install needed
npm run lint   # syntax + secret scan + relative-asset-path check
npm start
```

See [CONTRIBUTING.md](CONTRIBUTING.md) and [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE) © 2026 Rafi (rafixbo)
