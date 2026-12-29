import { type Result, err, ok } from '@lanternfall/contracts';
import { computeStepCostFeet } from '@lanternfall/maps';
import type { TemporaryEffect } from './characters.js';

export interface CombatantState {
  readonly id: string;
  readonly name: string;
  readonly team: 'party' | 'enemy' | 'neutral';
  readonly controller: 'human' | 'AI';
  readonly initiativeTotal: number;
  readonly initiativeMod: number;
  readonly hp: number;
  readonly maxHp: number;
  readonly x: number;
  readonly y: number;
  readonly speedFeet: number;
  readonly awareInSurprise: boolean;
  readonly delayed: boolean;
  readonly readiedAction?: { readonly trigger: string; readonly actionLabel: string };
  readonly actionsUsed: {
    readonly standard: boolean;
    readonly move: boolean;
    readonly swift: boolean;
    readonly fiveFootStep: boolean;
  };
  readonly effects: readonly TemporaryEffect[];
}

export interface CombatState {
  readonly encounterId: string;
  readonly objectiveKey: string;
  readonly active: boolean;
  readonly round: number;
  readonly elapsedCombatSeconds: number;
  readonly activeTurnIndex: number;
  readonly turnOrder: readonly string[];
  readonly combatants: Readonly<Record<string, CombatantState>>;
  readonly expiredEffectLog: readonly { readonly effectId: string; readonly expiredOnRound: number; readonly actorId: string }[];
  readonly resolution?: 'victory-combat' | 'victory-nonviolent' | 'retreat';
}

export function startCombat(options: {
  readonly encounterId: string;
  readonly objectiveKey: string;
  readonly combatants: readonly CombatantState[];
}): CombatState {
  const sorted = [...options.combatants].sort((a, b) => {
    if (b.initiativeTotal !== a.initiativeTotal) return b.initiativeTotal - a.initiativeTotal;
    if (b.initiativeMod !== a.initiativeMod) return b.initiativeMod - a.initiativeMod;
    return a.id.localeCompare(b.id);
  });

  const map: Record<string, CombatantState> = {};
  for (const c of sorted) {
    map[c.id] = c;
  }

  return {
    encounterId: options.encounterId,
    objectiveKey: options.objectiveKey,
    active: true,
    round: 1,
    elapsedCombatSeconds: 0,
    activeTurnIndex: 0,
    turnOrder: sorted.map((c) => c.id),
    combatants: map,
    expiredEffectLog: [],
  };
}

/**
 * Advances one actor's turn in combat.
 * Each full round (all combatants acting once) adds exactly 6 seconds (C03: 10 rounds = 60 seconds).
 * Source-turn effects expire EXACTLY ONCE when the source actor's turn begins at startRound + durationRounds.
 */
export function advanceCombatTurn(state: CombatState): CombatState {
  if (!state.active || state.turnOrder.length === 0) return state;

  let nextIndex = state.activeTurnIndex + 1;
  let nextRound = state.round;
  let nextElapsed = state.elapsedCombatSeconds;

  if (nextIndex >= state.turnOrder.length) {
    nextIndex = 0;
    nextRound += 1;
    nextElapsed += 6; // 1 full combat round = 6 seconds
  }

  const nextActorId = state.turnOrder[nextIndex]!;
  const newCombatants: Record<string, CombatantState> = {};
  const newExpired = [...state.expiredEffectLog];

  for (const [id, c] of Object.entries(state.combatants)) {
    const updatedEffects = c.effects.map((eff) => {
      const shouldExpireNow =
        !eff.expired &&
        eff.expiresOnSourceTurn &&
        eff.sourceActorId === nextActorId &&
        nextRound >= eff.startRound + eff.durationRounds;
      if (shouldExpireNow) {
        newExpired.push({ effectId: eff.id, expiredOnRound: nextRound, actorId: id });
        return { ...eff, expired: true };
      }
      return eff;
    });

    newCombatants[id] =
      id === nextActorId
        ? {
            ...c,
            effects: updatedEffects,
            actionsUsed: { standard: false, move: false, swift: false, fiveFootStep: false },
          }
        : { ...c, effects: updatedEffects };
  }

  return {
    ...state,
    round: nextRound,
    elapsedCombatSeconds: nextElapsed,
    activeTurnIndex: nextIndex,
    combatants: newCombatants,
    expiredEffectLog: newExpired,
  };
}

export interface GridMoveStep {
  readonly dx: -1 | 0 | 1;
  readonly dy: -1 | 0 | 1;
  readonly difficult: boolean;
}

/**
 * Computes exact PF1e path movement cost in feet (C02 Timing):
 * - 2 open diagonals + 1 straight = 5 + 10 + 5 = 20 ft
 * - 1 difficult diagonal alone = 15 ft
 */
export function computePathCostFeet(steps: readonly GridMoveStep[]): number {
  let total = 0;
  let priorDiagonals = 0;
  for (const step of steps) {
    const isDiagonal = step.dx !== 0 && step.dy !== 0;
    const res = computeStepCostFeet(isDiagonal, step.difficult, priorDiagonals);
    total += res.costFeet;
    priorDiagonals = res.nextDiagonals;
  }
  return total;
}

export function moveCombatant(
  state: CombatState,
  actorId: string,
  steps: readonly GridMoveStep[],
): Result<{ readonly nextState: CombatState; readonly costFeet: number }> {
  const actor = state.combatants[actorId];
  if (!actor) return err({ code: 'NOT_FOUND', message: `Combatant "${actorId}" not found.` });
  const costFeet = computePathCostFeet(steps);
  if (costFeet > actor.speedFeet) {
    return err({
      code: 'ILLEGAL_ACTION',
      message: `Move requires ${costFeet} ft, exceeding ${actor.name}'s ${actor.speedFeet} ft speed.`,
    });
  }
  let x = actor.x;
  let y = actor.y;
  for (const s of steps) {
    x += s.dx;
    y += s.dy;
  }
  return ok({
    costFeet,
    nextState: {
      ...state,
      combatants: {
        ...state.combatants,
        [actorId]: {
          ...actor,
          x,
          y,
          actionsUsed: { ...actor.actionsUsed, move: true },
        },
      },
    },
  });
}

export function resolveCombatEncounter(
  state: CombatState,
  resolution: 'victory-combat' | 'victory-nonviolent' | 'retreat',
): CombatState {
  return {
    ...state,
    active: false,
    resolution,
  };
}
