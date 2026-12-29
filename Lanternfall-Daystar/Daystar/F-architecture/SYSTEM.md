# Engineering decisions

**Target** · One owner runs a web app on a home computer. A browser at the desk or on the local network can play the same campaign. No hosted backend is required. Begin with one human and AI companions. Preserve a single authority for the hero’s actions across devices.

| Component | Choice | Why |
|---|---|---|
| Application | Strict TypeScript in a single npm workspace, supported Node LTS | Shared contracts and fewer runtimes |
| UI | React, Vite, accessible HTML and CSS | Separate conversational controls from canvas |
| Tactical view | PixiJS with sprite atlas and world-space graph | Fast isometric rendering without a full 3D engine |
| Server | Fastify with JSON Schema validation, same-origin HTTP and server-sent events | Typed commands, replayable updates and one process |
| Storage | SQLite with foreign keys, local disk and content-addressed media | Transactions and simple local recovery |
| Tests | Vitest, property checks, Playwright, recorded device fixtures | Test math, browser decisions and adapters separately |
| Vision and local inference | Optional isolated Python worker using OpenCV and a benchmarked local model | Load native dependencies only when useful |

Use the Node SQLite adapter supported by the selected LTS after a Windows install and backup smoke test. Isolate the adapter behind a repository interface. Pin resolved dependencies and lockfile in phase 01. No external vector database, message broker or always-running model server is required for the first playable release.

## Boundaries

Keep apps/web and apps/server thin. packages/domain owns immutable values, commands and state transitions. packages/pf1 owns pure rule functions. packages/contracts owns validated wire and storage shapes. packages/gm owns context assembly and role prompts. packages/maps owns grid geometry independent of PixiJS. packages/adapters owns providers, storage and imports. workers/vision is disposable. No UI import from the server, no DB writes from a model and no network inside rules.

Serve production assets and API on one origin. Run local development through a same-origin proxy. Place real databases and uploads outside the static and build trees under the local user’s application data. Only sanitized media leaves the server. Package release scripts for Windows, document other supported hosts from actual tests, and preserve a text-only path for low-capability machines.

## First playable target

Open a local page, start an original scenario, name one hero, meet one ally, issue a free-text action, see a reasoned check, report a physical die, see the result and resume after restart. Provide a self-contained branching local sample with several distinct choices and a typed GM bridge for freeform play in Antigravity. Label scripted responses, bridge and live model distinctly. The bridge exports only player-safe context and accepts reviewed structured replies. Never paste a secret planning packet through the player. General unscripted in-app narration needs a configured model. A canned demo alone does not prove it.

## Provider-neutral GM pipeline

Receive intent → authorize and deduplicate → load scoped facts → classify question or action → retrieve rules and call needed roles → validate proposal and generate deterministic preview → request choice or face → commit event and projection → render narration and optional media. A model can suggest a stat change only through a known typed command. Validate entity access, input ranges, available action, source, cost and revision. Recheck stale results. On provider timeout keep the last committed scene and retry only the unfinished step. Do not hold a database write lock while awaiting a model or human.

For schema details see [data](DATA.md), [interfaces](INTERFACES.md), [runtime policy](PROVIDERS.md) and [local deployment](../I-guides/OPERATIONS.md).
