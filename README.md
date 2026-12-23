# 🌙 Nightshift Tech-Debt Crew

A small crew of Omega agents that finds code-quality issues overnight, fixes the safe ones (via Tirion when enabled, otherwise a deterministic safe-fix), re-verifies each fix against tests and the live SonarQube quality gate, and leaves you a morning report. Nothing is recorded as "done" until verification passes, and anything unsafe is parked for a human.

The sections below explain what each agent does and how to run the crew.

## Demo

🎬 **Watch:** [Demo video (Google Drive)](https://drive.google.com/file/d/1aYOuEiwZlAYVG60opO1kNBVcP0qlOh4E/view?usp=sharing) (~61s) — live dashboard, pull-the-plug test, and Tirion fixing two real bugs.

📊 **Live dashboard** (while a run is active): `npm run dashboard` → http://localhost:3000

## The chore it owns

Every team has them: dead variables, tiny code smells, and lint debt nobody wants to spend a Friday evening on. Our crew takes the **SonarQube tech-debt night shift**:

```
 sleep ──▶ SCOUT ──▶ 🛡️ DEFENDER ──▶ FIXER (Tirion) ──▶ VERIFIER ──▶ ☀️ Morning Report
              ▲            │                  │               │
              └──────── checkpoint saved after every step ────┘
               (tests + defense re-check + SonarQube gate)
```

1. **Scout** (Omega `toolStep`) — reads open issues from **SonarQube Cloud** (`/api/issues/search`) in live mode. In offline mode (`CREW_SOURCE=local`) it runs the built-in scanners for the same families of rules — **S1481** (unused variables) and **S1192** (duplicated string literals) — plus a failing-test scout that maps failing tests to their source file as `TEST` issues (fixable via Tirion; parked otherwise) — so judges can re-run it with no account and no network.
2. **Defender** (Omega `toolStep`) — the crew's immune system, as its own stage. *Before* any edit it checks path containment (target must stay inside `src/`), refuses sensitive files (`.env`, secrets, credentials, keys), and honours a **circuit breaker**: after 3 consecutive verification failures it blocks new fixes and parks the queue for a human. *After* the fix, the Verifier re-runs the defense on the actual diff — introduced secret-like content, dangerous patterns (`eval`, `shell: true`, dynamic `Function`), or oversized changes (>80 lines) are rejected and the original file is restored.
3. **Fixer** (Omega `toolStep`) — when `TIRION_ENABLED=1`, hands the issue to **Tirion headlessly** (`tirion --access workspace --prompt …`, Omega cookbook Recipe 52 pattern, resolved by absolute path with no shell per S4036; if Tirion edits the file but times out on follow-up git/test loops, the change is still credited to Tirion when the issue is resolved). Otherwise it applies a deterministic, idempotent safe-fix for known patterns — and **logs which mode was used** (`tirion` vs `deterministic` in `runs/state.json`) instead of pretending. Run 1 (deterministic) and Run 2 (Tirion-enabled) logs are both committed under `runs/`; the headless Tirion path was additionally live-verified end-to-end on 2026-12-19 (temp-workspace cycle recorded with `mode: "tirion"`, full test suite green).
4. **Verifier** (Omega `toolStep`) — runs the full test suite, re-scans, re-checks the diff with the Defender, records the fix idempotently in `runs/state.json` (completed issues are never re-done after a restart), and checks the live SonarQube quality gate. Only verified fixes are recorded as done; failed verification restores the original file and parks the issue. The maintainer reviews and commits in the morning (or opens a PR with `npm run submit-pr`, which refuses unless the gate is OK) — nothing auto-merges unattended.
5. **Report writer** (Omega `agentStep`) — writes the morning report from the verified facts (fixed list, parked-for-a-human list, remaining count, gate status). Uses a live model when `OMEGA_LIVE_MODEL` is set, otherwise Omega's scripted model — the submitted runs used the scripted writer for reliability (no per-minute API quota burn during a 6-hour unattended loop).

How the tools work together: this project was **built with Tirion** (three sessions, logged below), its agents **run on Omega**, and at runtime the crew reads **SonarQube** results and acts on them, with the Verifier gating every fix on re-scan + tests + quality gate.

## Results & evidence

| Evidence | Detail |
|---|---|
| Run 1 (deterministic) | 6h53m unattended, 8 unique seeded issues fixed, gate OK throughout — [`runs/nightshift-run1.log`](runs/nightshift-run1.log) |
| Run 2 (Tirion-enabled) | 6h unattended, fixes recorded `via tirion`, 0 open at end — [`runs/nightshift.log`](runs/nightshift.log) |
| Morning report | [`runs/morning-report.md`](runs/morning-report.md) (rewritten after every cycle) |
| Pull-the-plug | `npm run crash-demo` → PASS (SIGKILL mid-fix → resume → applied exactly once) |
| Stress test | 100 seeded unused-variable problems → **100/100 solved**, 0 parked, ~595s (temp copy) |
| Hard bugs via Tirion | Logic + async bugs in `src/buggy-demo.js` fixed headlessly, pinned tests green |
| Tests | **17/17 pass** (`npm test`); coverage ~89% lines via `npm run coverage` |
| SonarQube gate | **Passed** on `main` (all 5 conditions OK, 0 open issues, all types) |

Transparency: every attempt, restart, and transient gate failure is explained in [`docs/RUN_NOTES.md`](docs/RUN_NOTES.md). Logs are append-only and never edited after the fact.

## Crash-proof by construction (the pull-the-plug test)

Following Omega cookbook **Recipe 39**, an `AgentWorkflowRunner` saves an atomic checkpoint (`runs/checkpoints.json`, temp-file + rename) after **every** step. Kill the process mid-job and restart: completed steps are *not* repeated, the in-flight step re-runs under its idempotency key (`fix-<issueKey>`), and the fix is applied exactly once.

```bash
npm run crash-demo
# 🔌 Pulling the plug mid-fix (SIGKILL)...
# ▶ Resuming from saved checkpoint...
# ✅ PASS: resumed from checkpoint, finished work was not repeated.
```

## Run it

Prereqs: Node.js ≥ 22.18 (`node --version`), npm. On Windows PowerShell, if `npm test` hits the `npm.ps1` execution shim, use `npm.cmd test` instead — same result.

```bash
npm install
npm test          # behaviour tests + one full crew cycle on a temp copy
npm run coverage  # c8 coverage → coverage/lcov.info (for SonarQube)
npm run demo      # one cycle against this repo (fixes one issue)
npm run crash-demo  # pull-the-plug test
npm run dashboard   # live visualization → http://localhost:3000
npm start         # the real night shift: runs unattended for NIGHT_HOURS (default 6)
npm run submit-pr   # dry-run: plan a PR of verified fixes (add -- --execute to open it)
```

Night-shift behaviour: the loop runs one workflow cycle per issue, appends a timestamped heartbeat to `runs/nightshift.log` every `POLL_INTERVAL_MS`, and rewrites `runs/morning-report.md` after every cycle. **Leave the machine plugged in and disable sleep** for the ≥6-hour run. Resuming after a crash: `node src/nightLoop.js --resume`. On Windows, `scripts/watchdog.ps1` (installable as a Scheduled Task, see comments in the file) restarts a dead run from its checkpoint until its deadline.

### 📊 Visualization dashboard

In a second terminal run `npm run dashboard`, then open http://localhost:3000.

A dark, live board shows the four agents (Scout → Defender → Fixer → Verifier) lighting up as they work, open/fixed/parked counts, the Omega checkpoint step, the 6-hour progress bar, the agent log, and the morning report — all read live from the real `runs/` files (nothing is faked).

### Live SonarQube + Tirion mode

1. Copy `.env.example` → `.env`, set `SONAR_TOKEN` (SonarQube Cloud → My Account → Security → Tokens) and `SONAR_PROJECT_KEY`.
2. Install Tirion, sign in with a model provider, set `TIRION_ENABLED=1`.
3. `npm start` — Scout now reads real SonarQube issues; Verifier reports the real quality-gate status every cycle.

`CREW_SOURCE=local` forces the offline scanners even when SonarQube is configured (the Verifier still checks the live gate) — this is how the submitted runs worked.

## Created on SonarQube Cloud — steps taken

1. Signed up at https://sonarcloud.io with GitHub (free for public repos).
2. Imported this repository; ran the first analysis on `main`.
3. Confirmed the project key and Quality Gate URL:
   - SonarQube project: https://sonarcloud.io/project/overview?id=kvik0802_nightshift-tech-debt-crew
   - Project key: `kvik0802_nightshift-tech-debt-crew` · Organization: `kvik0802`
   - Quality gate on `main`: **Passed ✅** (all five conditions OK, 0 open issues across all types)
   - Note: with Automatic Analysis, SonarCloud surfaced the S4036 security issue (found → fixed → closed, visible in the project's activity) but not the seeded S1481/S1192 smells — those are exercised by the crew's offline scanner. A dormant CI-based-analysis workflow (`.github/workflows/sonar.yml`, manual trigger only) is ready to enable the full profile + coverage — see [`docs/SONAR_CI.md`](docs/SONAR_CI.md). The passing Automatic gate was deliberately left untouched.

> The demo seeded a handful of smells in `src/greeting.js` (unused variables, S1481; duplicated literals, S1192), plus two real bugs in `src/buggy-demo.js` (wrong discount formula, missing `await`) pinned by failing tests. The crew fixed them one per cycle; tests pin real behaviour so a bad fix fails verification.

## Built with Tirion — build log

_Real Tirion sessions used to build this project (a seeded scaffold came first; Tirion built the features below, each reviewed and test-verified before committing):_

| Date | Tirion prompt (short) | Commits produced |
|---|---|---|
| 2026-12-18 | "Plan first, then add a duplicate-string-literal detector (S1192) to src/scanner.js following the existing pattern, with tests; keep tests passing; show diff before commit." | `feat: S1192 duplicate-literal detector (built with Tirion)` |
| 2026-12-19 | "Add parked-for-a-human count (skippedKeys) to the dashboard status API and a counter card; cover it in tests." | `feat: dashboard shows parked-for-a-human count (built with Tirion)` |
| 2026-12-20 | Headless (`tirion --access workspace --prompt …`, Toolcall Fast free via OpenRouter): "Fix both bugs in src/buggy-demo.js (discount formula, missing await) so the pinned tests pass; do not change tests." | `fix: Tirion headless fix of seeded logic + async bugs (built with Tirion)` |

## Project structure

```
src/
  workflow.js     crew workflow: Scout -> Defender -> Fixer -> Verifier -> report (Omega)
  defense.js      immune system: path/sensitive checks, secret & dangerous-pattern scan, size cap, circuit breaker
  fixer.js        Tirion headless fix (absolute path, no shell) + deterministic safe-fixes
  scanner.js      offline S1481 unused-variable scanner + declaration removal
  testScout.js    failing-test scout (test/<name>.test.js -> src/<name>.js)
  sonar.js        SonarQube Cloud API client (all issue types + quality gate)
  runStore.js     runs/ state, checkpoint-adjacent journals, idempotency ledger
  dashboard.js    live visualization server (dashboard + /api/status)
  nightLoop.js    unattended loop, heartbeat log, morning report, PID file for the watchdog
  greeting.js     seeded demo module (debt fixed by the crew)
  buggy-demo.js   seeded logic + async bugs (fixed by Tirion, tests pin behaviour)
  probe-demo.js   live auto-scan probe (planted mid-run, found + fixed unattended)
scripts/
  crashDemo.mjs   pull-the-plug test (Recipe 39 pattern)
  submitFixPr.mjs morning handover as a PR (refuses unless gate OK; dry-run by default)
  watchdog.ps1    Scheduled-Task watchdog: restarts a dead night run from checkpoint
test/             node:test suites (behaviour, workflow, defense, dashboard, seeded bugs)
runs/             evidence: night-shift logs, state, effects, checkpoints, morning report
docs/             demo script, social drafts, submission pack, Sonar setup/CI, run notes
```

## Tech notes / honesty box

- Omega packages used: `@future-agi/omega-core` (+ `/testing` for the scripted model), `@future-agi/omega-sdk`, `@future-agi/omega-memory` — all from the `@future-agi` scope, per the hackathon prompt.
- The deterministic fallback fixer exists so judges can re-run the pull-the-plug test with no model key; every use is logged (`mode: "deterministic"` vs `"tirion"` in `runs/state.json`).
- Offline mode scans for S1481, S1192, and failing tests; live mode fixes whatever SonarQube returns that matches a known-safe pattern (or hands it to Tirion). Anything else is **parked** (`runs/state.json` → `skipped`) so it never blocks the queue, and the morning report lists it under "left for you".
- Fixes are applied to the working tree and recorded only after verification; a human reviews and commits them in the morning (or via `npm run submit-pr`). There is no auto-merge — that is deliberate, so nothing lands on `main` unattended.
- The crew only fixes patterns it can verify. Logic/async bugs are handled by Tirion when enabled (prompt includes the failing-test output) and parked otherwise — see `test/buggy-demo.test.js` for the pinned examples.
- Demo video script, social drafts, and the full submission pack (including feedback-form draft) are in [`docs/`](docs/).

Made with 🌙 by a crew that works while you sleep.
