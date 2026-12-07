import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import test from "node:test";

const lintScript = fileURLToPath(new URL("./lint.mjs", import.meta.url));

function runLint(source) {
  const cwd = mkdtempSync(path.join(os.tmpdir(), "fixhub-lint-"));
  try {
    mkdirSync(path.join(cwd, "src"));
    writeFileSync(path.join(cwd, "src", "fixture.ts"), source);
    return spawnSync(process.execPath, [lintScript], {
      cwd,
      encoding: "utf8",
      timeout: 5_000,
    });
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}

test("lint CLI accepts CRLF and tabs inside TypeScript statements", () => {
  for (const source of [
    "const value = 1;\r\n",
    'const message = "value\\twith tab";\n',
  ]) {
    const result = runLint(source);
    assert.ifError(result.error);
    assert.equal(result.status, 0, result.stderr);
  }
});

test("lint CLI rejects tabs anywhere in leading TypeScript indentation", () => {
  for (const source of [
    "\tconst value = 1;\n",
    "  \tconst value = 1;\r\n",
  ]) {
    const result = runLint(source);
    assert.ifError(result.error);
    assert.equal(result.status, 1, result.stdout + result.stderr);
    assert.match(result.stderr, /fixture\.ts:1: Hard tab indentation detected/);
  }
});

test("lint CLI rejects trailing whitespace while allowing CRLF", () => {
  const result = runLint("const value = 1;  \r\n");
  assert.ifError(result.error);
  assert.equal(result.status, 1, result.stdout + result.stderr);
  assert.match(result.stderr, /fixture\.ts:1: Trailing whitespace detected/);
});
