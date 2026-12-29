import { describe, expect, it } from 'vitest';
import {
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
} from './index.js';

describe('Phase 07 (Party/NPCs/Stories · A03) & Phase 08 (Economy/Resources/XP · C05, C06, C07)', () => {
  it('Phase 07: promotes NPC under identical ID and preserves immutable truth on early deduction (A03)', () => {
    const ledger: StoryLedgerState = {
      npcs: {
        'npc-ferryman': {
          id: 'npc-ferryman',
          name: 'Hal the Ferryman',
          tier: 'background',
          voiceId: 'voice-hal-baritone',
          locationId: 'loc-lockhouse',
          publicNotes: ['Tends the pier lantern'],
          privateMotive: 'Owes silver to Factor Brev',
          beliefs: [{ id: 'b1', source: 'memory', statement: 'The barge arrives at dusk.' }],
        },
      },
      truths: {
        'truth-culprit': {
          id: 'truth-culprit',
          statement: 'Factor Brev forged the Bellwater toll manifests.',
          committedAtRevision: 0,
        },
      },
      clues: [],
      clocks: {},
    };

    const promoted = promoteNpc(ledger, 'npc-ferryman', 'recurring', 'Granted the party five minutes inside.');
    expect(promoted.ok).toBe(true);
    if (!promoted.ok) return;
    expect(promoted.value.npcs['npc-ferryman']?.id).toBe('npc-ferryman');
    expect(promoted.value.npcs['npc-ferryman']?.tier).toBe('recurring');

    const guess = evaluateEarlyDeduction(promoted.value, 'truth-culprit', 'I think Factor Brev forged the toll manifests!');
    expect(guess.ok).toBe(true);
    if (guess.ok) {
      expect(guess.value.truthUnchanged).toBe(true);
      expect(guess.value.matchedKeywords).toBe(true);
    }
    expect(promoted.value.truths['truth-culprit']?.statement).toBe('Factor Brev forged the Bellwater toll manifests.');
  });

  it('C05 Rewards: one objective award + one distinct discovery bonus; later combat on same challenge cannot double XP', () => {
    let rewards = createEmptyRewardLedger();
    const diplomacy = awardObjectiveXp(rewards, 'obj-gate-watch', 600, 'diplomacy');
    expect(diplomacy.ok).toBe(true);
    if (!diplomacy.ok) return;
    rewards = diplomacy.value;

    // Later combat on SAME objective key MUST be rejected!
    const laterCombat = awardObjectiveXp(rewards, 'obj-gate-watch', 600, 'combat');
    expect(laterCombat.ok).toBe(false);

    // Distinct discovery bonus allowed once
    const bonus = awardDistinctBonusXp(rewards, 'bonus-hidden-seal', 150, 'discovery');
    expect(bonus.ok).toBe(true);
    if (!bonus.ok) return;
    expect(bonus.value.totalPartyXpPool).toBe(750);
    expect(bonus.value.awards).toHaveLength(2);
  });

  it('C06 Resources: lamp with 18 min remaining during 30 min search stops at 18 min with zero extra flask spent', () => {
    const res = runTimedActivityWithLight(
      { id: 'lamp-1', label: 'Hooded lantern', remainingSeconds: 18 * 60, reserveFlasks: 3 },
      30 * 60,
    );
    expect(res.completed).toBe(false);
    expect(res.elapsedSeconds).toBe(18 * 60);
    expect(res.lightSource.remainingSeconds).toBe(0);
    expect(res.lightSource.reserveFlasks).toBe(3); // untouched!
  });

  it('C07 Danger & wealth monitoring: changing tactics preserves death/balance; selling never double counts', () => {
    const diff = { death: 'standard' as const, tactics: 'competent' as const, balance: 'party-aware' as const };
    const updated = updateDifficultyAxis(diff, 'tactics', 'ruthless');
    expect(updated.tactics).toBe('ruthless');
    expect(updated.death).toBe('standard');
    expect(updated.balance).toBe('party-aware');

    const economy = {
      treasuryCp: 5000, // 50 gp
      lots: [{ id: 'lot-sword', name: 'Longsword', owner: 'hero', valueCp: 1500, sold: false }],
    };
    expect(computePartyNetWealthCp(economy)).toBe(6500);
    const sold = sellItemLot(economy, 'lot-sword', 50);
    expect(sold.ok).toBe(true);
    if (sold.ok) {
      // 5000 + 750 proceeds, sold sword no longer counted in unsold items -> 5750 cp (no double count!)
      expect(computePartyNetWealthCp(sold.value)).toBe(5750);
      expect(sellItemLot(sold.value, 'lot-sword', 50).ok).toBe(false);
    }
  });
});
