# Integrated character workbench

The application owns sheet state. Hero Lab Classic is an optional import. Always offer a guided build, a ready character or an existing supported sheet.

## Guided build and advancement

1. Select campaign, level, sources, ability generation, permitted variants, identity, alignment and ties. Explain any prerequisites before investing choices. Let the player name the character and decide their story.
2. Set base scores, apply race and alternate racial traits, size, speed, languages, senses and proficiencies. Store choices and grants separately. Detect replaced features.
3. Build one level at a time. Apply class, archetype compatibility, prestige prerequisites, HD, favored-class choice, base saves, BAB, features, ability increases, feats, traits and drawbacks. Validate skill ranks and class skills at the level selected. Explain locked options.
4. Resolve domains, bloodlines, schools, spellbooks, known and prepared spells, daily slots, spontaneous conversions, uses and spell DCs. Attach companion creatures, familiars, mounts and eidolons by owner and progression rules. Keep their turn and inventory identities distinct.
5. Price and weigh purchases. Assign slots, hands, ammunition, containers, currency and consumables. Compute HP, AC variants, CMB, CMD, initiative, movement, saves, attack modes, skills and capacity. Every displayed value expands to a calculation.
6. Preview a complete diff, including prerequisites, temporary effects and spent resources. Commit on the player’s approval. Later advancement uses a draft, undoable preview, future-level planner and level-by-level rebuild. Track retraining prerequisites, cost and elapsed time. Preserve original ledger events.
7. Offer print-friendly views with selectable spells, tactical actions and inventory, plus versioned JSON export. Hide GM-only items and metadata. Re-import into a scratch slot to test fidelity.

The initial compact character schema covers identity, current HP and XP. Extend it with build choices, class levels, effects, spells, resources, inventory references and rule provenance before claiming full character support. Maintain a published coverage matrix per pack and mechanic. Never advertise all PF1e content based on a sample class.

## Hero Lab Classic adapter

Request a user-exported XML statblock where available, optionally a text or PDF export and the displayed sheet for validation. Inspect real sample structure before specifying tags. For this supplied .por layout read the embedded statblocks_xml member and retain a read-only source record. See Party/Import-notes.md. Stage any unfamiliar shape as unsupported until verified. No dependency on proprietary internals.

Parse locally with external entities and external references disabled. Map character IDs, attributes, classes, skills, feats, spells, equipment and minions to a staging graph. Mark each field exact, derived, ambiguous or unsupported. Compare computed normal, touch and flat-footed AC, weapon modes, skill totals and current HP against source. Never sum an imported final value with its constituent bonuses. Show differences and ask only about meaningful gaps. Record import fingerprint and stable lot identity. A repeat import must be a no-op. Never refill spell slots or erase live wounds by default.
