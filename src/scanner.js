import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

// Offline scout: finds the same code smells (SonarQube rules S1481 and
// S1192) that SonarQube Cloud reports, so the crew can be demoed and tested
// with no account and no network. Live mode uses src/sonar.js.
const DECLARATION = /^(\s*)(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=/;
const QUOTED_LITERAL = /(["'])((?:\\.|(?!\1)[^\n\\])*)\1/g;
const MIN_LITERAL_LENGTH = 10;
const MIN_DUPLICATE_OCCURRENCES = 3;

export function scanUnusedVariables(dir) {
  const issues = [];
  for (const file of readdirSync(dir).filter((name) => name.endsWith(".js")).sort()) {
    const text = readFileSync(join(dir, file), "utf8");
    const lines = text.split("\n");
    lines.forEach((line, index) => {
      if (line.trimStart().startsWith("export")) return;
      const match = DECLARATION.exec(line);
      if (!match) return;
      const [, indent, name] = match;
      const uses = text.match(new RegExp(`\\b${name}\\b`, "g")) ?? [];
      if (uses.length === 1) {
        issues.push({
          key: `local:${file}:${name}`,
          rule: "S1481",
          file,
          line: index + 1,
          name,
          indent,
          message: `Remove this unused local variable "${name}".`
        });
      }
    });
  }
  return issues;
}

// SonarQube rule S1192: a quoted string literal of 10+ characters that
// appears 3+ times in the same file should be hoisted into a constant.
// Each flagged literal is reported once, at its first occurrence.
export function scanDuplicateLiterals(dir) {
  const issues = [];
  for (const file of readdirSync(dir).filter((name) => name.endsWith(".js")).sort()) {
    const lines = readFileSync(join(dir, file), "utf8").split("\n");
    const firstLine = new Map();
    const counts = new Map();
    lines.forEach((line, index) => {
      for (const match of line.matchAll(QUOTED_LITERAL)) {
        const literal = match[2];
        if (literal.length < MIN_LITERAL_LENGTH) continue;
        if (!counts.has(literal)) firstLine.set(literal, index + 1);
        counts.set(literal, (counts.get(literal) ?? 0) + 1);
      }
    });
    for (const [literal, count] of counts) {
      if (count < MIN_DUPLICATE_OCCURRENCES) continue;
      issues.push({
        key: `dup:${file}:${literal}`,
        rule: "S1192",
        file,
        line: firstLine.get(literal),
        name: literal,
        message: `Define a constant instead of duplicating this literal "${literal}" ${count} times.`
      });
    }
  }
  return issues;
}

export function removeUnusedDeclaration(filePath, name) {
  const text = readFileSync(filePath, "utf8");
  const lines = text.split("\n").filter((line) => {
    const match = DECLARATION.exec(line);
    return !(match && match[2] === name);
  });
  const next = lines.join("\n");
  if (next !== text) return next;
  return null;
}
