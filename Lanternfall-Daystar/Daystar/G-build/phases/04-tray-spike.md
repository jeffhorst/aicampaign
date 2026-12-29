# 04 · Early physical dice experiment

Use this as a development prompt from the workspace root. Follow G-build/DRIVER.md, preserve conversational play and continue autonomously when the checks pass.

**Dependencies** · 01

**Read** · E-immersion/DICE.md

## Implement

1. Build a standalone local d20 calibration view with permission controls, tray region, motion history and stable face candidate. Keep raw images ephemeral.
2. Start with a clearly marked manual review workflow and pluggable detector. Create a labeled replay fixture and an evaluation report. Make no claim based on OCR confidence alone.
3. Document failure modes, target hardware and latency. Keep full dice support independent from the rest of gameplay.

## Prove it

- Verify decline, tray movement, ambiguity, stale frame, repeated frame and camera loss against the same pending request.
- If hardware is available measure real throws. Otherwise retain a device-pending record and continue.

Run the applicable cases in H-tests/ACCEPTANCE.md in addition to these checks. Update G-build/STATUS.md with exact evidence, unresolved live tests and the next eligible phase. Keep implemented, simulated and unavailable features distinguishable.
