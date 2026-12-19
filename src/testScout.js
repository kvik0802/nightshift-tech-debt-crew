import { spawnSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";

// Scout extension: failing tests are issues too. Each test file is run
// individually; a failure becomes one TEST issue mapped to the source file
// by convention (test/<name>.test.js -> src/<name>.js when it exists).
// The Fixer can only fix these via Tirion; deterministic mode parks them.
export function failingTestIssues(baseDir) {
  const testDir = join(baseDir, "test");
  if (!existsSync(testDir)) return [];
  const env = { ...process.env };
  for (const key of Object.keys(env)) if (key.startsWith("NODE_TEST_")) delete env[key];
  env.TIRION_ENABLED = "0";
  delete env.SONAR_TOKEN;
  delete env.SONAR_PROJECT_KEY;
  const issues = [];
  for (const file of readdirSync(testDir).filter((name) => name.endsWith(".test.js")).sort()) {
    const run = spawnSync(process.execPath, ["--test", `test/${file}`], {
      cwd: baseDir,
      encoding: "utf8",
      timeout: 120_000,
      env
    });
    if (run.status === 0) continue;
    const baseName = file.replace(/\.test\.js$/, ".js");
    const mapped = existsSync(join(baseDir, "src", baseName)) ? baseName : file;
    const tail = [run.stdout, run.stderr].filter(Boolean).join("\n").split("\n").filter(Boolean).slice(-3).join(" | ");
    issues.push({
      key: `test:${file}:${mapped}`,
      rule: "TEST",
      file: mapped,
      line: 1,
      name: "",
      message: `Failing tests in test/${file} (exit ${run.status}): ${tail.slice(0, 300)}`
    });
  }
  return issues;
}
