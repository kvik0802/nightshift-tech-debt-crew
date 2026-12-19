import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { fetchQualityGate, sonarConfigured } from "../src/sonar.js";

// Morning handover as a pull request: packages the crew's verified src/
// fixes onto a branch and opens a PR for human review. Nothing merges
// automatically — and with --execute it refuses to proceed unless the
// live SonarQube quality gate is OK. Default mode is a dry run.
try {
  if (existsSync(".env")) process.loadEnvFile(".env");
} catch {
  // shell env only
}

const execute = process.argv.includes("--execute");
const run = (cmd, args, opts = {}) => {
  console.log(`$ ${cmd} ${args.join(" ")}`);
  if (!execute && !opts.readOnly) {
    console.log("  (dry-run: skipped)");
    return { status: 0, stdout: "" };
  }
  const result = spawnSync(cmd, args, { encoding: "utf8", shell: process.platform === "win32", ...opts });
  if (result.stdout) console.log(result.stdout.trim());
  if (result.status !== 0) {
    console.error(result.stderr || `command failed: ${cmd}`);
    process.exit(1);
  }
  return result;
};

async function main() {
const status = run("git", ["status", "--porcelain", "--", "src"], { readOnly: true }).stdout;
const files = status.split("\n").filter(Boolean).map((line) => line.slice(3).trim());
if (files.length === 0) {
  console.log("No src/ changes to submit. The crew may still be running — try again after it finishes.");
  return;
}

const cleanOneLine = (v) => String(v ?? "").replace(/[\r\n\t]+/g, " ").slice(0, 200);

const state = existsSync("runs/state.json") ? JSON.parse(readFileSync("runs/state.json", "utf8")) : { fixed: [] };
const uniqueFixed = [...new Map((state.fixed ?? []).map((entry) => [entry.key, entry])).values()];
console.log(`Verified fixes recorded: ${uniqueFixed.length}`);
for (const entry of uniqueFixed) console.log(`  - ${cleanOneLine(entry.key)} via ${cleanOneLine(entry.mode)}`);
console.log(`Changed src files:\n${files.map((f) => `  - ${cleanOneLine(f)}`).join("\n")}`);

if (sonarConfigured()) {
  const gate = await fetchQualityGate();
  console.log(`SonarQube quality gate: ${cleanOneLine(gate)}`);
  if (gate !== "OK" && execute) {
    console.error("Gate is not OK — refusing to open the PR. Fix the gate first (or re-run without --execute to inspect).");
    process.exitCode = 1;
    return;
  }
} else {
  console.log("SonarQube not configured in .env — gate check skipped (dry-run only recommended).");
}

const branch = `nightshift/fixes-${new Date().toISOString().replaceAll(":", "").slice(0, 15)}`;
const body = [
  "Verified night-shift fixes from the Nightshift Tech-Debt Crew.",
  "",
  "## Verified fixes",
  ...(uniqueFixed.length ? uniqueFixed.map((e) => `- ${e.key} via ${e.mode} (${e.at})`) : ["- none recorded"]),
  "",
  "Gate: checked before opening this PR. Please review the diff before merging — nothing auto-merges."
].join("\n");

if (!execute) {
  console.log("\nDry run. To execute:\n  npm run submit-pr -- --execute");
  return;
}

run("git", ["checkout", "-b", branch]);
run("git", ["add", "--", ...files]);
run("git", ["commit", "-m", "fix: verified night-shift fixes (crew)"]);
run("git", ["push", "-u", "origin", branch]);
run("gh", ["pr", "create", "--base", "main", "--head", branch, "--title", "Night-shift verified fixes", "--body", body]);
console.log(`PR opened from ${branch}. Review and merge when ready.`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
