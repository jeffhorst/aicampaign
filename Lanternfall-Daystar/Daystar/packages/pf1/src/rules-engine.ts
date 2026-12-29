import { type ModifierTerm, type Result, err, ok } from '@lanternfall/contracts';
import { validateFacesForDice } from './checks.js';

export type Pf1BonusType =
  | 'untyped'
  | 'dodge'
  | 'circumstance'
  | 'penalty'
  | 'enhancement'
  | 'morale'
  | 'deflection'
  | 'armor'
  | 'shield'
  | 'natural-armor'
  | 'resistance'
  | 'luck'
  | 'insight'
  | 'sacred'
  | 'profane'
  | 'competence'
  | 'alchemical'
  | 'size'
  | 'trait'
  | 'bab'
  | 'ability';

export interface TypedModifierInput {
  readonly label: string;
  readonly value: number;
  readonly bonusType: Pf1BonusType;
  readonly sourceId: string;
  readonly sourceLabel: string;
  readonly active?: boolean;
  readonly targetMatches?: boolean;
  readonly expired?: boolean;
}

/**
 * PF1e ability modifier: floor((score - 10) / 2).
 * Handles negative odd scores accurately (e.g. score 7 -> -2, score 9 -> -1).
 */
export function abilityModifier(score: number): number {
  return Math.floor((score - 10) / 2);
}

const STACKING_BONUS_TYPES = new Set<Pf1BonusType>(['untyped', 'dodge', 'circumstance', 'penalty', 'bab', 'ability']);

/**
 * Deterministic PF1e typed stacking resolver.
 * Filters inactive/wrong-target/expired effects first, resolves non-stacking bonus types
 * (highest positive bonus wins per type), blocks repeated identical sourceId stacking,
 * and preserves suppressed rows in the returned ModifierTerm array for full auditability.
 */
export function stackTypedTerms(inputs: readonly TypedModifierInput[]): {
  readonly total: number;
  readonly terms: readonly ModifierTerm[];
} {
  const results: ModifierTerm[] = [];
  const bestByType = new Map<Pf1BonusType, { index: number; value: number }>();
  const seenSourceIds = new Set<string>();

  for (const item of inputs) {
    if (item.active === false || item.targetMatches === false || item.expired === true) {
      results.push({
        label: `${item.label} [${item.bonusType}] (inactive/expired)`,
        value: item.value,
        applied: false,
        source: item.sourceLabel,
      });
      continue;
    }

    if (seenSourceIds.has(item.sourceId)) {
      results.push({
        label: `${item.label} [${item.bonusType}] (duplicate source)`,
        value: item.value,
        applied: false,
        source: item.sourceLabel,
      });
      continue;
    }
    seenSourceIds.add(item.sourceId);

    if (item.value < 0 || STACKING_BONUS_TYPES.has(item.bonusType)) {
      results.push({
        label: `${item.label} [${item.bonusType}]`,
        value: item.value,
        applied: true,
        source: item.sourceLabel,
      });
      continue;
    }

    const prev = bestByType.get(item.bonusType);
    if (!prev) {
      const idx = results.length;
      results.push({
        label: `${item.label} [${item.bonusType}]`,
        value: item.value,
        applied: true,
        source: item.sourceLabel,
      });
      bestByType.set(item.bonusType, { index: idx, value: item.value });
    } else if (item.value > prev.value) {
      // Suppress previous smaller bonus of same type
      const old = results[prev.index]!;
      results[prev.index] = {
        ...old,
        label: `${old.label} (suppressed by higher ${item.bonusType})`,
        applied: false,
      };
      const idx = results.length;
      results.push({
        label: `${item.label} [${item.bonusType}]`,
        value: item.value,
        applied: true,
        source: item.sourceLabel,
      });
      bestByType.set(item.bonusType, { index: idx, value: item.value });
    } else {
      results.push({
        label: `${item.label} [${item.bonusType}] (suppressed by existing ${item.bonusType})`,
        value: item.value,
        applied: false,
        source: item.sourceLabel,
      });
    }
  }

  const total = results.reduce((sum, t) => (t.applied ? sum + t.value : sum), 0);
  return { total, terms: results };
}

