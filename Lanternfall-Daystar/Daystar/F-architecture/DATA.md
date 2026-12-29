# State, recovery and migrations

Use B-memory/schemas as initial JSON Schema 2020-12 contracts. These define minimum transport records. Version expanded structures separately. Validate shape and then check domain invariants. The SQL sketch in schema.sql is executable for the initial ledger.

## Write protocol

1. Authenticate the device and campaign role. Scope by campaign and branch before any lookup. Accept one opaque command ID and expected revision. Canonicalize payload and compute an input digest.
2. If the same ID and digest already committed, return the stored public response. Same ID with a different payload is a conflict. A stale base returns the current revision with no mutation. Reserve a pending physical roll with a globally unique request in the branch.
3. Build typed events outside the lock. In a short write transaction recheck revision and pending token, allocate contiguous sequence numbers, write events, update projections, store the public receipt and advance the branch head conditionally. Roll back on a mismatch. Only then publish events. No retry can duplicate a die, item, spell use or XP key.
4. Write a compact private snapshot periodically and at session boundaries. Replay later events in order using saved outcomes and pinned rules version. Never invoke a model or randomizer during replay. Rebuild indexes from state. Save links to old versions of map and asset manifests.
5. A correction appends a reason plus reversal and replacement events. A rewind creates a new branch from a known good snapshot with a parent reference. Keep independent award keys and complete history. Prune only with owner approval.

## Projections to add by phase

- Characters, levels, grants, effects, spell preparations, daily resources and conditional modifiers. Each derived value stores a rule version and explanation.
- Lots, transfers, containers, trade quotes and crafting jobs. Unique lot custody at each revision. Exact money in cp and mass in integer subunits.
- Named actors, locations, beliefs, clue anchors, source records, clocks, commitments, branches and award keys. Filter before retrieving any summary.
- Boards, cell surfaces, edges, doors, hazards, lighting, tokens, initiative, interruptions, physical requests and receipts.
- Media manifests, voice registry, provider budgets, reservations and jobs. Retain no raw camera or microphone samples by default.

Use a local single-writer queue per campaign. Apply foreign keys on every connection. Test crash recovery with outstanding writes. Use SQLite online backup for a running instance or freeze and close cleanly before a filesystem copy. Include private asset manifests, referenced media, settings and migration version. Validate consistency and restore to a new directory before switching.
