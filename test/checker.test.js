"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const net = require("node:net");
const { evaluateHttp, evaluateHeartbeat, runCheck } = require("../src/checker");
const { getJsonPath, slugify, escapeCsv, escapeXml } = require("../src/util");

test("http: expected status passes", () => {
  assert.equal(evaluateHttp({ expectedStatus: 200 }, { status: 200, body: "ok" }).ok, true);
});
test("http: wrong status fails with detail", () => {
  const r = evaluateHttp({ expectedStatus: 200 }, { status: 502, body: "" });
  assert.equal(r.ok, false); assert.match(r.error, /502/);
});
test("http: expectedStatus 0 accepts 2xx/3xx and rejects 5xx", () => {
  assert.equal(evaluateHttp({ expectedStatus: 0 }, { status: 301, body: "" }).ok, true);
  assert.equal(evaluateHttp({ expectedStatus: 0 }, { status: 500, body: "" }).ok, false);
});
test("http: keyword present required", () => {
  assert.equal(evaluateHttp({ expectedStatus: 200, keyword: "ready" }, { status: 200, body: "ready now" }).ok, true);
  assert.equal(evaluateHttp({ expectedStatus: 200, keyword: "ready" }, { status: 200, body: "booting" }).ok, false);
});
test("http: keyword absent mode", () => {
  const m = { expectedStatus: 200, keyword: "maintenance", keywordMode: "absent" };
  assert.equal(evaluateHttp(m, { status: 200, body: "all good" }).ok, true);
  assert.equal(evaluateHttp(m, { status: 200, body: "maintenance mode" }).ok, false);
});
test("http: JSON path equals", () => {
  const m = { expectedStatus: 200, jsonPath: "data.status", jsonEquals: "ok" };
  assert.equal(evaluateHttp(m, { status: 200, body: '{"data":{"status":"ok"}}' }).ok, true);
  assert.equal(evaluateHttp(m, { status: 200, body: '{"data":{"status":"degraded"}}' }).ok, false);
});
test("http: JSON path existence without equals", () => {
  const m = { expectedStatus: 200, jsonPath: "version" };
  assert.equal(evaluateHttp(m, { status: 200, body: '{"version":3}' }).ok, true);
  assert.equal(evaluateHttp(m, { status: 200, body: "{}" }).ok, false);
});
test("http: invalid JSON body fails cleanly", () => {
  const r = evaluateHttp({ expectedStatus: 200, jsonPath: "a" }, { status: 200, body: "<html>" });
  assert.equal(r.ok, false); assert.match(r.error, /not valid JSON/);
});
test("getJsonPath supports nesting and arrays", () => {
  const obj = { a: { b: [{ c: 42 }] } };
  assert.equal(getJsonPath(obj, "a.b[0].c"), 42);
  assert.equal(getJsonPath(obj, "$.a.b[0].c"), 42);
  assert.equal(getJsonPath(obj, "a.missing.deep"), undefined);
});
test("heartbeat: fresh ping is up", () => {
  const now = Date.now();
  const m = { periodSec: 3600, graceSec: 300, lastPingAt: new Date(now - 600e3).toISOString(), createdAt: new Date(now - 864e5).toISOString() };
  assert.equal(evaluateHeartbeat(m, now).ok, true);
});
test("heartbeat: ping inside grace is up, past grace is down", () => {
  const now = Date.now();
  const base = { periodSec: 3600, graceSec: 300, createdAt: new Date(now - 864e5).toISOString() };
  assert.equal(evaluateHeartbeat({ ...base, lastPingAt: new Date(now - 3800e3).toISOString() }, now).ok, true);
  const late = evaluateHeartbeat({ ...base, lastPingAt: new Date(now - 4000e3).toISOString() }, now);
  assert.equal(late.ok, false); assert.match(late.error, /heartbeat missed/);
});
test("heartbeat: never pinged waits during first period then fails", () => {
  const now = Date.now();
  const base = { periodSec: 3600, graceSec: 300, lastPingAt: null };
  assert.equal(evaluateHeartbeat({ ...base, createdAt: new Date(now - 600e3).toISOString() }, now).ok, true);
  assert.equal(evaluateHeartbeat({ ...base, createdAt: new Date(now - 7200e3).toISOString() }, now).ok, false);
});
test("runCheck: unknown type fails", async () => {
  const r = await runCheck({ type: "carrier-pigeon", target: "coop" });
  assert.equal(r.ok, false);
});
test("runCheck: http against a local server (private allowed)", async (t) => {
  const server = http.createServer((req, res) => { res.writeHead(200, { "content-type": "application/json" }); res.end('{"status":"ok"}'); });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  t.after(() => server.close());
  const port = server.address().port;
  const r = await runCheck({ type: "http", target: "http://127.0.0.1:" + port + "/health", expectedStatus: 200,
    jsonPath: "status", jsonEquals: "ok", timeoutMs: 5000 }, { allowPrivate: true });
  assert.equal(r.ok, true); assert.equal(r.statusCode, 200); assert.ok(r.ms >= 0);
});
test("runCheck: http to private target is blocked by default", async () => {
  const r = await runCheck({ type: "http", target: "http://127.0.0.1:9/", expectedStatus: 200, timeoutMs: 3000 }, { allowPrivate: false });
  assert.equal(r.ok, false); assert.match(r.error, /private/);
});
test("runCheck: tcp connect succeeds and refused port fails", async (t) => {
  const server = net.createServer(() => {});
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  t.after(() => server.close());
  const port = server.address().port;
  assert.equal((await runCheck({ type: "tcp", target: "127.0.0.1", port, timeoutMs: 3000 }, { allowPrivate: true })).ok, true);
  const refused = await runCheck({ type: "tcp", target: "127.0.0.1", port: 1, timeoutMs: 3000 }, { allowPrivate: true });
  assert.equal(refused.ok, false);
});
test("runCheck: dns expected-value mismatch fails with a DNS error", async () => {
  const mismatch = await runCheck({ type: "dns", target: "localhost", recordType: "A", expectedValue: "pulsebeacon-no-such-value" });
  assert.equal(mismatch.ok, false); assert.match(mismatch.error, /DNS/);
});
test("runCheck: dns lookup result is reported, never thrown", async () => {
  const r = await runCheck({ type: "dns", target: "localhost", recordType: "A" });
  assert.equal(typeof r.ok, "boolean");
  if (!r.ok) assert.match(r.error, /DNS/);
});
test("runCheck: tls to a closed port fails cleanly", async () => {
  const r = await runCheck({ type: "tls", target: "127.0.0.1", port: 1, timeoutMs: 3000 }, { allowPrivate: true });
  assert.equal(r.ok, false);
});
test("util: slugify, csv and xml escaping", () => {
  assert.equal(slugify("My Status Page!"), "my-status-page");
  assert.equal(escapeCsv('a,"b"'), '"a,""b"""');
  assert.equal(escapeXml('<a href="x">&</a>'), "&lt;a href=&quot;x&quot;&gt;&amp;&lt;/a&gt;");
});
