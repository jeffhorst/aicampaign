# Windows Setup, Backup, and Uninstall Guide

This guide covers running, backing up, restoring, and cleanly uninstalling the local Lanternfall tabletop web application without touching your prompt-based saves in `saves/`.

## Prerequisites

- Windows 10/11
- Node.js 22.13+ (tested on Node v26.13.0 with built-in `node:sqlite`)
- Python 3.10+ (tested on Python 3.12.10) for starter helpers and checks
- Chrome or Microsoft Edge for optional browser E2E checks

## Install, Check, and Launch

Run from the extracted `Daystar` folder:

```powershell
npm ci
npm run build
npm run check
npm start
```

Open the printed loopback address (`http://127.0.0.1:4173`).

For active frontend development with Vite hot reload:

```powershell
npm run dev
# Open http://127.0.0.1:5173 (proxies /api to http://127.0.0.1:4173)
```

## Playing Through Antigravity (Primary GM Flow)

Because you run the GM through Antigravity (no local Ollama install or external API key needed):

1. Open your campaign in the web app (`http://127.0.0.1:4173` or `:5173`), type your hero's action, and click **Send to Antigravity GM**.
2. The app writes a strictly player-safe packet to `local/bridge/outbox-<campaign>-<branch>.json` and copies a ready-to-paste prompt to your clipboard.
3. Either:
   - **Copy/Paste**: Paste into your Antigravity GM conversation, then paste Antigravity's JSON reply (raw JSON or a fenced JSON code block) into **Paste Antigravity Reply** and click **Validate & Apply Antigravity Reply**; **or**
   - **Auto-Sync Inbox**: Tell Antigravity to read `local/bridge/outbox-<campaign>-<branch>.json` and write its JSON reply to `local/bridge/inbox-<campaign>-<branch>.json`, then toggle **Auto-sync inbox every 2s** (or click **Check Antigravity Inbox**).

No private GM notes, `Campaign/` files, or `.por` files are ever exposed to the browser or outbox.

## Storage & Privacy Boundaries

- The web application stores its SQLite ledger outside the workspace and build tree at `%LOCALAPPDATA%\Lanternfall\lanternfall-app.sqlite3` (overridable via `LANTERNFALL_DATA_DIR`).
- Your existing prompt-based campaign database in `saves/daystar-one.sqlite3` is never overwritten by the web app.
- External cloud inference is disabled by default (`cloudEnabled: false`, `$0` daily and monthly limits).
- Loopback binding (`127.0.0.1`) is enforced by default; no port forwarding or public exposure is enabled.

## Backups & Restoration

- **In-app**: Open any campaign → **Devices, Dice & Audio** → **Take Online SQLite Backup**.
- **Command line**:
  ```powershell
  npm run backup
  ```
- Backups use SQLite's online backup API (`node:sqlite` `backup()`) and write to `%LOCALAPPDATA%\Lanternfall\backups\`.
- To test a restore safely, copy a backup file to a new directory and start with `LANTERNFALL_DATA_DIR` pointing at that directory before switching.

## Uninstall Without Losing Saves

1. Stop any running `npm start` or `npm run dev` terminal.
2. Delete the workspace build outputs (`node_modules/`, `dist/`, `apps/*/dist`, `packages/*/dist`) or remove the application folder.
3. Your saved web campaigns remain safely preserved in `%LOCALAPPDATA%\Lanternfall\`, and your prompt-play saves remain in `saves/` if you copy that folder first.
4. Only delete `%LOCALAPPDATA%\Lanternfall\` if you intentionally want to remove all web-app saves and backups.

See [Operations](OPERATIONS.md) and [Player Controls](PLAYER.md) for table procedures.
