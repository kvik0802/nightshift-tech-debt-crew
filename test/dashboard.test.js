import assert from "node:assert/strict";
import { cpSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createDashboardServer, readStatus } from "../src/dashboard.js";

function fixtureDir() {
  const dir = mkdtempSync(join(tmpdir(), "nightshift-dash-"));
  cpSync(join(process.cwd(), "src"), join(dir, "src"), { recursive: true });
  mkdirSync(join(dir, "runs"), { recursive: true });
  const now = new Date().toISOString();
  writeFileSync(join(dir, "runs", "nightshift.log"), [
    `${now} Night shift started (once=true)`,
    `${now} Scout: 4 issue(s) open, 4 pending`,
    `${now} Fixer: fixed local:greeting.js:unusedTempOne via deterministic`,
    `${now} Verifier: fixedCount=1 openIssues=3 gate=local-scan`
  ].join("\n"));
  writeFileSync(join(dir, "runs", "state.json"), JSON.stringify({
    completedKeys: ["local:greeting.js:unusedTempOne"],
    skippedKeys: ["local:greeting.js:needsHumanJudgement"],
    fixed: [{ key: "local:greeting.js:unusedTempOne", mode: "deterministic", at: now }]
  }));
  writeFileSync(join(dir, "runs", "morning-report.md"), "# Morning report\nfixed 1");
  writeFileSync(join(dir, "runs", "checkpoints.jsonl"),
    `${JSON.stringify({ phase: "after_superstep", superstep: 3, next: ["report"] })}\n`);
  return dir;
}

test("dashboard elapsed measures the longest run segment, not later demo appends", () => {
  const dir = mkdtempSync(join(tmpdir(), "nightshift-dash-span-"));
  mkdirSync(join(dir, "runs"), { recursive: true });
  writeFileSync(join(dir, "runs", "nightshift.log"), [
    "2026-12-19T19:00:00.000Z Night shift started (once=false, hours=6, poll=60000ms)",
    "2026-12-20T01:00:00.000Z Night shift ended. Morning report: runs/morning-report.md",
    "2026-12-23T10:00:00.000Z Night shift started (once=true, hours=6, poll=60000ms)",
    "2026-12-23T10:00:05.000Z Night shift ended. Morning report: runs/morning-report.md",
    ""
  ].join("\n"));
  const status = readStatus(dir);
  assert.equal(status.elapsedMs, 6 * 3600_000);
  assert.equal(status.running, false);
});

test("dashboard status reflects the real run files", () => {
  const status = readStatus(fixtureDir());
  assert.equal(status.counts.fixed, 1);
  assert.equal(status.counts.parked, 1);
  assert.equal(status.agents.fixer.status, "WORKING");
  assert.equal(status.agents.scout.status, "WORKING");
  assert.equal(status.lastCheckpoint.superstep, 3);
  assert.match(status.report, /Morning report/);
});

test("dashboard serves the page and the status API", async () => {
  const server = createDashboardServer(fixtureDir());
  await new Promise((resolveListen) => server.listen(0, resolveListen));
  try {
    const { port } = server.address();
    const page = await fetch(`http://127.0.0.1:${port}/`);
    assert.equal(page.status, 200);
    assert.match(await page.text(), /Nightshift Tech-Debt Crew/);
    const api = await fetch(`http://127.0.0.1:${port}/api/status`);
    assert.equal(api.status, 200);
    const data = await api.json();
    assert.equal(data.counts.fixed, 1);
    assert.equal(data.counts.parked, 1);
    // Gate label depends on host env (local-scan offline, OK/UNKNOWN live);
    // the contract is that the field is always present.
    assert.ok(typeof data.gate === "string" && data.gate.length > 0);
  } finally {
    server.close();
  }
});
