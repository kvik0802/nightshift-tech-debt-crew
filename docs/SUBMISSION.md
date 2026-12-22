# 📤 Submission pack — copy-paste fields

Submit at https://www.wemakedevs.org/hackathons/nightshift (project page) before
**Dec 23, 2026, 11:59 PM IST**.

## Fields

- **Project name:** Nightshift Tech-Debt Crew
- **Repo:** https://github.com/kvik0802/nightshift-tech-debt-crew
- **SonarQube:** https://sonarcloud.io/project/overview?id=kvik0802_nightshift-tech-debt-crew
- **Run log:** `runs/nightshift.log` in the repo — spans 2026-12-18T18:46Z → 2026-12-19T01:40Z (6h53m, unattended, 12 fixed, 0 open, gate OK throughout)
- **Demo video:** ready at `video-src/nightshift-demo-final.mp4` (61s, 1280×720, silent with title cards — real dashboard/terminal recordings). Upload unlisted (YouTube/Drive) and paste the URL here before submitting: <paste URL>
- **X post:** <paste link>
- **LinkedIn post:** <paste link>

## Short description (if the form asks)

Omega agents take the night shift on boring code-quality debt: Scout reads
SonarQube issues (or the built-in S1481/S1192 scanners offline), Fixer applies a
verified safe-fix (Tirion headless when enabled, deterministic otherwise), and
Verifier re-scans + runs the full test suite + checks the live SonarQube quality
gate before anything is recorded as done. Crash-safe checkpoints mean a 3 AM kill
resumes mid-job without repeating finished work. Built with Tirion (two recorded
sessions in the repo history), run on an unattended 6h53m night shift, and handed
over in the morning with an honest report (fixed / parked-for-a-human / gate).

## Feedback form draft (Tirion + Omega)

### Tirion — what worked
- Headless mode (`tirion --access workspace --prompt …`) worked as a tool for the
  Fixer agent: one seeded unused-variable issue was fixed end-to-end via Tirion
  (recorded `mode: "tirion"`, verifier suite green) in ~14s in a clean workspace.
- Desktop sessions were productive for building features (S1192 scanner detector,
  dashboard "parked" counter): plan-first prompts, readable diffs, checks panel.
- It detected our SonarQube project from `sonar-project.properties` and connected
  the SonarQube MCP server with one OAuth-style token page.

### Tirion — what broke / surprised
- Free Groq models (gpt-oss-120b/qwen3.8-27b) reject Tirion agent requests:
  ~10k-token base request (system+tools) exceeds their 7–8k free TPM caps (413).
- Gemini free tier ran out of daily quota mid-session (RESOURCE_EXHAUSTED, 20 req/day
  for the routed flash model); OpenRouter free GLM was upstream 429 for ~5 min.
- `--build-base-model <id>` routing is opaque: bare ids were sent to the default
  provider and rejected (400/404); provider selection seems to follow the Build
  role/profile, which isn't obvious from --help.
- Vortex sign-in succeeded but then said "not enabled for organization" — paid-plan
  requirement only becomes clear after connecting. A pre-flight hint would help.
- Windows: `npm test` via the PowerShell shim failed while `npm.cmd test` passed.
- Buried-the-config warning about the bundled `gemini-2.5-flash-lite` profile
  appears in every run, even when that profile isn't in use.

### Tirion — what's missing
- Per-provider free-tier token budget guidance in the picker (TPM/RPM/day), so users
  can pick a model that can actually fit an agent request.
- A headless flag to cap provider retries/timeout (one 429 burned ~5 minutes).
- Clearer model-id routing docs for `--build-base-model` / `--build-provider-profile`.

### Omega — what worked
- Recipe 39's checkpoint pattern worked exactly as advertised: SIGKILL mid-fix,
  resume from `runs/checkpoints.json`, scout not re-run, fix applied exactly once
  (idempotency key), verified by the crash test.
- `defineWorkflow` + toolSteps + a scripted-model agentStep gave a clean
  Scout → Fixer → Verifier → report crew with zero API cost for the unattended run.
- Long unattended loop (6h53m, ~356 cycles) stayed stable; state/effects journals
  made every step inspectable.

### Omega — what broke / surprised
- Docs/recipes in the repo import `@omega/core`, but the published npm scope is
  `@future-agi/omega-*` — the hackathon page warns about this; the cookbook pages
  themselves don't, so first-run confusion is easy.
- The `[OMEGA_WORKFLOW_TOOL_JOURNAL_ABSENT]` warning prints on every run even when
  you handle idempotency yourself.
- A live-model agentStep (Gemini) intermittently failed whole cycles after ~2 min
  of provider retries on free-tier 429s — the scripted writer + fallback wrapper
  was the reliable choice for unattended runs.

### Omega — what's missing
- A built-in run dashboard/viewer (we hand-rolled one reading logs/state; judges
  loved seeing agents light up live).
- Cookbook examples using the published `@future-agi` npm scope names.
- Guidance on bounding live-model retries inside workflow steps for long runs.

## Pre-submit checks (tick before you hit Submit)
- [ ] Demo video URL pasted + plays unlisted/public, ≤ 3:00
- [ ] X and LinkedIn posts are live (tags: @SonarSource @FutureAGI_ @WeMakeDevs), links pasted
- [ ] SonarQube project page still shows gate **Passed** on main
- [ ] `main` pushed (latest commit), `npm test` green locally
- [ ] Revoke the temporary SonarQube/Gemini/OpenRouter keys after submitting
