import type {
  BridgeExportPacket,
  CapabilityReport,
  CampaignSummary,
  CommandEnvelope,
  CommandResponse,
  CreateCampaignRequest,
  CreateCampaignResponse,
  PreviewResponse,
  PublicCampaignView,
} from '@lanternfall/contracts';
import type { BoardValidationReport, TacticalBoard } from '@lanternfall/maps';

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly currentRevision: number | undefined;

  constructor(status: number, code: string, message: string, currentRevision?: number) {
    super(message);
    this.status = status;
    this.code = code;
    this.currentRevision = currentRevision;
  }
}

let activeDeviceToken: string | null = null;

export function setActiveDeviceToken(token: string | null): void {
  activeDeviceToken = token;
}

export function getActiveDeviceToken(): string | null {
  return activeDeviceToken;
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(init?.headers as Record<string, string> | undefined),
  };
  if (activeDeviceToken) {
    headers['x-lanternfall-device-token'] = activeDeviceToken;
  }
  const res = await fetch(url, {
    ...init,
    headers,
  });
  const body = (await res.json().catch(() => ({}))) as {
    error?: { code?: string; message?: string; currentRevision?: number };
  };
  if (!res.ok) {
    throw new ApiError(
      res.status,
      body.error?.code ?? 'HTTP_ERROR',
      body.error?.message ?? `Request failed (${res.status})`,
      body.error?.currentRevision,
    );
  }
  return body as T;
}

export function listCampaigns(): Promise<{ campaigns: CampaignSummary[] }> {
  return requestJson('/api/v1/campaigns');
}

export function getCapabilities(): Promise<CapabilityReport> {
  return requestJson('/api/v1/local/capabilities');
}

export function createCampaign(req: CreateCampaignRequest): Promise<CreateCampaignResponse> {
  return requestJson('/api/v1/campaigns', {
    method: 'POST',
    body: JSON.stringify(req),
  });
}

export function fetchView(campaignId: string, branchId: string): Promise<{ view: PublicCampaignView }> {
  return requestJson(`/api/v1/campaigns/${encodeURIComponent(campaignId)}/${encodeURIComponent(branchId)}/view`);
}

export function sendCommand(
  campaignId: string,
  branchId: string,
  envelope: CommandEnvelope,
): Promise<CommandResponse> {
  return requestJson(`/api/v1/campaigns/${encodeURIComponent(campaignId)}/${encodeURIComponent(branchId)}/commands`, {
    method: 'POST',
    body: JSON.stringify(envelope),
  });
}

export function requestPreview(
  campaignId: string,
  branchId: string,
  question: string,
): Promise<PreviewResponse> {
  return requestJson(`/api/v1/campaigns/${encodeURIComponent(campaignId)}/${encodeURIComponent(branchId)}/preview`, {
    method: 'POST',
    body: JSON.stringify({ kind: 'hypothetical', question }),
  });
}

export function exportBridgePacket(
  campaignId: string,
  branchId: string,
  playerIntent: string,
): Promise<{ packet: BridgeExportPacket }> {
  return requestJson(`/api/v1/campaigns/${encodeURIComponent(campaignId)}/${encodeURIComponent(branchId)}/bridge/export`, {
    method: 'POST',
    body: JSON.stringify({ playerIntent }),
  });
}

export function dispatchAntigravityBridgeApi(
  campaignId: string,
  branchId: string,
  playerIntent: string,
): Promise<{ packet: BridgeExportPacket; promptText: string; outboxPath: string; inboxPath: string }> {
  return requestJson(`/api/v1/campaigns/${encodeURIComponent(campaignId)}/${encodeURIComponent(branchId)}/bridge/dispatch`, {
    method: 'POST',
    body: JSON.stringify({ playerIntent }),
  });
}

