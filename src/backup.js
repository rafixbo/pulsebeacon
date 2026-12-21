"use strict";
const { escapeCsv } = require("./util");
const { COLLECTIONS } = require("./store");

function exportBackup(state) {
  const out = { app: "pulsebeacon", version: 1, exportedAt: new Date().toISOString() };
  for (const name of COLLECTIONS) out[name] = state[name];
  return out;
}
function validateBackup(data) {
  if (!data || typeof data !== "object") return "backup must be a JSON object";
  if (data.app !== "pulsebeacon") return "not a PulseBeacon backup (missing app marker)";
  for (const name of ["users", "monitors", "statusPages"]) {
    if (!Array.isArray(data[name])) return "backup is missing the " + name + " collection";
  }
  for (const user of data.users) if (!user.email || !user.passHash) return "backup contains a user without email/password hash";
  for (const monitor of data.monitors) if (!monitor.id || !monitor.name || !monitor.type) return "backup contains a malformed monitor";
  return null;
}
function monitorsCsv(state) {
  const rows = [["id", "name", "type", "target", "status", "interval_sec", "slo_target", "last_check_at", "last_error"]];
  for (const m of state.monitors) rows.push([m.id, m.name, m.type, m.target, m.status, m.intervalSec, m.sloTarget, m.lastCheckAt, m.lastError]);
  return rows.map((r) => r.map(escapeCsv).join(",")).join("\n") + "\n";
}
function checksCsv(state, limit = 5000) {
  const rows = [["id", "monitor_id", "at", "ok", "ms", "status_code", "error"]];
  for (const c of state.checks.slice(-limit)) rows.push([c.id, c.monitorId, c.at, c.ok, c.ms, c.statusCode, c.error]);
  return rows.map((r) => r.map(escapeCsv).join(",")).join("\n") + "\n";
}
module.exports = { exportBackup, validateBackup, monitorsCsv, checksCsv };
