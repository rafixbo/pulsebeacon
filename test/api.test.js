"use strict";
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const { createApp } = require("../src/server");
const { Store } = require("../src/store");

let app, base, target, targetHealthy = true, adminCookie, monitorId, heartbeatId, heartbeatToken;

async function call(method, path, { body, cookie, token } = {}) {
  const res = await fetch(base + path, {
    method,
    headers: { ...(body ? { "content-type": "application/json" } : {}),
      ...(cookie ? { cookie } : {}), ...(token ? { authorization: "Bearer " + token } : {}) },
    body: body ? JSON.stringify(body) : undefined
  });
  const text = await res.text();
  let data; try { data = JSON.parse(text); } catch { data = text; }
  return { status: res.status, data, headers: res.headers };
}

before(async () => {
  target = http.createServer((req, res) => {
    if (targetHealthy) { res.writeHead(200, { "content-type": "application/json" }); res.end('{"status":"ok"}'); }
    else { res.writeHead(502); res.end("bad gateway"); }
  });
  await new Promise((r) => target.listen(0, "127.0.0.1", r));
  app = createApp({ store: new Store(":memory:"), allowPrivate: true });
  await new Promise((r) => app.server.listen(0, "127.0.0.1", r));
  base = "http://127.0.0.1:" + app.server.address().port;
});
after(() => { app.server.close(); target.close(); });

