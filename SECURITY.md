# Security policy

## Reporting a vulnerability

Please report security issues privately via GitHub Security Advisories on
this repository (Security tab → Report a vulnerability) rather than a public
issue. Include reproduction steps and the affected version. You should get an
acknowledgement within a few days.

## Security model (summary)

- Passwords are hashed with scrypt and per-user salts; session and API
  tokens are random values stored only as SHA-256 hashes.
- Roles (admin/editor/viewer) are enforced server-side on every API route.
- Outbound checks pass an SSRF guard that blocks private, loopback,
  link-local, CGNAT, and benchmarking targets — including hostnames that
  resolve to them — unless the operator sets `ALLOW_PRIVATE_TARGETS=1`.
- Webhook deliveries are HMAC-SHA256 signed; secrets are shown once and
  never returned by the API afterwards.
- Rate limits protect auth, heartbeat, and API routes; every response
  carries CSP, `nosniff`, and frame-denial headers.
- Backups contain password hashes and webhook secrets. Treat backup files
  and the data directory as secrets, and put PulseBeacon behind HTTPS
  (reverse proxy) before exposing it to the internet.

## Supported versions

The latest release receives security fixes. PulseBeacon is a single-node
self-hosted tool: operators are responsible for host, TLS, and backup
security.
