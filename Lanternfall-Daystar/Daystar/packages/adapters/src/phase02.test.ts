import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createSunkenLockhouseSnapshot } from '@lanternfall/domain';
import { detectPrivateLeak } from '@lanternfall/gm';
import {
  SqliteCampaignRepository,
  buildActorScopedProjection,
  importHelperSqlite,
  importNumberedJsonDir,
  restoreBackupToFreshPath,
  verifyDeterministicReplay,
} from './index.js';

const workspaceRoot = resolve(import.meta.dirname, '..', '..', '..');
const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

function sha256File(filePath: string): string {
  return createHash('sha256').update(readFileSync(filePath)).digest('hex');
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

describe('Phase 02: durability, concurrency, actor isolation, helper import, compaction, and backup/restore', () => {
  it('B04 Durability: injected crash before commit rolls back cleanly; post-commit survives restart', () => {
    const dir = makeTempDir('lf-p02-crash-');
    const dbPath = join(dir, 'ledger.sqlite3');
    let repo = new SqliteCampaignRepository(dbPath, { deterministicSeed: 55 });

    const snap = createSunkenLockhouseSnapshot({ campaignId: 'crash-test', branchId: 'main' });
    expect(repo.createCampaign(snap).ok).toBe(true);

    // Crash BEFORE commit -> must fail and leave revision 0 completely unchanged
    const crashed = repo.executeCommand(
      'crash-test',
      'main',
      {
        id: 'act-crash',
        expectedRevision: 0,
        type: 'declare-action',
        data: { text: 'I muffle the chain.', approachId: 'muffle-grate' },
      },
      undefined,
      { crashBeforeCommit: true },
    );
    expect(crashed.ok).toBe(false);

    // Verify zero partial state: rev is still 0, no pending roll, no events
    const afterCrash = repo.getPublicView('crash-test', 'main');
    expect(afterCrash.ok).toBe(true);
    if (!afterCrash.ok) return;
    expect(afterCrash.value.revision).toBe(0);
    expect(afterCrash.value.pendingRoll).toBeNull();

    // Retry the SAME command cleanly -> succeeds at revision 1
    const committed = repo.executeCommand('crash-test', 'main', {
      id: 'act-crash',
      expectedRevision: 0,
      type: 'declare-action',
      data: { text: 'I muffle the chain.', approachId: 'muffle-grate' },
    });
    expect(committed.ok).toBe(true);

    // Simulate abrupt restart right after commit
    repo.close();
    repo = new SqliteCampaignRepository(dbPath, { deterministicSeed: 55 });
    const reloaded = repo.getPublicView('crash-test', 'main');
    expect(reloaded.ok).toBe(true);
    if (!reloaded.ok) return;
    expect(reloaded.value.revision).toBe(1);
    expect(reloaded.value.pendingRoll?.id).toBe('roll-grate-1');
    repo.close();
  });

  it('Race two tabs at same expectedRevision and replay identical command', () => {
    const dir = makeTempDir('lf-p02-race-');
    const repo = new SqliteCampaignRepository(join(dir, 'race.sqlite3'));
    const snap = createSunkenLockhouseSnapshot({ campaignId: 'race-camp', branchId: 'main' });
    repo.createCampaign(snap);

    const tab1 = repo.executeCommand('race-camp', 'main', {
      id: 'tab1-cmd',
      expectedRevision: 0,
      type: 'declare-action',
      data: { text: 'I pry the winch.', approachId: 'pry-winch' },
    });
    const tab2 = repo.executeCommand('race-camp', 'main', {
      id: 'tab2-cmd',
      expectedRevision: 0,
      type: 'declare-action',
      data: { text: 'I hail the ferryman.', approachId: 'parley-ferryman' },
    });
    expect(tab1.ok).toBe(true);
    expect(tab2.ok).toBe(false);
    if (!tab2.ok) {
      expect(tab2.error.code).toBe('STALE_REVISION');
      expect(tab2.error.currentRevision).toBe(1);
    }

    // Identical replay of tab1 succeeds with duplicate=true and no extra revision
    const replay = repo.executeCommand('race-camp', 'main', {
      id: 'tab1-cmd',
      expectedRevision: 0,
      type: 'declare-action',
      data: { text: 'I pry the winch.', approachId: 'pry-winch' },
    });
    expect(replay.ok).toBe(true);
    if (replay.ok) {
      expect(replay.value.duplicate).toBe(true);
      expect(replay.value.revision).toBe(1);
    }
    repo.close();
  });

  it('B03 Isolation & B02 Privacy: contradictory witnessed events stay isolated per actor and private canary never leaks', () => {
    const dir = makeTempDir('lf-p02-iso-');
    const repo = new SqliteCampaignRepository(join(dir, 'iso.sqlite3'));
    const snap = createSunkenLockhouseSnapshot({ campaignId: 'iso-camp', branchId: 'main' });
    // Inject explicit canary into private truths
    const withCanary = {
      ...snap,
      privateState: {
        ...snap.privateState,
        truths: [
          ...snap.privateState.truths,
          { id: 'canary', statement: 'CANARY-PRIVATE-7741-SIGIL', revealedTo: [] },
        ],
      },
    };
    repo.createCampaign(withCanary);

    const obsA = repo.recordActorObservation(
      'iso-camp',
      'main',
      'obs-tamsin-1',
      'tamsin',
      'Tamsin saw the ferryman hide a silver key under the pier plank.',
      'direct-sightline',
    );
    const obsB = repo.recordActorObservation(
      'iso-camp',
      'main',
      'obs-hero-1',
      'hero',
      'Rowan heard boots climbing down toward the sluice gate with a brass ring.',
      'direct-hearing',
    );
    expect(obsA.ok && obsB.ok).toBe(true);

    const full = repo.getFullSnapshot('iso-camp', 'main');
    const allEvents = repo.getAllEvents('iso-camp', 'main');
    expect(full.ok && allEvents.ok).toBe(true);
    if (!full.ok || !allEvents.ok) return;

    const tamsinView = buildActorScopedProjection(full.value, 'tamsin', allEvents.value);
    const heroView = buildActorScopedProjection(full.value, 'hero', allEvents.value);

    expect(JSON.stringify(tamsinView)).toContain('silver key');
    expect(JSON.stringify(tamsinView)).not.toContain('brass ring');
    expect(JSON.stringify(tamsinView)).not.toContain('CANARY-PRIVATE-7741-SIGIL');

    expect(JSON.stringify(heroView)).toContain('brass ring');
    expect(JSON.stringify(heroView)).not.toContain('silver key');
    expect(JSON.stringify(heroView)).not.toContain('CANARY-PRIVATE-7741-SIGIL');

    // Public view contains neither actor-only observation nor GM canary
    const pub = repo.getPublicView('iso-camp', 'main');
    expect(pub.ok).toBe(true);
    if (pub.ok) {
      expect(detectPrivateLeak(pub.value, full.value.privateState)).toEqual([]);
      expect(JSON.stringify(pub.value)).not.toContain('CANARY-PRIVATE-7741-SIGIL');
      expect(JSON.stringify(pub.value)).not.toContain('silver key');
      expect(JSON.stringify(pub.value)).not.toContain('brass ring');
    }
    repo.close();
  });

  it('Imports disposable tools/table.py SQLite DB and numbered fallback JSON without touching originals', () => {
    const dir = makeTempDir('lf-p02-imp-');
    // Build a disposable table.py workspace copy
    const helperRoot = join(dir, 'helper');
    mkdirSync(join(helperRoot, 'tools'), { recursive: true });
    copyFileSync(join(workspaceRoot, 'tools', 'table.py'), join(helperRoot, 'tools', 'table.py'));

    const turn0 = {
      baseRevision: -1,
      token: 'start-0',
      player: {
        scene: 'Rain over the old millpond.',
        next: 'Choose a route.',
        elapsedSeconds: 0,
        party: [{ id: 'hero', role: 'hero', name: 'Rowan', hp: 20, maxHp: 20, xp: 2000 }],
        lots: [{ id: 'torch', owner: 'hero', count: 2, unit: 'Torch', massHundredthsLbEach: 100 }],
        pending: null,
        receipts: [],
        journal: ['Arrived at the millpond.'],
      },
      gm: {
        truths: ['CANARY-HELPER-SECRET-9912'],
        clocks: ['Watch patrol 0/4'],
        threads: ['Inspect mill'],
        awards: [],
        handoff: 'Wait for player.',
      },
    };
    const turn1 = {
      ...turn0,
      baseRevision: 0,
      token: 'turn-1',
      player: {
        ...turn0.player,
        elapsedSeconds: 18,
        pending: { id: 'rope-check', actor: 'hero', dice: [20], stakes: 'Slip into pond', modifier: 4, target: 12 },
        journal: ['Arrived at the millpond.', 'Secured rope to the beam.'],
      },
    };

    writeFileSync(join(helperRoot, 't0.json'), JSON.stringify(turn0));
    writeFileSync(join(helperRoot, 't1.json'), JSON.stringify(turn1));

    execFileSync('python', ['tools/table.py', 'init', 'synthetic', 't0.json'], { cwd: helperRoot });
    execFileSync('python', ['tools/table.py', 'roll', 'synthetic', '0', 'guard-perc', '20'], { cwd: helperRoot });
    execFileSync('python', ['tools/table.py', 'commit', 'synthetic', 't1.json'], { cwd: helperRoot });

    const sourceDb = join(helperRoot, 'saves', 'synthetic.sqlite3');
    const hashBefore = sha256File(sourceDb);

    const repo = new SqliteCampaignRepository(join(dir, 'app.sqlite3'));
    const imp = importHelperSqlite(sourceDb, repo, { campaignId: 'imp-sqlite-test' });
    expect(imp.ok).toBe(true);
    if (!imp.ok) return;

    // Original helper SQLite untouched byte-for-byte
    expect(sha256File(sourceDb)).toBe(hashBefore);
    expect(imp.value.importedRevisions).toBe(2);
    expect(imp.value.headRevision).toBe(1);
    expect(imp.value.importedDigitalRolls).toHaveLength(1);
    expect(imp.value.finalView.pendingRoll?.id).toBe('rope-check');
    expect(JSON.stringify(imp.value.finalView)).not.toContain('CANARY-HELPER-SECRET-9912');

    // Also test numbered fallback JSON import with ignored partial temp file
    const jsonDir = join(dir, 'numbered-json');
    mkdirSync(jsonDir, { recursive: true });
    writeFileSync(join(jsonDir, '000000.json'), JSON.stringify(turn0));
    writeFileSync(join(jsonDir, '000001.json'), JSON.stringify(turn1));
    writeFileSync(join(jsonDir, '000002.json.tmp'), '{partial-uncommitted');
    writeFileSync(join(jsonDir, 'dice.json'), JSON.stringify([{ id: 'guard-perc', rev: 0, sides: [20], faces: [14] }]));

    const impJson = importNumberedJsonDir(jsonDir, repo, { campaignId: 'imp-json-test' });
    expect(impJson.ok).toBe(true);
    if (!impJson.ok) return;
    expect(impJson.value.importedRevisions).toBe(2);
    expect(impJson.value.finalView.pendingRoll?.id).toBe('rope-check');
    expect(impJson.value.finalView.elapsedSeconds).toBe(18);
    expect(JSON.stringify(impJson.value.finalView)).not.toContain('CANARY-HELPER-SECRET-9912');
    repo.close();
  });

  it('F04 Recovery & branching: forks branch, compacts snapshots, verifies replay, backs up online, and restores to fresh path', async () => {
    const dir = makeTempDir('lf-p02-backup-');
    const primaryPath = join(dir, 'primary.sqlite3');
    const backupPath = join(dir, 'backups', 'online-copy.sqlite3');
    const restoredPath = join(dir, 'restored', 'fresh.sqlite3');

    const repo = new SqliteCampaignRepository(primaryPath, { deterministicSeed: 999 });
    repo.createCampaign(createSunkenLockhouseSnapshot({ campaignId: 'branch-camp', branchId: 'main' }));

    // Rev 1: declare stealth action
    expect(
      repo.executeCommand('branch-camp', 'main', {
        id: 'c1',
        expectedRevision: 0,
        type: 'declare-action',
        data: { text: 'I muffle the chain.', approachId: 'muffle-grate' },
      }).ok,
    ).toBe(true);

    // Fork alt-branch at rev 1 (still holding pending roll!)
    const forked = repo.createBranch('branch-camp', 'main', 'alt-branch', 1);
    expect(forked.ok).toBe(true);

    // On main: succeed with face 18 -> Flooded Gallery
    const mainRoll = repo.executeCommand('branch-camp', 'main', {
      id: 'c2-main',
      expectedRevision: 1,
      type: 'submit-roll',
      data: { requestId: 'roll-grate-1', faces: [18], method: 'manual' },
    });
    expect(mainRoll.ok).toBe(true);

    // Append correction at rev 3 on main
    const corr = repo.executeCommand('branch-camp', 'main', {
      id: 'c3-corr',
      expectedRevision: 2,
      type: 'append-correction',
      data: { targetEventSeq: 2, reason: 'Clarified lighting', replacementNote: 'Lantern stayed hooded.' },
    });
    expect(corr.ok).toBe(true);

    // On alt-branch: fail with face 2 -> Grate Spotted
    const altRoll = repo.executeCommand('branch-camp', 'alt-branch', {
      id: 'c2-alt',
      expectedRevision: 1,
      type: 'submit-roll',
      data: { requestId: 'roll-grate-1', faces: [2], method: 'manual' },
    });
    expect(altRoll.ok).toBe(true);

    // Compact snapshots on main, verify deterministic replay
    const compacted = repo.compactSnapshots('branch-camp', 'main', 2);
    expect(compacted.ok).toBe(true);
    if (compacted.ok) {
      expect(compacted.value.removed).toBeGreaterThanOrEqual(1);
    }

    const replayCheck = verifyDeterministicReplay(repo, 'branch-camp', 'main');
    expect(replayCheck.ok).toBe(true);
    if (replayCheck.ok) {
      expect(replayCheck.value.matchesHeadSnapshot).toBe(true);
      expect(replayCheck.value.eventCount).toBe(3);
    }

    // Online SQLite backup while repo is open
    const backupRes = await repo.backupTo(backupPath);
    expect(backupRes.ok).toBe(true);
    repo.close();

    // Restore backup to a brand new directory and verify BOTH branches match exactly
    const restoredRes = restoreBackupToFreshPath(backupPath, restoredPath);
    expect(restoredRes.ok).toBe(true);
    if (!restoredRes.ok) return;
    const restoredRepo = restoredRes.value;

    const mainView = restoredRepo.getPublicView('branch-camp', 'main');
    const altView = restoredRepo.getPublicView('branch-camp', 'alt-branch');
    expect(mainView.ok && altView.ok).toBe(true);
    if (mainView.ok && altView.ok) {
      expect(mainView.value.sceneId).toBe('scene-lockhouse-gallery');
      expect(mainView.value.revision).toBe(3);
      expect(mainView.value.journal.at(-1)?.kind).toBe('correction');
      expect(altView.value.sceneId).toBe('scene-lockhouse-alarm');
      expect(altView.value.revision).toBe(2);
    }
    restoredRepo.close();
  });
});
