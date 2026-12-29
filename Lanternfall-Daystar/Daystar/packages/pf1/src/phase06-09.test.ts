import { describe, expect, it } from 'vitest';
import {
  type CharacterBuildDocument,
  advanceCombatTurn,
  commitCharacterDraft,
  computeDerivedCharacterStats,
  computePathCostFeet,
  moveCombatant,
  reconcilePortfolioReimport,
  resolveCombatEncounter,
  startCombat,
} from './index.js';

function makeSampleMartial(): CharacterBuildDocument {
  return {
    schemaVersion: 1,
    id: 'nuim',
    name: 'Nuim Daystar',
    role: 'hero',
    controller: 'human',
    level: 2,
    xp: 2000,
    className: 'Paladin',
    baseScores: {
      Strength: 18,
      Dexterity: 12,
      Constitution: 14,
      Intelligence: 14,
      Wisdom: 14,
      Charisma: 17,
    },
    baseBab: 2,
    baseSaves: { Fort: 3, Ref: 0, Will: 3 },
    baseMaxHp: 24,
    currentHp: 19, // injured mid-adventure
    choices: [
      {
        id: 'prof-greatsword',
        kind: 'class-level',
        label: 'Martial Weapon Proficiency (Greatsword)',
        packId: 'core-pf1',
        atLevel: 1,
      },
      {
        id: 'feat-wf-greatsword',
        kind: 'feat',
        label: 'Weapon Focus (Greatsword)',
        packId: 'core-pf1',
        atLevel: 1,
        prerequisites: ['prof-greatsword'],
        modifiers: [
          {
            label: 'Attack: Weapon Focus',
            value: 1,
            bonusType: 'untyped',
            sourceId: 'feat-wf-greatsword',
            sourceLabel: 'Weapon Focus',
          },
        ],
      },
    ],
    equipment: [
      {
        id: 'mw-breastplate',
        name: 'Masterwork Breastplate',
        slot: 'armor',
        equipped: true,
        massHundredthsLb: 3000,
        modifiers: [
          {
            label: 'AC: Breastplate',
            value: 6,
            bonusType: 'armor',
            sourceId: 'eq-breastplate',
            sourceLabel: 'Masterwork Breastplate',
          },
        ],
      },
      {
        id: 'cloak-res-1',
        name: 'Cloak of Resistance +1',
        slot: 'shoulders',
        equipped: true,
        massHundredthsLb: 100,
        modifiers: [
          {
            label: 'Save: Cloak of Resistance',
            value: 1,
            bonusType: 'resistance',
            sourceId: 'eq-cloak',
            sourceLabel: 'Cloak of Resistance +1',
          },
        ],
      },
    ],
    temporaryEffects: [
      {
        id: 'eff-shield-of-faith',
        label: 'Shield of Faith +2',
        sourceActorId: 'sonya',
        startRound: 1,
        durationRounds: 2,
        expiresOnSourceTurn: true,
        expired: false,
        modifiers: [
          {
            label: 'AC: Shield of Faith',
            value: 2,
            bonusType: 'deflection',
            sourceId: 'spell-sof',
            sourceLabel: 'Shield of Faith',
          },
        ],
      },
    ],
    approvedOverrides: ['Mauve Disable Device +12; Quinn Universalist'],
  };
}

