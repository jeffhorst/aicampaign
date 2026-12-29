# 06 · Integrated character creation and leveling

Use this as a development prompt from the workspace root. Follow G-build/DRIVER.md, preserve conversational play and continue autonomously when the checks pass.

**Dependencies** · 05

**Read** · C-pathfinder/CHARACTERS.md, B-memory/schemas/character.schema.json

## Implement

1. Expand the character schema with versioned permanent choices and temporary effects. Validate the four Bellwater sheets first, then support progression from level 1 and custom builds.
2. Implement build history, prerequisites, archetypes, feats, skill ranks, alternate traits, planned levels, retraining, classes, prestige progression, spell preparation, companion creatures and inventory. Build a coverage matrix and prioritize usable core paths.
3. Add export, print, editable custom packs and the staged Hero Lab Classic importer. Map only verified actual formats. Keep unsupported fields visible.

## Prove it

- Build a martial and a prepared caster and compare totals independently. Test equipment removal and an expired buff.
- Round-trip the sheet. Re-import a representative approved export twice without duplicate bonuses or healing. Flag a missing real sample as pending.

Run the applicable cases in H-tests/ACCEPTANCE.md in addition to these checks. Update G-build/STATUS.md with exact evidence, unresolved live tests and the next eligible phase. Keep implemented, simulated and unavailable features distinguishable.

## Approved overrides

Adopt Party/Import-notes.md. Preserve the two requested campaign corrections across re-import. Provide read-only .por statblock extraction for the confirmed shape, with an explicit diff and conservative unknown-format fallback. Test an old export against the newer sheet using synthetic records.
