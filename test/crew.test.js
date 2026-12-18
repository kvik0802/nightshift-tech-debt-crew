import assert from "node:assert/strict";
import { cpSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { farewell, greeting } from "../src/greeting.js";
import { scanUnusedVariables } from "../src/scanner.js";
import { runWorkflowOnce } from "../src/workflow.js";

test("greeting behaviour is pinned (a bad fix must fail)", () => {
  assert.equal(greeting("Ada"), "Hello, Ada!");
  assert.equal(farewell("Ada"), "Goodbye, Ada!");
});

test("offline scanner finds the seeded unused variables", () => {
  const issues = scanUnusedVariables(join(process.cwd(), "src"));
  assert.ok(issues.length >= 1, "expected at least one seeded issue");
  assert.ok(issues.every((issue) => issue.rule === "S1481"));
});

test("one workflow cycle fixes exactly one issue and records it once", async () => {
  const dir = mkdtempSync(join(tmpdir(), "nightshift-test-"));
  cpSync(join(process.cwd(), "src"), join(dir, "src"), { recursive: true });
  const before = scanUnusedVariables(join(dir, "src")).length;
  assert.ok(before >= 1);

  const result = await runWorkflowOnce(dir);
  assert.equal(result.status, "succeeded");

  const after = scanUnusedVariables(join(dir, "src")).length;
  assert.equal(after, before - 1);

  const state = JSON.parse(readFileSync(join(dir, "runs", "state.json"), "utf8"));
  assert.equal(state.completedKeys.length, 1);
  assert.equal(state.fixed.length, 1);
});
