# Installation and operations

## Available now

Extract the archive, retain dot folders, open the root in Antigravity and use the play prompt. If discovery fails, ask the primary assistant to read the root instructions and agent files directly. Inspect the project trust and customization list without weakening global settings. If available, run these from a terminal at the workspace root on Windows.

```powershell
py -3 --version
py -3 tools/probe.py
py -3 H-tests/check.py
```

Use Python 3.10 or newer. On systems using python3 substitute it for py -3. The checks use disposable copies. No installation or model key is needed for the standard-library tests. To check a public save run `py -3 tools/table.py show daystar-one`. If an existing slot has no known revision, inspect a copy before retrying. Do not delete the database to fix a failed save.

The config in config/table.json contains defaults for new campaigns. Copy settings into the new slot. For existing games issue an out-of-character change and store an effective revision. Unknown hardware and unopened permissions imply manual operation. Use the role defaults only where the player has no preference.

## Required setup after build

The developer must supply tested npm scripts named dev, build, start, check and test:e2e, a locked dependency set, a sample environment file without credentials, a backup utility and an uninstall guide. These scripts are deliverables of development. They are not part of this starter. After the matching phases pass, install the recorded Node version, run npm ci, npm run check, npm run build and npm start, then open the exact local address printed by the server.

Bind loopback first. Enable LAN intentionally for the home network. Use a configured private address, trusted HTTPS certificate for the chosen host and a firewall scope limited to intended devices. Do not forward ports or enable public tunnels. For another device, ordinary insecure LAN HTTP is unsuitable for browser camera and microphone capture. Test certificate trust and permission handling on each browser. Pair with an expiring one-use code and issue a revocable session. Require same-origin checks, CSRF protection for state changes, authenticated streaming and rate limits. A secondary display receives a player-only view without command rights.

## Routine maintenance

Before upgrades take a consistent database backup and copy referenced media. Run migrations on a duplicate, compare state and restore in a fresh directory. Keep a last-known-working release and its compatible database. For a lost connection reload the public view and pending ID. On bad recognition correct the face without rerolling. On audio failure switch to text. For slow play disable prefetch and expensive models before altering campaign depth. Check usage and revalidate price limits after provider changes. Never publish a save archive as a bug report.