describe('Phase 06 (Characters · C04) & Phase 09 (Combat · C02, C03)', () => {
  it('C04 Advancement: removing a prerequisite in a draft rejects with explicit issue and keeps live character unchanged', () => {
    const live = makeSampleMartial();
    const statsBefore = computeDerivedCharacterStats(live);
    // AC = 10 + 1 Dex + 6 armor + 2 deflection = 19; Fort = 3 + 2 Con + 1 resistance = 6
    expect(statsBefore.ac).toBe(19);
    expect(statsBefore.saves.Fort).toBe(6);

    // Draft removes prof-greatsword while keeping dependent feat-wf-greatsword
    const brokenDraft: CharacterBuildDocument = {
      ...live,
      choices: live.choices.filter((c) => c.id !== 'prof-greatsword'),
    };
    const commitRes = commitCharacterDraft(live, brokenDraft, ['core-pf1']);
    expect(commitRes.ok).toBe(false);
    if (!commitRes.ok) {
      expect(commitRes.error.message).toContain('prof-greatsword');
    }

    // Equipment removal & buff expiry recompute totals cleanly
    const unequippedAndExpired: CharacterBuildDocument = {
      ...live,
      equipment: live.equipment.map((e) => (e.id === 'mw-breastplate' ? { ...e, equipped: false } : e)),
      temporaryEffects: live.temporaryEffects.map((ef) => ({ ...ef, expired: true })),
    };
    const statsAfter = computeDerivedCharacterStats(unequippedAndExpired);
    expect(statsAfter.ac).toBe(11); // 10 + 1 Dex only
  });

  it('Re-importing an approved export twice preserves currentHp, overrides, and adds zero duplicate bonuses', () => {
    const live = makeSampleMartial();
    const olderExport: CharacterBuildDocument = {
      ...live,
      currentHp: 24, // full HP in static export — MUST NOT heal injured live character!
      approvedOverrides: [],
    };
    const first = reconcilePortfolioReimport(live, olderExport);
    const second = reconcilePortfolioReimport(first.merged, olderExport);
    expect(second.merged.currentHp).toBe(19);
    expect(second.merged.approvedOverrides).toEqual(live.approvedOverrides);
    expect(second.merged.choices).toHaveLength(live.choices.length);
    expect(second.skippedDuplicateChoiceIds).toHaveLength(live.choices.length);
  });

  it('C02 Timing: 2 open diagonals + 1 straight = 20 ft; 1 difficult diagonal alone = 15 ft', () => {
    const openPath = computePathCostFeet([
      { dx: 1, dy: 1, difficult: false }, // 5 ft
      { dx: 1, dy: 1, difficult: false }, // 10 ft
      { dx: 1, dy: 0, difficult: false }, // 5 ft
    ]);
    expect(openPath).toBe(20);

    const difficultDiag = computePathCostFeet([{ dx: 1, dy: 1, difficult: true }]);
    expect(difficultDiag).toBe(15);
  });

  it('C03 Expiry: 4-person party completing 10 rounds = 60 seconds total; source-turn effect expires exactly once', () => {
    const makeMember = (id: string, init: number, withBuff = false) => ({
      id,
      name: id,
      team: 'party' as const,
      controller: id === 'nuim' ? ('human' as const) : ('AI' as const),
      initiativeTotal: init,
      initiativeMod: 2,
      hp: 20,
      maxHp: 20,
      x: 0,
      y: 0,
      speedFeet: 30,
      awareInSurprise: true,
      delayed: false,
      actionsUsed: { standard: false, move: false, swift: false, fiveFootStep: false },
      effects: withBuff
        ? [
            {
              id: 'bless-1',
              label: 'Bless',
              sourceActorId: 'sonya',
              startRound: 1,
              durationRounds: 3,
              expiresOnSourceTurn: true,
              expired: false,
              modifiers: [],
            },
          ]
        : [],
    });

    let combat = startCombat({
      encounterId: 'enc-bridge',
      objectiveKey: 'obj-bridge-crossing',
      combatants: [
        makeMember('mauve', 18),
        makeMember('quinn', 15),
        makeMember('sonya', 12),
        makeMember('nuim', 10, true),
      ],
    });

    // Move Mauve 2 open diagonals + 1 straight (20 ft <= 30 ft speed)
    const moved = moveCombatant(combat, 'mauve', [
      { dx: 1, dy: 1, difficult: false },
      { dx: 1, dy: 1, difficult: false },
      { dx: 1, dy: 0, difficult: false },
    ]);
    expect(moved.ok).toBe(true);
    if (moved.ok) {
      expect(moved.value.costFeet).toBe(20);
      combat = moved.value.nextState;
    }

    // Complete 10 full rounds across 4 combatants = 40 turn advances
    for (let i = 0; i < 40; i += 1) {
      combat = advanceCombatTurn(combat);
    }

    expect(combat.elapsedCombatSeconds).toBe(60);
    expect(combat.round).toBe(11);
    // Source-turn effect expired EXACTLY ONCE on round 4 (1 + 3) when Sonya's turn began
    expect(combat.expiredEffectLog).toHaveLength(1);
    expect(combat.expiredEffectLog[0]).toEqual({ effectId: 'bless-1', expiredOnRound: 4, actorId: 'nuim' });

    const ended = resolveCombatEncounter(combat, 'victory-nonviolent');
    expect(ended.active).toBe(false);
    expect(ended.resolution).toBe('victory-nonviolent');
  });
});