export interface SkillCheckInput {
  readonly skillName: string;
  readonly d20Face: number;
  readonly trainedOnly: boolean;
  readonly ranks: number;
  readonly dc: number;
  readonly terms: readonly TypedModifierInput[];
}

export interface SkillCheckOutcome {
  readonly skillName: string;
  readonly d20Face: number;
  readonly modifierTotal: number;
  readonly total: number;
  readonly dc: number;
  readonly succeeded: boolean;
  readonly terms: readonly ModifierTerm[];
  readonly note: string;
}

/**
 * PF1e skill check: NO natural 1 auto-fail and NO natural 20 auto-success!
 */
export function evaluateSkillCheck(input: SkillCheckInput): Result<SkillCheckOutcome> {
  const faceOk = validateFacesForDice([20], [input.d20Face]);
  if (!faceOk.ok) return faceOk;
  if (input.trainedOnly && input.ranks <= 0) {
    return err({
      code: 'ILLEGAL_ACTION',
      message: `${input.skillName} is trained-only and the actor has 0 ranks.`,
    });
  }
  const stacked = stackTypedTerms(input.terms);
  const total = input.d20Face + stacked.total;
  const succeeded = total >= input.dc;
  return ok({
    skillName: input.skillName,
    d20Face: input.d20Face,
    modifierTotal: stacked.total,
    total,
    dc: input.dc,
    succeeded,
    terms: stacked.terms,
    note:
      input.d20Face === 1 && succeeded
        ? 'Natural 1 on a skill check is not an automatic failure in PF1e; total met DC.'
        : succeeded
          ? `Success (${total} vs DC ${input.dc}).`
          : `Failure (${total} vs DC ${input.dc}).`,
  });
}

export interface OpposedCheckOutcome {
  readonly winner: 'actor' | 'opponent' | 'tie-reroll-required';
  readonly actorTotal: number;
  readonly opponentTotal: number;
  readonly actorModifier: number;
  readonly opponentModifier: number;
  readonly actorTerms: readonly ModifierTerm[];
  readonly opponentTerms: readonly ModifierTerm[];
  readonly reason: string;
}

/**
 * PF1e opposed check tie-breaker: higher total wins; on equal total, higher modifier wins;
 * if modifiers are also equal, a reroll is required.
 */
export function evaluateOpposedCheck(input: {
  readonly actorFace: number;
  readonly actorTerms: readonly TypedModifierInput[];
  readonly opponentFace: number;
  readonly opponentTerms: readonly TypedModifierInput[];
}): Result<OpposedCheckOutcome> {
  const f1 = validateFacesForDice([20], [input.actorFace]);
  if (!f1.ok) return f1;
  const f2 = validateFacesForDice([20], [input.opponentFace]);
  if (!f2.ok) return f2;

  const aStack = stackTypedTerms(input.actorTerms);
  const oStack = stackTypedTerms(input.opponentTerms);
  const actorTotal = input.actorFace + aStack.total;
  const opponentTotal = input.opponentFace + oStack.total;

  let winner: OpposedCheckOutcome['winner'];
  let reason: string;
  if (actorTotal > opponentTotal) {
    winner = 'actor';
    reason = `Actor total ${actorTotal} exceeds opponent ${opponentTotal}.`;
  } else if (opponentTotal > actorTotal) {
    winner = 'opponent';
    reason = `Opponent total ${opponentTotal} exceeds actor ${actorTotal}.`;
  } else if (aStack.total > oStack.total) {
    winner = 'actor';
    reason = `Tied at ${actorTotal}; actor wins tie-breaker with higher modifier (+${aStack.total} vs +${oStack.total}).`;
  } else if (oStack.total > aStack.total) {
    winner = 'opponent';
    reason = `Tied at ${actorTotal}; opponent wins tie-breaker with higher modifier (+${oStack.total} vs +${aStack.total}).`;
  } else {
    winner = 'tie-reroll-required';
    reason = `Tied at ${actorTotal} with identical modifiers (+${aStack.total}); reroll required per PF1e opposed check rules.`;
  }

  return ok({
    winner,
    actorTotal,
    opponentTotal,
    actorModifier: aStack.total,
    opponentModifier: oStack.total,
    actorTerms: aStack.terms,
    opponentTerms: oStack.terms,
    reason,
  });
}

