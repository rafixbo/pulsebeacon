"use strict";
/* PulseBeacon dashboard: one UI for the self-hosted server and the
   in-browser live demo (see demo.js). Relative paths only, so the same
   files work at a domain root and under a GitHub Pages project path. */
const $app = document.getElementById("app");
const state = { mode: "live", user: null, overview: null, search: "", setupRequired: false, refreshTimer: null };

const ICONS = {
  dashboard: '<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>',
  monitor: '<path d="M3 12h4l2.5-6 4 12 2.5-6H21"/>',
  alert: '<path d="M12 3 2.5 20h19L12 3z"/><path d="M12 10v4"/><circle cx="12" cy="17.2" r=".6" fill="currentColor"/>',
  wrench: '<path d="M14.7 6.3a4.5 4.5 0 0 0-6 6L3 18l3 3 5.7-5.7a4.5 4.5 0 0 0 6-6L14 13l-3-3 3.7-3.7z"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.6 3.8 5.7 3.8 9S14.5 18.4 12 21c-2.5-2.6-3.8-5.7-3.8-9S9.5 5.6 12 3z"/>',
  settings: '<circle cx="12" cy="12" r="3.2"/><path d="M12 2.8v3M12 18.2v3M2.8 12h3M18.2 12h3M5.5 5.5l2.1 2.1M16.4 16.4l2.1 2.1M18.5 5.5l-2.1 2.1M7.6 16.4l-2.1 2.1"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.8-3.8"/>',
  moon: '<path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.6 4.6l1.8 1.8M17.6 17.6l1.8 1.8M19.4 4.6l-1.8 1.8M6.4 17.6l-1.8 1.8"/>',
  check: '<path d="m4.5 12.5 5 5 10-11"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  pause: '<path d="M9 5v14M15 5v14"/>',
  play: '<path d="M7 4.5v15l13-7.5-13-7.5z"/>',
  edit: '<path d="M16.5 4.5 19.5 7.5 8 19H5v-3L16.5 4.5z"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/>',
  refresh: '<path d="M20 12a8 8 0 1 1-2.3-5.6M20 3v5h-5"/>',
  key: '<circle cx="8" cy="15" r="4.5"/><path d="m11.2 11.8 8.3-8.3M16 7l3 3M13.5 9.5l2.5 2.5"/>',
  link: '<path d="M10 14a5 5 0 0 0 7.1 0l2.4-2.4a5 5 0 0 0-7.1-7.1L11 5.9M14 10a5 5 0 0 0-7.1 0L4.5 12.4a5 5 0 0 0 7.1 7.1L13 18.1"/>',
  download: '<path d="M12 4v11M7 11l5 5 5-5M4 20h16"/>',
  upload: '<path d="M12 15V4M7 8l5-5 5 5M4 20h16"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>',
  shield: '<path d="M12 3l7 3v6c0 4.5-3 7.7-7 9-4-1.3-7-4.5-7-9V6l7-3z"/><path d="m9 12 2 2 4-4.5"/>',
  heart: '<path d="M12 20.5S3.5 15.4 3.5 9.3A4.8 4.8 0 0 1 12 6a4.8 4.8 0 0 1 8.5 3.3c0 6.1-8.5 11.2-8.5 11.2z"/><path d="M6 12h3l1.5-3 2.5 6 1.5-3H18"/>',
  logout: '<path d="M9 21H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3M16 17l5-5-5-5M21 12H9"/>',
  rss: '<path d="M5 11a8 8 0 0 1 8 8M5 4a15 15 0 0 1 15 15"/><circle cx="6" cy="18" r="1.4" fill="currentColor"/>',
  zap: '<path d="M13 2 4.5 13.5H11L9.5 22 19 10h-6.5L13 2z"/>'
};
function icon(name) {
  return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICONS[name] || "") + "</svg>";
}
function esc(value) {
  return String(value == null ? "" : value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
function fmtDate(iso) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}
function ago(iso) {
  if (!iso) return "never";
  const sec = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 1000));
  if (sec < 60) return sec + "s ago";
  if (sec < 3600) return Math.round(sec / 60) + "m ago";
  if (sec < 86400) return Math.round(sec / 3600) + "h ago";
  return Math.round(sec / 86400) + "d ago";
}
function pct(value) { return value == null ? "—" : Number(value).toFixed(2) + "%"; }
function toast(message, isError) {
  const el = document.createElement("div");
  el.className = "toast" + (isError ? " error" : "");
  el.textContent = message;
  document.getElementById("toast-root").appendChild(el);
  setTimeout(() => el.remove(), isError ? 7000 : 4200);
}
async function api(method, path, body) {
  if (state.mode === "demo") {
    const result = await window.PulseDemo.api(method, path, body);
    if (result.status >= 400) throw new Error(result.data.error || "request failed");
    return result.data;
  }
  const res = await fetch(path.replace(/^\//, ""), {
    method, credentials: "same-origin",
    headers: body ? { "content-type": "application/json" } : {},
    body: body ? JSON.stringify(body) : undefined
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || ("request failed (" + res.status + ")"));
  return data;
}
function canEdit() { return state.user && (state.user.role === "editor" || state.user.role === "admin"); }
function isAdmin() { return state.user && state.user.role === "admin"; }

/* ---------------- shared fragments ---------------- */
function pill(status, label) { return '<span class="pill ' + esc(status) + '">' + esc(label || status) + "</span>"; }
function barsHtml(bars) {
  if (!bars || !bars.length) return '<div class="muted small">No history yet</div>';
  const cells = bars.map((b) => {
    const cls = b.uptime == null ? "none" : b.uptime >= 99.9 ? "" : b.uptime >= 98 ? "partial" : "bad";
    const label = b.date + ": " + (b.uptime == null ? "no data" : b.uptime.toFixed(2) + "% uptime");
    return '<i class="' + cls + '" title="' + esc(label) + '"></i>';
  }).join("");
  return '<div class="bars-wrap"><div class="bars" role="img" aria-label="90 day uptime history">' + cells +
    '</div><div class="bars-label"><span>90 days ago</span><span>today</span></div></div>';
}
function sparkSvg(points, width, height) {
  const w = width || 120, h = height || 36;
  const values = (points || []).filter((p) => p.ok && p.ms != null).map((p) => p.ms);
  if (values.length < 2) return '<span class="muted small">no data</span>';
  const max = Math.max(...values) * 1.15, min = Math.min(...values) * 0.7;
  const coords = points.map((p, i) => {
    const x = (i / (points.length - 1)) * (w - 4) + 2;
    const y = p.ok && p.ms != null ? h - 3 - ((p.ms - min) / (max - min || 1)) * (h - 8) : h - 3;
    return x.toFixed(1) + "," + y.toFixed(1);
  }).join(" ");
  return '<svg class="spark" viewBox="0 0 ' + w + " " + h + '" role="img" aria-label="Response time trend">' +
    '<polyline points="' + coords + '" fill="none" stroke="var(--teal)" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/></svg>';
}
function chartSvg(points) {
  const w = 860, h = 220, pad = 34;
  const values = (points || []).filter((p) => p.ok && p.ms != null).map((p) => p.ms);
  if (values.length < 2) return '<div class="empty">' + icon("monitor") + "<h3>No response data yet</h3><p>Run a check to start the chart.</p></div>";
  const max = Math.ceil(Math.max(...values) * 1.2);
  const coords = points.map((p, i) => {
    const x = pad + (i / (points.length - 1)) * (w - pad * 2);
    const y = p.ok && p.ms != null ? h - 28 - (p.ms / max) * (h - 56) : h - 28;
    return [x, y, p];
  });
  const line = coords.map((c) => c[0].toFixed(1) + "," + c[1].toFixed(1)).join(" ");
  const area = pad + "," + (h - 28) + " " + line + " " + (w - pad) + "," + (h - 28);
  const dots = coords.filter((c) => !c[2].ok).map((c) =>
    '<circle cx="' + c[0] + '" cy="' + (h - 28) + '" r="4" fill="var(--down)"><title>failed check</title></circle>').join("");
  return '<svg viewBox="0 0 ' + w + " " + h + '" style="width:100%;height:auto" role="img" aria-label="Response time chart">' +
    '<line x1="' + pad + '" y1="' + (h - 28) + '" x2="' + (w - pad) + '" y2="' + (h - 28) + '" stroke="var(--border)"/>' +
    '<text x="2" y="18" fill="var(--faint)" font-size="12">' + max + ' ms</text>' +
    '<polygon points="' + area + '" fill="var(--accent)" opacity="0.14"/>' +
    '<polyline points="' + line + '" fill="none" stroke="var(--accent)" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"/>' + dots + "</svg>";
}
function monitorRow(m) {
  const a = m.analytics || {};
  return '<article class="monitor-row">' +
    '<div><div class="monitor-name"><a href="#/monitor/' + m.id + '">' + esc(m.name) + "</a>" +
      '<span class="chip">' + esc(m.type) + "</span>" +
      (m.tags || []).map((t) => '<span class="chip">' + esc(t) + "</span>").join("") + "</div>" +
      '<div class="monitor-target">' + esc(m.target || "heartbeat ping monitor") + "</div>" +
      '<div class="muted small">checked ' + ago(m.lastCheckAt) + (m.lastError ? ' · <span style="color:var(--down)">' + esc(m.lastError) + "</span>" : "") + "</div></div>" +
    "<div>" + pill(m.paused ? "paused" : m.status) + "</div>" +
    "<div>" + barsHtml(a.bars90d) + "</div>" +
    '<div style="display:flex;align-items:center;gap:16px">' +
      '<div class="monitor-meta">' +
        '<div class="meta-item"><div class="k">30d uptime</div><div class="v">' + pct(a.uptime && a.uptime["30d"]) + "</div></div>" +
        '<div class="meta-item"><div class="k">p95</div><div class="v">' + (a.response && a.response.p95 != null ? a.response.p95 + " ms" : "—") + "</div></div>" +
      "</div>" + sparkSvg(a.sparkline) +
      '<div class="row-actions">' +
        (canEdit() ? '<button class="icon-btn" data-action="check-now" data-id="' + m.id + '" aria-label="Check ' + esc(m.name) + ' now" title="Check now">' + icon("refresh") + "</button>" +
        '<button class="icon-btn" data-action="edit-monitor" data-id="' + m.id + '" aria-label="Edit ' + esc(m.name) + '" title="Edit">' + icon("edit") + "</button>" : "") +
      "</div></div></article>";
}
function emptyState(iconName, title, text, actionHtml) {
  return '<div class="card empty">' + icon(iconName) + "<h3>" + esc(title) + "</h3><p>" + esc(text) + "</p>" + (actionHtml || "") + "</div>";
}

/* ---------------- shell ---------------- */
const NAV = [
  ["dashboard", "#/", "Dashboard"], ["monitor", "#/monitors", "Monitors"],
  ["alert", "#/incidents", "Incidents"], ["wrench", "#/maintenance", "Maintenance"],
  ["globe", "#/status-pages", "Status pages"], ["settings", "#/settings", "Settings"]
];
function shell(title, content, activeHref) {
  const open = state.overview ? state.overview.counts.openIncidents : 0;
  const nav = NAV.map(([ic, href, label]) =>
    '<a href="' + href + '"' + (href === activeHref ? ' class="active" aria-current="page"' : "") + ">" + icon(ic) +
    "<span>" + label + "</span>" + (label === "Incidents" && open ? '<span class="badge">' + open + "</span>" : "") + "</a>").join("");
  const theme = document.documentElement.dataset.theme;
  return '<div class="shell"><aside class="sidebar">' +
    '<div class="brand"><img src="assets/logo.svg" alt="PulseBeacon logo"><div><div class="brand-name">PulseBeacon</div>' +
    '<div class="brand-sub">Uptime · Status · Incidents</div></div></div>' +
    '<nav class="nav" aria-label="Main">' + nav + "</nav>" +
    '<div class="sidebar-foot"><div class="user-chip"><div class="avatar" aria-hidden="true">' +
      esc((state.user.name || "?").slice(0, 1).toUpperCase()) + '</div><div style="min-width:0"><div class="who">' +
      esc(state.user.name) + '</div><div class="role">' + esc(state.user.role) + (state.mode === "demo" ? " · demo" : "") + "</div></div></div>" +
    '<div style="display:flex;gap:8px"><button class="icon-btn" data-action="toggle-theme" aria-label="Toggle dark and light theme" title="Theme">' +
      icon(theme === "dark" ? "sun" : "moon") + "</button>" +
    (state.mode === "live" ? '<button class="icon-btn" data-action="logout" aria-label="Log out" title="Log out">' + icon("logout") + "</button>" : "") +
    "</div></div></aside>" +
    '<div class="main"><header class="topbar"><h1>' + esc(title) + '</h1><div class="spacer"></div>' +
    (canEdit() ? '<button class="btn primary" data-action="add-monitor">' + icon("plus") + "Add monitor</button>" : "") +
    '</header><main class="content">' +
    (state.mode === "demo" ? '<div class="demo-banner" role="note">' + icon("zap") +
      "<span><strong>Live demo.</strong> This dashboard runs on simulated data in your browser — every view works, nothing is sent anywhere. " +
      'Self-host PulseBeacon to monitor your own services.</span></div>' : "") +
    content + "</main></div></div>";
}
function loading(title, active) {
  $app.innerHTML = shell(title, '<div class="skeleton" aria-label="Loading"></div><div class="skeleton"></div>', active);
}
async function loadOverview() {
  state.overview = await api("GET", "/api/overview");
  return state.overview;
}

/* ---------------- views ---------------- */
async function viewDashboard() {
  loading("Dashboard", "#/");
  const data = await loadOverview();
  const c = data.counts;
  const heroCls = data.overall === "outage" ? "down" : data.overall === "maintenance" ? "maintenance" : "";
  const heroTitle = data.overall === "outage" ? c.down + " monitor" + (c.down === 1 ? " is" : "s are") + " down"
    : data.overall === "degraded" ? "Some checks are failing"
    : "All systems operational";
  const heroText = data.overall === "outage"
    ? "An incident is open and alerts have been sent. Open the incident to acknowledge it and post updates for your status page."
    : "Every active monitor is passing its checks. PulseBeacon keeps watching around the clock and will open an incident the moment something breaks.";
  const openIncidents = data.incidents.filter((i) => i.status !== "resolved");
  const avgUptime = data.monitors.length
    ? data.monitors.reduce((sum, m) => sum + (m.analytics.uptime["30d"] || 0), 0) / data.monitors.length : null;
  const content =
    '<section class="hero ' + heroCls + '"><h2>' + esc(heroTitle) + "</h2><p>" + esc(heroText) + "</p></section>" +
    '<section class="stats" aria-label="Summary">' +
      statCard("monitor", "Monitors", c.total, c.up + " up · " + c.down + " down · " + c.paused + " paused") +
      statCard("check", "Avg 30d uptime", avgUptime == null ? "—" : avgUptime.toFixed(2) + "%", "across all monitors") +
      statCard("alert", "Open incidents", c.openIncidents, c.openIncidents ? "needs attention" : "nothing on fire") +
      statCard("wrench", "In maintenance", c.maintenance, "alerts suppressed") +
    "</section>" +
    (openIncidents.length ? '<section class="card"><h2>Open incidents</h2><p class="sub">Acknowledging tells your team and status-page visitors that a human is on it.</p>' +
      openIncidents.map((i) => incidentRow(i, data)).join("") + "</section>" : "") +
    '<section><div class="section-head"><h2>Monitors</h2><div class="spacer"></div>' +
      '<div class="search">' + icon("search") + '<input id="monitor-search" type="search" placeholder="Search monitors…" aria-label="Search monitors" value="' + esc(state.search) + '"></div></div>' +
      '<div class="monitor-list" id="monitor-list" style="margin-top:14px">' + monitorListHtml(data.monitors) + "</div></section>";
  $app.innerHTML = shell("Dashboard", content, "#/");
  bindSearch();
}
function statCard(ic, label, value, note) {
  return '<div class="stat"><div class="label">' + icon(ic) + esc(label) + '</div><div class="value">' + esc(value) +
    '</div><div class="note">' + esc(note) + "</div></div>";
}
function monitorListHtml(monitors) {
  const q = state.search.trim().toLowerCase();
  const filtered = q ? monitors.filter((m) => (m.name + " " + m.target + " " + m.type + " " + (m.tags || []).join(" ")).toLowerCase().includes(q)) : monitors;
  if (!monitors.length) return emptyState("monitor", "No monitors yet",
    "Add your first HTTP, TCP, DNS, TLS, or heartbeat monitor and PulseBeacon starts checking it immediately.",
    canEdit() ? '<button class="btn primary" data-action="add-monitor">' + icon("plus") + "Add monitor</button>" : "");
  if (!filtered.length) return emptyState("search", "No matches", "No monitor matches “" + state.search + "”. Try a different search.");
  return filtered.map(monitorRow).join("");
}
function bindSearch() {
  const input = document.getElementById("monitor-search");
  if (!input) return;
  input.addEventListener("input", () => {
    state.search = input.value;
    document.getElementById("monitor-list").innerHTML = monitorListHtml(state.overview.monitors);
  });
}
function incidentRow(incident, data) {
  const monitor = (data ? data.monitors : []).find((m) => m.id === incident.monitorId);
  const name = incident.monitorName || (monitor && monitor.name) || "";
  const duration = incident.endedAt
    ? Math.max(1, Math.round((Date.parse(incident.endedAt) - Date.parse(incident.startedAt)) / 60000)) + " min"
    : "ongoing · " + ago(incident.startedAt).replace(" ago", "");
  return '<div class="timeline-item"><div class="timeline-dot ' + (incident.status === "resolved" ? "up" : "down") + '"></div><div>' +
    '<div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><strong>' + esc(incident.title) + "</strong>" +
    pill(incident.status === "resolved" ? "up" : incident.status === "acknowledged" ? "pending" : "down", incident.status) +
    '<span class="muted small">' + esc(name) + " · started " + fmtDate(incident.startedAt) + " · " + duration + "</span></div>" +
    (incident.updates.length ? '<p class="muted small" style="margin:6px 0">' + esc(incident.updates[incident.updates.length - 1].body) + "</p>" : "") +
    (canEdit() && incident.status !== "resolved"
      ? '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px">' +
        (incident.status === "open" ? '<button class="btn small" data-action="ack-incident" data-id="' + incident.id + '">' + icon("check") + "Acknowledge</button>" : "") +
        '<button class="btn small" data-action="update-incident" data-id="' + incident.id + '">' + icon("edit") + "Post update</button>" +
        '<button class="btn small" data-action="resolve-incident" data-id="' + incident.id + '">' + icon("shield") + "Resolve</button></div>"
      : "") +
    "</div></div>";
}

async function viewMonitors() {
  loading("Monitors", "#/monitors");
  const data = await loadOverview();
  $app.innerHTML = shell("Monitors",
    '<section><div class="section-head"><h2>All monitors</h2><div class="spacer"></div>' +
    '<div class="search">' + icon("search") + '<input id="monitor-search" type="search" placeholder="Search monitors…" aria-label="Search monitors" value="' + esc(state.search) + '"></div></div>' +
    '<div class="monitor-list" id="monitor-list" style="margin-top:14px">' + monitorListHtml(data.monitors) + "</div></section>",
    "#/monitors");
  bindSearch();
}

async function viewMonitorDetail(id) {
  loading("Monitor", "#/monitors");
  await loadOverview();
  const detail = await api("GET", "/api/monitors/" + id);
  const m = detail.monitor, a = detail.analytics;
  const budget = a.slo.errorBudgetRemainingPct;
  const budgetCls = budget == null ? "" : budget < 0 ? "out" : budget < 25 ? "low" : "";
  const content =
    '<div class="section-head"><div><div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><h2 style="font-size:24px">' +
      esc(m.name) + "</h2>" + pill(m.paused ? "paused" : m.status) + '<span class="chip">' + esc(m.type) + "</span></div>" +
      '<div class="monitor-target">' + esc(m.target || "heartbeat ping monitor") + " · every " + m.intervalSec + "s · checked " + ago(m.lastCheckAt) + "</div></div>" +
      '<div class="spacer"></div>' +
      (canEdit() ? '<button class="btn" data-action="check-now" data-id="' + m.id + '">' + icon("refresh") + "Check now</button>" +
        '<button class="btn" data-action="toggle-pause" data-id="' + m.id + '">' + icon(m.paused ? "play" : "pause") + (m.paused ? "Resume" : "Pause") + "</button>" +
        '<button class="btn" data-action="edit-monitor" data-id="' + m.id + '">' + icon("edit") + "Edit</button>" +
        '<button class="btn danger" data-action="delete-monitor" data-id="' + m.id + '">' + icon("trash") + "Delete</button>" : "") +
    "</div>" +
    (m.lastError ? '<div class="demo-banner" style="background:var(--down-bg);border-color:var(--down)">' + icon("alert") +
      "<span><strong>Last error:</strong> " + esc(m.lastError) + "</span></div>" : "") +
    '<section class="stats">' +
      statCard("check", "Uptime 24h", pct(a.uptime["24h"]), "7d " + pct(a.uptime["7d"])) +
      statCard("clock", "Uptime 30d", pct(a.uptime["30d"]), "90d " + pct(a.uptime["90d"])) +
      statCard("zap", "Response p95", a.response.p95 == null ? "—" : a.response.p95 + " ms",
        "p50 " + (a.response.p50 == null ? "—" : a.response.p50 + " ms") + " · p99 " + (a.response.p99 == null ? "—" : a.response.p99 + " ms")) +
      statCard("alert", "Incidents 30d", a.incidents30d, a.mttrMinutes == null ? "no resolved incidents" : "MTTR " + a.mttrMinutes + " min") +
    "</section>" +
    '<section class="card"><h2>Response time</h2><p class="sub">Recent checks. Red dots mark failed checks.</p>' +
      chartSvg(a.sparkline) + "</section>" +
    '<div class="grid-2"><section class="card"><h2>90-day uptime</h2><p class="sub">One bar per day. Hover a bar for the exact value.</p>' +
      barsHtml(a.bars90d) + "</section>" +
    '<section class="card"><h2>SLO &amp; error budget</h2><p class="sub">Target ' + a.slo.target + "% over the last 30 days. " +
      (a.slo.met == null ? "Not enough data yet." : a.slo.met ? "Currently meeting the target." : "Currently below target.") + "</p>" +
      '<div class="progress" role="progressbar" aria-valuenow="' + Math.max(0, Math.min(100, budget || 0)) + '" aria-label="Error budget remaining">' +
      '<i class="' + budgetCls + '" style="width:' + Math.max(0, Math.min(100, budget || 0)) + '%"></i></div>' +
      '<p class="small muted" style="margin-top:10px">' + (budget == null ? "No samples in the window yet."
        : budget < 0 ? "Error budget exhausted by " + Math.abs(budget).toFixed(1) + "% — reliability work should come before new features."
        : budget.toFixed(1) + "% of the error budget remains.") + "</p></section></div>" +
    (m.type === "heartbeat" ? '<section class="card"><h2>Heartbeat ping</h2><p class="sub">Your job must ping this monitor at least every ' +
      m.periodSec + "s (plus " + m.graceSec + "s grace). Last ping: " + (m.lastPingAt ? fmtDate(m.lastPingAt) + " (" + ago(m.lastPingAt) + ")" : "never") + ".</p>" +
      (canEdit() ? '<button class="btn" data-action="rotate-heartbeat" data-id="' + m.id + '">' + icon("key") + "Rotate ping token</button>" : "") + "</section>" : "") +
    '<section class="card"><h2>Recent checks</h2><p class="sub">Latest results, newest first.</p>' +
      (detail.checks.length ? '<div style="overflow-x:auto"><table class="table"><thead><tr><th>Time</th><th>Result</th><th>Response</th><th>Detail</th></tr></thead><tbody>' +
        detail.checks.slice(0, 20).map((c) => "<tr><td>" + fmtDate(c.at) + "</td><td>" + pill(c.ok ? "up" : "down") +
          "</td><td>" + (c.ms == null ? "—" : c.ms + " ms") + '</td><td class="muted">' +
          esc(c.error || c.detail || (c.statusCode ? "HTTP " + c.statusCode : "ok")) + "</td></tr>").join("") +
        "</tbody></table></div>"
        : '<p class="muted">No checks recorded yet.</p>') + "</section>" +
    '<section class="card"><h2>Incident history</h2><p class="sub">Every outage for this monitor, with its public timeline.</p>' +
      (detail.incidents.length ? '<div class="timeline">' + detail.incidents.map((i) => incidentRow(i, state.overview)).join("") + "</div>"
        : '<p class="muted">No incidents. Long may it stay that way.</p>') + "</section>";
  $app.innerHTML = shell("Monitor", content, "#/monitors");
}

async function viewIncidents() {
  loading("Incidents", "#/incidents");
  const data = await loadOverview();
  const { incidents } = await api("GET", "/api/incidents");
  const open = incidents.filter((i) => i.status !== "resolved");
  const resolved = incidents.filter((i) => i.status === "resolved");
  $app.innerHTML = shell("Incidents",
    (open.length ? '<section class="card"><h2>Open incidents</h2><p class="sub">Acknowledge, post updates, or resolve. Updates appear on your public status page.</p><div class="timeline">' +
      open.map((i) => incidentRow(i, data)).join("") + "</div></section>"
      : emptyState("shield", "No open incidents", "Everything is healthy right now. Resolved incidents stay below for post-mortems.")) +
    '<section class="card"><h2>Resolved</h2><p class="sub">History with durations, for MTTR and post-mortems.</p>' +
    (resolved.length ? '<div class="timeline">' + resolved.map((i) => incidentRow(i, data)).join("") + "</div>"
      : '<p class="muted">Nothing resolved yet.</p>') + "</section>",
    "#/incidents");
}

async function viewMaintenance() {
  loading("Maintenance", "#/maintenance");
  const data = await loadOverview();
  const rows = data.maintenance.map((w) => {
    const active = Date.parse(w.startsAt) <= Date.now() && Date.parse(w.endsAt) >= Date.now();
    const names = !w.monitorIds || !w.monitorIds.length ? "All monitors"
      : w.monitorIds.map((id) => (data.monitors.find((m) => m.id === id) || {}).name || id).join(", ");
    return '<div class="timeline-item"><div class="timeline-dot warn"></div><div>' +
      '<div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><strong>' + esc(w.title) + "</strong>" +
      (active ? pill("maintenance") : '<span class="chip">' + (Date.parse(w.startsAt) > Date.now() ? "upcoming" : "finished") + "</span>") +
      '<span class="muted small">' + fmtDate(w.startsAt) + " → " + fmtDate(w.endsAt) + " · " + esc(names) + "</span></div>" +
      (w.note ? '<p class="muted small" style="margin:6px 0">' + esc(w.note) + "</p>" : "") +
      (canEdit() ? '<div style="display:flex;gap:8px;margin-top:8px"><button class="btn small" data-action="edit-maintenance" data-id="' + w.id + '">' + icon("edit") + "Edit</button>" +
        '<button class="btn small danger" data-action="delete-maintenance" data-id="' + w.id + '">' + icon("trash") + "Delete</button></div>" : "") +
      "</div></div>";
  }).join("");
  $app.innerHTML = shell("Maintenance",
    '<section class="card"><div class="section-head"><div><h2>Maintenance windows</h2>' +
    '<p class="sub" style="margin:0">During a window, checks still run but incidents and alerts are suppressed, and the window is shown on status pages.</p></div>' +
    '<div class="spacer"></div>' + (canEdit() ? '<button class="btn primary" data-action="add-maintenance">' + icon("plus") + "Schedule maintenance</button>" : "") + "</div>" +
    (data.maintenance.length ? '<div class="timeline" style="margin-top:14px">' + rows + "</div>"
      : '<div class="empty">' + icon("wrench") + "<h3>No maintenance scheduled</h3><p>Plan deploys and upgrades without paging yourself.</p></div>") +
    "</section>", "#/maintenance");
}

async function viewStatusPages() {
  loading("Status pages", "#/status-pages");
  const data = await loadOverview();
  const cards = data.statusPages.map((p) =>
    '<article class="card"><div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><h2>' + esc(p.title) + "</h2>" +
    '<span class="chip">/' + esc(p.slug) + '</span></div><p class="sub">' + esc(p.description || "Public status page") + "</p>" +
    '<p class="small muted">' + p.monitorIds.length + " monitor(s) shown publicly</p>" +
    '<div style="display:flex;gap:8px;flex-wrap:wrap">' +
    '<a class="btn small primary" href="#/status/' + esc(p.slug) + '">' + icon("globe") + "View public page</a>" +
    (state.mode === "live" ? '<a class="btn small" href="api/public/status/' + esc(p.slug) + '" target="_blank" rel="noopener">JSON</a>' +
      '<a class="btn small" href="api/public/status/' + esc(p.slug) + '/rss" target="_blank" rel="noopener">' + icon("rss") + "RSS</a>" : "") +
    (canEdit() ? '<button class="btn small" data-action="edit-status-page" data-id="' + p.id + '">' + icon("edit") + "Edit</button>" +
      '<button class="btn small danger" data-action="delete-status-page" data-id="' + p.id + '">' + icon("trash") + "Delete</button>" : "") +
    "</div></article>").join("");
  $app.innerHTML = shell("Status pages",
    '<section><div class="section-head"><div><h2>Public status pages</h2>' +
    '<p class="muted small" style="margin:2px 0 0">Share live status, 90-day uptime bars, maintenance, and incident history with your users. JSON and RSS included.</p></div>' +
    '<div class="spacer"></div>' + (canEdit() ? '<button class="btn primary" data-action="add-status-page">' + icon("plus") + "New status page</button>" : "") + "</div>" +
    '<div class="grid-2" style="margin-top:16px">' + (cards ||
      emptyState("globe", "No status pages yet", "Create one and share the link with your users instead of answering “is it down?” messages.")) +
    "</div></section>", "#/status-pages");
}

async function viewPublicStatus(slug) {
  $app.innerHTML = '<div class="status-wrap"><div class="skeleton" aria-label="Loading status"></div></div>';
  let data;
  try { data = await api("GET", "/api/public/status/" + encodeURIComponent(slug)); }
  catch (e) {
    $app.innerHTML = '<div class="status-wrap">' + emptyState("globe", "Status page not found",
      "This status page does not exist or was removed.") +
      '<p class="footer-note"><a href="#/">Go to PulseBeacon</a></p></div>';
    return;
  }
  const heroCls = data.overall === "outage" ? "down" : data.overall === "maintenance" ? "maintenance" : "";
  const heroTitle = data.overall === "outage" ? "Some systems are down"
    : data.overall === "degraded" ? "Degraded performance"
    : data.overall === "maintenance" ? "Under maintenance" : "All systems operational";
  $app.innerHTML = '<div class="status-wrap">' +
    '<header class="status-head"><img src="assets/logo.svg" alt="PulseBeacon logo"><h1>' + esc(data.title) + "</h1>" +
    (data.description ? '<p class="muted">' + esc(data.description) + "</p>" : "") + "</header>" +
    '<section class="hero ' + heroCls + '" style="text-align:center"><h2>' + esc(heroTitle) + "</h2>" +
    "<p style=\"margin-left:auto;margin-right:auto\">Last updated " + fmtDate(data.generatedAt) + "</p></section>" +
    (data.maintenance.length ? '<section class="card"><h2>Scheduled maintenance</h2><p class="sub">Planned work that may affect availability.</p>' +
      data.maintenance.map((w) => '<div class="timeline-item"><div class="timeline-dot warn"></div><div><strong>' + esc(w.title) +
        '</strong> <span class="muted small">' + fmtDate(w.startsAt) + " → " + fmtDate(w.endsAt) + "</span>" +
        (w.note ? '<p class="muted small" style="margin:4px 0">' + esc(w.note) + "</p>" : "") + "</div></div>").join("") + "</section>" : "") +
    '<section class="card"><h2>Services</h2><p class="sub">Current status and 90-day uptime per service.</p>' +
      data.monitors.map((m) => '<div style="padding:14px 0;border-bottom:1px solid var(--border)">' +
        '<div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><strong>' + esc(m.name) + "</strong>" + pill(m.status) +
        '<span class="muted small" style="margin-left:auto">90d uptime ' + pct(m.uptime90d) + "</span></div>" +
        '<div style="margin-top:10px">' + barsHtml(m.bars90d) + "</div></div>").join("") + "</section>" +
    '<section class="card"><h2>Incident history</h2><p class="sub">Recent incidents and updates from the team.</p>' +
      (data.incidents.length ? '<div class="timeline">' + data.incidents.map((i) =>
        '<div class="timeline-item"><div class="timeline-dot ' + (i.status === "resolved" ? "up" : "down") + '"></div><div>' +
        "<strong>" + esc(i.title) + '</strong> <span class="muted small">' + fmtDate(i.startedAt) + " · " + esc(i.status) + "</span>" +
        i.updates.map((u) => '<p class="small" style="margin:6px 0"><span class="muted">' + fmtDate(u.at) + " · " + esc(u.author) + ":</span> " + esc(u.body) + "</p>").join("") +
        "</div></div>").join("") + "</div>"
        : '<p class="muted">No incidents reported. </p>') + "</section>" +
    '<p class="footer-note">Powered by <a href="#/">PulseBeacon</a> · self-hosted uptime monitoring' +
    (state.mode === "live" ? ' · <a href="api/public/status/' + esc(data.slug) + '/rss">RSS feed</a>' : "") + "</p></div>";
}

async function viewSettings() {
  loading("Settings", "#/settings");
  await loadOverview();
  const [webhookData, tokenData] = await Promise.all([api("GET", "/api/webhooks"), api("GET", "/api/tokens")]);
  let usersHtml = "", auditHtml = "";
  if (isAdmin()) {
    const [{ users }, { audit }] = await Promise.all([api("GET", "/api/users"), api("GET", "/api/audit")]);
    usersHtml = '<section class="card"><div class="section-head"><div><h2>Team &amp; roles</h2>' +
      '<p class="sub" style="margin:0">Admins manage everything, editors manage monitors, viewers can only look.</p></div>' +
      '<div class="spacer"></div><button class="btn primary" data-action="add-user">' + icon("plus") + "Add user</button></div>" +
      '<div style="overflow-x:auto;margin-top:12px"><table class="table"><thead><tr><th>Name</th><th>Email</th><th>Role</th><th></th></tr></thead><tbody>' +
      users.map((u) => "<tr><td><strong>" + esc(u.name) + '</strong></td><td class="muted">' + esc(u.email) + "</td><td>" +
        '<span class="chip">' + esc(u.role) + "</span></td><td style=\"text-align:right\">" +
        (u.id !== state.user.id ? '<button class="btn small danger" data-action="delete-user" data-id="' + u.id + '">Remove</button>' : '<span class="muted small">you</span>') +
        "</td></tr>").join("") + "</tbody></table></div></section>";
    auditHtml = '<section class="card"><h2>Audit log</h2><p class="sub">Who changed what, newest first.</p>' +
      (audit.length ? '<div style="overflow-x:auto"><table class="table"><thead><tr><th>Time</th><th>Actor</th><th>Action</th><th>Detail</th></tr></thead><tbody>' +
        audit.slice(0, 30).map((a) => "<tr><td>" + fmtDate(a.at) + '</td><td class="muted">' + esc(a.actor) +
          '</td><td class="mono">' + esc(a.action) + '</td><td class="muted">' + esc(a.detail) + "</td></tr>").join("") +
        "</tbody></table></div>" : '<p class="muted">No activity recorded yet.</p>') + "</section>";
  }
  const deliveries = webhookData.deliveries || [];
  $app.innerHTML = shell("Settings",
    '<section class="card"><h2>Profile</h2><p class="sub">Signed in as ' + esc(state.user.name) + " (" + esc(state.user.email) + "), role " + esc(state.user.role) + ".</p>" +
      '<button class="btn" data-action="toggle-theme">' + icon("moon") + "Toggle theme</button></section>" +
    '<section class="card"><div class="section-head"><div><h2>Alert webhooks</h2>' +
      '<p class="sub" style="margin:0">Signed JSON POSTs on monitor down/up. Verify the <span class="mono">x-pulsebeacon-signature</span> HMAC header with your webhook secret.</p></div>' +
      '<div class="spacer"></div>' + (canEdit() ? '<button class="btn primary" data-action="add-webhook">' + icon("plus") + "Add webhook</button>" : "") + "</div>" +
      (webhookData.webhooks.length ? '<div style="overflow-x:auto;margin-top:12px"><table class="table"><thead><tr><th>Name</th><th>URL</th><th></th></tr></thead><tbody>' +
        webhookData.webhooks.map((w) => "<tr><td><strong>" + esc(w.name) + '</strong></td><td class="mono muted">' + esc(w.url) +
          '</td><td style="text-align:right;white-space:nowrap">' +
          (canEdit() ? '<button class="btn small" data-action="test-webhook" data-id="' + w.id + '">Send test</button> ' +
            '<button class="btn small danger" data-action="delete-webhook" data-id="' + w.id + '">Delete</button>' : "") +
          "</td></tr>").join("") + "</tbody></table></div>"
        : '<p class="muted" style="margin-top:12px">No webhooks yet. Add one to get alerted in chat, PagerDuty, n8n, or your own service.</p>') +
      (deliveries.length ? '<h3 style="margin:20px 0 8px;font-size:15px">Recent deliveries</h3><div style="overflow-x:auto"><table class="table"><thead><tr><th>Time</th><th>Event</th><th>Result</th><th>Detail</th></tr></thead><tbody>' +
        deliveries.slice(0, 10).map((d) => "<tr><td>" + fmtDate(d.at) + '</td><td class="mono">' + esc(d.event) + "</td><td>" +
          pill(d.ok ? "up" : "down") + '</td><td class="muted">' + esc(d.error || ("HTTP " + d.statusCode + " · " + d.ms + " ms")) + "</td></tr>").join("") +
        "</tbody></table></div>" : "") + "</section>" +
    '<section class="card"><div class="section-head"><div><h2>API tokens</h2>' +
      '<p class="sub" style="margin:0">Bearer tokens for the REST API and CLI automation. Tokens inherit your role and are shown once.</p></div>' +
      '<div class="spacer"></div><button class="btn primary" data-action="add-token">' + icon("key") + "Create token</button></div>" +
      (tokenData.tokens.length ? '<div style="overflow-x:auto;margin-top:12px"><table class="table"><thead><tr><th>Name</th><th>Prefix</th><th>Last used</th><th></th></tr></thead><tbody>' +
        tokenData.tokens.map((t) => "<tr><td><strong>" + esc(t.name) + '</strong></td><td class="mono muted">' + esc(t.prefix) + "…</td><td class=\"muted\">" +
          (t.lastUsedAt ? ago(t.lastUsedAt) : "never") + '</td><td style="text-align:right">' +
          '<button class="btn small danger" data-action="delete-token" data-id="' + t.id + '">Revoke</button></td></tr>').join("") +
        "</tbody></table></div>" : '<p class="muted" style="margin-top:12px">No tokens yet.</p>') + "</section>" +
    usersHtml +
    (isAdmin() ? '<section class="card"><h2>Backup &amp; export</h2><p class="sub">Your data lives in one JSON file on your server. Backups include password hashes and webhook secrets — store them safely.</p>' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap">' +
      '<button class="btn" data-action="export-backup">' + icon("download") + "Download backup JSON</button>" +
      (state.mode === "live" ? '<a class="btn" href="api/export/monitors.csv">' + icon("download") + "Monitors CSV</a>" +
        '<a class="btn" href="api/export/checks.csv">' + icon("download") + "Checks CSV</a>" : "") +
      '<label class="btn" style="cursor:pointer">' + icon("upload") + "Restore backup" +
      '<input type="file" id="import-file" accept="application/json" style="display:none"></label></div></section>' : "") +
    auditHtml, "#/settings");
  const importFile = document.getElementById("import-file");
  if (importFile) importFile.addEventListener("change", async () => {
    const file = importFile.files[0];
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (!confirm("Restore this backup? It replaces all current PulseBeacon data.")) return;
      await api("POST", "/api/import", data);
      toast("Backup restored.");
      route();
    } catch (e) { toast(e.message, true); }
  });
}

