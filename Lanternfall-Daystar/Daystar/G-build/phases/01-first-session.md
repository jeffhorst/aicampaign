# 01 · First playable conversation

Use this as a development prompt from the workspace root. Follow G-build/DRIVER.md, preserve conversational play and continue autonomously when the checks pass.

**Dependencies** · Existing kit

**Read** · START-HERE.md, A-play/GM-LOOP.md, F-architecture/SYSTEM.md, F-architecture/INTERFACES.md

## Implement

1. Run the local capability probe and starter checks. Verify that the prompt-based GM can run from a synthetic slot. Do not run session zero on behalf of the real player.
2. Scaffold the strict TypeScript workspace, React client, same-origin server and SQLite repository. Lock tested dependencies. Add development, check, build, start and browser test scripts.
3. Ship a playable local conversation with a hero name, a companion, a small original situation, at least three meaningfully different approaches, physical face entry, a clear receipt and a second decision. Include an explicit freeform handoff to the prompt GM. Keep private answers server-side.
4. Save every settled action and pending roll. Include resume, pause, feedback, retry and a visible distinction between scripted sample and real GM. Keep the first release independent of models, artwork, camera and network.

## Prove it

- Start clean with no provider keys and play two different outcomes through a browser. Restart during a roll and resume exactly.
- Verify a declined hypothetical leaves state unchanged. Photograph or capture the actual UI using a synthetic save. Supply a tested launch command.

Run the applicable cases in H-tests/ACCEPTANCE.md in addition to these checks. Update G-build/STATUS.md with exact evidence, unresolved live tests and the next eligible phase. Keep implemented, simulated and unavailable features distinguishable.

## Daystar path

Keep the neutral sample for tests. Implement a local opt-in Daystar profile loader for the player-facing application. Verify it starts all four at level 2 and 2,000 XP with the revised roles, real portraits and no new-character prompt. Verify it cannot overwrite an existing campaign.
