import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { FastifyInstance } from 'fastify';
import {
  type BridgeReplyData,
  type CommandEnvelope,
  isValidIdentifier,
  validateCommandEnvelope,
} from '@lanternfall/contracts';
import type { CampaignRepository } from '@lanternfall/adapters';
import { buildBridgeExportPacket, detectPrivateLeak } from '@lanternfall/gm';

/**
 * Extracts a JSON object from either plain JSON or a Markdown ```json ... ``` block
 * pasted directly from an Antigravity conversation.
 */
export function extractJsonFromAntigravityText(rawText: string): { ok: true; data: BridgeReplyData } | { ok: false; error: string } {
  const trimmed = rawText.trim();
  if (!trimmed) return { ok: false, error: 'Reply text is empty.' };

  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced?.[1]?.trim() || trimmed;

  try {
    const parsed = JSON.parse(candidate) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, error: 'Antigravity reply must be a JSON object.' };
    }
    return { ok: true, data: parsed as BridgeReplyData };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? `Could not parse JSON from reply: ${err.message}` : 'Invalid JSON in reply.',
    };
  }
}

export function formatAntigravityPromptText(packet: ReturnType<typeof buildBridgeExportPacket>, inboxRelativePath: string): string {
  return [
    `ANTIGRAVITY GM TURN · Campaign "${packet.campaignId}" (${packet.branchId} @ rev ${packet.baseRevision})`,
    `Scene: ${packet.sceneTitle} (elapsed ${packet.elapsedSeconds}s)`,
    `Player intent: ${packet.playerIntent}`,
    '',
    'Player-safe context packet (zero GM secrets included):',
    '```json',
    JSON.stringify(packet, null, 2),
    '```',
    '',
    `Respond in character as GM (and companions when relevant). Return a single \`\`\`json block (or write it directly to ${inboxRelativePath}) with:`,
    '```json',
    JSON.stringify(
      {
        narration: 'Your diegetic GM narration here.',
        nextPrompt: 'Clear open prompt for the hero.',
        elapsedSecondsDelta: 6,
        sourceLabel: 'antigravity-gm',
      },
      null,
      2,
    ),
    '```',
  ].join('\n');
}

