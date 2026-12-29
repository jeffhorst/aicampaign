# 11 · Isometric tactical viewport

Use this as a development prompt from the workspace root. Follow G-build/DRIVER.md, preserve conversational play and continue autonomously when the checks pass.

**Dependencies** · 09

**Read** · D-tabletop/VIEW.md, B-memory/schemas/surface.schema.json

## Implement

1. Build PixiJS rendering over a separately tested surface graph. Support rotate, zoom, pan, stacked picking, terrain extrusion, walls, bridges, flying tokens and footprints.
2. Add movement previews, legal drag, targeting, initiative, reactions, light, fog, effect templates, animation queue and keyboard alternative. Filter all map payloads on the server.
3. Use self-created simple assets so that tactical correctness can be tested independently from generative art. Preserve text parity.

## Prove it

- Run the bridge scene across 12 camera configurations. Compare path costs to text combat.
- Hide an enemy behind a door and inspect player payloads, previews and accessibility tree for leakage.

Run the applicable cases in H-tests/ACCEPTANCE.md in addition to these checks. Update G-build/STATUS.md with exact evidence, unresolved live tests and the next eligible phase. Keep implemented, simulated and unavailable features distinguishable.
