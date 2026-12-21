"use strict";
const { clampNumber, slugify } = require("./util");
const { TYPES } = require("./checker");

function validateMonitorInput(input, existing) {
  const errors = [];
  const m = { ...(existing || {}) };
  const name = String(input.name != null ? input.name : m.name || "").trim();
  if (!name || name.length > 120) errors.push("name is required (max 120 characters)");
  m.name = name;
  const type = input.type != null ? input.type : m.type;
  if (!TYPES.includes(type)) errors.push("type must be one of: " + TYPES.join(", "));
  m.type = type;
  const target = String(input.target != null ? input.target : m.target || "").trim();
  if (type !== "heartbeat" && !target) errors.push("target is required for " + type + " monitors");
  if (type === "http" && target) {
    try { const u = new URL(target); if (!["http:", "https:"].includes(u.protocol)) errors.push("target URL must start with http:// or https://"); }
    catch { errors.push("target must be a valid URL for http monitors"); }
  }
  if (target.length > 2048) errors.push("target is too long");
  m.target = target;
  m.intervalSec = Math.round(clampNumber(input.intervalSec != null ? input.intervalSec : m.intervalSec, 10, 86400, 60));
  m.timeoutMs = Math.round(clampNumber(input.timeoutMs != null ? input.timeoutMs : m.timeoutMs, 1000, 60000, 10000));
  m.confirmThreshold = Math.round(clampNumber(input.confirmThreshold != null ? input.confirmThreshold : m.confirmThreshold, 1, 10, 2));
  m.expectedStatus = Math.round(clampNumber(input.expectedStatus != null ? input.expectedStatus : m.expectedStatus, 0, 599, 200));
  m.method = input.method === "HEAD" ? "HEAD" : "GET";
  m.keyword = String(input.keyword != null ? input.keyword : m.keyword || "").slice(0, 200);
  m.keywordMode = input.keywordMode === "absent" ? "absent" : "present";
  m.jsonPath = String(input.jsonPath != null ? input.jsonPath : m.jsonPath || "").slice(0, 200);
  m.jsonEquals = input.jsonEquals != null ? String(input.jsonEquals).slice(0, 200) : (m.jsonEquals || "");
  m.port = Math.round(clampNumber(input.port != null ? input.port : m.port, 1, 65535, type === "tls" ? 443 : 80));
  const recordTypes = ["A", "AAAA", "CNAME", "MX", "TXT", "NS"];
  m.recordType = recordTypes.includes(String(input.recordType || m.recordType || "A").toUpperCase())
    ? String(input.recordType || m.recordType || "A").toUpperCase() : "A";
  m.expectedValue = String(input.expectedValue != null ? input.expectedValue : m.expectedValue || "").slice(0, 500);
  m.warnDays = Math.round(clampNumber(input.warnDays != null ? input.warnDays : m.warnDays, 0, 365, 14));
  m.periodSec = Math.round(clampNumber(input.periodSec != null ? input.periodSec : m.periodSec, 60, 30 * 86400, 3600));
  m.graceSec = Math.round(clampNumber(input.graceSec != null ? input.graceSec : m.graceSec, 0, 86400, 300));
  m.sloTarget = clampNumber(input.sloTarget != null ? input.sloTarget : m.sloTarget, 90, 100, 99.9);
  m.paused = input.paused != null ? !!input.paused : !!m.paused;
  m.tags = Array.isArray(input.tags) ? input.tags.map((t) => String(t).slice(0, 32)).slice(0, 10) : (m.tags || []);
  m.webhookIds = Array.isArray(input.webhookIds) ? input.webhookIds.map(String).slice(0, 50) : (m.webhookIds || []);
  return { monitor: m, errors };
}
function validateStatusPageInput(input, existing) {
  const errors = [];
  const title = String(input.title != null ? input.title : (existing && existing.title) || "").trim();
  if (!title || title.length > 120) errors.push("title is required (max 120 characters)");
  const slug = slugify(input.slug != null ? input.slug : (existing && existing.slug) || title);
  if (!slug) errors.push("slug could not be derived; provide a slug with letters or numbers");
  return { errors, page: { title, slug,
    description: String(input.description != null ? input.description : (existing && existing.description) || "").slice(0, 500),
    monitorIds: Array.isArray(input.monitorIds) ? input.monitorIds.map(String) : ((existing && existing.monitorIds) || []) } };
}
function validateMaintenanceInput(input, existing) {
  const errors = [];
  const title = String(input.title != null ? input.title : (existing && existing.title) || "").trim();
  if (!title) errors.push("title is required");
  const startsAt = input.startsAt || (existing && existing.startsAt);
  const endsAt = input.endsAt || (existing && existing.endsAt);
  if (!startsAt || Number.isNaN(Date.parse(startsAt))) errors.push("startsAt must be a valid date/time");
  if (!endsAt || Number.isNaN(Date.parse(endsAt))) errors.push("endsAt must be a valid date/time");
  if (!errors.length && Date.parse(endsAt) <= Date.parse(startsAt)) errors.push("endsAt must be after startsAt");
  return { errors, window: { title, startsAt, endsAt,
    note: String(input.note != null ? input.note : (existing && existing.note) || "").slice(0, 1000),
    monitorIds: Array.isArray(input.monitorIds) ? input.monitorIds.map(String) : ((existing && existing.monitorIds) || []) } };
}
module.exports = { validateMonitorInput, validateStatusPageInput, validateMaintenanceInput };
