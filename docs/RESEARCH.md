# PulseBeacon — research and positioning

## The logic in one paragraph

Indie developers, students, and small teams either pay a SaaS monitor for
checks faster than five minutes, SSL/DNS/heartbeat monitors, login seats, and
status pages — or self-host an open-source monitor and give up roles and a
management API. PulseBeacon exists for the people in between: **one
zero-dependency container with roles, a REST API, heartbeat + SSL/DNS checks,
maintenance windows, SLO analytics, and beautiful public status pages, with no
monitor, interval, or seat caps, and data that stays on your own server.**

- **Problem:** knowing your site/API/job is down before your users tell you,
  and telling users what is happening without answering messages one by one.
- **Target users:** indie hackers, student builders, small product teams,
  homelab/self-hosting users, and agencies watching client sites.
- **Why now:** self-hosting keeps growing as SaaS per-monitor pricing adds
  up, and the most popular self-hosted option still has well-known gaps
  (below) that a focused, modern codebase can fill.

## Market signals (verified 2026-12-21)

GitHub figures below were read with `gh api` on 2026-12-21. They are a
snapshot, not a live claim.

| Project | Stars | Notes |
| --- | ---: | --- |
| [louislam/uptime-kuma](https://github.com/louislam/uptime-kuma) | 95,761 | 9,000 forks, 897 open issues, pushed 2026-12-21. The default self-hosted choice. |
| [upptime/upptime](https://github.com/upptime/upptime) | 17,240 | GitHub-Actions-based monitoring + status pages. |
| [cachethq/cachet](https://github.com/cachethq/cachet) | 15,275 | Status-page system (PHP/Laravel). |
| [TwiN/gatus](https://github.com/TwiN/gatus) | 13,185 | Config-as-code health dashboard (Go). |
| [bluewave-labs/Checkmate](https://github.com/bluewave-labs/Checkmate) | 11,185 | Uptime/infrastructure monitoring. |
| [healthchecks/healthchecks](https://github.com/healthchecks/healthchecks) | 10,631 | Cron/heartbeat monitoring specialist. |
| [openstatusHQ/openstatus](https://github.com/openstatusHQ/openstatus) | 9,327 | Open-source status pages + monitoring. |
| [statping-ng/statping-ng](https://github.com/statping-ng/statping-ng) | 1,993 | Stale: last pushed 2025-06-04. |

Demand is not in question: the leader alone has ~96k stars and ~900 open
issues, and several independent projects above 9k stars attack the same
problem from different angles (config-as-code, heartbeat-only, status-page
only, GitHub-native).

### Known gaps in the leader

Per the uptimepage.dev comparison (read 24 Nov 2026), Uptime Kuma has:

- **one shared login** — no per-user accounts or roles;
- **no management REST API** — automation goes through Socket.IO only;
- **RSS-only status-page subscribers**.

Those three gaps map directly to PulseBeacon features: admin/editor/viewer
roles, a documented REST API with hashed bearer tokens, and status pages with
JSON + RSS feeds.

### SaaS pricing pressure

UptimeRobot's official pricing page (checked via search 2026-12-21): the Free
plan includes 50 monitors at a 5-minute interval, 1 basic status page, 5
integrations, 3-month data retention, and no login seats. SSL/domain/DNS/API/
heartbeat monitors, maintenance windows, and 60-second checks start at the
paid Solo tier (~$12/month billed annually for 10 monitors). In other words,
the features small teams actually need — faster checks, certificate and
heartbeat monitoring, maintenance windows, seats — are exactly what the free
tier withholds. PulseBeacon includes all of them with no caps.

## What PulseBeacon deliberately does differently

1. **Zero runtime dependencies.** Node.js standard library only: one
   `docker run` or `npm start`, no database server, no build step. Auditing
   the whole codebase is realistic.
2. **Roles + REST API + CLI from day one**, instead of a single shared login.
3. **SLO error budgets**, not just uptime percentages: every monitor has a
   target and shows how much budget remains in the last 30 days.
4. **Security defaults:** SSRF guard blocks private/loopback/link-local
   targets unless explicitly allowed; passwords are scrypt-hashed; session
   and API tokens are stored hashed; webhook deliveries are HMAC-signed.
5. **A live demo that is the real UI.** The GitHub Pages demo runs the same
   frontend on a seeded in-browser engine, so people can judge the product
   before installing anything.

## Honest limits (v1)

- Single node, single vantage point: if the PulseBeacon server itself is
  down or its network is the problem, checks reflect that. There is no
  multi-region confirmation yet — run it somewhere independent of the things
  it monitors.
- Storage is one atomic JSON file: perfect for hundreds of monitors,
  not a distributed database. Check history is capped (20,000 records).
- Alerts are signed webhooks (chat bridges, n8n, PagerDuty-style relays,
  your own service). Native email/SMS/Telegram senders are roadmap items.
- Release artifacts are checksummed (SHA256) but not code-signed.

## Sources and verification status

- GitHub star/fork/issue counts: `gh api repos/<owner>/<repo>`, 2026-12-21.
- Uptime Kuma gaps: uptimepage.dev comparison page, read 24 Nov 2026.
- UptimeRobot plan limits/pricing: official pricing page, checked via
  search 2026-12-21.
- Reddit, Hacker News, and Product Hunt trend checks were **not** verified
  for this release and no quotes or numbers from them are claimed here.
