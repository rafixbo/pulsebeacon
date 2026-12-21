"use strict";
const fs = require("node:fs");
const path = require("node:path");

const COLLECTIONS = ["users", "sessions", "tokens", "monitors", "checks", "incidents",
  "maintenance", "webhooks", "deliveries", "statusPages", "audit"];
const CAPS = { checks: 20000, audit: 1000, deliveries: 1000, sessions: 500 };

function emptyState() {
  const state = { version: 1, createdAt: new Date().toISOString() };
  for (const name of COLLECTIONS) state[name] = [];
  return state;
}

class Store {
  constructor(file) {
    this.file = file || ":memory:";
    this.state = emptyState();
    if (this.file !== ":memory:" && fs.existsSync(this.file)) {
      const parsed = JSON.parse(fs.readFileSync(this.file, "utf8"));
      this.state = Object.assign(emptyState(), parsed);
      for (const name of COLLECTIONS) if (!Array.isArray(this.state[name])) this.state[name] = [];
    }
    this.saveTimer = null;
  }
  save() {
    if (this.file === ":memory:") return;
    for (const [name, cap] of Object.entries(CAPS)) {
      if (this.state[name].length > cap) this.state[name] = this.state[name].slice(-cap);
    }
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = this.file + ".tmp-" + process.pid;
    fs.writeFileSync(tmp, JSON.stringify(this.state, null, 2));
    fs.renameSync(tmp, this.file);
  }
  saveSoon() {
    if (this.file === ":memory:" || this.saveTimer) return;
    this.saveTimer = setTimeout(() => { this.saveTimer = null; try { this.save(); } catch (e) { console.error("store save failed:", e.message); } }, 250);
    if (this.saveTimer.unref) this.saveTimer.unref();
  }
  replace(state) {
    const next = Object.assign(emptyState(), state);
    for (const name of COLLECTIONS) if (!Array.isArray(next[name])) next[name] = [];
    this.state = next;
    this.save();
  }
}
module.exports = { Store, emptyState, COLLECTIONS };
