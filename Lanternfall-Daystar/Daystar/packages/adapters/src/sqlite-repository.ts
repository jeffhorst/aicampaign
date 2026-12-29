import { createHash } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync, backup } from 'node:sqlite';
import {
  type CampaignSnapshot,
  type CampaignSummary,
  type CommandEnvelope,
  type CommandResponse,
  type EventRecord,
  type PrivateCampaignState,
  type PublicCampaignView,
  type Result,
  canonicalJson,
  err,
  ok,
} from '@lanternfall/contracts';
import {
  type DeterministicRng,
  SeededRng,
  applyCommand,
} from '@lanternfall/domain';

const SCHEMA_SQL = `
PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;
PRAGMA busy_timeout = 4000;

CREATE TABLE IF NOT EXISTS campaigns (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  schema_version INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS branches (
  campaign TEXT NOT NULL REFERENCES campaigns(id),
  id TEXT NOT NULL,
  head INTEGER NOT NULL DEFAULT 0 CHECK(head >= 0),
  parent TEXT,
  fork_seq INTEGER,
  PRIMARY KEY(campaign, id),
  FOREIGN KEY(campaign, parent) REFERENCES branches(campaign, id)
);

CREATE TABLE IF NOT EXISTS commands (
  campaign TEXT NOT NULL,
  branch TEXT NOT NULL,
  id TEXT NOT NULL,
  digest TEXT NOT NULL,
  base INTEGER NOT NULL,
  final_seq INTEGER NOT NULL,
  public_reply TEXT NOT NULL,
  PRIMARY KEY(campaign, branch, id),
  FOREIGN KEY(campaign, branch) REFERENCES branches(campaign, id)
);

CREATE TABLE IF NOT EXISTS events (
  campaign TEXT NOT NULL,
  branch TEXT NOT NULL,
  seq INTEGER NOT NULL CHECK(seq > 0),
  command TEXT NOT NULL,
  kind TEXT NOT NULL,
  at_seconds INTEGER NOT NULL CHECK(at_seconds >= 0),
  visibility TEXT NOT NULL CHECK(visibility IN ('player', 'actor', 'gm')),
  recipients TEXT NOT NULL,
  payload TEXT NOT NULL,
  sources TEXT NOT NULL,
  PRIMARY KEY(campaign, branch, seq),
  FOREIGN KEY(campaign, branch, command) REFERENCES commands(campaign, branch, id)
);

CREATE TABLE IF NOT EXISTS snapshots (
  campaign TEXT NOT NULL,
  branch TEXT NOT NULL,
  seq INTEGER NOT NULL,
  rules_version TEXT NOT NULL,
  public_json TEXT NOT NULL,
  private_json TEXT NOT NULL,
  PRIMARY KEY(campaign, branch, seq),
  FOREIGN KEY(campaign, branch) REFERENCES branches(campaign, id)
);

CREATE TABLE IF NOT EXISTS rolls (
  campaign TEXT NOT NULL,
  branch TEXT NOT NULL,
  id TEXT NOT NULL,
  request_json TEXT NOT NULL,
  accepted_json TEXT,
  PRIMARY KEY(campaign, branch, id),
  FOREIGN KEY(campaign, branch) REFERENCES branches(campaign, id)
);

CREATE TABLE IF NOT EXISTS awards (
  campaign TEXT NOT NULL,
  branch TEXT NOT NULL,
  objective TEXT NOT NULL,
  pool INTEGER NOT NULL CHECK(pool >= 0),
  PRIMARY KEY(campaign, branch, objective),
  FOREIGN KEY(campaign, branch) REFERENCES branches(campaign, id)
);

CREATE TABLE IF NOT EXISTS workspace_state (
  campaign TEXT NOT NULL,
  branch TEXT NOT NULL,
  slot TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  updated_at_ms INTEGER NOT NULL,
  PRIMARY KEY(campaign, branch, slot),
  FOREIGN KEY(campaign, branch) REFERENCES branches(campaign, id)
);

CREATE TABLE IF NOT EXISTS local_assets (
  id TEXT PRIMARY KEY,
  campaign TEXT NOT NULL REFERENCES campaigns(id),
  category TEXT NOT NULL,
  name TEXT NOT NULL,
  mime TEXT NOT NULL,
  sha256 TEXT NOT NULL,
  pixels_per_square INTEGER NOT NULL DEFAULT 50,
  has_alpha INTEGER NOT NULL DEFAULT 1,
  tags_json TEXT NOT NULL,
  data_base64 TEXT NOT NULL,
  created_at_ms INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS visibility_scan ON events(campaign, branch, visibility, seq);
`;

export function computeDigest(input: unknown): string {
  return createHash('sha256').update(canonicalJson(input)).digest('hex');
}

