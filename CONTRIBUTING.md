# Contributing to PulseBeacon

Thanks for helping make self-hosted monitoring better.

## Ground rules

- **Zero runtime dependencies** is a feature. New code uses the Node.js
  standard library only; dev tooling must not become a runtime requirement.
- English only in code, comments, docs, and commit messages.
- Every behavior change ships with tests (`node --test`, no frameworks).
- Security-sensitive changes (auth, SSRF guard, webhook signing) need a
  clear explanation of the threat model in the PR description.

## Development

```bash
git clone https://github.com/rafixbo/pulsebeacon.git
cd pulsebeacon
npm test        # 82 tests, no install step needed
npm run lint    # syntax check + secret scan + relative-path check
npm start       # http://localhost:3001 (first run creates the admin)
```

To try the UI without a backend, open `public/index.html` through any static
server with `?demo=1`, or visit the live demo.

## Pull requests

1. Keep PRs focused: one feature or fix per PR.
2. Add or update tests; `npm test` and `npm run lint` must pass.
3. Update the README/docs when behavior or configuration changes.
4. Describe what you tested manually (dashboard flow, API call, CLI command).

## Reporting bugs

Include your PulseBeacon version, how you run it (Docker/Node), the monitor
type involved, and what you expected vs. what happened. Never paste tokens,
passwords, or webhook secrets into issues.
