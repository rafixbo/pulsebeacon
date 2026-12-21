"use strict";

function checksInWindow(checks, monitorId, windowMs, atMs) {
  const from = atMs - windowMs;
  return checks.filter((c) => c.monitorId === monitorId && Date.parse(c.at) >= from && Date.parse(c.at) <= atMs);
}
function uptimePct(checks) {
  if (!checks.length) return null;
  const ok = checks.filter((c) => c.ok).length;
  return Math.round((ok / checks.length) * 10000) / 100;
}
function percentile(values, p) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const rank = Math.ceil((p / 100) * sorted.length);
  return sorted[Math.min(sorted.length - 1, Math.max(0, rank - 1))];
}
function responseStats(checks) {
  const values = checks.filter((c) => c.ok && typeof c.ms === "number").map((c) => c.ms);
  if (!values.length) return { p50: null, p95: null, p99: null, avg: null, samples: 0 };
  return {
    p50: percentile(values, 50), p95: percentile(values, 95), p99: percentile(values, 99),
    avg: Math.round(values.reduce((a, b) => a + b, 0) / values.length), samples: values.length
  };
}
// Error budget: allowed downtime fraction is (100 - target)%. remainingPct is
// the share of that budget still unused in the window (can go negative).
function sloReport(checks, targetPct) {
  const target = targetPct == null ? 99.9 : targetPct;
  const actual = uptimePct(checks);
  if (actual === null) return { target, actual: null, met: null, errorBudgetRemainingPct: null, samples: 0 };
  const allowedDown = 100 - target;
  const actualDown = 100 - actual;
  const remaining = allowedDown === 0 ? (actualDown === 0 ? 100 : -100)
    : Math.round((1 - actualDown / allowedDown) * 1000) / 10;
  return { target, actual, met: actual >= target, errorBudgetRemainingPct: remaining, samples: checks.length };
}
function dailyBars(checks, monitorId, days, atMs) {
  const bars = [];
  const dayMs = 864e5;
  const startOfToday = new Date(atMs); startOfToday.setUTCHours(0, 0, 0, 0);
  for (let i = days - 1; i >= 0; i--) {
    const from = startOfToday.getTime() - i * dayMs;
    const dayChecks = checks.filter((c) => c.monitorId === monitorId && Date.parse(c.at) >= from && Date.parse(c.at) < from + dayMs);
    bars.push({ date: new Date(from).toISOString().slice(0, 10), uptime: uptimePct(dayChecks), checks: dayChecks.length });
  }
  return bars;
}
function mttrMinutes(incidents) {
  const resolved = incidents.filter((i) => i.endedAt);
  if (!resolved.length) return null;
  const total = resolved.reduce((sum, i) => sum + (Date.parse(i.endedAt) - Date.parse(i.startedAt)), 0);
  return Math.round(total / resolved.length / 60000);
}
function monitorAnalytics(state, monitor, atMs = Date.now()) {
  const windows = { "24h": 864e5, "7d": 7 * 864e5, "30d": 30 * 864e5, "90d": 90 * 864e5 };
  const uptime = {};
  for (const [label, ms] of Object.entries(windows)) uptime[label] = uptimePct(checksInWindow(state.checks, monitor.id, ms, atMs));
  const last30 = checksInWindow(state.checks, monitor.id, windows["30d"], atMs);
  const incidents = state.incidents.filter((i) => i.monitorId === monitor.id && Date.parse(i.startedAt) >= atMs - windows["30d"]);
  return {
    uptime,
    response: responseStats(last30),
    slo: sloReport(last30, monitor.sloTarget),
    incidents30d: incidents.length,
    mttrMinutes: mttrMinutes(incidents),
    bars90d: dailyBars(state.checks, monitor.id, 90, atMs),
    sparkline: state.checks.filter((c) => c.monitorId === monitor.id).slice(-48).map((c) => ({ at: c.at, ms: c.ms, ok: c.ok }))
  };
}
module.exports = { checksInWindow, uptimePct, percentile, responseStats, sloReport, dailyBars, mttrMinutes, monitorAnalytics };
