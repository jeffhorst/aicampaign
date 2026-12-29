# 02 · History and private state

Use this as a development prompt from the workspace root. Follow G-build/DRIVER.md, preserve conversational play and continue autonomously when the checks pass.

**Dependencies** · 01

**Read** · B-memory/SAVES.md, B-memory/KNOWLEDGE.md, F-architecture/DATA.md

## Implement

1. Implement command deduplication, per-branch revisions, private and player projections, recipient views and correction events. Validate JSON at ingress.
2. Build compatible import from disposable helper databases and numbered fallback JSON. Keep original files untouched. Retain pending actions and digital dice.
3. Add backup, restore, branching, reconnect, log compaction and deterministic replay using pinned versions.

## Prove it

- Inject a crash before and after commit. Race two tabs and replay an identical command.
- Compare imported projections and branches across restart. Run the private canary scan.

Run the applicable cases in H-tests/ACCEPTANCE.md in addition to these checks. Update G-build/STATUS.md with exact evidence, unresolved live tests and the next eligible phase. Keep implemented, simulated and unavailable features distinguishable.
