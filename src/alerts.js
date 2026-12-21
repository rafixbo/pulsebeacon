"use strict";
const crypto = require("node:crypto");
const { id, nowIso } = require("./util");

function signPayload(secret, body) {
  return "sha256=" + crypto.createHmac("sha256", String(secret)).update(body).digest("hex");
}
function verifySignature(secret, body, signature) {
  const expected = signPayload(secret, body);
  const a = Buffer.from(expected), b = Buffer.from(String(signature || ""));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
function buildPayload(event, monitor, incident, extra) {
  return {
    event, // monitor.down | monitor.up | incident.acknowledged | maintenance.started | test
    at: nowIso(),
    monitor: monitor ? { id: monitor.id, name: monitor.name, type: monitor.type, target: monitor.target, status: monitor.status } : null,
    incident: incident ? { id: incident.id, title: incident.title, status: incident.status, startedAt: incident.startedAt, endedAt: incident.endedAt || null } : null,
    ...(extra || {})
  };
}
async function deliverOnce(webhook, payload, fetchImpl) {
  const body = JSON.stringify(payload);
  const started = Date.now();
  try {
    const res = await (fetchImpl || fetch)(webhook.url, {
      method: "POST",
      headers: { "content-type": "application/json", "x-pulsebeacon-event": payload.event,
        "x-pulsebeacon-signature": signPayload(webhook.secret, body), "user-agent": "PulseBeacon/1.0" },
      body, signal: AbortSignal.timeout(10000)
    });
    return { ok: res.status >= 200 && res.status < 300, statusCode: res.status, ms: Date.now() - started, error: res.status >= 300 ? "HTTP " + res.status : null };
  } catch (e) {
    return { ok: false, statusCode: null, ms: Date.now() - started, error: String(e && e.message || e) };
  }
}
async function deliverWithRetry(state, webhook, payload, opts = {}) {
  const attempts = opts.attempts || 3;
  let result;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    result = await deliverOnce(webhook, payload, opts.fetchImpl);
    const record = { id: id("dlv"), webhookId: webhook.id, event: payload.event, attempt,
      ok: result.ok, statusCode: result.statusCode, error: result.error, ms: result.ms, at: nowIso() };
    state.deliveries.push(record);
    if (result.ok) return record;
    if (attempt < attempts && !opts.noDelay) await new Promise((r) => setTimeout(r, attempt * 1000));
  }
  return state.deliveries[state.deliveries.length - 1];
}
async function alertMonitor(state, event, monitor, incident, opts = {}) {
  const ids = monitor && Array.isArray(monitor.webhookIds) && monitor.webhookIds.length ? monitor.webhookIds : null;
  const targets = state.webhooks.filter((w) => w.enabled !== false && (!ids || ids.includes(w.id)));
  const payload = buildPayload(event, monitor, incident, opts.extra);
  const results = [];
  for (const webhook of targets) results.push(await deliverWithRetry(state, webhook, payload, opts));
  return results;
}
function publicWebhook(webhook) {
  return { id: webhook.id, name: webhook.name, url: webhook.url, enabled: webhook.enabled !== false, createdAt: webhook.createdAt };
}
module.exports = { signPayload, verifySignature, buildPayload, deliverOnce, deliverWithRetry, alertMonitor, publicWebhook };
