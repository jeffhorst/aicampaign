# The Daystar save tools

Run these commands in the extracted root. Use python3 if py is unavailable. These helpers use the same SQLite database as tools/table.py. They have no network dependencies.

- New campaign only · `py tools/table.py init daystar-one B-memory/templates/quick-start.json`
- Public view · `py tools/table.py show daystar-one`
- GM review · `py tools/table.py review daystar-one` (contains private data)
- Example GM roll at revision 0 · `py tools/table.py roll daystar-one 0 guard-init 20`
- Apply a short transaction · `py tools/daystar.py update daystar-one private/change.json`
- Optional one-time equipment plan in Campaign/GEAR.md · `py tools/daystar.py kit daystar-one 3` where 3 is replaced by the actual current revision. Use only after the party has agreed to the exact distribution and volume has been checked.

## Small transactions

A GM can create private/change.json to avoid rewriting complete character records. This example stores an outstanding request during an illustrative check. Never run it as a required opening step.

```json
{
  "baseRevision": 0,
  "token": "arch-check",
  "pending": {"id":"check-01","actor":"nuim","dice":[20],"stakes":"A slow crossing costs a minute.","modifier":4,"target":12},
  "next":"Roll a physical d20 and tell me the face.",
  "gm":{"handoff":"Wait for the d20. Do not advance the clock."}
}
```

Submit the same token and revision for an identical retry. After a successful save use a fresh token and the latest revision. On resolution set pending to null, append receipts and journal arrays, set next and gm.handoff. Use elapsed for additional seconds. Quantities by lot ID and actors by actor ID receive absolute values. For actors the helper supports hp, xp, conditions and uses keyed by exact ability name with remaining uses. For gm it appends awards and truths and replaces any other supplied top-level GM field in full. Supply the whole nested value when needed. Never reveal the private handoff.

This helper preserves untouched data. It is not a PF1e adjudicator. Check every consequence and dependent value. A level-up, spell preparation, new item, weapon awakening or equipment variant needs a full snapshot commit per SAVES.md. The kit command assumes the original inventories, levels, armor, loads and save modifiers. If supplies have changed, post the agreed transfers and recalculate manually. BaselineLoad is historical. Per-lot ownership stays with the original owner, while inside identifies the extradimensional container. Recheck volume separately. Do not reset these changes on re-import.
