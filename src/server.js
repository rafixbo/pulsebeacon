"use strict";
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { Store } = require("./store");
const { id, nowIso, sha256, timingSafeEqualHex, isEmail } = require("./util");
const auth = require("./auth");
const { validateMonitorInput, validateStatusPageInput, validateMaintenanceInput } = require("./validate");
const engine = require("./engine");
const { monitorAnalytics } = require("./analytics");
const { buildPublicStatus, statusRss, overallStatus } = require("./statuspage");
const { exportBackup, validateBackup, monitorsCsv, checksCsv } = require("./backup");
const alerts = require("./alerts");

const PUBLIC_DIR = path.join(__dirname, "..", "public");
const MIME = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript",
  ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon",
  ".webmanifest": "application/manifest+json", ".txt": "text/plain" };

function securityHeaders(res) {
  res.setHeader("x-content-type-options", "nosniff");
  res.setHeader("x-frame-options", "DENY");
  res.setHeader("referrer-policy", "no-referrer");
  res.setHeader("content-security-policy", "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'");
}
function sendJson(res, status, data) {
  securityHeaders(res);
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
  res.end(JSON.stringify(data));
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on("data", (chunk) => { size += chunk.length; if (size > 5 * 1024 * 1024) { reject(new Error("body too large")); req.destroy(); } else chunks.push(chunk); });
    req.on("end", () => {
      const raw = Buffer.concat(chunks).toString("utf8");
      if (!raw) return resolve({});
      try { resolve(JSON.parse(raw)); } catch { reject(new Error("invalid JSON body")); }
    });
    req.on("error", reject);
  });
}
function parseCookies(req) {
  const out = {};
  for (const part of String(req.headers.cookie || "").split(";")) {
    const idx = part.indexOf("=");
    if (idx > 0) out[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
  }
  return out;
}
function publicMonitor(m) {
  const { heartbeatTokenHash, ...rest } = m;
  return rest;
}

function createApp(options = {}) {
  const store = options.store || new Store(options.dataFile || process.env.DATA_FILE || path.join(__dirname, "..", "data", "pulsebeacon.json"));
  const state = () => store.state;
  const allowPrivate = options.allowPrivate != null ? options.allowPrivate : process.env.ALLOW_PRIVATE_TARGETS === "1";
  const rateBuckets = new Map();

  function rateLimit(req, key, limit, windowMs) {
    const bucketKey = key + ":" + (req.socket.remoteAddress || "unknown");
    const now = Date.now();
    const bucket = (rateBuckets.get(bucketKey) || []).filter((t) => now - t < windowMs);
    bucket.push(now);
    rateBuckets.set(bucketKey, bucket);
    return bucket.length <= limit;
  }
  function currentUser(req) {
    const header = req.headers.authorization || "";
    if (header.startsWith("Bearer ")) return auth.userForApiToken(state(), header.slice(7).trim());
    return auth.userForSession(state(), parseCookies(req).pb_session);
  }
  function requireRole(req, res, role) {
    const user = currentUser(req);
    if (!user) { sendJson(res, 401, { error: "authentication required" }); return null; }
    if (!auth.can(user, role)) { sendJson(res, 403, { error: "requires " + role + " role" }); return null; }
    return user;
  }
  function audit(user, action, detail) { engine.audit(state(), user ? user.email : "system", action, detail); }

  async function handleApi(req, res, url) {
    const parts = url.pathname.split("/").filter(Boolean); // ["api", ...]
    const method = req.method;
    const body = ["POST", "PUT", "PATCH"].includes(method) ? await readBody(req) : {};
    const save = () => store.saveSoon();

    if (parts[1] === "health") return sendJson(res, 200, { ok: true, app: "pulsebeacon", version: "1.0.0", setupRequired: state().users.length === 0 });

    // Heartbeat ping (token in path, no session needed)
    if (parts[1] === "heartbeat" && parts[2] && parts[3]) {
      if (!rateLimit(req, "heartbeat", 120, 60000)) return sendJson(res, 429, { error: "rate limited" });
      const monitor = state().monitors.find((m) => m.id === parts[2] && m.type === "heartbeat");
      if (!monitor || !monitor.heartbeatTokenHash || !timingSafeEqualHex(monitor.heartbeatTokenHash, sha256(parts[3]))) {
        return sendJson(res, 404, { error: "heartbeat monitor or token not found" });
      }
      monitor.lastPingAt = nowIso();
      const outcome = await engine.processResult(state(), monitor, { ok: true, detail: "ping received" }, {});
      save();
      return sendJson(res, 200, { ok: true, status: monitor.status, events: outcome.events });
    }

    // Public status pages
    if (parts[1] === "public" && parts[2] === "status" && parts[3]) {
      const page = state().statusPages.find((p) => p.slug === parts[3]);
      if (!page) return sendJson(res, 404, { error: "status page not found" });
      if (parts[4] === "rss") {
        securityHeaders(res);
        res.writeHead(200, { "content-type": "application/rss+xml; charset=utf-8" });
        return res.end(statusRss(state(), page, url.origin));
      }
      return sendJson(res, 200, buildPublicStatus(state(), page));
    }

    if (parts[1] === "auth" && parts[2] === "register" && method === "POST") {
      if (!rateLimit(req, "auth", 20, 60000)) return sendJson(res, 429, { error: "rate limited" });
      const first = state().users.length === 0;
      if (!first && process.env.ALLOW_REGISTRATION !== "1") {
        return sendJson(res, 403, { error: "registration is closed; ask an admin to create your account" });
      }
      if (!isEmail(body.email)) return sendJson(res, 400, { error: "a valid email is required" });
      if (!body.password || String(body.password).length < 10) return sendJson(res, 400, { error: "password must be at least 10 characters" });
      if (state().users.some((u) => u.email === String(body.email).toLowerCase())) return sendJson(res, 409, { error: "email already registered" });
      const user = auth.createUser(state(), { email: body.email, name: body.name, role: first ? "admin" : "viewer", password: body.password });
      const { token } = auth.createSession(state(), user.id);
      audit(user, "auth.register", user.role);
      save();
      res.setHeader("set-cookie", "pb_session=" + token + "; HttpOnly; Path=/; SameSite=Lax; Max-Age=" + 7 * 86400);
      return sendJson(res, 201, { user: auth.publicUser(user) });
    }
    if (parts[1] === "auth" && parts[2] === "login" && method === "POST") {
      if (!rateLimit(req, "auth", 20, 60000)) return sendJson(res, 429, { error: "rate limited" });
      const user = state().users.find((u) => u.email === String(body.email || "").toLowerCase());
      if (!user || !auth.verifyPassword(body.password || "", user.passHash)) {
        return sendJson(res, 401, { error: "invalid email or password" });
      }
      const { token } = auth.createSession(state(), user.id);
      audit(user, "auth.login", "");
      save();
      res.setHeader("set-cookie", "pb_session=" + token + "; HttpOnly; Path=/; SameSite=Lax; Max-Age=" + 7 * 86400);
      return sendJson(res, 200, { user: auth.publicUser(user) });
    }
    if (parts[1] === "auth" && parts[2] === "logout" && method === "POST") {
      const token = parseCookies(req).pb_session;
      if (token) state().sessions = state().sessions.filter((s) => !timingSafeEqualHex(s.tokenHash, sha256(token)));
      save();
      res.setHeader("set-cookie", "pb_session=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0");
      return sendJson(res, 200, { ok: true });
    }
    if (parts[1] === "me" && method === "GET") {
      const user = requireRole(req, res, "viewer"); if (!user) return;
      return sendJson(res, 200, { user: auth.publicUser(user) });
    }

    if (parts[1] === "overview" && method === "GET") {
      const user = requireRole(req, res, "viewer"); if (!user) return;
      const monitors = state().monitors.map((m) => ({ ...publicMonitor(m), analytics: monitorAnalytics(state(), m) }));
      return sendJson(res, 200, {
        overall: overallStatus(state().monitors.filter((m) => !m.paused)),
        counts: {
          total: state().monitors.length,
          up: state().monitors.filter((m) => m.status === "up").length,
          down: state().monitors.filter((m) => m.status === "down").length,
          maintenance: state().monitors.filter((m) => m.status === "maintenance").length,
          paused: state().monitors.filter((m) => m.paused).length,
          openIncidents: state().incidents.filter((i) => i.status !== "resolved").length
        },
        monitors,
        incidents: [...state().incidents].sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt)).slice(0, 50),
        maintenance: state().maintenance,
        statusPages: state().statusPages
      });
    }

    // Monitors
    if (parts[1] === "monitors") {
      if (method === "GET" && !parts[2]) {
        const user = requireRole(req, res, "viewer"); if (!user) return;
        return sendJson(res, 200, { monitors: state().monitors.map((m) => ({ ...publicMonitor(m), analytics: monitorAnalytics(state(), m) })) });
      }
      if (method === "POST" && !parts[2]) {
        const user = requireRole(req, res, "editor"); if (!user) return;
        const { monitor, errors } = validateMonitorInput(body);
        if (errors.length) return sendJson(res, 400, { error: errors.join("; ") });
        Object.assign(monitor, { id: id("mon"), status: "pending", consecutiveFails: 0,
          lastCheckAt: null, lastPingAt: null, lastError: null, createdAt: nowIso(), createdBy: user.email });
        let heartbeatToken = null;
        if (monitor.type === "heartbeat") {
          heartbeatToken = crypto.randomBytes(18).toString("base64url");
          monitor.heartbeatTokenHash = sha256(heartbeatToken);
        }
        state().monitors.push(monitor);
        audit(user, "monitor.create", monitor.name);
        save();
        if (monitor.type !== "heartbeat" && !monitor.paused) {
          engine.checkMonitor(state(), monitor, { allowPrivate }).then(save).catch(() => {});
        }
        return sendJson(res, 201, { monitor: publicMonitor(monitor), heartbeatToken });
      }
      const monitor = state().monitors.find((m) => m.id === parts[2]);
      if (!monitor) return sendJson(res, 404, { error: "monitor not found" });
      if (method === "GET" && !parts[3]) {
        const user = requireRole(req, res, "viewer"); if (!user) return;
        return sendJson(res, 200, { monitor: publicMonitor(monitor), analytics: monitorAnalytics(state(), monitor),
          checks: state().checks.filter((c) => c.monitorId === monitor.id).slice(-100).reverse(),
          incidents: state().incidents.filter((i) => i.monitorId === monitor.id).reverse() });
      }
      if (method === "PUT" && !parts[3]) {
        const user = requireRole(req, res, "editor"); if (!user) return;
        const { monitor: updated, errors } = validateMonitorInput(body, monitor);
        if (errors.length) return sendJson(res, 400, { error: errors.join("; ") });
        Object.assign(monitor, updated);
        if (monitor.paused) monitor.status = "paused";
        audit(user, "monitor.update", monitor.name);
        save();
        return sendJson(res, 200, { monitor: publicMonitor(monitor) });
      }
      if (method === "DELETE" && !parts[3]) {
        const user = requireRole(req, res, "editor"); if (!user) return;
        state().monitors = state().monitors.filter((m) => m.id !== monitor.id);
        state().checks = state().checks.filter((c) => c.monitorId !== monitor.id);
        audit(user, "monitor.delete", monitor.name);
        save();
        return sendJson(res, 200, { ok: true });
      }
      if (method === "POST" && parts[3] === "check") {
        const user = requireRole(req, res, "editor"); if (!user) return;
        const outcome = await engine.checkMonitor(state(), monitor, { allowPrivate });
        save();
        return sendJson(res, 200, { check: outcome.check, status: monitor.status, events: outcome.events });
      }
      if (method === "POST" && parts[3] === "rotate-heartbeat") {
        const user = requireRole(req, res, "editor"); if (!user) return;
        if (monitor.type !== "heartbeat") return sendJson(res, 400, { error: "only heartbeat monitors have ping tokens" });
        const token = crypto.randomBytes(18).toString("base64url");
        monitor.heartbeatTokenHash = sha256(token);
        audit(user, "monitor.rotate-heartbeat", monitor.name);
        save();
        return sendJson(res, 200, { heartbeatToken: token });
      }
    }

    // Incidents
    if (parts[1] === "incidents") {
      if (method === "GET" && !parts[2]) {
        const user = requireRole(req, res, "viewer"); if (!user) return;
        const list = [...state().incidents].sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt));
        return sendJson(res, 200, { incidents: list.map((i) => ({ ...i, monitorName: (state().monitors.find((m) => m.id === i.monitorId) || {}).name || "(deleted monitor)" })) });
      }
      const incident = state().incidents.find((i) => i.id === parts[2]);
      if (!incident) return sendJson(res, 404, { error: "incident not found" });
      const user = requireRole(req, res, "editor"); if (!user) return;
      if (method === "POST" && parts[3] === "ack") {
        if (incident.status === "resolved") return sendJson(res, 409, { error: "incident already resolved" });
        incident.status = "acknowledged"; incident.ackBy = user.email;
        incident.updates.push({ at: nowIso(), author: user.name, body: "Acknowledged by " + user.name + "." });
        audit(user, "incident.ack", incident.title); save();
        return sendJson(res, 200, { incident });
      }
      if (method === "POST" && parts[3] === "updates") {
        const text = String(body.body || "").trim();
        if (!text || text.length > 2000) return sendJson(res, 400, { error: "update text is required (max 2000 characters)" });
        incident.updates.push({ at: nowIso(), author: user.name, body: text });
        audit(user, "incident.update", incident.title); save();
        return sendJson(res, 201, { incident });
      }
      if (method === "POST" && parts[3] === "resolve") {
        incident.status = "resolved"; incident.endedAt = nowIso();
        incident.updates.push({ at: nowIso(), author: user.name, body: String(body.body || "Resolved manually.").slice(0, 2000) });
        audit(user, "incident.resolve", incident.title); save();
        return sendJson(res, 200, { incident });
      }
    }

    // Maintenance windows
    if (parts[1] === "maintenance") {
      if (method === "GET") {
        const user = requireRole(req, res, "viewer"); if (!user) return;
        return sendJson(res, 200, { maintenance: state().maintenance });
      }
      const user = requireRole(req, res, "editor"); if (!user) return;
      if (method === "POST" && !parts[2]) {
        const { window, errors } = validateMaintenanceInput(body);
        if (errors.length) return sendJson(res, 400, { error: errors.join("; ") });
        const entry = { id: id("mnt"), ...window, createdAt: nowIso(), createdBy: user.email };
        state().maintenance.push(entry);
        audit(user, "maintenance.create", entry.title); save();
        return sendJson(res, 201, { maintenance: entry });
      }
      const entry = state().maintenance.find((m) => m.id === parts[2]);
      if (!entry) return sendJson(res, 404, { error: "maintenance window not found" });
      if (method === "PUT") {
        const { window, errors } = validateMaintenanceInput(body, entry);
        if (errors.length) return sendJson(res, 400, { error: errors.join("; ") });
        Object.assign(entry, window); audit(user, "maintenance.update", entry.title); save();
        return sendJson(res, 200, { maintenance: entry });
      }
      if (method === "DELETE") {
        state().maintenance = state().maintenance.filter((m) => m.id !== entry.id);
        audit(user, "maintenance.delete", entry.title); save();
        return sendJson(res, 200, { ok: true });
      }
    }

    // Webhooks
    if (parts[1] === "webhooks") {
      if (method === "GET" && !parts[2]) {
        const user = requireRole(req, res, "viewer"); if (!user) return;
        return sendJson(res, 200, { webhooks: state().webhooks.map(alerts.publicWebhook),
          deliveries: [...state().deliveries].reverse().slice(0, 50) });
      }
      const user = requireRole(req, res, "editor"); if (!user) return;
      if (method === "POST" && !parts[2]) {
        let parsed;
        try { parsed = new URL(body.url); } catch { return sendJson(res, 400, { error: "a valid webhook URL is required" }); }
        if (!["http:", "https:"].includes(parsed.protocol)) return sendJson(res, 400, { error: "webhook URL must be http(s)" });
        const webhook = { id: id("whk"), name: String(body.name || "Webhook").slice(0, 80), url: parsed.toString(),
          secret: "whsec_" + crypto.randomBytes(18).toString("base64url"), enabled: body.enabled !== false, createdAt: nowIso() };
        state().webhooks.push(webhook);
        audit(user, "webhook.create", webhook.name); save();
        return sendJson(res, 201, { webhook: alerts.publicWebhook(webhook), secret: webhook.secret });
      }
      const webhook = state().webhooks.find((w) => w.id === parts[2]);
      if (!webhook) return sendJson(res, 404, { error: "webhook not found" });
      if (method === "DELETE") {
        state().webhooks = state().webhooks.filter((w) => w.id !== webhook.id);
        audit(user, "webhook.delete", webhook.name); save();
        return sendJson(res, 200, { ok: true });
      }
      if (method === "POST" && parts[3] === "test") {
        const record = await alerts.deliverWithRetry(state(), webhook,
          alerts.buildPayload("test", null, null, { message: "PulseBeacon test delivery" }), { attempts: 1 });
        audit(user, "webhook.test", webhook.name); save();
        return sendJson(res, 200, { delivery: record });
      }
    }

    // Status pages (admin CRUD; public reads handled above)
    if (parts[1] === "status-pages") {
      if (method === "GET" && !parts[2]) {
        const user = requireRole(req, res, "viewer"); if (!user) return;
        return sendJson(res, 200, { statusPages: state().statusPages });
      }
      const user = requireRole(req, res, "editor"); if (!user) return;
      if (method === "POST" && !parts[2]) {
        const { page, errors } = validateStatusPageInput(body);
        if (errors.length) return sendJson(res, 400, { error: errors.join("; ") });
        if (state().statusPages.some((p) => p.slug === page.slug)) return sendJson(res, 409, { error: "slug already in use" });
        const entry = { id: id("stp"), ...page, createdAt: nowIso() };
        state().statusPages.push(entry);
        audit(user, "status-page.create", entry.slug); save();
        return sendJson(res, 201, { statusPage: entry });
      }
      const entry = state().statusPages.find((p) => p.id === parts[2]);
      if (!entry) return sendJson(res, 404, { error: "status page not found" });
      if (method === "PUT") {
        const { page, errors } = validateStatusPageInput(body, entry);
        if (errors.length) return sendJson(res, 400, { error: errors.join("; ") });
        if (state().statusPages.some((p) => p.slug === page.slug && p.id !== entry.id)) return sendJson(res, 409, { error: "slug already in use" });
        Object.assign(entry, page); audit(user, "status-page.update", entry.slug); save();
        return sendJson(res, 200, { statusPage: entry });
      }
      if (method === "DELETE") {
        state().statusPages = state().statusPages.filter((p) => p.id !== entry.id);
        audit(user, "status-page.delete", entry.slug); save();
        return sendJson(res, 200, { ok: true });
      }
    }

    // Users (admin) and API tokens (self)
    if (parts[1] === "users") {
      const user = requireRole(req, res, "admin"); if (!user) return;
      if (method === "GET") return sendJson(res, 200, { users: state().users.map(auth.publicUser) });
      if (method === "POST" && !parts[2]) {
        if (!isEmail(body.email)) return sendJson(res, 400, { error: "a valid email is required" });
        if (!body.password || String(body.password).length < 10) return sendJson(res, 400, { error: "password must be at least 10 characters" });
        if (state().users.some((u) => u.email === String(body.email).toLowerCase())) return sendJson(res, 409, { error: "email already registered" });
        const created = auth.createUser(state(), { email: body.email, name: body.name, role: body.role, password: body.password });
        audit(user, "user.create", created.email + " (" + created.role + ")"); save();
        return sendJson(res, 201, { user: auth.publicUser(created) });
      }
      const target = state().users.find((u) => u.id === parts[2]);
      if (!target) return sendJson(res, 404, { error: "user not found" });
      if (method === "PUT") {
        if (body.role && auth.ROLES[body.role]) target.role = body.role;
        if (body.name) target.name = String(body.name).slice(0, 80);
        audit(user, "user.update", target.email); save();
        return sendJson(res, 200, { user: auth.publicUser(target) });
      }
      if (method === "DELETE") {
        if (target.id === user.id) return sendJson(res, 400, { error: "you cannot delete your own account" });
        if (target.role === "admin" && state().users.filter((u) => u.role === "admin").length <= 1) {
          return sendJson(res, 400, { error: "cannot delete the last admin" });
        }
        state().users = state().users.filter((u) => u.id !== target.id);
        state().sessions = state().sessions.filter((s) => s.userId !== target.id);
        state().tokens = state().tokens.filter((t) => t.userId !== target.id);
        audit(user, "user.delete", target.email); save();
        return sendJson(res, 200, { ok: true });
      }
    }
    if (parts[1] === "tokens") {
      const user = requireRole(req, res, "viewer"); if (!user) return;
      if (method === "GET") {
        const list = state().tokens.filter((t) => user.role === "admin" || t.userId === user.id);
        return sendJson(res, 200, { tokens: list.map(auth.publicToken) });
      }
      if (method === "POST" && !parts[2]) {
        const { raw, token } = auth.createApiToken(state(), user.id, String(body.name || "API token").slice(0, 80));
        audit(user, "token.create", token.name); save();
        return sendJson(res, 201, { token: auth.publicToken(token), secret: raw });
      }
      if (method === "DELETE" && parts[2]) {
        const token = state().tokens.find((t) => t.id === parts[2]);
        if (!token || (user.role !== "admin" && token.userId !== user.id)) return sendJson(res, 404, { error: "token not found" });
        state().tokens = state().tokens.filter((t) => t.id !== token.id);
        audit(user, "token.delete", token.name); save();
        return sendJson(res, 200, { ok: true });
      }
    }

    // Backup, export, audit
    if (parts[1] === "export" && method === "GET") {
      const user = requireRole(req, res, "admin"); if (!user) return;
      if (parts[2] === "monitors.csv" || parts[2] === "checks.csv") {
        securityHeaders(res);
        res.writeHead(200, { "content-type": "text/csv; charset=utf-8",
          "content-disposition": "attachment; filename=\"" + parts[2] + "\"" });
        return res.end(parts[2] === "monitors.csv" ? monitorsCsv(state()) : checksCsv(state()));
      }
      audit(user, "backup.export", ""); save();
      return sendJson(res, 200, exportBackup(state()));
    }
    if (parts[1] === "import" && method === "POST") {
      const user = requireRole(req, res, "admin"); if (!user) return;
      const problem = validateBackup(body);
      if (problem) return sendJson(res, 400, { error: problem });
      store.replace(body);
      engine.audit(state(), user.email, "backup.import", "");
      store.save();
      return sendJson(res, 200, { ok: true, monitors: state().monitors.length, users: state().users.length });
    }
    if (parts[1] === "audit" && method === "GET") {
      const user = requireRole(req, res, "admin"); if (!user) return;
      return sendJson(res, 200, { audit: [...state().audit].reverse().slice(0, 200) });
    }
    return sendJson(res, 404, { error: "unknown API route" });
  }

  function serveStatic(req, res, url) {
    let pathname = decodeURIComponent(url.pathname);
    if (pathname === "/") pathname = "/index.html";
    const filePath = path.normalize(path.join(PUBLIC_DIR, pathname));
    if (!filePath.startsWith(PUBLIC_DIR) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      // SPA fallback for hash-less deep links
      const index = path.join(PUBLIC_DIR, "index.html");
      securityHeaders(res);
      res.writeHead(200, { "content-type": MIME[".html"] });
      return res.end(fs.readFileSync(index));
    }
    securityHeaders(res);
    const ext = path.extname(filePath);
    res.writeHead(200, { "content-type": MIME[ext] || "application/octet-stream",
      "cache-control": ext === ".html" ? "no-cache" : "public, max-age=3600" });
    res.end(fs.readFileSync(filePath));
  }

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, "http://" + (req.headers.host || "localhost"));
      if (url.pathname.startsWith("/api/")) {
        if (!rateLimit(req, "api", 600, 60000)) return sendJson(res, 429, { error: "rate limited" });
        return await handleApi(req, res, url);
      }
      if (req.method !== "GET") { securityHeaders(res); res.writeHead(405); return res.end("method not allowed"); }
      return serveStatic(req, res, url);
    } catch (e) {
      console.error("request failed:", e);
      if (!res.headersSent) sendJson(res, e.message === "invalid JSON body" || e.message === "body too large" ? 400 : 500,
        { error: e.message || "internal error" });
    }
  });

  let timer = null;
  function startScheduler(intervalMs = 5000) {
    if (timer) return;
    const tick = () => engine.schedulerTick(state(), { allowPrivate })
      .then(() => store.saveSoon()).catch((e) => console.error("scheduler tick failed:", e.message));
    timer = setInterval(tick, intervalMs);
    if (timer.unref) timer.unref();
    tick();
  }
  function stopScheduler() { if (timer) { clearInterval(timer); timer = null; } }
  return { server, store, startScheduler, stopScheduler };
}

if (require.main === module) {
  const port = Number(process.env.PORT || 3001);
  const app = createApp();
  app.server.listen(port, () => {
    console.log("PulseBeacon listening on http://localhost:" + port);
    if (app.store.state.users.length === 0) console.log("First run: open the UI to create the admin account.");
  });
  app.startScheduler();
  const shutdown = () => { app.stopScheduler(); app.store.save(); app.server.close(() => process.exit(0)); };
  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
}
module.exports = { createApp };
