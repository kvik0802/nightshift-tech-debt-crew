import assert from "node:assert/strict";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fixIssue } from "../src/fixer.js";
import { farewell, greeting, welcomeBadge, welcomeCta, welcomeTitle } from "../src/greeting.js";
import { scanUnusedVariables } from "../src/scanner.js";
import { fetchQualityGate, fetchSonarIssues } from "../src/sonar.js";
import { runWorkflowOnce } from "../src/workflow.js";

test("greeting behaviour is pinned (a bad fix must fail)", () => {
  assert.equal(greeting("Ada"), "Hello, Ada!");
  assert.equal(farewell("Ada"), "Goodbye, Ada!");
  assert.equal(welcomeBadge(), "Welcome to the night shift");
  assert.equal(welcomeTitle(), "Welcome to the night shift");
  assert.equal(welcomeCta(), "Welcome to the night shift");
});

test("fixer hoists a duplicated literal into a constant (S1192)", () => {
  const dir = mkdtempSync(join(tmpdir(), "nightshift-dup-"));
  mkdirSync(join(dir, "src"), { recursive: true });
  writeFileSync(join(dir, "src", "sample.js"), 'export const a = "night shift rules";\nexport const b = "night shift rules";\n');
  const result = fixIssue(
    { key: "d1", rule: "javascript:S1192", file: "sample.js", line: 1, name: "", message: 'Define a constant instead of duplicating this literal "night shift rules" 2 times.' },
    { baseDir: dir }
  );
  assert.equal(result.status, "fixed");
  const fixed = readFileSync(join(dir, "src", "sample.js"), "utf8");
  assert.match(fixed, /const DUPLICATED_LITERAL = "night shift rules";/);
  assert.equal((fixed.match(/"night shift rules"/g) ?? []).length, 1);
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

test("fixer parks unknown rules for a human instead of claiming success", () => {
  const dir = mkdtempSync(join(tmpdir(), "nightshift-fix-"));
  mkdirSync(join(dir, "src"), { recursive: true });
  writeFileSync(join(dir, "src", "sample.js"), "export const answer = 42;\n");
  const skipped = fixIssue(
    { key: "x1", rule: "S9999", file: "sample.js", line: 1, name: "missingName", message: "?" },
    { baseDir: dir }
  );
  assert.equal(skipped.status, "skipped");
  const noName = fixIssue({ key: "x2", rule: "S6060", file: "sample.js", line: 1, name: "", message: "?" }, { baseDir: dir });
  assert.equal(noName.status, "skipped");
  assert.equal(readFileSync(join(dir, "src", "sample.js"), "utf8"), "export const answer = 42;\n");
});

test("SonarQube client maps issues and gate status (mocked fetch)", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => ({
    ok: true,
    json: async () => url.includes("issues/search")
      ? { issues: [{ key: "AX1", rule: "javascript:S1481", component: "proj:src/greeting.js", line: 6, message: 'Remove this unused local variable "unusedTempOne".' }] }
      : { projectStatus: { status: "OK" } }
  });
  try {
    const env = { SONAR_TOKEN: "test-token", SONAR_PROJECT_KEY: "proj", SONAR_HOST: "https://sonarcloud.io" };
    const issues = await fetchSonarIssues(env);
    assert.equal(issues.length, 1);
    assert.equal(issues[0].file, "src/greeting.js");
    assert.equal(issues[0].name, "unusedTempOne");
    assert.equal(await fetchQualityGate(env), "OK");
  } finally {
    globalThis.fetch = originalFetch;
  }
});
