#!/usr/bin/env node
"use strict";
const { runCli } = require("../src/cli");
runCli(process.argv.slice(2)).then((code) => { process.exitCode = code; })
  .catch((e) => { console.error("Error:", e.message); process.exitCode = 1; });
