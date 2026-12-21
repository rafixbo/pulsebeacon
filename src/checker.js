"use strict";
const net = require("node:net");
const tls = require("node:tls");
const dns = require("node:dns").promises;
const { assertTargetAllowed } = require("./ssrf");
const { getJsonPath } = require("./util");

const TYPES = ["http", "tcp", "dns", "tls", "heartbeat"];

function evaluateHttp(monitor, { status, body }) {
  const expected = monitor.expectedStatus == null ? 200 : monitor.expectedStatus;
  if (expected === 0) {
    if (status < 200 || status >= 400) return { ok: false, error: "HTTP " + status + " (expected 2xx/3xx)" };
  } else if (status !== expected) {
    return { ok: false, error: "HTTP " + status + " (expected " + expected + ")" };
  }
  if (monitor.keyword) {
    const found = String(body || "").includes(monitor.keyword);
    if (monitor.keywordMode === "absent" && found) return { ok: false, error: "keyword present but must be absent: " + monitor.keyword };
    if (monitor.keywordMode !== "absent" && !found) return { ok: false, error: "keyword not found: " + monitor.keyword };
  }
  if (monitor.jsonPath) {
    let parsed;
    try { parsed = JSON.parse(body); } catch { return { ok: false, error: "response is not valid JSON" }; }
    const value = getJsonPath(parsed, monitor.jsonPath);
    if (monitor.jsonEquals !== undefined && monitor.jsonEquals !== "" && String(value) !== String(monitor.jsonEquals)) {
      return { ok: false, error: "JSON " + monitor.jsonPath + " = " + JSON.stringify(value) + " (expected " + monitor.jsonEquals + ")" };
    }
    if ((monitor.jsonEquals === undefined || monitor.jsonEquals === "") && value === undefined) {
      return { ok: false, error: "JSON path not found: " + monitor.jsonPath };
    }
  }
  return { ok: true };
}

function hostnameOf(monitor) {
  if (monitor.type === "http") { try { return new URL(monitor.target).hostname; } catch { return ""; } }
  return String(monitor.target || "").trim();
}

async function checkHttp(monitor, opts) {
  let url;
  try { url = new URL(monitor.target); } catch { return { ok: false, error: "invalid URL" }; }
  if (!["http:", "https:"].includes(url.protocol)) return { ok: false, error: "only http/https URLs are supported" };
  await assertTargetAllowed(url.hostname, opts.allowPrivate);
  const started = Date.now();
  const res = await fetch(url, {
    method: monitor.method === "HEAD" ? "HEAD" : "GET",
    redirect: "follow",
    signal: AbortSignal.timeout(monitor.timeoutMs || 10000),
    headers: { "user-agent": "PulseBeacon/1.0 (+https://github.com/rafixbo/pulsebeacon)" }
  });
  const body = monitor.method === "HEAD" ? "" : (await res.text()).slice(0, 512 * 1024);
  const verdict = evaluateHttp(monitor, { status: res.status, body });
  return { ...verdict, ms: Date.now() - started, statusCode: res.status };
}

function checkTcp(monitor, opts) {
  return new Promise(async (resolve) => {
    try { await assertTargetAllowed(hostnameOf(monitor), opts.allowPrivate); }
    catch (e) { return resolve({ ok: false, error: e.message }); }
    const started = Date.now();
    const socket = net.connect({ host: hostnameOf(monitor), port: monitor.port || 80 });
    const done = (result) => { socket.destroy(); resolve(result); };
    socket.setTimeout(monitor.timeoutMs || 10000, () => done({ ok: false, error: "TCP connect timed out", ms: Date.now() - started }));
    socket.once("connect", () => done({ ok: true, ms: Date.now() - started }));
    socket.once("error", (e) => done({ ok: false, error: "TCP " + (e.code || e.message), ms: Date.now() - started }));
  });
}

