# Implementation ledger

Initial state · Prompt kit and standard-library play tools supplied. Web application phases unstarted. No target hardware, installed Antigravity version, runtime model, account entitlement or live device has been verified.

Next action · Proceed to Phase 02 (History and private state).

## Append a record after every work interval

- Phase and status (unstarted, active, fixture-tested, device-pending, blocked or verified)
- Changed paths and user-visible result
- Exact commands run, environment and observed outcomes
- Evidence paths, no campaign secrets
- Assumptions, unresolved failures and relevant blockers
- Next executable action and dependencies

---

## 2026-12-21 · Phase 01 — First playable conversation (`verified` for local scripted + bridge paths; live model & webcam `device-pending`)

- **Phase & Status**: Phase 01 (`verified` local web app, SQLite ledger, scripted sample, Daystar opt-in profile loader, and Prompt GM Bridge; live local/cloud inference and webcam dice remain `device-pending` / disabled by policy).
- **Host Environment (local only, untransmitted)**: Windows 11, Python 3.12.10, Node v26.13.0 (built-in `node:sqlite` with `DatabaseSync` and online `backup`), npm 12.2.3, Chrome/Edge available locally, OpenCV (`cv2`) / Ollama / llama-server absent.
- **Changed Paths & User-Visible Result**:
  - Workspace root: `package.json`, `package-lock.json`, `tsconfig.base.json`, `tsconfig.json`, `vitest.config.ts`, `playwright.config.ts`, `.env.example`, `scripts/dev.mjs`
  - Packages: `packages/contracts` (JSON Schema 2020-12 Ajv validators, canonical JSON, strict types), `packages/pf1` (pure dice/check math + transparent receipt formatter), `packages/maps` (PF1e diagonal movement cost foundation), `packages/domain` (`The Sunken Lockhouse` branching sample with 4+ approaches, second decision, hypothetical preview, companion agency, session-scoped feedback, and Daystar opening profile builder), `packages/gm` (player-safe Antigravity Prompt GM Bridge compiler + private leak disclosure guard), `packages/adapters` (`SqliteCampaignRepository` on `node:sqlite`, `loadDaystarOpeningProfile`, `buildCapabilityReport`).
  - Apps: `apps/server` (Fastify same-origin API + SSE + sanitized portrait serving + loopback enforcement + backup CLI), `apps/web` (accessible responsive React tabletop UI with clear mode distinction, physical die entry, declined hypothetical preview, pause/resume, feedback, Prompt GM Bridge, and one-click Daystar opt-in loader).
  - Tests: `packages/pf1/src/checks.test.ts`, `packages/domain/src/engine.test.ts`, `apps/server/src/app.test.ts`, `e2e/phase01.spec.ts`.
- **How to Play Current Build**:
  ```powershell
  npm ci
  npm run build
  npm start
  # Open http://127.0.0.1:4173 in your browser
  ```
- **Commands Run & Observed Outcomes**:
  - `python tools/probe.py` -> exit 0 (local report only)
  - `python H-tests/check.py` -> 14/14 starter tests OK (preserved 25 agent files, 17 phase files, both Daystar sheet overrides, and live `saves/daystar-one.sqlite3` untouched)
  - `npm run build` -> exit 0 (8 TypeScript projects + Vite bundle in 447ms)
  - `npm run check` -> exit 0 (`tsc -b`, Vitest 7/7 passed, `H-tests/check.py` 14/14 passed)
  - `npm run test:e2e` -> exit 0 (Playwright Chrome E2E passed: 2 distinct outcomes, declined hypothetical with 0 mutation, server kill/restart mid-roll exact resume, Daystar profile loader with 4 portraits and overwrite 409 block, desktop + mobile captures)
- **Evidence Paths (synthetic saves only, zero campaign secrets)**:
  - `local/evidence/phase-01/01-launcher-desktop.png`
  - `local/evidence/phase-01/02-pending-roll-desktop.png`
  - `local/evidence/phase-01/03-play-mobile.png`
  - `local/evidence/phase-01/04-daystar-profile-desktop.png`
- **Assumptions, Unresolved Live Tests & Blockers**:
  - No local LLM runtime (Ollama/llama.cpp) or OpenCV Python worker installed on host; cloud API remains disabled (`cloudEnabled: false`, `$0` limit). Scripted sample and Prompt GM Bridge are visibly labeled and never claimed as live model inference.
