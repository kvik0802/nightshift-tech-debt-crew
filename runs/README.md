# runs/

Night-shift evidence lives here:

- `nightshift.log` — timestamped heartbeat + every crew action (the ≥6-hour unattended run log for submission)
- `state.json` — idempotency ledger: which issue keys are completed, how each was fixed (`tirion` vs `deterministic`)
- `effects.jsonl` — side-effect journal used by the pull-the-plug test
- `checkpoints.json` / `checkpoints.jsonl` — Omega workflow checkpoints (crash-resume proof)
- `morning-report.md` — the crew's handover note, rewritten after every cycle
