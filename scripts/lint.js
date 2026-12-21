"use strict";
// Zero-dependency lint: syntax-check every JS file, then scan for secrets and
// absolute asset paths that would break GitHub Pages project sites.
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const root = path.join(__dirname, "..");
const skip = new Set(["node_modules", ".git", "data"]);
let failures = 0;

function walk(dir, out) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (skip.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}
const files = walk(root, []);
for (const file of files.filter((f) => f.endsWith(".js"))) {
  try { execFileSync(process.execPath, ["--check", file], { stdio: "pipe" }); }
  catch (e) { failures++; console.error("syntax: " + path.relative(root, file) + "\n" + e.stderr); }
}
const secretPatterns = [
  /ghp_[A-Za-z0-9]{20,}/, /gho_[A-Za-z0-9]{20,}/, /github_pat_[A-Za-z0-9_]{20,}/,
  /AKIA[0-9A-Z]{16}/, /-----BEGIN (RSA |EC )?PRIVATE KEY-----/, /sk-[A-Za-z0-9]{32,}/
];
for (const file of files.filter((f) => /\.(js|json|md|yml|yaml|html|css|txt)$/.test(f))) {
  const text = fs.readFileSync(file, "utf8");
  for (const pattern of secretPatterns) {
    if (pattern.test(text)) { failures++; console.error("possible secret in " + path.relative(root, file) + ": " + pattern); }
  }
}
const indexHtml = path.join(root, "public", "index.html");
if (fs.existsSync(indexHtml)) {
  const html = fs.readFileSync(indexHtml, "utf8");
  if (/(?:href|src)="\/(?!\/)/.test(html)) {
    failures++;
    console.error("public/index.html uses an absolute asset path; GitHub Pages project sites need relative paths");
  }
}
if (failures) { console.error("lint failed with " + failures + " problem(s)"); process.exit(1); }
console.log("lint ok (" + files.filter((f) => f.endsWith(".js")).length + " JS files syntax-checked, secret scan clean)");
