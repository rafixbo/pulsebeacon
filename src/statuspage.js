"use strict";
const { escapeXml } = require("./util");
const { dailyBars, uptimePct, checksInWindow } = require("./analytics");
const { activeMaintenance } = require("./engine");

function overallStatus(monitors) {
  if (!monitors.length) return "unknown";
  if (monitors.some((m) => m.status === "down")) return "outage";
  if (monitors.some((m) => m.status === "pending")) return "degraded";
  if (monitors.every((m) => m.status === "maintenance")) return "maintenance";
  return "operational";
}
function buildPublicStatus(state, page, atMs = Date.now()) {
  const monitors = page.monitorIds.map((mid) => state.monitors.find((m) => m.id === mid)).filter(Boolean);
  const maintenance = state.maintenance.filter((m) => Date.parse(m.endsAt) >= atMs &&
    (!m.monitorIds || m.monitorIds.length === 0 || m.monitorIds.some((mid) => page.monitorIds.includes(mid))));
  const incidents = state.incidents
    .filter((i) => page.monitorIds.includes(i.monitorId))
    .sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt)).slice(0, 20)
    .map((i) => ({ id: i.id, monitorId: i.monitorId, title: i.title, status: i.status,
      startedAt: i.startedAt, endedAt: i.endedAt, updates: i.updates }));
  return {
    slug: page.slug, title: page.title, description: page.description || "",
    overall: overallStatus(monitors), generatedAt: new Date(atMs).toISOString(),
    monitors: monitors.map((m) => ({
      id: m.id, name: m.name, type: m.type, status: m.paused ? "paused" : m.status,
      uptime90d: uptimePct(checksInWindow(state.checks, m.id, 90 * 864e5, atMs)),
      bars90d: dailyBars(state.checks, m.id, 90, atMs),
      inMaintenance: !!activeMaintenance(state, m.id, atMs)
    })),
    maintenance: maintenance.map((m) => ({ id: m.id, title: m.title, startsAt: m.startsAt, endsAt: m.endsAt, note: m.note || "" })),
    incidents
  };
}
function statusRss(state, page, baseUrl) {
  const pub = buildPublicStatus(state, page);
  const items = pub.incidents.map((i) => {
    const monitor = state.monitors.find((m) => m.id === i.monitorId);
    const last = i.updates[i.updates.length - 1];
    return "    <item>\n      <title>" + escapeXml(i.title + " (" + i.status + ")") + "</title>\n" +
      "      <link>" + escapeXml(baseUrl + "/#/status/" + page.slug) + "</link>\n" +
      "      <guid isPermaLink=\"false\">" + escapeXml(i.id) + "</guid>\n" +
      "      <pubDate>" + new Date(i.startedAt).toUTCString() + "</pubDate>\n" +
      "      <description>" + escapeXml((monitor ? monitor.name + ": " : "") + (last ? last.body : "")) + "</description>\n    </item>";
  }).join("\n");
  return "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<rss version=\"2.0\">\n  <channel>\n" +
    "    <title>" + escapeXml(page.title) + " status</title>\n" +
    "    <link>" + escapeXml(baseUrl + "/#/status/" + page.slug) + "</link>\n" +
    "    <description>" + escapeXml(page.description || "Service status and incident history") + "</description>\n" +
    "    <lastBuildDate>" + new Date().toUTCString() + "</lastBuildDate>\n" + items + "\n  </channel>\n</rss>\n";
}
module.exports = { overallStatus, buildPublicStatus, statusRss };
