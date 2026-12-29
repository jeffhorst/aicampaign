import { type Result, err, ok } from '@lanternfall/contracts';

export interface DifficultySettings {
  readonly death: 'standard' | 'forgiving' | 'lethal';
  readonly tactics: 'narrative' | 'competent' | 'ruthless';
  readonly balance: 'story' | 'party-aware' | 'unscaled';
}

/**
 * C07 Danger: Independent difficulty axes — changing tactics never mutates death or balance.
 */
export function updateDifficultyAxis<K extends keyof DifficultySettings>(
  current: DifficultySettings,
  axis: K,
  value: DifficultySettings[K],
): DifficultySettings {
  return { ...current, [axis]: value };
}

export interface LightSourceState {
  readonly id: string;
  readonly label: string;
  readonly remainingSeconds: number;
  readonly reserveFlasks: number;
}

export interface TimedSearchOutcome {
  readonly completed: boolean;
  readonly elapsedSeconds: number;
  readonly stoppedReason?: string;
  readonly lightSource: LightSourceState;
}

/**
 * C06 Resources: A lamp with 18 minutes remaining during a 30-minute search stops cleanly
 * at 18 minutes and NEVER spends an extra oil flask automatically.
 */
export function runTimedActivityWithLight(
  light: LightSourceState,
  requestedSeconds: number,
): TimedSearchOutcome {
  if (light.remainingSeconds >= requestedSeconds) {
    return {
      completed: true,
      elapsedSeconds: requestedSeconds,
      lightSource: {
        ...light,
        remainingSeconds: light.remainingSeconds - requestedSeconds,
      },
    };
  }
  return {
    completed: false,
    elapsedSeconds: light.remainingSeconds,
    stoppedReason: `${light.label} ran dry after ${Math.floor(light.remainingSeconds / 60)} minutes; activity paused without spending a reserve flask.`,
    lightSource: {
      ...light,
      remainingSeconds: 0,
      reserveFlasks: light.reserveFlasks, // untouched!
    },
  };
}

export interface RewardLedger {
  readonly claimedObjectiveKeys: ReadonlySet<string>;
  readonly claimedBonusKeys: ReadonlySet<string>;
  readonly totalPartyXpPool: number;
  readonly awards: readonly {
    readonly key: string;
    readonly kind: 'objective' | 'bonus';
    readonly amountXp: number;
    readonly method: string;
  }[];
}

export function createEmptyRewardLedger(): RewardLedger {
  return {
    claimedObjectiveKeys: new Set(),
    claimedBonusKeys: new Set(),
    totalPartyXpPool: 0,
    awards: [],
  };
}

/**
 * C05 Rewards: Objective key can be awarded AT MOST ONCE regardless of resolution method
 * (diplomacy, combat, stealth). Distinct discovery/story bonuses are tracked separately.
 */
export function awardObjectiveXp(
  ledger: RewardLedger,
  objectiveKey: string,
  poolXp: number,
  method: string,
): Result<RewardLedger> {
  if (ledger.claimedObjectiveKeys.has(objectiveKey)) {
    return err({
      code: 'CONFLICT',
      message: `Objective "${objectiveKey}" was already awarded; duplicate XP rejected.`,
    });
  }
  const nextKeys = new Set(ledger.claimedObjectiveKeys);
  nextKeys.add(objectiveKey);
  return ok({
    ...ledger,
    claimedObjectiveKeys: nextKeys,
    totalPartyXpPool: ledger.totalPartyXpPool + poolXp,
    awards: [...ledger.awards, { key: objectiveKey, kind: 'objective', amountXp: poolXp, method }],
  });
}

export function awardDistinctBonusXp(
  ledger: RewardLedger,
  bonusKey: string,
  bonusXp: number,
  reason: string,
): Result<RewardLedger> {
  if (ledger.claimedBonusKeys.has(bonusKey)) {
    return err({
      code: 'CONFLICT',
      message: `Bonus "${bonusKey}" was already awarded.`,
    });
  }
  const nextKeys = new Set(ledger.claimedBonusKeys);
  nextKeys.add(bonusKey);
  return ok({
    ...ledger,
    claimedBonusKeys: nextKeys,
    totalPartyXpPool: ledger.totalPartyXpPool + bonusXp,
    awards: [...ledger.awards, { key: bonusKey, kind: 'bonus', amountXp: bonusXp, method: reason }],
  });
}

export interface WealthItemLot {
  readonly id: string;
  readonly name: string;
  readonly owner: string;
  readonly valueCp: number;
  readonly sold: boolean;
}

export interface PartyEconomyState {
  readonly treasuryCp: number;
  readonly lots: readonly WealthItemLot[];
}

/**
 * Sells an owned item lot at 50% standard PF1e resale value (exact integer cp)
 * and marks it sold so total party wealth never double-counts the item + coins!
 */
export function sellItemLot(
  economy: PartyEconomyState,
  lotId: string,
  resalePercent = 50,
): Result<PartyEconomyState> {
  const lot = economy.lots.find((l) => l.id === lotId);
  if (!lot) return err({ code: 'NOT_FOUND', message: `Lot "${lotId}" not found.` });
  if (lot.sold) return err({ code: 'CONFLICT', message: `Lot "${lotId}" was already sold.` });
  const proceedsCp = Math.floor((lot.valueCp * resalePercent) / 100);
  return ok({
    treasuryCp: economy.treasuryCp + proceedsCp,
    lots: economy.lots.map((l) => (l.id === lotId ? { ...l, sold: true } : l)),
  });
}

export function computePartyNetWealthCp(economy: PartyEconomyState): number {
  const unsoldItemsCp = economy.lots.filter((l) => !l.sold).reduce((sum, l) => sum + l.valueCp, 0);
  return economy.treasuryCp + unsoldItemsCp;
}
