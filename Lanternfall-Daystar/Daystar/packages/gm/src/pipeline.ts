import {
  type BridgeReplyData,
  type CampaignSnapshot,
  type CommandEnvelope,
  type Result,
  err,
  isValidIdentifier,
  ok,
} from '@lanternfall/contracts';
import { detectPrivateLeak } from './bridge.js';
import type { StructuredProposal } from './providers.js';

const ALLOWED_CHANGE_KINDS = new Set([
  'companion-speech',
  'advance-time',
  'request-hero-roll',
]);

/**
 * Validates raw model JSON output into a safe, typed CommandEnvelope (`apply-bridge-reply`).
 * Rejects:
 * - malformed JSON
 * - stale baseRevision or mismatched requestId
 * - disallowed / arbitrary / shell / SQL / network mutation kinds
 * - invented entity IDs not present in the campaign snapshot
 * - attempts to override human hero agency or mutate immutable GM truths
 * - public text leaking private GM truths or hidden observer identities
 */
export function validateProposalToCommand(options: {
  readonly rawText: string;
  readonly expectedRequestId: string;
  readonly snapshot: CampaignSnapshot;
  readonly commandId: string;
  readonly sourceLabel: string;
}): Result<{ readonly proposal: StructuredProposal; readonly command: CommandEnvelope }> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(options.rawText);
  } catch {
    return err({
      code: 'INVALID_INPUT',
      message: 'Model returned malformed JSON; human turn preserved unchanged.',
    });
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return err({ code: 'INVALID_INPUT', message: 'Proposal must be a JSON object.' });
  }

  const p = parsed as Record<string, unknown>;
  const { publicView, privateState } = options.snapshot;

  if (p['requestId'] !== options.expectedRequestId) {
    return err({
      code: 'CONFLICT',
      message: `Proposal requestId "${String(p['requestId'])}" does not match expected "${options.expectedRequestId}".`,
    });
  }

  if (p['baseRevision'] !== publicView.revision) {
    return err({
      code: 'STALE_REVISION',
      message: `Proposal baseRevision ${String(p['baseRevision'])} is stale (current ${publicView.revision}).`,
      currentRevision: publicView.revision,
    });
  }

  if (
    !Array.isArray(p['public']) ||
    !Array.isArray(p['actorObservations']) ||
    !Array.isArray(p['gmNotes']) ||
    !Array.isArray(p['changes']) ||
    !Array.isArray(p['evidence']) ||
    !Array.isArray(p['unresolved'])
  ) {
    return err({
      code: 'INVALID_INPUT',
      message: 'Proposal missing required schema collections (public, actorObservations, gmNotes, changes, evidence, unresolved).',
    });
  }

  const publicLines = p['public'].filter((x): x is string => typeof x === 'string' && x.trim().length > 0);
  if (publicLines.length === 0) {
    return err({ code: 'INVALID_INPUT', message: 'Proposal must contain at least one public narration line.' });
  }

  // Disclosure scan: public narration and companion speech MUST NOT leak private truths or hidden observer identities
  const leakCheck = detectPrivateLeak({ public: publicLines, changes: p['changes'] }, privateState);
  if (leakCheck.length > 0) {
    return err({
      code: 'FORBIDDEN',
      message: `Disclosure auditor blocked private leak in model proposal: ${leakCheck.join(', ')}`,
    });
  }

  const knownActors = new Map(publicView.party.map((a) => [a.id, a]));
  let companionSpeech: BridgeReplyData['companionSpeech'];
  let elapsedSecondsDelta = 0;
  let pendingRoll: BridgeReplyData['pendingRoll'];

  for (const rawChange of p['changes']) {
    if (!rawChange || typeof rawChange !== 'object') {
      return err({ code: 'INVALID_INPUT', message: 'Invalid change entry in proposal.' });
    }
    const ch = rawChange as Record<string, unknown>;
    const kind = String(ch['kind'] ?? '');
    const entity = String(ch['entity'] ?? '');
    const data = (ch['data'] ?? {}) as Record<string, unknown>;

    if (!ALLOWED_CHANGE_KINDS.has(kind)) {
      return err({
        code: 'FORBIDDEN',
        message: `Disallowed proposal mutation kind "${kind}". Only validated typed actions are permitted.`,
      });
    }

    const actor = knownActors.get(entity);
    if (!actor) {
      return err({
        code: 'ILLEGAL_ACTION',
        message: `Proposal referenced unknown/invented entity "${entity}".`,
      });
    }

    if (kind === 'companion-speech') {
      if (actor.controller === 'human' || actor.role === 'hero') {
        return err({
          code: 'FORBIDDEN',
          message: 'Model cannot speak for or control the human hero.',
        });
      }
      const text = typeof data['text'] === 'string' ? data['text'].trim() : '';
      if (!text) {
        return err({ code: 'INVALID_INPUT', message: 'companion-speech requires non-empty text.' });
      }
      companionSpeech = { actorId: actor.id, text };
    } else if (kind === 'advance-time') {
      const secs = Number(data['seconds'] ?? 0);
      if (!Number.isInteger(secs) || secs < 0 || secs > 3600) {
        return err({ code: 'INVALID_INPUT', message: 'advance-time seconds must be an integer 0..3600.' });
      }
      elapsedSecondsDelta += secs;
    } else if (kind === 'request-hero-roll') {
      if (actor.role !== 'hero') {
        return err({ code: 'FORBIDDEN', message: 'Physical roll requests apply only to the human hero.' });
      }
      const rollId = String(data['id'] ?? '');
      if (!isValidIdentifier(rollId)) {
        return err({ code: 'INVALID_INPUT', message: 'Invalid pending roll identifier.' });
      }
      pendingRoll = {
        id: rollId,
        actionLabel: String(data['actionLabel'] ?? 'Check'),
        dice: Array.isArray(data['dice']) ? (data['dice'] as number[]) : [20],
        terms: Array.isArray(data['terms']) ? (data['terms'] as BridgeReplyData['pendingRoll'] extends infer T ? T extends { terms: infer U } ? U : never : never) : [],
        target: Number(data['target'] ?? 10),
        targetLabel: String(data['targetLabel'] ?? 'DC 10'),
        stakes: String(data['stakes'] ?? 'Risk on failure.'),
      };
    }
  }

  const unresolved = p['unresolved'].filter((x): x is string => typeof x === 'string' && x.trim().length > 0);
  const nextPrompt = unresolved[0] ?? 'What do you do next?';

  const bridgeData: BridgeReplyData = {
    narration: publicLines.join(' '),
    ...(companionSpeech ? { companionSpeech } : {}),
    nextPrompt,
    ...(elapsedSecondsDelta > 0 ? { elapsedSecondsDelta } : {}),
    ...(pendingRoll ? { pendingRoll } : {}),
    sourceLabel: options.sourceLabel,
  };

  const command: CommandEnvelope = {
    id: options.commandId,
    expectedRevision: publicView.revision,
    type: 'apply-bridge-reply',
    data: bridgeData,
  };

  return ok({
    proposal: p as unknown as StructuredProposal,
    command,
  });
}
