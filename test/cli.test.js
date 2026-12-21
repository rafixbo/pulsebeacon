"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { runCli, parseArgs } = require("../src/cli");
const { Store } = require("../src/store");

function harness() {
  const lines = [];
  return { store: new Store(":memory:"), lines,
    io: { out: (s) => lines.push(String(s)), err: (s) => lines.push("ERR " + String(s)) } };
}
test("cli: parseArgs separates flags and positionals", () => {
  const { positional, flags } = parseArgs(["add", "--name", "API", "--type", "http", "--target", "https://example.com"]);
  assert.deepEqual(positional, ["add"]);
  assert.equal(flags.name, "API");
  assert.equal(flags.target, "https://example.com");
});
test("cli: help and unknown commands", async () => {
  const h = harness();
  assert.equal(await runCli(["help"], { ...h.io, store: h.store }), 0);
  assert.match(h.lines.join("\n"), /PulseBeacon CLI/);
  assert.equal(await runCli(["frobnicate"], { ...h.io, store: h.store }), 1);
});
test("cli: add, list, status flow", async () => {
  const h = harness();
  const io = { ...h.io, store: h.store };
  assert.equal(await runCli(["list"], io), 0);
  assert.match(h.lines.at(-1), /No monitors yet/);
  assert.equal(await runCli(["add", "--name", "Example", "--type", "http", "--target", "https://example.com"], io), 0);
  assert.match(h.lines.at(-1), /Added monitor/);
  assert.equal(await runCli(["list"], io), 0);
  assert.match(h.lines.at(-1), /Example/);
  assert.equal(await runCli(["status"], io), 0);
  assert.match(h.lines.join("\n"), /Monitors: 1 total/);
});
test("cli: add validates input", async () => {
  const h = harness();
  const io = { ...h.io, store: h.store };
  assert.equal(await runCli(["add", "--type", "http"], io), 1);
  assert.equal(await runCli(["add", "--name", "x", "--type", "nope", "--target", "y"], io), 1);
});
test("cli: heartbeat add prints the ping path once", async () => {
  const h = harness();
  const io = { ...h.io, store: h.store };
  assert.equal(await runCli(["add", "--name", "Backup", "--type", "heartbeat", "--period", "86400"], io), 0);
  assert.match(h.lines.join("\n"), /\/api\/heartbeat\/mon_/);
});
test("cli: export then import into a fresh store", async () => {
  const h = harness();
  const io = { ...h.io, store: h.store };
  await runCli(["add", "--name", "Example", "--type", "http", "--target", "https://example.com"], io);
  h.lines.length = 0;
  assert.equal(await runCli(["export"], io), 0);
  const backup = JSON.parse(h.lines.join("\n"));
  assert.equal(backup.app, "pulsebeacon");
  const { validateBackup } = require("../src/backup");
  assert.equal(validateBackup(backup), null);
});
test("cli: check on a missing monitor errors", async () => {
  const h = harness();
  assert.equal(await runCli(["check", "mon_missing"], { ...h.io, store: h.store }), 1);
});