function viewAuth() {
  const setup = state.setupRequired;
  $app.innerHTML = '<div class="auth-wrap"><div class="auth-card">' +
    '<div class="brand"><img src="assets/logo.svg" alt="PulseBeacon logo"><div><div class="brand-name">PulseBeacon</div>' +
    '<div class="brand-sub">Uptime · Status · Incidents</div></div></div>' +
    "<h1>" + (setup ? "Create your admin account" : "Welcome back") + "</h1>" +
    '<p class="muted" style="margin:0">' + (setup
      ? "This is the first account on your PulseBeacon server. It gets the admin role; you can invite editors and viewers later."
      : "Log in to your PulseBeacon dashboard.") + "</p>" +
    '<form id="auth-form">' +
    (setup ? '<label>Your name<input name="name" autocomplete="name" required placeholder="Alex Rivera"></label>' : "") +
    '<label>Email<input name="email" type="email" autocomplete="email" required placeholder="you@example.com"></label>' +
    '<label>Password<input name="password" type="password" autocomplete="' + (setup ? "new-password" : "current-password") +
      '" required minlength="10" placeholder="At least 10 characters"></label>' +
    '<button class="btn primary" type="submit" style="justify-content:center">' + (setup ? "Create admin account" : "Log in") + "</button>" +
    "</form>" +
    '<p class="footer-note">Self-hosted: your monitors, incidents, and status pages stay on your server.</p>' +
    "</div></div>";
  document.getElementById("auth-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = new FormData(event.target);
    try {
      const data = await api("POST", setup ? "/api/auth/register" : "/api/auth/login",
        { name: form.get("name"), email: form.get("email"), password: form.get("password") });
      state.user = data.user;
      state.setupRequired = false;
      location.hash = "#/";
      route();
    } catch (e) { toast(e.message, true); }
  });
}

