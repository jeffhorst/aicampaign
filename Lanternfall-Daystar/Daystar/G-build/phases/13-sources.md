# 13 · Adventure PDFs and generated worlds

Use this as a development prompt from the workspace root. Follow G-build/DRIVER.md, preserve conversational play and continue autonomously when the checks pass.

**Dependencies** · 07, 12

**Read** · B-memory/IMPORT.md, D-tabletop/EDITOR.md

## Implement

1. Implement local PDF and scan ingestion, page anchors, confidence review, GM-only indexing, map alignment and clean handouts. Support mixed original and supplied content.
2. Build the dependency graph for scenes, keys, hooks, secrets, outcomes, alternate paths and edition conversions. Establish stable truths before generating nearby locations.
3. Add procedural layout from a validated graph and style-consistent geography at world, regional and settlement levels. Validate exits before decoration.

## Prove it

- Use a locally created test PDF with a scan, shifted page numbers, hidden room label and contradictory clue. Verify no player leak and meaningful gaps.
- Change one source revision after play. Preserve played history and distinguish adaptations.

Run the applicable cases in H-tests/ACCEPTANCE.md in addition to these checks. Update G-build/STATUS.md with exact evidence, unresolved live tests and the next eligible phase. Keep implemented, simulated and unavailable features distinguishable.
