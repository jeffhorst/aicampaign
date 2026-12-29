import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  type ActorSheetPublic,
  type CampaignSnapshot,
  type InventoryLot,
  type JournalEntry,
  type PendingRollRequest,
  type PrivateCampaignState,
  type PublicCampaignView,
  type Result,
  type RollReceipt,
  err,
  isValidIdentifier,
  ok,
} from '@lanternfall/contracts';
import { RULES_VERSION } from '@lanternfall/pf1';
import type { SqliteCampaignRepository } from './sqlite-repository.js';

interface HelperTurnPlayer {
  readonly scene: string;
  readonly next: string;
  readonly elapsedSeconds: number;
  readonly party: readonly Record<string, unknown>[];
  readonly lots: readonly Record<string, unknown>[];
  readonly pending: {
    readonly id: string;
    readonly actor: string;
    readonly dice: readonly number[];
    readonly stakes: string;
    readonly modifier?: number;
    readonly target?: number;
  } | null;
  readonly receipts: readonly string[];
  readonly journal: readonly string[];
}

interface HelperTurnGm {
  readonly truths: readonly unknown[];
  readonly clocks: readonly unknown[];
  readonly threads: readonly unknown[];
  readonly awards: readonly string[];
  readonly handoff: string;
  readonly [key: string]: unknown;
}

export interface ImportedDigitalRoll {
  readonly id: string;
  readonly rev: number;
  readonly sides: readonly number[];
  readonly faces: readonly number[];
}

export interface HelperImportResult {
  readonly campaignId: string;
  readonly branchId: string;
  readonly importedRevisions: number;
  readonly headRevision: number;
  readonly importedDigitalRolls: readonly ImportedDigitalRoll[];
  readonly finalView: PublicCampaignView;
}

function normalizeParty(rawParty: readonly Record<string, unknown>[]): ActorSheetPublic[] {
  return rawParty.map((a) => {
    const id = String(a['id']);
    const savesRaw = (a['saves'] as Record<string, number> | undefined) ?? { Fort: 0, Ref: 0, Will: 0 };
    const skillsRaw = (a['skills'] as ActorSheetPublic['skills'] | undefined) ?? {};
    const usesRaw = (a['uses'] as ActorSheetPublic['uses'] | undefined) ?? {};
    return {
      id,
      role: a['role'] === 'hero' ? 'hero' : 'ally',
      name: String(a['name']),
      controller: a['controller'] === 'human' || a['role'] === 'hero' ? 'human' : 'AI',
      className: typeof a['className'] === 'string' ? a['className'] : 'Adventurer',
      level: typeof a['level'] === 'number' ? a['level'] : 1,
      hp: Number(a['hp'] ?? 10),
      maxHp: Number(a['maxHp'] ?? 10),
      xp: Number(a['xp'] ?? 0),
      ac: typeof a['ac'] === 'number' ? a['ac'] : 10,
      saves: {
        Fort: Number(savesRaw['Fort'] ?? 0),
        Ref: Number(savesRaw['Ref'] ?? 0),
        Will: Number(savesRaw['Will'] ?? 0),
      },
      speedFeet: typeof a['speedFeet'] === 'number' ? a['speedFeet'] : 30,
      skills: skillsRaw,
      conditions: Array.isArray(a['conditions']) ? (a['conditions'] as string[]) : [],
      uses: usesRaw,
      ...(typeof a['arcaneSchool'] === 'string' ? { arcaneSchool: a['arcaneSchool'] } : {}),
      ...(typeof a['schoolSlots'] === 'number' ? { schoolSlots: a['schoolSlots'] } : {}),
      ...(Array.isArray(a['oppositionSchools']) ? { oppositionSchools: a['oppositionSchools'] as string[] } : {}),
      ...(Array.isArray(a['levelOneBook']) ? { levelOneBook: a['levelOneBook'] as string[] } : {}),
      ...(Array.isArray(a['overrides']) ? { overrides: a['overrides'] as string[] } : {}),
    };
  });
}

function normalizeLots(rawLots: readonly Record<string, unknown>[]): InventoryLot[] {
  return rawLots.map((l) => ({
    id: String(l['id']),
    owner: String(l['owner']),
    count: Number(l['count'] ?? 0),
    unit: String(l['unit'] ?? 'item'),
    massHundredthsLbEach: Number(l['massHundredthsLbEach'] ?? 0),
    ...(typeof l['inside'] === 'string' ? { inside: l['inside'] } : {}),
  }));
}

