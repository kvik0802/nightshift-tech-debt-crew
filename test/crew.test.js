import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fixIssue } from "../src/fixer.js";
import { farewell, greeting, welcomeBadge, welcomeCta, welcomeTitle } from "../src/greeting.js";
import { scanDuplicateLiterals, scanUnusedVariables } from "../src/scanner.js";
import { failingTestIssues } from "../src/testScout.js";
import { defensePostcheck, defensePrecheck } from "../src/defense.js";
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
  // Name-agnostic: Tirion may choose a better constant name than the
  // deterministic fallback; what matters is one declaration + no duplicates.
  assert.match(fixed, /const [A-Za-z_$][\w$]* = "night shift rules";/);
  assert.equal((fixed.match(/"night shift rules"/g) ?? []).length, 1);
});

test("fixer hoists a literal containing quotes, even in single quotes", () => {
  const dir = mkdtempSync(join(tmpdir(), "nightshift-quoted-"));
  mkdirSync(join(dir, "src"), { recursive: true });
  const literal = '<div class="count"><b>';
  writeFileSync(
    join(dir, "src", "sample.js"),
    [`const a = '${literal}';`, `const b = '${literal}';`, `const c = '${literal}';`, ""].join("\n")
  );
  const result = fixIssue(
    {
      key: "q1",
      rule: "javascript:S1192",
      file: "sample.js",
      line: 1,
      name: literal,
      message: `Define a constant instead of duplicating this literal "${literal}" 3 times.`
    },
    { baseDir: dir }
  );
  assert.equal(result.status, "fixed");
  const fixed = readFileSync(join(dir, "src", "sample.js"), "utf8");
  // Constant declared once + three uses (name may differ under Tirion);
  // the raw literal is fully gone.
  const constName = /const ([A-Za-z_$][\w$]*) = /.exec(fixed)?.[1];
  assert.ok(constName, "expected a hoisted constant");
  assert.equal((fixed.match(new RegExp(constName, "g")) ?? []).length, 4);
  assert.equal((fixed.split(literal).length - 1), 0);
  assert.match(fixed, /const [A-Za-z_$][\w$]* = "<div class=\\"count\\"><b>";/);
});

test("offline scanner finds unused variables in a sample file", () => {
  const dir = mkdtempSync(join(tmpdir(), "nightshift-scan-"));
  mkdirSync(join(dir, "src"), { recursive: true });
  writeFileSync(join(dir, "src", "sample.js"), "export function f() {\n  const unusedThing = \"x\";\n  return 1;\n}\n");
  const issues = scanUnusedVariables(join(dir, "src"));
  assert.equal(issues.length, 1);
  assert.equal(issues[0].name, "unusedThing");
  assert.equal(issues[0].rule, "S1481");
});

test("offline scanner finds duplicate string literals in a sample file", () => {
  const dir = mkdtempSync(join(tmpdir(), "nightshift-dup-scan-"));
  mkdirSync(join(dir, "src"), { recursive: true });
  writeFileSync(
    join(dir, "src", "sample.js"),
    [
      'export const a = "Welcome to the night shift";',
      'export const b = "Welcome to the night shift";',
      'export const c = "Welcome to the night shift";',
      ""
    ].join("\n")
  );
  const issues = scanDuplicateLiterals(join(dir, "src"));
  const seeded = issues.find((issue) => issue.name === "Welcome to the night shift");
  assert.ok(seeded, "expected the duplicated literal to be flagged");
  assert.equal(seeded.rule, "S1192");
  assert.equal(seeded.file, "sample.js");
  assert.equal(seeded.line, 1);
  assert.ok(seeded.message.includes('"Welcome to the night shift"'));
  assert.ok(issues.every((issue) => issue.rule === "S1192"));
});

test("duplicate-literal scanner flags only 10+ char literals used 3+ times in one file", () => {
  const dir = mkdtempSync(join(tmpdir(), "nightshift-dupscan-"));
  mkdirSync(join(dir, "src"), { recursive: true });
  writeFileSync(
    join(dir, "src", "sample.js"),
    [
      'export const a = "long duplicated literal here";',
      "export const b = 'long duplicated literal here';",
      'export const c = "long duplicated literal here";',
      'export const d = "only twice a very long literal";',
      'export const e = "only twice a very long literal";',
      'export const f = "short one";',
      "export const g = 'short one';",
      'export const h = "short one";',
      ""
    ].join("\n")
  );
  // The same literal split across two files (2 + 1) must not be flagged.
  writeFileSync(join(dir, "src", "other.js"), 'export const i = "only twice a very long literal";\n');
  const issues = scanDuplicateLiterals(join(dir, "src"));
  assert.equal(issues.length, 1);
  const [issue] = issues;
  assert.deepEqual(
    { key: issue.key, rule: issue.rule, file: issue.file, line: issue.line, name: issue.name },
    {
      key: "dup:sample.js:long duplicated literal here",
      rule: "S1192",
      file: "sample.js",
      line: 1,
      name: "long duplicated literal here"
    }
  );
  assert.equal(
    issue.message,
    'Define a constant instead of duplicating this literal "long duplicated literal here" 3 times.'
  );
});