async function checkDns(monitor) {
  const recordType = (monitor.recordType || "A").toUpperCase();
  const started = Date.now();
  let records;
  try { records = await dns.resolve(hostnameOf(monitor), recordType); }
  catch (e) { return { ok: false, error: "DNS " + recordType + " lookup failed: " + (e.code || e.message), ms: Date.now() - started }; }
  const flat = records.map((r) => (typeof r === "string" ? r : JSON.stringify(r))).join(", ");
  if (monitor.expectedValue && !flat.toLowerCase().includes(String(monitor.expectedValue).toLowerCase())) {
    return { ok: false, error: "DNS " + recordType + " = " + flat + " (expected to contain " + monitor.expectedValue + ")", ms: Date.now() - started };
  }
  return { ok: true, ms: Date.now() - started, detail: flat.slice(0, 200) };
}

function checkTls(monitor, opts) {
  return new Promise(async (resolve) => {
    const host = hostnameOf(monitor);
    try { await assertTargetAllowed(host, opts.allowPrivate); }
    catch (e) { return resolve({ ok: false, error: e.message }); }
    const started = Date.now();
    const socket = tls.connect({ host, port: monitor.port || 443, servername: host, timeout: monitor.timeoutMs || 10000 }, () => {
      const cert = socket.getPeerCertificate();
      const ms = Date.now() - started;
      socket.end();
      if (!cert || !cert.valid_to) return resolve({ ok: false, error: "no certificate presented", ms });
      const days = Math.floor((Date.parse(cert.valid_to) - Date.now()) / 864e5);
      const warnDays = monitor.warnDays == null ? 14 : monitor.warnDays;
      if (days < 0) return resolve({ ok: false, error: "certificate expired " + Math.abs(days) + " day(s) ago", ms, certDays: days });
      if (days < warnDays) return resolve({ ok: false, error: "certificate expires in " + days + " day(s) (threshold " + warnDays + ")", ms, certDays: days });
      resolve({ ok: true, ms, certDays: days, detail: "expires in " + days + " day(s)" });
    });
    socket.once("timeout", () => { socket.destroy(); resolve({ ok: false, error: "TLS connect timed out" }); });
    socket.once("error", (e) => resolve({ ok: false, error: "TLS " + (e.code || e.message), ms: Date.now() - started }));
  });
}

function evaluateHeartbeat(monitor, atMs) {
  const period = (monitor.periodSec || 3600) * 1000;
  const grace = (monitor.graceSec || 300) * 1000;
  if (!monitor.lastPingAt) {
    const created = Date.parse(monitor.createdAt || 0);
    if (atMs - created <= period + grace) return { ok: true, detail: "waiting for first ping" };
    return { ok: false, error: "no heartbeat ping received yet" };
  }
  const age = atMs - Date.parse(monitor.lastPingAt);
  if (age <= period + grace) return { ok: true, detail: "last ping " + Math.round(age / 1000) + "s ago" };
  return { ok: false, error: "heartbeat missed: last ping " + Math.round(age / 1000) + "s ago (period " + monitor.periodSec + "s + grace " + monitor.graceSec + "s)" };
}

async function runCheck(monitor, opts = {}) {
  const started = Date.now();
  try {
    let result;
    if (monitor.type === "http") result = await checkHttp(monitor, opts);
    else if (monitor.type === "tcp") result = await checkTcp(monitor, opts);
    else if (monitor.type === "dns") result = await checkDns(monitor);
    else if (monitor.type === "tls") result = await checkTls(monitor, opts);
    else if (monitor.type === "heartbeat") result = evaluateHeartbeat(monitor, Date.now());
    else result = { ok: false, error: "unknown monitor type: " + monitor.type };
    if (result.ms == null) result.ms = Date.now() - started;
    return result;
  } catch (e) {
    const name = e && e.name === "TimeoutError" ? "request timed out" : (e && (e.cause && e.cause.code || e.message)) || "check failed";
    return { ok: false, error: String(name), ms: Date.now() - started };
  }
}
module.exports = { TYPES, evaluateHttp, evaluateHeartbeat, runCheck, hostnameOf };
