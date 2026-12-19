import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  AgentWorkflowRunner,
  OmegaRuntime,
  ProviderRegistry,
  ToolRegistry,
  agentStep,
  defineWorkflow,
  inputStep,
  outputStep,
  tool,
  toolStep,
  withModelFallbacks
} from "@future-agi/omega-core";
import { createLiveModel, functionModel } from "@future-agi/omega-core/testing";
import { fixIssue } from "./fixer.js";
import { scanDuplicateLiterals, scanUnusedVariables } from "./scanner.js";
import { fetchQualityGate, fetchSonarIssues, sonarConfigured } from "./sonar.js";
import { appendEffect, appendLog, loadState, recordCompleted, recordSkipped } from "./runStore.js";

const CHECKPOINT_FILE = "checkpoints.json";

export function reportModel(baseDir) {
  const scripted = scriptedReportModel(baseDir);
  if (process.env.OMEGA_LIVE_MODEL) {
    try {
      const live = createLiveModel(process.env.OMEGA_LIVE_MODEL);
      return withModelFallbacks(live, [scripted], {
        onFallback: (info) => appendLog(baseDir, `report writer fell back to scripted model: ${JSON.stringify(info).slice(0, 200)}`)
      });
    } catch (error) {
      appendLog(baseDir, `live model unavailable (${error.message}); using scripted report writer`);
    }
  }
  return scripted;
}

function scriptedReportModel(baseDir) {
  return functionModel({
    id: "morning-report-writer",
    respond: (request) => {
      const state = loadState(baseDir);
      // Prefer the verifier's own open-issue count from this run's facts
      // (live SonarQube count in live mode, offline scan otherwise).
      const requestText = JSON.stringify(request?.messages ?? "");
      const verifiedOpen = /openIssues=(\d+)/.exec(requestText)?.[1];
      let open = verifiedOpen === undefined ? -1 : Number(verifiedOpen);
      if (open < 0) {
        try {
          const srcDir = join(baseDir, "src");
          open = scanUnusedVariables(srcDir).length + scanDuplicateLiterals(srcDir).length;
        } catch {
          open = -1;
        }
      }
      const uniqueFixed = [...new Map(state.fixed.map((entry) => [entry.key, entry])).values()];
      const fixedLines = uniqueFixed.map((entry) => `- ✅ fixed ${entry.key} via ${entry.mode ?? "unknown"}`);
      const skippedLines = (state.skipped ?? []).map((entry) => `- 🧍 left for you: ${entry.key} (${entry.reason ?? "not safe to auto-fix"})`);
      return [
        "🌙 Morning report from your night-shift crew",
        ...(fixedLines.length ? fixedLines : ["- 😴 nothing needed fixing tonight; I stayed awake anyway"]),
        ...(skippedLines.length ? skippedLines : []),
        `Open issues remaining: ${open < 0 ? "unknown (scan unavailable)" : open}`,
        `Total fixed so far: ${state.completedKeys.length} · parked for a human: ${(state.skipped ?? []).length}`,
        "Confession corner: I only claim fixes I re-scanned. Anything skipped above is honestly still broken.",
        "Needs you: review the pull request before merging. Nothing was merged unattended."
      ].join("\n");
    }
  });
}

export const writerSpec = (model, baseDir) => ({
  id: "morning-report-writer",
  name: "Morning report writer",
  instructions: "Write a short, honest morning report from the facts you are given. Admit what went wrong.",
  model: model.id,
  tools: []
});

export function nightShiftWorkflow(model, baseDir) {
  return defineWorkflow({
    id: "nightshift-tech-debt-crew",
    name: "Night-shift tech-debt crew",
    steps: [
      inputStep(),
      toolStep("scout", "scout_issues", {}),
      toolStep("fixer", "fix_one_issue", { retry: { maxAttempts: 2, backoffMs: 50 } }),
      toolStep("verifier", "verify_fix", {}),
      agentStep("report", writerSpec(model, baseDir), {
        input: "FACTS: {{nodes.verifier.content.summary}}"
      }),
      outputStep("final", { inputFrom: "nodes.report.content" })
    ]
  }).workflow;
}

async function currentIssues(baseDir) {
  // CREW_SOURCE=local forces the offline scan even when SonarQube is
  // configured (useful for a night run that should work on local debt while
  // the Verifier still reports the live quality gate). Default: auto.
  if (sonarConfigured() && process.env.CREW_SOURCE !== "local") return fetchSonarIssues();
  const srcDir = join(baseDir, "src");
  return [...scanUnusedVariables(srcDir), ...scanDuplicateLiterals(srcDir)];
}

