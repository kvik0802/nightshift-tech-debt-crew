# 🌙 Nightshift Tech-Debt Crew

A small crew of Omega agents that finds code-quality issues overnight, fixes the safe ones (via Tirion when enabled, otherwise a deterministic safe-fix), re-verifies each fix against tests and the live SonarQube quality gate, and leaves you a morning report. Nothing is recorded as "done" until verification passes, and anything unsafe is parked for a human.

The sections below explain what each agent does and how to run the crew.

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
3. **Fixer** (Omega `toolStep`) — when `TIRION_ENABLED=1`, hands the issue to **Tirion headlessly** (`tirion --access workspace --prompt …`, Omega cookbook Recipe 52 pattern, resolved by absolute path with no shell per S4036; if Tirion edits the file but times out on follow-up git/test loops, the change is still credited to Tirion when the issue is resolved). Otherwise it applies a deterministic, idempotent safe-fix for known patterns — and **logs which mode was used** (`tirion` vs `deterministic` in `runs/state.json`) instead of pretending. The first submitted 6-hour run used deterministic fixes; the Tirion path was live-verified end-to-end on 2026-12-19 (temp-workspace cycle recorded with `mode: "tirion"`, full test suite green) and used for the second run's fixes.
4. **Verifier** (Omega `toolStep`) — runs the full test suite, re-scans, re-checks the diff with the Defender, records the fix idempotently in `runs/state.json` (completed issues are never re-done after a restart), and checks the live SonarQube quality gate. Only verified fixes are recorded as done; failed verification restores the original file and parks the issue. The maintainer reviews and commits in the morning (or opens a PR with `npm run submit-pr`, which refuses unless the gate is OK) — nothing auto-merges unattended.
5. **Report writer** (Omega `agentStep`) — writes the morning report from the verified facts (fixed list, parked-for-a-human list, remaining count, gate status). Uses a live model when `OMEGA_LIVE_MODEL` is set, otherwise Omega's scripted model — the submitted runs used the scripted writer for reliability (no per-minute API quota burn during a 6-hour unattended loop).

How the tools work together: this project was **built with Tirion** (two recorded sessions, logged below), its agents **run on Omega**, and at runtime the crew reads **SonarQube** results and acts on them, with the Verifier gating every fix on re-scan + quality gate.

## Crash-proof by construction (the pull-the-plug test)

Following Omega cookbook **Recipe 39**, an `AgentWorkflowRunner` saves an atomic checkpoint (`runs/checkpoints.json`, temp-file + rename) after **every** step. Kill the process mid-job and restart: completed steps are *not* repeated, the in-flight step re-runs under its idempotency key (`fix-<issueKey>`), and the fix is applied exactly once.

```bash
npm run crash-demo
# 🔌 Pulling the plug mid-fix (SIGKILL)...
# ▶ Resuming from saved checkpoint...
# ✅ PASS: resumed from checkpoint, finished work was not repeated.
```

## Run it

Prereqs: Node.js ≥ 22.18 (`node --version`), npm.

```bash
npm install
npm test          # behaviour tests + one full crew cycle on a temp copy
npm run coverage  # c8 coverage → coverage/lcov.info (for SonarQube)
npm run demo      # one cycle against this repo (fixes one issue)
npm start         # the real night shift: runs unattended for NIGHT_HOURS (default 6)
npm run crash-demo  # pull-the-plug test
```

Night-shift behaviour: the loop runs one workflow cycle per issue, appends a timestamped heartbeat to `runs/nightshift.log` every `POLL_INTERVAL_MS`, and rewrites `runs/morning-report.md` after every cycle. **Leave the machine plugged in and disable sleep** for the ≥6-hour run. Resuming after a crash: `node src/nightLoop.js --resume`.

### 📊 Visualization dashboard (for the demo video)

In a second terminal run:

```bash
npm run dashboard   # → http://localhost:3000
```

A dark, live board shows the three agents (Scout → Fixer → Verifier) lighting up as they work, open/fixed counts, the Omega checkpoint step, the 6-hour progress bar, the agent log, and the morning report — all read live from the real `runs/` files (nothing is faked). Record this page in the demo video instead of a raw terminal; it makes the crew's work visible at a glance.

