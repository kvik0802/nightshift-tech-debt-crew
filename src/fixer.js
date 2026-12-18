import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { removeUnusedDeclaration } from "./scanner.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

// Fixer step. Order of attempts, each logged honestly by the caller:
//  1. Tirion headless (`tirion --prompt ...`, Omega cookbook Recipe 52)
//     when TIRION_ENABLED=1 and a `tirion` binary is on PATH.
//  2. Deterministic safe fix for the seeded S1481 pattern, when
//     ALLOW_DETERMINISTIC_FIX=1 (default). This keeps the pull-the-plug
//     demo and judge re-runs working with no model key configured.
// The fix is idempotent: applying it twice changes nothing the 2nd time.
export function fixIssue(issue, { baseDir = ROOT, env = process.env, simulateHang = false } = {}) {
  if (simulateHang) {
    // Crash-demo only: hang forever inside the fixer so the parent
    // process can SIGKILL us mid-step, exactly like Recipe 39.
    return new Promise(() => setInterval(() => {}, 1000));
  }
  if (env.TIRION_ENABLED === "1") {
    const tirionResult = fixWithTirion(issue, baseDir);
    if (tirionResult === "fixed") return { mode: "tirion", status: "fixed" };
  }
  if (env.ALLOW_DETERMINISTIC_FIX === "0") {
    return { mode: "none", status: "skipped", reason: "Tirion unavailable and deterministic fix disabled" };
  }
  const target = join(baseDir, "src", issue.file.split("/").pop().split("\\").pop());
  const next = removeUnusedDeclaration(target, issue.name);
  if (next === null) return { mode: "deterministic", status: "already-fixed" };
  writeFileSync(target, next, "utf8");
  return { mode: "deterministic", status: "fixed" };
}

function fixWithTirion(issue, baseDir) {
  const prompt =
    `Fix SonarQube issue ${issue.rule} in src/${issue.file} line ${issue.line}: ${issue.message} ` +
    `Make the smallest possible change. Do not change behaviour.`;
  const result = spawnSync("tirion", ["--prompt", prompt], {
    cwd: baseDir,
    encoding: "utf8",
    timeout: 180_000,
    shell: process.platform === "win32"
  });
  if (result.error || result.status !== 0) return "unavailable";
  return "fixed";
}
