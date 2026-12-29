export const IDENTIFIER_PATTERN = /^[a-z][a-z0-9-]{0,47}$/;

export type Result<T, E = DomainError> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: E };

export interface DomainError {
  readonly code:
    | 'INVALID_INPUT'
    | 'FORBIDDEN'
    | 'NOT_FOUND'
    | 'CONFLICT'
    | 'STALE_REVISION'
    | 'ILLEGAL_ACTION'
    | 'INTERNAL_ERROR';
  readonly message: string;
  readonly currentRevision?: number;
  readonly details?: Readonly<Record<string, unknown>>;
}

export function ok<T>(value: T): Result<T, never> {
  return { ok: true, value };
}

export function err<E = DomainError>(error: E): Result<never, E> {
  return { ok: false, error };
}

export type GmMode = 'scripted-sample' | 'prompt-bridge' | 'local-model' | 'cloud-model';

export type Visibility = 'player' | 'actor' | 'gm';

export type RollMethod = 'camera' | 'manual' | 'digital' | 'fixed';

export interface ModifierTerm {
  readonly label: string;
  readonly value: number;
  readonly applied: boolean;
  readonly source: string;
}

export interface RollReceipt {
  readonly id: string;
  readonly actor: string;
  readonly dice: readonly number[];
  readonly faces: readonly number[];
  readonly method: RollMethod;
  readonly terms: readonly ModifierTerm[];
  readonly target: number;
  readonly total: number;
  readonly outcome: string;
  readonly opposed?: {
    readonly actorLabel: string;
    readonly dice: readonly number[];
    readonly faces: readonly number[];
    readonly terms: readonly ModifierTerm[];
    readonly total: number;
  };
}

export interface PendingRollRequest {
  readonly id: string;
  readonly actor: string;
  readonly actionLabel: string;
  readonly dice: readonly number[];
  readonly terms: readonly ModifierTerm[];
  readonly target: number;
  readonly targetLabel: string;
  readonly stakes: string;
  readonly approachId: string;
  readonly createdRevision: number;
  readonly opposedActorId?: string;
}

export interface SkillEntry {
  readonly ranks: number;
  readonly total: number;
  readonly trainedOnly: boolean;
  readonly conditional: string;
}

export interface ActorAttack {
  readonly name: string;
  readonly attack: string;
  readonly damage: string;
  readonly crit: string;
  readonly equipped?: string;
}

export interface ActorUsePool {
  readonly left: number;
  readonly max: number;
  readonly refresh: string;
}

export interface ActorSheetPublic {
  readonly id: string;
  readonly role: 'hero' | 'ally';
  readonly name: string;
  readonly controller: 'human' | 'AI';
  readonly portraitId?: string;
  readonly className: string;
  readonly ancestry?: string;
  readonly level: number;
  readonly hp: number;
  readonly maxHp: number;
  readonly xp: number;
  readonly ac: number;
  readonly touch?: number;
  readonly flatFooted?: number;
  readonly saves: {
    readonly Fort: number;
    readonly Ref: number;
    readonly Will: number;
  };
  readonly speedFeet: number;
  readonly armorPenalty?: number;
  readonly scores?: Readonly<Record<string, number>>;
  readonly skills: Readonly<Record<string, SkillEntry>>;
  readonly attacks?: readonly ActorAttack[];
  readonly feats?: readonly string[];
  readonly traits?: readonly string[];
  readonly features?: readonly string[];
  readonly conditions: readonly string[];
  readonly uses: Readonly<Record<string, ActorUsePool>>;
  readonly arcaneSchool?: string;
  readonly oppositionSchools?: readonly string[];
  readonly schoolSlots?: number;
  readonly levelOneBook?: readonly string[];
  readonly overrides?: readonly string[];
  readonly limits?: readonly string[];
  readonly voiceStyle?: string;
  readonly currentLoadHundredthsLb?: number;
}

export interface InventoryLot {
  readonly id: string;
  readonly owner: string;
  readonly count: number;
  readonly unit: string;
  readonly massHundredthsLbEach: number;
  readonly inside?: string;
  readonly limitLb?: number;
  readonly limitCuFt?: number;
  readonly ownership?: string;
}