/* ---------------- modals & forms ---------------- */
function openModal(html) {
  closeModal();
  const backdrop = document.createElement("div");
  backdrop.className = "modal-backdrop";
  backdrop.id = "modal-backdrop";
  backdrop.innerHTML = '<div class="modal" role="dialog" aria-modal="true">' + html + "</div>";
  backdrop.addEventListener("click", (e) => { if (e.target === backdrop) closeModal(); });
  document.body.appendChild(backdrop);
  const first = backdrop.querySelector("input,select,textarea,button");
  if (first) first.focus();
  return backdrop;
}
function closeModal() {
  const existing = document.getElementById("modal-backdrop");
  if (existing) existing.remove();
}
function secretModal(title, secret, note) {
  openModal("<h2>" + esc(title) + '</h2><p class="sub">' + esc(note) + "</p>" +
    '<div class="secret-box">' + esc(secret) + "</div>" +
    '<div class="modal-actions"><button class="btn" data-action="copy-secret" data-secret="' + esc(secret) + '">Copy</button>' +
    '<button class="btn primary" data-action="close-modal">Done</button></div>');
}
function monitorForm(monitor) {
  const m = monitor || { type: "http", intervalSec: 60, confirmThreshold: 2, expectedStatus: 200, timeoutMs: 10000,
    port: 443, recordType: "A", warnDays: 14, periodSec: 3600, graceSec: 300, sloTarget: 99.9, keywordMode: "present" };
  const typeOptions = [["http", "HTTP(S) — status, keyword, JSON"], ["tcp", "TCP — port connect"],
    ["dns", "DNS — record lookup"], ["tls", "TLS — certificate expiry"], ["heartbeat", "Heartbeat — job ping"]]
    .map(([v, label]) => '<option value="' + v + '"' + (m.type === v ? " selected" : "") + ">" + label + "</option>").join("");
  const field = (label, name, value, attrs, hint) =>
    "<label>" + label + '<input name="' + name + '" value="' + esc(value == null ? "" : value) + '" ' + (attrs || "") + ">" +
    (hint ? '<span class="hint">' + hint + "</span>" : "") + "</label>";
  openModal("<h2>" + (monitor ? "Edit monitor" : "Add monitor") + '</h2><p class="sub">PulseBeacon checks from this server. ' +
    "An incident opens after the confirmation threshold of failed checks in a row.</p>" +
    '<form id="monitor-form"><div class="form-grid">' +
    field("Name", "name", m.name, 'required maxlength="120" placeholder="Production API"') +
    '<label>Check type<select name="type" id="monitor-type">' + typeOptions + "</select></label>" +
    '<div class="full" data-types="http tcp dns tls">' + field("Target", "target", m.target,
      'placeholder="https://api.example.com/health"',
      "URL for HTTP, hostname for TCP/DNS/TLS. Private targets are blocked unless the server allows them.") + "</div>" +
    '<div data-types="http">' + field("Expected HTTP status (0 = any 2xx/3xx)", "expectedStatus", m.expectedStatus, 'type="number" min="0" max="599"') + "</div>" +
    '<div data-types="http">' + field("Keyword (optional)", "keyword", m.keyword, 'placeholder="status: ok"') + "</div>" +
    '<div data-types="http"><label>Keyword must be<select name="keywordMode">' +
      '<option value="present"' + (m.keywordMode !== "absent" ? " selected" : "") + ">present</option>" +
      '<option value="absent"' + (m.keywordMode === "absent" ? " selected" : "") + ">absent</option></select></label></div>" +
    '<div data-types="http">' + field("JSON path (optional)", "jsonPath", m.jsonPath, 'placeholder="data.status"') + "</div>" +
    '<div data-types="http">' + field("JSON value equals (optional)", "jsonEquals", m.jsonEquals, 'placeholder="ok"') + "</div>" +
    '<div data-types="tcp tls">' + field("Port", "port", m.port, 'type="number" min="1" max="65535"') + "</div>" +
    '<div data-types="dns"><label>Record type<select name="recordType">' +
      ["A", "AAAA", "CNAME", "MX", "TXT", "NS"].map((r) => '<option' + (m.recordType === r ? " selected" : "") + ">" + r + "</option>").join("") +
      "</select></label></div>" +
    '<div data-types="dns">' + field("Expected value contains (optional)", "expectedValue", m.expectedValue, 'placeholder="203.0.113.10"') + "</div>" +
    '<div data-types="tls">' + field("Alert when certificate expires within (days)", "warnDays", m.warnDays, 'type="number" min="0" max="365"') + "</div>" +
    '<div data-types="heartbeat">' + field("Ping period (seconds)", "periodSec", m.periodSec, 'type="number" min="60"',
      "How often your job should ping. 86400 = daily.") + "</div>" +
    '<div data-types="heartbeat">' + field("Grace period (seconds)", "graceSec", m.graceSec, 'type="number" min="0"') + "</div>" +
    field("Check interval (seconds)", "intervalSec", m.intervalSec, 'type="number" min="10" max="86400"') +
    field("Confirm failures before incident", "confirmThreshold", m.confirmThreshold, 'type="number" min="1" max="10"') +
    field("Timeout (milliseconds)", "timeoutMs", m.timeoutMs, 'type="number" min="1000" max="60000" step="500"') +
    field("SLO target % (30d)", "sloTarget", m.sloTarget, 'type="number" min="90" max="100" step="0.01"') +
    field("Tags (comma separated)", "tags", (m.tags || []).join(", "), 'placeholder="production, api"') +
    '<label class="check-row full"><input type="checkbox" name="paused"' + (m.paused ? " checked" : "") + "> Paused (do not check or alert)</label>" +
    '</div><div class="modal-actions"><button type="button" class="btn" data-action="close-modal">Cancel</button>' +
    '<button type="submit" class="btn primary">' + (monitor ? "Save monitor" : "Add monitor") + "</button></div></form>");
  const typeSelect = document.getElementById("monitor-type");
  const syncFields = () => {
    document.querySelectorAll("[data-types]").forEach((el) => {
      el.style.display = el.dataset.types.split(" ").includes(typeSelect.value) ? "" : "none";
    });
  };
  typeSelect.addEventListener("change", syncFields);
  syncFields();
  document.getElementById("monitor-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = new FormData(event.target);
    const num = (name) => form.get(name) === "" || form.get(name) == null ? undefined : Number(form.get(name));
    const body = { name: form.get("name"), type: form.get("type"), target: form.get("target"),
      expectedStatus: num("expectedStatus"), keyword: form.get("keyword"), keywordMode: form.get("keywordMode"),
      jsonPath: form.get("jsonPath"), jsonEquals: form.get("jsonEquals"), port: num("port"),
      recordType: form.get("recordType"), expectedValue: form.get("expectedValue"), warnDays: num("warnDays"),
      periodSec: num("periodSec"), graceSec: num("graceSec"), intervalSec: num("intervalSec"),
      confirmThreshold: num("confirmThreshold"), timeoutMs: num("timeoutMs"), sloTarget: num("sloTarget"),
      tags: String(form.get("tags") || "").split(",").map((t) => t.trim()).filter(Boolean),
      paused: form.get("paused") === "on" };
    try {
      if (monitor) { await api("PUT", "/api/monitors/" + monitor.id, body); closeModal(); toast("Monitor saved."); }
      else {
        const result = await api("POST", "/api/monitors", body);
        closeModal();
        toast("Monitor added. First check is running.");
        if (result.heartbeatToken) {
          secretModal("Heartbeat ping token", "/api/heartbeat/" + result.monitor.id + "/" + result.heartbeatToken,
            "Ping this path (GET or POST) from your job on schedule. The token is shown once — store it safely.");
        }
      }
      route();
    } catch (e) { toast(e.message, true); }
  });
}
function simpleForm({ title, sub, fields, submitLabel, onSubmit }) {
  openModal("<h2>" + esc(title) + '</h2><p class="sub">' + esc(sub) + '</p><form id="simple-form"><div class="form-grid">' +
    fields + '</div><div class="modal-actions"><button type="button" class="btn" data-action="close-modal">Cancel</button>' +
    '<button type="submit" class="btn primary">' + esc(submitLabel) + "</button></div></form>");
  document.getElementById("simple-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    try { await onSubmit(new FormData(event.target)); }
    catch (e) { toast(e.message, true); }
  });
}
function monitorCheckboxes(selected) {
  const monitors = state.overview ? state.overview.monitors : [];
  if (!monitors.length) return '<p class="muted small">No monitors yet.</p>';
  return monitors.map((m) => '<label class="check-row"><input type="checkbox" name="monitorIds" value="' + m.id + '"' +
    (selected && selected.includes(m.id) ? " checked" : "") + "> " + esc(m.name) + "</label>").join("");
}
function toLocalInput(iso) {
  const d = iso ? new Date(iso) : new Date(Date.now() + 3600e3);
  const pad = (n) => String(n).padStart(2, "0");
  return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()) + "T" + pad(d.getHours()) + ":" + pad(d.getMinutes());
}

