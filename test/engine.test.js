"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { Store, emptyState } = require("../src/store");
const engine = require("../src/engine");
const analytics = require("../src/analytics");
const { buildPublicStatus, statusRss, overallStatus } = require("../src/statuspage");
const { exportBackup, validateBackup, monitorsCsv, checksCsv } = require("../src/backup");
const { validateMonitorInput, validateStatusPageInput, validateMaintenanceInput } = require("../src/validate");
const alerts = require("../src/alerts");

function makeMonitor(state, fields) {
  const monitor = Object.assign({ id: "mon_1", name: "API", type: "http", target: "https://api.example.com",
    status: "pending", consecutiveFails: 0, confirmThreshold: 2, intervalSec: 60, paused: false,
    sloTarget: 99.9, webhookIds: [], createdAt: new Date().toISOString(), lastCheckAt: null, lastPingAt: null }, fields);
  state.monitors.push(monitor);
  return monitor;
}
const fail = { ok: false, ms: 900, error: "HTTP 502 (expected 200)", statusCode: 502 };
const pass = { ok: true, ms: 120, statusCode: 200 };

test("engine: first failure is pending, threshold failure opens an incident", async () => {
  const state = emptyState(); const m = makeMonitor(state);
  await engine.processResult(state, m, fail, { skipAlerts: true });
  assert.equal(m.status, "pending"); assert.equal(state.incidents.length, 0);
  const outcome = await engine.processResult(state, m, fail, { skipAlerts: true });
  assert.equal(m.status, "down"); assert.equal(state.incidents.length, 1);
  assert.deepEqual(outcome.events, ["monitor.down"]);
  assert.equal(state.incidents[0].status, "open");
});
test("engine: repeated failures do not duplicate the incident", async () => {
  const state = emptyState(); const m = makeMonitor(state);
  for (let i = 0; i < 5; i++) await engine.processResult(state, m, fail, { skipAlerts: true });
  assert.equal(state.incidents.length, 1);
});
test("engine: recovery resolves the incident and records a timeline update", async () => {
  const state = emptyState(); const m = makeMonitor(state);
  await engine.processResult(state, m, fail, { skipAlerts: true });
  await engine.processResult(state, m, fail, { skipAlerts: true });
  const outcome = await engine.processResult(state, m, pass, { skipAlerts: true });
  assert.equal(m.status, "up"); assert.equal(m.consecutiveFails, 0);
  assert.equal(state.incidents[0].status, "resolved");
  assert.ok(state.incidents[0].endedAt);
  assert.deepEqual(outcome.events, ["monitor.up"]);
  assert.match(state.incidents[0].updates.at(-1).body, /recovered/);
});
test("engine: maintenance suppresses incidents and alerts", async () => {
  const state = emptyState(); const m = makeMonitor(state);
  state.maintenance.push({ id: "mnt_1", title: "Deploy", monitorIds: ["mon_1"],
    startsAt: new Date(Date.now() - 60e3).toISOString(), endsAt: new Date(Date.now() + 3600e3).toISOString() });
  for (let i = 0; i < 4; i++) await engine.processResult(state, m, fail, { skipAlerts: true });
  assert.equal(m.status, "maintenance");
  assert.equal(state.incidents.length, 0);
  assert.equal(state.checks.length, 4, "checks are still recorded during maintenance");
});
test("engine: maintenance for all monitors applies when monitorIds is empty", () => {
  const state = emptyState(); makeMonitor(state);
  state.maintenance.push({ id: "mnt_1", title: "All", monitorIds: [],
    startsAt: new Date(Date.now() - 60e3).toISOString(), endsAt: new Date(Date.now() + 3600e3).toISOString() });
  assert.ok(engine.activeMaintenance(state, "mon_1"));
  assert.ok(engine.activeMaintenance(state, "anything"));
});
test("engine: paused monitors record checks but never go down", async () => {
  const state = emptyState(); const m = makeMonitor(state, { paused: true });
  await engine.processResult(state, m, fail, { skipAlerts: true });
  await engine.processResult(state, m, fail, { skipAlerts: true });
  assert.equal(m.status, "paused"); assert.equal(state.incidents.length, 0);
});
test("engine: dueMonitors respects interval, pause, and heartbeat sweep", () => {
  const state = emptyState();
  const now = Date.now();
  makeMonitor(state, { id: "a", lastCheckAt: new Date(now - 30e3).toISOString(), intervalSec: 60 });
  makeMonitor(state, { id: "b", lastCheckAt: new Date(now - 90e3).toISOString(), intervalSec: 60 });
  makeMonitor(state, { id: "c", paused: true, lastCheckAt: null });
  makeMonitor(state, { id: "d", type: "heartbeat", lastCheckAt: new Date(now - 30e3).toISOString() });
  makeMonitor(state, { id: "e", type: "heartbeat", lastCheckAt: new Date(now - 90e3).toISOString() });
  assert.deepEqual(engine.dueMonitors(state, now).map((m) => m.id).sort(), ["b", "e"]);
});
test("engine: schedulerTick opens an incident for an overdue heartbeat", async () => {
  const state = emptyState();
  makeMonitor(state, { type: "heartbeat", target: "", periodSec: 3600, graceSec: 60, confirmThreshold: 1,
    lastPingAt: new Date(Date.now() - 7200e3).toISOString(), createdAt: new Date(Date.now() - 864e5).toISOString() });
  await engine.schedulerTick(state, { skipAlerts: true });
  assert.equal(state.monitors[0].status, "down");
  assert.equal(state.incidents.length, 1);
});
test("analytics: uptime percentage math", () => {
  assert.equal(analytics.uptimePct([]), null);
  assert.equal(analytics.uptimePct([{ ok: true }, { ok: true }, { ok: false }, { ok: true }]), 75);
  assert.equal(analytics.uptimePct([{ ok: true }]), 100);
});
test("analytics: percentiles use nearest-rank", () => {
  const values = Array.from({ length: 100 }, (_, i) => i + 1);
  assert.equal(analytics.percentile(values, 50), 50);
  assert.equal(analytics.percentile(values, 95), 95);
  assert.equal(analytics.percentile(values, 99), 99);
  assert.equal(analytics.percentile([], 95), null);
});
test("analytics: response stats ignore failed checks", () => {
  const stats = analytics.responseStats([{ ok: true, ms: 100 }, { ok: true, ms: 300 }, { ok: false, ms: 9000 }]);
  assert.equal(stats.samples, 2); assert.equal(stats.avg, 200); assert.equal(stats.p95, 300);
});
test("analytics: SLO error budget remaining", () => {
  const checks = [...Array(999).fill({ ok: true }), { ok: false }];
  const report = analytics.sloReport(checks, 99.9);
  assert.equal(report.actual, 99.9); assert.equal(report.met, true);
  assert.equal(report.errorBudgetRemainingPct, 0);
  const blown = analytics.sloReport([...Array(98).fill({ ok: true }), { ok: false }, { ok: false }], 99.9);
  assert.equal(blown.met, false); assert.ok(blown.errorBudgetRemainingPct < 0);
  const healthy = analytics.sloReport(Array(100).fill({ ok: true }), 99.9);
  assert.equal(healthy.errorBudgetRemainingPct, 100);
});
test("analytics: daily bars cover 90 days with nulls for no data", () => {
  const state = emptyState(); const m = makeMonitor(state);
  state.checks.push({ id: "c1", monitorId: m.id, at: new Date().toISOString(), ok: true, ms: 10 });
  const bars = analytics.dailyBars(state.checks, m.id, 90, Date.now());
  assert.equal(bars.length, 90);
  assert.equal(bars.at(-1).uptime, 100);
  assert.equal(bars[0].uptime, null);
});
test("analytics: MTTR averages resolved incidents only", () => {
  const incidents = [
    { startedAt: "2026-12-01T00:00:00Z", endedAt: "2026-12-01T00:30:00Z" },
    { startedAt: "2026-12-02T00:00:00Z", endedAt: "2026-12-02T01:30:00Z" },
    { startedAt: "2026-12-03T00:00:00Z", endedAt: null }
  ];
  assert.equal(analytics.mttrMinutes(incidents), 60);
  assert.equal(analytics.mttrMinutes([]), null);
});
test("statuspage: overall status precedence", () => {
  assert.equal(overallStatus([]), "unknown");
  assert.equal(overallStatus([{ status: "up" }, { status: "down" }]), "outage");
  assert.equal(overallStatus([{ status: "up" }, { status: "pending" }]), "degraded");
  assert.equal(overallStatus([{ status: "maintenance" }]), "maintenance");
  assert.equal(overallStatus([{ status: "up" }, { status: "maintenance" }]), "operational");
});
test("statuspage: public view hides targets and includes bars", () => {
  const state = emptyState(); const m = makeMonitor(state, { status: "up" });
  state.checks.push({ id: "c1", monitorId: m.id, at: new Date().toISOString(), ok: true, ms: 10 });
  const page = { id: "stp_1", slug: "main", title: "Status", description: "", monitorIds: [m.id] };
  const pub = buildPublicStatus(state, page);
  assert.equal(pub.overall, "operational");
  assert.equal(pub.monitors[0].target, undefined);
  assert.equal(pub.monitors[0].bars90d.length, 90);
});
test("statuspage: RSS escapes XML in incident titles", () => {
  const state = emptyState(); const m = makeMonitor(state);
  state.incidents.push({ id: "inc_1", monitorId: m.id, title: "API <down> & out", status: "open",
    startedAt: new Date().toISOString(), endedAt: null, updates: [{ at: new Date().toISOString(), author: "x", body: "a & b" }] });
  const rss = statusRss(state, { slug: "main", title: "Status", description: "", monitorIds: [m.id] }, "https://status.example.com");
  assert.match(rss, /&lt;down&gt; &amp; out/);
  assert.match(rss, /<rss version="2.0">/);
});
test("backup: export validates and round-trips", () => {
  const state = emptyState(); makeMonitor(state);
  const backup = exportBackup(state);
  assert.equal(validateBackup(backup), null);
  assert.match(validateBackup({ app: "other" }), /not a PulseBeacon backup/);
  assert.match(validateBackup(null), /JSON object/);
  assert.match(validateBackup({ app: "pulsebeacon", users: [{ email: "x" }], monitors: [], statusPages: [] }), /password hash/);
});
test("backup: CSV exports escape commas and quotes", () => {
  const state = emptyState();
  makeMonitor(state, { name: 'API, "main"', status: "up" });
  state.checks.push({ id: "c1", monitorId: "mon_1", at: new Date().toISOString(), ok: false, ms: 5, statusCode: 500, error: "bad, very bad" });
  assert.match(monitorsCsv(state), /"API, ""main"""/);
  assert.match(checksCsv(state), /"bad, very bad"/);
});
test("validate: monitor input clamps numbers and rejects bad input", () => {
  const ok = validateMonitorInput({ name: "API", type: "http", target: "https://example.com", intervalSec: 1, sloTarget: 120 });
  assert.deepEqual(ok.errors, []);
  assert.equal(ok.monitor.intervalSec, 10);
  assert.equal(ok.monitor.sloTarget, 100);
  assert.ok(validateMonitorInput({ name: "", type: "http", target: "https://example.com" }).errors.length);
  assert.ok(validateMonitorInput({ name: "x", type: "nope", target: "y" }).errors.length);
  assert.ok(validateMonitorInput({ name: "x", type: "http", target: "ftp://example.com" }).errors.length);
  assert.deepEqual(validateMonitorInput({ name: "job", type: "heartbeat" }).errors, []);
});
test("validate: status page slug derivation and maintenance window order", () => {
  assert.equal(validateStatusPageInput({ title: "My Status!" }).page.slug, "my-status");
  assert.ok(validateStatusPageInput({ title: "" }).errors.length);
  const bad = validateMaintenanceInput({ title: "x", startsAt: "2026-12-02T00:00:00Z", endsAt: "2026-12-01T00:00:00Z" });
  assert.ok(bad.errors.some((e) => /after startsAt/.test(e)));
});
test("store: atomic save and reload from disk", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pulsebeacon-test-"));
  const file = path.join(dir, "data.json");
  const store = new Store(file);
  store.state.monitors.push({ id: "mon_x", name: "X" });
  store.save();
  const reloaded = new Store(file);
  assert.equal(reloaded.state.monitors[0].name, "X");
  assert.equal(fs.existsSync(file + ".tmp-" + process.pid), false);
  fs.rmSync(dir, { recursive: true, force: true });
});
test("alerts: delivery retries then records success", async () => {
  const state = emptyState();
  const webhook = { id: "whk_1", name: "ops", url: "https://hooks.example.com/x", secret: "whsec_1", enabled: true };
  let calls = 0;
  const fetchImpl = async (url, options) => {
    calls++;
    assert.ok(options.headers["x-pulsebeacon-signature"].startsWith("sha256="));
    return { status: calls < 3 ? 500 : 200 };
  };
  const record = await alerts.deliverWithRetry(state, webhook,
    alerts.buildPayload("monitor.down", { id: "m", name: "API", type: "http", target: "x", status: "down" }, null),
    { fetchImpl, noDelay: true });
  assert.equal(calls, 3);
  assert.equal(record.ok, true);
  assert.equal(state.deliveries.length, 3);
});
test("alerts: per-monitor webhook routing", async () => {
  const state = emptyState();
  state.webhooks.push(
    { id: "whk_a", name: "a", url: "https://a.example.com", secret: "s1", enabled: true },
    { id: "whk_b", name: "b", url: "https://b.example.com", secret: "s2", enabled: true },
    { id: "whk_c", name: "c", url: "https://c.example.com", secret: "s3", enabled: false });
  const seen = [];
  const fetchImpl = async (url) => { seen.push(url); return { status: 200 }; };
  await alerts.alertMonitor(state, "monitor.down",
    { id: "m", name: "API", type: "http", target: "x", status: "down", webhookIds: ["whk_b"] }, null,
    { fetchImpl, noDelay: true });
  assert.deepEqual(seen, ["https://b.example.com"]);
  seen.length = 0;
  await alerts.alertMonitor(state, "monitor.up",
    { id: "m", name: "API", type: "http", target: "x", status: "up", webhookIds: [] }, null,
    { fetchImpl, noDelay: true });
  assert.deepEqual(seen.sort(), ["https://a.example.com", "https://b.example.com"], "empty list means all enabled webhooks");
});