export interface CampaignRepository {
  createCampaign(snapshot: CampaignSnapshot): Result<PublicCampaignView>;
  listCampaigns(): readonly CampaignSummary[];
  getPublicView(campaignId: string, branchId: string, revision?: number): Result<PublicCampaignView>;
  getFullSnapshot(campaignId: string, branchId: string, revision?: number): Result<CampaignSnapshot>;
  executeCommand(
    campaignId: string,
    branchId: string,
    command: CommandEnvelope,
    rng?: DeterministicRng,
    options?: { readonly crashBeforeCommit?: boolean },
  ): Result<CommandResponse>;
  recordActorObservation(
    campaignId: string,
    branchId: string,
    commandId: string,
    actorId: string,
    statement: string,
    source: string,
    certainty?: 'witnessed' | 'rumor' | 'inferred',
  ): Result<{ readonly revision: number; readonly event: EventRecord }>;
  importRevisionHistory(
    campaignId: string,
    branchId: string,
    title: string,
    revisions: readonly { readonly rev: number; readonly token: string; readonly snapshot: CampaignSnapshot }[],
    digitalRolls: readonly { readonly id: string; readonly rev: number; readonly sides: readonly number[]; readonly faces: readonly number[] }[],
  ): Result<PublicCampaignView>;
  compactSnapshots(
    campaignId: string,
    branchId: string,
    keepEveryN: number,
  ): Result<{ readonly retained: number; readonly removed: number }>;
  getWorkspaceState<T>(campaignId: string, branchId: string, slot: string): T | null;
  saveWorkspaceState(campaignId: string, branchId: string, slot: string, value: unknown): Result<void>;
  saveLocalAsset(asset: {
    readonly id: string;
    readonly campaign: string;
    readonly category: string;
    readonly name: string;
    readonly mime: string;
    readonly sha256: string;
    readonly pixelsPerSquare: number;
    readonly hasAlpha: boolean;
    readonly tags: readonly string[];
    readonly dataBase64: string;
  }): Result<void>;
  listLocalAssets(campaignId: string): readonly {
    readonly id: string;
    readonly category: string;
    readonly name: string;
    readonly mime: string;
    readonly sha256: string;
    readonly pixelsPerSquare: number;
    readonly hasAlpha: boolean;
    readonly tags: readonly string[];
  }[];
  getLocalAssetBytes(campaignId: string, assetId: string): { readonly mime: string; readonly bytes: Buffer } | null;
  getPlayerEventsAfter(campaignId: string, branchId: string, afterSeq: number): Result<readonly EventRecord[]>;
  getAllEvents(campaignId: string, branchId: string): Result<readonly EventRecord[]>;
  getActorEvents(campaignId: string, branchId: string, actorId: string): Result<readonly EventRecord[]>;
  createBranch(
    campaignId: string,
    parentBranchId: string,
    newBranchId: string,
    forkSeq?: number,
  ): Result<PublicCampaignView>;
  listBranches(campaignId: string): Result<readonly { readonly id: string; readonly head: number; readonly parent: string | null; readonly forkSeq: number | null }[]>;
  backupTo(targetFilePath: string): Promise<Result<string>>;
  close(): void;
}

export class SqliteCampaignRepository implements CampaignRepository {
  private readonly db: DatabaseSync;
  private readonly defaultSeed: number;

  constructor(dbPath: string, options?: { readonly deterministicSeed?: number }) {
    if (dbPath !== ':memory:') {
      mkdirSync(dirname(dbPath), { recursive: true });
    }
    this.db = new DatabaseSync(dbPath);
    this.db.exec(SCHEMA_SQL);
    this.defaultSeed = options?.deterministicSeed ?? 424242;
  }

