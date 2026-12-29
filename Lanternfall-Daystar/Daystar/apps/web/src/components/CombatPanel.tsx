import { useCallback, useEffect, useState } from 'react';
import {
  type CombatBundleDto,
  combatAttackApi,
  fetchCombatApi,
  nextCombatTurnApi,
  recordStuntApi,
  resolveCombatApi,
  startCombatApi,
} from '../api.js';

interface Props {
  readonly campaignId: string;
  readonly branchId: string;
  readonly displayOnly: boolean;
}

export function CombatPanel({ campaignId, branchId, displayOnly }: Props) {
  const [bundle, setBundle] = useState<CombatBundleDto | null>(null);
  const [attackFace, setAttackFace] = useState('14');
  const [damageFace, setDamageFace] = useState('6');
  const [powerAttack, setPowerAttack] = useState(true);
  const [flanking, setFlanking] = useState(true);
  const [targetDr, setTargetDr] = useState('5');
  const [stuntTitle, setStuntTitle] = useState('Swing across lockhouse chain to flank');
  const [stuntDc, setStuntDc] = useState('15');
  const [status, setStatus] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setBundle(await fetchCombatApi(campaignId, branchId));
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Could not load combat.');
    }
  }, [campaignId, branchId]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleStart = async () => {
    setStatus(null);
    const next = await startCombatApi(campaignId, branchId, 'obj-lockhouse-bridge');
    setBundle(next);
    setStatus('Combat encounter persisted to SQLite.');
  };

  const handleNextTurn = async () => {
    setStatus(null);
    setBundle(await nextCombatTurnApi(campaignId, branchId));
  };

  const handleAttack = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatus(null);
    try {
      const next = await combatAttackApi(campaignId, branchId, {
        attackFace: Number(attackFace),
        damageFace: Number(damageFace),
        powerAttack,
        flanking,
        targetDr: Number(targetDr),
        targetAc: 21,
      });
      setBundle(next);
      setStatus(next.receipts.at(-1) ?? 'Attack resolved.');
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Attack failed.');
    }
  };

  const handleResolve = async (mode: 'victory-combat' | 'victory-nonviolent' | 'retreat') => {
    const res = await resolveCombatApi(campaignId, branchId, mode);
    setBundle(res);
    setStatus(res.xpNote);
  };

  const handleStunt = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await recordStuntApi(campaignId, branchId, {
      title: stuntTitle,
      checkLabel: 'Acrobatics',
      targetDc: Number(stuntDc),
    });
    setBundle((prev) => (prev ? { ...prev, precedents: res.precedents } : prev));
    setStatus('Recorded creative adjudication precedent.');
  };

  const combat = bundle?.combat ?? null;
  const activeActorId = combat?.turnOrder[combat.activeTurnIndex];

  return (
    <div className="table-layout" data-testid="combat-panel">
      <section className="card">
        <div className="scene-header">
          <h2 style={{ margin: 0 }}>Tactical Combat Tracker (Phase 09 · C01/C03)</h2>
          {combat && (
            <span className="stat-line" data-testid="combat-clock">
              Round {combat.round} · {combat.elapsedCombatSeconds}s elapsed · {combat.active ? 'ACTIVE' : `ENDED (${combat.resolution})`}
            </span>
          )}
        </div>

        <div className="action-row" style={{ marginTop: 0, marginBottom: '0.85rem' }}>
          <button type="button" className="btn-primary" disabled={displayOnly} data-testid="start-combat-btn" onClick={() => void handleStart()}>
            {combat ? 'Restart Encounter' : 'Start Combat Encounter'}
          </button>
          {combat?.active && (
            <>
              <button type="button" disabled={displayOnly} data-testid="next-turn-btn" onClick={() => void handleNextTurn()}>
                Next Turn
              </button>
              <button type="button" className="btn-secondary" disabled={displayOnly} data-testid="resolve-nonviolent-btn" onClick={() => void handleResolve('victory-nonviolent')}>
                Resolve Nonviolently (Award Objective XP)
              </button>
              <button type="button" className="btn-subtle" disabled={displayOnly} onClick={() => void handleResolve('victory-combat')}>
                End (Combat Victory)
              </button>
            </>
          )}
        </div>

        {status && (
          <p className="stat-line" data-testid="combat-status" style={{ color: 'var(--accent-strong)' }}>
            {status}
          </p>
        )}

        {combat && (
          <>
            <h3>Initiative Order</h3>
            <div className="campaign-list" style={{ marginBottom: '1rem' }}>
              {combat.turnOrder.map((id) => {
                const c = combat.combatants[id]!;
                const isTurn = combat.active && id === activeActorId;
                return (
                  <div
                    key={id}
                    className="campaign-row"
                    data-testid={`combatant-${id}`}
                    style={isTurn ? { borderColor: 'var(--accent)', background: '#2e2416' } : undefined}
                  >
                    <div>
                      <strong>{c.name}</strong> {isTurn && <span className="badge badge-scripted">Active Turn</span>}
                      <div className="stat-line">
                        Init {c.initiativeTotal} · HP {c.hp}/{c.maxHp}
                        {c.effects.length > 0 && ` · Effects: ${c.effects.map((e) => `${e.label}${e.expired ? ' (expired)' : ''}`).join(', ')}`}
                      </div>
                    </div>
                    <span className="badge badge-muted">{c.team}</span>
                  </div>
                );
              })}
            </div>

            {combat.active && !displayOnly && (
              <form className="roll-box" onSubmit={(e) => void handleAttack(e)}>
                <h3 style={{ marginTop: 0 }}>Resolve Physical Attack (PF1e Transparent Math · C01)</h3>
                <p className="muted" style={{ marginTop: 0 }}>
                  Default pre-fills the worked Rules trace: d20 14 + BAB 5 + Str 3 + WF 1 + Flank 2 − PA 2 = 23 vs AC 21;
                  damage d8 [6] + 3 Str + 4 PA = 13 slashing − DR 5 = 8 HP.
                </p>
                <div className="roll-form">
                  <div className="field" style={{ width: '115px', marginBottom: 0 }}>
                    <label htmlFor="atk-d20">Physical d20</label>
                    <input id="atk-d20" data-testid="combat-atk-d20" type="number" min={1} max={20} value={attackFace} onChange={(e) => setAttackFace(e.target.value)} />
                  </div>
                  <div className="field" style={{ width: '115px', marginBottom: 0 }}>
                    <label htmlFor="dmg-d8">Damage d8</label>
                    <input id="dmg-d8" data-testid="combat-dmg-d8" type="number" min={1} max={8} value={damageFace} onChange={(e) => setDamageFace(e.target.value)} />
                  </div>
                  <div className="field" style={{ width: '95px', marginBottom: 0 }}>
                    <label htmlFor="target-dr">Target DR</label>
                    <input id="target-dr" type="number" min={0} max={20} value={targetDr} onChange={(e) => setTargetDr(e.target.value)} />
                  </div>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                    <input type="checkbox" checked={powerAttack} onChange={(e) => setPowerAttack(e.target.checked)} />
                    Power Attack (-2/+4)
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                    <input type="checkbox" checked={flanking} onChange={(e) => setFlanking(e.target.checked)} />
                    Flanking (+2)
                  </label>
                  <button type="submit" className="btn-primary" data-testid="combat-attack-btn">
                    Resolve Attack
                  </button>
                </div>
              </form>
            )}
          </>
        )}

        <h3>Transparent Combat Receipts</h3>
        <div className="journal-list" style={{ maxHeight: '220px' }} data-testid="combat-receipts">
          {(bundle?.receipts ?? []).map((line, idx) => (
            <div className="journal-item kind-receipt" key={idx}>
              {line}
            </div>
          ))}
        </div>
      </section>

      <aside style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        <section className="card">
          <h3>Creative Adjudication &amp; Precedent Log (Phase 05)</h3>
          <form onSubmit={(e) => void handleStunt(e)}>
            <div className="field">
              <label htmlFor="stunt-title">Proposed Creative Stunt</label>
              <input id="stunt-title" value={stuntTitle} onChange={(e) => setStuntTitle(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="stunt-dc">Acrobatics DC</label>
              <input id="stunt-dc" type="number" value={stuntDc} onChange={(e) => setStuntDc(e.target.value)} />
            </div>
            <button type="submit" disabled={displayOnly} data-testid="record-stunt-btn">
              Log Approved Precedent
            </button>
          </form>
          <ul className="cap-list" style={{ marginTop: '0.75rem' }}>
            {(bundle?.precedents ?? []).map((p) => (
              <li className="cap-item" key={p.id}>
                <span>{p.summary}</span>
                <code>{p.acceptedScope}</code>
              </li>
            ))}
          </ul>
        </section>
      </aside>
    </div>
  );
}
