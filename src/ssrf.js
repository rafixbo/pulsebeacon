"use strict";
const dns = require("node:dns").promises;
const net = require("node:net");

function isPrivateIp(ip) {
  if (!net.isIP(ip)) return false;
  if (net.isIPv4(ip)) {
    const p = ip.split(".").map(Number);
    if (p[0] === 10 || p[0] === 127 || p[0] === 0) return true;
    if (p[0] === 172 && p[1] >= 16 && p[1] <= 31) return true;
    if (p[0] === 192 && p[1] === 168) return true;
    if (p[0] === 169 && p[1] === 254) return true;
    if (p[0] === 100 && p[1] >= 64 && p[1] <= 127) return true;
    if (p[0] === 198 && (p[1] === 18 || p[1] === 19)) return true;
    if (p[0] >= 224) return true;
    return false;
  }
  const lower = ip.toLowerCase();
  if (lower === "::1" || lower === "::") return true;
  if (lower.startsWith("fe80:") || lower.startsWith("fc") || lower.startsWith("fd")) return true;
  if (lower.startsWith("::ffff:")) return isPrivateIp(lower.slice(7));
  return false;
}
function isBlockedHostname(hostname) {
  const h = String(hostname || "").toLowerCase().replace(/\.$/, "");
  return h === "localhost" || h.endsWith(".localhost") || h.endsWith(".local") || h.endsWith(".internal") || h === "";
}
// Pure check on a hostname/IP literal. Returns an error string or null.
function targetBlockReason(hostname, allowPrivate) {
  if (allowPrivate) return null;
  const host = String(hostname || "").replace(/^\[|\]$/g, "");
  if (isBlockedHostname(host)) return "target host is blocked (private or local name)";
  if (net.isIP(host) && isPrivateIp(host)) return "target IP is private, loopback, or link-local";
  return null;
}
// Full check including DNS resolution, to catch names that resolve inward.
async function assertTargetAllowed(hostname, allowPrivate) {
  const reason = targetBlockReason(hostname, allowPrivate);
  if (reason) throw new Error(reason + ". Set ALLOW_PRIVATE_TARGETS=1 to monitor private targets.");
  if (allowPrivate || net.isIP(String(hostname).replace(/^\[|\]$/g, ""))) return;
  let records;
  try { records = await dns.lookup(hostname, { all: true }); }
  catch (e) { throw new Error("DNS lookup failed for " + hostname + ": " + e.code); }
  for (const record of records) {
    if (isPrivateIp(record.address)) {
      throw new Error("target resolves to a private IP (" + record.address + "). Set ALLOW_PRIVATE_TARGETS=1 to allow it.");
    }
  }
}
module.exports = { isPrivateIp, isBlockedHostname, targetBlockReason, assertTargetAllowed };
