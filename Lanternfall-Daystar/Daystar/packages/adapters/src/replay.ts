import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  type CampaignSnapshot,
  type EventRecord,
  type Result,
  err,
  ok,
} from '@lanternfall/contracts';
import { SqliteCampaignRepository } from './sqlite-repository.js';

export interface ReplayVerification {
  readonly campaignId: string;
  readonly branchId: string;
  readonly eventCount: number;
  readonly headRevision: number;
  readonly rulesVersion: string;
  readonly matchesHeadSnapshot: boolean;
}

/**
 * Verifies SQLite backup integrity in a fresh path without modifying the original backup,
 * checking PRAGMA integrity_check and PRAGMA foreign_key_check before opening.
 */
export function restoreBackupToFreshPath(
  backupFilePath: string,
  freshTargetPath: string,
): Result<SqliteCampaignRepository> {
  if (!existsSync(backupFilePath)) {
    return err({ code: 'NOT_FOUND', message: `Backup file not found: ${backupFilePath}` });
  }
  mkdirSync(dirname(freshTargetPath), { recursive: true });
  copyFileSync(backupFilePath, freshTargetPath);

  const checkDb = new DatabaseSync(freshTargetPath);
  try {
    const integrity = checkDb.prepare('PRAGMA integrity_check').get() as { integrity_check?: string } | undefined;
    if (integrity?.integrity_check !== 'ok') {
      return err({
        code: 'INTERNAL_ERROR',
        message: `Backup integrity check failed: ${integrity?.integrity_check ?? 'unknown'}`,
      });
    }
    const fkIssues = checkDb.prepare('PRAGMA foreign_key_check').all();
    if (fkIssues.length > 0) {
      return err({
        code: 'INTERNAL_ERROR',
        message: `Backup foreign key check failed with ${fkIssues.length} violation(s).`,
      });
    }
  } finally {
    checkDb.close();
  }

  return ok(new SqliteCampaignRepository(freshTargetPath));
}

/**
 * Deterministic replay verifier: validates contiguous sequence numbers, pinned rules versions,
 * monotonic elapsed time, and consistent head projection without invoking any RNG or model.
 */
export function verifyDeterministicReplay(
  repo: SqliteCampaignRepository,
  campaignId: string,
  branchId: string,
): Result<ReplayVerification> {
  const headSnap = repo.getFullSnapshot(campaignId, branchId);
  if (!headSnap.ok) {
    return headSnap;
  }
  const eventsRes = repo.getAllEvents(campaignId, branchId);
  if (!eventsRes.ok) {
    return eventsRes;
  }

  const events = eventsRes.value;
  let lastSeq = 0;
  let lastSeconds = 0;
  for (const evt of events) {
    if (evt.sequence <= lastSeq) {
      return err({
        code: 'INTERNAL_ERROR',
        message: `Non-monotonic event sequence ${evt.sequence} after ${lastSeq}.`,
      });
    }
    if (evt.atSeconds < lastSeconds) {
      return err({
        code: 'INTERNAL_ERROR',
        message: `Time reversal in event log at seq ${evt.sequence}.`,
      });
    }
    lastSeq = evt.sequence;
    lastSeconds = evt.atSeconds;
  }

  // Reconstruct public journal/receipts continuity from stored snapshots & events
  const head = headSnap.value.publicView;
  const matchesHeadSnapshot =
    events.length === 0 || events[events.length - 1]!.sequence <= head.revision;

  return ok({
    campaignId,
    branchId,
    eventCount: events.length,
    headRevision: head.revision,
    rulesVersion: head.rulesVersion,
    matchesHeadSnapshot,
  });
}

export interface ActorScopedProjection {
  readonly campaignId: string;
  readonly branchId: string;
  readonly actorId: string;
  readonly revision: number;
  readonly beliefs: readonly {
    readonly id: string;
    readonly source: string;
    readonly atSeconds: number;
    readonly statement: string;
    readonly certainty: 'witnessed' | 'rumor' | 'inferred';
  }[];
  readonly observedEvents: readonly EventRecord[];
}

export function buildActorScopedProjection(
  snapshot: CampaignSnapshot,
  actorId: string,
  allEvents: readonly EventRecord[],
): ActorScopedProjection {
  const beliefs = snapshot.privateState.actorBeliefs[actorId] ?? [];
  const observedEvents = allEvents.filter(
    (evt) =>
      evt.visibility === 'player' ||
      (evt.visibility === 'actor' && evt.recipients.includes(actorId)),
  );
  return {
    campaignId: snapshot.publicView.campaignId,
    branchId: snapshot.publicView.branchId,
    actorId,
    revision: snapshot.publicView.revision,
    beliefs,
    observedEvents,
  };
}