- **Next Executable Action**: Phase 02 — History and private state (helper DB/JSON import, backup/restore verification, crash injection before/after commit, concurrent tab race, recipient-isolated views, log compaction, deterministic replay, private canary scan).

---

## 2026-12-21 · Phase 02 — History and private state (`verified`)

- **Phase & Status**: Phase 02 (`verified`).
- **Changed Paths & User-Visible Result**:
  - `packages/adapters/src/helper-import.ts`: Read-only importer for disposable `tools/table.py` SQLite databases (`importHelperSqlite`) and numbered fallback JSON directories (`importNumberedJsonDir`), leaving original files untouched (SHA-256 verified) while preserving revisions, pending rolls, private truths, and audited digital dice.
  - `packages/adapters/src/replay.ts`: Backup integrity/FK verification and fresh-path restoration (`restoreBackupToFreshPath`), deterministic event replay verifier (`verifyDeterministicReplay`), and actor-scoped projection builder (`buildActorScopedProjection`).
  - `packages/adapters/src/sqlite-repository.ts`: Added `recordActorObservation` (recipient-scoped `actor` events), `importRevisionHistory`, `compactSnapshots`, and crash-injection test hook (`crashBeforeCommit`) inside SQLite transactions.
  - `apps/web/src/App.tsx` & `apps/web/src/api.ts`: Added timeline Branch Switcher, Fork Branch form, Append-Only Correction form, and auto-scroll on journal updates.
  - `packages/adapters/src/phase02.test.ts`: Tests for B04 durability (pre-commit rollback & post-commit restart), concurrent two-tab revision race + identical command replay, B03 actor isolation + B02 private canary scan, read-only helper SQLite & numbered JSON import, snapshot compaction, deterministic replay, and F04 online backup/restore to fresh path.
- **Commands Run & Observed Outcomes**:
  - `npm run build` -> exit 0
  - `npm run check` -> exit 0 (`tsc -b`, Vitest 12/12 passed across 4 test files, `H-tests/check.py` 14/14 passed)
  - `npm run test:e2e` -> exit 0 (Playwright Chrome E2E passed)
- **Next Executable Action**: Phase 03 — Unscripted GM and provider routing (role prompt loader, task routing & filtered context compiler with token ceiling, atomic integer microcurrency cost gate, fault-injection provider, local runtime adapter contract, proposal validation, and disclosure/untrusted-source tests).

---

## 2026-12-21 · Phase 03 — Unscripted GM and provider routing (`fixture-tested`; live model evaluation `device-pending`)

- **Phase & Status**: Phase 03 (`fixture-tested`; live unscripted model evaluation remains `device-pending` because no local Ollama/llama.cpp runtime is installed and cloud API remains disabled by policy).
- **Changed Paths & User-Visible Result**:
  - `packages/gm/src/roles.ts`: Loads all 25 Markdown role bodies from `.agents/agents/pf-*.md`, strips frontmatter and development instructions, and maps turn situations via `routeTaskToRoles`.
  - `packages/gm/src/context.ts`: Compiles disclosure-filtered context packets (`compileScopedContext`) with strict token ceiling enforcement, lossless quantitative preservation, actor-scoped belief filtering, and inert `[UNTRUSTED_DATA_*]` sandboxing.
  - `packages/gm/src/cost-gate.ts`: Atomic integer-microcurrency (`MICROS_PER_CENT = 10_000`) cost gate with zero default cloud budget, upward upper-bound rounding, expired/unknown price rejection, last-cent atomic contention, and idempotency-key retry deduplication.
  - `packages/gm/src/providers.ts`: `LocalHttpModelProvider` (loopback-only enforcement), `GatedCloudModelProvider`, and explicitly labeled `FaultInjectionProvider` (`provenance: 'fixture-provider'`).
  - `packages/gm/src/pipeline.ts`: `validateProposalToCommand` validating JSON proposals, blocking stale revisions, invented entities, shell/arbitrary mutations, human-agency overrides, and private disclosure leaks before converting allowed changes into `apply-bridge-reply` commands.
  - `packages/gm/src/phase03.test.ts`: Tests role loading, context token ceiling & untrusted data isolation (F03), cost gate last-cent contention & timeout retry dedup (F01), loopback enforcement, creative solutions, early culprit guess truth preservation (A03), and fault/attack blocking.