function mapHelperTurnToSnapshot(
  campaignId: string,
  branchId: string,
  title: string,
  rev: number,
  player: HelperTurnPlayer,
  gm: HelperTurnGm,
  digitalRolls: readonly ImportedDigitalRoll[],
): CampaignSnapshot {
  const pendingRoll: PendingRollRequest | null = player.pending
    ? {
        id: player.pending.id,
        actor: player.pending.actor,
        actionLabel: `Imported Check (${player.pending.id})`,
        dice: [...player.pending.dice],
        terms:
          typeof player.pending.modifier === 'number'
            ? [
                {
                  label: 'Imported modifier',
                  value: player.pending.modifier,
                  applied: true,
                  source: 'helper-import',
                },
              ]
            : [],
        target: typeof player.pending.target === 'number' ? player.pending.target : 10,
        targetLabel: typeof player.pending.target === 'number' ? `DC ${player.pending.target}` : 'Imported target',
        stakes: player.pending.stakes,
        approachId: 'imported',
        createdRevision: rev,
      }
    : null;

  const journal: JournalEntry[] = player.journal.map((text, idx) => ({
    id: `imp-j-${idx}`,
    revision: rev,
    atSeconds: player.elapsedSeconds,
    kind: 'narration',
    mode: 'prompt-bridge',
    text,
  }));

  const receipts: RollReceipt[] = player.receipts.map((line, idx) => ({
    id: `imp-r-${idx}`,
    actor: 'imported',
    dice: [20],
    faces: [10],
    method: 'fixed',
    terms: [],
    target: 0,
    total: 0,
    outcome: line,
  }));

  const publicView: PublicCampaignView = {
    campaignId,
    title,
    branchId,
    revision: rev,
    rulesVersion: RULES_VERSION,
    scenarioId: 'imported-helper',
    gmMode: 'prompt-bridge',
    paused: false,
    sessionNumber: 1,
    sceneId: `imported-rev-${rev}`,
    sceneTitle: `${title} · Imported Rev ${rev}`,
    sceneText: player.scene,
    nextPrompt: player.next,
    elapsedSeconds: player.elapsedSeconds,
    party: normalizeParty(player.party),
    lots: normalizeLots(player.lots),
    pendingRoll,
    receipts,
    journal,
    feedback: {
      brevity: 'standard',
      scope: 'session',
      note: '',
      updatedAtRevision: rev,
    },
    approaches: [],
    mediaHandles: {},
  };

  const privateState: PrivateCampaignState = {
    truths: gm.truths.map((t, idx) => ({
      id: `imp-truth-${idx}`,
      statement: typeof t === 'string' ? t : JSON.stringify(t),
      revealedTo: [],
    })),
    clocks: gm.clocks.map((c, idx) => ({
      id: `imp-clock-${idx}`,
      label: typeof c === 'string' ? c : JSON.stringify(c),
      progress: 0,
      max: 4,
    })),
    threads: gm.threads.map((th, idx) => ({
      id: `imp-thread-${idx}`,
      label: typeof th === 'string' ? th : JSON.stringify(th),
      status: 'active',
    })),
    awards: [...gm.awards],
    handoff: gm.handoff,
    actorBeliefs: {},
    hiddenObservers: {},
    flags: {
      importedFromHelper: true,
      importedDigitalRollCount: digitalRolls.length,
    },
  };

  return { publicView, privateState };
}

/**
 * Imports a disposable tools/table.py SQLite database in strictly READ-ONLY mode.
 * Original database file is never modified. Preserves every revision, private GM truths,
 * pending physical roll, and audited digital dice.
 */
