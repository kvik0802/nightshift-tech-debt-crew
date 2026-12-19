import { existsSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { appendLog, ensureRunsDir, loadState } from "./runStore.js";
import { resumeWorkflowFromDisk, runWorkflowOnce } from "./workflow.js";

try {
  if (existsSync(".env")) process.loadEnvFile(".env");
} catch {
  // Node versions without loadEnvFile: export vars in your shell instead.
}

const args = new Set(process.argv.slice(2));
const hangFixer = args.has("--hang-fixer");
const once = args.has("--once") || hangFixer;
const resume = args.has("--resume");
const hours = Number(process.env.NIGHT_HOURS || 6);
const pollMs = Number(process.env.POLL_INTERVAL_MS || 60_000);
const baseDir = process.cwd();

function extractReport(result) {
  if (typeof result.output === "string") return result.output;
  const steps = result.steps ?? [];
  const step = [...steps].reverse().find((candidate) => ["final", "report"].includes(candidate.nodeId));
  const content = step?.output?.content ?? step?.output ?? null;
  if (typeof content === "string") return content;
  if (content) return JSON.stringify(content, null, 2);
  return `Night shift finished. Run status: ${result.status}. See runs/nightshift.log`;
}

function writeMorningReport(result) {
  ensureRunsDir(baseDir);
  const state = loadState(baseDir);
  const uniqueFixed = [...new Map(state.fixed.map((entry) => [entry.key, entry])).values()];
  const body = [
    `# 🌙 Morning report — ${new Date().toISOString()}`,
    "",
    extractReport(result),
    "",
    "## Honest details",
    "",
    `- Issues fixed (cumulative): ${uniqueFixed.length}`,
    ...uniqueFixed.map((entry) => `- ${entry.key} via ${entry.mode} at ${entry.at}`),
    "- Woohooing aside: anything the crew could not fix safely was left open for a human. Check runs/nightshift.log.",
    ""
  ].join("\n");
  writeFileSync(join(baseDir, "runs", "morning-report.md"), body, "utf8");
  return body;
}

const sleep = (ms) => new Promise((resolveSleep) => setTimeout(resolveSleep, ms));

async function main() {
  ensureRunsDir(baseDir);
  appendLog(baseDir, `Night shift ${hangFixer ? "crash-demo child" : "started"} (once=${once}, hours=${hours}, poll=${pollMs}ms)`);
  if (!hangFixer && !once) {
    const deadlineAt = new Date(Date.now() + hours * 3600_000).toISOString();
    writeFileSync(join(baseDir, "runs", "night.pid"), JSON.stringify({ pid: process.pid, startedAt: new Date().toISOString(), deadlineAt }));
  }

  if (hangFixer) {
    await runWorkflowOnce(baseDir, { hangFixer: true });
    return;
  }

  const deadline = Date.now() + hours * 3600_000;
  let cycle = 0;
  for (;;) {
    cycle += 1;
    let result;
    if (resume && cycle === 1) {
      try {
        result = await resumeWorkflowFromDisk(baseDir);
      } catch (resumeError) {
        appendLog(baseDir, `resume failed (${resumeError.message}); starting fresh cycle`);
        result = await runWorkflowOnce(baseDir);
      }
    } else {
      result = await runWorkflowOnce(baseDir);
    }
    appendLog(baseDir, `Cycle ${cycle} done: status=${result.status} fixedTotal=${loadState(baseDir).fixed.length}`);
    writeMorningReport(result);
    if (once) break;
    const remaining = deadline - Date.now();
    if (remaining <= 0) break;
    const wait = Math.min(pollMs, remaining);
    appendLog(baseDir, `Night shift heartbeat: waiting ${Math.round(wait / 1000)}s (no human needed)`);
    await sleep(wait);
    if (Date.now() >= deadline) break;
  }
  appendLog(baseDir, "Night shift ended. Morning report: runs/morning-report.md");
  if (!hangFixer && !once) rmSync(join(baseDir, "runs", "night.pid"), { force: true });
}

main().catch((error) => {
  appendLog(baseDir, `Night shift crashed, checkpoint kept for resume: ${error.message}`);
  console.error(error);
  process.exitCode = 1;
});