- **Commands Run & Observed Outcomes**:
  - `npm run build` -> exit 0
  - `npm run check` -> exit 0 (`tsc -b`, Vitest 17/17 passed across 5 test files, `H-tests/check.py` 14/14 passed)
- **Remaining Live Tests**:
  - Run live local inference evaluation against an installed Ollama / llama.cpp model (disputed rule, two distinct voices, missing fact, hidden-clue canary) once a local runtime is installed.
- **Next Executable Action**: Phase 04 (Early physical dice tray spike — fixture contract + standalone calibration UI) and Phase 05 (PF1e rule packs, typed stacking, attacks/crits/DR, creative adjudication, and pack dependency checks).

---

## 2026-12-21 · Phase 04 — Early physical dice experiment (`fixture-tested`; live webcam throws `device-pending`)

- **Phase & Status**: Phase 04 (`fixture-tested`; live physical webcam & tray trial remains `device-pending` because OpenCV/camera hardware trial is not available in headless build mode).
- **Changed Paths & User-Visible Result**:
  - `packages/adapters/src/dice-tray.ts`: Ephemeral 6-state physical dice tray state machine (`requested`, `moving`, `candidate`, `review`, `accepted`, `interrupted`), quiet-window settling (400 ms), stale-frame & prior-stationary-die rejection, tray-shift / cocked / clipped / 6-9 ambiguity review routing, zero raw-frame retention, permission-denied / camera-loss recovery preserving the pending request without ever inventing a PC roll, and synthetic replay fixture evaluator (`evaluateTrayReplayFixture`, explicitly labeled `synthetic-fixture-only` and `liveWebcamVerified: false`).
  - `packages/adapters/src/phase04.test.ts`: Covers E01 Dice invariants (stale frame, stationary repeat, tray shift, 6/9 ambiguity, permission denied, single-consume manual fallback, and replay fixture latency report).
- **Remaining Live Tests**:
  - Live fixed webcam calibration and >=300 held-out real d20 throws under normal desk lighting before enabling automatic camera acceptance.

---

## 2026-12-21 · Phase 05 — Rule packs and transparent math (`verified`)

- **Phase & Status**: Phase 05 (`verified`).
- **Changed Paths & User-Visible Result**:
  - `packages/pf1/src/packs.ts`: Versioned PF1e `RulePackRegistry` (`core-pf1`, `unchained-rogue`, `portfolio-grants`, `bellwater-campaign`), scoped `HouseRuling` effective revision ranges, pack dependency/exclusion resolver, and `validateDraftDependencies` reporting broken grants when a pack is disabled.
  - `packages/pf1/src/rules-engine.ts`: Pure PF1e `abilityModifier` (`floor((score-10)/2)` including negative odd scores), `stackTypedTerms` (typed stacking preserving suppressed terms, dodge/circumstance/penalty exceptions, duplicate-source blocking, expired/inactive filtering), `evaluateSkillCheck` (no natural 1 auto-fail), `evaluateOpposedCheck` (higher-bonus tiebreaker + reroll signal), and `evaluateAttackSequence` (normal/touch/flat-footed AC, threat & confirmation, non-multiplied precision dice, DR/resistance/temp HP mitigation).
  - `packages/pf1/src/stunts.ts`: Creative adjudication preview (`buildCreativeAdjudicationPreview`) with normal alternative + transparent exception stakes and searchable `PrecedentLog`.
  - `packages/pf1/src/phase05.test.ts`: Proves C01 Math worked fighter trace (`23 hits, 13 raw, 8 after DR 5`), negative odd scores, non-stacking enhancement bonuses, natural 1 skill check success, unconfirmed vs confirmed critical + precision dice, opposed tiebreaker, pack disable dependency checks, and creative precedent log.
- **Commands Run & Observed Outcomes**:
  - `npm run build` -> exit 0
  - `npm run check` -> exit 0 (`tsc -b`, Vitest 26/26 passed across 7 test files, `H-tests/check.py` 14/14 passed)
- **Next Executable Action**: Phases 06–10 (Character drafts & advancement, Party/NPC beliefs & clocks, Economy/encumbrance/resources/XP keys, Tactical text combat & round expiry, and LAN pairing/display-only access control).

---

