import { useCallback, useEffect, useState } from 'react';
import {
  createPairingCodeApi,
  listDevicesApi,
  redeemPairingCodeApi,
  revokeDeviceApi,
  triggerBackupApi,
} from '../api.js';

interface Props {
  readonly campaignId: string;
  readonly branchId: string;
  readonly displayOnly: boolean;
}

export function DevicesAndImmersionPanel({ campaignId, branchId, displayOnly }: Props) {
  const [devices, setDevices] = useState<
    Array<{ deviceId: string; role: string; label: string; revoked: boolean; expiresAtMs: number }>
  >([]);
  const [deviceLabel, setDeviceLabel] = useState('Living Room Tablet');
  const [latestCode, setLatestCode] = useState<string | null>(null);
  const [displayLink, setDisplayLink] = useState<string | null>(null);
  const [lanMsg, setLanMsg] = useState<string | null>(null);
  const [backupMsg, setBackupMsg] = useState<string | null>(null);

  // Phase 04 Dice Tray Spike (explicitly labeled fixture / manual review only)
  const [cameraPermission, setCameraPermission] = useState<'not-requested' | 'denied-fallback'>('not-requested');
  const [trayState, setTrayState] = useState<string>('requested (manual physical entry active; live webcam pending)');

  // Phase 15 Speech Interruption & Mix Fallback
  const [speakingLine, setSpeakingLine] = useState<string | null>(null);
  const [typedDraft, setTypedDraft] = useState('Hold the towpath door');
  const [committedLine, setCommittedLine] = useState<string | null>(null);
  const [musicDuckDb] = useState(-8);
  const [muted, setMuted] = useState({ narrator: false, music: false, ambience: false });

  const refreshDevices = useCallback(async () => {
    try {
      const res = await listDevicesApi();
      setDevices(res.devices);
    } catch {
      // ignore if restricted
    }
  }, []);

  useEffect(() => {
    if (!displayOnly) void refreshDevices();
  }, [displayOnly, refreshDevices]);

  const handlePairDisplay = async () => {
    setLanMsg(null);
    try {
      const codeRes = await createPairingCodeApi('display-only', deviceLabel);
      setLatestCode(codeRes.pairing.code);
      const redeemed = await redeemPairingCodeApi(codeRes.pairing.code);
      const url = `${window.location.origin}/?campaign=${encodeURIComponent(campaignId)}&branch=${encodeURIComponent(branchId)}&displayToken=${encodeURIComponent(redeemed.session.token)}`;
      setDisplayLink(url);
      setLanMsg(`Issued display-only session for "${redeemed.session.label}" (${redeemed.session.deviceId}).`);
      await refreshDevices();
    } catch (err) {
      setLanMsg(err instanceof Error ? err.message : 'Pairing failed.');
    }
  };

  const handleRevoke = async (deviceId: string) => {
    await revokeDeviceApi(deviceId);
    setLanMsg(`Revoked device ${deviceId}.`);
    await refreshDevices();
  };

  const handleRunBackup = async () => {
    setBackupMsg(null);
    try {
      const res = await triggerBackupApi();
      setBackupMsg(`Verified online SQLite backup written to: ${res.backupPath}`);
    } catch (err) {
      setBackupMsg(err instanceof Error ? err.message : 'Backup failed.');
    }
  };

  return (
    <div className="launcher-grid" data-testid="devices-immersion-panel">
      <section className="card">
        <h2>LAN Companion Displays (Phase 10 · F02)</h2>
        <p className="muted">
          Server binds to <code>127.0.0.1</code> by default. Paired <strong>display-only</strong> devices receive
          player-safe views &amp; live SSE updates, and are blocked (<code>403</code>) from submitting gameplay commands.
        </p>
        {!displayOnly ? (
          <>
            <div className="field">
              <label htmlFor="device-label-input">Companion Device Label</label>
              <input
                id="device-label-input"
                value={deviceLabel}
                onChange={(e) => setDeviceLabel(e.target.value)}
              />
            </div>
            <button type="button" className="btn-primary" data-testid="create-display-session-btn" onClick={() => void handlePairDisplay()}>
              Generate Display-Only Session Link
            </button>{' '}
            <button type="button" className="btn-secondary" data-testid="run-backup-btn" onClick={() => void handleRunBackup()}>
              Take Online SQLite Backup
            </button>
            {backupMsg && (
              <p className="stat-line" data-testid="backup-status" style={{ marginTop: '0.5rem', color: 'var(--success)' }}>
                {backupMsg}
              </p>
            )}
            {latestCode && (
              <p className="stat-line" style={{ marginTop: '0.5rem' }}>
                One-use pairing code redeemed: <code>{latestCode}</code>
              </p>
            )}
            {displayLink && (
              <div className="field" style={{ marginTop: '0.5rem' }}>
                <label htmlFor="display-link-box">Companion Display URL (Open in a second browser tab/window)</label>
                <input id="display-link-box" data-testid="display-link-box" readOnly value={displayLink} />
              </div>
            )}
            {lanMsg && <p className="stat-line" style={{ color: 'var(--teal)' }}>{lanMsg}</p>}

            <h3 style={{ marginTop: '0.85rem' }}>Paired Devices ({devices.length})</h3>
            <div className="campaign-list">
              {devices.map((d) => (
                <div className="campaign-row" key={d.deviceId}>
                  <div>
                    <strong>{d.label}</strong>{' '}
                    <span className="badge badge-muted">{d.role}</span>
                    <div className="stat-line">{d.deviceId} · {d.revoked ? 'REVOKED' : 'ACTIVE'}</div>
                  </div>
                  {!d.revoked && (
                    <button
                      type="button"
                      className="btn-subtle"
                      data-testid={`revoke-${d.deviceId}`}
                      onClick={() => void handleRevoke(d.deviceId)}
                    >
                      Revoke
                    </button>
                  )}
                </div>
              ))}
            </div>
          </>
        ) : (
          <p className="stat-line">You are viewing this campaign in Display-Only mode; host administration is local-only.</p>
        )}
      </section>

      <section className="card">
        <h2>Physical Dice Tray Spike (Phase 04 · Fixture Only)</h2>
        <span className="badge badge-muted" style={{ marginBottom: '0.6rem' }}>
          Status: Manual Entry Active · Live Webcam Pending
        </span>
        <p className="muted">
          Camera video is never requested automatically and raw frames are never retained. Rehearse failure modes below
          without inventing PC rolls:
        </p>
        <div className="stat-line" data-testid="dice-tray-state" style={{ marginBottom: '0.75rem' }}>
          Camera: <strong>{cameraPermission}</strong> · Tray State: <strong>{trayState}</strong>
        </div>
        <div className="action-row" style={{ marginTop: 0 }}>
          <button
            type="button"
            onClick={() => {
              setCameraPermission('denied-fallback');
              setTrayState('interrupted -> pending physical request preserved for manual face entry (0 invented rolls)');
            }}
          >
            Rehearse Permission Denied
          </button>
          <button
            type="button"
            onClick={() =>
              setTrayState('review -> ambiguous 6/9 orientation flagged; awaiting explicit human confirmation')
            }
          >
            Rehearse 6/9 Ambiguity
          </button>
          <button
            type="button"
            onClick={() =>
              setTrayState('review -> tray polygon shifted; recalibration or manual entry required')
            }
          >
            Rehearse Tray Shift
          </button>
        </div>
      </section>

      <section className="card">
        <h2>Speech Interruption &amp; Mix Fallback (Phase 15 · E02/E03)</h2>
        <span className="badge badge-muted" style={{ marginBottom: '0.6rem' }}>
          Fallback: Captions + Text (Local TTS/STT Model Pending)
        </span>
        <p className="muted">
          Music ducks by {musicDuckDb} dB under dialogue. Starting narration never clears your typed draft; interrupting
          stops speech and commits one final intent.
        </p>
        <div className="action-row" style={{ marginTop: 0, marginBottom: '0.65rem' }}>
          <button
            type="button"
            data-testid="start-narration-btn"
            onClick={() => setSpeakingLine('Tamsin: "Wait—listen to the river sluice before we step onto the pier..."')}
          >
            Simulate Narration Line
          </button>
          <button
            type="button"
            className="btn-secondary"
            data-testid="interrupt-commit-btn"
            onClick={() => {
              setSpeakingLine(null);
              setCommittedLine(typedDraft);
            }}
          >
            Stop &amp; Commit Revised Draft
          </button>
        </div>
        {speakingLine && (
          <div className="preview-box" data-testid="active-captions">
            <strong>Live Captions:</strong> {speakingLine}
          </div>
        )}
        <div className="field">
          <label htmlFor="speech-draft-input">Editable Typed Draft (preserved during speech)</label>
          <input
            id="speech-draft-input"
            data-testid="speech-draft-input"
            value={typedDraft}
            onChange={(e) => setTypedDraft(e.target.value)}
          />
        </div>
        {committedLine && (
          <p className="stat-line" data-testid="speech-committed-intent" style={{ color: 'var(--success)' }}>
            Single committed intent: &ldquo;{committedLine}&rdquo;
          </p>
        )}
        <div className="action-row">
          {(['narrator', 'music', 'ambience'] as const).map((ch) => (
            <button
              key={ch}
              type="button"
              className="btn-subtle"
              onClick={() => setMuted((m) => ({ ...m, [ch]: !m[ch] }))}
            >
              {muted[ch] ? `Unmute ${ch}` : `Mute ${ch}`}
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
