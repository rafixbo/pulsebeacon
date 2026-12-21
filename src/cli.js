"use strict";
const fs = require("node:fs");
const { Store } = require("./store");
const { id, nowIso, sha256 } = require("./util");
const { validateMonitorInput } = require("./validate");
const engine = require("./engine");
const { monitorAnalytics } = require("./analytics");
const { exportBackup, validateBackup } = require("./backup");
const crypto = require("node:crypto");

const HELP = `PulseBeacon CLI

Usage: pulsebeacon <command> [options]

Commands:
  list                     List monitors with status and 30d uptime
  add --name N --type T --target X [--interval 60] [--port 443]
                           Add a monitor (type: http, tcp, dns, tls, heartbeat)
  check <monitor-id>       Run one check now and print the result
  status                   Print overall status and open incidents
  export [file]            Write a JSON backup (default: stdout)
  import <file>            Restore a JSON backup (replaces current data)
  help                     Show this help

Environment:
  DATA_FILE                Path to the JSON data file (default: data/pulsebeacon.json)
  ALLOW_PRIVATE_TARGETS=1  Allow checks against private/loopback targets
`;

function parseArgs(argv) {
  const positional = [];
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg.startsWith("--")) {
      const key = arg.slice(2);
      const next = argv[i + 1];
      if (next !== undefined && !next.startsWith("--")) { flags[key] = next; i++; }
      else flags[key] = true;
    } else positional.push(arg);
  }
  return { positional, flags };
}

async function runCli(argv, io = {}) {
  const out = io.out || ((s) => console.log(s));
  const err = io.err || ((s) => console.error(s));
  const { positional, flags } = parseArgs(argv);
  const command = positional[0] || "help";
  if (command === "help" || flags.help) { out(HELP); return 0; }
  const store = io.store || new Store(process.env.DATA_FILE || "data/pulsebeacon.json");
  const state = store.state;

  if (command === "list") {
    if (!state.monitors.length) { out("No monitors yet. Add one with: pulsebeacon add --name Example --type http --target https://example.com"); return 0; }
    for (const m of state.monitors) {
      const a = monitorAnalytics(state, m);
      out([m.id, m.status.toUpperCase().padEnd(11), m.name, "(" + m.type + " " + (m.target || "") + ")",
        "30d uptime: " + (a.uptime["30d"] == null ? "n/a" : a.uptime["30d"] + "%")].join("  "));
    }
    return 0;
  }
  if (command === "add") {
    const input = { name: flags.name, type: flags.type || "http", target: flags.target,
      intervalSec: flags.interval, port: flags.port, keyword: flags.keyword,
      recordType: flags["record-type"], expectedValue: flags["expected-value"],
      periodSec: flags.period, graceSec: flags.grace, sloTarget: flags.slo };
    const { monitor, errors } = validateMonitorInput(input);
    if (errors.length) { err("Error: " + errors.join("; ")); return 1; }
    Object.assign(monitor, { id: id("mon"), status: "pending", consecutiveFails: 0,
      lastCheckAt: null, lastPingAt: null, lastError: null, createdAt: nowIso(), createdBy: "cli" });
    let heartbeatToken = null;
    if (monitor.type === "heartbeat") {
      heartbeatToken = crypto.randomBytes(18).toString("base64url");
      monitor.heartbeatTokenHash = sha256(heartbeatToken);
    }
    state.monitors.push(monitor);
    engine.audit(state, "cli", "monitor.create", monitor.name);
    store.save();
    out("Added monitor " + monitor.id + " (" + monitor.name + ")");
    if (heartbeatToken) out("Heartbeat ping URL path: /api/heartbeat/" + monitor.id + "/" + heartbeatToken + "  (shown once, store it safely)");
    return 0;
  }
  if (command === "check") {
    const monitor = state.monitors.find((m) => m.id === positional[1] || m.name === positional[1]);
    if (!monitor) { err("Error: monitor not found: " + positional[1]); return 1; }
    const outcome = await engine.checkMonitor(state, monitor, { allowPrivate: process.env.ALLOW_PRIVATE_TARGETS === "1" });
    store.save();
    out((outcome.check.ok ? "UP  " : "DOWN") + "  " + monitor.name + "  " + outcome.check.ms + "ms" +
      (outcome.check.error ? "  " + outcome.check.error : ""));
    return outcome.check.ok ? 0 : 2;
  }
  if (command === "status") {
    const up = state.monitors.filter((m) => m.status === "up").length;
    const down = state.monitors.filter((m) => m.status === "down").length;
    const open = state.incidents.filter((i) => i.status !== "resolved");
    out("Monitors: " + state.monitors.length + " total, " + up + " up, " + down + " down");
    out("Open incidents: " + open.length);
    for (const incident of open) out("  - " + incident.title + " since " + incident.startedAt + " (" + incident.status + ")");
    return down > 0 ? 2 : 0;
  }
  if (command === "export") {
    const json = JSON.stringify(exportBackup(state), null, 2);
    if (positional[1]) { fs.writeFileSync(positional[1], json); out("Backup written to " + positional[1]); }
    else out(json);
    return 0;
  }
  if (command === "import") {
    if (!positional[1]) { err("Error: usage: pulsebeacon import <file>"); return 1; }
    let data;
    try { data = JSON.parse(fs.readFileSync(positional[1], "utf8")); }
    catch (e) { err("Error: could not read backup: " + e.message); return 1; }
    const problem = validateBackup(data);
    if (problem) { err("Error: " + problem); return 1; }
    store.replace(data);
    out("Imported backup: " + store.state.monitors.length + " monitors, " + store.state.users.length + " users");
    return 0;
  }
  err("Unknown command: " + command + "\n" + HELP);
  return 1;
}
module.exports = { runCli, parseArgs, HELP };