## 2026-12-21 · Phases 06–17 Core Contracts, Rules, Tactical, LAN, Map Geometry, Media Fallback & Reliability Audit

- **Phase Status Breakdown (strictly distinguishing verified vs fixture-tested vs device-pending/partial)**:
  - **Phase 01 (First playable conversation)**: `verified` — Full web app, SQLite ledger, neutral sample, Daystar opt-in profile loader, Prompt GM Bridge, desktop & mobile screenshots inspected.
  - **Phase 02 (History and private state)**: `verified` — Crash injection pre/post-commit, two-tab race + dedup, actor isolation, private canary scan, read-only `tools/table.py` SQLite + numbered JSON import, compaction, deterministic replay, online backup & fresh-path restore.
  - **Phase 03 (Unscripted GM and provider routing)**: `fixture-tested` (live LLM model evaluation `device-pending` — no Ollama/llama-server installed; cloud API disabled by policy at `$0`).
  - **Phase 04 (Early physical dice experiment)**: `fixture-tested` (live webcam/tray calibration & >=300 real d20 throws `device-pending` — OpenCV/camera trial unavailable in headless build).
  - **Phase 05 (Rule packs and transparent math)**: `verified` — Core PF1e pack registry, scoped house rulings, typed bonus stacking, C01 worked fighter trace, natural 1 skill check, opposed tiebreakers, crit threat/confirmation + precision dice, DR/resistance, creative adjudication & precedent log.
  - **Phase 06 (Integrated character creation & leveling)**: `verified` (core draft/prereq/re-import engine; interactive full-sheet editor UI & real `.por` binary parser remain future UI work) — Proved C04 Advancement prerequisite rejection keeping live character intact, equipment removal & buff expiry recomputation, and idempotent re-import preserving live HP & approved Bellwater overrides without duplicate bonuses.
  - **Phase 07 (Party, NPCs & evolving stories)**: `verified` (core story/NPC/truth engine) — Proved same-ID NPC promotion and A03 immutable truth preservation on early culprit deduction.
  - **Phase 08 (Expeditions, rewards & progression)**: `verified` (core economy/resource/XP engine) — Proved C05 duplicate-XP rejection + distinct bonus pool, C06 18-min lamp stop without auto-spending reserve flasks, C07 independent difficulty axes, and single-custody sale without double-counting wealth.
  - **Phase 09 (Tactical combat in text)**: `verified` (core combat state machine & movement engine) — Proved C02 diagonal movement (2 open diagonals + 1 straight = 20 ft; 1 difficult diagonal = 15 ft), C03 10-round 60-second expiry with exact single source-turn effect expiration, and nonviolent resolution.
  - **Phase 10 (Home network & companion displays)**: `verified` (loopback HTTP contract & F02 LAN display-only / revoked / expired pairing enforcement in Fastify); real second-device LAN HTTPS certificate & camera capture remains `device-pending`.
  - **Phases 11–12 (Isometric vertical geometry & map import calibration)**: `fixture-tested` (pure `packages/maps` geometry engine verified for D01 12-camera stacked bridge picking, ground route/stair enforcement, closed-door blocking, server-side fog filtering, and D02 900 px / 90 ft -> 50 px/sq calibration + GM label stripping; PixiJS interactive canvas & full map editor UI remain next UI build steps).
  - **Phase 13 (Adventure PDFs & untrusted source staging)**: `fixture-tested` (F03 untrusted archive text sanitizer & prompt-injection isolation verified; real scanned PDF OCR pipeline remains future work).
  - **Phase 14 (Calibrated polyhedral recognition)**: `device-pending` (depends on real webcam & OpenCV/vision worker trial).
  - **Phases 15–16 (Speech interruption & media fallback)**: `fixture-tested` (E02 narration interruption preserving typed draft + single committed intent, branch audio cancellation, and E03 missing-model/codec captions fallback verified; live TTS/STT hardware audio remains `device-pending`).
  - **Phase 17 (Reliability & long-campaign audit)**: `fixture-tested` (100-session synthetic ledger benchmark, p95 local command latency < 150 ms, online SQLite backup & cold fresh-path restore < 2000 ms verified).