/* ---------------- actions ---------------- */
async function handleAction(action, el) {
  const id = el.dataset.id;
  const monitors = state.overview ? state.overview.monitors : [];
  try {
    if (action === "toggle-theme") {
      const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
      document.documentElement.dataset.theme = next;
      try { localStorage.setItem("pb-theme", next); } catch { /* private mode */ }
      route();
    } else if (action === "logout") {
      await api("POST", "/api/auth/logout");
      state.user = null; state.overview = null;
      viewAuth();
    } else if (action === "close-modal") closeModal();
    else if (action === "copy-secret") {
      await navigator.clipboard.writeText(el.dataset.secret).catch(() => {});
      toast("Copied to clipboard.");
    } else if (action === "add-monitor") { await loadOverview().catch(() => {}); monitorForm(null); }
    else if (action === "edit-monitor") {
      const m = monitors.find((x) => x.id === id) || (await api("GET", "/api/monitors/" + id)).monitor;
      monitorForm(m);
    } else if (action === "delete-monitor") {
      const m = monitors.find((x) => x.id === id);
      if (!confirm("Delete monitor “" + (m ? m.name : id) + "” and its check history?")) return;
      await api("DELETE", "/api/monitors/" + id);
      toast("Monitor deleted."); location.hash = "#/monitors"; route();
    } else if (action === "toggle-pause") {
      const m = monitors.find((x) => x.id === id) || (await api("GET", "/api/monitors/" + id)).monitor;
      await api("PUT", "/api/monitors/" + id, { ...m, paused: !m.paused });
      toast(m.paused ? "Monitor resumed." : "Monitor paused."); route();
    } else if (action === "check-now") {
      el.disabled = true;
      const result = await api("POST", "/api/monitors/" + id + "/check");
      toast(result.check.ok ? "Check passed in " + result.check.ms + " ms." : "Check failed: " + (result.check.error || "unknown error"),
        !result.check.ok);
      route();
    } else if (action === "rotate-heartbeat") {
      const result = await api("POST", "/api/monitors/" + id + "/rotate-heartbeat");
      secretModal("New heartbeat ping token", "/api/heartbeat/" + id + "/" + result.heartbeatToken,
        "The old token stops working immediately. Update your job, then close this dialog.");
    } else if (action === "ack-incident") {
      await api("POST", "/api/incidents/" + id + "/ack");
      toast("Incident acknowledged."); route();
    } else if (action === "update-incident") {
      simpleForm({ title: "Post incident update", sub: "This update is public on your status page.",
        fields: '<label class="full">Update<textarea name="body" required maxlength="2000" placeholder="We found the cause and are rolling out a fix…"></textarea></label>',
        submitLabel: "Post update",
        onSubmit: async (form) => { await api("POST", "/api/incidents/" + id + "/updates", { body: form.get("body") });
          closeModal(); toast("Update posted."); route(); } });
    } else if (action === "resolve-incident") {
      simpleForm({ title: "Resolve incident", sub: "Add a short closing note for the public timeline.",
        fields: '<label class="full">Resolution note<textarea name="body" maxlength="2000" placeholder="Fixed by rolling back the deploy. Monitoring closely."></textarea></label>',
        submitLabel: "Resolve incident",
        onSubmit: async (form) => { await api("POST", "/api/incidents/" + id + "/resolve", { body: form.get("body") });
          closeModal(); toast("Incident resolved."); route(); } });
    } else if (action === "add-maintenance" || action === "edit-maintenance") {
      const existing = action === "edit-maintenance" ? state.overview.maintenance.find((w) => w.id === id) : null;
      simpleForm({ title: existing ? "Edit maintenance" : "Schedule maintenance",
        sub: "Alerts and incidents are suppressed during the window. Leave all monitors unchecked to cover everything.",
        fields:
          '<label class="full">Title<input name="title" required value="' + esc(existing ? existing.title : "") + '" placeholder="Database upgrade"></label>' +
          '<label>Starts<input name="startsAt" type="datetime-local" required value="' + toLocalInput(existing && existing.startsAt) + '"></label>' +
          '<label>Ends<input name="endsAt" type="datetime-local" required value="' + toLocalInput(existing ? existing.endsAt : new Date(Date.now() + 2 * 3600e3).toISOString()) + '"></label>' +
          '<label class="full">Note for status page<textarea name="note" maxlength="1000">' + esc(existing ? existing.note : "") + "</textarea></label>" +
          '<div class="full"><span class="small" style="font-weight:700;color:var(--muted)">Monitors</span>' +
          monitorCheckboxes(existing && existing.monitorIds) + "</div>",
        submitLabel: existing ? "Save window" : "Schedule",
        onSubmit: async (form) => {
          const body = { title: form.get("title"), startsAt: new Date(form.get("startsAt")).toISOString(),
            endsAt: new Date(form.get("endsAt")).toISOString(), note: form.get("note"),
            monitorIds: form.getAll("monitorIds") };
          if (existing) await api("PUT", "/api/maintenance/" + id, body);
          else await api("POST", "/api/maintenance", body);
          closeModal(); toast("Maintenance window saved."); route();
        } });
    } else if (action === "delete-maintenance") {
      if (!confirm("Delete this maintenance window?")) return;
      await api("DELETE", "/api/maintenance/" + id);
      toast("Maintenance window deleted."); route();
    } else if (action === "add-status-page" || action === "edit-status-page") {
      const existing = action === "edit-status-page" ? state.overview.statusPages.find((p) => p.id === id) : null;
      simpleForm({ title: existing ? "Edit status page" : "New status page",
        sub: "Pick which monitors are public. The page gets JSON and RSS feeds automatically.",
        fields:
          '<label>Title<input name="title" required value="' + esc(existing ? existing.title : "") + '" placeholder="Acme status"></label>' +
          '<label>Slug<input name="slug" value="' + esc(existing ? existing.slug : "") + '" placeholder="main"><span class="hint">Used in the URL: #/status/your-slug</span></label>' +
          '<label class="full">Description<textarea name="description" maxlength="500">' + esc(existing ? existing.description : "") + "</textarea></label>" +
          '<div class="full"><span class="small" style="font-weight:700;color:var(--muted)">Public monitors</span>' +
          monitorCheckboxes(existing ? existing.monitorIds : monitors.map((m) => m.id)) + "</div>",
        submitLabel: existing ? "Save page" : "Create page",
        onSubmit: async (form) => {
          const body = { title: form.get("title"), slug: form.get("slug"), description: form.get("description"),
            monitorIds: form.getAll("monitorIds") };
          if (existing) await api("PUT", "/api/status-pages/" + id, body);
          else await api("POST", "/api/status-pages", body);
          closeModal(); toast("Status page saved."); route();
        } });
    } else if (action === "delete-status-page") {
      if (!confirm("Delete this status page? Its public link will stop working.")) return;
      await api("DELETE", "/api/status-pages/" + id);
      toast("Status page deleted."); route();
    } else if (action === "add-webhook") {
      simpleForm({ title: "Add alert webhook", sub: "PulseBeacon POSTs signed JSON on monitor down/up, with retries. The signing secret is shown once.",
        fields: '<label>Name<input name="name" required placeholder="Ops chat bridge"></label>' +
          '<label>URL<input name="url" type="url" required placeholder="https://hooks.example.com/pulsebeacon"></label>',
        submitLabel: "Add webhook",
        onSubmit: async (form) => {
          const result = await api("POST", "/api/webhooks", { name: form.get("name"), url: form.get("url") });
          secretModal("Webhook signing secret", result.secret,
            "Verify deliveries with HMAC-SHA256 over the raw body, compared against the x-pulsebeacon-signature header. Shown once.");
          route();
        } });
    } else if (action === "test-webhook") {
      const result = await api("POST", "/api/webhooks/" + id + "/test");
      toast(result.delivery.ok ? "Test delivery succeeded (HTTP " + result.delivery.statusCode + ")."
        : "Test delivery failed: " + (result.delivery.error || "unknown"), !result.delivery.ok);
      route();
    } else if (action === "delete-webhook") {
      if (!confirm("Delete this webhook? Alerts will no longer be sent to it.")) return;
      await api("DELETE", "/api/webhooks/" + id);
      toast("Webhook deleted."); route();
    } else if (action === "add-token") {
      simpleForm({ title: "Create API token", sub: "The token inherits your role. It is shown once — copy it into your secret manager.",
        fields: '<label class="full">Token name<input name="name" required placeholder="CI deploy checks"></label>',
        submitLabel: "Create token",
        onSubmit: async (form) => {
          const result = await api("POST", "/api/tokens", { name: form.get("name") });
          secretModal("API token", result.secret, "Use it as: Authorization: Bearer <token>. Shown once.");
          route();
        } });
    } else if (action === "delete-token") {
      if (!confirm("Revoke this token? Anything using it will stop working.")) return;
      await api("DELETE", "/api/tokens/" + id);
      toast("Token revoked."); route();
    } else if (action === "add-user") {
      simpleForm({ title: "Add user", sub: "Share the temporary password with them over a safe channel.",
        fields: '<label>Name<input name="name" required placeholder="Sam Editor"></label>' +
          '<label>Email<input name="email" type="email" required placeholder="sam@example.com"></label>' +
          '<label>Role<select name="role"><option value="viewer">Viewer — look only</option>' +
          '<option value="editor" selected>Editor — manage monitors</option><option value="admin">Admin — everything</option></select></label>' +
          '<label>Temporary password<input name="password" type="password" required minlength="10"></label>',
        submitLabel: "Add user",
        onSubmit: async (form) => {
          await api("POST", "/api/users", { name: form.get("name"), email: form.get("email"),
            role: form.get("role"), password: form.get("password") });
          closeModal(); toast("User added."); route();
        } });
    } else if (action === "delete-user") {
      if (!confirm("Remove this user? Their sessions and tokens are revoked too.")) return;
      await api("DELETE", "/api/users/" + id);
      toast("User removed."); route();
    } else if (action === "export-backup") {
      const data = await api("GET", "/api/export");
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = "pulsebeacon-backup.json";
      link.click();
      URL.revokeObjectURL(link.href);
      toast("Backup downloaded. It contains secrets — store it safely.");
    }
  } catch (e) {
    toast(e.message, true);
  }
}
document.addEventListener("click", (event) => {
  const el = event.target.closest("[data-action]");
  if (el) handleAction(el.dataset.action, el);
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") closeModal();
});

