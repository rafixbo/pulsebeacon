"use strict";
const crypto = require("node:crypto");
const { id, sha256, timingSafeEqualHex, nowIso } = require("./util");

const ROLES = { viewer: 1, editor: 2, admin: 3 };
function roleRank(role) { return ROLES[role] || 0; }
function can(user, minRole) { return !!user && roleRank(user.role) >= roleRank(minRole); }

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(String(password), salt, 64).toString("hex");
  return "scrypt$" + salt + "$" + hash;
}
function verifyPassword(password, stored) {
  if (typeof stored !== "string") return false;
  const parts = stored.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const hash = crypto.scryptSync(String(password), parts[1], 64).toString("hex");
  return timingSafeEqualHex(hash, parts[2]);
}
function createUser(state, { email, name, role, password }) {
  const user = { id: id("usr"), email: String(email).toLowerCase(), name: name || String(email).split("@")[0],
    role: ROLES[role] ? role : "viewer", passHash: hashPassword(password), createdAt: nowIso() };
  state.users.push(user);
  return user;
}
function publicUser(user) {
  if (!user) return null;
  return { id: user.id, email: user.email, name: user.name, role: user.role, createdAt: user.createdAt };
}
function createSession(state, userId, ttlDays) {
  const token = crypto.randomBytes(32).toString("base64url");
  const session = { id: id("ses"), userId, tokenHash: sha256(token),
    createdAt: nowIso(), expiresAt: new Date(Date.now() + (ttlDays || 7) * 864e5).toISOString() };
  state.sessions.push(session);
  return { token, session };
}
function userForSession(state, token) {
  if (!token) return null;
  const hash = sha256(token);
  const session = state.sessions.find((s) => timingSafeEqualHex(s.tokenHash, hash));
  if (!session || Date.parse(session.expiresAt) < Date.now()) return null;
  return state.users.find((u) => u.id === session.userId) || null;
}
function createApiToken(state, userId, name) {
  const raw = "pb_" + crypto.randomBytes(24).toString("base64url");
  const token = { id: id("tok"), userId, name: name || "API token", prefix: raw.slice(0, 10),
    tokenHash: sha256(raw), createdAt: nowIso(), lastUsedAt: null };
  state.tokens.push(token);
  return { raw, token };
}
function userForApiToken(state, raw) {
  if (!raw || !String(raw).startsWith("pb_")) return null;
  const hash = sha256(raw);
  const token = state.tokens.find((t) => timingSafeEqualHex(t.tokenHash, hash));
  if (!token) return null;
  token.lastUsedAt = nowIso();
  return state.users.find((u) => u.id === token.userId) || null;
}
function publicToken(token) {
  return { id: token.id, userId: token.userId, name: token.name, prefix: token.prefix,
    createdAt: token.createdAt, lastUsedAt: token.lastUsedAt };
}
module.exports = { ROLES, roleRank, can, hashPassword, verifyPassword, createUser, publicUser,
  createSession, userForSession, createApiToken, userForApiToken, publicToken };