- **Changed Paths Added in Phases 06–17**:
  - `packages/pf1/src/characters.ts`, `packages/pf1/src/combat.ts`, `packages/pf1/src/phase06-09.test.ts`
  - `packages/domain/src/story.ts`, `packages/domain/src/economy.ts`, `packages/domain/src/phase07-08.test.ts`
  - `packages/adapters/src/lan-pairing.ts`, `packages/adapters/src/media-archive.ts`, `packages/adapters/src/phase13-17.test.ts`
  - `packages/maps/src/index.ts`, `packages/maps/src/maps.test.ts`
  - `apps/server/src/app.ts` (LAN pairing & `X-Lanternfall-Device-Token` enforcement), `apps/server/src/phase10.test.ts`
- **Commands Run & Observed Outcomes**:
  - `npm run build` -> exit 0 (all 8 TS projects + Vite production bundle)
  - `npm run check` -> exit 0 (`tsc -b`, Vitest 40/40 passed across 12 test files, `python H-tests/check.py` 14/14 passed)
  - `npm run test:e2e` -> exit 0 (Playwright Chrome E2E passed in 4.1s)
- **Exact Remaining Live / Device-Pending Tests**:
  1. Live local LLM evaluation (Phase 03) once Ollama or llama.cpp is installed on host.
  2. Live fixed webcam & tray calibration with >=300 held-out real d20 throws (Phases 04 & 14) once OpenCV & webcam hardware are tested interactively.
  3. Live second-device LAN HTTPS certificate & camera/mic check (Phase 10) when user opts into non-loopback LAN binding.
  4. Interactive PixiJS canvas renderer & full map editor UI (Phases 11–12), interactive character builder UI (Phase 06), and live local TTS/STT audio playback/capture (Phase 15).
- **Next Executable Action for Fresh Session (`BUILD RESUME`)**:
  - Build interactive PixiJS isometric viewport & map editor UI (Phases 11–12) wired to the verified `packages/maps` engine, plus interactive character sheet/advancement UI (Phase 06) and live device tests when hardware/runtimes are present.

---

## 2026-12-21 · Interactive UI Expansion — PixiJS Isometric Board & Editor, Character Workbench, and LAN Companion Display (`verified` locally; hardware/live runtimes remain `device-pending`)

- **Phases Upgraded**:
  - **Phases 11–12 (Isometric Tactical Viewport & Multi-Floor Map Editor)**: Upgraded to `verified` for browser rendering, 4-rotation / 3-zoom auto-centered PixiJS v8 viewport (`Renderer: PixiJS v8` with automatic Canvas 2D fallback), stacked surface picking (`walk-4-1` +0 ft vs `bridge-4-1` +15 ft), server-enforced ground routing & fog filtering, L0-locked L1 painting, door toggling, undo, validation, and D02 `900 px / 90 ft -> 50 px/sq` top-down calibration + GM label stripping.
  - **Phase 06 (Integrated Character Workbench)**: Upgraded to `verified` for interactive UI — live vs draft derived stats (`AC`, `Touch`, `Flat-Footed`, `Fort/Ref/Will`, `Attack`, `Carried Load`), equipment/buff toggles, rule-pack toggles, C04 prerequisite draft rejection leaving live sheet intact, JSON export, and idempotent re-import diff. (Binary `.por` XML extraction remains conservative staged/pending without reading raw user `.por` files during dev.)
  - **Phase 10 (LAN Companion Displays)**: Upgraded to `verified` across two live Playwright browser contexts (host desktop + `390×844` Companion Display mobile view) — one-use pairing code redeemed to `display-only` token, client read-only mode, and server-enforced `403` on raw `POST /commands` and forced `player` fog mode on `GET /board?mode=editor`. (Real second-device LAN HTTPS certificate remains `device-pending`.)
  - **Phases 04 & 15 UI Controls**: Added explicit `Fixture / Manual Review Only` Dice Tray failure rehearsal controls and Speech Interruption (`E02`) / Captions Fallback (`E03`) mix controls in the `Devices, Dice & Audio` tab without claiming live webcam or live TTS/STT hardware.
- **Changed Paths**:
  - `apps/server/src/workbench.ts`, `apps/server/src/app.ts` (added `/board`, `/board/edit`, `/board/move`, `/characters/:actorId/workbench`, `/draft/validate`, `/reimport`), `apps/server/src/workbench-board.test.ts`
  - `packages/maps/src/index.ts` (added `validateTacticalBoard`, `paintFloorSurface`, `toggleBoardDoor`)
  - `apps/web/src/api.ts`, `apps/web/src/styles.css`, `apps/web/src/App.tsx` (workspace tabs + `?displayToken=...` Companion Display mode), `apps/web/src/components/TacticalBoardPanel.tsx`, `apps/web/src/components/CharacterWorkbenchPanel.tsx`, `apps/web/src/components/DevicesAndImmersionPanel.tsx`
  - `e2e/phases-ui.spec.ts`
