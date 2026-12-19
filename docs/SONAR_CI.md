# SonarQube CI-based analysis (optional upgrade)

**Current state:** the project passes its quality gate via SonarCloud
**Automatic Analysis** (verified OK, 0 open issues). Automatic analysis only
surfaced one security issue (S4036, fixed) — it does not surface the S1481
(unused variable) / S1192 (duplicated literal) smells that the crew's offline
scanners handle.

**CI-based analysis** runs the full Sonar way profile via SonarScanner and
uploads the c8 lcov coverage (`npm run coverage`). To enable it:

1. SonarCloud → project `nightshift-tech-debt-crew` → **Settings → Analysis
   Method** → switch to **CI-based analysis** (this disables Automatic
   Analysis for the project — do this only when ready, it's a one-way switch
   per project setup flow).
2. Ensure repo secret `SONAR_TOKEN` exists: GitHub → repo **Settings →
   Secrets and variables → Actions** (already set from local `.env`).
3. GitHub → **Actions → SonarQube (CI-based analysis, manual) → Run workflow**.
4. Check the project in SonarCloud: S1481/S1192 issues from the seeded demo
   code appear (the crew's offline scan already fixes these patterns), and
   coverage shows from `coverage/lcov.info`.
5. Optionally add `push`/`pull_request` triggers in
   `.github/workflows/sonar.yml`.

Until step 1 is done, leave the workflow dormant (it only runs manually) —
the passing Automatic Analysis gate is untouched.
