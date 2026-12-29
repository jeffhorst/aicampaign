import { useCallback, useEffect, useState } from 'react';
import type { ActorSheetPublic } from '@lanternfall/contracts';
import {
  type DerivedStats,
  type WorkbenchDoc,
  fetchCharacterWorkbench,
  levelUpCharacterApi,
  reimportCharacterApi,
  validateCharacterDraftApi,
} from '../api.js';

interface Props {
  readonly campaignId: string;
  readonly branchId: string;
  readonly party: readonly ActorSheetPublic[];
  readonly displayOnly: boolean;
}

export function CharacterWorkbenchPanel({ campaignId, branchId, party, displayOnly }: Props) {
  const [actorId, setActorId] = useState<string>(party[0]?.id ?? 'hero');
  const [liveDoc, setLiveDoc] = useState<WorkbenchDoc | null>(null);
  const [draftDoc, setDraftDoc] = useState<WorkbenchDoc | null>(null);
  const [liveDerived, setLiveDerived] = useState<DerivedStats | null>(null);
  const [draftDerived, setDraftDerived] = useState<DerivedStats | null>(null);
  const [enabledPacks, setEnabledPacks] = useState<string[]>([]);
  const [validationMsg, setValidationMsg] = useState<string | null>(null);
  const [validationOk, setValidationOk] = useState<boolean | null>(null);
  const [reimportMsg, setReimportMsg] = useState<string | null>(null);
  const [exportedJson, setExportedJson] = useState<string | null>(null);
  const [nextFeatLabel, setNextFeatLabel] = useState('Toughness (+3 HP)');
  const [hpGain, setHpGain] = useState('8');
  const [printOpen, setPrintOpen] = useState(false);

  const loadActor = useCallback(
    async (id: string) => {
      try {
        const res = await fetchCharacterWorkbench(campaignId, branchId, id);
        setLiveDoc(res.document);
        setDraftDoc(structuredClone(res.document));
        setLiveDerived(res.derived);
        setDraftDerived(res.derived);
        setEnabledPacks(res.enabledPacks);
        setValidationMsg(null);
        setValidationOk(null);
        setReimportMsg(null);
        setExportedJson(null);
      } catch (err) {
        setValidationMsg(err instanceof Error ? err.message : 'Could not load workbench.');
      }
    },
    [campaignId, branchId],
  );

  useEffect(() => {
    if (actorId) void loadActor(actorId);
  }, [actorId, loadActor]);

  const runDraftCheck = async (nextDraft: WorkbenchDoc, nextPacks: string[]) => {
    setDraftDoc(nextDraft);
    setEnabledPacks(nextPacks);
    try {
      const res = await validateCharacterDraftApi(campaignId, branchId, actorId, nextDraft, nextPacks);
      setValidationOk(true);
      setDraftDerived(res.draftDerived ?? res.liveDerived);
      setLiveDerived(res.liveDerived);
      setValidationMsg('Draft valid: all prerequisites and rule-pack dependencies satisfied.');
    } catch (err) {
      setValidationOk(false);
      setValidationMsg(err instanceof Error ? err.message : 'Draft invalid; live character unchanged.');
    }
  };

  const handleToggleEquipment = (eqId: string) => {
    if (!draftDoc) return;
    const next: WorkbenchDoc = {
      ...draftDoc,
      equipment: draftDoc.equipment.map((e) => (e.id === eqId ? { ...e, equipped: !e.equipped } : e)),
    };
    void runDraftCheck(next, enabledPacks);
  };

  const handleToggleBuff = (effId: string) => {
    if (!draftDoc) return;
    const next: WorkbenchDoc = {
      ...draftDoc,
      temporaryEffects: draftDoc.temporaryEffects.map((ef) =>
        ef.id === effId ? { ...ef, expired: !ef.expired } : ef,
      ),
    };
    void runDraftCheck(next, enabledPacks);
  };

  const handleRemoveChoiceInDraft = (choiceId: string) => {
    if (!draftDoc) return;
    const next: WorkbenchDoc = {
      ...draftDoc,
      choices: draftDoc.choices.filter((c) => c.id !== choiceId),
    };
    void runDraftCheck(next, enabledPacks);
  };

  const handleTogglePack = (packId: string) => {
    if (!draftDoc) return;
    const nextPacks = enabledPacks.includes(packId)
      ? enabledPacks.filter((p) => p !== packId)
      : [...enabledPacks, packId];
    void runDraftCheck(draftDoc, nextPacks);
  };

  const handleSimulateReimport = async () => {
    if (!liveDoc) return;
    const simulatedOlderExport: WorkbenchDoc = {
      ...liveDoc,
      currentHp: liveDoc.baseMaxHp, // static export tries to reset HP — server must preserve live HP
      approvedOverrides: [],
    };
    const res = await reimportCharacterApi(campaignId, branchId, actorId, simulatedOlderExport);
    setReimportMsg(
      `Idempotent re-import diff: preserved live HP (${res.diff.preservedCurrentHp}), preserved ${res.diff.preservedOverrides.length} override(s), skipped ${res.diff.skippedDuplicateChoiceIds.length} duplicate choice(s), added ${res.diff.addedChoiceIds.length}.`,
    );
  };

  const handleCommitLevelUp = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await levelUpCharacterApi(campaignId, branchId, actorId, {
        newFeatLabel: nextFeatLabel,
        hpGain: Number(hpGain),
        enabledPacks,
      });
      setLiveDoc(res.document);
      setDraftDoc(structuredClone(res.document));
      setLiveDerived(res.derived);
      setDraftDerived(res.derived);
      setValidationOk(true);
      setValidationMsg(`Committed level-up to Level ${res.document.level} (persisted to SQLite)!`);
    } catch (err) {
      setValidationOk(false);
      setValidationMsg(err instanceof Error ? err.message : 'Level-up failed.');
    }
  };

  return (
    <div className="table-layout" data-testid="character-workbench-panel">
      <section className="card">
        <div className="scene-header">
          <h2 style={{ margin: 0 }}>Integrated Character Workbench (Phase 06 · C04)</h2>
          <select
            aria-label="Select character"
            data-testid="workbench-actor-select"
            value={actorId}
            onChange={(e) => setActorId(e.target.value)}
          >
            {party.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} ({a.className} Lv {a.level})
              </option>
            ))}
          </select>
        </div>

        {liveDoc && liveDerived && draftDoc && draftDerived && (
          <>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.75rem', margin: '0.75rem 0' }}>
              <div className="party-card" style={{ flexDirection: 'column', gap: '0.25rem' }}>
                <strong>Live Committed Stats (Unchanged on Draft Error)</strong>
                <div className="stat-line" data-testid="live-derived-stats">
                  AC {liveDerived.ac} (Touch {liveDerived.touchAc}, FF {liveDerived.flatFootedAc})
                </div>
                <div className="stat-line">
                  Fort +{liveDerived.saves.Fort} · Ref +{liveDerived.saves.Ref} · Will +{liveDerived.saves.Will} · Atk +{liveDerived.attackBonus}
                </div>
                <div className="stat-line">
                  HP {liveDoc.currentHp}/{liveDoc.baseMaxHp} · Load {(liveDerived.carriedLoadHundredthsLb / 100).toFixed(2)} lb
                </div>
              </div>

              <div className="party-card" style={{ flexDirection: 'column', gap: '0.25rem' }}>
                <strong>Draft Preview Stats</strong>
                <div className="stat-line" data-testid="draft-derived-stats">
                  AC {draftDerived.ac} (Touch {draftDerived.touchAc}, FF {draftDerived.flatFootedAc})
                </div>
                <div className="stat-line">
                  Fort +{draftDerived.saves.Fort} · Ref +{draftDerived.saves.Ref} · Will +{draftDerived.saves.Will} · Atk +{draftDerived.attackBonus}
                </div>
                <div className="stat-line">
                  Choices: {draftDerived.appliedChoiceCount} · Active Buffs: {draftDerived.activeEffectCount}
                </div>
              </div>
            </div>

            {validationMsg && (
              <div
                className={validationOk ? 'preview-box' : 'error-banner'}
                data-testid="draft-validation-banner"
                role="status"
              >
                <span>{validationMsg}</span>
              </div>
            )}

            <h3>Build Choices &amp; Prerequisite Draft</h3>
            <div className="campaign-list">
              {draftDoc.choices.map((ch) => (
                <div className="campaign-row" key={ch.id}>
                  <div>
                    <strong>{ch.label}</strong>
                    <div className="stat-line">
                      pack: {ch.packId} · lv {ch.atLevel}
                      {ch.prerequisites && ch.prerequisites.length > 0 ? ` · requires: ${ch.prerequisites.join(', ')}` : ''}
                    </div>
                  </div>
                  {!displayOnly && (
                    <button
                      type="button"
                      className="btn-subtle"
                      data-testid={`remove-choice-${ch.id}`}
                      onClick={() => handleRemoveChoiceInDraft(ch.id)}
                    >
                      Remove in Draft
                    </button>
                  )}
                </div>
              ))}
            </div>

            <h3 style={{ marginTop: '1rem' }}>Equipment &amp; Temporary Effects</h3>
            <div className="action-row">
              {draftDoc.equipment.map((eq) => (
                <button
                  key={eq.id}
                  type="button"
                  disabled={displayOnly}
                  data-testid={`toggle-eq-${eq.id}`}
                  onClick={() => handleToggleEquipment(eq.id)}
                >
                  {eq.equipped ? 'Unequip' : 'Equip'} {eq.name}
                </button>
              ))}
              {draftDoc.temporaryEffects.map((ef) => (
                <button
                  key={ef.id}
                  type="button"
                  className="btn-secondary"
                  disabled={displayOnly}
                  data-testid={`toggle-buff-${ef.id}`}
                  onClick={() => handleToggleBuff(ef.id)}
                >
                  {ef.expired ? 'Activate' : 'Expire'} {ef.label}
                </button>
              ))}
              <button type="button" className="btn-subtle" onClick={() => void loadActor(actorId)}>
                Reset Draft to Live
              </button>
            </div>
          </>
        )}
      </section>

      <aside style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        <section className="card">
          <h3>Enabled Rule Packs</h3>
          <p className="muted">Disabling a pack checks draft dependencies without mutating the live sheet.</p>
          <div className="action-row" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
            {['core-pf1', 'unchained-rogue', 'portfolio-grants', 'bellwater-campaign'].map((pack) => {
              const on = enabledPacks.includes(pack);
              return (
                <button
                  key={pack}
                  type="button"
                  disabled={displayOnly}
                  data-testid={`toggle-pack-${pack}`}
                  onClick={() => handleTogglePack(pack)}
                >
                  {on ? '✓ Enabled' : '✗ Disabled'}: {pack}
                </button>
              );
            })}
          </div>
        </section>

        <section className="card">
          <h3>Guided Level-Up (Persisted to SQLite)</h3>
          <form onSubmit={(e) => void handleCommitLevelUp(e)}>
            <div className="field">
              <label htmlFor="lvl-feat">Next Level Feat / Feature</label>
              <input id="lvl-feat" value={nextFeatLabel} onChange={(e) => setNextFeatLabel(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="lvl-hp">HP Gain (HD + Con)</label>
              <input id="lvl-hp" type="number" min={1} max={20} value={hpGain} onChange={(e) => setHpGain(e.target.value)} />
            </div>
            <button type="submit" className="btn-primary" disabled={displayOnly} data-testid="commit-levelup-btn">
              Commit Level {liveDoc ? liveDoc.level + 1 : 3}
            </button>
          </form>
        </section>

        <section className="card">
          <h3>Export, Print &amp; Re-Import</h3>
          <div className="action-row" style={{ marginTop: 0 }}>
            <button
              type="button"
              onClick={() => liveDoc && setExportedJson(JSON.stringify(liveDoc, null, 2))}
            >
              Export Sheet JSON
            </button>
            <button
              type="button"
              className="btn-subtle"
              onClick={() => setPrintOpen((v) => !v)}
            >
              {printOpen ? 'Hide Print Preview' : 'Print-Friendly Sheet'}
            </button>
            <button
              type="button"
              className="btn-secondary"
              disabled={displayOnly}
              data-testid="simulate-reimport-btn"
              onClick={() => void handleSimulateReimport()}
            >
              Test Re-Import Diff
            </button>
          </div>
          {printOpen && liveDoc && liveDerived && (
            <div className="preview-box" data-testid="print-sheet-preview">
              <strong>Printable Player Sheet (GM metadata excluded)</strong>
              <div className="stat-line">
                {liveDoc.name} · {liveDoc.className} Lv {liveDoc.level} · HP {liveDoc.currentHp}/{liveDoc.baseMaxHp} · AC {liveDerived.ac} · Fort +{liveDerived.saves.Fort} Ref +{liveDerived.saves.Ref} Will +{liveDerived.saves.Will}
              </div>
              <div className="stat-line">Choices: {liveDoc.choices.map((c) => c.label).join(' | ')}</div>
            </div>
          )}
          {reimportMsg && (
            <p className="stat-line" data-testid="reimport-result" style={{ marginTop: '0.6rem', color: 'var(--teal)' }}>
              {reimportMsg}
            </p>
          )}
          {exportedJson && (
            <textarea
              className="mono-textarea"
              readOnly
              value={exportedJson}
              style={{ marginTop: '0.6rem', width: '100%' }}
            />
          )}
        </section>
      </aside>
    </div>
  );
}
