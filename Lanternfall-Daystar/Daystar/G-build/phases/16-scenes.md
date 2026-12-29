# 16 · Artwork, animation and prefetch

Use this as a development prompt from the workspace root. Follow G-build/DRIVER.md, preserve conversational play and continue autonomously when the checks pass.

**Dependencies** · 12, 13, 15

**Read** · E-immersion/MEDIA.md, D-tabletop/EDITOR.md

## Implement

1. Implement local-first media retrieval, consistent character references and optional generation jobs for every visual category in the media spec.
2. Add exact text overlays, modular environments, lighting, transparent effects, accessible descriptions, scene transitions and a cancellable prefetch queue tied to known context.
3. Preserve public and private asset separation. Meter every provider job and allow reusable manual assets to override generation.

## Prove it

- Simulate an unexpected exit while speculative jobs run. Verify no leakage, duplicate billing or delay to player control.
- Inspect one asset per supported category at intended size. Compare handout text exactly and confirm no actor identity drift.

Run the applicable cases in H-tests/ACCEPTANCE.md in addition to these checks. Update G-build/STATUS.md with exact evidence, unresolved live tests and the next eligible phase. Keep implemented, simulated and unavailable features distinguishable.
