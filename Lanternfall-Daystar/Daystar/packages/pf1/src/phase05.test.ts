import { describe, expect, it } from 'vitest';
import {
  PrecedentLog,
  RulePackRegistry,
  abilityModifier,
  buildCreativeAdjudicationPreview,
  evaluateAttackSequence,
  evaluateOpposedCheck,
  evaluateSkillCheck,
  stackTypedTerms,
} from './index.js';

describe('Phase 05: PF1e rule packs, transparent math, worked trace (C01), and dependency validation', () => {
  it('computes ability modifiers accurately including negative odd scores', () => {
    expect(abilityModifier(1)).toBe(-5);
    expect(abilityModifier(7)).toBe(-2);
    expect(abilityModifier(9)).toBe(-1);
    expect(abilityModifier(10)).toBe(0);
    expect(abilityModifier(11)).toBe(0);
    expect(abilityModifier(18)).toBe(4);
  });

  it('stacks typed bonuses per PF1e rules: two enhancement bonuses do not stack, dodge/circumstance stack', () => {
    const stacked = stackTypedTerms([
      { label: 'Magic Weapon +1', value: 1, bonusType: 'enhancement', sourceId: 'spell-mw', sourceLabel: 'Magic Weapon' },
      { label: 'Greater Magic Weapon +2', value: 2, bonusType: 'enhancement', sourceId: 'spell-gmw', sourceLabel: 'Greater Magic Weapon' },
      { label: 'Dodge feat', value: 1, bonusType: 'dodge', sourceId: 'feat-dodge', sourceLabel: 'Dodge' },
      { label: 'Haste dodge', value: 1, bonusType: 'dodge', sourceId: 'spell-haste', sourceLabel: 'Haste' },
      { label: 'Expired Bless', value: 1, bonusType: 'morale', sourceId: 'spell-bless', sourceLabel: 'Bless', expired: true },
    ]);
    // +2 enhancement (suppressed +1) + 1 dodge + 1 dodge = +4; expired Bless excluded
    expect(stacked.total).toBe(4);
    expect(stacked.terms.filter((t) => !t.applied)).toHaveLength(2);
  });

  it('natural 1 on a skill check is NOT an automatic failure', () => {
    const res = evaluateSkillCheck({
      skillName: 'Disable Device',
      d20Face: 1,
      trainedOnly: true,
      ranks: 2,
      dc: 12,
      terms: [{ label: 'Disable Device total', value: 12, bonusType: 'untyped', sourceId: 'sheet-dd', sourceLabel: 'Mauve sheet' }],
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value.total).toBe(13);
    expect(res.value.succeeded).toBe(true);
    expect(res.value.note).toContain('not an automatic failure');
  });

  it('opposed check tie goes to higher modifier bonus; identical modifiers require reroll', () => {
    const higherWins = evaluateOpposedCheck({
      actorFace: 10,
      actorTerms: [{ label: 'Stealth', value: 7, bonusType: 'untyped', sourceId: 'a', sourceLabel: 'Actor' }],
      opponentFace: 12,
      opponentTerms: [{ label: 'Perception', value: 5, bonusType: 'untyped', sourceId: 'o', sourceLabel: 'Observer #1' }],
    });
    expect(higherWins.ok).toBe(true);
    if (higherWins.ok) {
      expect(higherWins.value.actorTotal).toBe(17);
      expect(higherWins.value.opponentTotal).toBe(17);
      expect(higherWins.value.winner).toBe('actor');
    }

    const rerollTie = evaluateOpposedCheck({
      actorFace: 12,
      actorTerms: [{ label: 'Stealth', value: 5, bonusType: 'untyped', sourceId: 'a', sourceLabel: 'Actor' }],
      opponentFace: 12,
      opponentTerms: [{ label: 'Perception', value: 5, bonusType: 'untyped', sourceId: 'o', sourceLabel: 'Observer #1' }],
    });
    expect(rerollTie.ok).toBe(true);
    if (rerollTie.ok) {
      expect(rerollTie.value.winner).toBe('tie-reroll-required');
    }
  });

  it('C01 Math: matches worked attack trace from C-pathfinder/RULES.md (23 hits, 13 raw, 8 after DR 5)', () => {
    const res = evaluateAttackSequence({
      attackerLabel: 'Fighter',
      targetLabel: 'Opponent #1',
      attackFace: 14,
      attackTerms: [
        { label: 'BAB', value: 5, bonusType: 'bab', sourceId: 'bab', sourceLabel: 'Fighter 5' },
        { label: 'Strength', value: 3, bonusType: 'ability', sourceId: 'str', sourceLabel: 'Str 16' },
        { label: 'Weapon Focus', value: 1, bonusType: 'untyped', sourceId: 'wf', sourceLabel: 'Weapon Focus (Longsword)' },
        { label: 'Flank', value: 2, bonusType: 'circumstance', sourceId: 'flank', sourceLabel: 'Valid flank' },
        { label: 'Power Attack', value: -2, bonusType: 'penalty', sourceId: 'pa', sourceLabel: 'Power Attack' },
      ],
      targetAc: 21,
      defenseMode: 'normal',
      critMinFace: 19,
      critMultiplier: 2,
      damageComponents: [
        {
          label: 'Longsword (1h) + Str + Power Attack',
          dice: [8],
          faces: [6],
          flatBonus: 7, // +3 Str + 4 Power Attack
          damageType: 'slashing',
          multipliesOnCrit: true,
        },
      ],
      targetPriorHp: 30,
      targetDr: { amount: 5, bypassed: false, label: 'DR 5/—' },
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value.attackTotal).toBe(23);
    expect(res.value.hit).toBe(true);
    expect(res.value.rawDamage).toBe(13);
    expect(res.value.mitigatedByDr).toBe(5);
    expect(res.value.finalHpDamage).toBe(8);
    expect(res.value.targetResultingHp).toBe(22);
  });

  it('threat without confirmation deals normal unmultiplied damage; confirmed crit skips precision dice', () => {
    const unconfirmed = evaluateAttackSequence({
      attackerLabel: 'Rogue',
      targetLabel: 'Target #1',
      attackFace: 19,
      attackTerms: [{ label: 'Attack', value: 5, bonusType: 'bab', sourceId: 'a', sourceLabel: 'Sheet' }],
      targetAc: 18,
      defenseMode: 'normal',
      critMinFace: 19,
      critMultiplier: 2,
      confirmFace: 5, // 5 + 5 = 10 < 18 -> NOT confirmed
      damageComponents: [
        { label: 'Shortsword', dice: [6], faces: [4], flatBonus: 2, damageType: 'piercing', multipliesOnCrit: true },
        { label: 'Sneak Attack', dice: [6], faces: [5], flatBonus: 0, damageType: 'piercing', multipliesOnCrit: false },
      ],
      targetPriorHp: 20,
    });
    expect(unconfirmed.ok).toBe(true);
    if (unconfirmed.ok) {
      expect(unconfirmed.value.threatenedCrit).toBe(true);
      expect(unconfirmed.value.confirmedCrit).toBe(false);
      expect(unconfirmed.value.rawDamage).toBe(11); // 4+2 + 5
    }

    const confirmed = evaluateAttackSequence({
      attackerLabel: 'Rogue',
      targetLabel: 'Target #1',
      attackFace: 19,
      attackTerms: [{ label: 'Attack', value: 5, bonusType: 'bab', sourceId: 'a', sourceLabel: 'Sheet' }],
      targetAc: 18,
      defenseMode: 'normal',
      critMinFace: 19,
      critMultiplier: 2,
      confirmFace: 15, // 15 + 5 = 20 >= 18 -> confirmed!
      damageComponents: [
        { label: 'Shortsword', dice: [6], faces: [4], flatBonus: 2, damageType: 'piercing', multipliesOnCrit: true },
        { label: 'Sneak Attack', dice: [6], faces: [5], flatBonus: 0, damageType: 'piercing', multipliesOnCrit: false },
      ],
      extraCritDamageFaces: [[3]],
      targetPriorHp: 20,
    });
    expect(confirmed.ok).toBe(true);
    if (confirmed.ok) {
      expect(confirmed.value.confirmedCrit).toBe(true);
      // Base (4+2=6) + extra crit (3+2=5) + unmultiplied Sneak Attack (5) = 16
      expect(confirmed.value.rawDamage).toBe(16);
    }
  });

  it('disabling a pack reports broken draft dependencies while keeping precedent log & creative previews working', () => {
    const registry = new RulePackRegistry();
    // Disable unchained-rogue while Mauve's draft depends on it
    const issues = registry.validateDraftDependencies(
      ['core-pf1'],
      [
        { grantId: 'class-unchained-rogue', label: 'Unchained Rogue 2', packId: 'unchained-rogue' },
        { grantId: 'feat-weapon-focus', label: 'Weapon Focus', packId: 'core-pf1', requiresGrants: ['prof-greatsword'] },
      ],
    );
    expect(issues).toHaveLength(2);
    expect(issues[0]?.reason).toContain('unchained-rogue');
    expect(issues[1]?.reason).toContain('prof-greatsword');

    const stunt = buildCreativeAdjudicationPreview({
      id: 'stunt-chandelier',
      title: 'Swing on chandelier rope to flank',
      normalOption: 'Move 20 ft around the table (provokes AoO).',
      actionCost: 'Move action',
      checkLabel: 'Acrobatics',
      targetDc: 15,
      successEffect: 'Land flanking target without provoking AoO.',
      failureEffect: 'Drop prone in adjacent square.',
      duration: 'Instantaneous',
    });
    expect(stunt.requiresConfirmation).toBe(true);

    const log = new PrecedentLog();
    log.record({
      id: 'prec-1',
      revision: 4,
      keywords: ['chandelier', 'swing', 'acrobatics'],
      summary: 'Chandelier swing across 15 ft requires DC 15 Acrobatics move action.',
      acceptedScope: 'campaign-precedent',
      ruleCitation: 'CRB:Skills#Acrobatics',
    });
    expect(log.search('chandelier')).toHaveLength(1);
  });
});
