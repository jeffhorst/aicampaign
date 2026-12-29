# Physical dice as the primary input

A camera is a reader, never an independent source of randomness. The player rolls real dice. Bind a throw to one open action. Preserve the original faces separately from every modifier and correction.

## Feasibility before expansion

Use the actual fixed webcam and tray when available. Request video only after the player enables it. Run on localhost or a trusted HTTPS origin on a second device. Confirm permission, crop to the tray and discard raw frames after use. Keep preview visible with a clear stop control. No cloud vision by default.

Start with a single large high-contrast numbered d20. Fix focus if available and calibrate tray polygon, empty background, lighting, scale and visible orientation. Collect labeled examples across faces, yaw, glare, shadows, nearby hands and edge cases. Separate calibration throws from held-out tests by session. A synthetic fixture tests code paths only.

## State transitions

1. **Requested.** Record command ID, revision, dice multiset, actor and purpose. Retire old frames. Wait for a cleared tray or a new release. Never accept a stationary die from the previous action.
2. **Moving.** Detect motion inside the tray and a recent hand departure. Reject foreign objects and clipped dice. Require a quiet window such as 400 ms, calibrated for the device.
3. **Candidate.** Detect separate dice and classify the visible top plane and numeral or pips. Compare multiple stable frames. Validate count, shape, face range and request. Treat confidence as empirical per device and die set. Avoid relying on one OCR score.
4. **Review.** Overlap, cocked dice, occlusion, unexpected count, unsupported style, 6/9 ambiguity or low confidence keep the roll pending. Show local crop and candidate. Offer typed or spoken correction and explicit confirmation. A reroll requires a stated reason.
5. **Accepted.** Commit exactly once with request ID, raw faces, method and calibration ID. Arm the next request only after a clear or new release. Resolve using the rules ledger. Store corrections as linked records and recompute downstream changes openly.
6. **Interrupted.** Revoked permissions, camera loss or reconnect returns to the same request. Never substitute a digital PC die. Use manual raw faces while unavailable.

## Release criteria

Keep automatic acceptance opt-in per calibrated profile. Suggested engineering gate for each supported die type and camera setting is at least 300 labeled independent held-out throws, zero incorrect automatic acceptances, at least 90% accepted automatically under declared normal lighting and no double commit. Report denominators, manual-review fraction, error rate among accepted throws and p95 settle-to-result latency. This is a release target, not a reliability guarantee. Force review outside tested conditions.

Expand to d6 pips and numerals, d8, d12, d10, percentile pairs and d4 variants separately. Handle d4 top versus base printing explicitly. For percentile rolls identify the tens die and interpret 00 plus 0 as 100. Test mixed-dice requests separately. Until a profile passes, confirm each read. Record unavailable devices as untested.