export function createTools(baseDir, { hangFixer = false } = {}) {
  const scoutIssues = tool({
    name: "scout_issues",
    description: "Find open, safely-fixable code-smell issues (SonarQube live, or offline scan).",
    inputSchema: {},
    execute: async () => {
      appendEffect(baseDir, { op: "scout-started" });
      const issues = await currentIssues(baseDir);
      const state = loadState(baseDir);
      const pending = issues.filter(
        (issue) => !state.completedKeys.includes(issue.key) && !(state.skippedKeys ?? []).includes(issue.key)
      );
      appendLog(baseDir, `Scout: ${issues.length} issue(s) open, ${pending.length} pending`);
      appendEffect(baseDir, { op: "scout-done", pending: pending.length });
      return { issues, pendingCount: pending.length };
    }
  });

  const fixOneIssue = tool({
    name: "fix_one_issue",
    description: "Hand the first pending issue to Tirion (or the deterministic fallback) and apply the fix once.",
    inputSchema: {},
    execute: async () => {
      const state = loadState(baseDir);
      const issues = await currentIssues(baseDir);
      const issue = issues.find(
        (candidate) => !state.completedKeys.includes(candidate.key) && !(state.skippedKeys ?? []).includes(candidate.key)
      );
      if (!issue) {
        appendLog(baseDir, "Fixer: nothing pending tonight");
        return { status: "no-pending" };
      }
      const idempotencyKey = `fix-${issue.key}`;
      appendEffect(baseDir, { op: "fixer-started", issueKey: issue.key, idempotencyKey });
      const result = await fixIssue(issue, { baseDir, simulateHang: hangFixer });
      if (result.status === "fixed" || result.status === "already-fixed") {
        recordCompleted(baseDir, issue.key, { mode: result.mode, file: issue.file, rule: issue.rule });
      }
      if (result.status === "skipped") {
        recordSkipped(baseDir, issue.key, { file: issue.file, rule: issue.rule, reason: result.reason });
      }
      appendEffect(baseDir, { op: "fixer-done", issueKey: issue.key, ...result });
      appendLog(baseDir, `Fixer: ${result.status} ${issue.key} via ${result.mode}`);
      return { issueKey: issue.key, ...result };
    }
  });

  const verifyFix = tool({
    name: "verify_fix",
    description: "Re-scan after the fix, record completion idempotently, and check the quality gate where configured.",
    inputSchema: {},
    execute: async () => {
      const issues = await currentIssues(baseDir);
      const state = loadState(baseDir);
      const gate = sonarConfigured() ? await fetchQualityGate().catch(() => "UNKNOWN") : "local-scan";
      const summary = `fixedCount=${state.fixed.length} openIssues=${issues.length} gate=${gate}`;
      appendLog(baseDir, `Verifier: ${summary}`);
      return { verified: true, openIssues: issues.length, gate, summary };
    }
  });

  const registry = new ToolRegistry();
  for (const definition of [scoutIssues, fixOneIssue, verifyFix]) registry.register(definition);
  return registry;
}

export function checkpointSaver(baseDir) {
  return (event) => {
    if (event.kind !== "workflow.checkpointed") return;
    mkdirSync(join(baseDir, "runs"), { recursive: true });
    const file = join(baseDir, "runs", CHECKPOINT_FILE);
    writeFileSync(`${file}.tmp`, JSON.stringify({ workflowRunId: event.workflowRunId, checkpoint: event.checkpoint }));
    renameSync(`${file}.tmp`, file);
    appendFileSync(
      join(baseDir, "runs", "checkpoints.jsonl"),
      `${JSON.stringify({ phase: event.checkpoint.phase, superstep: event.checkpoint.superstep, next: event.checkpoint.nextNodeIds })}\n`,
      "utf8"
    );
  };
}

export function createRunner(baseDir, options = {}) {
  const model = options.model ?? reportModel(baseDir);
  const runtime = new OmegaRuntime({
    tools: createTools(baseDir, options),
    providers: new ProviderRegistry().register(model)
  });
  return {
    model,
    runner: new AgentWorkflowRunner({ runtime, agents: [writerSpec(model, baseDir)], onEvent: checkpointSaver(baseDir) })
  };
}

export async function runWorkflowOnce(baseDir = process.cwd(), options = {}) {
  const { model, runner } = createRunner(baseDir, options);
  return runner.run(nightShiftWorkflow(model, baseDir), { input: { startedAt: new Date().toISOString() } });
}

export async function resumeWorkflowFromDisk(baseDir = process.cwd(), options = {}) {
  const file = join(baseDir, "runs", CHECKPOINT_FILE);
  if (!existsSync(file)) throw new Error(`no checkpoint at ${file}; run the workflow once first`);
  const { checkpoint } = JSON.parse(readFileSync(file, "utf8"));
  const { model, runner } = createRunner(baseDir, options);
  return runner.resume(nightShiftWorkflow(model, baseDir), { input: checkpoint.state.input }, { checkpoint });
}
