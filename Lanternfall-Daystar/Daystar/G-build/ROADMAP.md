# Playable-first roadmap

Start with [the autonomous driver](DRIVER.md). Each linked file is a complete phase prompt to run in the project. Follow numeric order unless independent work can continue around a blocker. A number in the last column refers to the required phase contract. A pending device check does not block safe fixture work.

| Phase | Outcome | Depends on |
|---|---|---|
| 01 | [First playable conversation](phases/01-first-session.md) | Existing kit |
| 02 | [History and private state](phases/02-history.md) | 01 |
| 03 | [Unscripted GM and provider routing](phases/03-gm.md) | 02 |
| 04 | [Early physical dice experiment](phases/04-tray-spike.md) | 01 |
| 05 | [Rule packs and transparent math](phases/05-rules.md) | 02 |
| 06 | [Integrated character creation and leveling](phases/06-heroes.md) | 05 |
| 07 | [Party, NPCs and evolving stories](phases/07-party.md) | 03, 06 |
| 08 | [Expeditions, rewards and progression](phases/08-economy.md) | 06, 07 |
| 09 | [Tactical combat in text](phases/09-combat.md) | 05, 06, 07, 08 |
| 10 | [Home network and companion displays](phases/10-lan.md) | 02 |
| 11 | [Isometric tactical viewport](phases/11-board.md) | 09 |
| 12 | [Complete map editor and asset library](phases/12-editor.md) | 11 |
| 13 | [Adventure PDFs and generated worlds](phases/13-sources.md) | 07, 12 |
| 14 | [Calibrated polyhedral recognition](phases/14-webcam.md) | 04, 09, 10 |
| 15 | [Seamless speech, dialogue and mix](phases/15-speech.md) | 03, 07, 10 |
| 16 | [Artwork, animation and prefetch](phases/16-scenes.md) | 12, 13, 15 |
| 17 | [Reliability, packaging and long campaign audit](phases/17-release.md) | All preceding implemented paths |

## Milestones

- **Today** · Play through the root conversation using physical dice and saved state.
- **01–03** · Local playable sample, persistent history and provider-backed freeform GM where available.
- **04–09** · Early camera feasibility, integrated character management and a complete text-combat loop for supported content.
- **10–14** · Device views, tabletop, editor, authored adventures and validated camera profiles.
- **15–17** · Cinematic media, tested compatibility and long-campaign recovery.

For each phase preserve the previous playable route. Do not estimate completion dates from prompt count.
