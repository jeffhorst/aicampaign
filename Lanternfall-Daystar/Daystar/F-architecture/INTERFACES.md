# Transport and tools

Prefix routes with /api/v1. Authenticate every campaign operation. A device has player-control or display-only access. Host administration is local-only. The web server never serves a raw GM review, private snapshot, save file or source directory.

| Method and route | Contract |
|---|---|
| POST /campaigns | Validated name, active pack IDs, template ID. Return new campaign, branch and revision |
| GET /campaigns/{c}/{b}/view | Public snapshot, pending player request, revision and board handle |
| POST /campaigns/{c}/{b}/commands | Command envelope. Return committed version, public deltas, receipts and next pending choice |
| GET /campaigns/{c}/{b}/stream | Server-sent public events from authorized cursor. On stale cursor request a fresh view |
| GET /campaigns/{c}/{b}/media/{id} | Serve authorized immutable derivative only |
| POST /campaigns/{c}/{b}/preview | Estimate known movement, target or purchase without mutation or hidden-state oracle |
| POST /local/imports | Owner only. Stage a bounded local upload for review |
| GET /local/capabilities | Owner only. Return tested capability, status, cost gate and fallback |

Example input for a pending two-die roll at revision 7

```json
{"id":"t8-roll","expectedRevision":7,"type":"submit-roll","data":{"requestId":"door-7","faces":[4,3],"method":"manual"}}
```

Server obtains expected sides and modifiers from its own request. It computes totals and ignores no unexpected keys. Reject malformed input with 400, denied access with 403, conflicting version or payload with 409 and an illegal action with 422. Return player-safe explanations. On a timeout query the receipt by retrying the identical envelope. Never mutate through GET.

## Internal calls

- **Model.generate** accepts task, scoped facts, output schema, disclosure scope, maximum units, cancellation ID and capability requirements. Return proposal, usage and provenance. No shell, arbitrary paths, SQL or network destinations from model output.
- **Rules.evaluate** accepts immutable snapshot subset, action, pack versions and raw faces. Return pass, unsupported or waiting, receipt and proposed events. No implicit randomness.
- **Board.preview** accepts authorized actor, origin, target, movement mode and view. Return path, known cost, known threats and visible mask. Commit validates private obstacles independently.
- **Dice.observe** accepts a locally scoped request and calibrated tray region. Return candidates, ambiguity reasons and confidence. Confirmation goes through submit-roll.
- **Media.queue** accepts approved text or visual brief, scope, idempotency key and budget. Return a local asset, pending job or fallback. No job advances game time.
- **Archive.stage** accepts validated local file IDs and parser profile. Return anchors, errors, confidence and a proposed import diff. Applying it requires an explicit import command.

Validate request and response at each adapter. Attach campaign, branch, turn and request IDs to diagnostics with no raw private text. Queue only idempotent jobs and cancel stale jobs on branch changes.