export interface DamageComponent {
  readonly label: string;
  readonly dice: readonly number[];
  readonly faces: readonly number[];
  readonly flatBonus: number;
  readonly damageType: string;
  readonly multipliesOnCrit: boolean;
}

export interface AttackResolutionInput {
  readonly attackerLabel: string;
  readonly targetLabel: string;
  readonly attackFace: number;
  readonly attackTerms: readonly TypedModifierInput[];
  readonly targetAc: number;
  readonly defenseMode: 'normal' | 'touch' | 'flat-footed';
  readonly critMinFace: number; // e.g. 20, 19, 18
  readonly critMultiplier: number; // e.g. 2, 3, 4
  readonly confirmFace?: number;
  readonly confirmTerms?: readonly TypedModifierInput[];
  readonly damageComponents: readonly DamageComponent[];
  readonly extraCritDamageFaces?: readonly (readonly number[])[];
  readonly targetPriorHp: number;
  readonly targetTempHp?: number;
  readonly targetDr?: { readonly amount: number; readonly bypassed: boolean; readonly label: string };
  readonly energyResistances?: Readonly<Record<string, number>>;
}

export interface AttackResolutionOutcome {
  readonly hit: boolean;
  readonly naturalOneMiss: boolean;
  readonly naturalTwentyHit: boolean;
  readonly threatenedCrit: boolean;
  readonly confirmedCrit: boolean;
  readonly attackTotal: number;
  readonly confirmTotal?: number;
  readonly targetAc: number;
  readonly defenseMode: 'normal' | 'touch' | 'flat-footed';
  readonly attackTerms: readonly ModifierTerm[];
  readonly rawDamage: number;
  readonly mitigatedByDr: number;
  readonly mitigatedByResistance: number;
  readonly finalHpDamage: number;
  readonly targetPriorHp: number;
  readonly targetResultingHp: number;
  readonly targetRemainingTempHp: number;
  readonly receiptSummary: string;
}