/* ---------------- router & boot ---------------- */
async function route() {
  const hash = location.hash || "#/";
  const parts = hash.replace(/^#\//, "").split("/").filter(Boolean);
  try {
    if (parts[0] === "status" && parts[1]) return await viewPublicStatus(parts[1]);
    if (!state.user) return viewAuth();
    if (parts.length === 0) return await viewDashboard();
    if (parts[0] === "monitors") return await viewMonitors();
    if (parts[0] === "monitor" && parts[1]) return await viewMonitorDetail(parts[1]);
    if (parts[0] === "incidents") return await viewIncidents();
    if (parts[0] === "maintenance") return await viewMaintenance();
    if (parts[0] === "status-pages") return await viewStatusPages();
    if (parts[0] === "settings") return await viewSettings();
    return await viewDashboard();
  } catch (e) {
    $app.innerHTML = '<div class="status-wrap">' + emptyState("alert", "Something went wrong", e.message,
      '<button class="btn primary" onclick="location.reload()">Reload</button>') + "</div>";
  }
}
window.addEventListener("hashchange", route);

async function boot() {
  try {
    const saved = localStorage.getItem("pb-theme");
    if (saved === "light" || saved === "dark") document.documentElement.dataset.theme = saved;
  } catch { /* private mode */ }
  const params = new URLSearchParams(location.search);
  if (params.get("theme") === "light" || params.get("theme") === "dark") document.documentElement.dataset.theme = params.get("theme");
  const forceDemo = params.get("demo") === "1" || location.hostname.endsWith(".github.io");
  if (!forceDemo) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 2500);
      const res = await fetch("api/health", { signal: controller.signal, credentials: "same-origin" });
      clearTimeout(timer);
      const health = await res.json();
      if (!res.ok || health.app !== "pulsebeacon") throw new Error("no backend");
      state.mode = "live";
      state.setupRequired = !!health.setupRequired;
      if (!state.setupRequired) {
        try { state.user = (await api("GET", "/api/me")).user; }
        catch { state.user = null; }
      }
    } catch {
      state.mode = "demo";
    }
  } else {
    state.mode = "demo";
  }
  if (state.mode === "demo") state.user = window.PulseDemo.user;
  await route();
  // Keep the dashboard fresh without stealing focus or closing dialogs.
  state.refreshTimer = setInterval(() => {
    const hash = location.hash || "#/";
    if (document.getElementById("modal-backdrop")) return;
    if (document.activeElement && ["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement.tagName)) return;
    if (hash === "#/" || hash === "#/monitors" || hash.startsWith("#/status/")) route();
  }, 30000);
}
boot();
