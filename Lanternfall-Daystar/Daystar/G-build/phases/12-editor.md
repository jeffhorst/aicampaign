# 12 · Complete map editor and asset library

Use this as a development prompt from the workspace root. Follow G-build/DRIVER.md, preserve conversational play and continue autonomously when the checks pass.

**Dependencies** · 11

**Read** · D-tabletop/EDITOR.md, E-immersion/MEDIA.md

## Implement

1. Implement the editing tools, layers, modular socket system, undo history, validation, publication, player preview and source transform. Keep prior floors visible by default.
2. Support top-down imports with calibration and elevation overlays. Add reusable PNG, WebP, WebM and other supported media, alpha diagnostics, one-shot and looping behavior.
3. Build searchable asset indexing, duplicate detection and loose Arkenforge-friendly interchange. Preserve originals and export scale and anchors.

## Prove it

- Create a map from scratch, reload, edit L1 over visible L0 and verify no lower-floor mutation.
- Measure a known 90 ft hall, transparencies over contrasting grounds and an animated one-shot. Verify external compatibility only against actual software.

Run the applicable cases in H-tests/ACCEPTANCE.md in addition to these checks. Update G-build/STATUS.md with exact evidence, unresolved live tests and the next eligible phase. Keep implemented, simulated and unavailable features distinguishable.
