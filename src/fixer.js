const DUPLICATED_LITERAL_1 = "already-fixed";
const DUPLICATED_LITERAL = "deterministic";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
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
  const targetPath = join(baseDir, "src", issue.file.split("/").pop().split("\\").pop());
  const beforeTirionText = existsSync(targetPath) ? readFileSync(targetPath, "utf8") : null;
  if (env.TIRION_ENABLED === "1") {
    const tirionResult = fixWithTirion(issue, baseDir);
    if (tirionResult === "fixed") return { mode: "tirion", status: "fixed" };
    // Tirion sometimes edits the file and then spends its remaining budget
    // on git/test loops until our timeout kills it. If the file changed
    // during the attempt and the issue is now resolved, credit Tirion.
    if (beforeTirionText !== null && existsSync(targetPath)) {
      const afterText = readFileSync(targetPath, "utf8");
      if (afterText !== beforeTirionText && isResolved(afterText, issue)) {
        return { mode: "tirion", status: "fixed" };
      }
    }
  }
  if (env.ALLOW_DETERMINISTIC_FIX === "0") {
    return { mode: "none", status: "skipped", reason: "Tirion unavailable and deterministic fix disabled" };
  }
  const target = join(baseDir, "src", issue.file.split("/").pop().split("\\").pop());
  if (issue.rule.endsWith("S1192")) return fixDuplicateLiteral(target, issue);
  if (!issue.name) {
    return { mode: "none", status: "skipped", reason: `no safe pattern for rule ${issue.rule}; left for a human` };
  }
  const declarationPresent = new RegExp(`^\\s*(?:const|let|var)\\s+${issue.name}\\b`, "m").test(readFileSync(target, "utf8"));
  if (!declarationPresent) {
    // A vanished S1481 was already fixed (e.g. crash after write); anything
    // else vanished for unknown reasons — park it, do not claim success.
    return issue.rule === "S1481"
      ? { mode: DUPLICATED_LITERAL, status: DUPLICATED_LITERAL_1 }
      : { mode: "none", status: "skipped", reason: `pattern for rule ${issue.rule} not found; left for a human` };
  }
  const next = removeUnusedDeclaration(target, issue.name);
  if (next === null) return { mode: DUPLICATED_LITERAL, status: DUPLICATED_LITERAL_1 };
  writeFileSync(target, next, "utf8");
  return { mode: DUPLICATED_LITERAL, status: "fixed" };
}

function isResolved(text, issue) {
  if (issue.rule.endsWith("S1192")) {
    const literal = issue.name || /"([^"]+)"/.exec(issue.message || "")?.[1];
    return Boolean(literal) && (text.split(literal).length - 1) <= 1;
  }
  if (!issue.name) return false;
  return !new RegExp(`^\\s*(?:const|let|var)\\s+${issue.name}\\b`, "m").test(text);
}

function fixDuplicateLiteral(target, issue) {
  // Prefer the structured name: the message quotes the literal, which may
  // itself contain quotes (e.g. HTML fragments), so parsing it is unreliable.
  const literal = issue.name || /"([^"]+)"/.exec(issue.message || "")?.[1];
  if (!literal) return { mode: "none", status: "skipped", reason: "could not read the duplicated literal; left for a human" };
  const text = readFileSync(target, "utf8");
  // Count the bare literal (it may appear in single or double quotes), and
  // only rewrite whole quoted occurrences so substrings are left alone.
  if ((text.split(literal).length - 1) <= 1) return { mode: DUPLICATED_LITERAL, status: DUPLICATED_LITERAL_1 };
  let constantName = "DUPLICATED_LITERAL";
  let suffix = 0;
  while (text.includes(`const ${constantName}`)) {
    suffix += 1;
    constantName = `DUPLICATED_LITERAL_${suffix}`;
  }
  const replaced = text.split(`"${literal}"`).join(constantName).split(`'${literal}'`).join(constantName);
  if ((replaced.split(literal).length - 1) >= (text.split(literal).length - 1)) {
    return { mode: "none", status: "skipped", reason: "literal is not quoted as a whole string; left for a human" };
  }
  const next = `const ${constantName} = ${JSON.stringify(literal)};\n${replaced}`;
  writeFileSync(target, next, "utf8");
  return { mode: DUPLICATED_LITERAL, status: "fixed" };
}

// Resolve Tirion to an absolute path in a fixed install folder and run it
// without a shell (SonarQube S4036: never resolve executables via PATH).
export function tirionExecutable(env = process.env) {
  const candidates = process.platform === "win32"
    ? [
        env.TIRION_PATH,
        join(env.LOCALAPPDATA || join(homedir(), "AppData", "Local"), "Programs", "tirion", "tirion.exe")
      ]
    : [env.TIRION_PATH, join(homedir(), ".local", "bin", "tirion"), "/usr/local/bin/tirion"];
  return candidates.filter(Boolean).find((candidate) => existsSync(candidate)) ?? null;
}

function fixWithTirion(issue, baseDir) {
  const command = tirionExecutable();
  if (!command) return "unavailable";
  const prompt =
    `Fix SonarQube issue ${issue.rule} in src/${issue.file} line ${issue.line}: ${issue.message} ` +
    `Make the smallest possible change. Do not change behaviour. ` +
    `Edit only that file. Do not run git commands, do not run tests, and stop immediately after editing that one file.`;
  const args = ["--access", "workspace"];
  if (process.env.TIRION_BASE_MODEL) args.push("--build-base-model", process.env.TIRION_BASE_MODEL);
  args.push("--prompt", prompt);
  const result = spawnSync(command, args, {
    cwd: baseDir,
    encoding: "utf8",
    timeout: 180_000,
    shell: false
  });
  if (result.error || result.status !== 0) return "unavailable";
  return "fixed";
}
