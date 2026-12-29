# 15 · Seamless speech, dialogue and mix

Use this as a development prompt from the workspace root. Follow G-build/DRIVER.md, preserve conversational play and continue autonomously when the checks pass.

**Dependencies** · 03, 07, 10

**Read** · E-immersion/MEDIA.md, F-architecture/PROVIDERS.md

## Implement

1. Implement interruptible microphone input, editable draft reconciliation, push to talk, captions and switching between spoken and typed replies without duplicate intents.
2. Build a persistent ensemble voice registry, synthesis adapters, emotional controls, pronunciation and replay. Add music, environmental layers, effects, ducking and independent mute.
3. Connect to committed scene events. Cancel stale audio on branch changes. Provide offline captions and no-recording defaults.

## Prove it

- Interrupt a companion mid-line, revise an order in text and verify a single action. Restart and compare voice identities.
- Deny microphone, remove a voice model, and verify no skipped decision. Test physical output separately from mocked synthesis.

Run the applicable cases in H-tests/ACCEPTANCE.md in addition to these checks. Update G-build/STATUS.md with exact evidence, unresolved live tests and the next eligible phase. Keep implemented, simulated and unavailable features distinguishable.
