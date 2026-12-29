# 10 · Home network and companion displays

Use this as a development prompt from the workspace root. Follow G-build/DRIVER.md, preserve conversational play and continue autonomously when the checks pass.

**Dependencies** · 02

**Read** · F-architecture/INTERFACES.md, I-guides/OPERATIONS.md

## Implement

1. Implement local host administration, deliberate LAN opt-in, trusted HTTPS instructions, device pairing, session expiry, origin protection and display-only authorization.
2. Implement reconnect, event cursors, stale control detection, one controlling human and display-only public projections. Keep real host network changes user-authorized.
3. Add a camera and microphone permission diagnostic and local backup controls.

## Prove it

- Connect two browser contexts and prove a display cannot submit an action. Test a revoked device and missed events.
- Verify actual second-device certificate and capture on an authorized LAN or mark the physical test pending.

Run the applicable cases in H-tests/ACCEPTANCE.md in addition to these checks. Update G-build/STATUS.md with exact evidence, unresolved live tests and the next eligible phase. Keep implemented, simulated and unavailable features distinguishable.
