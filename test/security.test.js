"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { isPrivateIp, targetBlockReason, assertTargetAllowed } = require("../src/ssrf");
const auth = require("../src/auth");
const { emptyState } = require("../src/store");
const { signPayload, verifySignature } = require("../src/alerts");

test("ssrf: private IPv4 ranges are private", () => {
  for (const ip of ["10.0.0.5", "172.16.0.1", "172.31.255.1", "192.168.1.1", "127.0.0.1", "169.254.169.254", "100.64.0.1", "0.0.0.0"]) {
    assert.equal(isPrivateIp(ip), true, ip);
  }
});
test("ssrf: public IPv4 addresses are not private", () => {
  for (const ip of ["8.8.8.8", "1.1.1.1", "203.0.113.10", "172.32.0.1"]) assert.equal(isPrivateIp(ip), false, ip);
});
test("ssrf: private IPv6 forms are private", () => {
  for (const ip of ["::1", "fe80::1", "fd00::1", "::ffff:127.0.0.1"]) assert.equal(isPrivateIp(ip), true, ip);
  assert.equal(isPrivateIp("2606:4700:4700::1111"), false);
});
test("ssrf: localhost and internal names are blocked", () => {
  assert.ok(targetBlockReason("localhost", false));
  assert.ok(targetBlockReason("db.internal", false));
  assert.ok(targetBlockReason("printer.local", false));
  assert.equal(targetBlockReason("example.com", false), null);
});
test("ssrf: allowPrivate opt-in disables the guard", () => {
  assert.equal(targetBlockReason("127.0.0.1", true), null);
  assert.equal(targetBlockReason("localhost", true), null);
});
test("ssrf: assertTargetAllowed rejects loopback, accepts public IP literal", async () => {
  await assert.rejects(() => assertTargetAllowed("127.0.0.1", false), /private/);
  await assertTargetAllowed("8.8.8.8", false);
  await assertTargetAllowed("127.0.0.1", true);
});
test("auth: password hashing round-trips and rejects wrong passwords", () => {
  const hash = auth.hashPassword("correct horse battery");
  assert.ok(hash.startsWith("scrypt$"));
  assert.equal(auth.verifyPassword("correct horse battery", hash), true);
  assert.equal(auth.verifyPassword("wrong", hash), false);
  assert.equal(auth.verifyPassword("x", "not-a-hash"), false);
});
test("auth: same password hashes differently each time (salted)", () => {
  assert.notEqual(auth.hashPassword("pw123456789"), auth.hashPassword("pw123456789"));
});
test("auth: role hierarchy viewer < editor < admin", () => {
  assert.equal(auth.can({ role: "viewer" }, "viewer"), true);
  assert.equal(auth.can({ role: "viewer" }, "editor"), false);
  assert.equal(auth.can({ role: "editor" }, "admin"), false);
  assert.equal(auth.can({ role: "admin" }, "viewer"), true);
  assert.equal(auth.can(null, "viewer"), false);
});
test("auth: sessions resolve to users and expire", () => {
  const state = emptyState();
  const user = auth.createUser(state, { email: "a@example.com", name: "A", role: "editor", password: "password1234" });
  const { token, session } = auth.createSession(state, user.id);
  assert.equal(auth.userForSession(state, token).id, user.id);
  assert.equal(auth.userForSession(state, "bogus"), null);
  session.expiresAt = new Date(Date.now() - 1000).toISOString();
  assert.equal(auth.userForSession(state, token), null);
  assert.ok(!JSON.stringify(state.sessions).includes(token), "raw session token must not be stored");
});
test("auth: API tokens are hashed at rest and resolve to the owner", () => {
  const state = emptyState();
  const user = auth.createUser(state, { email: "b@example.com", name: "B", role: "viewer", password: "password1234" });
  const { raw } = auth.createApiToken(state, user.id, "ci");
  assert.ok(raw.startsWith("pb_"));
  assert.equal(auth.userForApiToken(state, raw).id, user.id);
  assert.equal(auth.userForApiToken(state, "pb_wrong"), null);
  assert.ok(!JSON.stringify(state.tokens).includes(raw), "raw API token must not be stored");
});
test("auth: public user/token views never leak hashes", () => {
  const state = emptyState();
  const user = auth.createUser(state, { email: "c@example.com", name: "C", role: "admin", password: "password1234" });
  assert.equal(auth.publicUser(user).passHash, undefined);
  const { token } = auth.createApiToken(state, user.id, "x");
  assert.equal(auth.publicToken(token).tokenHash, undefined);
});
test("webhooks: HMAC signature verifies and tampering fails", () => {
  const body = JSON.stringify({ event: "monitor.down" });
  const signature = signPayload("whsec_test", body);
  assert.ok(signature.startsWith("sha256="));
  assert.equal(verifySignature("whsec_test", body, signature), true);
  assert.equal(verifySignature("whsec_test", body + " ", signature), false);
  assert.equal(verifySignature("other-secret", body, signature), false);
});