  private withTransaction<T>(fn: () => Result<T>): Result<T> {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = fn();
      if (result.ok) {
        this.db.exec('COMMIT');
      } else {
        this.db.exec('ROLLBACK');
      }
      return result;
    } catch (error) {
      try {
        this.db.exec('ROLLBACK');
      } catch {
        // already rolled back
      }
      return err({
        code: 'INTERNAL_ERROR',
        message: error instanceof Error ? error.message : 'Database transaction failed',
      });
    }
  }

  createCampaign(snapshot: CampaignSnapshot): Result<PublicCampaignView> {
    const { publicView, privateState } = snapshot;
    return this.withTransaction(() => {
      const existing = this.db
        .prepare('SELECT id FROM campaigns WHERE id = ?')
        .get(publicView.campaignId) as { id: string } | undefined;
      if (existing) {
        return err({
          code: 'CONFLICT',
          message: `Campaign "${publicView.campaignId}" already exists and will not be overwritten.`,
        });
      }

      this.db
        .prepare('INSERT INTO campaigns (id, title, schema_version) VALUES (?, ?, ?)')
        .run(publicView.campaignId, publicView.title, 1);

      this.db
        .prepare('INSERT INTO branches (campaign, id, head, parent, fork_seq) VALUES (?, ?, ?, NULL, NULL)')
        .run(publicView.campaignId, publicView.branchId, publicView.revision);

      this.db
        .prepare(
          'INSERT INTO snapshots (campaign, branch, seq, rules_version, public_json, private_json) VALUES (?, ?, ?, ?, ?, ?)',
        )
        .run(
          publicView.campaignId,
          publicView.branchId,
          publicView.revision,
          publicView.rulesVersion,
          JSON.stringify(publicView),
          JSON.stringify(privateState),
        );

      if (publicView.pendingRoll) {
        this.db
          .prepare('INSERT INTO rolls (campaign, branch, id, request_json, accepted_json) VALUES (?, ?, ?, ?, NULL)')
          .run(publicView.campaignId, publicView.branchId, publicView.pendingRoll.id, JSON.stringify(publicView.pendingRoll));
      }

      return ok(publicView);
    });
  }

  listCampaigns(): readonly CampaignSummary[] {
    const rows = this.db
      .prepare(
        `SELECT c.id AS campaignId, c.title AS title, b.id AS branchId, b.head AS revision, s.public_json AS publicJson
         FROM campaigns c
         JOIN branches b ON b.campaign = c.id AND b.parent IS NULL
         JOIN snapshots s ON s.campaign = b.campaign AND s.branch = b.id AND s.seq = b.head
         ORDER BY c.id ASC`,
      )
      .all() as Array<{
      campaignId: string;
      title: string;
      branchId: string;
      revision: number;
      publicJson: string;
    }>;

    return rows.map((row) => {
      const view = JSON.parse(row.publicJson) as PublicCampaignView;
      return {
        campaignId: row.campaignId,
        title: row.title,
        scenarioId: view.scenarioId,
        defaultBranch: row.branchId,
        revision: row.revision,
        gmMode: view.gmMode,
        paused: view.paused,
        partyNames: view.party.map((a) => a.name),
      };
    });
  }

  getFullSnapshot(campaignId: string, branchId: string, revision?: number): Result<CampaignSnapshot> {
    const branch = this.db
      .prepare('SELECT head FROM branches WHERE campaign = ? AND id = ?')
      .get(campaignId, branchId) as { head: number } | undefined;
    if (!branch) {
      return err({
        code: 'NOT_FOUND',
        message: `Campaign "${campaignId}" branch "${branchId}" not found.`,
      });
    }

    const targetSeq = revision ?? branch.head;
    const snap = this.db
      .prepare('SELECT public_json, private_json FROM snapshots WHERE campaign = ? AND branch = ? AND seq = ?')
      .get(campaignId, branchId, targetSeq) as { public_json: string; private_json: string } | undefined;
    if (!snap) {
      return err({
        code: 'NOT_FOUND',
        message: `Revision ${targetSeq} not found for ${campaignId}/${branchId}.`,
      });
    }

    return ok({
      publicView: JSON.parse(snap.public_json) as PublicCampaignView,
      privateState: JSON.parse(snap.private_json) as PrivateCampaignState,
    });
  }

  getPublicView(campaignId: string, branchId: string, revision?: number): Result<PublicCampaignView> {
    const full = this.getFullSnapshot(campaignId, branchId, revision);
    if (!full.ok) {
      return full;
    }
    return ok(full.value.publicView);
  }

  executeCommand(
    campaignId: string,
    branchId: string,
    command: CommandEnvelope,
    rng?: DeterministicRng,
    options?: { readonly crashBeforeCommit?: boolean },
  ): Result<CommandResponse> {
    const digest = computeDigest({
      expectedRevision: command.expectedRevision,
      type: command.type,
      data: command.data,
    });

    return this.withTransaction(() => {
      const branch = this.db
        .prepare('SELECT head FROM branches WHERE campaign = ? AND id = ?')
        .get(campaignId, branchId) as { head: number } | undefined;
      if (!branch) {
        return err({
          code: 'NOT_FOUND',
          message: `Campaign "${campaignId}" branch "${branchId}" not found.`,
        });
      }

      // Step 1: Idempotency / duplicate command check
      const existingCmd = this.db
        .prepare('SELECT digest, final_seq, public_reply FROM commands WHERE campaign = ? AND branch = ? AND id = ?')
        .get(campaignId, branchId, command.id) as
        | { digest: string; final_seq: number; public_reply: string }
        | undefined;

      if (existingCmd) {
        if (existingCmd.digest !== digest) {
          return err({
            code: 'CONFLICT',
            message: `Command ID "${command.id}" was already used with a different payload.`,
            currentRevision: branch.head,
          });
        }
        const storedReply = JSON.parse(existingCmd.public_reply) as CommandResponse;
        return ok({ ...storedReply, duplicate: true });
      }

      // Step 2: Revision check
      if (branch.head !== command.expectedRevision) {
        return err({
          code: 'STALE_REVISION',
          message: `Expected revision ${command.expectedRevision}, but branch head is ${branch.head}.`,
          currentRevision: branch.head,
        });
      }

      // Step 3: Load latest snapshot
      const snapRow = this.db
        .prepare('SELECT public_json, private_json FROM snapshots WHERE campaign = ? AND branch = ? AND seq = ?')
        .get(campaignId, branchId, branch.head) as { public_json: string; private_json: string } | undefined;

      if (!snapRow) {
        return err({
          code: 'INTERNAL_ERROR',
          message: `Missing snapshot at head revision ${branch.head}.`,
        });
      }

      const currentSnapshot: CampaignSnapshot = {
        publicView: JSON.parse(snapRow.public_json) as PublicCampaignView,
        privateState: JSON.parse(snapRow.private_json) as PrivateCampaignState,
      };

      // Step 4: Verify pending roll reservation in rolls table if submitting roll
      if (command.type === 'submit-roll') {
        const rollRow = this.db
          .prepare('SELECT accepted_json FROM rolls WHERE campaign = ? AND branch = ? AND id = ?')
          .get(campaignId, branchId, command.data.requestId) as { accepted_json: string | null } | undefined;
        if (!rollRow) {
          return err({
            code: 'CONFLICT',
            message: `Pending roll "${command.data.requestId}" is not registered on this branch.`,
            currentRevision: branch.head,
          });
        }
        if (rollRow.accepted_json !== null) {
          return err({
            code: 'CONFLICT',
            message: `Pending roll "${command.data.requestId}" has already been consumed.`,
            currentRevision: branch.head,
          });
        }
      }

      // Step 5: Compute domain transition deterministically
      const effectiveRng = rng ?? new SeededRng(this.defaultSeed + branch.head * 31 + 7);
      const execResult = applyCommand(currentSnapshot, command, effectiveRng);
      if (!execResult.ok) {
        return execResult;
      }

      const { nextSnapshot, events } = execResult.value;
      const nextRev = nextSnapshot.publicView.revision;

      // Filter only player-visible events for public response
      const publicEvents = events.filter((e) => e.visibility === 'player');
      const reply: CommandResponse = {
        campaignId,
        branchId,
        revision: nextRev,
        duplicate: false,
        view: nextSnapshot.publicView,
        events: publicEvents,
      };

      // Step 6: Persist command, events, rolls, snapshot, and advance branch head atomically
      this.db
        .prepare(
          'INSERT INTO commands (campaign, branch, id, digest, base, final_seq, public_reply) VALUES (?, ?, ?, ?, ?, ?, ?)',
        )
        .run(campaignId, branchId, command.id, digest, command.expectedRevision, nextRev, JSON.stringify(reply));

      const insertEvent = this.db.prepare(
        'INSERT INTO events (campaign, branch, seq, command, kind, at_seconds, visibility, recipients, payload, sources) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      );
      for (const evt of events) {
        insertEvent.run(
          evt.campaign,
          evt.branch,
          evt.sequence,
          evt.command,
          evt.kind,
          evt.atSeconds,
          evt.visibility,
          JSON.stringify(evt.recipients),
          JSON.stringify(evt.payload),
          JSON.stringify(evt.sources),
        );
      }

      if (nextSnapshot.publicView.pendingRoll && nextSnapshot.publicView.pendingRoll.id !== currentSnapshot.publicView.pendingRoll?.id) {
        this.db
          .prepare('INSERT INTO rolls (campaign, branch, id, request_json, accepted_json) VALUES (?, ?, ?, ?, NULL)')
          .run(
            campaignId,
            branchId,
            nextSnapshot.publicView.pendingRoll.id,
            JSON.stringify(nextSnapshot.publicView.pendingRoll),
          );
      }

      if (command.type === 'submit-roll') {
        const lastReceipt = nextSnapshot.publicView.receipts[nextSnapshot.publicView.receipts.length - 1];
        this.db
          .prepare('UPDATE rolls SET accepted_json = ? WHERE campaign = ? AND branch = ? AND id = ? AND accepted_json IS NULL')
          .run(JSON.stringify(lastReceipt ?? command.data), campaignId, branchId, command.data.requestId);
      }

      this.db
        .prepare(
          'INSERT INTO snapshots (campaign, branch, seq, rules_version, public_json, private_json) VALUES (?, ?, ?, ?, ?, ?)',
        )
        .run(
          campaignId,
          branchId,
          nextRev,
          nextSnapshot.publicView.rulesVersion,
          JSON.stringify(nextSnapshot.publicView),
          JSON.stringify(nextSnapshot.privateState),
        );

      const updateResult = this.db
        .prepare('UPDATE branches SET head = ? WHERE campaign = ? AND id = ? AND head = ?')
        .run(nextRev, campaignId, branchId, command.expectedRevision);

      if (updateResult.changes !== 1) {
        return err({
          code: 'STALE_REVISION',
          message: 'Concurrent revision update detected.',
          currentRevision: branch.head,
        });
      }

      if (options?.crashBeforeCommit) {
        throw new Error('Injected crash before SQLite COMMIT');
      }

      return ok(reply);
    });
  }

  recordActorObservation(
    campaignId: string,
    branchId: string,
    commandId: string,
    actorId: string,
    statement: string,
    source: string,
    certainty: 'witnessed' | 'rumor' | 'inferred' = 'witnessed',
  ): Result<{ readonly revision: number; readonly event: EventRecord }> {
    return this.withTransaction(() => {
      const branch = this.db
        .prepare('SELECT head FROM branches WHERE campaign = ? AND id = ?')
        .get(campaignId, branchId) as { head: number } | undefined;
      if (!branch) {
        return err({ code: 'NOT_FOUND', message: `Campaign "${campaignId}" branch "${branchId}" not found.` });
      }
      const snapRow = this.db
        .prepare('SELECT public_json, private_json FROM snapshots WHERE campaign = ? AND branch = ? AND seq = ?')
        .get(campaignId, branchId, branch.head) as { public_json: string; private_json: string } | undefined;
      if (!snapRow) {
        return err({ code: 'INTERNAL_ERROR', message: 'Missing head snapshot.' });
      }

      const publicView = JSON.parse(snapRow.public_json) as PublicCampaignView;
      const privateState = JSON.parse(snapRow.private_json) as PrivateCampaignState;
      const nextRev = branch.head + 1;

      const updatedPublic: PublicCampaignView = {
        ...publicView,
        revision: nextRev,
      };
      const existingBeliefs = privateState.actorBeliefs[actorId] ?? [];
      const updatedPrivate: PrivateCampaignState = {
        ...privateState,
        actorBeliefs: {
          ...privateState.actorBeliefs,
          [actorId]: [
            ...existingBeliefs,
            {
              id: `belief-${actorId}-${nextRev}`,
              source,
              atSeconds: publicView.elapsedSeconds,
              statement,
              certainty,
            },
          ],
        },
      };

      const event: EventRecord = {
        campaign: campaignId,
        branch: branchId,
        sequence: nextRev,
        command: commandId,
        kind: 'actor-observation',
        atSeconds: publicView.elapsedSeconds,
        visibility: 'actor',
        recipients: [actorId],
        payload: { actorId, statement, source, certainty },
        sources: [source],
      };

      const digest = computeDigest({ commandId, actorId, statement, source });
      this.db
        .prepare(
          'INSERT INTO commands (campaign, branch, id, digest, base, final_seq, public_reply) VALUES (?, ?, ?, ?, ?, ?, ?)',
        )
        .run(
          campaignId,
          branchId,
          commandId,
          digest,
          branch.head,
          nextRev,
          JSON.stringify({ campaignId, branchId, revision: nextRev, duplicate: false, view: updatedPublic, events: [] }),
        );

      this.db
        .prepare(
          'INSERT INTO events (campaign, branch, seq, command, kind, at_seconds, visibility, recipients, payload, sources) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        )
        .run(
          event.campaign,
          event.branch,
          event.sequence,
          event.command,
          event.kind,
          event.atSeconds,
          event.visibility,
          JSON.stringify(event.recipients),
          JSON.stringify(event.payload),
          JSON.stringify(event.sources),
        );

      this.db
        .prepare(
          'INSERT INTO snapshots (campaign, branch, seq, rules_version, public_json, private_json) VALUES (?, ?, ?, ?, ?, ?)',
        )
        .run(
          campaignId,
          branchId,
          nextRev,
          updatedPublic.rulesVersion,
          JSON.stringify(updatedPublic),
          JSON.stringify(updatedPrivate),
        );

      this.db
        .prepare('UPDATE branches SET head = ? WHERE campaign = ? AND id = ?')
        .run(nextRev, campaignId, branchId);

      return ok({ revision: nextRev, event });
    });
  }

  importRevisionHistory(
    campaignId: string,
    branchId: string,
    title: string,
    revisions: readonly { readonly rev: number; readonly token: string; readonly snapshot: CampaignSnapshot }[],
    digitalRolls: readonly { readonly id: string; readonly rev: number; readonly sides: readonly number[]; readonly faces: readonly number[] }[],
  ): Result<PublicCampaignView> {
    if (revisions.length === 0) {
      return err({ code: 'INVALID_INPUT', message: 'Cannot import zero revisions.' });
    }
    return this.withTransaction(() => {
      const existing = this.db
        .prepare('SELECT id FROM campaigns WHERE id = ?')
        .get(campaignId) as { id: string } | undefined;
      if (existing) {
        return err({ code: 'CONFLICT', message: `Campaign "${campaignId}" already exists.` });
      }

      const last = revisions[revisions.length - 1]!;
      this.db
        .prepare('INSERT INTO campaigns (id, title, schema_version) VALUES (?, ?, ?)')
        .run(campaignId, title, 1);

      this.db
        .prepare('INSERT INTO branches (campaign, id, head, parent, fork_seq) VALUES (?, ?, ?, NULL, NULL)')
        .run(campaignId, branchId, last.rev);

      for (const item of revisions) {
        const { publicView, privateState } = item.snapshot;
        this.db
          .prepare(
            'INSERT INTO snapshots (campaign, branch, seq, rules_version, public_json, private_json) VALUES (?, ?, ?, ?, ?, ?)',
          )
          .run(
            campaignId,
            branchId,
            item.rev,
            publicView.rulesVersion,
            JSON.stringify(publicView),
            JSON.stringify(privateState),
          );

        if (item.rev > 0) {
          const cmdId = `imp-${item.rev}-${item.token}`.slice(0, 48).toLowerCase().replace(/[^a-z0-9-]/g, '-');
          this.db
            .prepare(
              'INSERT INTO commands (campaign, branch, id, digest, base, final_seq, public_reply) VALUES (?, ?, ?, ?, ?, ?, ?)',
            )
            .run(
              campaignId,
              branchId,
              cmdId,
              computeDigest(item.snapshot.publicView),
              item.rev - 1,
              item.rev,
              JSON.stringify({ campaignId, branchId, revision: item.rev, duplicate: false, view: publicView, events: [] }),
            );
          this.db
            .prepare(
              'INSERT INTO events (campaign, branch, seq, command, kind, at_seconds, visibility, recipients, payload, sources) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
            )
            .run(
              campaignId,
              branchId,
              item.rev,
              cmdId,
              'imported-revision',
              publicView.elapsedSeconds,
              'player',
              '[]',
              JSON.stringify({ sourceToken: item.token, sceneId: publicView.sceneId }),
              JSON.stringify(['helper-import']),
            );
        }
      }

      for (const roll of digitalRolls) {
        this.db
          .prepare('INSERT INTO rolls (campaign, branch, id, request_json, accepted_json) VALUES (?, ?, ?, ?, ?)')
          .run(
            campaignId,
            branchId,
            `gm-${roll.id}`.slice(0, 48),
            JSON.stringify({ id: roll.id, rev: roll.rev, sides: roll.sides, kind: 'digital-gm' }),
            JSON.stringify({ faces: roll.faces, method: 'digital' }),
          );
      }

      if (last.snapshot.publicView.pendingRoll) {
        this.db
          .prepare('INSERT OR IGNORE INTO rolls (campaign, branch, id, request_json, accepted_json) VALUES (?, ?, ?, ?, NULL)')
          .run(
            campaignId,
            branchId,
            last.snapshot.publicView.pendingRoll.id,
            JSON.stringify(last.snapshot.publicView.pendingRoll),
          );
      }

      return ok(last.snapshot.publicView);
    });
  }

  compactSnapshots(
    campaignId: string,
    branchId: string,
    keepEveryN: number,
  ): Result<{ readonly retained: number; readonly removed: number }> {
    const stride = Math.max(1, Math.floor(keepEveryN));
    return this.withTransaction(() => {
      const branch = this.db
        .prepare('SELECT head FROM branches WHERE campaign = ? AND id = ?')
        .get(campaignId, branchId) as { head: number } | undefined;
      if (!branch) {
        return err({ code: 'NOT_FOUND', message: `Campaign "${campaignId}" branch "${branchId}" not found.` });
      }
      const rows = this.db
        .prepare('SELECT seq FROM snapshots WHERE campaign = ? AND branch = ? ORDER BY seq ASC')
        .all(campaignId, branchId) as Array<{ seq: number }>;

      let removed = 0;
      let retained = 0;
      const del = this.db.prepare('DELETE FROM snapshots WHERE campaign = ? AND branch = ? AND seq = ?');
      for (const row of rows) {
        const keep = row.seq === 0 || row.seq === branch.head || row.seq % stride === 0;
        if (keep) {
          retained += 1;
        } else {
          del.run(campaignId, branchId, row.seq);
          removed += 1;
        }
      }
      return ok({ retained, removed });
    });
  }

  getWorkspaceState<T>(campaignId: string, branchId: string, slot: string): T | null {
    const row = this.db
      .prepare('SELECT payload_json FROM workspace_state WHERE campaign = ? AND branch = ? AND slot = ?')
      .get(campaignId, branchId, slot) as { payload_json: string } | undefined;
    return row ? (JSON.parse(row.payload_json) as T) : null;
  }

  saveWorkspaceState(campaignId: string, branchId: string, slot: string, value: unknown): Result<void> {
    try {
      this.db
        .prepare(
          `INSERT INTO workspace_state (campaign, branch, slot, payload_json, updated_at_ms)
           VALUES (?, ?, ?, ?, ?)
           ON CONFLICT(campaign, branch, slot) DO UPDATE SET payload_json = excluded.payload_json, updated_at_ms = excluded.updated_at_ms`,
        )
        .run(campaignId, branchId, slot, JSON.stringify(value), Date.now());
      return ok(undefined);
    } catch (error) {
      return err({
        code: 'INTERNAL_ERROR',
        message: error instanceof Error ? error.message : 'Failed to save workspace state.',
      });
    }
  }

  saveLocalAsset(asset: {
    readonly id: string;
    readonly campaign: string;
    readonly category: string;
    readonly name: string;
    readonly mime: string;
    readonly sha256: string;
    readonly pixelsPerSquare: number;
    readonly hasAlpha: boolean;
    readonly tags: readonly string[];
    readonly dataBase64: string;
  }): Result<void> {
    try {
      this.db
        .prepare(
          `INSERT OR REPLACE INTO local_assets (id, campaign, category, name, mime, sha256, pixels_per_square, has_alpha, tags_json, data_base64, created_at_ms)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          asset.id,
          asset.campaign,
          asset.category,
          asset.name,
          asset.mime,
          asset.sha256,
          asset.pixelsPerSquare,
          asset.hasAlpha ? 1 : 0,
          JSON.stringify(asset.tags),
          asset.dataBase64,
          Date.now(),
        );
      return ok(undefined);
    } catch (error) {
      return err({
        code: 'INTERNAL_ERROR',
        message: error instanceof Error ? error.message : 'Failed to save local asset.',
      });
    }
  }

  listLocalAssets(campaignId: string): readonly {
    readonly id: string;
    readonly category: string;
    readonly name: string;
    readonly mime: string;
    readonly sha256: string;
    readonly pixelsPerSquare: number;
    readonly hasAlpha: boolean;
    readonly tags: readonly string[];
  }[] {
    const rows = this.db
      .prepare(
        'SELECT id, category, name, mime, sha256, pixels_per_square, has_alpha, tags_json FROM local_assets WHERE campaign = ? ORDER BY created_at_ms DESC',
      )
      .all(campaignId) as Array<{
      id: string;
      category: string;
      name: string;
      mime: string;
      sha256: string;
      pixels_per_square: number;
      has_alpha: number;
      tags_json: string;
    }>;
    return rows.map((r) => ({
      id: r.id,
      category: r.category,
      name: r.name,
      mime: r.mime,
      sha256: r.sha256,
      pixelsPerSquare: r.pixels_per_square,
      hasAlpha: r.has_alpha === 1,
      tags: JSON.parse(r.tags_json) as string[],
    }));
  }

  getLocalAssetBytes(campaignId: string, assetId: string): { readonly mime: string; readonly bytes: Buffer } | null {
    const row = this.db
      .prepare('SELECT mime, data_base64 FROM local_assets WHERE campaign = ? AND id = ?')
      .get(campaignId, assetId) as { mime: string; data_base64: string } | undefined;
    if (!row) return null;
    return { mime: row.mime, bytes: Buffer.from(row.data_base64, 'base64') };
  }

  getPlayerEventsAfter(campaignId: string, branchId: string, afterSeq: number): Result<readonly EventRecord[]> {
    const branch = this.db
      .prepare('SELECT head FROM branches WHERE campaign = ? AND id = ?')
      .get(campaignId, branchId) as { head: number } | undefined;
    if (!branch) {
      return err({ code: 'NOT_FOUND', message: `Campaign "${campaignId}" branch "${branchId}" not found.` });
    }
    const rows = this.db
      .prepare(
        `SELECT campaign, branch, seq, command, kind, at_seconds, visibility, recipients, payload, sources
         FROM events
         WHERE campaign = ? AND branch = ? AND visibility = 'player' AND seq > ?
         ORDER BY seq ASC`,
      )
      .all(campaignId, branchId, afterSeq) as Array<{
      campaign: string;
      branch: string;
      seq: number;
      command: string;
      kind: string;
      at_seconds: number;
      visibility: 'player' | 'actor' | 'gm';
      recipients: string;
      payload: string;
      sources: string;
    }>;

    return ok(
      rows.map((r) => ({
        campaign: r.campaign,
        branch: r.branch,
        sequence: r.seq,
        command: r.command,
        kind: r.kind,
        atSeconds: r.at_seconds,
        visibility: r.visibility,
        recipients: JSON.parse(r.recipients) as string[],
        payload: JSON.parse(r.payload) as Record<string, unknown>,
        sources: JSON.parse(r.sources) as string[],
      })),
    );
  }

  getAllEvents(campaignId: string, branchId: string): Result<readonly EventRecord[]> {
    const branch = this.db
      .prepare('SELECT head FROM branches WHERE campaign = ? AND id = ?')
      .get(campaignId, branchId) as { head: number } | undefined;
    if (!branch) {
      return err({ code: 'NOT_FOUND', message: `Campaign "${campaignId}" branch "${branchId}" not found.` });
    }
    const rows = this.db
      .prepare(
        `SELECT campaign, branch, seq, command, kind, at_seconds, visibility, recipients, payload, sources
         FROM events WHERE campaign = ? AND branch = ? ORDER BY seq ASC`,
      )
      .all(campaignId, branchId) as Array<{
      campaign: string;
      branch: string;
      seq: number;
      command: string;
      kind: string;
      at_seconds: number;
      visibility: 'player' | 'actor' | 'gm';
      recipients: string;
      payload: string;
      sources: string;
    }>;
    return ok(
      rows.map((r) => ({
        campaign: r.campaign,
        branch: r.branch,
        sequence: r.seq,
        command: r.command,
        kind: r.kind,
        atSeconds: r.at_seconds,
        visibility: r.visibility,
        recipients: JSON.parse(r.recipients) as string[],
        payload: JSON.parse(r.payload) as Record<string, unknown>,
        sources: JSON.parse(r.sources) as string[],
      })),
    );
  }

  getActorEvents(campaignId: string, branchId: string, actorId: string): Result<readonly EventRecord[]> {
    const all = this.getAllEvents(campaignId, branchId);
    if (!all.ok) {
      return all;
    }
    const filtered = all.value.filter(
      (evt) =>
        evt.visibility === 'player' ||
        (evt.visibility === 'actor' && evt.recipients.includes(actorId)),
    );
    return ok(filtered);
  }

  createBranch(
    campaignId: string,
    parentBranchId: string,
    newBranchId: string,
    forkSeq?: number,
  ): Result<PublicCampaignView> {
    return this.withTransaction(() => {
      const parent = this.db
        .prepare('SELECT head FROM branches WHERE campaign = ? AND id = ?')
        .get(campaignId, parentBranchId) as { head: number } | undefined;
      if (!parent) {
        return err({ code: 'NOT_FOUND', message: `Parent branch "${parentBranchId}" not found.` });
      }
      const existing = this.db
        .prepare('SELECT id FROM branches WHERE campaign = ? AND id = ?')
        .get(campaignId, newBranchId) as { id: string } | undefined;
      if (existing) {
        return err({ code: 'CONFLICT', message: `Branch "${newBranchId}" already exists.` });
      }
      const seq = forkSeq ?? parent.head;
      const snapRow = this.db
        .prepare('SELECT rules_version, public_json, private_json FROM snapshots WHERE campaign = ? AND branch = ? AND seq = ?')
        .get(campaignId, parentBranchId, seq) as
        | { rules_version: string; public_json: string; private_json: string }
        | undefined;
      if (!snapRow) {
        return err({ code: 'NOT_FOUND', message: `Fork revision ${seq} not found on branch "${parentBranchId}".` });
      }

      const forkedPublic: PublicCampaignView = {
        ...(JSON.parse(snapRow.public_json) as PublicCampaignView),
        branchId: newBranchId,
      };
      const forkedPrivate = JSON.parse(snapRow.private_json) as PrivateCampaignState;

      this.db
        .prepare('INSERT INTO branches (campaign, id, head, parent, fork_seq) VALUES (?, ?, ?, ?, ?)')
        .run(campaignId, newBranchId, seq, parentBranchId, seq);

      this.db
        .prepare(
          'INSERT INTO snapshots (campaign, branch, seq, rules_version, public_json, private_json) VALUES (?, ?, ?, ?, ?, ?)',
        )
        .run(campaignId, newBranchId, seq, snapRow.rules_version, JSON.stringify(forkedPublic), JSON.stringify(forkedPrivate));

      // Copy roll records up to fork point if a pending roll is active
      if (forkedPublic.pendingRoll) {
        this.db
          .prepare('INSERT INTO rolls (campaign, branch, id, request_json, accepted_json) VALUES (?, ?, ?, ?, NULL)')
          .run(campaignId, newBranchId, forkedPublic.pendingRoll.id, JSON.stringify(forkedPublic.pendingRoll));
      }

      return ok(forkedPublic);
    });
  }

  listBranches(campaignId: string): Result<readonly { readonly id: string; readonly head: number; readonly parent: string | null; readonly forkSeq: number | null }[]> {
    const camp = this.db.prepare('SELECT id FROM campaigns WHERE id = ?').get(campaignId) as { id: string } | undefined;
    if (!camp) {
      return err({ code: 'NOT_FOUND', message: `Campaign "${campaignId}" not found.` });
    }
    const rows = this.db
      .prepare('SELECT id, head, parent, fork_seq FROM branches WHERE campaign = ? ORDER BY id ASC')
      .all(campaignId) as Array<{ id: string; head: number; parent: string | null; fork_seq: number | null }>;
    return ok(rows.map((r) => ({ id: r.id, head: r.head, parent: r.parent, forkSeq: r.fork_seq })));
  }

  async backupTo(targetFilePath: string): Promise<Result<string>> {
    try {
      mkdirSync(dirname(targetFilePath), { recursive: true });
      await backup(this.db, targetFilePath);
      return ok(targetFilePath);
    } catch (error) {
      return err({
        code: 'INTERNAL_ERROR',
        message: error instanceof Error ? error.message : 'SQLite backup failed',
      });
    }
  }

  close(): void {
    this.db.close();
  }
}
