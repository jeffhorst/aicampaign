import { createHash } from 'node:crypto';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { isValidIdentifier } from '@lanternfall/contracts';
import type { CampaignRepository } from '@lanternfall/adapters';
import {
  type DifficultySettings,
  type LightSourceState,
  type PartyEconomyState,
  type StoryLedgerState,
  awardDistinctBonusXp,
  awardObjectiveXp,
  computePartyNetWealthCp,
  createEmptyRewardLedger,
  evaluateEarlyDeduction,
  promoteNpc,
  runTimedActivityWithLight,
  sellItemLot,
  updateDifficultyAxis,
} from '@lanternfall/domain';
import {
  type AoeShape,
  computeAoeAffectedSurfaces,
  generateValidatedLocationGraph,
} from '@lanternfall/maps';
import {
  type CharacterBuildDocument,
  type CombatState,
  type StuntPrecedent,
  advanceCombatTurn,
  buildCreativeAdjudicationPreview,
  commitCharacterDraft,
  computeDerivedCharacterStats,
  evaluateAttackSequence,
  resolveCombatEncounter,
  startCombat,
} from '@lanternfall/pf1';
import { buildCharacterWorkbenchDoc } from './workbench.js';

interface PersistedRewards {
  readonly claimedObjectiveKeys: string[];
  readonly claimedBonusKeys: string[];
  readonly totalPartyXpPool: number;
  readonly awards: Array<{ key: string; kind: 'objective' | 'bonus'; amountXp: number; method: string }>;
}

interface PersistedLedger {
  readonly economy: PartyEconomyState;
  readonly light: LightSourceState;
  readonly rewards: PersistedRewards;
  readonly difficulty: DifficultySettings;
  readonly story: StoryLedgerState;
}

interface PersistedCombatBundle {
  readonly combat: CombatState | null;
  readonly receipts: string[];
  readonly precedents: StuntPrecedent[];
}

function makeDefaultLedger(campaignId: string): PersistedLedger {
  return {
    economy: {
      treasuryCp: 5000, // 50 gp
      lots: [
        { id: `${campaignId}-longsword`, name: 'Spare Steel Longsword', owner: 'hero', valueCp: 1500, sold: false },
        { id: `${campaignId}-signet`, name: 'Silver Toll Signet', owner: 'hero', valueCp: 2500, sold: false },
      ],
    },
    light: {
      id: 'lamp-hooded',
      label: 'Hooded Lantern',
      remainingSeconds: 18 * 60, // 18 minutes left (C06 ready!)
      reserveFlasks: 3,
    },
    rewards: {
      claimedObjectiveKeys: [],
      claimedBonusKeys: [],
      totalPartyXpPool: 0,
      awards: [],
    },
    difficulty: {
      death: 'standard',
      tactics: 'competent',
      balance: 'party-aware',
    },
    story: {
      npcs: {
        'npc-ferryman': {
          id: 'npc-ferryman',
          name: 'Hal the Ferryman',
          tier: 'background',
          voiceId: 'voice-hal-baritone',
          locationId: 'loc-lockhouse',
          publicNotes: ['Tends the storm lantern at the river bend.'],
          privateMotive: 'Owes unpaid toll silver to Factor Brev.',
          beliefs: [{ id: 'b-hal-1', source: 'memory', statement: 'Watch barge passes at quarter-hour.' }],
        },
        'npc-warden': {
          id: 'npc-warden',
          name: 'Warden Maren',
          tier: 'named',
          voiceId: 'voice-maren-alto',
          locationId: 'loc-bellwater',
          publicNotes: ['Keeps the Bellwater bridge toll records.'],
          privateMotive: 'Suspects forged seals from Oakhaven.',
          beliefs: [{ id: 'b-maren-1', source: 'ledger', statement: 'Three manifests vanished last week.' }],
        },
      },
      truths: {
        'truth-forged-manifest': {
          id: 'truth-forged-manifest',
          statement: 'Factor Brev forged the Bellwater toll manifests and hid the seal under the lockhouse.',
          committedAtRevision: 0,
        },
      },
      clues: [
        {
          id: 'clue-wax',
          truthId: 'truth-forged-manifest',
          opportunityLocation: 'loc-lockhouse',
          discovered: true,
          summary: 'Cracked red wax seal bearing an inverted river-gate stamp.',
        },
      ],
      clocks: {
        'clock-barge': { id: 'clock-barge', label: 'River Watch Barge Sweep', progress: 1, max: 4 },
      },
    },
  };
}

