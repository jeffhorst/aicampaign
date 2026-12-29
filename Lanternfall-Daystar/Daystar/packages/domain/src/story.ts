import { type Result, err, ok } from '@lanternfall/contracts';

export interface NpcRecord {
  readonly id: string;
  readonly name: string;
  readonly tier: 'background' | 'named' | 'recurring' | 'major';
  readonly voiceId: string;
  readonly locationId: string;
  readonly publicNotes: readonly string[];
  readonly privateMotive: string;
  readonly beliefs: readonly { readonly id: string; readonly source: string; readonly statement: string }[];
}

export interface ClueNode {
  readonly id: string;
  readonly truthId: string;
  readonly opportunityLocation: string;
  readonly discovered: boolean;
  readonly summary: string;
}

export interface ImmutableTruth {
  readonly id: string;
  readonly statement: string;
  readonly committedAtRevision: number;
}

export interface StoryLedgerState {
  readonly npcs: Readonly<Record<string, NpcRecord>>;
  readonly truths: Readonly<Record<string, ImmutableTruth>>;
  readonly clues: readonly ClueNode[];
  readonly clocks: Readonly<Record<string, { readonly id: string; readonly label: string; readonly progress: number; readonly max: number }>>;
}

/**
 * Promotes an existing NPC in depth (e.g. background -> recurring) under the EXACT SAME stable ID.
 */
export function promoteNpc(
  ledger: StoryLedgerState,
  npcId: string,
  newTier: NpcRecord['tier'],
  addedNote?: string,
): Result<StoryLedgerState> {
  const existing = ledger.npcs[npcId];
  if (!existing) {
    return err({ code: 'NOT_FOUND', message: `NPC "${npcId}" not found.` });
  }
  const updated: NpcRecord = {
    ...existing,
    tier: newTier,
    publicNotes: addedNote ? [...existing.publicNotes, addedNote] : existing.publicNotes,
  };
  return ok({
    ...ledger,
    npcs: { ...ledger.npcs, [npcId]: updated },
  });
}

/**
 * Records a player deduction against a committed truth.
 * Never rewrites or replaces an immutable truth even if guessed early (A03 Mystery).
 */
export function evaluateEarlyDeduction(
  ledger: StoryLedgerState,
  truthId: string,
  playerGuess: string,
): Result<{ readonly truthUnchanged: true; readonly truthId: string; readonly matchedKeywords: boolean }> {
  const truth = ledger.truths[truthId];
  if (!truth) {
    return err({ code: 'NOT_FOUND', message: `Unknown truth "${truthId}".` });
  }
  const guessWords = playerGuess
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 4);
  const truthLower = truth.statement.toLowerCase();
  const matchedKeywords = guessWords.some((w) => truthLower.includes(w));

  return ok({
    truthUnchanged: true,
    truthId: truth.id,
    matchedKeywords,
  });
}