export interface JournalEntry {
  readonly id: string;
  readonly revision: number;
  readonly atSeconds: number;
  readonly kind: 'narration' | 'player' | 'companion' | 'receipt' | 'system' | 'correction';
  readonly speaker?: string;
  readonly mode: GmMode;
  readonly text: string;
}

export interface SessionFeedback {
  readonly brevity: 'standard' | 'concise' | 'detailed';
  readonly scope: 'session';
  readonly note: string;
  readonly updatedAtRevision: number;
}

export interface SuggestedApproach {
  readonly id: string;
  readonly label: string;
  readonly hint: string;
  readonly sampleText: string;
}

export interface PublicCampaignView {
  readonly campaignId: string;
  readonly title: string;
  readonly branchId: string;
  readonly revision: number;
  readonly rulesVersion: string;
  readonly scenarioId: string;
  readonly gmMode: GmMode;
  readonly paused: boolean;
  readonly sessionNumber: number;
  readonly sceneId: string;
  readonly sceneTitle: string;
  readonly sceneText: string;
  readonly nextPrompt: string;
  readonly elapsedSeconds: number;
  readonly party: readonly ActorSheetPublic[];
  readonly lots: readonly InventoryLot[];
  readonly pendingRoll: PendingRollRequest | null;
  readonly receipts: readonly RollReceipt[];
  readonly journal: readonly JournalEntry[];
  readonly feedback: SessionFeedback;
  readonly approaches: readonly SuggestedApproach[];
  readonly mediaHandles: Readonly<Record<string, string>>;
}

export interface PrivateTruth {
  readonly id: string;
  readonly statement: string;
  readonly actor?: string;
  readonly location?: string;
  readonly revealedTo: readonly string[];
}

export interface ActorBelief {
  readonly id: string;
  readonly source: string;
  readonly atSeconds: number;
  readonly statement: string;
  readonly certainty: 'witnessed' | 'rumor' | 'inferred';
}

export interface HiddenObserver {
  readonly id: string;
  readonly neutralLabel: string;
  readonly trueIdentity: string;
  readonly perceptionModifier: number;
}

export interface PrivateCampaignState {
  readonly truths: readonly PrivateTruth[];
  readonly clocks: readonly { readonly id: string; readonly label: string; readonly progress: number; readonly max: number }[];
  readonly threads: readonly { readonly id: string; readonly label: string; readonly status: string }[];
  readonly awards: readonly string[];
  readonly handoff: string;
  readonly actorBeliefs: Readonly<Record<string, readonly ActorBelief[]>>;
  readonly hiddenObservers: Readonly<Record<string, HiddenObserver>>;
  readonly flags: Readonly<Record<string, boolean | string | number>>;
}

export interface CampaignSnapshot {
  readonly publicView: PublicCampaignView;
  readonly privateState: PrivateCampaignState;
}

export interface EventRecord {
  readonly campaign: string;
  readonly branch: string;
  readonly sequence: number;
  readonly command: string;
  readonly kind: string;
  readonly atSeconds: number;
  readonly visibility: Visibility;
  readonly recipients: readonly string[];
  readonly payload: Readonly<Record<string, unknown>>;
  readonly sources: readonly string[];
}

export interface CreateCampaignRequest {
  readonly id?: string;
  readonly title?: string;
  readonly heroName?: string;
  readonly templateId: 'sunken-lockhouse' | 'daystar-opening';
  readonly packIds?: readonly string[];
}

export interface CreateCampaignResponse {
  readonly campaignId: string;
  readonly branchId: string;
  readonly revision: number;
  readonly view: PublicCampaignView;
}

export type CommandType =
  | 'declare-action'
  | 'submit-roll'
  | 'pause-session'
  | 'resume-session'
  | 'set-feedback'
  | 'apply-bridge-reply'
  | 'append-correction'
  | 'companion-order';

export interface DeclareActionData {
  readonly text: string;
  readonly approachId?: string;
}

export interface SubmitRollData {
  readonly requestId: string;
  readonly faces: readonly number[];
  readonly method: RollMethod;
}

export interface SetFeedbackData {
  readonly brevity: 'standard' | 'concise' | 'detailed';
  readonly note?: string;
}

export interface CompanionOrderData {
  readonly actorId: string;
  readonly orderText: string;
}

