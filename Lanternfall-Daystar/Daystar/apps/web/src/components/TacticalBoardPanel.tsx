import { useCallback, useEffect, useRef, useState } from 'react';
import * as PIXI from 'pixi.js';
import {
  type BoardValidationReport,
  type QuarterRotation,
  type SurfaceCell,
  type TacticalBoard,
  pickStackedSurface,
  projectIso,
} from '@lanternfall/maps';
import {
  computeBoardAoeApi,
  createAssetApi,
  editBoard,
  fetchBoard,
  generateProceduralGraphApi,
  listAssetsApi,
  moveBoardToken,
} from '../api.js';

interface Props {
  readonly campaignId: string;
  readonly branchId: string;
  readonly displayOnly: boolean;
}

const CANVAS_W = 760;
const CANVAS_H = 440;

function computeCenteredOrigin(
  surfaces: readonly SurfaceCell[],
  rotation: QuarterRotation,
  zoom: number,
): { readonly originX: number; readonly originY: number } {
  if (surfaces.length === 0) return { originX: CANVAS_W / 2, originY: CANVAS_H / 2 };
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const s of surfaces) {
    const p = projectIso(s.x, s.y, s.zFeet, rotation, zoom, 0, 0);
    if (p.screenX < minX) minX = p.screenX;
    if (p.screenX > maxX) maxX = p.screenX;
    if (p.screenY < minY) minY = p.screenY;
    if (p.screenY > maxY) maxY = p.screenY;
  }
  return {
    originX: CANVAS_W / 2 - (minX + maxX) / 2,
    originY: CANVAS_H / 2 - (minY + maxY) / 2 + 12,
  };
}