export function applyAntigravityTextApi(
  campaignId: string,
  branchId: string,
  rawText: string,
  expectedRevision: number,
): Promise<CommandResponse> {
  return requestJson(`/api/v1/campaigns/${encodeURIComponent(campaignId)}/${encodeURIComponent(branchId)}/bridge/apply-text`, {
    method: 'POST',
    body: JSON.stringify({ rawText, expectedRevision }),
  });
}

export function consumeAntigravityInboxApi(
  campaignId: string,
  branchId: string,
): Promise<{ found: boolean; view?: PublicCampaignView; revision?: number }> {
  return requestJson(`/api/v1/campaigns/${encodeURIComponent(campaignId)}/${encodeURIComponent(branchId)}/bridge/consume-inbox`, {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

export function listBranches(
  campaignId: string,
): Promise<{ branches: Array<{ id: string; head: number; parent: string | null; forkSeq: number | null }> }> {
  return requestJson(`/api/v1/campaigns/${encodeURIComponent(campaignId)}/branches`);
}

export function createBranch(
  campaignId: string,
  sourceBranchId: string,
  newBranchId: string,
  forkSeq?: number,
): Promise<{ branchId: string; revision: number; view: PublicCampaignView }> {
  return requestJson(
    `/api/v1/campaigns/${encodeURIComponent(campaignId)}/${encodeURIComponent(sourceBranchId)}/branches`,
    {
      method: 'POST',
      body: JSON.stringify(forkSeq !== undefined ? { newBranchId, forkSeq } : { newBranchId }),
    },
  );
}

// Phases 11-12: Tactical Board & Map Editor API
export function fetchBoard(
  campaignId: string,
  branchId: string,
  mode: 'player' | 'editor',
): Promise<{ mode: 'player' | 'editor'; board: TacticalBoard; validation: BoardValidationReport; canUndo: boolean }> {
  return requestJson(
    `/api/v1/campaigns/${encodeURIComponent(campaignId)}/${encodeURIComponent(branchId)}/board?mode=${mode}`,
  );
}

export function editBoard(
  campaignId: string,
  branchId: string,
  payload: Record<string, unknown>,
): Promise<{
  board?: TacticalBoard;
  validation?: BoardValidationReport;
  canUndo?: boolean;
  calibration?: { pixelsPerSquare: number; squaresInSpan: number; playerSafeLabels: string[] };
}> {
  return requestJson(
    `/api/v1/campaigns/${encodeURIComponent(campaignId)}/${encodeURIComponent(branchId)}/board/edit`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
  );
}

export function moveBoardToken(
  campaignId: string,
  branchId: string,
  tokenId: string,
  targetSurfaceId: string,
): Promise<{ route: string[]; board: TacticalBoard }> {
  return requestJson(
    `/api/v1/campaigns/${encodeURIComponent(campaignId)}/${encodeURIComponent(branchId)}/board/move`,
    {
      method: 'POST',
      body: JSON.stringify({ tokenId, targetSurfaceId }),
    },
  );
}

// Phase 06: Character Workbench API
export interface WorkbenchDoc {
  schemaVersion: 1;
  id: string;
  name: string;
  role: 'hero' | 'ally';
  controller: 'human' | 'AI';
  level: number;
  xp: number;
  className: string;
  baseScores: Record<'Strength' | 'Dexterity' | 'Constitution' | 'Intelligence' | 'Wisdom' | 'Charisma', number>;
  baseBab: number;
  baseSaves: { Fort: number; Ref: number; Will: number };
  baseMaxHp: number;
  currentHp: number;
  choices: Array<{
    id: string;
    kind: string;
    label: string;
    packId: string;
    atLevel: number;
    prerequisites?: string[];
  }>;
  equipment: Array<{
    id: string;
    name: string;
    slot: string;
    equipped: boolean;
    massHundredthsLb: number;
  }>;
  temporaryEffects: Array<{
    id: string;
    label: string;
    expired: boolean;
  }>;
  approvedOverrides: string[];
}

export interface DerivedStats {
  id: string;
  level: number;
  ac: number;
  touchAc: number;
  flatFootedAc: number;
  saves: { Fort: number; Ref: number; Will: number };
  attackBonus: number;
  carriedLoadHundredthsLb: number;
  appliedChoiceCount: number;
  activeEffectCount: number;
}

export function fetchCharacterWorkbench(
  campaignId: string,
  branchId: string,
  actorId: string,
): Promise<{ document: WorkbenchDoc; derived: DerivedStats; enabledPacks: string[] }> {
  return requestJson(
    `/api/v1/campaigns/${encodeURIComponent(campaignId)}/${encodeURIComponent(branchId)}/characters/${encodeURIComponent(actorId)}/workbench`,
  );
}

export function validateCharacterDraftApi(
  campaignId: string,
  branchId: string,
  actorId: string,
  draft: WorkbenchDoc,
  enabledPacks: string[],
): Promise<{ valid: boolean; draftDerived?: DerivedStats; liveDerived: DerivedStats }> {
  return requestJson(
    `/api/v1/campaigns/${encodeURIComponent(campaignId)}/${encodeURIComponent(branchId)}/characters/${encodeURIComponent(actorId)}/draft/validate`,
    {
      method: 'POST',
      body: JSON.stringify({ draft, enabledPacks }),
    },
  );
}

export function reimportCharacterApi(
  campaignId: string,
  branchId: string,
  actorId: string,
  incomingExport: WorkbenchDoc,
): Promise<{
  diff: {
    preservedOverrides: string[];
    preservedCurrentHp: number;
    addedChoiceIds: string[];
    skippedDuplicateChoiceIds: string[];
  };
  mergedDerived: DerivedStats;
}> {
  return requestJson(
    `/api/v1/campaigns/${encodeURIComponent(campaignId)}/${encodeURIComponent(branchId)}/characters/${encodeURIComponent(actorId)}/reimport`,
    {
      method: 'POST',
      body: JSON.stringify({ incomingExport }),
    },
  );
}

// Phase 10: LAN Pairing API
export function createPairingCodeApi(
  role: 'player-control' | 'display-only',
  label: string,
): Promise<{ pairing: { code: string; role: string; label: string; expiresAtMs: number } }> {
  return requestJson('/api/v1/local/pairing', {
    method: 'POST',
    body: JSON.stringify({ role, label }),
  });
}

export function redeemPairingCodeApi(
  code: string,
): Promise<{ session: { token: string; deviceId: string; role: string; label: string; expiresAtMs: number } }> {
  return requestJson('/api/v1/pairing/redeem', {
    method: 'POST',
    body: JSON.stringify({ code }),
  });
}

export function listDevicesApi(): Promise<{
  devices: Array<{ deviceId: string; role: string; label: string; revoked: boolean; expiresAtMs: number }>;
}> {
  return requestJson('/api/v1/local/devices');
}

export function revokeDeviceApi(deviceId: string): Promise<{ revoked: boolean; deviceId: string }> {
  return requestJson(`/api/v1/local/devices/${encodeURIComponent(deviceId)}/revoke`, {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

// Phase 09: Combat & Stunts API
export interface CombatBundleDto {
  combat: {
    encounterId: string;
    objectiveKey: string;
    active: boolean;
    round: number;
    elapsedCombatSeconds: number;
    activeTurnIndex: number;
    turnOrder: string[];
    combatants: Record<
      string,
      {
        id: string;
        name: string;
        team: string;
        hp: number;
        maxHp: number;
        initiativeTotal: number;
        effects: Array<{ id: string; label: string; expired: boolean }>;
      }
    >;
    expiredEffectLog: Array<{ effectId: string; expiredOnRound: number; actorId: string }>;
    resolution?: string;
  } | null;
  receipts: string[];
  precedents: Array<{ id: string; summary: string; ruleCitation: string; acceptedScope: string }>;
}

export function fetchCombatApi(c: string, b: string): Promise<CombatBundleDto> {
  return requestJson(`/api/v1/campaigns/${encodeURIComponent(c)}/${encodeURIComponent(b)}/combat`);
}

export function startCombatApi(c: string, b: string, objectiveKey?: string): Promise<CombatBundleDto> {
  return requestJson(`/api/v1/campaigns/${encodeURIComponent(c)}/${encodeURIComponent(b)}/combat/start`, {
    method: 'POST',
    body: JSON.stringify(objectiveKey ? { objectiveKey } : {}),
  });
}

export function nextCombatTurnApi(c: string, b: string): Promise<CombatBundleDto> {
  return requestJson(`/api/v1/campaigns/${encodeURIComponent(c)}/${encodeURIComponent(b)}/combat/next-turn`, {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

export function combatAttackApi(
  c: string,
  b: string,
  body: { attackFace: number; damageFace: number; powerAttack: boolean; flanking: boolean; targetDr: number; targetAc: number },
): Promise<CombatBundleDto> {
  return requestJson(`/api/v1/campaigns/${encodeURIComponent(c)}/${encodeURIComponent(b)}/combat/attack`, {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export function resolveCombatApi(
  c: string,
  b: string,
  resolution: 'victory-combat' | 'victory-nonviolent' | 'retreat',
): Promise<CombatBundleDto & { xpNote: string }> {
  return requestJson(`/api/v1/campaigns/${encodeURIComponent(c)}/${encodeURIComponent(b)}/combat/resolve`, {
    method: 'POST',
    body: JSON.stringify({ resolution }),
  });
}

export function recordStuntApi(
  c: string,
  b: string,
  body: { title: string; checkLabel: string; targetDc: number },
): Promise<{ precedents: CombatBundleDto['precedents'] }> {
  return requestJson(`/api/v1/campaigns/${encodeURIComponent(c)}/${encodeURIComponent(b)}/combat/stunt`, {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

// Phases 07-08: Economy, Light, XP & Story API
export interface LedgerDto {
  economy: {
    treasuryCp: number;
    netWealthCp: number;
    lots: Array<{ id: string; name: string; owner: string; valueCp: number; sold: boolean }>;
  };
  light: { id: string; label: string; remainingSeconds: number; reserveFlasks: number };
  rewards: {
    claimedObjectiveKeys: string[];
    claimedBonusKeys: string[];
    totalPartyXpPool: number;
    awards: Array<{ key: string; kind: string; amountXp: number; method: string }>;
  };
  difficulty: { death: string; tactics: string; balance: string };
  story: {
    npcs: Array<{ id: string; name: string; tier: string; voiceId: string; locationId: string; publicNotes: string[] }>;
    clues: Array<{ id: string; summary: string; opportunityLocation: string }>;
    clocks: Array<{ id: string; label: string; progress: number; max: number }>;
    immutableTruthCount: number;
  };
}

export function fetchLedgerApi(c: string, b: string): Promise<LedgerDto> {
  return requestJson(`/api/v1/campaigns/${encodeURIComponent(c)}/${encodeURIComponent(b)}/ledger`);
}

export function sellLotApi(c: string, b: string, lotId: string): Promise<LedgerDto> {
  return requestJson(`/api/v1/campaigns/${encodeURIComponent(c)}/${encodeURIComponent(b)}/ledger/sell`, {
    method: 'POST',
    body: JSON.stringify({ lotId }),
  });
}

export function lightSearchApi(
  c: string,
  b: string,
  minutes: number,
): Promise<{ outcome: { completed: boolean; elapsedSeconds: number; stoppedReason?: string }; ledger: LedgerDto }> {
  return requestJson(`/api/v1/campaigns/${encodeURIComponent(c)}/${encodeURIComponent(b)}/ledger/light-search`, {
    method: 'POST',
    body: JSON.stringify({ minutes }),
  });
}

export function awardXpApi(
  c: string,
  b: string,
  body: { kind: 'objective' | 'bonus'; key: string; amountXp: number; method: string },
): Promise<LedgerDto> {
  return requestJson(`/api/v1/campaigns/${encodeURIComponent(c)}/${encodeURIComponent(b)}/ledger/xp`, {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export function updateDifficultyApi(c: string, b: string, axis: 'death' | 'tactics' | 'balance', value: string): Promise<LedgerDto> {
  return requestJson(`/api/v1/campaigns/${encodeURIComponent(c)}/${encodeURIComponent(b)}/ledger/difficulty`, {
    method: 'POST',
    body: JSON.stringify({ axis, value }),
  });
}

export function promoteNpcApi(c: string, b: string, npcId: string, newTier: 'named' | 'recurring' | 'major', note?: string): Promise<LedgerDto> {
  return requestJson(`/api/v1/campaigns/${encodeURIComponent(c)}/${encodeURIComponent(b)}/ledger/npc/promote`, {
    method: 'POST',
    body: JSON.stringify({ npcId, newTier, note }),
  });
}

export function submitDeductionApi(
  c: string,
  b: string,
  guess: string,
): Promise<{ deduction: { truthUnchanged: true; matchedKeywords: boolean }; ledger: LedgerDto }> {
  return requestJson(`/api/v1/campaigns/${encodeURIComponent(c)}/${encodeURIComponent(b)}/ledger/deduction`, {
    method: 'POST',
    body: JSON.stringify({ guess }),
  });
}

// Phase 06 Level-Up + Phases 11-17 AoE, Procedural, Assets, Backup
export function levelUpCharacterApi(
  c: string,
  b: string,
  actorId: string,
  body: { newFeatLabel: string; hpGain: number; enabledPacks: string[] },
): Promise<{ document: WorkbenchDoc; derived: DerivedStats }> {
  return requestJson(
    `/api/v1/campaigns/${encodeURIComponent(c)}/${encodeURIComponent(b)}/characters/${encodeURIComponent(actorId)}/level-up`,
    { method: 'POST', body: JSON.stringify(body) },
  );
}

export function computeBoardAoeApi(
  c: string,
  b: string,
  body: { shape: 'burst' | 'cone' | 'line'; originX: number; originY: number; radiusOrLengthFeet: number },
): Promise<{ shape: string; affectedSurfaceIds: string[] }> {
  return requestJson(`/api/v1/campaigns/${encodeURIComponent(c)}/${encodeURIComponent(b)}/board/aoe`, {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export function generateProceduralGraphApi(
  c: string,
  b: string,
  seed: number,
): Promise<{
  graph: {
    seed: number;
    rooms: Array<{ id: string; label: string; kind: string }>;
    allRoomsReachableFromEntry: boolean;
    hasVerifiedExit: boolean;
  };
}> {
  return requestJson(`/api/v1/campaigns/${encodeURIComponent(c)}/${encodeURIComponent(b)}/board/procedural`, {
    method: 'POST',
    body: JSON.stringify({ seed, roomCount: 5 }),
  });
}

export function listAssetsApi(
  c: string,
): Promise<{ assets: Array<{ id: string; category: string; name: string; mime: string; sha256: string; pixelsPerSquare: number; hasAlpha: boolean; tags: string[] }> }> {
  return requestJson(`/api/v1/campaigns/${encodeURIComponent(c)}/assets`);
}

export function createAssetApi(
  c: string,
  body: { name: string; category: string; pixelsPerSquare: number; tags: string[] },
): Promise<{ id: string; sha256: string; assets: Array<{ id: string; category: string; name: string; mime: string; sha256: string; pixelsPerSquare: number; hasAlpha: boolean; tags: string[] }> }> {
  return requestJson(`/api/v1/campaigns/${encodeURIComponent(c)}/assets`, {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export function triggerBackupApi(): Promise<{ ok: boolean; backupPath: string }> {
  return requestJson('/api/v1/local/backup', { method: 'POST', body: JSON.stringify({}) });
}

export function makeCommandId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  const stamp = Date.now().toString(36);
  const clean = `${prefix}-${stamp}-${rand}`.toLowerCase().replace(/[^a-z0-9-]/g, '');
  return clean.slice(0, 48);
}