export interface BridgeReplyData {
  readonly narration: string;
  readonly companionSpeech?: { readonly actorId: string; readonly text: string };
  readonly nextPrompt: string;
  readonly elapsedSecondsDelta?: number;
  readonly pendingRoll?: {
    readonly id: string;
    readonly actionLabel: string;
    readonly dice: readonly number[];
    readonly terms: readonly ModifierTerm[];
    readonly target: number;
    readonly targetLabel: string;
    readonly stakes: string;
  };
  readonly receipts?: readonly RollReceipt[];
  readonly sourceLabel?: string;
}

export interface AppendCorrectionData {
  readonly targetEventSeq?: number;
  readonly reason: string;
  readonly replacementNote: string;
  readonly receiptId?: string;
  readonly correctedFaces?: readonly number[];
}

export type CommandEnvelope =
  | { readonly id: string; readonly expectedRevision: number; readonly type: 'declare-action'; readonly data: DeclareActionData }
  | { readonly id: string; readonly expectedRevision: number; readonly type: 'submit-roll'; readonly data: SubmitRollData }
  | { readonly id: string; readonly expectedRevision: number; readonly type: 'pause-session'; readonly data: { readonly reason?: string } }
  | { readonly id: string; readonly expectedRevision: number; readonly type: 'resume-session'; readonly data: Record<string, never> }
  | { readonly id: string; readonly expectedRevision: number; readonly type: 'set-feedback'; readonly data: SetFeedbackData }
  | { readonly id: string; readonly expectedRevision: number; readonly type: 'apply-bridge-reply'; readonly data: BridgeReplyData }
  | { readonly id: string; readonly expectedRevision: number; readonly type: 'append-correction'; readonly data: AppendCorrectionData }
  | { readonly id: string; readonly expectedRevision: number; readonly type: 'companion-order'; readonly data: CompanionOrderData };

export interface CommandResponse {
  readonly campaignId: string;
  readonly branchId: string;
  readonly revision: number;
  readonly duplicate: boolean;
  readonly view: PublicCampaignView;
  readonly events: readonly EventRecord[];
}

export interface PreviewRequest {
  readonly kind: 'hypothetical';
  readonly question: string;
}

export interface PreviewResponse {
  readonly campaignId: string;
  readonly branchId: string;
  readonly revision: number;
  readonly mutated: false;
  readonly gmMode: GmMode;
  readonly question: string;
  readonly observableRisks: string;
  readonly mechanicalPreview: string;
  readonly suggestedCheck?: {
    readonly actionLabel: string;
    readonly dice: readonly number[];
    readonly terms: readonly ModifierTerm[];
    readonly targetLabel: string;
    readonly stakes: string;
  };
}

export interface BridgeExportPacket {
  readonly schemaVersion: 1;
  readonly scope: 'player-safe-only';
  readonly campaignId: string;
  readonly branchId: string;
  readonly baseRevision: number;
  readonly sceneTitle: string;
  readonly sceneText: string;
  readonly elapsedSeconds: number;
  readonly party: readonly {
    readonly id: string;
    readonly name: string;
    readonly role: 'hero' | 'ally';
    readonly className: string;
    readonly level: number;
    readonly hp: number;
    readonly maxHp: number;
  }[];
  readonly pendingRoll: PendingRollRequest | null;
  readonly recentJournal: readonly JournalEntry[];
  readonly playerIntent: string;
  readonly instructions: string;
}

export interface CapabilityItem {
  readonly id: string;
  readonly label: string;
  readonly status: 'available' | 'simulated' | 'unavailable' | 'disabled-by-policy';
  readonly costGate: string;
  readonly fallback: string;
  readonly detail: string;
}

export interface CapabilityReport {
  readonly bindHost: string;
  readonly lanEnabled: boolean;
  readonly cloudEnabled: boolean;
  readonly dailyLimitCents: number;
  readonly monthlyLimitCents: number;
  readonly activeGmMode: GmMode;
  readonly capabilities: readonly CapabilityItem[];
}

export interface CampaignSummary {
  readonly campaignId: string;
  readonly title: string;
  readonly scenarioId: string;
  readonly defaultBranch: string;
  readonly revision: number;
  readonly gmMode: GmMode;
  readonly paused: boolean;
  readonly partyNames: readonly string[];
}
