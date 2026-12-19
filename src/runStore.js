import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export const RUNS_DIR = "runs";
const STATE_FILE = "state.json";
const EFFECTS_FILE = "effects.jsonl";

export function ensureRunsDir(baseDir = process.cwd()) {
  mkdirSync(join(baseDir, RUNS_DIR), { recursive: true });
}

export function appendLog(baseDir, line) {
  ensureRunsDir(baseDir);
  const stamp = new Date().toISOString();
  const entry = `${stamp} ${line}`;
  appendFileSync(join(baseDir, RUNS_DIR, "nightshift.log"), `${entry}\n`, "utf8");
  console.log(entry);
}

export function appendEffect(baseDir, effect) {
  ensureRunsDir(baseDir);
  appendFileSync(join(baseDir, RUNS_DIR, EFFECTS_FILE), `${JSON.stringify({ at: new Date().toISOString(), ...effect })}\n`, "utf8");
}

export function readEffects(baseDir = process.cwd()) {
  const file = join(baseDir, RUNS_DIR, EFFECTS_FILE);
  if (!existsSync(file)) return [];
  return readFileSync(file, "utf8").split("\n").filter(Boolean).map((line) => JSON.parse(line));
}

export function loadState(baseDir = process.cwd()) {
  const file = join(baseDir, RUNS_DIR, STATE_FILE);
  const empty = { completedKeys: [], fixed: [], skippedKeys: [], skipped: [], pendingVerification: null, defenseDecision: null, defenseFailures: 0, startedAt: new Date().toISOString() };
  if (!existsSync(file)) return empty;
  return { ...empty, ...JSON.parse(readFileSync(file, "utf8")) };
}

export function saveState(baseDir, state) {
  ensureRunsDir(baseDir);
  const file = join(baseDir, RUNS_DIR, STATE_FILE);
  writeFileSync(`${file}.tmp`, JSON.stringify(state, null, 2));
  renameSync(`${file}.tmp`, file);
}

// Issues the crew cannot safely fix are parked here (with the reason) so
// they never block the queue — the morning report lists them as needs-human.
export function recordSkipped(baseDir, issueKey, detail = {}) {
  const state = loadState(baseDir);
  if (!state.skippedKeys.includes(issueKey)) {
    state.skippedKeys.push(issueKey);
    state.skipped.push({ key: issueKey, at: new Date().toISOString(), ...detail });
    saveState(baseDir, state);
  }
  return state;
}

// A fix is staged here by the Fixer and only promoted to completed by the
// Verifier after re-scan + test suite pass. beforeText allows restoring the
// original file if verification fails.
export function savePendingVerification(baseDir, pending) {
  const state = loadState(baseDir);
  state.pendingVerification = pending;
  saveState(baseDir, state);
  return state;
}

export function saveDefenseState(baseDir, patch) {
  const state = loadState(baseDir);
  Object.assign(state, patch);
  saveState(baseDir, state);
  return state;
}

export function recordCompleted(baseDir, issueKey, detail = {}) {
  const state = loadState(baseDir);
  if (!state.completedKeys.includes(issueKey)) {
    state.completedKeys.push(issueKey);
    state.fixed.push({ key: issueKey, at: new Date().toISOString(), ...detail });
    saveState(baseDir, state);
  }
  return state;
}
