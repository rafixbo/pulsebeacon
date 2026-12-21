# PulseBeacon user guide

## First run

Start PulseBeacon (Docker or Node — see the README), open
`http://localhost:3001`, and create the first account. It becomes the
**admin**. Registration then closes automatically; admins add teammates from
**Settings → Team & roles** with one of three roles:

- **Admin** — everything, including users, backups, and the audit log.
- **Editor** — monitors, incidents, maintenance, status pages, webhooks.
- **Viewer** — read-only dashboard.

## Monitors

**Add monitor** (top right) supports five check types:

| Type | What it checks | Key options |
| --- | --- | --- |
| HTTP(S) | URL responds as expected | Expected status (0 = any 2xx/3xx), keyword present/absent, JSON path + expected value |
| TCP | Host:port accepts a connection | Port (databases, SSH, game servers…) |
| DNS | Record resolves, optionally containing a value | Record type A/AAAA/CNAME/MX/TXT/NS, expected value |
| TLS | Certificate is valid and not expiring soon | Port, alert threshold in days |
| Heartbeat | Your job pings PulseBeacon on schedule | Period + grace; ping URL shown once at creation |

Every monitor also has: check interval (minimum 10s), confirmation threshold
(failures in a row before an incident opens — 2 is a good default against
flapping), timeout, SLO target, tags, and pause.

**Private targets are blocked by default** (SSRF protection): monitors for
`localhost`, LAN IPs, or cloud metadata addresses will fail with a clear
error. If you intentionally monitor private services, start the server with
`ALLOW_PRIVATE_TARGETS=1`.

### Heartbeat example

```bash
# At the end of your cron job / backup script:
curl -fsS -X POST https://status.example.com/api/heartbeat/mon_xxx/YOUR_TOKEN
```

If no ping arrives within period + grace, an incident opens and webhooks
fire. Rotate the token from the monitor detail page if it leaks.

## Incidents

When a monitor crosses its failure threshold, an incident opens automatically
and `monitor.down` webhooks fire. From **Incidents** (or the dashboard) you
can **acknowledge** it, **post updates** (shown publicly on status pages),
and **resolve** it manually; recovery also resolves it automatically with a
timeline note. Durations feed the MTTR stat on each monitor.

## Maintenance windows

Schedule windows under **Maintenance** for deploys and upgrades. During a
window checks still run and are recorded, but incidents and alerts are
suppressed and the window is displayed on status pages. Leave all monitors
unchecked to cover everything.

## Status pages

Create public pages under **Status pages**: pick which monitors are visible,
choose a slug, and share `#/status/<slug>`. Each page also serves:

- JSON: `GET /api/public/status/<slug>`
- RSS: `GET /api/public/status/<slug>/rss`

Targets and internal errors are never exposed publicly — only names, status,
90-day uptime bars, maintenance, and incident timelines.

## Alerts (webhooks)

Add webhooks in **Settings**. PulseBeacon POSTs JSON on `monitor.down` /
`monitor.up` with headers `x-pulsebeacon-event` and
`x-pulsebeacon-signature: sha256=<hmac>`, where the HMAC is computed over the
raw body with your webhook secret (shown once). Verify it like this:

```js
const crypto = require("node:crypto");
function verify(secret, rawBody, signature) {
  const expected = "sha256=" + crypto.createHmac("sha256", secret).update(rawBody).digest("hex");
  return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(signature));
}
```

Deliveries retry up to 3 times and are logged in Settings. By default every
enabled webhook receives every alert; per-monitor routing is available via
the API (`webhookIds` on the monitor).

## API tokens and automation

Create tokens in **Settings → API tokens** and call the REST API with
`Authorization: Bearer pb_...`. Tokens inherit your role. See the README for
the full endpoint reference.

## Backup, restore, export

**Settings → Backup & export** (admin): download a full JSON backup, restore
one (replaces all data), or export monitors/checks as CSV. Backups contain
password hashes and webhook secrets — store them like secrets. The CLI does
the same: `pulsebeacon export backup.json` / `pulsebeacon import backup.json`.

## Reading the analytics

- **Uptime 24h/7d/30d/90d** — share of successful checks in each window.
- **p50/p95/p99** — response-time percentiles over successful checks (30d).
- **SLO & error budget** — with a 99.9% target you may be down 0.1% of the
  time; the bar shows how much of that budget remains this month. Negative
  means reliability work outranks new features.
- **90-day bars** — one bar per day: green ≥ 99.9%, amber ≥ 98%, red below.
