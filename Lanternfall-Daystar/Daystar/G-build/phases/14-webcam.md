# 14 · Calibrated polyhedral recognition

Use this as a development prompt from the workspace root. Follow G-build/DRIVER.md, preserve conversational play and continue autonomously when the checks pass.

**Dependencies** · 04, 09, 10

**Read** · E-immersion/DICE.md

## Implement

1. Integrate the tray state machine with the actual roll ledger. Add detector profiles for each supported die, calibration, result correction, percentile convention and multi-die separation.
2. Handle lighting drift, occlusion, cocked dice, ambiguous faces and reconnect. Preserve every accepted face and show confidence locally.
3. Implement per-profile evaluation reports and enforce review until release criteria pass. Keep manual entry reachable in one action.

## Prove it

- Replay identical frame sequences without a duplicate roll. Force invalid face ranges and verify pending state.
- Measure real held-out sets for each claimed profile. Separate supported, review-only and untested profiles.

Run the applicable cases in H-tests/ACCEPTANCE.md in addition to these checks. Update G-build/STATUS.md with exact evidence, unresolved live tests and the next eligible phase. Keep implemented, simulated and unavailable features distinguishable.
