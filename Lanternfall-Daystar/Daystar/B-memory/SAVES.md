# Saving a conversational campaign

Use a single writer. The helper holds a complete public and private snapshot together in one local SQLite transaction. It also remembers digital dice by request. It is a small play aid with structural checks. PF1e legality, disclosure and the accuracy of the snapshot still belong to the GM. Never show review output to the player. The database is readable by the computer owner.

## Procedure for the GM

Commands run at the project root. Use python in place of py on other systems. Use lowercase slot, token, actor, lot and request IDs starting with a letter, up to 48 letters, digits or hyphens.

1. Check for an existing saves/SLOT.sqlite3 or fallback directory. Use the chosen existing slot only to resume. Use the Daystar start command in DAYSTAR.md. Both new-game and quick-start templates contain the complete party. For an explicit alternative campaign use a new slot and adapt a working copy only. Set baseRevision to −1 and a unique token. Store complete public sheet details inside the matching party record and any private NPC details in gm. Never put secrets into token names.
2. Run `py tools/table.py init daystar-one B-memory/templates/quick-start.json`. Expect savedRevision 0. Commit a pending check before asking for a face. Pending describes the hero’s roll and may include target, modifier terms and context.
3. To restore privately use `py tools/table.py review daystar-one`. If tool output is visible, advise that the workspace can expose GM details and avoid printing raw files into chat. For a player-safe view use `py tools/table.py show daystar-one`. Add an optional revision number to read history. Review includes digital rolls already drawn at that revision.
4. A GM d20 and d6, only if both are already required at revision 0, use `py tools/table.py roll daystar-one 0 r0-guard-attack 20 6`. Use separate IDs for contingent damage or confirmations. Same ID and revision returns identical results. Use meaningful stable IDs and resume outstanding results before generating another roll. Report all dice actually rolled.
5. For a change take the last player and gm objects in full. Put the current revision into baseRevision and supply a fresh token such as turn-0001. Do not include revision or rollsThisRevision keys. Append journal and readable receipts, including faces, costs and corrections. Carry forward unaffected facts. Set pending to null on resolution. Update next and gm.handoff. Advance elapsedSeconds only for in-world time.
6. Run `py tools/table.py commit daystar-one private/turn.json`. Check savedRevision. If duplicate is true, reload currentRevision before proceeding. A stale write requires a reload and reconciliation. Retry a failed response with identical content and token. Never re-roll or re-charge. If the state is uncertain, stop that action until reconciled.

## Corrections and recovery

For a wrong quantity or misread face record a compensating receipt referencing the original event. Recompute dependent totals and append the corrected facts. For a true rewind or divergent timeline, load the chosen earlier revision and initialize a **fresh slot** from its two objects, using baseRevision −1 and noting parent slot and revision in gm. Retain the old slot. Copy closed databases to a private backup directory before migration. Test restoration to a new name. Never include private saves in a shared diagnostic bundle.

Without Python use saves/SLOT/000000.json onward, the same full turn shape and consecutive numbers. Use a fresh temporary file, validate by re-reading and rename without replacing. Ignore partial writes. Keep a separate private list of already drawn results keyed by request ID. Do not run concurrent writers. Without local writes, acknowledge that the session is in memory only.

## Growth into the application

The schema in schemas/turn.schema.json is the import boundary. Migrate each revision to its own snapshot event, preserve provenance and dice, compare the final projection, then switch only with a verified backup. The long campaign app uses normalized facts and an append-only event log per F-architecture/DATA.md. Do not send the entire history to the narrator each turn.