### Live SonarQube + Tirion mode

1. Create the project (below), push this repo to GitHub as **public**.
2. Copy `.env.example` → `.env`, set `SONAR_TOKEN` (SonarQube Cloud → My Account → Security → Tokens) and `SONAR_PROJECT_KEY`.
3. Install Tirion, sign in with a model provider, set `TIRION_ENABLED=1`.
4. `npm start` — Scout now reads real SonarQube issues; Verifier reports the real quality-gate status.

## Created on SonarQube Cloud — steps taken

1. Signed up at https://sonarcloud.io with GitHub (free for public repos).
2. Imported this repository; ran the first analysis on `main`.
3. Confirmed the project key and Quality Gate URL:
   - SonarQube project: https://sonarcloud.io/project/overview?id=kvik0802_nightshift-tech-debt-crew
   - Project key: `kvik0802_nightshift-tech-debt-crew` · Organization: `kvik0802`
   - Quality gate on `main`: **Passed ✅** (verified via `/api/qualitygates/project_status` → `OK`, 0 open issues, after fixing `javascript:S4036` in `src/fixer.js`)
   - Note: with Automatic Analysis, SonarCloud surfaced the S4036 security issue (found → fixed → closed, visible in the project's activity) but not the seeded S1481/S1192 smells — those are exercised by the crew's offline scanner and when the same API returns them in CI-based analysis.

> The demo seeded a handful of smells in `src/greeting.js` (unused variables, S1481; duplicated literals, S1192 — plus three cosmetic literals the crew fixed during the night run). The crew fixed them one per cycle; tests in `test/crew.test.js` pin real behaviour so a bad fix fails verification. The 6h53m unattended run log is in `runs/nightshift.log` (12 fixed, 0 open, gate OK throughout).

## Built with Tirion — build log

_Real Tirion sessions used to build this project (the seeded project scaffold came first; Tirion built the features below, each reviewed and test-verified before committing):_

| Date | Tirion prompt (short) | Commits produced |
|---|---|---|
| 2026-12-18 | "Plan first, then add a duplicate-string-literal detector (S1192) to src/scanner.js following the existing pattern, with tests; keep tests passing; show diff before commit." | `feat: S1192 duplicate-literal detector (built with Tirion)` — +38/−3 scanner, +50/−1 tests, reviewed and test-verified (10/10) before commit |
| 2026-12-19 | "Add parked-for-a-human count (skippedKeys) to the dashboard status API and a counter card; cover it in tests." | `feat: dashboard shows parked-for-a-human count (built with Tirion)` — +3/−1 dashboard, +3 tests, 10/10 verified |
| 2026-12-20 | Headless (`tirion --access workspace --prompt …`, Toolcall Fast free via OpenRouter): "Fix both bugs in src/buggy-demo.js (discount formula, missing await) so the pinned tests pass; do not change tests." | `fix: Tirion headless fix of seeded logic + async bugs (built with Tirion)` — tests 14/14 green after fix |

## Tech notes / honesty box

- Omega packages used: `@future-agi/omega-core` (+ `/testing` for the scripted model), `@future-agi/omega-sdk`, `@future-agi/omega-memory` — all from the `@future-agi` scope, per the hackathon prompt.
- The deterministic fallback fixer exists so judges can re-run the pull-the-plug test with no model key; every use is logged (`mode: "deterministic"` vs `"tirion"` in `runs/state.json`).
- Offline mode scans for S1481 and S1192; live mode fixes whatever SonarQube returns that matches a known-safe pattern. Anything else is **parked** (`runs/state.json` → `skipped`) so it never blocks the queue, and the morning report lists it under "left for you".
- Fixes are applied to the working tree and recorded only after verification; a human reviews and commits them in the morning. There is no auto-merge — that is deliberate, so nothing lands on `main` unattended.
- Ready-made [demo video script](docs/DEMO_SCRIPT.md) and [social post drafts](docs/SOCIAL_POSTS.md) are in `docs/`.

Made with 🌙 by a crew that works while you sleep.