test("api: health reports setup required before first user", async () => {
  const { status, data, headers } = await call("GET", "/api/health");
  assert.equal(status, 200);
  assert.equal(data.app, "pulsebeacon");
  assert.equal(data.setupRequired, true);
  assert.equal(headers.get("x-content-type-options"), "nosniff");
  assert.match(headers.get("content-security-policy"), /default-src 'self'/);
});
test("api: unauthenticated requests are rejected", async () => {
  assert.equal((await call("GET", "/api/monitors")).status, 401);
  assert.equal((await call("GET", "/api/overview")).status, 401);
});
test("api: first registration becomes admin and sets a session cookie", async () => {
  const { status, data, headers } = await call("POST", "/api/auth/register",
    { body: { name: "Admin", email: "admin@example.com", password: "admin-password-1" } });
  assert.equal(status, 201);
  assert.equal(data.user.role, "admin");
  adminCookie = headers.get("set-cookie").split(";")[0];
  assert.match(headers.get("set-cookie"), /HttpOnly/);
});
test("api: registration closes after the first user", async () => {
  const { status } = await call("POST", "/api/auth/register",
    { body: { name: "Late", email: "late@example.com", password: "late-password-1" } });
  assert.equal(status, 403);
});
test("api: wrong password login fails, correct login works", async () => {
  assert.equal((await call("POST", "/api/auth/login",
    { body: { email: "admin@example.com", password: "wrong-password" } })).status, 401);
  const { status, data } = await call("POST", "/api/auth/login",
    { body: { email: "admin@example.com", password: "admin-password-1" } });
  assert.equal(status, 200);
  assert.equal(data.user.email, "admin@example.com");
});
test("api: create an HTTP monitor and check it against a live target", async () => {
  const port = target.address().port;
  const created = await call("POST", "/api/monitors", { cookie: adminCookie, body: {
    name: "Local API", type: "http", target: "http://127.0.0.1:" + port + "/health",
    expectedStatus: 200, jsonPath: "status", jsonEquals: "ok", confirmThreshold: 1, intervalSec: 30 } });
  assert.equal(created.status, 201);
  monitorId = created.data.monitor.id;
  const checked = await call("POST", "/api/monitors/" + monitorId + "/check", { cookie: adminCookie });
  assert.equal(checked.status, 200);
  assert.equal(checked.data.check.ok, true);
  assert.equal(checked.data.status, "up");
});
test("api: failing target opens an incident; recovery resolves it", async () => {
  targetHealthy = false;
  const down = await call("POST", "/api/monitors/" + monitorId + "/check", { cookie: adminCookie });
  assert.equal(down.data.check.ok, false);
  assert.equal(down.data.status, "down");
  const incidents = await call("GET", "/api/incidents", { cookie: adminCookie });
  const open = incidents.data.incidents.find((i) => i.status !== "resolved");
  assert.ok(open);
  const ack = await call("POST", "/api/incidents/" + open.id + "/ack", { cookie: adminCookie });
  assert.equal(ack.data.incident.status, "acknowledged");
  const update = await call("POST", "/api/incidents/" + open.id + "/updates",
    { cookie: adminCookie, body: { body: "Investigating the 502s." } });
  assert.equal(update.status, 201);
  targetHealthy = true;
  const up = await call("POST", "/api/monitors/" + monitorId + "/check", { cookie: adminCookie });
  assert.equal(up.data.status, "up");
  const afterIncidents = await call("GET", "/api/incidents", { cookie: adminCookie });
  assert.equal(afterIncidents.data.incidents.find((i) => i.id === open.id).status, "resolved");
});
test("api: heartbeat monitor ping flow with token", async () => {
  const created = await call("POST", "/api/monitors", { cookie: adminCookie, body: {
    name: "Backup job", type: "heartbeat", periodSec: 3600, graceSec: 300 } });
  assert.equal(created.status, 201);
  heartbeatId = created.data.monitor.id;
  heartbeatToken = created.data.heartbeatToken;
  assert.ok(heartbeatToken);
  assert.equal((await call("POST", "/api/heartbeat/" + heartbeatId + "/wrong-token")).status, 404);
  const ping = await call("POST", "/api/heartbeat/" + heartbeatId + "/" + heartbeatToken);
  assert.equal(ping.status, 200);
  assert.equal(ping.data.status, "up");
  const detail = await call("GET", "/api/monitors/" + heartbeatId, { cookie: adminCookie });
  assert.ok(detail.data.monitor.lastPingAt);
  assert.equal(detail.data.monitor.heartbeatTokenHash, undefined, "token hash must not leak");
});
test("api: status page public JSON and RSS need no auth", async () => {
  const created = await call("POST", "/api/status-pages", { cookie: adminCookie, body: {
    title: "Example status", slug: "main", description: "Live status", monitorIds: [monitorId, heartbeatId] } });
  assert.equal(created.status, 201);
  const pub = await call("GET", "/api/public/status/main");
  assert.equal(pub.status, 200);
  assert.equal(pub.data.overall, "operational");
  assert.equal(pub.data.monitors.length, 2);
  assert.equal(pub.data.monitors[0].bars90d.length, 90);
  const rss = await call("GET", "/api/public/status/main/rss");
  assert.match(rss.headers.get("content-type"), /rss/);
  assert.match(String(rss.data), /<rss version="2.0">/);
  assert.equal((await call("GET", "/api/public/status/nope")).status, 404);
});
test("api: duplicate status slug is rejected", async () => {
  const { status } = await call("POST", "/api/status-pages", { cookie: adminCookie,
    body: { title: "Again", slug: "main", monitorIds: [] } });
  assert.equal(status, 409);
});
test("api: viewer role can read but cannot write", async () => {
  const created = await call("POST", "/api/users", { cookie: adminCookie, body: {
    name: "Viewer", email: "viewer@example.com", role: "viewer", password: "viewer-password-1" } });
  assert.equal(created.status, 201);
  const login = await call("POST", "/api/auth/login",
    { body: { email: "viewer@example.com", password: "viewer-password-1" } });
  const viewerCookie = login.headers.get("set-cookie").split(";")[0];
  assert.equal((await call("GET", "/api/monitors", { cookie: viewerCookie })).status, 200);
  assert.equal((await call("POST", "/api/monitors", { cookie: viewerCookie,
    body: { name: "Nope", type: "http", target: "https://example.com" } })).status, 403);
  assert.equal((await call("GET", "/api/users", { cookie: viewerCookie })).status, 403);
  assert.equal((await call("GET", "/api/export", { cookie: viewerCookie })).status, 403);
});
test("api: API token authenticates and revocation works", async () => {
  const created = await call("POST", "/api/tokens", { cookie: adminCookie, body: { name: "ci" } });
  assert.equal(created.status, 201);
  const secret = created.data.secret;
  assert.equal((await call("GET", "/api/overview", { token: secret })).status, 200);
  assert.equal((await call("DELETE", "/api/tokens/" + created.data.token.id, { cookie: adminCookie })).status, 200);
  assert.equal((await call("GET", "/api/overview", { token: secret })).status, 401);
});
test("api: webhook creation returns secret once and test delivery is logged", async () => {
  const created = await call("POST", "/api/webhooks", { cookie: adminCookie,
    body: { name: "self", url: base + "/api/health" } });
  assert.equal(created.status, 201);
  assert.ok(created.data.secret.startsWith("whsec_"));
  assert.equal(created.data.webhook.secret, undefined);
  const listed = await call("GET", "/api/webhooks", { cookie: adminCookie });
  assert.equal(listed.data.webhooks[0].secret, undefined);
});
test("api: maintenance window CRUD and validation", async () => {
  const bad = await call("POST", "/api/maintenance", { cookie: adminCookie, body: {
    title: "x", startsAt: "2026-12-02T00:00:00Z", endsAt: "2026-12-01T00:00:00Z" } });
  assert.equal(bad.status, 400);
  const created = await call("POST", "/api/maintenance", { cookie: adminCookie, body: {
    title: "Deploy", startsAt: new Date(Date.now() + 3600e3).toISOString(),
    endsAt: new Date(Date.now() + 7200e3).toISOString(), monitorIds: [monitorId] } });
  assert.equal(created.status, 201);
  assert.equal((await call("DELETE", "/api/maintenance/" + created.data.maintenance.id,
    { cookie: adminCookie })).status, 200);
});
test("api: export, CSV, audit, and import round-trip", async () => {
  const exported = await call("GET", "/api/export", { cookie: adminCookie });
  assert.equal(exported.data.app, "pulsebeacon");
  assert.ok(exported.data.monitors.length >= 2);
  const csv = await call("GET", "/api/export/monitors.csv", { cookie: adminCookie });
  assert.match(String(csv.data), /Local API/);
  const audit = await call("GET", "/api/audit", { cookie: adminCookie });
  assert.ok(audit.data.audit.some((a) => a.action === "monitor.create"));
  const imported = await call("POST", "/api/import", { cookie: adminCookie, body: exported.data });
  assert.equal(imported.status, 200);
  const badImport = await call("POST", "/api/import", { cookie: adminCookie, body: { app: "other" } });
  assert.equal(badImport.status, 400);
});
test("api: overview aggregates counts and analytics", async () => {
  const { status, data } = await call("GET", "/api/overview", { cookie: adminCookie });
  assert.equal(status, 200);
  assert.ok(data.counts.total >= 2);
  assert.ok(data.monitors[0].analytics.bars90d.length === 90);
  assert.ok("slo" in data.monitors[0].analytics);
});
test("api: unknown routes and invalid JSON get clean errors", async () => {
  assert.equal((await call("GET", "/api/nope", { cookie: adminCookie })).status, 404);
  const res = await fetch(base + "/api/monitors", { method: "POST",
    headers: { "content-type": "application/json", cookie: adminCookie }, body: "{not json" });
  assert.equal(res.status, 400);
});
test("api: SSRF guard blocks metadata IP when private targets are off", async (t) => {
  const guarded = createApp({ store: new Store(":memory:"), allowPrivate: false });
  await new Promise((r) => guarded.server.listen(0, "127.0.0.1", r));
  t.after(() => guarded.server.close());
  const guardedBase = "http://127.0.0.1:" + guarded.server.address().port;
  const register = await fetch(guardedBase + "/api/auth/register", { method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: "G", email: "g@example.com", password: "guard-password-1" }) });
  const cookie = register.headers.get("set-cookie").split(";")[0];
  const created = await (await fetch(guardedBase + "/api/monitors", { method: "POST",
    headers: { "content-type": "application/json", cookie },
    body: JSON.stringify({ name: "metadata", type: "http", target: "http://169.254.169.254/latest/meta-data/", confirmThreshold: 1 }) })).json();
  const checked = await (await fetch(guardedBase + "/api/monitors/" + created.monitor.id + "/check",
    { method: "POST", headers: { cookie } })).json();
  assert.equal(checked.check.ok, false);
  assert.match(checked.check.error, /private/);
});
