"use strict";
/* PulseBeacon demo engine.
   When no backend answers (for example the GitHub Pages live demo), the same
   UI runs against this seeded in-browser dataset. Everything is simulated
   locally; nothing leaves the browser. */
(function () {
  let seed = 20261221;
  function rand() { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; }
  function pick(arr) { return arr[Math.floor(rand() * arr.length)]; }
  const now = Date.now();
  const iso = (ms) => new Date(ms).toISOString();
  let counter = 100;
  const nid = (p) => p + "_demo" + (++counter);

  function bars(baseUptime, badDays) {
    const out = [];
    for (let i = 89; i >= 0; i--) {
      const date = new Date(now - i * 864e5).toISOString().slice(0, 10);
      let uptime = Math.min(100, Math.max(baseUptime, 99.96) + (rand() - 0.35) * 0.05);
      if (badDays && badDays[i]) uptime = badDays[i];
      else if (rand() < 0.045) uptime = 97.5 + rand() * 2.2;
      out.push({ date, uptime: Math.round(uptime * 100) / 100, checks: 1440 });
    }
    return out;
  }
  function spark(base, spread, downTail) {
    const out = [];
    for (let i = 47; i >= 0; i--) {
      const down = downTail && i < 5;
      out.push({ at: iso(now - i * 1800e3), ms: down ? null : Math.round(base + Math.sin(i / 5) * spread + rand() * spread),
        ok: !down });
    }
    return out;
  }
  function analytics(baseUptime, baseMs, sloTarget, incidents30d, mttr, badDays, downTail) {
    const actual = baseUptime;
    const allowed = 100 - sloTarget;
    return {
      uptime: { "24h": downTail ? 96.42 : Math.min(100, baseUptime + 0.01), "7d": baseUptime,
        "30d": baseUptime, "90d": Math.round((baseUptime - 0.03) * 100) / 100 },
      response: { p50: Math.round(baseMs), p95: Math.round(baseMs * 2.1), p99: Math.round(baseMs * 3.4),
        avg: Math.round(baseMs * 1.18), samples: 43120 },
      slo: { target: sloTarget, actual, met: actual >= sloTarget,
        errorBudgetRemainingPct: Math.round((1 - (100 - actual) / allowed) * 1000) / 10, samples: 43120 },
      incidents30d, mttrMinutes: mttr,
      bars90d: bars(baseUptime, badDays), sparkline: spark(baseMs, baseMs * 0.35, downTail)
    };
  }
  function monitor(fields, analyticsData) {
    return Object.assign({
      intervalSec: 60, timeoutMs: 10000, confirmThreshold: 2, expectedStatus: 200, method: "GET",
      keyword: "", keywordMode: "present", jsonPath: "", jsonEquals: "", port: 443, recordType: "A",
      expectedValue: "", warnDays: 14, periodSec: 3600, graceSec: 300, sloTarget: 99.9,
      paused: false, tags: [], webhookIds: [], consecutiveFails: 0,
      lastCheckAt: iso(now - 38e3), lastPingAt: null, lastError: null,
      createdAt: iso(now - 120 * 864e5), createdBy: "demo@pulsebeacon.dev"
    }, fields, { analytics: analyticsData });
  }

  const monitors = [
    monitor({ id: "mon_api", name: "Production API", type: "http", target: "https://api.example.com/health",
      jsonPath: "status", jsonEquals: "ok", status: "up", tags: ["production", "api"] },
      analytics(99.98, 142, 99.95, 1, 18, { 63: 99.31 })),
    monitor({ id: "mon_web", name: "Marketing site", type: "http", target: "https://example.com",
      keyword: "Get started", status: "up", tags: ["production"] },
      analytics(99.99, 218, 99.9, 0, null, null)),
    monitor({ id: "mon_checkout", name: "Checkout service", type: "http", target: "https://checkout.example.com/health",
      status: "down", consecutiveFails: 42, lastError: "HTTP 502 (expected 200)", tags: ["production", "payments"] },
      analytics(98.74, 386, 99.9, 4, 47, { 2: 94.12, 21: 98.9, 48: 99.02 }, true)),
    monitor({ id: "mon_db", name: "Postgres primary", type: "tcp", target: "db.example.com", port: 5432,
      status: "up", tags: ["database"] },
      analytics(99.97, 9, 99.95, 1, 26, { 40: 99.44 })),
    monitor({ id: "mon_dns", name: "DNS records", type: "dns", target: "example.com", recordType: "A",
      expectedValue: "203.0.113.10", status: "up", tags: ["infra"] },
      analytics(100, 31, 99.9, 0, null, null)),
    monitor({ id: "mon_tls", name: "TLS certificate", type: "tls", target: "example.com", port: 443,
      warnDays: 21, status: "up", tags: ["infra", "security"] },
      analytics(99.99, 64, 99.9, 0, null, null)),
    monitor({ id: "mon_backup", name: "Nightly backup job", type: "heartbeat", target: "",
      periodSec: 86400, graceSec: 3600, status: "up", lastPingAt: iso(now - 5.2 * 3600e3), tags: ["jobs"] },
      analytics(99.92, 4, 99.5, 1, 63, { 12: 96.0 })),
    monitor({ id: "mon_docs", name: "Docs site", type: "http", target: "https://docs.example.com",
      status: "maintenance", tags: ["docs"] },
      analytics(99.95, 264, 99.5, 1, 22, null)),
    monitor({ id: "mon_blog", name: "Legacy blog", type: "http", target: "https://blog.example.com",
      status: "paused", paused: true, tags: ["legacy"] },
      analytics(99.61, 512, 99.0, 2, 91, { 30: 97.8 }))
  ];

  const incidents = [
    { id: "inc_checkout", monitorId: "mon_checkout", title: "Checkout service is down", status: "acknowledged",
      startedAt: iso(now - 42 * 60e3), endedAt: null, ackBy: "demo@pulsebeacon.dev",
      updates: [
        { at: iso(now - 42 * 60e3), author: "PulseBeacon", body: "Check failed 2 time(s) in a row. Last error: HTTP 502 (expected 200)" },
        { at: iso(now - 35 * 60e3), author: "Demo Admin", body: "Acknowledged. The payments provider is returning 502s; we are failing over to the secondary region." },
        { at: iso(now - 12 * 60e3), author: "Demo Admin", body: "Failover is in progress. New checkouts are queued safely, no orders are being lost." }
      ] },
    { id: "inc_api", monitorId: "mon_api", title: "Production API is down", status: "resolved",
      startedAt: iso(now - 3 * 864e5), endedAt: iso(now - 3 * 864e5 + 18 * 60e3), ackBy: "demo@pulsebeacon.dev",
      updates: [
        { at: iso(now - 3 * 864e5), author: "PulseBeacon", body: "Check failed 2 time(s) in a row. Last error: request timed out" },
        { at: iso(now - 3 * 864e5 + 18 * 60e3), author: "PulseBeacon", body: "Monitor recovered. Incident resolved automatically." }
      ] },
    { id: "inc_backup", monitorId: "mon_backup", title: "Nightly backup job is down", status: "resolved",
      startedAt: iso(now - 12 * 864e5), endedAt: iso(now - 12 * 864e5 + 63 * 60e3), ackBy: null,
      updates: [
        { at: iso(now - 12 * 864e5), author: "PulseBeacon", body: "Heartbeat missed: last ping 91800s ago (period 86400s + grace 3600s)" },
        { at: iso(now - 12 * 864e5 + 63 * 60e3), author: "PulseBeacon", body: "Monitor recovered. Incident resolved automatically." }
      ] }
  ];

  const maintenance = [
    { id: "mnt_docs", title: "Docs redesign deploy", startsAt: iso(now - 3600e3), endsAt: iso(now + 2 * 3600e3),
      note: "Publishing the new documentation theme. Alerts for the docs site are suppressed.", monitorIds: ["mon_docs"],
      createdAt: iso(now - 864e5), createdBy: "demo@pulsebeacon.dev" },
    { id: "mnt_db", title: "Postgres minor upgrade", startsAt: iso(now + 2 * 864e5), endsAt: iso(now + 2 * 864e5 + 3600e3),
      note: "Rolling upgrade to the latest patch release. Brief connection resets expected.", monitorIds: ["mon_db", "mon_api"],
      createdAt: iso(now - 2 * 864e5), createdBy: "demo@pulsebeacon.dev" }
  ];

  const statusPages = [
    { id: "stp_main", slug: "main", title: "Example Cloud status",
      description: "Live status for the Example Cloud platform. Subscribe via RSS for incident updates.",
      monitorIds: ["mon_api", "mon_web", "mon_checkout", "mon_docs", "mon_backup"], createdAt: iso(now - 90 * 864e5) }
  ];
  const webhooks = [
    { id: "whk_ops", name: "Ops chat bridge", url: "https://hooks.example.com/pulsebeacon", enabled: true, createdAt: iso(now - 60 * 864e5) },
    { id: "whk_pager", name: "Pager relay", url: "https://pager.example.com/incidents", enabled: true, createdAt: iso(now - 45 * 864e5) }
  ];
  const deliveries = [
    { id: "dlv_3", webhookId: "whk_ops", event: "monitor.down", attempt: 1, ok: true, statusCode: 200, error: null, ms: 184, at: iso(now - 42 * 60e3) },
    { id: "dlv_2", webhookId: "whk_pager", event: "monitor.down", attempt: 1, ok: true, statusCode: 202, error: null, ms: 231, at: iso(now - 42 * 60e3) },
    { id: "dlv_1", webhookId: "whk_ops", event: "monitor.up", attempt: 1, ok: true, statusCode: 200, error: null, ms: 156, at: iso(now - 3 * 864e5) }
  ];
  const users = [
    { id: "usr_demo", email: "demo@pulsebeacon.dev", name: "Demo Admin", role: "admin", createdAt: iso(now - 120 * 864e5) },
    { id: "usr_editor", email: "sam@example.com", name: "Sam Editor", role: "editor", createdAt: iso(now - 80 * 864e5) },
    { id: "usr_viewer", email: "lee@example.com", name: "Lee Viewer", role: "viewer", createdAt: iso(now - 30 * 864e5) }
  ];
  let tokens = [
    { id: "tok_ci", userId: "usr_demo", name: "CI deploy checks", prefix: "pb_demoCIx", createdAt: iso(now - 20 * 864e5), lastUsedAt: iso(now - 3600e3) }
  ];
  const audit = [
    { id: "aud_3", at: iso(now - 35 * 60e3), actor: "demo@pulsebeacon.dev", action: "incident.ack", detail: "Checkout service is down" },
    { id: "aud_2", at: iso(now - 864e5), actor: "demo@pulsebeacon.dev", action: "maintenance.create", detail: "Docs redesign deploy" },
    { id: "aud_1", at: iso(now - 20 * 864e5), actor: "demo@pulsebeacon.dev", action: "token.create", detail: "CI deploy checks" }
  ];

  function overview() {
    const active = monitors.filter((m) => !m.paused);
    return {
      overall: active.some((m) => m.status === "down") ? "outage"
        : active.some((m) => m.status === "pending") ? "degraded" : "operational",
      counts: { total: monitors.length, up: monitors.filter((m) => m.status === "up").length,
        down: monitors.filter((m) => m.status === "down").length,
        maintenance: monitors.filter((m) => m.status === "maintenance").length,
        paused: monitors.filter((m) => m.paused).length,
        openIncidents: incidents.filter((i) => i.status !== "resolved").length },
      monitors, incidents: [...incidents].sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt)),
      maintenance, statusPages
    };
  }
  function publicStatus(slug) {
    const page = statusPages.find((p) => p.slug === slug);
    if (!page) return null;
    const selected = page.monitorIds.map((id) => monitors.find((m) => m.id === id)).filter(Boolean);
    return {
      slug: page.slug, title: page.title, description: page.description,
      overall: selected.some((m) => m.status === "down") ? "outage" : "operational",
      generatedAt: new Date().toISOString(),
      monitors: selected.map((m) => ({ id: m.id, name: m.name, type: m.type, status: m.status,
        uptime90d: m.analytics.uptime["90d"], bars90d: m.analytics.bars90d,
        inMaintenance: m.status === "maintenance" })),
      maintenance: maintenance.filter((w) => Date.parse(w.endsAt) >= Date.now())
        .map((w) => ({ id: w.id, title: w.title, startsAt: w.startsAt, endsAt: w.endsAt, note: w.note })),
      incidents: incidents.filter((i) => page.monitorIds.includes(i.monitorId))
        .sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt))
    };
  }
  function checksFor(m) {
    const out = [];
    for (let i = 0; i < 30; i++) {
      const down = m.status === "down" && i < 12;
      out.push({ id: nid("chk"), monitorId: m.id, at: iso(now - i * 60e3), ok: !down,
        ms: down ? 5020 : Math.round(90 + rand() * 320), statusCode: m.type === "http" ? (down ? 502 : 200) : null,
        error: down ? "HTTP 502 (expected 200)" : null, detail: null, certDays: m.type === "tls" ? 64 : null });
    }
    return out;
  }

  async function api(method, path, body) {
    body = body || {};
    const parts = path.split("?")[0].split("/").filter(Boolean);
    const ok = (data, status) => ({ status: status || 200, data });
    const fail = (status, error) => ({ status, data: { error } });
    await new Promise((r) => setTimeout(r, 90)); // feel like a real request

    if (path === "/api/health") return ok({ ok: true, app: "pulsebeacon", version: "1.0.0", setupRequired: false, demo: true });
    if (path === "/api/me") return ok({ user: users[0] });
    if (path === "/api/overview") return ok(overview());
    if (parts[1] === "public" && parts[2] === "status") {
      const data = publicStatus(parts[3]);
      return data ? ok(data) : fail(404, "status page not found");
    }
    if (parts[1] === "monitors") {
      if (method === "GET" && !parts[2]) return ok({ monitors });
      if (method === "POST" && !parts[2]) {
        if (!body.name) return fail(400, "name is required");
        const created = monitor({ id: nid("mon"), name: body.name, type: body.type || "http",
          target: body.target || "", status: "pending", intervalSec: body.intervalSec || 60,
          port: body.port || 443, sloTarget: body.sloTarget || 99.9, paused: !!body.paused },
          analytics(100, 180, body.sloTarget || 99.9, 0, null, null));
        monitors.unshift(created);
        return ok({ monitor: created, heartbeatToken: created.type === "heartbeat" ? "demo-heartbeat-token-shown-once" : null }, 201);
      }
      const m = monitors.find((x) => x.id === parts[2]);
      if (!m) return fail(404, "monitor not found");
      if (method === "GET") return ok({ monitor: m, analytics: m.analytics, checks: checksFor(m),
        incidents: incidents.filter((i) => i.monitorId === m.id) });
      if (method === "PUT") { Object.assign(m, body); if (m.paused) m.status = "paused"; else if (m.status === "paused") m.status = "pending"; return ok({ monitor: m }); }
      if (method === "DELETE") { monitors.splice(monitors.indexOf(m), 1); return ok({ ok: true }); }
      if (method === "POST" && parts[3] === "check") {
        const wasDown = m.status === "down";
        m.lastCheckAt = new Date().toISOString();
        if (!wasDown) m.status = m.paused ? "paused" : "up";
        return ok({ check: { id: nid("chk"), monitorId: m.id, at: m.lastCheckAt, ok: !wasDown,
          ms: Math.round(80 + rand() * 240), statusCode: m.type === "http" ? (wasDown ? 502 : 200) : null,
          error: wasDown ? "HTTP 502 (expected 200)" : null }, status: m.status, events: [] });
      }
      if (method === "POST" && parts[3] === "rotate-heartbeat") return ok({ heartbeatToken: "demo-rotated-token-shown-once" });
    }
    if (parts[1] === "incidents") {
      if (method === "GET") return ok({ incidents: incidents.map((i) => Object.assign({}, i,
        { monitorName: (monitors.find((m) => m.id === i.monitorId) || {}).name || "(deleted monitor)" })) });
      const incident = incidents.find((i) => i.id === parts[2]);
      if (!incident) return fail(404, "incident not found");
      if (parts[3] === "ack") { incident.status = "acknowledged"; incident.ackBy = users[0].email;
        incident.updates.push({ at: new Date().toISOString(), author: users[0].name, body: "Acknowledged by " + users[0].name + "." }); }
      if (parts[3] === "updates") incident.updates.push({ at: new Date().toISOString(), author: users[0].name, body: String(body.body || "") });
      if (parts[3] === "resolve") { incident.status = "resolved"; incident.endedAt = new Date().toISOString();
        incident.updates.push({ at: incident.endedAt, author: users[0].name, body: body.body || "Resolved manually." }); }
      return ok({ incident });
    }
    if (parts[1] === "maintenance") {
      if (method === "GET") return ok({ maintenance });
      if (method === "POST") { const entry = Object.assign({ id: nid("mnt"), createdAt: new Date().toISOString() }, body);
        maintenance.unshift(entry); return ok({ maintenance: entry }, 201); }
      const entry = maintenance.find((w) => w.id === parts[2]);
      if (!entry) return fail(404, "maintenance window not found");
      if (method === "PUT") Object.assign(entry, body);
      if (method === "DELETE") maintenance.splice(maintenance.indexOf(entry), 1);
      return ok(method === "DELETE" ? { ok: true } : { maintenance: entry });
    }
    if (parts[1] === "status-pages") {
      if (method === "GET") return ok({ statusPages });
      if (method === "POST") {
        const slug = String(body.slug || body.title || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
        if (statusPages.some((p) => p.slug === slug)) return fail(409, "slug already in use");
        const entry = { id: nid("stp"), title: body.title, slug, description: body.description || "",
          monitorIds: body.monitorIds || [], createdAt: new Date().toISOString() };
        statusPages.unshift(entry); return ok({ statusPage: entry }, 201);
      }
      const entry = statusPages.find((p) => p.id === parts[2]);
      if (!entry) return fail(404, "status page not found");
      if (method === "PUT") Object.assign(entry, body);
      if (method === "DELETE") statusPages.splice(statusPages.indexOf(entry), 1);
      return ok(method === "DELETE" ? { ok: true } : { statusPage: entry });
    }
    if (parts[1] === "webhooks") {
      if (method === "GET") return ok({ webhooks, deliveries });
      if (method === "POST" && !parts[2]) {
        const entry = { id: nid("whk"), name: body.name || "Webhook", url: body.url, enabled: true, createdAt: new Date().toISOString() };
        webhooks.unshift(entry);
        return ok({ webhook: entry, secret: "whsec_demo_secret_shown_once" }, 201);
      }
      const entry = webhooks.find((w) => w.id === parts[2]);
      if (!entry) return fail(404, "webhook not found");
      if (method === "DELETE") { webhooks.splice(webhooks.indexOf(entry), 1); return ok({ ok: true }); }
      if (parts[3] === "test") {
        const record = { id: nid("dlv"), webhookId: entry.id, event: "test", attempt: 1, ok: true,
          statusCode: 200, error: null, ms: 142, at: new Date().toISOString() };
        deliveries.unshift(record); return ok({ delivery: record });
      }
    }
    if (parts[1] === "users") {
      if (method === "GET") return ok({ users });
      if (method === "POST") { const user = { id: nid("usr"), email: body.email, name: body.name || body.email,
        role: body.role || "viewer", createdAt: new Date().toISOString() }; users.push(user); return ok({ user }, 201); }
      const user = users.find((u) => u.id === parts[2]);
      if (!user) return fail(404, "user not found");
      if (method === "PUT") Object.assign(user, { role: body.role || user.role, name: body.name || user.name });
      if (method === "DELETE") users.splice(users.indexOf(user), 1);
      return ok(method === "DELETE" ? { ok: true } : { user });
    }
    if (parts[1] === "tokens") {
      if (method === "GET") return ok({ tokens });
      if (method === "POST") { const token = { id: nid("tok"), userId: users[0].id, name: body.name || "API token",
        prefix: "pb_demoNew", createdAt: new Date().toISOString(), lastUsedAt: null };
        tokens.unshift(token); return ok({ token, secret: "pb_demo_token_shown_once" }, 201); }
      if (method === "DELETE") { tokens = tokens.filter((t) => t.id !== parts[2]); return ok({ ok: true }); }
    }
    if (path === "/api/audit") return ok({ audit });
    if (path === "/api/export") return ok({ app: "pulsebeacon", version: 1, demo: true, monitors: monitors.length });
    if (path === "/api/import") return ok({ ok: true, monitors: monitors.length, users: users.length });
    if (parts[1] === "auth") return ok({ user: users[0] });
    return fail(404, "unknown API route");
  }

  window.PulseDemo = { api, user: users[0] };
})();
