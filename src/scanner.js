import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

// Offline scout: finds the same unused-variable code smells (SonarQube
// rule S1481) that SonarQube Cloud reports, so the crew can be demoed and
// tested with no account and no network. Live mode uses src/sonar.js.
const DECLARATION = /^(\s*)(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=/;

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