export function registerAntigravityBridgeRoutes(
  app: FastifyInstance,
  options: {
    readonly repo: CampaignRepository;
    readonly bridgeDir: string;
    readonly onCommitted?: (campaignId: string, branchId: string, events: readonly unknown[], view: unknown) => void;
  },
): void {
  const { repo, bridgeDir } = options;

  function ensureBridgeDir(): string {
    const resolved = resolve(bridgeDir);
    mkdirSync(resolved, { recursive: true });
    return resolved;
  }

  /**
   * Writes a strictly player-safe outbox file in local/bridge/ AND returns a ready-to-paste
   * Antigravity prompt string so the user can either paste or simply tell Antigravity to read the outbox.
   */
  app.post<{ Params: { c: string; b: string }; Body: { playerIntent?: string } }>(
    '/api/v1/campaigns/:c/:b/bridge/dispatch',
    async (request, reply) => {
      const { c, b } = request.params;
      if (!isValidIdentifier(c) || !isValidIdentifier(b)) {
        return reply.code(400).send({ error: { code: 'INVALID_INPUT', message: 'Invalid campaign or branch ID.' } });
      }
      const full = repo.getFullSnapshot(c, b);
      if (!full.ok) return reply.code(404).send({ error: full.error });

      const intent = typeof request.body?.playerIntent === 'string' ? request.body.playerIntent : '';
      const packet = buildBridgeExportPacket(full.value.publicView, intent);

      // Disclosure guard: ensure zero private truths ever touch outbox
      const leaks = detectPrivateLeak(packet, full.value.privateState);
      if (leaks.length > 0) {
        return reply.code(500).send({ error: { code: 'INTERNAL_ERROR', message: `Blocked private leak: ${leaks.join(', ')}` } });
      }

      const dir = ensureBridgeDir();
      const outboxFile = join(dir, `outbox-${c}-${b}.json`);
      const inboxRel = `local/bridge/inbox-${c}-${b}.json`;
      writeFileSync(outboxFile, JSON.stringify(packet, null, 2), 'utf-8');

      const promptText = formatAntigravityPromptText(packet, inboxRel);
      return reply.send({
        packet,
        promptText,
        outboxPath: `local/bridge/outbox-${c}-${b}.json`,
        inboxPath: inboxRel,
      });
    },
  );

  /**
   * Parses pasted raw text (plain JSON or ```json fenced block from Antigravity chat),
   * validates schema + private leak guard, and commits via apply-bridge-reply.
   */
  app.post<{ Params: { c: string; b: string }; Body: { rawText?: string; commandId?: string; expectedRevision?: number } }>(
    '/api/v1/campaigns/:c/:b/bridge/apply-text',
    async (request, reply) => {
      const { c, b } = request.params;
      if (!isValidIdentifier(c) || !isValidIdentifier(b)) {
        return reply.code(400).send({ error: { code: 'INVALID_INPUT', message: 'Invalid campaign or branch ID.' } });
      }
      const full = repo.getFullSnapshot(c, b);
      if (!full.ok) return reply.code(404).send({ error: full.error });

      const extracted = extractJsonFromAntigravityText(String(request.body?.rawText ?? ''));
      if (!extracted.ok) {
        return reply.code(400).send({ error: { code: 'INVALID_INPUT', message: extracted.error } });
      }

      const leaks = detectPrivateLeak(extracted.data, full.value.privateState);
      if (leaks.length > 0) {
        return reply.code(403).send({
          error: { code: 'FORBIDDEN', message: `Disclosure guard blocked private phrase in bridge reply: ${leaks.join(', ')}` },
        });
      }

      const cmdId =
        request.body?.commandId && isValidIdentifier(request.body.commandId)
          ? request.body.commandId
          : `agy-${full.value.publicView.revision}-${Date.now().toString(36)}`.slice(0, 48);
      const expectedRevision =
        typeof request.body?.expectedRevision === 'number'
          ? request.body.expectedRevision
          : full.value.publicView.revision;

      const envelope: CommandEnvelope = {
        id: cmdId,
        expectedRevision,
        type: 'apply-bridge-reply',
        data: {
          ...extracted.data,
          sourceLabel: extracted.data.sourceLabel ?? 'antigravity-gm',
        },
      };

      const valid = validateCommandEnvelope(envelope);
      if (!valid.ok) return reply.code(400).send({ error: valid.error });

      const res = repo.executeCommand(c, b, valid.value);
      if (!res.ok) return reply.code(res.error.code === 'STALE_REVISION' ? 409 : 422).send({ error: res.error });

      if (!res.value.duplicate && options.onCommitted) {
        options.onCommitted(c, b, res.value.events, res.value.view);
      }
      return reply.send(res.value);
    },
  );

  /**
   * Polls local/bridge/inbox-<c>-<b>.json written by Antigravity.
   * If present, validates, commits idempotently, removes consumed inbox file, and broadcasts SSE update.
   */
  app.post<{ Params: { c: string; b: string } }>(
    '/api/v1/campaigns/:c/:b/bridge/consume-inbox',
    async (request, reply) => {
      const { c, b } = request.params;
      if (!isValidIdentifier(c) || !isValidIdentifier(b)) {
        return reply.code(400).send({ error: { code: 'INVALID_INPUT', message: 'Invalid campaign or branch ID.' } });
      }
      const dir = ensureBridgeDir();
      const inboxFile = join(dir, `inbox-${c}-${b}.json`);
      if (!existsSync(inboxFile)) {
        return reply.send({ found: false });
      }

      const full = repo.getFullSnapshot(c, b);
      if (!full.ok) return reply.code(404).send({ error: full.error });

      const rawText = readFileSync(inboxFile, 'utf-8');
      const extracted = extractJsonFromAntigravityText(rawText);
      if (!extracted.ok) {
        return reply.code(400).send({ error: { code: 'INVALID_INPUT', message: extracted.error } });
      }

      const leaks = detectPrivateLeak(extracted.data, full.value.privateState);
      if (leaks.length > 0) {
        return reply.code(403).send({
          error: { code: 'FORBIDDEN', message: `Blocked private leak in inbox file: ${leaks.join(', ')}` },
        });
      }

      const envelope: CommandEnvelope = {
        id: `agy-inbox-${full.value.publicView.revision}-${Date.now().toString(36)}`.slice(0, 48),
        expectedRevision: full.value.publicView.revision,
        type: 'apply-bridge-reply',
        data: {
          ...extracted.data,
          sourceLabel: extracted.data.sourceLabel ?? 'antigravity-inbox-bridge',
        },
      };

      const valid = validateCommandEnvelope(envelope);
      if (!valid.ok) return reply.code(400).send({ error: valid.error });

      const res = repo.executeCommand(c, b, valid.value);
      if (!res.ok) return reply.code(422).send({ error: res.error });

      // Remove consumed inbox file only AFTER SQLite commit succeeded
      try {
        unlinkSync(inboxFile);
      } catch {
        // already removed
      }

      if (!res.value.duplicate && options.onCommitted) {
        options.onCommitted(c, b, res.value.events, res.value.view);
      }
      return reply.send({ found: true, ...res.value });
    },
  );
}