export function evaluateAttackSequence(input: AttackResolutionInput): Result<AttackResolutionOutcome> {
  const fAtk = validateFacesForDice([20], [input.attackFace]);
  if (!fAtk.ok) return fAtk;

  const atkStack = stackTypedTerms(input.attackTerms);
  const attackTotal = input.attackFace + atkStack.total;
  const naturalOneMiss = input.attackFace === 1;
  const naturalTwentyHit = input.attackFace === 20;
  const hit = !naturalOneMiss && (naturalTwentyHit || attackTotal >= input.targetAc);

  if (!hit) {
    return ok({
      hit: false,
      naturalOneMiss,
      naturalTwentyHit: false,
      threatenedCrit: false,
      confirmedCrit: false,
      attackTotal,
      targetAc: input.targetAc,
      defenseMode: input.defenseMode,
      attackTerms: atkStack.terms,
      rawDamage: 0,
      mitigatedByDr: 0,
      mitigatedByResistance: 0,
      finalHpDamage: 0,
      targetPriorHp: input.targetPriorHp,
      targetResultingHp: input.targetPriorHp,
      targetRemainingTempHp: input.targetTempHp ?? 0,
      receiptSummary: `${input.attackerLabel} rolled d20 [${input.attackFace}] + ${atkStack.total} = ${attackTotal} vs ${input.defenseMode} AC ${input.targetAc} -> Miss.`,
    });
  }

  const threatenedCrit = input.attackFace >= input.critMinFace;
  let confirmedCrit = false;
  let confirmTotal: number | undefined;

  if (threatenedCrit && input.confirmFace !== undefined) {
    const fConf = validateFacesForDice([20], [input.confirmFace]);
    if (!fConf.ok) return fConf;
    const confTerms = input.confirmTerms ?? input.attackTerms;
    const confStack = stackTypedTerms(confTerms);
    confirmTotal = input.confirmFace + confStack.total;
    confirmedCrit = input.confirmFace !== 1 && (input.confirmFace === 20 || confirmTotal >= input.targetAc);
  }

  // Compute raw damage per component, applying crit multiplier ONLY to eligible components
  let physicalRaw = 0;
  const energyRawByType = new Map<string, number>();

  for (let i = 0; i < input.damageComponents.length; i += 1) {
    const comp = input.damageComponents[i]!;
    if (comp.dice.length > 0) {
      const fDmg = validateFacesForDice(comp.dice, comp.faces);
      if (!fDmg.ok) return fDmg;
    }
    const baseDiceSum = comp.faces.reduce((s, v) => s + v, 0);
    let compTotal = baseDiceSum + comp.flatBonus;

    if (confirmedCrit && comp.multipliesOnCrit && input.critMultiplier > 1) {
      const extraRolls = input.extraCritDamageFaces?.[i];
      if (extraRolls && extraRolls.length > 0) {
        compTotal += extraRolls.reduce((s, v) => s + v, 0) + comp.flatBonus * (input.critMultiplier - 1);
      } else {
        // Deterministic fallback if extra crit faces not provided: multiply flat + base dice
        compTotal = compTotal * input.critMultiplier;
      }
    }

    const lowerType = comp.damageType.toLowerCase();
    if (lowerType === 'slashing' || lowerType === 'piercing' || lowerType === 'bludgeoning') {
      physicalRaw += compTotal;
    } else {
      energyRawByType.set(lowerType, (energyRawByType.get(lowerType) ?? 0) + compTotal);
    }
  }

  const rawDamage = physicalRaw + [...energyRawByType.values()].reduce((s, v) => s + v, 0);

  // Apply DR to physical damage only
  let mitigatedByDr = 0;
  let physicalAfterDr = physicalRaw;
  if (input.targetDr && !input.targetDr.bypassed && physicalRaw > 0) {
    mitigatedByDr = Math.min(physicalRaw, input.targetDr.amount);
    physicalAfterDr = physicalRaw - mitigatedByDr;
  }

  // Apply energy resistances
  let mitigatedByResistance = 0;
  let energyAfterRes = 0;
  for (const [eType, amount] of energyRawByType.entries()) {
    const resist = input.energyResistances?.[eType] ?? 0;
    const blocked = Math.min(amount, resist);
    mitigatedByResistance += blocked;
    energyAfterRes += amount - blocked;
  }

  const postMitigationDamage = Math.max(0, physicalAfterDr + energyAfterRes);
  const startTemp = Math.max(0, input.targetTempHp ?? 0);
  const absorbedByTemp = Math.min(startTemp, postMitigationDamage);
  const targetRemainingTempHp = startTemp - absorbedByTemp;
  const finalHpDamage = postMitigationDamage - absorbedByTemp;
  const targetResultingHp = input.targetPriorHp - finalHpDamage;

  const critText = confirmedCrit
    ? ` (Critical x${input.critMultiplier} confirmed: ${confirmTotal} vs AC ${input.targetAc})`
    : threatenedCrit
      ? ` (Threat not confirmed: ${confirmTotal ?? 'unrolled'} vs AC ${input.targetAc})`
      : '';

  return ok({
    hit: true,
    naturalOneMiss: false,
    naturalTwentyHit,
    threatenedCrit,
    confirmedCrit,
    attackTotal,
    ...(confirmTotal !== undefined ? { confirmTotal } : {}),
    targetAc: input.targetAc,
    defenseMode: input.defenseMode,
    attackTerms: atkStack.terms,
    rawDamage,
    mitigatedByDr,
    mitigatedByResistance,
    finalHpDamage,
    targetPriorHp: input.targetPriorHp,
    targetResultingHp,
    targetRemainingTempHp,
    receiptSummary: `${input.attackerLabel} d20 [${input.attackFace}] + ${atkStack.total} = ${attackTotal} vs ${input.defenseMode} AC ${input.targetAc} -> Hit${critText}. Raw damage ${rawDamage}${mitigatedByDr > 0 ? ` - ${mitigatedByDr} DR` : ''}${mitigatedByResistance > 0 ? ` - ${mitigatedByResistance} Resist` : ''} = ${finalHpDamage} HP (${input.targetLabel} HP ${input.targetPriorHp} -> ${targetResultingHp}).`,
  });
}