test("one workflow cycle fixes exactly one issue and records it once", async () => {
  const dir = mkdtempSync(join(tmpdir(), "nightshift-test-"));
  mkdirSync(join(dir, "src"), { recursive: true });
  writeFileSync(
    join(dir, "src", "sample.js"),
    "export function hello(name) {\n  const unusedTemp = \"please-remove\";\n  return `Hello, ${name}!`;\n}\n"
  );
  const before = scanUnusedVariables(join(dir, "src")).length;
  assert.equal(before, 1);

  const result = await runWorkflowOnce(dir);
  assert.equal(result.status, "succeeded");

  const after = scanUnusedVariables(join(dir, "src")).length;
  assert.equal(after, before - 1);

  const state = JSON.parse(readFileSync(join(dir, "runs", "state.json"), "utf8"));
  assert.equal(state.completedKeys.length, 1);
  assert.equal(state.fixed.length, 1);
});

test("test scout flags failing tests as TEST issues mapped to source files", () => {
  const dir = mkdtempSync(join(tmpdir(), "nightshift-testscout-"));
  mkdirSync(join(dir, "src"), { recursive: true });
  mkdirSync(join(dir, "test"), { recursive: true });
  writeFileSync(join(dir, "src", "buggy-demo.js"), "export function calculateDiscount(price, percent) {\n  return price - percent;\n}\n");
  writeFileSync(
    join(dir, "test", "buggy-demo.test.js"),
    "import assert from \"node:assert/strict\";\nimport { test } from \"node:test\";\nimport { calculateDiscount } from \"../src/buggy-demo.js\";\ntest(\"discount\", () => assert.equal(calculateDiscount(1000, 10), 900));\n"
  );
  writeFileSync(join(dir, "package.json"), "{\"type\":\"module\"}\n");
  const issues = failingTestIssues(dir);
  assert.equal(issues.length, 1);
  assert.equal(issues[0].rule, "TEST");
  assert.equal(issues[0].file, "buggy-demo.js");
});

test("defense precheck blocks sensitive files, traversal, and an open circuit breaker", () => {
  const dir = mkdtempSync(join(tmpdir(), "nightshift-defense-"));
  mkdirSync(join(dir, "runs"), { recursive: true });
  const sensitive = defensePrecheck({ baseDir: dir, issue: { file: ".env", rule: "S1481", name: "x" } });
  assert.equal(sensitive.allowed, false);
  const traversal = defensePrecheck({ baseDir: dir, issue: { file: "../outside.js", rule: "S1481", name: "x" } });
  assert.equal(traversal.allowed, false);
  const clean = defensePrecheck({ baseDir: dir, issue: { file: "sample.js", rule: "S1481", name: "x" } });
  assert.equal(clean.allowed, true);
  writeFileSync(join(dir, "runs", "state.json"), JSON.stringify({ defenseFailures: 3 }));
  const tripped = defensePrecheck({ baseDir: dir, issue: { file: "sample.js", rule: "S1481", name: "x" } });
  assert.equal(tripped.allowed, false);
  assert.match(tripped.reasons.join("; "), /circuit breaker/);
});

test("defense postcheck blocks secrets, dangerous code, and oversized changes", () => {
  const before = "export const a = 1;\n";
  const withSecret = defensePostcheck({ beforeText: before, afterText: before + "export const t = 'SONAR_TOKEN=abcdef123456';\n" });
  assert.equal(withSecret.allowed, false);
  const withEval = defensePostcheck({ beforeText: before, afterText: before + "eval('1+1');\n" });
  assert.equal(withEval.allowed, false);
  const oversized = defensePostcheck({
    beforeText: before,
    afterText: before + Array.from({ length: 90 }, (_, i) => `export const v${i} = ${i};`).join("\n") + "\n"
  });
  assert.equal(oversized.allowed, false);
  const clean = defensePostcheck({ beforeText: before, afterText: "export const a = 2;\n" });
  assert.equal(clean.allowed, true);
});

test("verifier reverts a fix and parks it when the test suite fails", async () => {
  const dir = mkdtempSync(join(tmpdir(), "nightshift-reject-"));
  mkdirSync(join(dir, "src"), { recursive: true });
  mkdirSync(join(dir, "test"), { recursive: true });
  const sample = "export function hello(name) {\n  const unusedTemp = \"please-remove\";\n  return `Hello, ${name}!`;\n}\n";
  writeFileSync(join(dir, "src", "sample.js"), sample);
  // Deliberately wrong expectation: the suite fails before and after the fix,
  // so the verifier must not record the fix as done and must restore the file.
  writeFileSync(
    join(dir, "test", "crew.test.js"),
    "import assert from \"node:assert/strict\";\nimport { test } from \"node:test\";\nimport { hello } from \"../src/sample.js\";\ntest(\"wrong expectation\", () => assert.equal(hello(\"Ada\"), \"Goodbye, Ada!\"));\n"
  );
  const result = await runWorkflowOnce(dir);
  assert.equal(result.status, "succeeded");
  assert.equal(readFileSync(join(dir, "src", "sample.js"), "utf8"), sample);
  const state = JSON.parse(readFileSync(join(dir, "runs", "state.json"), "utf8"));
  assert.equal(state.completedKeys.length, 0);
  assert.equal(state.skippedKeys.length, 1);
  assert.match(state.skipped[0].reason, /test suite failed/);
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
