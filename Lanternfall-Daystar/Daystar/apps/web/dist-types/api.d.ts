import type { BridgeExportPacket, CapabilityReport, CampaignSummary, CommandEnvelope, CommandResponse, CreateCampaignRequest, CreateCampaignResponse, PreviewResponse, PublicCampaignView } from '@lanternfall/contracts';
import type { BoardValidationReport, TacticalBoard } from '@lanternfall/maps';
export declare class ApiError extends Error {
    readonly status: number;
    readonly code: string;
    readonly currentRevision: number | undefined;
    constructor(status: number, code: string, message: string, currentRevision?: number);
}
export declare function setActiveDeviceToken(token: string | null): void;
export declare function getActiveDeviceToken(): string | null;
export declare function listCampaigns(): Promise<{
    campaigns: CampaignSummary[];
}>;
export declare function getCapabilities(): Promise<CapabilityReport>;
export declare function createCampaign(req: CreateCampaignRequest): Promise<CreateCampaignResponse>;
export declare function fetchView(campaignId: string, branchId: string): Promise<{
    view: PublicCampaignView;
}>;
export declare function sendCommand(campaignId: string, branchId: string, envelope: CommandEnvelope): Promise<CommandResponse>;
export declare function requestPreview(campaignId: string, branchId: string, question: string): Promise<PreviewResponse>;
export declare function exportBridgePacket(campaignId: string, branchId: string, playerIntent: string): Promise<{
    packet: BridgeExportPacket;
}>;
export declare function dispatchAntigravityBridgeApi(campaignId: string, branchId: string, playerIntent: string): Promise<{
    packet: BridgeExportPacket;
    promptText: string;
    outboxPath: string;
    inboxPath: string;
}>;
export declare function applyAntigravityTextApi(campaignId: string, branchId: string, rawText: string, expectedRevision: number): Promise<CommandResponse>;
export declare function consumeAntigravityInboxApi(campaignId: string, branchId: string): Promise<{
    found: boolean;
    view?: PublicCampaignView;
    revision?: number;
}>;
export declare function listBranches(campaignId: string): Promise<{
    branches: Array<{
        id: string;
        head: number;
        parent: string | null;
        forkSeq: number | null;
    }>;
}>;
export declare function createBranch(campaignId: string, sourceBranchId: string, newBranchId: string, forkSeq?: number): Promise<{
    branchId: string;
    revision: number;
    view: PublicCampaignView;
}>;
export declare function fetchBoard(campaignId: string, branchId: string, mode: 'player' | 'editor'): Promise<{
    mode: 'player' | 'editor';
    board: TacticalBoard;
    validation: BoardValidationReport;
    canUndo: boolean;
}>;
export declare function editBoard(campaignId: string, branchId: string, payload: Record<string, unknown>): Promise<{
    board?: TacticalBoard;
    validation?: BoardValidationReport;
    canUndo?: boolean;
    calibration?: {
        pixelsPerSquare: number;
        squaresInSpan: number;
        playerSafeLabels: string[];
    };
}>;
export declare function moveBoardToken(campaignId: string, branchId: string, tokenId: string, targetSurfaceId: string): Promise<{
    route: string[];
    board: TacticalBoard;
}>;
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
    baseSaves: {
        Fort: number;
        Ref: number;
        Will: number;
    };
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
    saves: {
        Fort: number;
        Ref: number;
        Will: number;
    };
    attackBonus: number;
    carriedLoadHundredthsLb: number;
    appliedChoiceCount: number;
    activeEffectCount: number;
}
export declare function fetchCharacterWorkbench(campaignId: string, branchId: string, actorId: string): Promise<{
    document: WorkbenchDoc;
    derived: DerivedStats;
    enabledPacks: string[];
}>;
export declare function validateCharacterDraftApi(campaignId: string, branchId: string, actorId: string, draft: WorkbenchDoc, enabledPacks: string[]): Promise<{
    valid: boolean;
    draftDerived?: DerivedStats;
    liveDerived: DerivedStats;
}>;
export declare function reimportCharacterApi(campaignId: string, branchId: string, actorId: string, incomingExport: WorkbenchDoc): Promise<{
    diff: {
        preservedOverrides: string[];
        preservedCurrentHp: number;
        addedChoiceIds: string[];
        skippedDuplicateChoiceIds: string[];
    };
    mergedDerived: DerivedStats;
}>;
export declare function createPairingCodeApi(role: 'player-control' | 'display-only', label: string): Promise<{
    pairing: {
        code: string;
        role: string;
        label: string;
        expiresAtMs: number;
    };
}>;
export declare function redeemPairingCodeApi(code: string): Promise<{
    session: {
        token: string;
        deviceId: string;
        role: string;
        label: string;
        expiresAtMs: number;
    };
}>;
export declare function listDevicesApi(): Promise<{
    devices: Array<{
        deviceId: string;
        role: string;
        label: string;
        revoked: boolean;
        expiresAtMs: number;
    }>;
}>;
export declare function revokeDeviceApi(deviceId: string): Promise<{
    revoked: boolean;
    deviceId: string;
}>;
export interface CombatBundleDto {
    combat: {
        encounterId: string;
        objectiveKey: string;
        active: boolean;
        round: number;
        elapsedCombatSeconds: number;
        activeTurnIndex: number;
        turnOrder: string[];
        combatants: Record<string, {
            id: string;
            name: string;
            team: string;
            hp: number;
            maxHp: number;
            initiativeTotal: number;
            effects: Array<{
                id: string;
                label: string;
                expired: boolean;
            }>;
        }>;
        expiredEffectLog: Array<{
            effectId: string;
            expiredOnRound: number;
            actorId: string;
        }>;
        resolution?: string;
    } | null;
    receipts: string[];
    precedents: Array<{
        id: string;
        summary: string;
        ruleCitation: string;
        acceptedScope: string;
    }>;
}
export declare function fetchCombatApi(c: string, b: string): Promise<CombatBundleDto>;
export declare function startCombatApi(c: string, b: string, objectiveKey?: string): Promise<CombatBundleDto>;
export declare function nextCombatTurnApi(c: string, b: string): Promise<CombatBundleDto>;
export declare function combatAttackApi(c: string, b: string, body: {
    attackFace: number;
    damageFace: number;
    powerAttack: boolean;
    flanking: boolean;
    targetDr: number;
    targetAc: number;
}): Promise<CombatBundleDto>;
export declare function resolveCombatApi(c: string, b: string, resolution: 'victory-combat' | 'victory-nonviolent' | 'retreat'): Promise<CombatBundleDto & {
    xpNote: string;
}>;
export declare function recordStuntApi(c: string, b: string, body: {
    title: string;
    checkLabel: string;
    targetDc: number;
}): Promise<{
    precedents: CombatBundleDto['precedents'];
}>;
export interface LedgerDto {
    economy: {
        treasuryCp: number;
        netWealthCp: number;
        lots: Array<{
            id: string;
            name: string;
            owner: string;
            valueCp: number;
            sold: boolean;
        }>;
    };
    light: {
        id: string;
        label: string;
        remainingSeconds: number;
        reserveFlasks: number;
    };
    rewards: {
        claimedObjectiveKeys: string[];
        claimedBonusKeys: string[];
        totalPartyXpPool: number;
        awards: Array<{
            key: string;
            kind: string;
            amountXp: number;
            method: string;
        }>;
    };
    difficulty: {
        death: string;
        tactics: string;
        balance: string;
    };
    story: {
        npcs: Array<{
            id: string;
            name: string;
            tier: string;
            voiceId: string;
            locationId: string;
            publicNotes: string[];
        }>;
        clues: Array<{
            id: string;
            summary: string;
            opportunityLocation: string;
        }>;
        clocks: Array<{
            id: string;
            label: string;
            progress: number;
            max: number;
        }>;
        immutableTruthCount: number;
    };
}
export declare function fetchLedgerApi(c: string, b: string): Promise<LedgerDto>;
export declare function sellLotApi(c: string, b: string, lotId: string): Promise<LedgerDto>;
export declare function lightSearchApi(c: string, b: string, minutes: number): Promise<{
    outcome: {
        completed: boolean;
        elapsedSeconds: number;
        stoppedReason?: string;
    };
    ledger: LedgerDto;
}>;
export declare function awardXpApi(c: string, b: string, body: {
    kind: 'objective' | 'bonus';
    key: string;
    amountXp: number;
    method: string;
}): Promise<LedgerDto>;
export declare function updateDifficultyApi(c: string, b: string, axis: 'death' | 'tactics' | 'balance', value: string): Promise<LedgerDto>;
export declare function promoteNpcApi(c: string, b: string, npcId: string, newTier: 'named' | 'recurring' | 'major', note?: string): Promise<LedgerDto>;
export declare function submitDeductionApi(c: string, b: string, guess: string): Promise<{
    deduction: {
        truthUnchanged: true;
        matchedKeywords: boolean;
    };
    ledger: LedgerDto;
}>;
export declare function levelUpCharacterApi(c: string, b: string, actorId: string, body: {
    newFeatLabel: string;
    hpGain: number;
    enabledPacks: string[];
}): Promise<{
    document: WorkbenchDoc;
    derived: DerivedStats;
}>;
export declare function computeBoardAoeApi(c: string, b: string, body: {
    shape: 'burst' | 'cone' | 'line';
    originX: number;
    originY: number;
    radiusOrLengthFeet: number;
}): Promise<{
    shape: string;
    affectedSurfaceIds: string[];
}>;
export declare function generateProceduralGraphApi(c: string, b: string, seed: number): Promise<{
    graph: {
        seed: number;
        rooms: Array<{
            id: string;
            label: string;
            kind: string;
        }>;
        allRoomsReachableFromEntry: boolean;
        hasVerifiedExit: boolean;
    };
}>;
export declare function listAssetsApi(c: string): Promise<{
    assets: Array<{
        id: string;
        category: string;
        name: string;
        mime: string;
        sha256: string;
        pixelsPerSquare: number;
        hasAlpha: boolean;
        tags: string[];
    }>;
}>;
export declare function createAssetApi(c: string, body: {
    name: string;
    category: string;
    pixelsPerSquare: number;
    tags: string[];
}): Promise<{
    id: string;
    sha256: string;
    assets: Array<{
        id: string;
        category: string;
        name: string;
        mime: string;
        sha256: string;
        pixelsPerSquare: number;
        hasAlpha: boolean;
        tags: string[];
    }>;
}>;
export declare function triggerBackupApi(): Promise<{
    ok: boolean;
    backupPath: string;
}>;
export declare function makeCommandId(prefix: string): string;
//# sourceMappingURL=api.d.ts.map