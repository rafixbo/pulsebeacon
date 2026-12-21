"use strict";
const crypto = require("node:crypto");

function id(prefix) {
  return (prefix ? prefix + "_" : "") + crypto.randomBytes(9).toString("base64url");
}
function nowIso() { return new Date().toISOString(); }
function sha256(value) { return crypto.createHash("sha256").update(String(value)).digest("hex"); }
function timingSafeEqualHex(a, b) {
  const ba = Buffer.from(String(a), "hex");
  const bb = Buffer.from(String(b), "hex");
  return ba.length === bb.length && ba.length > 0 && crypto.timingSafeEqual(ba, bb);
}
function clampNumber(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}
function isEmail(value) {
  return typeof value === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) && value.length <= 254;
}
function slugify(value) {
  return String(value || "").toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 64);
}
function escapeXml(value) {
  return String(value == null ? "" : value)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}
function escapeCsv(value) {
  const s = String(value == null ? "" : value);
  return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
function getJsonPath(obj, path) {
  if (!path) return undefined;
  const parts = String(path).replace(/^\$\.?/, "").split(".").filter(Boolean);
  let cur = obj;
  for (const part of parts) {
    const m = part.match(/^([^[\]]+)?(?:\[(\d+)\])?$/);
    if (!m) return undefined;
    if (m[1]) { if (cur == null || typeof cur !== "object") return undefined; cur = cur[m[1]]; }
    if (m[2] !== undefined) { if (!Array.isArray(cur)) return undefined; cur = cur[Number(m[2])]; }
  }
  return cur;
}
module.exports = { id, nowIso, sha256, timingSafeEqualHex, clampNumber, isEmail, slugify, escapeXml, escapeCsv, getJsonPath };
