import { resolve, sep } from "node:path";
import { loadState } from "./runStore.js";

// Defensive system: the crew's immune layer. Every fix must pass a
// pre-check (Defender step, before any edit) and a post-check (Verifier,
// on the actual diff) — path containment, sensitive files, introduced
// secrets/dangerous patterns, and change size. Repeated verification
// failures trip a circuit breaker that parks the queue for a human.

export const CIRCUIT_LIMIT = 3;
export const MAX_CHANGED_LINES = 80;

const SENSITIVE_FILE = /(^|\/)(\.env|[^/]*secret[^/]*|[^/]*credential[^/]*|user-settings\.toml|[^/]*\.pem|[^/]*\.key)$/i;
const SECRET_PATTERNS = [
  /SONAR_TOKEN\s*=\s*\S+/,
  /GEMINI_API_KEY\s*=\s*\S+/,
  /GROQ_API_KEY\s*=\s*\S+/,
  /OPENROUTER_API_KEY\s*=\s*\S+/,
  /\bsk-[A-Za-z0-9_-]{16,}/,
  /\bghp_[A-Za-z0-9]{20,}/,
  /AKIA[0-9A-Z]{16}/,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /api[_-]?key\s*[:=]\s*['"][^'"]{12,}['"]/i
];
const DANGEROUS_PATTERNS = [
  [/\beval\s*\(/, "eval() introduced"],
  [/shell\s*:\s*true/, "shell:true introduced"],
  [/new\s+Function\s*\(/, "dynamic Function constructor introduced"]
];

export function defensePrecheck({ baseDir, issue }) {
  const reasons = [];
  const state = loadState(baseDir);
  if ((state.defenseFailures ?? 0) >= CIRCUIT_LIMIT) {
    reasons.push(`circuit breaker open after ${state.defenseFailures} consecutive verification failures`);
  }
  if (/(^|\/)\.\.(\/|$)/.test(issue.file) || issue.file.includes("\\")) {
    reasons.push(`issue path escapes src/: ${issue.file}`);
  }
  const srcRoot = resolve(baseDir, "src");
  const target = resolve(srcRoot, issue.file.split("/").pop());
  if (!target.startsWith(srcRoot + sep)) reasons.push(`target outside src/: ${issue.file}`);
  if (SENSITIVE_FILE.test(issue.file)) reasons.push(`sensitive file refused: ${issue.file}`);
  return { allowed: reasons.length === 0, reasons };
}

function addedLines(beforeText, afterText) {
  const before = (beforeText ?? "").split("\n");
  const pool = new Map();
  for (const line of before) pool.set(line, (pool.get(line) ?? 0) + 1);
  const added = [];
  for (const line of (afterText ?? "").split("\n")) {
    const available = pool.get(line) ?? 0;
    if (available > 0) pool.set(line, available - 1);
    else added.push(line);
  }
  const removedCount = [...pool.values()].reduce((sum, n) => sum + n, 0);
  return { added, removedCount };
}

export function defensePostcheck({ beforeText, afterText }) {
  const reasons = [];
  if (beforeText === null || afterText === null) return { allowed: true, reasons };
  const { added, removedCount } = addedLines(beforeText, afterText);
  const changedLines = added.length + removedCount;
  if (changedLines > MAX_CHANGED_LINES) {
    reasons.push(`change too large for unattended fix: ${changedLines} changed lines (limit ${MAX_CHANGED_LINES})`);
  }
  for (const line of added) {
    if (SECRET_PATTERNS.some((pattern) => pattern.test(line))) reasons.push(`secret-like content introduced: ${line.trim().slice(0, 60)}`);
    for (const [pattern, label] of DANGEROUS_PATTERNS) {
      if (pattern.test(line)) reasons.push(`${label}: ${line.trim().slice(0, 60)}`);
    }
  }
  return { allowed: reasons.length === 0, reasons };
}
