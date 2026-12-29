import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  BridgeExportPacket,
  CapabilityReport,
  CampaignSummary,
  CommandEnvelope,
  GmMode,
  PreviewResponse,
  PublicCampaignView,
} from '@lanternfall/contracts';
import {
  ApiError,
  applyAntigravityTextApi,
  consumeAntigravityInboxApi,
  createBranch,
  createCampaign,
  dispatchAntigravityBridgeApi,
  fetchView,
  getCapabilities,
  listBranches,
  listCampaigns,
  makeCommandId,
  requestPreview,
  sendCommand,
  setActiveDeviceToken,
} from './api.js';
import { CharacterWorkbenchPanel } from './components/CharacterWorkbenchPanel.js';
import { CombatPanel } from './components/CombatPanel.js';
import { DevicesAndImmersionPanel } from './components/DevicesAndImmersionPanel.js';
import { EconomyStoryPanel } from './components/EconomyStoryPanel.js';
import { TacticalBoardPanel } from './components/TacticalBoardPanel.js';

function formatElapsed(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}m ${String(s).padStart(2, '0')}s`;
}

function gmModeLabel(mode: GmMode): string {
  switch (mode) {
    case 'scripted-sample':
      return 'Scripted Local Sample';
    case 'prompt-bridge':
      return 'Antigravity Prompt GM Bridge';
    case 'local-model':
      return 'Local Inference Model';
    case 'cloud-model':
      return 'Authorized Cloud Model';
  }
}

export function App() {
  const [campaigns, setCampaigns] = useState<CampaignSummary[]>([]);
  const [capabilities, setCapabilities] = useState<CapabilityReport | null>(null);
  const [view, setView] = useState<PublicCampaignView | null>(null);

  const [heroName, setHeroName] = useState('Rowan');
  const [sampleId, setSampleId] = useState('');
  const [daystarSlotId, setDaystarSlotId] = useState('daystar-opening');

  const [actionText, setActionText] = useState('');
  const [dieFaces, setDieFaces] = useState<string[]>(['']);
  const [preview, setPreview] = useState<PreviewResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [lastFailedCommand, setLastFailedCommand] = useState<CommandEnvelope | null>(null);

  const [feedbackNote, setFeedbackNote] = useState('');
  const [orderActorId, setOrderActorId] = useState('');
  const [orderText, setOrderText] = useState('');

  const [bridgeOpen, setBridgeOpen] = useState(false);
  const [bridgePacket, setBridgePacket] = useState<BridgeExportPacket | null>(null);
  const [bridgePromptText, setBridgePromptText] = useState('');
  const [bridgePaths, setBridgePaths] = useState<{ outboxPath: string; inboxPath: string } | null>(null);
  const [bridgeNotice, setBridgeNotice] = useState<string | null>(null);
  const [bridgeAutoPoll, setBridgeAutoPoll] = useState(false);
  const [bridgeReplyJson, setBridgeReplyJson] = useState('');
  const [branches, setBranches] = useState<Array<{ id: string; head: number; parent: string | null; forkSeq: number | null }>>([]);
  const [newBranchName, setNewBranchName] = useState('');
  const [correctionReason, setCorrectionReason] = useState('');
  const [correctionNote, setCorrectionNote] = useState('');
  const [activeTab, setActiveTab] = useState<'play' | 'board' | 'combat' | 'economy' | 'character' | 'devices'>('play');
  const [displayOnly, setDisplayOnly] = useState(false);

  const eventSourceRef = useRef<EventSource | null>(null);
  const journalRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (journalRef.current) {
      journalRef.current.scrollTop = journalRef.current.scrollHeight;
    }
  }, [view?.journal.length]);

  const refreshLauncher = useCallback(async () => {
    try {
      const [cRes, capRes] = await Promise.all([listCampaigns(), getCapabilities()]);
      setCampaigns(cRes.campaigns);
      setCapabilities(capRes);
    } catch (e) {
      setErrorBanner(e instanceof Error ? e.message : 'Unable to reach local Lanternfall server.');
    }
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const token = params.get('displayToken');
    const camp = params.get('campaign');
    const br = params.get('branch') ?? 'main';
    if (token && camp) {
      setActiveDeviceToken(token);
      setDisplayOnly(true);
      void (async () => {
        try {
          const [res, capRes] = await Promise.all([fetchView(camp, br), getCapabilities()]);
          setView(res.view);
          setCapabilities(capRes);
        } catch (err) {
          setErrorBanner(err instanceof Error ? err.message : 'Display session unauthorized or expired.');
        }
      })();
      return;
    }
    void refreshLauncher();
  }, [refreshLauncher]);

  // Keep die input array aligned with pendingRoll
  useEffect(() => {
    if (view?.pendingRoll) {
      setDieFaces((prev) =>
        prev.length === view.pendingRoll!.dice.length
          ? prev
          : view.pendingRoll!.dice.map(() => ''),
      );
    } else {
      setDieFaces(['']);
    }
  }, [view?.pendingRoll]);

  // Default companion dropdown to first ally
  useEffect(() => {
    if (view) {
      const firstAlly = view.party.find((a) => a.role === 'ally');
      if (firstAlly && !view.party.some((a) => a.id === orderActorId && a.role === 'ally')) {
        setOrderActorId(firstAlly.id);
      }
    }
  }, [view, orderActorId]);

  // Subscribe to SSE updates when a campaign is open
  useEffect(() => {
    if (eventSourceRef.current) {
      eventSourceRef.current.close();
      eventSourceRef.current = null;
    }
    if (!view) return;

    const url = `/api/v1/campaigns/${encodeURIComponent(view.campaignId)}/${encodeURIComponent(view.branchId)}/stream?after=${view.revision}`;
    const es = new EventSource(url);
    es.addEventListener('update', (ev) => {
      try {
        const parsed = JSON.parse((ev as MessageEvent).data) as { view?: PublicCampaignView };
        if (parsed.view) {
          setView(parsed.view);
        }
      } catch {
        // ignore malformed stream frame
      }
    });
    eventSourceRef.current = es;

    return () => {
      es.close();
      eventSourceRef.current = null;
    };
  }, [view?.campaignId, view?.branchId]);

  const openCampaign = useCallback(async (campaignId: string, branchId: string) => {
    setBusy(true);
    setErrorBanner(null);
    setPreview(null);
    setLastFailedCommand(null);
    try {
      const [res, bRes] = await Promise.all([fetchView(campaignId, branchId), listBranches(campaignId)]);
      setView(res.view);
      setBranches(bRes.branches);
    } catch (e) {
      setErrorBanner(e instanceof Error ? e.message : 'Failed to load campaign.');
    } finally {
      setBusy(false);
    }
  }, []);

  const handleStartSample = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrorBanner(null);
    try {
      const trimmedId = sampleId.trim().toLowerCase();
      const res = await createCampaign({
        ...(trimmedId ? { id: trimmedId } : {}),
        heroName: heroName.trim() || 'Rowan',
        templateId: 'sunken-lockhouse',
      });
      setView(res.view);
      setPreview(null);
      await refreshLauncher();
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Could not start sample campaign.');
    } finally {
      setBusy(false);
    }
  };

  const handleLoadDaystar = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrorBanner(null);
    try {
      const id = daystarSlotId.trim().toLowerCase() || 'daystar-opening';
      const res = await createCampaign({
        id,
        templateId: 'daystar-opening',
      });
      setView(res.view);
      setPreview(null);
      await refreshLauncher();
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Could not load Daystar profile.');
    } finally {
      setBusy(false);
    }
  };

  const dispatchCommand = useCallback(
    async (envelope: CommandEnvelope) => {
      if (!view) return;
      setBusy(true);
      setErrorBanner(null);
      try {
        const res = await sendCommand(view.campaignId, view.branchId, envelope);
        setView(res.view);
        setLastFailedCommand(null);
        setPreview(null);
      } catch (err) {
        setLastFailedCommand(envelope);
        if (err instanceof ApiError) {
          setErrorBanner(`${err.message}${err.currentRevision !== undefined ? ` (Server revision: ${err.currentRevision})` : ''}`);
        } else {
          setErrorBanner(err instanceof Error ? err.message : 'Command failed.');
        }
      } finally {
        setBusy(false);
      }
    },
    [view],
  );

  const handleAskPreview = async () => {
    if (!view || !actionText.trim()) return;
    setBusy(true);
    setErrorBanner(null);
    try {
      const res = await requestPreview(view.campaignId, view.branchId, actionText.trim());
      setPreview(res);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Preview failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeclareAction = async (e: React.FormEvent, overrideApproachId?: string, overrideText?: string) => {
    e.preventDefault();
    if (!view) return;
    const text = (overrideText ?? actionText).trim();
    if (!text) return;
    await dispatchCommand({
      id: makeCommandId('act'),
      expectedRevision: view.revision,
      type: 'declare-action',
      data: overrideApproachId ? { text, approachId: overrideApproachId } : { text },
    });
    setActionText('');
  };

  const handleSubmitRoll = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!view?.pendingRoll) return;
    const parsedFaces = dieFaces.map((f) => Number(f.trim()));
    if (parsedFaces.some((n) => !Number.isInteger(n))) {
      setErrorBanner('Enter whole integer die faces for every die shown.');
      return;
    }
    await dispatchCommand({
      id: makeCommandId('roll'),
      expectedRevision: view.revision,
      type: 'submit-roll',
      data: {
        requestId: view.pendingRoll.id,
        faces: parsedFaces,
        method: 'manual',
      },
    });
  };

  const handleTogglePause = async () => {
    if (!view) return;
    if (view.paused) {
      await dispatchCommand({
        id: makeCommandId('resume'),
        expectedRevision: view.revision,
        type: 'resume-session',
        data: {},
      });
    } else {
      await dispatchCommand({
        id: makeCommandId('pause'),
        expectedRevision: view.revision,
        type: 'pause-session',
        data: { reason: 'Player paused session' },
      });
    }
  };

  const handleFeedbackChange = async (brevity: 'standard' | 'concise' | 'detailed') => {
    if (!view) return;
    await dispatchCommand({
      id: makeCommandId('fb'),
      expectedRevision: view.revision,
      type: 'set-feedback',
      data: feedbackNote.trim() ? { brevity, note: feedbackNote.trim() } : { brevity },
    });
  };

  const handleCompanionOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!view || !orderActorId || !orderText.trim()) return;
    await dispatchCommand({
      id: makeCommandId('ord'),
      expectedRevision: view.revision,
      type: 'companion-order',
      data: { actorId: orderActorId, orderText: orderText.trim() },
    });
    setOrderText('');
  };

  const handleExportBridge = async () => {
    if (!view) return;
    setBusy(true);
    setErrorBanner(null);
    setBridgeNotice(null);
    try {
      const res = await dispatchAntigravityBridgeApi(view.campaignId, view.branchId, actionText);
      setBridgePacket(res.packet);
      setBridgePromptText(res.promptText);
      setBridgePaths({ outboxPath: res.outboxPath, inboxPath: res.inboxPath });
      setBridgeOpen(true);
      let copied = false;
      try {
        await navigator.clipboard.writeText(res.promptText);
        copied = true;
      } catch {
        // clipboard may be blocked in headless browser
      }
      setBridgeNotice(
        copied
          ? `Wrote ${res.outboxPath} and copied the prompt to your clipboard! Paste into Antigravity or tell Antigravity to read ${res.outboxPath}.`
          : `Wrote player-safe packet to ${res.outboxPath}. Copy the prompt below into Antigravity, or tell Antigravity to write its reply to ${res.inboxPath}.`,
      );
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to dispatch Antigravity turn.');
    } finally {
      setBusy(false);
    }
  };

  const handleApplyBridgeReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!view || !bridgeReplyJson.trim()) return;
    setBusy(true);
    setErrorBanner(null);
    try {
      const res = await applyAntigravityTextApi(view.campaignId, view.branchId, bridgeReplyJson, view.revision);
      setView(res.view);
      setBridgeReplyJson('');
      setActionText('');
      setBridgeNotice(`Committed Antigravity GM reply at revision ${res.revision}.`);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Invalid Antigravity bridge reply.');
    } finally {
      setBusy(false);
    }
  };

  const handleCheckInbox = useCallback(async () => {
    if (!view) return;
    try {
      const res = await consumeAntigravityInboxApi(view.campaignId, view.branchId);
      if (res.found && res.view) {
        setView(res.view);
        setActionText('');
        setBridgeNotice(`Synced Antigravity inbox reply automatically at revision ${res.revision}!`);
      } else {
        setBridgeNotice('No reply in Antigravity inbox yet.');
      }
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to consume Antigravity inbox.');
    }
  }, [view]);

  useEffect(() => {
    if (!bridgeAutoPoll || !view || displayOnly) return;
    const timer = setInterval(() => {
      void handleCheckInbox();
    }, 2000);
    return () => clearInterval(timer);
  }, [bridgeAutoPoll, view, displayOnly, handleCheckInbox]);

  const handleReloadLatest = async () => {
    if (!view) return;
    await openCampaign(view.campaignId, view.branchId);
  };

  const handleForkBranch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!view || !newBranchName.trim()) return;
    setBusy(true);
    setErrorBanner(null);
    try {
      const cleanId = newBranchName.trim().toLowerCase().replace(/[^a-z0-9-]/g, '-');
      const res = await createBranch(view.campaignId, view.branchId, cleanId, view.revision);
      setView(res.view);
      const bRes = await listBranches(view.campaignId);
      setBranches(bRes.branches);
      setNewBranchName('');
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Could not fork branch.');
    } finally {
      setBusy(false);
    }
  };

  const handleAppendCorrection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!view || !correctionReason.trim() || !correctionNote.trim()) return;
    await dispatchCommand({
      id: makeCommandId('corr'),
      expectedRevision: view.revision,
      type: 'append-correction',
      data: {
        reason: correctionReason.trim(),
        replacementNote: correctionNote.trim(),
      },
    });
    setCorrectionReason('');
    setCorrectionNote('');
  };

  return (
    <div className="app-shell">
      <header className="top-bar">
        <div className="brand-group">
          <h1 className="brand-title">Lanternfall</h1>
          {view && (
            <button
              type="button"
              className="btn-subtle"
              onClick={() => {
                setView(null);
                setPreview(null);
                setBridgePacket(null);
                void refreshLauncher();
              }}
            >
              All Campaigns
            </button>
          )}
        </div>
        <div className="badge-row" aria-label="Runtime status">
          {view ? (
            <span
              className={`badge ${view.gmMode === 'prompt-bridge' ? 'badge-bridge' : 'badge-scripted'}`}
              data-testid="gm-mode-badge"
            >
              Mode: {gmModeLabel(view.gmMode)}
            </span>
          ) : (
            <span className="badge badge-scripted" data-testid="gm-mode-badge">
              Mode: Scripted Local Sample + Prompt Bridge
            </span>
          )}
          <span className="badge badge-bridge">
            Primary GM: Antigravity Bridge
          </span>
          <span className="badge badge-muted">Cloud API: Off ($0)</span>
          {displayOnly && (
            <span className="badge badge-bridge" data-testid="display-only-badge">
              Companion Display (Read-Only)
            </span>
          )}
          {view?.paused && <span className="badge badge-paused">Session Paused</span>}
        </div>
      </header>

      {errorBanner && (
        <div className="error-banner" role="alert" data-testid="error-banner">
          <span>{errorBanner}</span>
          <div className="action-row" style={{ marginTop: 0 }}>
            {lastFailedCommand && view && (
              <button
                type="button"
                onClick={() => void dispatchCommand(lastFailedCommand)}
                disabled={busy}
              >
                Retry Identical Command
              </button>
            )}
            {view && (
              <button type="button" onClick={() => void handleReloadLatest()} disabled={busy}>
                Reload Latest View
              </button>
            )}
            <button type="button" className="btn-subtle" onClick={() => setErrorBanner(null)}>
              Dismiss
            </button>
          </div>
        </div>
      )}

      {!view ? (
        <main className="launcher-grid">
          <section className="card" aria-labelledby="sample-heading">
            <h2 id="sample-heading">Start Neutral Local Sample</h2>
            <p className="muted">
              Play <strong>The Sunken Lockhouse</strong> locally with zero API keys or network calls.
              Name your hero, meet loyal companion Tamsin Reed, test hypotheticals without mutating state,
              and roll physical dice.
            </p>
            <form onSubmit={(e) => void handleStartSample(e)}>
              <div className="field">
                <label htmlFor="hero-name-input">Hero Name</label>
                <input
                  id="hero-name-input"
                  value={heroName}
                  onChange={(e) => setHeroName(e.target.value)}
                  placeholder="Rowan"
                  required
                />
              </div>
              <div className="field">
                <label htmlFor="sample-id-input">Optional Slot ID (lowercase letters/digits/hyphens)</label>
                <input
                  id="sample-id-input"
                  value={sampleId}
                  onChange={(e) => setSampleId(e.target.value)}
                  placeholder="auto-generated if blank"
                />
              </div>
              <button type="submit" className="btn-primary" disabled={busy} data-testid="start-sample-btn">
                Start Original Sample
              </button>
            </form>
          </section>

          <section className="card" aria-labelledby="daystar-heading">
            <h2 id="daystar-heading">Daystar Opening Profile (Opt-In)</h2>
            <p className="muted">
              Loads all four prepared heroes at <strong>Level 2 · 2,000 XP</strong> (Nuim Daystar as human hero;
              Mauve with Disable Device +12, Quinn as Universalist Wizard, Sonya of Sarenrae) with real portraits
              and no character-creation prompt. Never overwrites an existing campaign.
            </p>
            <form onSubmit={(e) => void handleLoadDaystar(e)}>
              <div className="field">
                <label htmlFor="daystar-slot-input">New Campaign Slot ID</label>
                <input
                  id="daystar-slot-input"
                  value={daystarSlotId}
                  onChange={(e) => setDaystarSlotId(e.target.value)}
                  required
                />
              </div>
              <button type="submit" className="btn-secondary" disabled={busy} data-testid="load-daystar-btn">
                Load Daystar Opening Profile
              </button>
            </form>
          </section>

          <section className="card" aria-labelledby="resume-heading">
            <h2 id="resume-heading">Resume Saved Campaigns</h2>
            {campaigns.length === 0 ? (
              <p className="muted">No saved campaigns in this local database yet. Start one on the left.</p>
            ) : (
              <div className="campaign-list" data-testid="saved-campaign-list">
                {campaigns.map((c) => (
                  <div className="campaign-row" key={c.campaignId}>
                    <div>
                      <strong>{c.title}</strong>
                      <div className="stat-line">
                        {c.campaignId} · rev {c.revision} · {c.partyNames.join(', ')}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void openCampaign(c.campaignId, c.defaultBranch)}
                      disabled={busy}
                      data-testid={`resume-${c.campaignId}`}
                    >
                      Resume
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="card" aria-labelledby="cap-heading">
            <h2 id="cap-heading">Local Host Capabilities</h2>
            <p className="muted">
              Bind: <code>{capabilities?.bindHost ?? '127.0.0.1'}</code> · External billing limit:{' '}
              <strong>${((capabilities?.monthlyLimitCents ?? 0) / 100).toFixed(2)}/mo</strong>
            </p>
            <ul className="cap-list">
              {(capabilities?.capabilities ?? []).map((cap) => (
                <li className="cap-item" key={cap.id}>
                  <span>{cap.label}</span>
                  <code>{cap.status}</code>
                </li>
              ))}
            </ul>
          </section>
        </main>
      ) : (
        <>
          <nav className="tab-bar" aria-label="Tabletop workspace views" data-testid="workspace-tabs">
            <button
              type="button"
              className={`tab-btn ${activeTab === 'play' ? 'active' : ''}`}
              data-testid="tab-play"
              onClick={() => setActiveTab('play')}
            >
              Play Table
            </button>
            <button
              type="button"
              className={`tab-btn ${activeTab === 'board' ? 'active' : ''}`}
              data-testid="tab-board"
              onClick={() => setActiveTab('board')}
            >
              Tactical Board &amp; Editor
            </button>
            <button
              type="button"
              className={`tab-btn ${activeTab === 'combat' ? 'active' : ''}`}
              data-testid="tab-combat"
              onClick={() => setActiveTab('combat')}
            >
              Combat &amp; Stunts
            </button>
            <button
              type="button"
              className={`tab-btn ${activeTab === 'economy' ? 'active' : ''}`}
              data-testid="tab-economy"
              onClick={() => setActiveTab('economy')}
            >
              Economy &amp; Story
            </button>
            <button
              type="button"
              className={`tab-btn ${activeTab === 'character' ? 'active' : ''}`}
              data-testid="tab-character"
              onClick={() => setActiveTab('character')}
            >
              Character Workbench
            </button>
            <button
              type="button"
              className={`tab-btn ${activeTab === 'devices' ? 'active' : ''}`}
              data-testid="tab-devices"
              onClick={() => setActiveTab('devices')}
            >
              Devices, Dice &amp; Audio
            </button>
          </nav>

          {activeTab === 'board' ? (
            <TacticalBoardPanel campaignId={view.campaignId} branchId={view.branchId} displayOnly={displayOnly} />
          ) : activeTab === 'combat' ? (
            <CombatPanel campaignId={view.campaignId} branchId={view.branchId} displayOnly={displayOnly} />
          ) : activeTab === 'economy' ? (
            <EconomyStoryPanel campaignId={view.campaignId} branchId={view.branchId} displayOnly={displayOnly} />
          ) : activeTab === 'character' ? (
            <CharacterWorkbenchPanel
              campaignId={view.campaignId}
              branchId={view.branchId}
              party={view.party}
              displayOnly={displayOnly}
            />
          ) : activeTab === 'devices' ? (
            <DevicesAndImmersionPanel campaignId={view.campaignId} branchId={view.branchId} displayOnly={displayOnly} />
          ) : (
        <main className="table-layout">
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <section className="card" aria-labelledby="scene-heading">
              <div className="scene-header">
                <h2 id="scene-heading" style={{ margin: 0 }}>{view.sceneTitle}</h2>
                <div className="scene-meta" data-testid="scene-meta">
                  slot:{view.campaignId}/{view.branchId} · rev:{view.revision} · time:{formatElapsed(view.elapsedSeconds)} · session:{view.sessionNumber}
                </div>
              </div>
              <p className="scene-prose" data-testid="scene-text">{view.sceneText}</p>
              <p className="muted" style={{ marginBottom: 0 }}>
                <strong>Next:</strong> {view.nextPrompt}
              </p>

              <div className="journal-list" ref={journalRef} aria-label="Campaign journal" data-testid="journal-list">
                {view.journal.map((entry) => (
                  <article className={`journal-item kind-${entry.kind}`} key={entry.id}>
                    <div className="journal-meta">
                      <span>
                        {entry.speaker ? `${entry.speaker} (${entry.kind})` : entry.kind.toUpperCase()}
                      </span>
                      <span>
                        rev {entry.revision} · {formatElapsed(entry.atSeconds)} · {entry.mode}
                      </span>
                    </div>
                    <div>{entry.text}</div>
                  </article>
                ))}
              </div>

              {preview && (
                <div className="preview-box" role="region" aria-label="Hypothetical preview" data-testid="preview-box">
                  <strong>Hypothetical Preview (No State Change · rev stays {preview.revision})</strong>
                  <p style={{ margin: '0.35rem 0' }}>
                    <em>Question:</em> {preview.question}
                  </p>
                  <p style={{ margin: '0.35rem 0' }}>{preview.observableRisks}</p>
                  <p className="stat-line" style={{ margin: '0.35rem 0' }}>{preview.mechanicalPreview}</p>
                  <div className="action-row">
                    <button
                      type="button"
                      className="btn-subtle"
                      onClick={() => setPreview(null)}
                      data-testid="decline-preview-btn"
                    >
                      Decline &amp; Keep State Unchanged
                    </button>
                  </div>
                </div>
              )}

              {view.pendingRoll ? (
                <div className="roll-box" role="region" aria-label="Pending physical roll" data-testid="pending-roll-box">
                  <h3 style={{ marginBottom: '0.35rem' }}>
                    Physical Die Required · {view.pendingRoll.actionLabel}
                  </h3>
                  <div className="stat-line">
                    Request ID: {view.pendingRoll.id} · Dice: {view.pendingRoll.dice.map((d) => `1d${d}`).join(' + ')} · Target: {view.pendingRoll.targetLabel}
                  </div>
                  <ul className="term-list">
                    {view.pendingRoll.terms.map((t, idx) => (
                      <li key={idx}>
                        {t.value >= 0 ? `+${t.value}` : t.value} {t.label} ({t.source})
                      </li>
                    ))}
                  </ul>
                  <p className="muted" style={{ margin: '0.35rem 0' }}>
                    <strong>Stakes:</strong> {view.pendingRoll.stakes}
                  </p>
                  <form className="roll-form" onSubmit={(e) => void handleSubmitRoll(e)}>
                    {view.pendingRoll.dice.map((sides, idx) => (
                      <div className="field" key={idx} style={{ marginBottom: 0, width: '140px' }}>
                        <label htmlFor={`die-face-${idx}`}>Physical d{sides} face</label>
                        <input
                          id={`die-face-${idx}`}
                          data-testid={`die-face-input-${idx}`}
                          type="number"
                          min={1}
                          max={sides}
                          required
                          disabled={busy || view.paused}
                          value={dieFaces[idx] ?? ''}
                          onChange={(e) => {
                            const copy = [...dieFaces];
                            copy[idx] = e.target.value;
                            setDieFaces(copy);
                          }}
                        />
                      </div>
                    ))}
                    <button
                      type="submit"
                      className="btn-primary"
                      disabled={busy || view.paused}
                      data-testid="submit-roll-btn"
                    >
                      Submit Physical Face
                    </button>
                  </form>
                </div>
              ) : (
                <form onSubmit={(e) => void handleDeclareAction(e)}>
                  <div className="field">
                    <label htmlFor="action-input">Your Hero&apos;s Question or Committed Action (Free Text)</label>
                    <textarea
                      id="action-input"
                      data-testid="action-input"
                      rows={2}
                      disabled={busy || view.paused}
                      value={actionText}
                      onChange={(e) => setActionText(e.target.value)}
                      placeholder='Try "Could I leap the spillway gap?" (Preview) or "I wrap the chain with the burlap rag and lift the grate."'
                    />
                  </div>
                  <div className="action-row">
                    <button
                      type="submit"
                      className="btn-primary"
                      disabled={busy || view.paused || displayOnly || !actionText.trim()}
                      data-testid="declare-action-btn"
                    >
                      Declare Action (Commit)
                    </button>
                    <button
                      type="button"
                      className="btn-secondary"
                      disabled={busy || !actionText.trim()}
                      onClick={() => void handleAskPreview()}
                      data-testid="preview-action-btn"
                    >
                      Ask GM (Preview · No Commit)
                    </button>
                    <button
                      type="button"
                      className="btn-secondary"
                      disabled={busy || displayOnly}
                      onClick={() => void handleExportBridge()}
                      data-testid="open-bridge-btn"
                    >
                      Send to Antigravity GM
                    </button>
                  </div>

                  {view.approaches.length > 0 && (
                    <div style={{ marginTop: '0.85rem' }}>
                      <div className="muted" style={{ fontSize: '0.82rem' }}>
                        Optional approach cues (never compulsory — click to fill free text):
                      </div>
                      <div className="approach-grid">
                        {view.approaches.map((a) => (
                          <button
                            type="button"
                            key={a.id}
                            className="approach-btn"
                            disabled={busy || view.paused}
                            data-testid={`approach-${a.id}`}
                            onClick={() => setActionText(a.sampleText)}
                          >
                            <strong>{a.label}</strong>
                            <span>{a.hint}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </form>
              )}
            </section>

            {bridgeOpen && (
              <section className="card" aria-labelledby="bridge-heading" data-testid="bridge-panel">
                <div className="scene-header">
                  <h3 id="bridge-heading" style={{ margin: 0 }}>Antigravity GM Bridge (Primary Unscripted GM)</h3>
                  <button type="button" className="btn-subtle" onClick={() => setBridgeOpen(false)}>
                    Close Bridge
                  </button>
                </div>
                <p className="muted">
                  Exports <strong>player-safe context only</strong> (zero hidden GM notes or secrets) to{' '}
                  <code>{bridgePaths?.outboxPath ?? 'local/bridge/outbox.json'}</code>. Paste the prompt into Antigravity
                  chat, then either paste Antigravity&apos;s reply (plain JSON or <code>```json</code> block) below or let
                  Antigravity write directly to <code>{bridgePaths?.inboxPath ?? 'local/bridge/inbox.json'}</code>.
                </p>
                {bridgeNotice && (
                  <p className="stat-line" data-testid="bridge-notice" style={{ color: 'var(--teal)', marginBottom: '0.6rem' }}>
                    {bridgeNotice}
                  </p>
                )}
                <div className="action-row" style={{ marginTop: 0, marginBottom: '0.75rem' }}>
                  <button
                    type="button"
                    className="btn-secondary"
                    disabled={busy || displayOnly}
                    data-testid="check-inbox-btn"
                    onClick={() => void handleCheckInbox()}
                  >
                    Check Antigravity Inbox
                  </button>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.88rem' }}>
                    <input
                      type="checkbox"
                      checked={bridgeAutoPoll}
                      disabled={displayOnly}
                      onChange={(e) => setBridgeAutoPoll(e.target.checked)}
                    />
                    Auto-sync inbox every 2s
                  </label>
                </div>
                {bridgePacket && (
                  <div className="field">
                    <label htmlFor="bridge-export-box">Ready-to-Paste Antigravity Prompt (Player-Safe)</label>
                    <textarea
                      id="bridge-export-box"
                      data-testid="bridge-export-box"
                      className="mono-textarea"
                      readOnly
                      value={bridgePromptText || JSON.stringify(bridgePacket, null, 2)}
                    />
                  </div>
                )}
                <form onSubmit={(e) => void handleApplyBridgeReply(e)}>
                  <div className="field">
                    <label htmlFor="bridge-reply-input">Paste Antigravity Reply (Raw JSON or ```json Code Block)</label>
                    <textarea
                      id="bridge-reply-input"
                      data-testid="bridge-reply-input"
                      className="mono-textarea"
                      value={bridgeReplyJson}
                      onChange={(e) => setBridgeReplyJson(e.target.value)}
                      placeholder={'```json\n{"narration":"...","nextPrompt":"What do you do?","elapsedSecondsDelta":6}\n```'}
                    />
                  </div>
                  <button
                    type="submit"
                    className="btn-primary"
                    disabled={busy || view.paused || displayOnly || !bridgeReplyJson.trim()}
                    data-testid="apply-bridge-btn"
                  >
                    Validate &amp; Apply Antigravity Reply
                  </button>
                </form>
              </section>
            )}
          </div>

          <aside style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <section className="card" aria-labelledby="party-heading">
              <h3 id="party-heading">Company ({view.party.length})</h3>
              <div className="party-list" data-testid="party-list">
                {view.party.map((actor) => {
                  const hasPortrait = actor.portraitId && Boolean(view.mediaHandles[actor.portraitId]);
                  const imgUrl = hasPortrait
                    ? `/api/v1/campaigns/${encodeURIComponent(view.campaignId)}/${encodeURIComponent(view.branchId)}/media/${encodeURIComponent(actor.portraitId!)}`
                    : null;
                  return (
                    <div className="party-card" key={actor.id} data-testid={`party-card-${actor.id}`}>
                      {imgUrl ? (
                        <img className="avatar-img" src={imgUrl} alt={`${actor.name} portrait`} />
                      ) : (
                        <div className="avatar-fallback" aria-hidden="true">
                          {actor.name.slice(0, 2).toUpperCase()}
                        </div>
                      )}
                      <div>
                        <strong>{actor.name}</strong>{' '}
                        <span className="badge badge-muted">
                          {actor.controller === 'human' ? 'Human Hero' : 'AI Ally'}
                        </span>
                        <div className="stat-line">
                          {actor.className} Lv {actor.level} · {actor.xp.toLocaleString()} XP
                        </div>
                        <div className="stat-line">
                          HP {actor.hp}/{actor.maxHp} · AC {actor.ac} · Fort +{actor.saves.Fort} Ref +{actor.saves.Ref} Will +{actor.saves.Will}
                        </div>
                        {actor.arcaneSchool && (
                          <div className="stat-line">
                            School: {actor.arcaneSchool} · Slots: {actor.schoolSlots ?? 0}
                          </div>
                        )}
                        {actor.skills['Disable Device'] && actor.skills['Disable Device'].ranks > 0 && (
                          <div className="stat-line">
                            Disable Device: +{actor.skills['Disable Device'].total} ({actor.skills['Disable Device'].ranks} ranks)
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="card" aria-labelledby="controls-heading">
              <h3 id="controls-heading">Table Controls</h3>
              <div className="action-row" style={{ marginTop: 0, marginBottom: '0.85rem' }}>
                <button type="button" onClick={() => void handleTogglePause()} disabled={busy || displayOnly} data-testid="pause-resume-btn">
                  {view.paused ? 'Resume Session' : 'Pause Session'}
                </button>
                <button type="button" className="btn-subtle" onClick={() => void handleReloadLatest()} disabled={busy}>
                  Sync State
                </button>
              </div>

              <div className="field">
                <label htmlFor="feedback-select">
                  Session Feedback (temporary · expires on pause/close)
                </label>
                <select
                  id="feedback-select"
                  data-testid="feedback-select"
                  value={view.feedback.brevity}
                  disabled={busy}
                  onChange={(e) => void handleFeedbackChange(e.target.value as 'standard' | 'concise' | 'detailed')}
                >
                  <option value="standard">Standard narration &amp; dialogue</option>
                  <option value="concise">Concise (shorter beats this session)</option>
                  <option value="detailed">Detailed descriptions</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="feedback-note">Optional feedback note</label>
                <input
                  id="feedback-note"
                  value={feedbackNote}
                  onChange={(e) => setFeedbackNote(e.target.value)}
                  placeholder="e.g. Less banter during rain scenes"
                />
              </div>

              {view.party.some((a) => a.role === 'ally') && (
                <form onSubmit={(e) => void handleCompanionOrder(e)} style={{ marginTop: '0.85rem' }}>
                  <div className="field">
                    <label htmlFor="companion-select">Order an AI Companion</label>
                    <select
                      id="companion-select"
                      value={orderActorId}
                      onChange={(e) => setOrderActorId(e.target.value)}
                      disabled={busy || view.paused}
                    >
                      {view.party
                        .filter((a) => a.role === 'ally')
                        .map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.name}
                          </option>
                        ))}
                    </select>
                  </div>
                  <div className="field">
                    <label htmlFor="companion-order-input">Order</label>
                    <input
                      id="companion-order-input"
                      data-testid="companion-order-input"
                      value={orderText}
                      onChange={(e) => setOrderText(e.target.value)}
                      disabled={busy || view.paused}
                      placeholder="Hold the towpath door and watch the pier"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busy || view.paused || !orderText.trim()}
                    data-testid="send-order-btn"
                  >
                    Give Order
                  </button>
                </form>
              )}
            </section>

            <section className="card" aria-labelledby="history-heading">
              <h3 id="history-heading">Branches &amp; Corrections</h3>
              {branches.length > 0 && (
                <div className="field">
                  <label htmlFor="branch-switch-select">Active Timeline Branch</label>
                  <select
                    id="branch-switch-select"
                    value={view.branchId}
                    disabled={busy}
                    onChange={(e) => void openCampaign(view.campaignId, e.target.value)}
                  >
                    {branches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.id} (rev {b.head}{b.parent ? `, forked from ${b.parent}@${b.forkSeq}` : ''})
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <form onSubmit={(e) => void handleForkBranch(e)}>
                <div className="field">
                  <label htmlFor="fork-branch-input">Fork New Branch from rev {view.revision}</label>
                  <input
                    id="fork-branch-input"
                    value={newBranchName}
                    onChange={(e) => setNewBranchName(e.target.value)}
                    placeholder="alt-timeline"
                  />
                </div>
                <button type="submit" disabled={busy || !newBranchName.trim()}>
                  Create Branch
                </button>
              </form>

              <form onSubmit={(e) => void handleAppendCorrection(e)} style={{ marginTop: '0.85rem' }}>
                <div className="field">
                  <label htmlFor="corr-reason-input">Append Correction (never rewrites history)</label>
                  <input
                    id="corr-reason-input"
                    value={correctionReason}
                    onChange={(e) => setCorrectionReason(e.target.value)}
                    placeholder="Reason (e.g. Misread die face)"
                  />
                </div>
                <div className="field">
                  <input
                    aria-label="Replacement correction note"
                    value={correctionNote}
                    onChange={(e) => setCorrectionNote(e.target.value)}
                    placeholder="Compensating note / corrected fact"
                  />
                </div>
                <button
                  type="submit"
                  className="btn-subtle"
                  disabled={busy || view.paused || displayOnly || !correctionReason.trim() || !correctionNote.trim()}
                >
                  Append Correction
                </button>
              </form>
            </section>
          </aside>
        </main>
          )}
        </>
      )}
    </div>
  );
}