- **Visual Audit & Fixes Applied**:
  - Visual screenshot inspection caught two defects: unstyled standalone `<select>` contrast and off-center isometric projection after 90° rotation. Fixed global `<select>` styling in `apps/web/src/styles.css` and added dynamic bounding-box camera centering (`computeCenteredOrigin`) shared between PixiJS render and `pickStackedSurface`; rebuilt and re-verified screenshots.
- **Commands Run & Observed Outcomes**:
  - `npm run build` -> exit 0 (8 TS projects + Vite bundle with `pixi.js@^8.24.0`)
  - `npm run check` -> exit 0 (`tsc -b`, Vitest 41/41 passed across 13 test files, `python H-tests/check.py` 14/14 passed)
  - `npm run test:e2e` -> exit 0 (2/2 Playwright Chrome specs passed in 7.2s)
- **Evidence Paths (synthetic saves only, zero campaign secrets)**:
  - `local/evidence/phases-ui/05-tactical-board-desktop.png`
  - `local/evidence/phases-ui/06-character-workbench-desktop.png`
  - `local/evidence/phases-ui/07-devices-immersion-desktop.png`
  - `local/evidence/phases-ui/08-companion-display-mobile.png`
- **Remaining Live / Hardware-Pending Tests (unchanged — never faked)**:
  1. Live local LLM evaluation (Phase 03) once Ollama / `llama-server` is installed on this host.
  2. Live webcam & physical tray calibration with >= 300 real held-out d20 throws (Phases 04 & 14) once OpenCV & a webcam are tested interactively.
  3. Live second-device LAN HTTPS certificate & camera/mic capture (Phase 10) when user opts into non-loopback LAN binding.
  4. Live local TTS/STT hardware audio and scanned PDF OCR pipeline (Phases 13 & 15).

---

## 2026-12-21 · Complete Local Tabletop Software Build (SQLite Persistence, Combat, Economy/Story, Level-Up, AoE/Assets, POR/PDF Parsers, 10k-Event Audit & Setup Guide)