function sanitizeLedgerForPlayer(ledger: PersistedLedger) {
  return {
    economy: {
      ...ledger.economy,
      netWealthCp: computePartyNetWealthCp(ledger.economy),
    },
    light: ledger.light,
    rewards: ledger.rewards,
    difficulty: ledger.difficulty,
    story: {
      npcs: Object.values(ledger.story.npcs).map((n) => ({
        id: n.id,
        name: n.name,
        tier: n.tier,
        voiceId: n.voiceId,
        locationId: n.locationId,
        publicNotes: n.publicNotes,
        // privateMotive NEVER sent to player clients!
      })),
      clues: ledger.story.clues.filter((c) => c.discovered),
      clocks: Object.values(ledger.story.clocks),
      immutableTruthCount: Object.keys(ledger.story.truths).length,
    },
  };
}

function toRewardLedger(r: PersistedRewards) {
  const base = createEmptyRewardLedger();
  return {
    ...base,
    claimedObjectiveKeys: new Set(r.claimedObjectiveKeys),
    claimedBonusKeys: new Set(r.claimedBonusKeys),
    totalPartyXpPool: r.totalPartyXpPool,
    awards: r.awards,
  };
}

export function registerWorkspaceRoutes(
  app: FastifyInstance,
  options: { readonly repo: CampaignRepository; readonly backupDir: string },
): void {
  const { repo, backupDir } = options;

  function loadLedger(c: string, b: string): PersistedLedger {
    return repo.getWorkspaceState<PersistedLedger>(c, b, 'ledger') ?? makeDefaultLedger(c);
  }

  function loadCombat(c: string, b: string): PersistedCombatBundle {
    return repo.getWorkspaceState<PersistedCombatBundle>(c, b, 'combat') ?? {
      combat: null,
      receipts: [],
      precedents: [
        {
          id: 'prec-default-1',
          revision: 0,
          keywords: ['chain', 'muffle', 'stealth'],
          summary: 'Wrapping loose metal chain with cloth grants +2 circumstance bonus on Stealth.',
          acceptedScope: 'campaign-precedent',
          ruleCitation: 'CRB:Skills#Stealth',
        },
      ],
    };
  }

  // --- AoE Templates & Procedural Location Graph (Phases 11 & 13) ---
  app.post<{
    Params: { c: string; b: string };
    Body: { shape?: AoeShape; originX?: number; originY?: number; radiusOrLengthFeet?: number; directionDx?: -1 | 0 | 1; directionDy?: -1 | 0 | 1 };
  }>('/api/v1/campaigns/:c/:b/board/aoe', async (request, reply) => {
    const { c, b } = request.params;
    const saved = repo.getWorkspaceState<{ current: { surfaces: readonly { id: string; floorId: string; x: number; y: number; zFeet: number; revealed: boolean }[] } }>(c, b, 'board');
    const surfaces = saved?.current.surfaces ?? [];
    const shape: AoeShape = request.body?.shape === 'cone' || request.body?.shape === 'line' ? request.body.shape : 'burst';
    const affectedSurfaceIds = computeAoeAffectedSurfaces(surfaces, {
      shape,
      originX: Number(request.body?.originX ?? 2),
      originY: Number(request.body?.originY ?? 1),
      radiusOrLengthFeet: Number(request.body?.radiusOrLengthFeet ?? 15),
      ...(request.body?.directionDx !== undefined ? { directionDx: request.body.directionDx } : {}),
      ...(request.body?.directionDy !== undefined ? { directionDy: request.body.directionDy } : {}),
    });
    return reply.send({ shape, affectedSurfaceIds });
  });

  app.post<{ Params: { c: string; b: string }; Body: { seed?: number; roomCount?: number } }>(
    '/api/v1/campaigns/:c/:b/board/procedural',
    async (request, reply) => {
      const seed = Number(request.body?.seed ?? 1042);
      const roomCount = Number(request.body?.roomCount ?? 5);
      const graph = generateValidatedLocationGraph(seed, roomCount);
      return reply.send({ graph });
    },
  );

  // --- Live Tactical Combat & Stunts (Phase 09) ---
  app.get<{ Params: { c: string; b: string } }>('/api/v1/campaigns/:c/:b/combat', async (request, reply) => {
    const { c, b } = request.params;
    const viewRes = repo.getPublicView(c, b);
    if (!viewRes.ok) return reply.code(404).send({ error: viewRes.error });
    return reply.send(loadCombat(c, b));
  });

  app.post<{ Params: { c: string; b: string }; Body: { objectiveKey?: string } }>(
    '/api/v1/campaigns/:c/:b/combat/start',
    async (request, reply) => {
      const { c, b } = request.params;
      const viewRes = repo.getPublicView(c, b);
      if (!viewRes.ok) return reply.code(404).send({ error: viewRes.error });
      const bundle = loadCombat(c, b);
      const objectiveKey = request.body?.objectiveKey?.trim() || 'obj-lockhouse-bridge';

      const partyCombatants = viewRes.value.party.map((actor, idx) => ({
        id: actor.id,
        name: actor.name,
        team: 'party' as const,
        controller: actor.controller,
        initiativeTotal: 16 - idx * 2,
        initiativeMod: actor.saves.Ref,
        hp: actor.hp,
        maxHp: actor.maxHp,
        x: idx,
        y: 1,
        speedFeet: actor.speedFeet,
        awareInSurprise: true,
        delayed: false,
        actionsUsed: { standard: false, move: false, swift: false, fiveFootStep: false },
        effects:
          actor.role === 'hero'
            ? [
                {
                  id: 'eff-bless-combat',
                  label: 'Bless (+1 morale attack, 3 rounds)',
                  sourceActorId: viewRes.value.party.find((a) => a.role === 'ally')?.id ?? actor.id,
                  startRound: 1,
                  durationRounds: 3,
                  expiresOnSourceTurn: true,
                  expired: false,
                  modifiers: [],
                },
              ]
            : [],
      }));

      const combat = startCombat({
        encounterId: `enc-${Date.now().toString(36)}`,
        objectiveKey,
        combatants: [
          ...partyCombatants,
          {
            id: 'opponent-1',
            name: 'Opponent #1 (Armored Guard)',
            team: 'enemy',
            controller: 'AI',
            initiativeTotal: 11,
            initiativeMod: 1,
            hp: 30,
            maxHp: 30,
            x: 4,
            y: 1,
            speedFeet: 30,
            awareInSurprise: true,
            delayed: false,
            actionsUsed: { standard: false, move: false, swift: false, fiveFootStep: false },
            effects: [],
          },
        ],
      });

      const next: PersistedCombatBundle = {
        combat,
        receipts: [...bundle.receipts, `Combat started (${objectiveKey}) · ${combat.turnOrder.length} combatants.`],
        precedents: bundle.precedents,
      };
      repo.saveWorkspaceState(c, b, 'combat', next);
      return reply.send(next);
    },
  );

  app.post<{ Params: { c: string; b: string } }>('/api/v1/campaigns/:c/:b/combat/next-turn', async (request, reply) => {
    const { c, b } = request.params;
    const bundle = loadCombat(c, b);
    if (!bundle.combat || !bundle.combat.active) {
      return reply.code(422).send({ error: { code: 'ILLEGAL_ACTION', message: 'No active combat encounter.' } });
    }
    const prevExp = bundle.combat.expiredEffectLog.length;
    const nextCombat = advanceCombatTurn(bundle.combat);
    const newlyExpired = nextCombat.expiredEffectLog.slice(prevExp);
    const receipts = [...bundle.receipts];
    for (const ex of newlyExpired) {
      receipts.push(`Round ${ex.expiredOnRound}: effect "${ex.effectId}" on ${ex.actorId} expired once on source turn.`);
    }
    const next: PersistedCombatBundle = { combat: nextCombat, receipts, precedents: bundle.precedents };
    repo.saveWorkspaceState(c, b, 'combat', next);
    return reply.send(next);
  });

  app.post<{
    Params: { c: string; b: string };
    Body: {
      attackFace?: number;
      damageFace?: number;
      powerAttack?: boolean;
      flanking?: boolean;
      targetDr?: number;
      targetAc?: number;
    };
  }>('/api/v1/campaigns/:c/:b/combat/attack', async (request, reply) => {
    const { c, b } = request.params;
    const bundle = loadCombat(c, b);
    if (!bundle.combat || !bundle.combat.active) {
      return reply.code(422).send({ error: { code: 'ILLEGAL_ACTION', message: 'Start a combat encounter first.' } });
    }
    const target = bundle.combat.combatants['opponent-1'];
    if (!target) {
      return reply.code(404).send({ error: { code: 'NOT_FOUND', message: 'Target Opponent #1 not found.' } });
    }
    const powerAttack = Boolean(request.body?.powerAttack);
    const flanking = Boolean(request.body?.flanking);
    const targetDr = Number(request.body?.targetDr ?? 5);
    const targetAc = Number(request.body?.targetAc ?? 21);

    const res = evaluateAttackSequence({
      attackerLabel: 'Hero',
      targetLabel: target.name,
      attackFace: Number(request.body?.attackFace ?? 14),
      attackTerms: [
        { label: 'BAB', value: 5, bonusType: 'bab', sourceId: 'bab', sourceLabel: 'Hero BAB' },
        { label: 'Strength', value: 3, bonusType: 'ability', sourceId: 'str', sourceLabel: 'Strength' },
        { label: 'Weapon Focus', value: 1, bonusType: 'untyped', sourceId: 'wf', sourceLabel: 'Weapon Focus' },
        ...(flanking ? [{ label: 'Flank', value: 2, bonusType: 'circumstance' as const, sourceId: 'flank', sourceLabel: 'Valid flank' }] : []),
        ...(powerAttack ? [{ label: 'Power Attack', value: -2, bonusType: 'penalty' as const, sourceId: 'pa', sourceLabel: 'Power Attack' }] : []),
      ],
      targetAc,
      defenseMode: 'normal',
      critMinFace: 19,
      critMultiplier: 2,
      damageComponents: [
        {
          label: 'Longsword + Str' + (powerAttack ? ' + Power Attack' : ''),
          dice: [8],
          faces: [Number(request.body?.damageFace ?? 6)],
          flatBonus: 3 + (powerAttack ? 4 : 0),
          damageType: 'slashing',
          multipliesOnCrit: true,
        },
      ],
      targetPriorHp: target.hp,
      ...(targetDr > 0 ? { targetDr: { amount: targetDr, bypassed: false, label: `DR ${targetDr}/—` } } : {}),
    });

    if (!res.ok) return reply.code(400).send({ error: res.error });

    const nextCombat: CombatState = {
      ...bundle.combat,
      combatants: {
        ...bundle.combat.combatants,
        'opponent-1': { ...target, hp: res.value.targetResultingHp },
      },
    };
    const next: PersistedCombatBundle = {
      combat: nextCombat,
      receipts: [...bundle.receipts, res.value.receiptSummary],
      precedents: bundle.precedents,
    };
    repo.saveWorkspaceState(c, b, 'combat', next);
    return reply.send({ ...next, outcome: res.value });
  });

  app.post<{ Params: { c: string; b: string }; Body: { resolution?: 'victory-combat' | 'victory-nonviolent' | 'retreat'; poolXp?: number } }>(
    '/api/v1/campaigns/:c/:b/combat/resolve',
    async (request, reply) => {
      const { c, b } = request.params;
      const bundle = loadCombat(c, b);
      if (!bundle.combat) {
        return reply.code(422).send({ error: { code: 'ILLEGAL_ACTION', message: 'No combat encounter to resolve.' } });
      }
      const resolution = request.body?.resolution ?? 'victory-nonviolent';
      const ended = resolveCombatEncounter(bundle.combat, resolution);
      let xpNote = 'No XP awarded on retreat.';

      if (resolution !== 'retreat') {
        const ledger = loadLedger(c, b);
        const awarded = awardObjectiveXp(
          toRewardLedger(ledger.rewards),
          ended.objectiveKey,
          Number(request.body?.poolXp ?? 600),
          resolution,
        );
        if (awarded.ok) {
          const nextLedger: PersistedLedger = {
            ...ledger,
            rewards: {
              claimedObjectiveKeys: [...awarded.value.claimedObjectiveKeys],
              claimedBonusKeys: [...awarded.value.claimedBonusKeys],
              totalPartyXpPool: awarded.value.totalPartyXpPool,
              awards: [...awarded.value.awards],
            },
          };
          repo.saveWorkspaceState(c, b, 'ledger', nextLedger);
          xpNote = `Awarded ${Number(request.body?.poolXp ?? 600)} XP for objective "${ended.objectiveKey}" (${resolution}).`;
        } else {
          xpNote = awarded.error.message;
        }
      }

      const next: PersistedCombatBundle = {
        combat: ended,
        receipts: [...bundle.receipts, `Combat ended (${resolution}). ${xpNote}`],
        precedents: bundle.precedents,
      };
      repo.saveWorkspaceState(c, b, 'combat', next);
      return reply.send({ ...next, xpNote });
    },
  );

  app.post<{ Params: { c: string; b: string }; Body: { title?: string; checkLabel?: string; targetDc?: number; keywords?: string[] } }>(
    '/api/v1/campaigns/:c/:b/combat/stunt',
    async (request, reply) => {
      const { c, b } = request.params;
      const bundle = loadCombat(c, b);
      const title = request.body?.title?.trim() || 'Swing across sluice chain to flank';
      const checkLabel = request.body?.checkLabel?.trim() || 'Acrobatics';
      const targetDc = Number(request.body?.targetDc ?? 15);
      const preview = buildCreativeAdjudicationPreview({
        id: `stunt-${Date.now().toString(36)}`,
        title,
        normalOption: 'Take a standard move around the slick ledge.',
        actionCost: 'Move action',
        checkLabel,
        targetDc,
        successEffect: 'Gain flanking position without provoking opportunity attacks.',
        failureEffect: 'Land short of the square (no extra unearned injury).',
        duration: 'Instantaneous',
        scope: 'campaign-precedent',
      });
      const precedent: StuntPrecedent = {
        id: preview.id,
        revision: 0,
        keywords: request.body?.keywords ?? [checkLabel.toLowerCase(), 'stunt'],
        summary: `${title} (${checkLabel} DC ${targetDc})`,
        acceptedScope: 'campaign-precedent',
        ruleCitation: 'CRB:CreativeAdjudication',
      };
      const next: PersistedCombatBundle = {
        ...bundle,
        precedents: [...bundle.precedents, precedent],
      };
      repo.saveWorkspaceState(c, b, 'combat', next);
      return reply.send({ preview, precedents: next.precedents });
    },
  );

  // --- Economy, Light, XP, Difficulty & Story Ledger (Phases 07 & 08) ---
  app.get<{ Params: { c: string; b: string } }>('/api/v1/campaigns/:c/:b/ledger', async (request, reply) => {
    const { c, b } = request.params;
    const viewRes = repo.getPublicView(c, b);
    if (!viewRes.ok) return reply.code(404).send({ error: viewRes.error });
    return reply.send(sanitizeLedgerForPlayer(loadLedger(c, b)));
  });

  app.post<{ Params: { c: string; b: string }; Body: { lotId?: string } }>(
    '/api/v1/campaigns/:c/:b/ledger/sell',
    async (request, reply) => {
      const { c, b } = request.params;
      const ledger = loadLedger(c, b);
      const res = sellItemLot(ledger.economy, String(request.body?.lotId ?? ''), 50);
      if (!res.ok) return reply.code(409).send({ error: res.error });
      const next: PersistedLedger = { ...ledger, economy: res.value };
      repo.saveWorkspaceState(c, b, 'ledger', next);
      return reply.send(sanitizeLedgerForPlayer(next));
    },
  );

  app.post<{ Params: { c: string; b: string }; Body: { minutes?: number } }>(
    '/api/v1/campaigns/:c/:b/ledger/light-search',
    async (request, reply) => {
      const { c, b } = request.params;
      const ledger = loadLedger(c, b);
      const secs = Math.max(60, Number(request.body?.minutes ?? 30) * 60);
      const outcome = runTimedActivityWithLight(ledger.light, secs);
      const next: PersistedLedger = { ...ledger, light: outcome.lightSource };
      repo.saveWorkspaceState(c, b, 'ledger', next);
      return reply.send({ outcome, ledger: sanitizeLedgerForPlayer(next) });
    },
  );

  app.post<{ Params: { c: string; b: string }; Body: { kind?: 'objective' | 'bonus'; key?: string; amountXp?: number; method?: string } }>(
    '/api/v1/campaigns/:c/:b/ledger/xp',
    async (request, reply) => {
      const { c, b } = request.params;
      const ledger = loadLedger(c, b);
      const key = request.body?.key?.trim() || 'obj-gate-watch';
      const amountXp = Number(request.body?.amountXp ?? 600);
      const method = request.body?.method?.trim() || 'diplomacy';
      const rw = toRewardLedger(ledger.rewards);
      const res =
        request.body?.kind === 'bonus'
          ? awardDistinctBonusXp(rw, key, amountXp, method)
          : awardObjectiveXp(rw, key, amountXp, method);
      if (!res.ok) return reply.code(409).send({ error: res.error });
      const next: PersistedLedger = {
        ...ledger,
        rewards: {
          claimedObjectiveKeys: [...res.value.claimedObjectiveKeys],
          claimedBonusKeys: [...res.value.claimedBonusKeys],
          totalPartyXpPool: res.value.totalPartyXpPool,
          awards: [...res.value.awards],
        },
      };
      repo.saveWorkspaceState(c, b, 'ledger', next);
      return reply.send(sanitizeLedgerForPlayer(next));
    },
  );

  app.post<{ Params: { c: string; b: string }; Body: { axis?: keyof DifficultySettings; value?: string } }>(
    '/api/v1/campaigns/:c/:b/ledger/difficulty',
    async (request, reply) => {
      const { c, b } = request.params;
      const ledger = loadLedger(c, b);
      const axis = request.body?.axis;
      const value = request.body?.value;
      if (axis !== 'death' && axis !== 'tactics' && axis !== 'balance') {
        return reply.code(400).send({ error: { code: 'INVALID_INPUT', message: 'Invalid difficulty axis.' } });
      }
      const nextDiff = updateDifficultyAxis(ledger.difficulty, axis, value as never);
      const next: PersistedLedger = { ...ledger, difficulty: nextDiff };
      repo.saveWorkspaceState(c, b, 'ledger', next);
      return reply.send(sanitizeLedgerForPlayer(next));
    },
  );

  app.post<{ Params: { c: string; b: string }; Body: { npcId?: string; newTier?: 'named' | 'recurring' | 'major'; note?: string } }>(
    '/api/v1/campaigns/:c/:b/ledger/npc/promote',
    async (request, reply) => {
      const { c, b } = request.params;
      const ledger = loadLedger(c, b);
      const res = promoteNpc(
        ledger.story,
        String(request.body?.npcId ?? 'npc-ferryman'),
        request.body?.newTier ?? 'recurring',
        request.body?.note,
      );
      if (!res.ok) return reply.code(404).send({ error: res.error });
      const next: PersistedLedger = { ...ledger, story: res.value };
      repo.saveWorkspaceState(c, b, 'ledger', next);
      return reply.send(sanitizeLedgerForPlayer(next));
    },
  );

  app.post<{ Params: { c: string; b: string }; Body: { guess?: string } }>(
    '/api/v1/campaigns/:c/:b/ledger/deduction',
    async (request, reply) => {
      const { c, b } = request.params;
      const ledger = loadLedger(c, b);
      const res = evaluateEarlyDeduction(ledger.story, 'truth-forged-manifest', String(request.body?.guess ?? ''));
      if (!res.ok) return reply.code(404).send({ error: res.error });
      return reply.send({ deduction: res.value, ledger: sanitizeLedgerForPlayer(ledger) });
    },
  );

  // --- Character Level-Up Persistence (Phase 06) ---
  app.post<{
    Params: { c: string; b: string; actorId: string };
    Body: { newFeatLabel?: string; hpGain?: number; enabledPacks?: string[] };
  }>('/api/v1/campaigns/:c/:b/characters/:actorId/level-up', async (request, reply) => {
    const { c, b, actorId } = request.params;
    const viewRes = repo.getPublicView(c, b);
    if (!viewRes.ok) return reply.code(404).send({ error: viewRes.error });
    const actor = viewRes.value.party.find((a) => a.id === actorId);
    if (!actor) return reply.code(404).send({ error: { code: 'NOT_FOUND', message: `Actor "${actorId}" not found.` } });

    const savedOverrides = repo.getWorkspaceState<Record<string, CharacterBuildDocument>>(c, b, 'char-docs') ?? {};
    const live = savedOverrides[actorId] ?? buildCharacterWorkbenchDoc(actor);
    const nextLevel = live.level + 1;
    const hpGain = Math.max(1, Math.min(20, Number(request.body?.hpGain ?? 8)));
    const featLabel = request.body?.newFeatLabel?.trim() || `Level ${nextLevel} Toughness`;

    const proposed: CharacterBuildDocument = {
      ...live,
      level: nextLevel,
      baseMaxHp: live.baseMaxHp + hpGain,
      currentHp: live.currentHp + hpGain,
      baseBab: live.baseBab + 1,
      choices: [
        ...live.choices,
        {
          id: `lv-${nextLevel}-feat-${Date.now().toString(36)}`,
          kind: 'feat',
          label: featLabel,
          packId: 'core-pf1',
          atLevel: nextLevel,
        },
      ],
    };

    const enabledPacks = request.body?.enabledPacks ?? ['core-pf1', 'unchained-rogue', 'portfolio-grants', 'bellwater-campaign'];
    const validated = commitCharacterDraft(live, proposed, enabledPacks);
    if (!validated.ok) return reply.code(422).send({ error: validated.error });

    savedOverrides[actorId] = validated.value;
    repo.saveWorkspaceState(c, b, 'char-docs', savedOverrides);
    return reply.send({
      document: validated.value,
      derived: computeDerivedCharacterStats(validated.value),
    });
  });

  // --- Local Asset Catalog (Phase 12) ---
  app.get<{ Params: { c: string } }>('/api/v1/campaigns/:c/assets', async (request, reply) => {
    const { c } = request.params;
    if (!isValidIdentifier(c)) return reply.code(400).send({ error: { code: 'INVALID_INPUT', message: 'Invalid campaign ID.' } });
    return reply.send({ assets: repo.listLocalAssets(c) });
  });

  app.post<{
    Params: { c: string };
    Body: { name?: string; category?: string; mime?: string; pixelsPerSquare?: number; tags?: string[]; dataBase64?: string };
  }>('/api/v1/campaigns/:c/assets', async (request, reply) => {
    const { c } = request.params;
    if (!isValidIdentifier(c)) return reply.code(400).send({ error: { code: 'INVALID_INPUT', message: 'Invalid campaign ID.' } });
    const mime = request.body?.mime ?? 'image/svg+xml';
    if (!['image/png', 'image/webp', 'image/jpeg', 'image/svg+xml'].includes(mime)) {
      return reply.code(400).send({ error: { code: 'INVALID_INPUT', message: `Unsupported media type "${mime}".` } });
    }
    const rawBase64 = request.body?.dataBase64 ?? Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="50" height="50"><circle cx="25" cy="25" r="20" fill="#e09f3e"/></svg>').toString('base64');
    const bytes = Buffer.from(rawBase64, 'base64');
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    const id = `asset-${sha256.slice(0, 12)}`;
    const saved = repo.saveLocalAsset({
      id,
      campaign: c,
      category: request.body?.category ?? 'token',
      name: request.body?.name?.trim() || 'Custom Asset',
      mime,
      sha256,
      pixelsPerSquare: Number(request.body?.pixelsPerSquare ?? 50),
      hasAlpha: mime !== 'image/jpeg',
      tags: Array.isArray(request.body?.tags) ? request.body.tags : ['local'],
      dataBase64: rawBase64,
    });
    if (!saved.ok) return reply.code(500).send({ error: saved.error });
    return reply.code(201).send({ id, sha256, assets: repo.listLocalAssets(c) });
  });

  app.get<{ Params: { c: string; assetId: string } }>('/api/v1/campaigns/:c/assets/:assetId/content', async (request, reply) => {
    const { c, assetId } = request.params;
    const found = repo.getLocalAssetBytes(c, assetId);
    if (!found) return reply.code(404).send({ error: { code: 'NOT_FOUND', message: 'Asset not found.' } });
    return reply.header('Content-Type', found.mime).header('Cache-Control', 'public, max-age=86400, immutable').send(found.bytes);
  });

  // --- One-Click Online SQLite Backup (Phase 17) ---
  app.post('/api/v1/local/backup', async (_request, reply) => {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const targetPath = join(backupDir, `lanternfall-${stamp}.sqlite3`);
    const res = await repo.backupTo(targetPath);
    if (!res.ok) return reply.code(500).send({ error: res.error });
    return reply.code(201).send({ ok: true, backupPath: res.value });
  });
}
