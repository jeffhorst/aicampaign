# 09 · Tactical combat in text

Use this as a development prompt from the workspace root. Follow G-build/DRIVER.md, preserve conversational play and continue autonomously when the checks pass.

**Dependencies** · 05, 06, 07, 08

**Read** · C-pathfinder/TACTICS.md, C-pathfinder/CHALLENGES.md

## Implement

1. Build a combat state machine with awareness, initiative ties, surprise, delay, ready, interrupt stack, action economy, rounds and timed expiry. Start with coordinates and commands.
2. Implement movement legality, threats, opportunity attacks, cover, concealment, maneuvers, casting, targeting, mitigation, dying and configured defeat outcomes. Clearly flag unsupported interactions.
3. Add encounter budgeting, AI tactics from perceived facts, leadership orders, morale and alternate resolutions. Implement interrupted save and resume.

## Prove it

- Run a mixed encounter with two allies, ranged cover, movement interrupt, readied action and retreat. Compare replay to the original state.
- Run an entirely nonviolent resolution with the same objective key and validate fair XP.

Run the applicable cases in H-tests/ACCEPTANCE.md in addition to these checks. Update G-build/STATUS.md with exact evidence, unresolved live tests and the next eligible phase. Keep implemented, simulated and unavailable features distinguishable.