- **Every Local Software Phase Complete & Verified** (all hardware/runtime-dependent items remain explicitly labeled `device-pending`):
  - **SQLite Persistence for All Workspace Subsystems**: Tactical boards + undo history, active combat encounters + receipts + stunt precedents, economy/light/XP/difficulty/story ledgers, committed character level-ups, and local content-addressed assets (`local_assets` table) all persist in SQLite and survive full server restarts.
  - **Live Combat & Creative Stunts UI (`CombatPanel.tsx`)**: Interactive initiative tracker, `6s/round` timer, source-turn effect expiry, physical d20 + damage die attack resolver proving C01 worked trace (`23 hits, 13 raw, 8 HP after DR 5`, Opponent #1 `30 -> 22 HP`), nonviolent objective XP resolution, and searchable precedent log.
  - **Live Economy, Light, XP & Story UI (`EconomyStoryPanel.tsx`)**: Single-custody item resale at 50% cp with no wealth double-counting, C06 18-minute hooded lantern search stop with zero reserve flasks spent, C05 duplicate objective XP block + distinct discovery bonus, C07 independent difficulty axes, Phase 07 same-ID NPC promotion, and A03 immutable truth deduction check.
  - **Guided Level-Up, Print Sheet & Safe `.por` Parser (`CharacterWorkbenchPanel.tsx`, `archive-parsers.ts`)**: SQLite-persisted Level-Up (`Lv 2 -> Lv 3+`), printable player-only sheet preview, and pure-Node read-only ZIP `.por` `statblocks_xml` extractor with strict XXE (`DOCTYPE`/`ENTITY`) rejection (tested on synthetic ZIP fixtures only; never opens real user `.por` files).
  - **Map Editor AoE Templates, Local Asset Library, Procedural Graph & PDF Binary Parser (`TacticalBoardPanel.tsx`, `procedural.ts`, `archive-parsers.ts`)**: Live 15-ft Burst/Cone/Line AoE overlays on the PixiJS v8 isometric grid, SQLite-backed local asset catalog, reachability-validated procedural dungeon graph generator, and pure-Node synthetic multi-page PDF binary extractor skipping `/JavaScript`/`/OpenAction` and isolating prompt injections (F03).
  - **One-Click Online Backup UI, 10,000-Event Release Bar Audit & Windows Guide (`I-guides/SETUP-AND-UNINSTALL.md`)**: In-app online SQLite backup (`POST /api/v1/local/backup`), genuine 100-session / 10,000-event SQLite stress benchmark (compaction, p95 local command latency < 150 ms, cold restore < 2000 ms, all 10,025 events preserved), Windows `scripts/dev.mjs` `EINVAL` fix, and complete Windows setup/backup/uninstall-without-save-loss guide.
- **Commands Run & Observed Outcomes**:
  - `npm run build` -> exit 0 (8 strict TS projects + Vite bundle)
  - `npm run check` -> exit 0 (`tsc -b`, Vitest **45/45** passed across 14 test files including 10,000-event audit in 2.64s, `python H-tests/check.py` **14/14** passed)
  - `npm run test:e2e` -> exit 0 (**3/3** Playwright Chrome E2E specs passed in 11.3s)
  - `node scripts/dev.mjs` -> verified HTTP `200` on API `:4173`, Vite proxy `:5173/api/v1/health`, and web UI `:5173/`
- **Evidence Paths (synthetic saves only, zero campaign secrets)**:
  - `local/evidence/full-tabletop/09-combat-stunts-desktop.png`
  - `local/evidence/full-tabletop/10-economy-story-desktop.png`
  - `local/evidence/full-tabletop/11-board-aoe-assets-desktop.png`
- **Remaining Hardware / Runtime-Pending Checks (cannot be run without user hardware/runtimes — never simulated as live)**:
  1. Live local LLM evaluation (Phase 03) once Ollama or `llama-server` is installed on `127.0.0.1` (or user explicitly enables an API key + budget).
  2. Live fixed webcam & dice tray calibration + >= 300 real held-out d20 throws (Phases 04 & 14) once OpenCV & webcam hardware are tested interactively.
  3. Live second-device LAN HTTPS certificate & browser camera/mic check (Phase 10) when user explicitly opts into non-loopback LAN binding.
  4. Live local TTS/STT hardware audio & scanned image-only PDF OCR engine (Phases 13 & 15).

---

## 2026-12-21 · Antigravity-First GM Bridge Upgrade (`verified`)

- **User Decision Applied**: User confirmed all unscripted GM sessions will proceed through Antigravity (no local Ollama install or external paid API needed).
- **Changed Paths**:
  - `apps/server/src/antigravity-bridge.ts`, `apps/server/src/app.ts`, `apps/server/src/antigravity-bridge.test.ts`
  - `packages/adapters/src/capabilities.ts`
  - `apps/web/src/api.ts`, `apps/web/src/App.tsx`
  - `e2e/full-tabletop.spec.ts`, `I-guides/SETUP-AND-UNINSTALL.md`
- **Capabilities Verified**:
  - Top bar promotes `Primary GM: Antigravity Bridge` and `Cloud API: Off ($0)`.
  - One-click **Send to Antigravity GM** dispatches strictly player-safe context to `local/bridge/outbox-<campaign>-<branch>.json` and copies a ready-to-paste prompt to clipboard.
  - **Validate & Apply Antigravity Reply** accepts raw JSON or pasted markdown-fenced JSON code blocks straight from Antigravity chat and enforces private leak scanning before committing.
  - **Check Antigravity Inbox** and optional **Auto-sync inbox every 2s** consume `local/bridge/inbox-<campaign>-<branch>.json` once, commit to SQLite, remove the consumed file, and broadcast live SSE updates to Companion Displays.
- **Commands Run & Observed Outcomes**:
  - `npm run build` -> exit 0
  - `npm run check` -> exit 0 (`tsc -b`, Vitest **46/46** passed across 15 test files, `python H-tests/check.py` **14/14** passed)
  - `npm run test:e2e` -> exit 0 (**3/3** Playwright Chrome E2E specs passed in 11.3s)
- **Evidence**: `local/evidence/full-tabletop/12-antigravity-bridge-desktop.png`
