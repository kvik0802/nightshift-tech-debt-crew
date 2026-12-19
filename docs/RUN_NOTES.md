# Run notes — transparency on the logs

The run logs in `runs/` are append-only evidence and are never edited after
the fact (hackathon Rule 9: faked logs = disqualification). This note explains
the anomalies a reviewer will see in `runs/nightshift.log`.

## The `gate=ERROR` window (2026-12-19T21:03Z–21:07Z, 12 cycles)

**What happened:** commits `8fc86c3`/`dad4aa4` added the Sonar CI workflow and
the PR-submit script. SonarCloud's analysis of that new code found 3 security
vulnerabilities (unpinned GitHub Actions, `npm ci` without `--ignore-scripts`,
and a log-injection warning in the PR script), which dropped
`new_security_rating` to C and flipped the quality gate to ERROR for ~12 cycles.

**How it was caught:** the crew's Verifier logs the live gate every cycle, so
the window is visible in `nightshift.log` itself.

**Fix (`68a0493`):** pinned all actions to full commit SHAs, added
`--ignore-scripts`, sanitized all logged values in the PR script, and taught
the crew's Sonar client to fetch *all* issue types (it previously only fetched
code smells and was blind to vulnerabilities). Re-analysis of `68a0493`:
**gate OK, 0 open issues**, and cycles returned to `gate=OK` immediately.

## Multiple run attempts (archived, all real)

| File | What it is |
|---|---|
| `runs/nightshift-run1.log` | Run 1 (deterministic mode, 6h53m, 2026-12-18) |
| `runs/nightshift-run2-attempt1.log` | Run 2 restarted after the quoted-literal attribution fix |
| `runs/nightshift-run2-attempt2.log` | Restarted after the verifier-env isolation fix |
| `runs/nightshift-run2-attempt3.log` | Restarted after the dashboard gate-label fix |
| `runs/nightshift.log` | Final clean run (Tirion mode, Defender stage, verifier test-gating) |

Early attempts exposed real bugs (quoted-literal parsing, nested test-runner
env leaking into the Verifier, Tirion git-push loops in headless mode); each
was fixed, regression-tested, and committed before restarting — which is why
the attempts are archived instead of deleted.
