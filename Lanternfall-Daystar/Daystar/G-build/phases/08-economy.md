# 08 · Expeditions, rewards and progression

Use this as a development prompt from the workspace root. Follow G-build/DRIVER.md, preserve conversational play and continue autonomously when the checks pass.

**Dependencies** · 06, 07

**Read** · C-pathfinder/CHALLENGES.md, C-pathfinder/TACTICS.md

## Implement

1. Implement elapsed-time segments, resource transactions, equipment load, coins, containers, mounts, provisioning, sleep, fatigue, light, components, spell usage and recovery.
2. Implement trade stock, services, crafting interruptions, acquisition, transfers, identification, flexible wealth monitoring and owner-level receipts.
3. Build objective IDs, exact XP pools, distinct exploration, story and roleplay bonuses, level thresholds and independent difficulty settings.

## Prove it

- Test a lamp expiry during a search, load change mid-journey, daylight transition, partial rest and a resumed crafting job.
- Verify duplicate rewards are rejected and wealth trend calculations never double count a sold item.

Run the applicable cases in H-tests/ACCEPTANCE.md in addition to these checks. Update G-build/STATUS.md with exact evidence, unresolved live tests and the next eligible phase. Keep implemented, simulated and unavailable features distinguishable.
