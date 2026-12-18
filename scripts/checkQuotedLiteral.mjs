import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fixIssue } from "../src/fixer.js";

const literal = '<div class="count"><b>';
const dir = mkdtempSync(join(tmpdir(), "quoted-literal-"));
mkdirSync(join(dir, "src"));
writeFileSync(
  join(dir, "src", "s.js"),
  [`const a = '${literal}';`, `const b = '${literal}';`, `const c = '${literal}';`, ""].join("\n")
);
const result = fixIssue(
  {
    key: "k",
    rule: "javascript:S1192",
    file: "s.js",
    line: 1,
    name: literal,
    message: `Define a constant instead of duplicating this literal "${literal}" 3 times.`
  },
  { baseDir: dir }
);
console.log("result:", result);
console.log(readFileSync(join(dir, "src", "s.js"), "utf8"));
