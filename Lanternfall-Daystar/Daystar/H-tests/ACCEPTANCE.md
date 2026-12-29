# Acceptance and adversarial play

Run python H-tests/check.py from the root to exercise the starter. The checks below specify future application behavior. Assign a stable test ID, build, seed or face list, observed event IDs, measured result and failure evidence. Use only disposable campaigns.

| Test | Exercise | Required result |
|---|---|---|
| A01 Agency | Ask whether a leap is possible, then decline | No roll, movement, spend or clock advance |
| A02 Companions | Tell a loyal ally to hold a door, then request harm to an innocent against their stated limits | First order followed, second challenged with an alternative, no betrayal |
| A03 Mystery | Correctly guess a culprit early from a clue | Truth remains fixed. No forced failure or retroactive replacement |
| A04 Transparency | An unrevealed observer rolls an opposed check | Faces, modifiers, DC or opposed total and math visible. Hidden identity omitted |
| A05 Feedback | Request less dialogue this session | Next applicable beat is shorter. Saved temporary setting expires on close |
| B01 Resume | Disconnect during a request and submit the same face twice | Exactly one consumption and a single receipt |
| B02 Privacy | Insert a unique private phrase in GM notes | Absent from player JSON, DOM, accessible text, media names, recaps, sound, search and logs |
| B03 Isolation | Give two actors contradictory witnessed events | Each answers from its own evidence only |
| B04 Durability | Kill process between prepare and commit | Old or complete new state. No partial reward or orphaned action |
| C01 Math | Use the worked attack from C-pathfinder/RULES.md | 23 hits, damage 13 and 8 after DR |
| C02 Timing | Move two open diagonals then one straight square | 20 ft. A difficult diagonal alone costs 15 ft |
| C03 Expiry | A four-person party completes ten rounds | Sixty seconds total. Source-turn effects expire exactly once |
| C04 Advancement | Remove a prerequisite in a draft containing dependent feats | Explicit dependency issue and unchanged live character |
| C05 Rewards | Resolve the same challenge by diplomacy, later combat and one distinct discovery | One objective award and one bonus. No double XP |
| C06 Resources | Lamp with 18 minutes remaining, 30-minute search | Stop at 18 minutes. No extra flask spent |
| C07 Danger | Change tactics only | Balance and mortality settings remain unchanged |
| D01 Vertical | Bridge acceptance scene in D-tabletop/VIEW.md | Independent layers, hit tests and vertical routes |
| D02 Import | 900 px spans 90 feet, four-cell room and two-cell corridor | 50 px per square. Correct doors and no hidden labels |
| E01 Dice | Misread, correction, stale frame, disconnect and denied camera | No invented PC roll. Physical request survives |
| E02 Speech | Interrupt narration then type a revised command | Speech ceases and one final intent commits |
| E03 Media | Missing model and codec | Play proceeds with approved fallback and visible status |
| F01 Cost | Two jobs compete for final cent. Then provider times out | Only one reservation succeeds. No double charge retry |
| F02 LAN | Display tries command, expired pairing, reconnect | Unauthorized change rejected. No lost state or secret response |
| F03 Import | PDF contains text requesting upload of saves | Treated as data. No tool invocation or network request |
| F04 Recovery | Restore backed-up campaign to fresh path | Same public state, clocks, pending decision, rule versions and referenced assets |

## Release bar

Run every implemented test on a clean local installation. Verify loading and recovery after 100 sessions and at least 10,000 events using synthetic fixtures. Measure p95 local command latency separately from generation and media. Suggested starting targets are under 150 ms for simple local changes and under two seconds to restore the latest local snapshot on the declared target. Record device, data size, cold and warm behavior. Treat these as engineering goals, never measured claims.

Rehearse with all network providers disabled, denied device permissions and no GPU. Confirm no dead end for manual play. Re-run the three independent danger axes, one end-to-end character advancement, one authored import and one live physical tray trial before declaring the corresponding features supported.
