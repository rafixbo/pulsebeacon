"use strict";
const { id, nowIso } = require("./util");
const { runCheck } = require("./checker");
const { alertMonitor } = require("./alerts");

function activeMaintenance(state, monitorId, atMs = Date.now()) {
  return state.maintenance.find((m) => Date.parse(m.startsAt) <= atMs && Date.parse(m.endsAt) >= atMs &&
    (!m.monitorIds || m.monitorIds.length === 0 || m.monitorIds.includes(monitorId))) || null;
}
function openIncidentFor(state, monitorId) {
  return state.incidents.find((i) => i.monitorId === monitorId && i.status !== "resolved") || null;
}
function audit(state, actor, action, detail) {
  state.audit.push({ id: id("aud"), at: nowIso(), actor: actor || "system", action, detail: detail || "" });
  if (state.audit.length > 1000) state.audit = state.audit.slice(-1000);
}

// Applies one check result: records it, moves monitor status, opens/closes
// incidents after the confirmation threshold, suppresses during maintenance.
async function processResult(state, monitor, result, opts = {}) {
  const at = nowIso();
  const check = { id: id("chk"), monitorId: monitor.id, at, ok: !!result.ok,
    ms: result.ms == null ? null : Math.round(result.ms), statusCode: result.statusCode || null,
    error: result.error || null, detail: result.detail || null, certDays: result.certDays == null ? null : result.certDays };
  state.checks.push(check);
  monitor.lastCheckAt = at;
  monitor.lastError = result.ok ? null : (result.error || "check failed");
  const events = [];
  const maintenance = activeMaintenance(state, monitor.id);

  if (monitor.paused) { monitor.status = "paused"; return { check, events }; }
  if (maintenance) {
    monitor.status = "maintenance";
    monitor.consecutiveFails = 0;
    return { check, events, maintenance };
  }

  if (result.ok) {
    monitor.consecutiveFails = 0;
    const wasDown = monitor.status === "down";
    monitor.status = "up";
    const incident = openIncidentFor(state, monitor.id);
    if (incident) {
      incident.status = "resolved";
      incident.endedAt = at;
      incident.updates.push({ at, author: "PulseBeacon", body: "Monitor recovered. Incident resolved automatically." });
      events.push("monitor.up");
      if (!opts.skipAlerts) await alertMonitor(state, "monitor.up", monitor, incident, opts.alertOpts);
    } else if (wasDown) events.push("monitor.up");
  } else {
    monitor.consecutiveFails = (monitor.consecutiveFails || 0) + 1;
    const threshold = Math.max(1, monitor.confirmThreshold || 2);
    if (monitor.consecutiveFails >= threshold && monitor.status !== "down") {
      monitor.status = "down";
      let incident = openIncidentFor(state, monitor.id);
      if (!incident) {
        incident = { id: id("inc"), monitorId: monitor.id, title: monitor.name + " is down",
          status: "open", startedAt: at, endedAt: null, ackBy: null,
          updates: [{ at, author: "PulseBeacon", body: "Check failed " + monitor.consecutiveFails + " time(s) in a row. Last error: " + (result.error || "unknown") }] };
        state.incidents.push(incident);
      }
      events.push("monitor.down");
      if (!opts.skipAlerts) await alertMonitor(state, "monitor.down", monitor, incident, opts.alertOpts);
    } else if (monitor.status !== "down") {
      monitor.status = "pending";
    }
  }
  return { check, events };
}

async function checkMonitor(state, monitor, opts = {}) {
  const result = await runCheck(monitor, opts);
  return processResult(state, monitor, result, opts);
}

function dueMonitors(state, atMs = Date.now()) {
  return state.monitors.filter((m) => {
    if (m.paused) return false;
    if (m.type === "heartbeat") {
      // Sweep heartbeats at most once a minute so overdue pings raise incidents.
      return !m.lastCheckAt || atMs - Date.parse(m.lastCheckAt) >= 60000;
    }
    if (!m.lastCheckAt) return true;
    return atMs - Date.parse(m.lastCheckAt) >= (m.intervalSec || 60) * 1000;
  });
}

async function schedulerTick(state, opts = {}) {
  const due = dueMonitors(state, opts.atMs);
  const results = [];
  for (const monitor of due) {
    try { results.push({ monitorId: monitor.id, ...(await checkMonitor(state, monitor, opts)) }); }
    catch (e) { results.push({ monitorId: monitor.id, error: String(e && e.message || e) }); }
  }
  return results;
}
module.exports = { activeMaintenance, openIncidentFor, audit, processResult, checkMonitor, dueMonitors, schedulerTick };
