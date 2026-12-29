import { useCallback, useEffect, useState } from 'react';
import {
  type LedgerDto,
  awardXpApi,
  fetchLedgerApi,
  lightSearchApi,
  promoteNpcApi,
  sellLotApi,
  submitDeductionApi,
  updateDifficultyApi,
} from '../api.js';

interface Props {
  readonly campaignId: string;
  readonly branchId: string;
  readonly displayOnly: boolean;
}

export function EconomyStoryPanel({ campaignId, branchId, displayOnly }: Props) {
  const [ledger, setLedger] = useState<LedgerDto | null>(null);
  const [searchMsg, setSearchMsg] = useState<string | null>(null);
  const [xpMsg, setXpMsg] = useState<string | null>(null);
  const [guessText, setGuessText] = useState('Factor Brev forged the Bellwater toll manifests.');
  const [deductionMsg, setDeductionMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLedger(await fetchLedgerApi(campaignId, branchId));
  }, [campaignId, branchId]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSell = async (lotId: string) => {
    setLedger(await sellLotApi(campaignId, branchId, lotId));
  };

  const handleLightSearch = async () => {
    const res = await lightSearchApi(campaignId, branchId, 30);
    setLedger(res.ledger);
    setSearchMsg(
      res.outcome.completed
        ? `30-minute search completed.`
        : `${res.outcome.stoppedReason} Elapsed: ${Math.floor(res.outcome.elapsedSeconds / 60)} min.`,
    );
  };

  const handleAwardXp = async (kind: 'objective' | 'bonus', key: string, amountXp: number, method: string) => {
    try {
      setLedger(await awardXpApi(campaignId, branchId, { kind, key, amountXp, method }));
      setXpMsg(`Awarded ${amountXp} XP (${key} via ${method}).`);
    } catch (err) {
      setXpMsg(err instanceof Error ? err.message : 'XP award rejected.');
    }
  };

  const handleDifficulty = async (axis: 'death' | 'tactics' | 'balance', value: string) => {
    setLedger(await updateDifficultyApi(campaignId, branchId, axis, value));
  };

  const handlePromoteNpc = async (npcId: string) => {
    setLedger(await promoteNpcApi(campaignId, branchId, npcId, 'recurring', 'Promoted after pier parley.'));
  };

  const handleDeduction = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await submitDeductionApi(campaignId, branchId, guessText);
    setLedger(res.ledger);
    setDeductionMsg(
      `Early deduction evaluated (keyword match: ${res.deduction.matchedKeywords ? 'yes' : 'no'}). Committed truth remained immutable (${res.ledger.story.immutableTruthCount} fixed truth).`,
    );
  };

  if (!ledger) return <div className="card">Loading campaign ledger...</div>;

  return (
    <div className="launcher-grid" data-testid="economy-story-panel">
      <section className="card">
        <h2>Wealth, Lots &amp; Light (Phase 08 · C06)</h2>
        <div className="stat-line" data-testid="wealth-summary" style={{ marginBottom: '0.75rem' }}>
          Treasury: <strong>{(ledger.economy.treasuryCp / 100).toFixed(2)} gp</strong> ({ledger.economy.treasuryCp} cp) ·
          Net Wealth (no double count): <strong>{(ledger.economy.netWealthCp / 100).toFixed(2)} gp</strong>
        </div>

        <div className="campaign-list" style={{ marginBottom: '0.85rem' }}>
          {ledger.economy.lots.map((lot) => (
            <div className="campaign-row" key={lot.id}>
              <div>
                <strong>{lot.name}</strong>
                <div className="stat-line">{(lot.valueCp / 100).toFixed(2)} gp · {lot.sold ? 'SOLD' : 'OWNED'}</div>
              </div>
              {!lot.sold && !displayOnly && (
                <button type="button" data-testid={`sell-${lot.id}`} onClick={() => void handleSell(lot.id)}>
                  Sell (50%)
                </button>
              )}
            </div>
          ))}
        </div>

        <h3>Light Duration &amp; Timed Search (C06)</h3>
        <div className="stat-line" data-testid="light-status" style={{ marginBottom: '0.5rem' }}>
          {ledger.light.label}: <strong>{Math.floor(ledger.light.remainingSeconds / 60)} min left</strong> · Reserve oil flasks:{' '}
          <strong>{ledger.light.reserveFlasks}</strong>
        </div>
        <button type="button" className="btn-secondary" disabled={displayOnly} data-testid="run-light-search-btn" onClick={() => void handleLightSearch()}>
          Run 30-Minute Search
        </button>
        {searchMsg && (
          <p className="stat-line" data-testid="light-search-result" style={{ marginTop: '0.5rem', color: 'var(--accent-strong)' }}>
            {searchMsg}
          </p>
        )}
      </section>

      <section className="card">
        <h2>Objective XP &amp; Danger Axes (C05 &amp; C07)</h2>
        <div className="stat-line" data-testid="xp-pool-summary" style={{ marginBottom: '0.65rem' }}>
          Total Party XP Pool: <strong>{ledger.rewards.totalPartyXpPool} XP</strong> · Awards: {ledger.rewards.awards.length}
        </div>
        <div className="action-row" style={{ marginTop: 0, marginBottom: '0.75rem' }}>
          <button
            type="button"
            disabled={displayOnly}
            data-testid="award-obj-diplomacy-btn"
            onClick={() => void handleAwardXp('objective', 'obj-gate-watch', 600, 'diplomacy')}
          >
            Award Gate Objective (Diplomacy +600)
          </button>
          <button
            type="button"
            disabled={displayOnly}
            data-testid="award-obj-combat-dup-btn"
            onClick={() => void handleAwardXp('objective', 'obj-gate-watch', 600, 'combat')}
          >
            Test Duplicate Gate XP (Combat)
          </button>
          <button
            type="button"
            className="btn-secondary"
            disabled={displayOnly}
            data-testid="award-bonus-discovery-btn"
            onClick={() => void handleAwardXp('bonus', 'bonus-hidden-seal', 150, 'discovery')}
          >
            Award Discovery Bonus (+150)
          </button>
        </div>
        {xpMsg && (
          <p className="stat-line" data-testid="xp-status" style={{ color: 'var(--teal)' }}>
            {xpMsg}
          </p>
        )}

        <h3 style={{ marginTop: '0.85rem' }}>Independent Difficulty Axes (C07)</h3>
        <div className="field">
          <label htmlFor="diff-tactics">Tactics (changes independently of Death &amp; Balance)</label>
          <select
            id="diff-tactics"
            data-testid="diff-tactics-select"
            value={ledger.difficulty.tactics}
            disabled={displayOnly}
            onChange={(e) => void handleDifficulty('tactics', e.target.value)}
          >
            <option value="narrative">narrative</option>
            <option value="competent">competent</option>
            <option value="ruthless">ruthless</option>
          </select>
        </div>
        <div className="stat-line" data-testid="difficulty-summary">
          Death: <strong>{ledger.difficulty.death}</strong> · Tactics: <strong>{ledger.difficulty.tactics}</strong> · Balance:{' '}
          <strong>{ledger.difficulty.balance}</strong>
        </div>
      </section>

      <section className="card">
        <h2>NPCs, Clocks &amp; Mystery Truths (Phase 07 · A03)</h2>
        <div className="campaign-list" style={{ marginBottom: '0.85rem' }}>
          {ledger.story.npcs.map((npc) => (
            <div className="campaign-row" key={npc.id} data-testid={`npc-card-${npc.id}`}>
              <div>
                <strong>{npc.name}</strong> <span className="badge badge-muted">{npc.tier}</span>
                <div className="stat-line">ID: {npc.id} · Voice: {npc.voiceId}</div>
                <div className="muted" style={{ fontSize: '0.82rem' }}>{npc.publicNotes.join(' ')}</div>
              </div>
              {npc.tier === 'background' && !displayOnly && (
                <button type="button" data-testid={`promote-${npc.id}`} onClick={() => void handlePromoteNpc(npc.id)}>
                  Promote
                </button>
              )}
            </div>
          ))}
        </div>

        <form onSubmit={(e) => void handleDeduction(e)}>
          <div className="field">
            <label htmlFor="mystery-guess">Test Early Culprit Deduction (A03 · Truth Stays Immutable)</label>
            <input id="mystery-guess" value={guessText} onChange={(e) => setGuessText(e.target.value)} />
          </div>
          <button type="submit" disabled={displayOnly} data-testid="submit-deduction-btn">
            Record Deduction
          </button>
        </form>
        {deductionMsg && (
          <p className="stat-line" data-testid="deduction-result" style={{ marginTop: '0.5rem', color: 'var(--teal)' }}>
            {deductionMsg}
          </p>
        )}
      </section>
    </div>
  );
}