export function TacticalBoardPanel({ campaignId, branchId, displayOnly }: Props) {
  const [mode, setMode] = useState<'player' | 'editor'>('player');
  const [board, setBoard] = useState<TacticalBoard | null>(null);
  const [validation, setValidation] = useState<BoardValidationReport | null>(null);
  const [canUndo, setCanUndo] = useState(false);

  const [rotation, setRotation] = useState<QuarterRotation>(0);
  const [zoom, setZoom] = useState<number>(0.85);
  const [selectedSurface, setSelectedSurface] = useState<SurfaceCell | null>(null);
  const [selectedTokenId, setSelectedTokenId] = useState<string>('ally-below');
  const [editFloor, setEditFloor] = useState<'L0' | 'L1'>('L1');
  const [paintX, setPaintX] = useState('5');
  const [paintY, setPaintY] = useState('2');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [rendererMode, setRendererMode] = useState<'pixi' | 'canvas2d'>('pixi');

  // Top-down calibration tool (D02)
  const [calPx, setCalPx] = useState('900');
  const [calFeet, setCalFeet] = useState('90');
  const [calResult, setCalResult] = useState<{
    pixelsPerSquare: number;
    squaresInSpan: number;
    playerSafeLabels: string[];
  } | null>(null);
  const [aoeCells, setAoeCells] = useState<string[]>([]);
  const [aoeLabel, setAoeLabel] = useState<string | null>(null);
  const [procGraph, setProcGraph] = useState<{
    seed: number;
    rooms: Array<{ id: string; label: string; kind: string }>;
    allRoomsReachableFromEntry: boolean;
    hasVerifiedExit: boolean;
  } | null>(null);
  const [assets, setAssets] = useState<Array<{ id: string; name: string; category: string; pixelsPerSquare: number; sha256: string }>>([]);
  const [assetName, setAssetName] = useState('Lantern Marker Token');

  const mountRef = useRef<HTMLDivElement | null>(null);
  const pixiAppRef = useRef<PIXI.Application | null>(null);

  const loadBoard = useCallback(
    async (targetMode: 'player' | 'editor') => {
      try {
        const res = await fetchBoard(campaignId, branchId, displayOnly ? 'player' : targetMode);
        setBoard(res.board);
        setValidation(res.validation);
        setCanUndo(res.canUndo);
        setMode(res.mode);
      } catch (err) {
        setStatusMsg(err instanceof Error ? err.message : 'Failed to load tactical board.');
      }
    },
    [campaignId, branchId, displayOnly],
  );

  useEffect(() => {
    void loadBoard(mode);
    void listAssetsApi(campaignId).then((r) => setAssets(r.assets)).catch(() => {});
  }, [loadBoard, mode, campaignId]);

  // Render isometric board with PixiJS v8 (automatic Canvas 2D fallback if WebGL context unavailable)
  useEffect(() => {
    const container = mountRef.current;
    if (!container || !board) return;

    let cancelled = false;

    const { originX, originY } = computeCenteredOrigin(board.surfaces, rotation, zoom);

    const drawCanvas2DFallback = () => {
      if (cancelled) return;
      setRendererMode('canvas2d');
      container.innerHTML = '';
      const canvas = document.createElement('canvas');
      canvas.width = CANVAS_W;
      canvas.height = CANVAS_H;
      canvas.style.width = '100%';
      canvas.style.height = 'auto';
      canvas.style.display = 'block';
      container.appendChild(canvas);

      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.fillStyle = '#12100e';
      ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

      const ranked = board.surfaces
        .map((s) => ({ s, p: projectIso(s.x, s.y, s.zFeet, rotation, zoom, originX, originY) }))
        .sort((a, b) => a.p.depthKey - b.p.depthKey);

      const hw = 64 * zoom;
      const hh = 32 * zoom;

      for (const { s, p } of ranked) {
        if (s.zFeet > 0) {
          // Extrusion pillar down to z=0
          const base = projectIso(s.x, s.y, 0, rotation, zoom, originX, originY);
          ctx.strokeStyle = 'rgba(224, 159, 62, 0.35)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(p.screenX, p.screenY + hh);
          ctx.lineTo(base.screenX, base.screenY + hh);
          ctx.stroke();
        }

        ctx.beginPath();
        ctx.moveTo(p.screenX, p.screenY - hh);
        ctx.lineTo(p.screenX + hw, p.screenY);
        ctx.lineTo(p.screenX, p.screenY + hh);
        ctx.lineTo(p.screenX - hw, p.screenY);
        ctx.closePath();

        const isSelected = selectedSurface?.id === s.id;
        ctx.fillStyle = !s.revealed
          ? '#3b2038'
          : s.zFeet > 0
            ? '#523b21'
            : '#2a2621';
        ctx.fill();
        ctx.lineWidth = isSelected ? 3 : 1;
        ctx.strokeStyle = isSelected ? '#f2b85c' : s.zFeet > 0 ? '#c99344' : '#594e40';
        ctx.stroke();
      }

      // Draw edges (stairs / doors)
      for (const edge of board.edges) {
        const from = board.surfaces.find((s) => s.id === edge.fromSurfaceId);
        const to = board.surfaces.find((s) => s.id === edge.toSurfaceId);
        if (!from || !to) continue;
        const p1 = projectIso(from.x, from.y, from.zFeet, rotation, zoom, originX, originY);
        const p2 = projectIso(to.x, to.y, to.zFeet, rotation, zoom, originX, originY);
        ctx.beginPath();
        ctx.moveTo(p1.screenX, p1.screenY);
        ctx.lineTo(p2.screenX, p2.screenY);
        ctx.lineWidth = edge.kind === 'stair' || edge.kind === 'door' ? 3 : 1;
        ctx.strokeStyle =
          edge.kind === 'door'
            ? edge.closed
              ? '#e06d5b'
              : '#79b879'
            : edge.kind === 'stair'
              ? '#f2b85c'
              : 'rgba(191,180,163,0.22)';
        ctx.stroke();
      }

      // Draw tokens
      for (const token of board.tokens) {
        const cell = board.surfaces.find((s) => s.id === token.surfaceId);
        if (!cell) continue;
        const p = projectIso(cell.x, cell.y, cell.zFeet, rotation, zoom, originX, originY);
        ctx.beginPath();
        ctx.arc(p.screenX, p.screenY - 12 * zoom, 13 * zoom, 0, Math.PI * 2);
        ctx.fillStyle = token.hidden ? '#9c4076' : token.team === 'party' ? '#58b8a8' : '#e06d5b';
        ctx.fill();
        ctx.lineWidth = selectedTokenId === token.id ? 3 : 1.5;
        ctx.strokeStyle = selectedTokenId === token.id ? '#f2b85c' : '#141210';
        ctx.stroke();
        ctx.fillStyle = '#f3ece1';
        ctx.font = '11px Segoe UI, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(token.name, p.screenX, p.screenY - 28 * zoom);
      }
    };

    const renderWithPixi = async () => {
      try {
        if (pixiAppRef.current) {
          pixiAppRef.current.destroy(true, { children: true });
          pixiAppRef.current = null;
        }
        const app = new PIXI.Application();
        await app.init({
          width: CANVAS_W,
          height: CANVAS_H,
          background: '#12100e',
          antialias: true,
        });
        if (cancelled) {
          app.destroy(true, { children: true });
          return;
        }
        pixiAppRef.current = app;
        setRendererMode('pixi');
        container.innerHTML = '';
        app.canvas.style.width = '100%';
        app.canvas.style.height = 'auto';
        app.canvas.style.display = 'block';
        container.appendChild(app.canvas);

        const g = new PIXI.Graphics();
        const ranked = board.surfaces
          .map((s) => ({ s, p: projectIso(s.x, s.y, s.zFeet, rotation, zoom, originX, originY) }))
          .sort((a, b) => a.p.depthKey - b.p.depthKey);

        const hw = 64 * zoom;
        const hh = 32 * zoom;

        for (const { s, p } of ranked) {
          if (s.zFeet > 0) {
            const base = projectIso(s.x, s.y, 0, rotation, zoom, originX, originY);
            g.moveTo(p.screenX, p.screenY + hh)
              .lineTo(base.screenX, base.screenY + hh)
              .stroke({ width: 2, color: 0xe09f3e, alpha: 0.4 });
          }

          const isAoe = aoeCells.includes(s.id);
          const fillColor = !s.revealed ? 0x3b2038 : isAoe ? 0x7d3b22 : s.zFeet > 0 ? 0x523b21 : 0x2a2621;
          const isSelected = selectedSurface?.id === s.id;
          const strokeColor = isSelected ? 0xf2b85c : isAoe ? 0xff925c : s.zFeet > 0 ? 0xc99344 : 0x594e40;

          g.poly([
            p.screenX,
            p.screenY - hh,
            p.screenX + hw,
            p.screenY,
            p.screenX,
            p.screenY + hh,
            p.screenX - hw,
            p.screenY,
          ])
            .fill(fillColor)
            .stroke({ width: isSelected ? 3 : 1, color: strokeColor });
        }

        for (const edge of board.edges) {
          const from = board.surfaces.find((s) => s.id === edge.fromSurfaceId);
          const to = board.surfaces.find((s) => s.id === edge.toSurfaceId);
          if (!from || !to) continue;
          const p1 = projectIso(from.x, from.y, from.zFeet, rotation, zoom, originX, originY);
          const p2 = projectIso(to.x, to.y, to.zFeet, rotation, zoom, originX, originY);
          const color =
            edge.kind === 'door'
              ? edge.closed
                ? 0xe06d5b
                : 0x79b879
              : edge.kind === 'stair'
                ? 0xf2b85c
                : 0xbfb4a3;
          g.moveTo(p1.screenX, p1.screenY)
            .lineTo(p2.screenX, p2.screenY)
            .stroke({ width: edge.kind === 'door' || edge.kind === 'stair' ? 3 : 1, color, alpha: edge.kind === 'walk' ? 0.25 : 0.9 });
        }

        app.stage.addChild(g);

        for (const token of board.tokens) {
          const cell = board.surfaces.find((s) => s.id === token.surfaceId);
          if (!cell) continue;
          const p = projectIso(cell.x, cell.y, cell.zFeet, rotation, zoom, originX, originY);
          const tg = new PIXI.Graphics();
          const fill = token.hidden ? 0x9c4076 : token.team === 'party' ? 0x58b8a8 : 0xe06d5b;
          tg.circle(p.screenX, p.screenY - 12 * zoom, 13 * zoom)
            .fill(fill)
            .stroke({ width: selectedTokenId === token.id ? 3 : 1.5, color: selectedTokenId === token.id ? 0xf2b85c : 0x141210 });
          app.stage.addChild(tg);

          const label = new PIXI.Text({
            text: token.name,
            style: { fill: 0xf3ece1, fontSize: 11, fontFamily: 'Segoe UI, sans-serif' },
          });
          label.anchor.set(0.5, 1);
          label.position.set(p.screenX, p.screenY - 26 * zoom);
          app.stage.addChild(label);
        }
      } catch {
        drawCanvas2DFallback();
      }
    };

    void renderWithPixi();

    return () => {
      cancelled = true;
      if (pixiAppRef.current) {
        pixiAppRef.current.destroy(true, { children: true });
        pixiAppRef.current = null;
      }
    };
  }, [board, rotation, zoom, selectedSurface, selectedTokenId, aoeCells]);

  const handleCanvasClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!board || !mountRef.current) return;
    const rect = mountRef.current.getBoundingClientRect();
    const scaleX = CANVAS_W / rect.width;
    const scaleY = CANVAS_H / rect.height;
    const sx = (e.clientX - rect.left) * scaleX;
    const sy = (e.clientY - rect.top) * scaleY;

    const { originX, originY } = computeCenteredOrigin(board.surfaces, rotation, zoom);
    const picked = pickStackedSurface(sx, sy, board.surfaces, rotation, zoom, originX, originY);
    setSelectedSurface(picked);
    if (picked) {
      const tokenHere = board.tokens.find((t) => t.surfaceId === picked.id);
      if (tokenHere) setSelectedTokenId(tokenHere.id);
      setStatusMsg(
        `Picked surface ${picked.id} (${picked.floorId}, x:${picked.x}, y:${picked.y}, z:+${picked.zFeet} ft)${tokenHere ? ` · Token: ${tokenHere.name}` : ''}`,
      );
    }
  };

  const handleMoveToken = async (targetSurfaceId: string) => {
    if (!selectedTokenId) return;
    setStatusMsg(null);
    try {
      const res = await moveBoardToken(campaignId, branchId, selectedTokenId, targetSurfaceId);
      setBoard(res.board);
      setStatusMsg(`Moved ${selectedTokenId} via legal route: ${res.route.join(' -> ')}`);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Move rejected.');
    }
  };

  const handlePaintCell = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await editBoard(campaignId, branchId, {
        op: 'paint-cell',
        floorId: editFloor,
        x: Number(paintX),
        y: Number(paintY),
      });
      if (res.board) setBoard(res.board);
      if (res.validation) setValidation(res.validation);
      setCanUndo(Boolean(res.canUndo));
      setStatusMsg(`Painted cell on ${editFloor} (${paintX}, ${paintY}); lower floors left unchanged.`);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Paint failed.');
    }
  };

  const handleToggleDoor = async () => {
    try {
      const res = await editBoard(campaignId, branchId, {
        op: 'toggle-door',
        fromSurfaceId: 'walk-5-1',
        toSurfaceId: 'secret-6-1',
      });
      if (res.board) setBoard(res.board);
      if (res.validation) setValidation(res.validation);
      setCanUndo(Boolean(res.canUndo));
      setStatusMsg('Toggled door between walk-5-1 and secret-6-1.');
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Door toggle failed.');
    }
  };

  const handleUndo = async () => {
    const res = await editBoard(campaignId, branchId, { op: 'undo' });
    if (res.board) setBoard(res.board);
    if (res.validation) setValidation(res.validation);
    setCanUndo(Boolean(res.canUndo));
    setStatusMsg('Undid last map edit.');
  };

  const handleCalibrate = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await editBoard(campaignId, branchId, {
      op: 'calibrate',
      spanPixels: Number(calPx),
      spanFeet: Number(calFeet),
      rawLabels: [
        { text: 'West Landing', gmOnly: false },
        { text: 'SECRET TRAPDOOR DC 20', gmOnly: true },
      ],
    });
    if (res.calibration) setCalResult(res.calibration);
  };

  const handleAoeTemplate = async (shape: 'burst' | 'cone' | 'line') => {
    const res = await computeBoardAoeApi(campaignId, branchId, {
      shape,
      originX: 2,
      originY: 1,
      radiusOrLengthFeet: 15,
    });
    setAoeCells(res.affectedSurfaceIds);
    setAoeLabel(`${shape.toUpperCase()} (15 ft): ${res.affectedSurfaceIds.length} cells highlighted`);
  };

  const handleGenerateProcedural = async () => {
    const res = await generateProceduralGraphApi(campaignId, branchId, 2026);
    setProcGraph(res.graph);
  };

  const handleRegisterAsset = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await createAssetApi(campaignId, {
      name: assetName,
      category: 'token',
      pixelsPerSquare: 50,
      tags: ['isometric', 'local-library'],
    });
    setAssets(res.assets);
  };

  return (
    <div className="table-layout" data-testid="tactical-board-panel">
      <section className="card">
        <div className="scene-header">
          <h2 style={{ margin: 0 }}>Isometric Tactical Viewport (Bridge Scene · D01)</h2>
          <div className="badge-row">
            <span className="badge badge-muted">Renderer: {rendererMode === 'pixi' ? 'PixiJS v8' : 'Canvas 2D Fallback'}</span>
            <span className="badge badge-muted">Rot: {rotation * 90}° · Zoom: {zoom.toFixed(2)}×</span>
          </div>
        </div>

        <div className="action-row" style={{ marginTop: 0, marginBottom: '0.75rem' }}>
          <button
            type="button"
            data-testid="board-rotate-btn"
            onClick={() => setRotation(((rotation + 1) % 4) as QuarterRotation)}
          >
            Rotate 90°
          </button>
          <button type="button" onClick={() => setZoom(0.6)}>Zoom 0.6×</button>
          <button type="button" onClick={() => setZoom(0.85)}>Zoom 0.85×</button>
          <button type="button" onClick={() => setZoom(1.15)}>Zoom 1.15×</button>
          <button type="button" className="btn-subtle" data-testid="aoe-burst-btn" onClick={() => void handleAoeTemplate('burst')}>15ft Burst</button>
          <button type="button" className="btn-subtle" onClick={() => void handleAoeTemplate('cone')}>15ft Cone</button>
          {aoeCells.length > 0 && (
            <button type="button" className="btn-subtle" onClick={() => { setAoeCells([]); setAoeLabel(null); }}>Clear AoE</button>
          )}
          {!displayOnly && (
            <button
              type="button"
              className="btn-secondary"
              data-testid="board-mode-toggle"
              onClick={() => setMode(mode === 'player' ? 'editor' : 'player')}
            >
              {mode === 'player' ? 'Switch to GM Map Editor' : 'Switch to Player Fog View'}
            </button>
          )}
        </div>

        <div
          ref={mountRef}
          onClick={handleCanvasClick}
          data-testid="iso-canvas-container"
          role="img"
          aria-label="Isometric tactical map canvas showing 4x4 landing, 2-wide walk, and +15 ft bridge"
          style={{
            border: '1px solid var(--border)',
            borderRadius: '8px',
            overflow: 'hidden',
            cursor: 'crosshair',
            background: '#12100e',
          }}
        />

        {aoeLabel && (
          <p className="stat-line" data-testid="aoe-status" style={{ marginTop: '0.4rem', color: '#ff925c' }}>
            Effect Template Overlay: {aoeLabel}
          </p>
        )}

        {statusMsg && (
          <p className="stat-line" data-testid="board-status" style={{ marginTop: '0.65rem', color: 'var(--accent-strong)' }}>
            {statusMsg}
          </p>
        )}

        <div style={{ marginTop: '0.85rem' }}>
          <h3 style={{ marginBottom: '0.35rem' }}>Accessible Surface &amp; Movement Controls</h3>
          <p className="muted" style={{ marginTop: 0 }}>
            Keyboard-accessible parity for stacked surfaces (e.g. <code>walk-4-1</code> at +0 ft vs{' '}
            <code>bridge-4-1</code> at +15 ft). Ground movement cannot jump vertically without the west stair.
          </p>
          <div className="action-row">
            <select
              aria-label="Active token"
              value={selectedTokenId}
              onChange={(e) => setSelectedTokenId(e.target.value)}
            >
              {(board?.tokens ?? []).map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} (on {t.surfaceId})
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={displayOnly}
              data-testid="move-to-walk51-btn"
              onClick={() => void handleMoveToken('walk-5-1')}
            >
              Move to walk-5-1 (+0 ft)
            </button>
            <button
              type="button"
              disabled={displayOnly}
              data-testid="move-illegal-bridge-btn"
              onClick={() => void handleMoveToken('bridge-4-1')}
            >
              Test Illegal Jump to bridge-4-1 (+15 ft)
            </button>
          </div>
        </div>
      </section>

      <aside style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        <section className="card">
          <h3>Board Telemetry &amp; Fog Check</h3>
          <div className="stat-line" data-testid="board-telemetry">
            View: <strong>{mode}</strong> · Visible Surfaces: {board?.surfaces.length ?? 0} · Visible Tokens:{' '}
            {board?.tokens.length ?? 0}
          </div>
          {validation && (
            <div className="stat-line" style={{ marginTop: '0.35rem' }}>
              Validation: {validation.valid ? 'PASS' : 'ISSUES'} · Orphan stairs: {validation.orphanStairs.length} ·
              Blocked tokens: {validation.blockedTokens.length}
            </div>
          )}
        </section>

        {!displayOnly && mode === 'editor' && (
          <section className="card" data-testid="map-editor-controls">
            <h3>Multi-Floor Map Editor (Phase 12)</h3>
            <p className="muted">L0 (+0 ft) remains visible and locked while painting on L1 (+15 ft).</p>
            <form onSubmit={(e) => void handlePaintCell(e)}>
              <div className="field">
                <label htmlFor="edit-floor-select">Active Edit Floor</label>
                <select
                  id="edit-floor-select"
                  value={editFloor}
                  onChange={(e) => setEditFloor(e.target.value as 'L0' | 'L1')}
                >
                  <option value="L1">L1 · Bridge / Upper (+15 ft)</option>
                  <option value="L0">L0 · Ground (+0 ft)</option>
                </select>
              </div>
              <div style={{ display: 'flex', gap: '0.5rem' }}>
                <div className="field" style={{ flex: 1 }}>
                  <label htmlFor="paint-x">Grid X</label>
                  <input id="paint-x" type="number" value={paintX} onChange={(e) => setPaintX(e.target.value)} />
                </div>
                <div className="field" style={{ flex: 1 }}>
                  <label htmlFor="paint-y">Grid Y</label>
                  <input id="paint-y" type="number" value={paintY} onChange={(e) => setPaintY(e.target.value)} />
                </div>
              </div>
              <div className="action-row" style={{ marginTop: 0 }}>
                <button type="submit" className="btn-primary" data-testid="paint-cell-btn">
                  Paint Surface Cell
                </button>
                <button type="button" onClick={() => void handleToggleDoor()} data-testid="toggle-door-btn">
                  Toggle Secret Door
                </button>
                <button type="button" className="btn-subtle" disabled={!canUndo} onClick={() => void handleUndo()}>
                  Undo
                </button>
              </div>
            </form>
          </section>
        )}

        {!displayOnly && (
          <section className="card">
            <h3>Top-Down Map Calibrator (D02)</h3>
            <form onSubmit={(e) => void handleCalibrate(e)}>
              <div style={{ display: 'flex', gap: '0.5rem' }}>
                <div className="field" style={{ flex: 1 }}>
                  <label htmlFor="cal-px">Span (px)</label>
                  <input id="cal-px" type="number" value={calPx} onChange={(e) => setCalPx(e.target.value)} />
                </div>
                <div className="field" style={{ flex: 1 }}>
                  <label htmlFor="cal-ft">Known Span (ft)</label>
                  <input id="cal-ft" type="number" value={calFeet} onChange={(e) => setCalFeet(e.target.value)} />
                </div>
              </div>
              <button type="submit" data-testid="calibrate-map-btn">
                Calibrate Scale &amp; Strip GM Labels
              </button>
            </form>
            {calResult && (
              <div className="stat-line" data-testid="calibration-result" style={{ marginTop: '0.6rem' }}>
                Scale: <strong>{calResult.pixelsPerSquare} px / 5-ft square</strong> ({calResult.squaresInSpan} squares)
                · Player labels: {calResult.playerSafeLabels.join(', ')}
              </div>
            )}
          </section>
        )}

        {!displayOnly && (
          <section className="card">
            <h3>Asset Library &amp; Procedural Layout (Phases 12–13)</h3>
            <form onSubmit={(e) => void handleRegisterAsset(e)} style={{ marginBottom: '0.75rem' }}>
              <div className="field">
                <label htmlFor="asset-name-input">Register Local SVG/PNG Token Asset (SQLite)</label>
                <input id="asset-name-input" value={assetName} onChange={(e) => setAssetName(e.target.value)} />
              </div>
              <div className="action-row" style={{ marginTop: 0 }}>
                <button type="submit" data-testid="register-asset-btn">Save Asset</button>
                <button type="button" className="btn-secondary" data-testid="gen-procedural-btn" onClick={() => void handleGenerateProcedural()}>
                  Generate Validated Room Graph
                </button>
              </div>
            </form>
            {assets.length > 0 && (
              <div className="stat-line" data-testid="asset-count">
                Stored Local Assets: {assets.length} (latest: {assets[0]?.name}, {assets[0]?.pixelsPerSquare}px/sq)
              </div>
            )}
            {procGraph && (
              <div className="stat-line" data-testid="procedural-result" style={{ marginTop: '0.45rem', color: 'var(--teal)' }}>
                Generated {procGraph.rooms.length} rooms · Reachable: {String(procGraph.allRoomsReachableFromEntry)} · Verified Exit: {String(procGraph.hasVerifiedExit)} ({procGraph.rooms.map((r) => r.label).join(' → ')})
              </div>
            )}
          </section>
        )}
      </aside>
    </div>
  );
}
