"use strict";
const test = require("node:test");
const { execFileSync } = require("node:child_process");
const path = require("node:path");

test("analytics dashboard and SQLite contract", { skip: Number(process.versions.node.split(".")[0]) < 24 }, () => {
  const cwd = path.join(__dirname, "..", "analytics");
  execFileSync(process.execPath, ["--check", "public/app.js"], {cwd});
  const env = {...process.env};
  delete env.NODE_TEST_CONTEXT;
  execFileSync(process.execPath, ["--test", "tests/backend.test.mjs"], {cwd,env,stdio:"inherit"});
});
