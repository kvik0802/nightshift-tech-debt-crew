import { spawn } from "node:child_process";
import { existsSync, rmSync } from "node:fs";
import { join } from "node:path";
import { readEffects } from "../src/runStore.js";
import { resumeWorkflowFromDisk } from "../src/workflow.js";

// Pull-the-plug test (Omega cookbook Recipe 39 pattern):
//  1. Start the crew in a child process; it hangs inside the fixer step.
//  2. Wait until the fixer has started, then SIGKILL the child mid-job.
//  3. Resume from the on-disk Omega checkpoint in a fresh runner.
//  4. Assert: scout ran once (not repeated), fix applied exactly once.
const baseDir = process.cwd();
const effectsFile = join(baseDir, "runs", "effects.jsonl");
if (existsSync(effectsFile)) rmSync(effectsFile);

const child = spawn(process.execPath, ["src/nightLoop.js", "--hang-fixer", "--once"], {
  cwd: baseDir,
  stdio: "inherit"
});
const exited = new Promise((resolveExit) => child.once("exit", (code, signal) => resolveExit({ code, signal })));

const deadline = Date.now() + 60_000;
while (!readEffects(baseDir).some((effect) => effect.op === "fixer-started")) {
  if (child.exitCode !== null || Date.now() > deadline) throw new Error("child never reached the fixer step");
  await new Promise((resolveWait) => setTimeout(resolveWait, 25));
}
console.log("🔌 Pulling the plug mid-fix (SIGKILL)...");
child.kill("SIGKILL");
console.log("child exit:", await exited);

console.log("▶ Resuming from saved checkpoint...");
const result = await resumeWorkflowFromDisk(baseDir);
const effects = readEffects(baseDir);
const scoutRuns = effects.filter((effect) => effect.op === "scout-started").length;
const fixerStarts = effects.filter((effect) => effect.op === "fixer-started").length;
const fixerDones = effects.filter((effect) => effect.op === "fixer-done").length;
console.log(`effects: scoutRuns=${scoutRuns} fixerStarts=${fixerStarts} fixerDones=${fixerDones}`);
console.log(`resumed run status: ${result.status}`);

if (result.status !== "succeeded") throw new Error(`resume failed: ${result.status}`);
if (scoutRuns !== 1) throw new Error(`scout must run exactly once, ran ${scoutRuns}x`);
if (fixerDones !== 1) throw new Error(`fix must be applied exactly once, applied ${fixerDones}x`);
console.log("✅ PASS: resumed from checkpoint, finished work was not repeated.");
