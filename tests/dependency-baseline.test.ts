import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(import.meta.url);
const { gte } = require("semver") as { gte: (version: string, floor: string) => boolean };
const manifest = JSON.parse(readFileSync("package.json", "utf8"));
const lock = JSON.parse(readFileSync("package-lock.json", "utf8"));

test("Next.js stays above the November 2026 security release floor", () => {
  assert.ok(gte(lock.packages["node_modules/next"].version, "16.4.5"));
});

test("Zod stays above the oversized collection validation security floor", () => {
  assert.ok(gte(lock.packages["node_modules/zod"].version, "4.6.6"));
});

test("Next.js and its ESLint configuration use matching locked versions", () => {
  assert.equal(manifest.dependencies.next, manifest.devDependencies["eslint-config-next"]);
  for (const name of ["next", "eslint-config-next"]) {
    assert.equal(lock.packages[`node_modules/${name}`].version, manifest.dependencies[name] ?? manifest.devDependencies[name]);
  }
});

test("CI uses Node 24 to match the current production runtime line", () => {
  const workflow = readFileSync(".github/workflows/ci.yml", "utf8");
  assert.match(workflow, /^\s+node-version: ["']?24(?:\.x)?["']?\s*$/m);
});
