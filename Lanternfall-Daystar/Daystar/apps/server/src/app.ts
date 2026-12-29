import { existsSync, readFileSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import {
  type DomainError,
  type EventRecord,
  type PublicCampaignView,
  isValidIdentifier,
  validateCommandEnvelope,
  validateCreateCampaign,
  validatePreviewRequest,
} from '@lanternfall/contracts';
import {
  createDaystarOpeningSnapshot,
  createSunkenLockhouseSnapshot,
  evaluateHypotheticalPreview,
} from '@lanternfall/domain';
import { buildBridgeExportPacket, detectPrivateLeak } from '@lanternfall/gm';
import {
  type CampaignRepository,
  DevicePairingRegistry,
  buildCapabilityReport,
  loadDaystarOpeningProfile,
} from '@lanternfall/adapters';
import {
  type TacticalBoard,
  calibrateTopDownImport,
  createBridgeAcceptanceScene,
  filterBoardForPlayer,
  findGroundRoute,
  paintFloorSurface,
  toggleBoardDoor,
  validateTacticalBoard,
} from '@lanternfall/maps';
import {
  type CharacterBuildDocument,
  commitCharacterDraft,
  computeDerivedCharacterStats,
  reconcilePortfolioReimport,
} from '@lanternfall/pf1';
import { buildCharacterWorkbenchDoc } from './workbench.js';
import { registerWorkspaceRoutes } from './workspace-routes.js';
import { registerAntigravityBridgeRoutes } from './antigravity-bridge.js';

export interface ServerOptions {
  readonly repo: CampaignRepository;
  readonly workspaceRoot: string;
  readonly staticDir?: string;
  readonly backupDir?: string;
  readonly bridgeDir?: string;
  readonly host?: string;
  readonly cloudEnabled?: boolean;
  readonly dailyLimitCents?: number;
  readonly monthlyLimitCents?: number;
  readonly localModelConfigured?: boolean;
  readonly pairingRegistry?: DevicePairingRegistry;
  readonly logger?: boolean;
}

interface SseSubscriber {
  readonly reply: FastifyReply;
}

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

function statusForError(error: DomainError): number {
  switch (error.code) {
    case 'INVALID_INPUT':
      return 400;
    case 'FORBIDDEN':
      return 403;
    case 'NOT_FOUND':
      return 404;
    case 'CONFLICT':
    case 'STALE_REVISION':
      return 409;
    case 'ILLEGAL_ACTION':
      return 422;
    case 'INTERNAL_ERROR':
      return 500;
  }
}

function isAllowedLoopbackOrigin(origin: string | undefined): boolean {
  if (!origin) return true;
  try {
    const parsed = new URL(origin);
    return parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost';
  } catch {
    return false;
  }
}

function assertNoPrivateLeak(publicPayload: unknown, repo: CampaignRepository, campaignId: string, branchId: string): void {
  const full = repo.getFullSnapshot(campaignId, branchId);
  if (!full.ok) return;
  const leaks = detectPrivateLeak(publicPayload, full.value.privateState);
  if (leaks.length > 0) {
    throw new Error(`Disclosure guard blocked private leak: ${leaks.join(', ')}`);
  }
}

export function buildServer(options: ServerOptions): FastifyInstance {
  const app = Fastify({ logger: options.logger ?? false });
  const repo = options.repo;
  const pairing = options.pairingRegistry ?? new DevicePairingRegistry();
  const subscribers = new Map<string, Set<SseSubscriber>>();
  const daystarAssets = loadDaystarOpeningProfile(options.workspaceRoot);

  function getOrInitBoard(campaignId: string, branchId: string): { current: TacticalBoard; undoStack: TacticalBoard[] } {
    const saved = repo.getWorkspaceState<{ current: TacticalBoard; undoStack: TacticalBoard[] }>(
      campaignId,
      branchId,
      'board',
    );
    if (saved) return saved;
    const initial = { current: createBridgeAcceptanceScene(), undoStack: [] };
    repo.saveWorkspaceState(campaignId, branchId, 'board', initial);
    return initial;
  }

  function persistBoard(campaignId: string, branchId: string, entry: { current: TacticalBoard; undoStack: TacticalBoard[] }): void {
    // Cap undo stack to 25 steps so SQLite state stays compact
    const trimmed = { current: entry.current, undoStack: entry.undoStack.slice(-25) };
    repo.saveWorkspaceState(campaignId, branchId, 'board', trimmed);
  }

  function branchKey(campaignId: string, branchId: string): string {
    return `${campaignId}:${branchId}`;
  }

  function broadcastEvents(campaignId: string, branchId: string, events: readonly EventRecord[], view: PublicCampaignView): void {
    const subs = subscribers.get(branchKey(campaignId, branchId));
    if (!subs || subs.size === 0) return;
    const payload = JSON.stringify({ revision: view.revision, events, view });
    for (const sub of subs) {
      try {
        sub.reply.raw.write(`event: update\ndata: ${payload}\n\n`);
      } catch {
        subs.delete(sub);
      }
    }
  }

  // Same-origin protection + optional device session token enforcement (Phase 10 · F02 LAN)
  app.addHook('onRequest', async (request: FastifyRequest, reply: FastifyReply) => {
    if (request.url.startsWith('/api/') && request.method !== 'GET' && request.method !== 'HEAD') {
      const origin = request.headers.origin;
      if (!isAllowedLoopbackOrigin(origin)) {
        return reply.code(403).send({
          error: { code: 'FORBIDDEN', message: 'Cross-origin state mutation is forbidden.' },
        });
      }
    }

    const deviceToken = request.headers['x-lanternfall-device-token'];
    if (typeof deviceToken === 'string' && deviceToken.length > 0 && request.url.startsWith('/api/v1/campaigns')) {
      const isMutation = request.method !== 'GET' && request.method !== 'HEAD';
      const auth = pairing.authorizeRequest(deviceToken, isMutation ? 'command' : 'view');
      if (!auth.ok) {
        return reply.code(403).send({ error: auth.error });
      }
    }
  });

  app.get('/api/v1/health', async () => ({ ok: true, service: 'lanternfall-server' }));

  app.post<{ Body: { role?: 'player-control' | 'display-only'; label?: string; ttlMs?: number } }>(
    '/api/v1/local/pairing',
    async (request, reply) => {
      const role = request.body?.role === 'player-control' ? 'player-control' : 'display-only';
      const label = typeof request.body?.label === 'string' ? request.body.label : role;
      const ttlMs = typeof request.body?.ttlMs === 'number' && request.body.ttlMs > 0 ? request.body.ttlMs : 120_000;
      const code = pairing.createPairingCode(role, label, ttlMs);
      return reply.code(201).send({ pairing: code });
    },
  );

  app.post<{ Body: { code?: string } }>('/api/v1/pairing/redeem', async (request, reply) => {
    const code = typeof request.body?.code === 'string' ? request.body.code : '';
    const res = pairing.redeemPairingCode(code);
    if (!res.ok) {
      return reply.code(403).send({ error: res.error });
    }
    return reply.send({ session: res.value });
  });

  app.get('/api/v1/local/devices', async () => ({ devices: pairing.listDevices() }));

  app.post<{ Params: { id: string } }>('/api/v1/local/devices/:id/revoke', async (request, reply) => {
    const res = pairing.revokeDevice(request.params.id);
    if (!res.ok) {
      return reply.code(statusForError(res.error)).send({ error: res.error });
    }
    return reply.send({ revoked: true, deviceId: res.value.deviceId });
  });

  app.get('/api/v1/local/capabilities', async () =>
    buildCapabilityReport({
      bindHost: options.host ?? '127.0.0.1',
      lanEnabled: false,
      cloudEnabled: options.cloudEnabled ?? false,
      dailyLimitCents: options.dailyLimitCents ?? 0,
      monthlyLimitCents: options.monthlyLimitCents ?? 0,
      localModelConfigured: options.localModelConfigured ?? false,
    }),
  );

  app.get('/api/v1/campaigns', async () => ({
    campaigns: repo.listCampaigns(),
  }));

  app.post('/api/v1/campaigns', async (request, reply) => {
    const validated = validateCreateCampaign(request.body);
    if (!validated.ok) {
      return reply.code(400).send({ error: validated.error });
    }
    const body = validated.value;
    const branchId = 'main';
    const campaignId =
      body.id ??
      (body.templateId === 'daystar-opening'
        ? 'daystar-opening'
        : `sample-${Date.now().toString(36)}`);

    if (!isValidIdentifier(campaignId)) {
      return reply.code(400).send({
        error: { code: 'INVALID_INPUT', message: 'Campaign ID must match ^[a-z][a-z0-9-]{0,47}$.' },
      });
    }

    let snapshot;
    if (body.templateId === 'daystar-opening') {
      if (!daystarAssets.ok) {
        return reply.code(500).send({ error: daystarAssets.error });
      }
      snapshot = createDaystarOpeningSnapshot({
        campaignId,
        branchId,
        ...(body.title ? { title: body.title } : {}),
        profile: daystarAssets.value.profile,
      });
    } else {
      snapshot = createSunkenLockhouseSnapshot({
        campaignId,
        branchId,
        ...(body.title ? { title: body.title } : {}),
        ...(body.heroName ? { heroName: body.heroName } : {}),
      });
    }

    const created = repo.createCampaign(snapshot);
    if (!created.ok) {
      return reply.code(statusForError(created.error)).send({ error: created.error });
    }

    assertNoPrivateLeak(created.value, repo, campaignId, branchId);
    return reply.code(201).send({
      campaignId,
      branchId,
      revision: created.value.revision,
      view: created.value,
    });
  });

  app.get<{ Params: { c: string; b: string }; Querystring: { revision?: string } }>(
    '/api/v1/campaigns/:c/:b/view',
    async (request, reply) => {
      const { c, b } = request.params;
      if (!isValidIdentifier(c) || !isValidIdentifier(b)) {
        return reply.code(400).send({ error: { code: 'INVALID_INPUT', message: 'Invalid campaign or branch ID.' } });
      }
      let rev: number | undefined;
      if (request.query.revision !== undefined) {
        rev = Number(request.query.revision);
        if (!Number.isInteger(rev) || rev < 0) {
          return reply.code(400).send({ error: { code: 'INVALID_INPUT', message: 'Revision must be a non-negative integer.' } });
        }
      }
      const view = repo.getPublicView(c, b, rev);
      if (!view.ok) {
        return reply.code(statusForError(view.error)).send({ error: view.error });
      }
      assertNoPrivateLeak(view.value, repo, c, b);
      return reply.send({ view: view.value });
    },
  );

  app.post<{ Params: { c: string; b: string } }>('/api/v1/campaigns/:c/:b/commands', async (request, reply) => {
    const { c, b } = request.params;
    if (!isValidIdentifier(c) || !isValidIdentifier(b)) {
      return reply.code(400).send({ error: { code: 'INVALID_INPUT', message: 'Invalid campaign or branch ID.' } });
    }
    const validated = validateCommandEnvelope(request.body);
    if (!validated.ok) {
      return reply.code(400).send({ error: validated.error });
    }

    const result = repo.executeCommand(c, b, validated.value);
    if (!result.ok) {
      return reply.code(statusForError(result.error)).send({ error: result.error });
    }

    assertNoPrivateLeak(result.value, repo, c, b);
    if (!result.value.duplicate) {
      broadcastEvents(c, b, result.value.events, result.value.view);
    }
    return reply.send(result.value);
  });

  app.post<{ Params: { c: string; b: string } }>('/api/v1/campaigns/:c/:b/preview', async (request, reply) => {
    const { c, b } = request.params;
    if (!isValidIdentifier(c) || !isValidIdentifier(b)) {
      return reply.code(400).send({ error: { code: 'INVALID_INPUT', message: 'Invalid campaign or branch ID.' } });
    }
    const validated = validatePreviewRequest(request.body);
    if (!validated.ok) {
      return reply.code(400).send({ error: validated.error });
    }
    const full = repo.getFullSnapshot(c, b);
    if (!full.ok) {
      return reply.code(statusForError(full.error)).send({ error: full.error });
    }
    const preview = evaluateHypotheticalPreview(full.value, validated.value);
    assertNoPrivateLeak(preview, repo, c, b);
    return reply.send(preview);
  });

  app.post<{ Params: { c: string; b: string }; Body: { playerIntent?: string } }>(
    '/api/v1/campaigns/:c/:b/bridge/export',
    async (request, reply) => {
      const { c, b } = request.params;
      if (!isValidIdentifier(c) || !isValidIdentifier(b)) {
        return reply.code(400).send({ error: { code: 'INVALID_INPUT', message: 'Invalid campaign or branch ID.' } });
      }
      const view = repo.getPublicView(c, b);
      if (!view.ok) {
        return reply.code(statusForError(view.error)).send({ error: view.error });
      }
      const intent = typeof request.body?.playerIntent === 'string' ? request.body.playerIntent : '';
      const packet = buildBridgeExportPacket(view.value, intent);
      assertNoPrivateLeak(packet, repo, c, b);
      return reply.send({ packet });
    },
  );

  app.get<{ Params: { c: string; b: string }; Querystring: { after?: string } }>(
    '/api/v1/campaigns/:c/:b/stream',
    async (request, reply) => {
      const { c, b } = request.params;
      if (!isValidIdentifier(c) || !isValidIdentifier(b)) {
        return reply.code(400).send({ error: { code: 'INVALID_INPUT', message: 'Invalid campaign or branch ID.' } });
      }
      const viewRes = repo.getPublicView(c, b);
      if (!viewRes.ok) {
        return reply.code(statusForError(viewRes.error)).send({ error: viewRes.error });
      }

      const afterSeq = request.query.after !== undefined ? Number(request.query.after) : viewRes.value.revision;
      if (!Number.isInteger(afterSeq) || afterSeq < 0) {
        return reply.code(400).send({ error: { code: 'INVALID_INPUT', message: 'Cursor must be a non-negative integer.' } });
      }

      reply.raw.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
      });

      const catchUp = repo.getPlayerEventsAfter(c, b, afterSeq);
      if (catchUp.ok && catchUp.value.length > 0) {
        reply.raw.write(`event: catchup\ndata: ${JSON.stringify({ revision: viewRes.value.revision, events: catchUp.value, view: viewRes.value })}\n\n`);
      } else {
        reply.raw.write(`event: ready\ndata: ${JSON.stringify({ revision: viewRes.value.revision })}\n\n`);
      }

      const key = branchKey(c, b);
      let set = subscribers.get(key);
      if (!set) {
        set = new Set();
        subscribers.set(key, set);
      }
      const sub: SseSubscriber = { reply };
      set.add(sub);

      const timer = setInterval(() => {
        try {
          reply.raw.write(': keepalive\n\n');
        } catch {
          clearInterval(timer);
          set?.delete(sub);
        }
      }, 20000);

      request.raw.on('close', () => {
        clearInterval(timer);
        set?.delete(sub);
      });

      return reply;
    },
  );

  app.get<{ Params: { c: string; b: string; id: string } }>(
    '/api/v1/campaigns/:c/:b/media/:id',
    async (request, reply) => {
      const { c, b, id } = request.params;
      if (!isValidIdentifier(c) || !isValidIdentifier(b) || !isValidIdentifier(id)) {
        return reply.code(400).send({ error: { code: 'INVALID_INPUT', message: 'Invalid media request.' } });
      }
      const viewRes = repo.getPublicView(c, b);
      if (!viewRes.ok) {
        return reply.code(statusForError(viewRes.error)).send({ error: viewRes.error });
      }
      if (!viewRes.value.mediaHandles[id]) {
        return reply.code(404).send({ error: { code: 'NOT_FOUND', message: 'Media handle not authorized for this campaign.' } });
      }
      const filePath = daystarAssets.ok ? daystarAssets.value.portraitFiles[id] : undefined;
      if (!filePath || !existsSync(filePath)) {
        return reply.code(404).send({ error: { code: 'NOT_FOUND', message: 'Sanitized media asset unavailable.' } });
      }
      const bytes = readFileSync(filePath);
      return reply
        .header('Content-Type', 'image/png')
        .header('Cache-Control', 'public, max-age=86400, immutable')
        .send(bytes);
    },
  );

  app.get<{ Params: { c: string } }>('/api/v1/campaigns/:c/branches', async (request, reply) => {
    const { c } = request.params;
    if (!isValidIdentifier(c)) {
      return reply.code(400).send({ error: { code: 'INVALID_INPUT', message: 'Invalid campaign ID.' } });
    }
    const res = repo.listBranches(c);
    if (!res.ok) {
      return reply.code(statusForError(res.error)).send({ error: res.error });
    }
    return reply.send({ branches: res.value });
  });

  app.post<{ Params: { c: string; b: string }; Body: { newBranchId?: string; forkSeq?: number } }>(
    '/api/v1/campaigns/:c/:b/branches',
    async (request, reply) => {
      const { c, b } = request.params;
      const newBranchId = request.body?.newBranchId;
      const forkSeq = request.body?.forkSeq;
      if (!isValidIdentifier(c) || !isValidIdentifier(b) || !isValidIdentifier(newBranchId)) {
        return reply.code(400).send({ error: { code: 'INVALID_INPUT', message: 'Invalid campaign or branch ID.' } });
      }
      if (forkSeq !== undefined && (!Number.isInteger(forkSeq) || forkSeq < 0)) {
        return reply.code(400).send({ error: { code: 'INVALID_INPUT', message: 'forkSeq must be a non-negative integer.' } });
      }
      const res = repo.createBranch(c, b, newBranchId, forkSeq);
      if (!res.ok) {
        return reply.code(statusForError(res.error)).send({ error: res.error });
      }
      assertNoPrivateLeak(res.value, repo, c, newBranchId);
      return reply.code(201).send({ branchId: newBranchId, revision: res.value.revision, view: res.value });
    },
  );

  // Phases 11-12: Isometric Tactical Board & Map Editor endpoints
  app.get<{ Params: { c: string; b: string }; Querystring: { mode?: string } }>(
    '/api/v1/campaigns/:c/:b/board',
    async (request, reply) => {
      const { c, b } = request.params;
      if (!isValidIdentifier(c) || !isValidIdentifier(b)) {
        return reply.code(400).send({ error: { code: 'INVALID_INPUT', message: 'Invalid campaign or branch ID.' } });
      }
      const viewRes = repo.getPublicView(c, b);
      if (!viewRes.ok) return reply.code(statusForError(viewRes.error)).send({ error: viewRes.error });

      const deviceToken = request.headers['x-lanternfall-device-token'];
      let forcePlayerOnly = false;
      if (typeof deviceToken === 'string' && deviceToken.length > 0) {
        const auth = pairing.authorizeRequest(deviceToken, 'view');
        if (!auth.ok) return reply.code(403).send({ error: auth.error });
        if (auth.value.role === 'display-only') forcePlayerOnly = true;
      }

      const mode = !forcePlayerOnly && request.query.mode === 'editor' ? 'editor' : 'player';
      const entry = getOrInitBoard(c, b);
      const visibleBoard = mode === 'editor' ? entry.current : filterBoardForPlayer(entry.current);
      return reply.send({
        mode,
        board: visibleBoard,
        validation: validateTacticalBoard(entry.current),
        canUndo: entry.undoStack.length > 0,
      });
    },
  );

  app.post<{
    Params: { c: string; b: string };
    Body: {
      op?: 'paint-cell' | 'toggle-door' | 'undo' | 'reset' | 'calibrate';
      floorId?: 'L0' | 'L1';
      x?: number;
      y?: number;
      fromSurfaceId?: string;
      toSurfaceId?: string;
      spanPixels?: number;
      spanFeet?: number;
      rawLabels?: Array<{ text: string; gmOnly: boolean }>;
    };
  }>('/api/v1/campaigns/:c/:b/board/edit', async (request, reply) => {
    const { c, b } = request.params;
    if (!isValidIdentifier(c) || !isValidIdentifier(b)) {
      return reply.code(400).send({ error: { code: 'INVALID_INPUT', message: 'Invalid campaign or branch ID.' } });
    }
    const viewRes = repo.getPublicView(c, b);
    if (!viewRes.ok) return reply.code(statusForError(viewRes.error)).send({ error: viewRes.error });

    const entry = getOrInitBoard(c, b);
    const body = request.body ?? {};
    if (body.op === 'calibrate') {
      const spanPixels = Number(body.spanPixels ?? 900);
      const spanFeet = Number(body.spanFeet ?? 90);
      if (!Number.isFinite(spanPixels) || !Number.isFinite(spanFeet) || spanPixels <= 0 || spanFeet <= 0) {
        return reply.code(400).send({ error: { code: 'INVALID_INPUT', message: 'Positive spanPixels and spanFeet required.' } });
      }
      const cal = calibrateTopDownImport({
        spanPixels,
        spanFeet,
        rawLabels: Array.isArray(body.rawLabels) ? body.rawLabels : [],
      });
      return reply.send({ calibration: cal });
    }

    if (body.op === 'undo') {
      const prev = entry.undoStack.pop();
      if (prev) entry.current = prev;
    } else if (body.op === 'reset') {
      entry.undoStack.push(entry.current);
      entry.current = createBridgeAcceptanceScene();
    } else if (body.op === 'paint-cell') {
      const floorId = body.floorId === 'L1' ? 'L1' : 'L0';
      const x = Number(body.x);
      const y = Number(body.y);
      if (!Number.isInteger(x) || !Number.isInteger(y) || x < -10 || x > 20 || y < -10 || y > 20) {
        return reply.code(400).send({ error: { code: 'INVALID_INPUT', message: 'Grid coordinates out of bounds.' } });
      }
      entry.undoStack.push(entry.current);
      entry.current = paintFloorSurface(entry.current, { floorId, x, y, revealed: true });
    } else if (body.op === 'toggle-door') {
      if (!body.fromSurfaceId || !body.toSurfaceId) {
        return reply.code(400).send({ error: { code: 'INVALID_INPUT', message: 'Door endpoints required.' } });
      }
      entry.undoStack.push(entry.current);
      entry.current = toggleBoardDoor(entry.current, body.fromSurfaceId, body.toSurfaceId);
    } else {
      return reply.code(400).send({ error: { code: 'INVALID_INPUT', message: 'Unknown board edit operation.' } });
    }

    persistBoard(c, b, entry);

    return reply.send({
      board: entry.current,
      validation: validateTacticalBoard(entry.current),
      canUndo: entry.undoStack.length > 0,
    });
  });

  app.post<{ Params: { c: string; b: string }; Body: { tokenId?: string; targetSurfaceId?: string } }>(
    '/api/v1/campaigns/:c/:b/board/move',
    async (request, reply) => {
      const { c, b } = request.params;
      if (!isValidIdentifier(c) || !isValidIdentifier(b)) {
        return reply.code(400).send({ error: { code: 'INVALID_INPUT', message: 'Invalid campaign or branch ID.' } });
      }
      const viewRes = repo.getPublicView(c, b);
      if (!viewRes.ok) return reply.code(statusForError(viewRes.error)).send({ error: viewRes.error });

      const tokenId = request.body?.tokenId;
      const targetSurfaceId = request.body?.targetSurfaceId;
      if (!tokenId || !targetSurfaceId) {
        return reply.code(400).send({ error: { code: 'INVALID_INPUT', message: 'tokenId and targetSurfaceId required.' } });
      }
      const entry = getOrInitBoard(c, b);
      const token = entry.current.tokens.find((t) => t.id === tokenId);
      if (!token) {
        return reply.code(404).send({ error: { code: 'NOT_FOUND', message: `Token "${tokenId}" not found.` } });
      }
      const route = findGroundRoute(entry.current, token.surfaceId, targetSurfaceId);
      if (!route) {
        return reply.code(422).send({
          error: {
            code: 'ILLEGAL_ACTION',
            message: `No legal ground route from "${token.surfaceId}" to "${targetSurfaceId}" (check stairs or closed doors).`,
          },
        });
      }
      entry.undoStack.push(entry.current);
      entry.current = {
        ...entry.current,
        tokens: entry.current.tokens.map((t) => (t.id === tokenId ? { ...t, surfaceId: targetSurfaceId } : t)),
      };
      persistBoard(c, b, entry);
      return reply.send({
        route,
        board: filterBoardForPlayer(entry.current),
      });
    },
  );

  // Phase 06: Character Workbench & Advancement Draft endpoints
  app.get<{ Params: { c: string; b: string; actorId: string } }>(
    '/api/v1/campaigns/:c/:b/characters/:actorId/workbench',
    async (request, reply) => {
      const { c, b, actorId } = request.params;
      if (!isValidIdentifier(c) || !isValidIdentifier(b) || !isValidIdentifier(actorId)) {
        return reply.code(400).send({ error: { code: 'INVALID_INPUT', message: 'Invalid identifier.' } });
      }
      const viewRes = repo.getPublicView(c, b);
      if (!viewRes.ok) return reply.code(statusForError(viewRes.error)).send({ error: viewRes.error });
      const actor = viewRes.value.party.find((a) => a.id === actorId);
      if (!actor) return reply.code(404).send({ error: { code: 'NOT_FOUND', message: `Actor "${actorId}" not found.` } });

      const savedDocs = repo.getWorkspaceState<Record<string, CharacterBuildDocument>>(c, b, 'char-docs') ?? {};
      const doc = savedDocs[actorId] ?? buildCharacterWorkbenchDoc(actor);
      return reply.send({
        document: doc,
        derived: computeDerivedCharacterStats(doc),
        enabledPacks: ['core-pf1', 'unchained-rogue', 'portfolio-grants', 'bellwater-campaign'],
      });
    },
  );

  app.post<{
    Params: { c: string; b: string; actorId: string };
    Body: { draft?: CharacterBuildDocument; enabledPacks?: string[] };
  }>('/api/v1/campaigns/:c/:b/characters/:actorId/draft/validate', async (request, reply) => {
    const { c, b, actorId } = request.params;
    const viewRes = repo.getPublicView(c, b);
    if (!viewRes.ok) return reply.code(statusForError(viewRes.error)).send({ error: viewRes.error });
    const actor = viewRes.value.party.find((a) => a.id === actorId);
    if (!actor) return reply.code(404).send({ error: { code: 'NOT_FOUND', message: `Actor "${actorId}" not found.` } });
    if (!request.body?.draft) {
      return reply.code(400).send({ error: { code: 'INVALID_INPUT', message: 'Draft document required.' } });
    }
    const live = buildCharacterWorkbenchDoc(actor);
    const enabledPacks = request.body.enabledPacks ?? ['core-pf1', 'unchained-rogue', 'portfolio-grants', 'bellwater-campaign'];
    const result = commitCharacterDraft(live, request.body.draft, enabledPacks);
    if (!result.ok) {
      return reply.code(422).send({
        valid: false,
        error: result.error,
        liveDerived: computeDerivedCharacterStats(live),
      });
    }
    return reply.send({
      valid: true,
      draftDerived: computeDerivedCharacterStats(result.value),
      liveDerived: computeDerivedCharacterStats(live),
    });
  });

  app.post<{
    Params: { c: string; b: string; actorId: string };
    Body: { incomingExport?: CharacterBuildDocument };
  }>('/api/v1/campaigns/:c/:b/characters/:actorId/reimport', async (request, reply) => {
    const { c, b, actorId } = request.params;
    const viewRes = repo.getPublicView(c, b);
    if (!viewRes.ok) return reply.code(statusForError(viewRes.error)).send({ error: viewRes.error });
    const actor = viewRes.value.party.find((a) => a.id === actorId);
    if (!actor) return reply.code(404).send({ error: { code: 'NOT_FOUND', message: `Actor "${actorId}" not found.` } });
    if (!request.body?.incomingExport) {
      return reply.code(400).send({ error: { code: 'INVALID_INPUT', message: 'incomingExport required.' } });
    }
    const live = buildCharacterWorkbenchDoc(actor);
    const diff = reconcilePortfolioReimport(live, request.body.incomingExport);
    return reply.send({
      diff,
      mergedDerived: computeDerivedCharacterStats(diff.merged),
    });
  });

  registerWorkspaceRoutes(app, {
    repo,
    backupDir: options.backupDir ?? resolve(options.workspaceRoot, 'local', 'backups'),
  });

  registerAntigravityBridgeRoutes(app, {
    repo,
    bridgeDir: options.bridgeDir ?? resolve(options.workspaceRoot, 'local', 'bridge'),
    onCommitted: (c, b, events, view) => {
      broadcastEvents(c, b, events as readonly EventRecord[], view as PublicCampaignView);
    },
  });

  // Serve built static frontend on the same origin when staticDir is configured
  if (options.staticDir && existsSync(options.staticDir)) {
    const rootStatic = resolve(options.staticDir);
    app.get('/*', async (request, reply) => {
      const urlPath = (request.url.split('?')[0] || '/').replace(/^\/+/, '');
      if (urlPath.startsWith('api/')) {
        return reply.code(404).send({ error: { code: 'NOT_FOUND', message: 'API route not found.' } });
      }
      const candidate = resolve(rootStatic, urlPath || 'index.html');
      if (!candidate.startsWith(rootStatic)) {
        return reply.code(403).send({ error: { code: 'FORBIDDEN', message: 'Path traversal forbidden.' } });
      }
      const fileToServe = existsSync(candidate) && extname(candidate) ? candidate : join(rootStatic, 'index.html');
      if (!existsSync(fileToServe)) {
        return reply.code(404).send('Web UI not built yet. Run npm run build.');
      }
      const ext = extname(fileToServe);
      return reply.header('Content-Type', MIME_TYPES[ext] ?? 'application/octet-stream').send(readFileSync(fileToServe));
    });
  }

  return app;
}