export function importHelperSqlite(
  sourceDbPath: string,
  repo: SqliteCampaignRepository,
  options: { readonly campaignId: string; readonly title?: string; readonly branchId?: string },
): Result<HelperImportResult> {
  if (!isValidIdentifier(options.campaignId)) {
    return err({ code: 'INVALID_INPUT', message: 'Invalid target campaignId.' });
  }
  const branchId = options.branchId ?? 'main';
  if (!isValidIdentifier(branchId)) {
    return err({ code: 'INVALID_INPUT', message: 'Invalid branchId.' });
  }
  if (!existsSync(sourceDbPath)) {
    return err({ code: 'NOT_FOUND', message: `Helper database not found: ${sourceDbPath}` });
  }

  const src = new DatabaseSync(sourceDbPath, { readOnly: true });
  try {
    const saveRows = src
      .prepare('SELECT rev, token, public, private FROM saves ORDER BY rev ASC')
      .all() as Array<{ rev: number; token: string; public: string; private: string }>;
    if (saveRows.length === 0) {
      return err({ code: 'INVALID_INPUT', message: 'Helper database contains zero saved revisions.' });
    }

    const diceRows = src
      .prepare('SELECT id, rev, sides, faces FROM dice ORDER BY rev ASC, id ASC')
      .all() as Array<{ id: string; rev: number; sides: string; faces: string }>;

    const digitalRolls: ImportedDigitalRoll[] = diceRows.map((d) => ({
      id: d.id,
      rev: d.rev,
      sides: JSON.parse(d.sides) as number[],
      faces: JSON.parse(d.faces) as number[],
    }));

    const title = options.title ?? `Imported (${options.campaignId})`;
    const snapshots = saveRows.map((row) => {
      const player = JSON.parse(row.public) as HelperTurnPlayer;
      const gm = JSON.parse(row.private) as HelperTurnGm;
      return {
        rev: row.rev,
        token: row.token,
        snapshot: mapHelperTurnToSnapshot(
          options.campaignId,
          branchId,
          title,
          row.rev,
          player,
          gm,
          digitalRolls.filter((d) => d.rev <= row.rev),
        ),
      };
    });

    const res = repo.importRevisionHistory(options.campaignId, branchId, title, snapshots, digitalRolls);
    if (!res.ok) {
      return res;
    }

    return ok({
      campaignId: options.campaignId,
      branchId,
      importedRevisions: snapshots.length,
      headRevision: snapshots[snapshots.length - 1]!.rev,
      importedDigitalRolls: digitalRolls,
      finalView: res.value,
    });
  } catch (error) {
    return err({
      code: 'INVALID_INPUT',
      message: error instanceof Error ? `Helper SQLite import failed: ${error.message}` : 'Helper import failed.',
    });
  } finally {
    src.close();
  }
}

/**
 * Imports a fallback numbered JSON directory (000000.json, 000001.json, ...) plus optional dice.json.
 * Ignores partial or non-matching temp files and leaves all source files untouched.
 */
export function importNumberedJsonDir(
  sourceDir: string,
  repo: SqliteCampaignRepository,
  options: { readonly campaignId: string; readonly title?: string; readonly branchId?: string },
): Result<HelperImportResult> {
  if (!isValidIdentifier(options.campaignId)) {
    return err({ code: 'INVALID_INPUT', message: 'Invalid target campaignId.' });
  }
  const branchId = options.branchId ?? 'main';
  if (!existsSync(sourceDir) || !statSync(sourceDir).isDirectory()) {
    return err({ code: 'NOT_FOUND', message: `Numbered JSON directory not found: ${sourceDir}` });
  }

  const entries = readdirSync(sourceDir)
    .filter((f) => /^\d{6}\.json$/.test(f))
    .sort();
  if (entries.length === 0) {
    return err({ code: 'INVALID_INPUT', message: 'No numbered 000000.json snapshots found.' });
  }

  let digitalRolls: ImportedDigitalRoll[] = [];
  const dicePath = join(sourceDir, 'dice.json');
  if (existsSync(dicePath)) {
    digitalRolls = JSON.parse(readFileSync(dicePath, 'utf-8')) as ImportedDigitalRoll[];
  }

  const title = options.title ?? `Imported JSON (${options.campaignId})`;
  const snapshots: Array<{ rev: number; token: string; snapshot: CampaignSnapshot }> = [];

  for (let i = 0; i < entries.length; i += 1) {
    const filename = entries[i]!;
    const expectedNum = Number(filename.slice(0, 6));
    if (expectedNum !== i) {
      return err({
        code: 'INVALID_INPUT',
        message: `Non-contiguous numbered snapshot sequence: expected ${String(i).padStart(6, '0')}.json, got ${filename}.`,
      });
    }
    const raw = JSON.parse(readFileSync(join(sourceDir, filename), 'utf-8')) as {
      token: string;
      player: HelperTurnPlayer;
      gm: HelperTurnGm;
    };
    snapshots.push({
      rev: i,
      token: raw.token,
      snapshot: mapHelperTurnToSnapshot(
        options.campaignId,
        branchId,
        title,
        i,
        raw.player,
        raw.gm,
        digitalRolls.filter((d) => d.rev <= i),
      ),
    });
  }

  const res = repo.importRevisionHistory(options.campaignId, branchId, title, snapshots, digitalRolls);
  if (!res.ok) {
    return res;
  }

  return ok({
    campaignId: options.campaignId,
    branchId,
    importedRevisions: snapshots.length,
    headRevision: snapshots[snapshots.length - 1]!.rev,
    importedDigitalRolls: digitalRolls,
    finalView: res.value,
  });
}
