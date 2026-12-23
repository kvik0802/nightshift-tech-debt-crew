const DUPLICATED_LITERAL = "<div class=\"count\"><b>";
import { existsSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { scanDuplicateLiterals, scanUnusedVariables } from "./scanner.js";
import { fetchQualityGate, sonarConfigured } from "./sonar.js";

const WORKING_WINDOW_MS = 120_000;

function readLines(file) {
  if (!existsSync(file)) return [];
  return readFileSync(file, "utf8").split("\n").filter(Boolean);
}

function parseLogLine(line) {
  const match = /^(\S+) (.*)$/.exec(line);
  return match ? { at: match[1], text: match[2] } : { at: null, text: line };
}

function agentFromLog(log, marker) {
  const entries = log.filter((entry) => entry.text.includes(marker));
  const last = entries.at(-1);
  if (!last) return { status: "WAITING", detail: "No cycle yet tonight" };
  const ageMs = Date.now() - Date.parse(last.at);
  return {
    status: ageMs <= WORKING_WINDOW_MS ? "WORKING" : "IDLE",
    detail: last.text,
    at: last.at
  };
}

export function readStatus(baseDir = process.cwd()) {
  const runsDir = join(baseDir, "runs");
  const log = readLines(join(runsDir, "nightshift.log")).map(parseLogLine);
  const effects = readLines(join(runsDir, "effects.jsonl")).map((line) => JSON.parse(line));
  const state = existsSync(join(runsDir, "state.json"))
    ? JSON.parse(readFileSync(join(runsDir, "state.json"), "utf8"))
    : { completedKeys: [], fixed: [], skippedKeys: [] };

  const fixerStarts = effects.filter((effect) => effect.op === "fixer-started");
  const fixerDones = effects.filter((effect) => effect.op === "fixer-done");
  const lastFixer = fixerStarts.at(-1);
  const lastDone = fixerDones.at(-1);
  // Time-based: a stale start from an archived/previous attempt must not
  // pin the card to WORKING forever (counts can diverge across restarts).
  const inFlight = Boolean(
    lastFixer &&
      (!lastDone || Date.parse(lastFixer.at) > Date.parse(lastDone.at)) &&
      Date.now() - Date.parse(lastFixer.at) <= WORKING_WINDOW_MS
  );

  let openIssues = 0;
  try {
    const srcDir = join(baseDir, "src");
    openIssues = scanUnusedVariables(srcDir).length + scanDuplicateLiterals(srcDir).length;
  } catch {
    openIssues = 0;
  }

  const firstAt = log[0]?.at ? Date.parse(log[0].at) : null;
  const lastAt = log.at(-1)?.at ? Date.parse(log.at(-1).at) : null;
  const ended = lastAt !== null && Date.now() - lastAt > WORKING_WINDOW_MS;
  // Measure the longest single run segment (started -> ended) in the log:
  // later demo/manual cycles appended to the same file must not stretch
  // the reported duration of the actual night run.
  let longestRunMs = 0;
  let openStart = null;
  for (const entry of log) {
    if (!entry.at) continue;
    const at = Date.parse(entry.at);
    if (entry.text.startsWith("Night shift started")) openStart = at;
    if (entry.text.startsWith("Night shift ended") && openStart !== null) {
      longestRunMs = Math.max(longestRunMs, at - openStart);
      openStart = null;
    }
  }
  const elapsedMs = firstAt === null ? 0 : openStart !== null && !ended ? Date.now() - openStart : Math.max(longestRunMs, 0);
  const targetHours = Number(process.env.NIGHT_HOURS || 6);

  const checkpointLines = readLines(join(runsDir, "checkpoints.jsonl"));
  let lastCheckpoint = null;
  try {
    lastCheckpoint = checkpointLines.length ? JSON.parse(checkpointLines.at(-1)) : null;
  } catch {
    lastCheckpoint = null;
  }

  return {
    mode: sonarConfigured() ? "live-sonar" : "offline-demo",
    agents: {
      scout: agentFromLog(log, "Scout:"),
      defender: agentFromLog(log, "Defender:"),
      fixer: inFlight
        ? { status: "WORKING", detail: `Fixing ${lastFixer.issueKey}`, at: lastFixer.at }
        : agentFromLog(log, "Fixer:"),
      verifier: agentFromLog(log, "Verifier:")
    },
    counts: {
      openIssues,
      fixed: state.fixed?.length ?? 0,
      parked: state.skippedKeys?.length ?? 0,
      completedKeys: state.completedKeys?.length ?? 0
    },
    fixed: state.fixed ?? [],
    elapsedMs,
    targetHours,
    progressPct: Math.min(100, Math.round((elapsedMs / (targetHours * 3600_000)) * 1000) / 10),
    running: firstAt !== null && !ended,
    lastCheckpoint,
    logTail: log.slice(-40),
    report: existsSync(join(runsDir, "morning-report.md"))
      ? readFileSync(join(runsDir, "morning-report.md"), "utf8")
      : ""
  };
}

function escapeHtml(text) {
  return String(text).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}

export function dashboardHtml() {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Nightshift Crew — Live Dashboard</title>
<style>
body{margin:0;font-family:system-ui,Segoe UI,sans-serif;background:#0b1020;color:#e8ecf8}
header{padding:20px 28px;border-bottom:1px solid #26305a;display:flex;justify-content:space-between;align-items:center}
h1{margin:0;font-size:24px} .sub{color:#9aa7d0;font-size:13px}
main{padding:22px 28px;max-width:1180px;margin:auto}
.pipe{display:flex;gap:12px;align-items:stretch;flex-wrap:wrap}
.card{flex:1;min-width:210px;background:#141b36;border:1px solid #2a3768;border-radius:14px;padding:16px}
.card h2{margin:0 0 6px;font-size:16px}.role{color:#9aa7d0;font-size:12px;margin-bottom:10px}
.badge{display:inline-block;padding:3px 10px;border-radius:99px;font-size:11px;font-weight:700;background:#33406e}
.working .badge{background:#1faa6e;color:#04150c;animation:pulse 1.2s infinite}
.idle .badge{background:#5b5470}
@keyframes pulse{50%{opacity:.55}}
.detail{font-size:12px;color:#c6d0f2;margin-top:10px;word-break:break-word;min-height:32px}
.arrow{align-self:center;font-size:22px;color:#7d8fd0}
.bar{height:12px;background:#1b2447;border-radius:99px;overflow:hidden;margin:8px 0 4px}
.fill{height:100%;background:linear-gradient(90deg,#5b8cff,#37d99a);width:0%}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-top:16px}
@media(max-width:800px){.grid{grid-template-columns:1fr}}
panel{background:#111830;border:1px solid #26305a;border-radius:14px;padding:16px}
panel h3{margin:0 0 10px;font-size:15px}
pre{white-space:pre-wrap;word-break:break-word;font-size:12px;line-height:1.5;max-height:340px;overflow:auto;margin:0}
.counts{display:flex;gap:12px;flex-wrap:wrap;margin-top:16px}
.count{background:#141b36;border:1px solid #2a3768;border-radius:12px;padding:12px 18px}
.count b{font-size:22px;display:block}
</style></head><body>
<header><div><h1>🌙 Nightshift Tech-Debt Crew</h1><div class="sub">Live view of the agents' real run log (runs/) — updates every 2 seconds</div></div><div class="badge" id="mode">…</div></header>
<main>
<div class="pipe" id="pipe"></div>
<div style="margin-top:18px"><b>6-hour night run progress</b> <span id="elapsed"></span><div class="bar"><div class="fill" id="fill"></div></div><span class="sub" id="pct"></span></div>
<div class="counts" id="counts"></div>
<div class="grid">
<panel><h3>📋 Agent log (live)</h3><pre id="log"></pre></panel>
<panel><h3>☀️ Morning report</h3><pre id="report">Waiting for the first cycle…</pre></panel>
</div>
</main>
<script>
const DUPLICATED_LITERAL = '<div class="count"><b>';
async function tick(){
  const s = await (await fetch('/api/status')).json();
  document.getElementById('mode').textContent = s.mode === 'live-sonar' ? 'LIVE · SonarQube Cloud' : 'OFFLINE DEMO MODE';
  const defs = [['scout','🔭 SCOUT','Reads SonarQube issues'],['defender','🛡️ DEFENDER','Blocks unsafe fixes'],['fixer','🛠️ FIXER','Hands fix to Tirion'],['verifier','✅ VERIFIER','Re-checks + quality gate']];
  document.getElementById('pipe').innerHTML = defs.map(([k,t,r],i)=>{
    const a = s.agents[k];
    const arrow = i < defs.length - 1 ? '<div class="arrow">➜</div>' : '';
    const cls = a.status === 'WORKING' ? 'working' : (a.status === 'IDLE' ? 'idle' : '');
    return '<div class="card '+cls+'"><h2>'+t+'</h2><div class="role">'+r+'</div><span class="badge">'+a.status+'</span><div class="detail">'+a.detail+'</div></div>'+arrow;
  }).join('');
  const h = Math.floor(s.elapsedMs/3600000), m = Math.floor(s.elapsedMs%3600000/60000);
  document.getElementById('elapsed').textContent = '('+h+'h '+m+'m of '+s.targetHours+'h'+(s.running?', running…':s.elapsedMs?', finished':'')+')';
  document.getElementById('fill').style.width = s.progressPct + '%';
  document.getElementById('pct').textContent = s.progressPct + '%';
  document.getElementById('counts').innerHTML =
    DUPLICATED_LITERAL+s.counts.openIssues+'</b>open issues</div>' +
    DUPLICATED_LITERAL+s.counts.fixed+'</b>fixed tonight</div>' +
    DUPLICATED_LITERAL+s.counts.parked+'</b>parked for a human</div>' +
    DUPLICATED_LITERAL+(s.lastCheckpoint ? s.lastCheckpoint.phase + ' @ step ' + s.lastCheckpoint.superstep : '—')+'</b>Omega checkpoint</div>' +
    DUPLICATED_LITERAL+(s.gate || '—')+'</b>SonarQube quality gate</div>';
  document.getElementById('log').textContent = s.logTail.map(l => (l.at||'') + ' ' + l.text).join('\\n') || 'No log yet. Start the crew: npm start';
  document.getElementById('report').textContent = s.report || 'Waiting for the first cycle…';
}
tick(); setInterval(tick, 2000);
</script></body></html>`;
}

export function createDashboardServer(baseDir = process.cwd()) {
  return createServer(async (request, response) => {
    if (request.url === "/api/status") {
      const status = readStatus(baseDir);
      if (sonarConfigured()) {
        status.gate = await fetchQualityGate().catch(() => "UNKNOWN");
      } else {
        status.gate = "local-scan";
      }
      response.writeHead(200, { "content-type": "application/json" });
      response.end(JSON.stringify(status));
      return;
    }
    if (request.url === "/" || request.url === "/index.html") {
      response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      response.end(dashboardHtml());
      return;
    }
    response.writeHead(404).end("not found");
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    if (existsSync(".env")) process.loadEnvFile(".env");
  } catch {
    // Older Node or missing .env: run in offline demo mode.
  }
  const port = Number(process.env.DASHBOARD_PORT || 3000);
  createDashboardServer().listen(port, () => {
    console.log(`🌙 Nightshift dashboard: http://localhost:${port}  (Ctrl+C to stop)`);
  });
}
