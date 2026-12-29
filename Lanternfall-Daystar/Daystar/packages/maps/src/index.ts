export * from './procedural.js';

export interface GridPoint {
  readonly x: number;
  readonly y: number;
  readonly elevationFeet?: number;
}

export type QuarterRotation = 0 | 1 | 2 | 3;

export interface SurfaceCell {
  readonly id: string;
  readonly floorId: string;
  readonly x: number;
  readonly y: number;
  readonly zFeet: number;
  readonly difficult?: boolean;
  readonly revealed: boolean;
}

export interface SurfaceEdge {
  readonly fromSurfaceId: string;
  readonly toSurfaceId: string;
  readonly kind: 'walk' | 'stair' | 'ramp' | 'ladder' | 'door' | 'bridge';
  readonly closed?: boolean;
  readonly blocksSight?: boolean;
}

export interface MapToken {
  readonly id: string;
  readonly surfaceId: string;
  readonly name: string;
  readonly hidden: boolean;
  readonly team: 'party' | 'enemy' | 'neutral';
}

export interface TacticalBoard {
  readonly id: string;
  readonly surfaces: readonly SurfaceCell[];
  readonly edges: readonly SurfaceEdge[];
  readonly tokens: readonly MapToken[];
}

/**
 * PF1e diagonal movement cost: 5 ft for odd diagonals, 10 ft for even diagonals.
 * Straight squares cost 5 ft (or 10 ft in difficult terrain).
 * A difficult diagonal alone costs 15 ft.
 */
export function computeStepCostFeet(
  isDiagonal: boolean,
  isDifficult: boolean,
  priorDiagonals: number,
): { readonly costFeet: number; readonly nextDiagonals: number } {
  if (!isDiagonal) {
    return {
      costFeet: isDifficult ? 10 : 5,
      nextDiagonals: priorDiagonals,
    };
  }
  const diagonalIndex = priorDiagonals + 1;
  const baseDiagonal = diagonalIndex % 2 === 0 ? 10 : 5;
  const costFeet = isDifficult ? baseDiagonal + 10 : baseDiagonal;
  return {
    costFeet,
    nextDiagonals: diagonalIndex,
  };
}

export function rotateTileCoords(
  x: number,
  y: number,
  rotation: QuarterRotation,
): { readonly rx: number; readonly ry: number } {
  switch (rotation) {
    case 0:
      return { rx: x, ry: y };
    case 1:
      return { rx: -y, ry: x };
    case 2:
      return { rx: -x, ry: -y };
    case 3:
      return { rx: y, ry: -x };
  }
}

/**
 * Isometric 128x64 diamond projection per D-tabletop/VIEW.md.
 */
export function projectIso(
  x: number,
  y: number,
  zFeet: number,
  rotation: QuarterRotation,
  zoom: number,
  originX = 0,
  originY = 0,
): { readonly screenX: number; readonly screenY: number; readonly depthKey: number } {
  const { rx, ry } = rotateTileCoords(x, y, rotation);
  const screenX = originX + (rx - ry) * 64 * zoom;
  const screenY = originY + ((rx + ry) * 32 - (zFeet / 5) * 64) * zoom;
  const depthKey = (rx + ry) * 1000 + zFeet;
  return { screenX, screenY, depthKey };
}

/**
 * Inverse stacked surface picking in reverse visible depth (topmost visual surface wins).
 * Distinguishes stacked surfaces at identical (x, y) with different zFeet (e.g. +0 ft walk vs +15 ft bridge)
 * across all 4 quarter-turn rotations and zoom levels (D01 Vertical).
 */
export function pickStackedSurface(
  screenX: number,
  screenY: number,
  surfaces: readonly SurfaceCell[],
  rotation: QuarterRotation,
  zoom: number,
  originX = 0,
  originY = 0,
): SurfaceCell | null {
  const ranked = surfaces
    .map((surface) => ({
      surface,
      proj: projectIso(surface.x, surface.y, surface.zFeet, rotation, zoom, originX, originY),
    }))
    .sort((a, b) => b.proj.depthKey - a.proj.depthKey);

  const halfW = 64 * zoom;
  const halfH = 32 * zoom;

  for (const item of ranked) {
    const dx = Math.abs(screenX - item.proj.screenX);
    const dy = Math.abs(screenY - item.proj.screenY);
    // Point-in-diamond test: dx/halfW + dy/halfH <= 1
    if (dx / halfW + dy / halfH <= 1.0001) {
      return item.surface;
    }
  }
  return null;
}

/**
 * Checks if a ground route exists between two surface IDs using explicit graph edges
 * (closed doors block movement; vertical separation requires explicit stair/ramp/ladder edge).
 */
export function findGroundRoute(
  board: TacticalBoard,
  startSurfaceId: string,
  goalSurfaceId: string,
): readonly string[] | null {
  const adj = new Map<string, string[]>();
  for (const edge of board.edges) {
    if (edge.closed) continue;
    const listA = adj.get(edge.fromSurfaceId) ?? [];
    listA.push(edge.toSurfaceId);
    adj.set(edge.fromSurfaceId, listA);

    const listB = adj.get(edge.toSurfaceId) ?? [];
    listB.push(edge.fromSurfaceId);
    adj.set(edge.toSurfaceId, listB);
  }

  const queue: string[][] = [[startSurfaceId]];
  const visited = new Set<string>([startSurfaceId]);
  while (queue.length > 0) {
    const path = queue.shift()!;
    const current = path[path.length - 1]!;
    if (current === goalSurfaceId) return path;
    for (const next of adj.get(current) ?? []) {
      if (!visited.has(next)) {
        visited.add(next);
        queue.push([...path, next]);
      }
    }
  }
  return null;
}

/**
 * Server-side visibility filter: removes unrevealed surfaces and hidden tokens completely
 * so a player browser never receives hidden room geometry or hidden enemy coordinates.
 */
export function filterBoardForPlayer(board: TacticalBoard): TacticalBoard {
  const revealedIds = new Set(board.surfaces.filter((s) => s.revealed).map((s) => s.id));
  return {
    id: board.id,
    surfaces: board.surfaces.filter((s) => s.revealed),
    edges: board.edges.filter((e) => revealedIds.has(e.fromSurfaceId) && revealedIds.has(e.toSurfaceId)),
    tokens: board.tokens.filter((t) => !t.hidden && revealedIds.has(t.surfaceId)),
  };
}

/**
 * Phase 12 (D02 Import): Calibrates pixels-per-5-ft-square from known span and strips GM labels.
 */
export function calibrateTopDownImport(input: {
  readonly spanPixels: number;
  readonly spanFeet: number;
  readonly gridFeet?: number;
  readonly rawLabels: readonly { readonly text: string; readonly gmOnly: boolean }[];
}): {
  readonly pixelsPerSquare: number;
  readonly squaresInSpan: number;
  readonly playerSafeLabels: readonly string[];
} {
  const gridFeet = input.gridFeet ?? 5;
  const squaresInSpan = input.spanFeet / gridFeet;
  const pixelsPerSquare = input.spanPixels / squaresInSpan;
  const playerSafeLabels = input.rawLabels.filter((l) => !l.gmOnly).map((l) => l.text);
  return { pixelsPerSquare, squaresInSpan, playerSafeLabels };
}

export interface BoardValidationReport {
  readonly valid: boolean;
  readonly orphanStairs: readonly string[];
  readonly isolatedSurfaces: readonly string[];
  readonly blockedTokens: readonly string[];
}

/**
 * Validates traversability, orphan stairs, and token surface references (Phase 12).
 */
export function validateTacticalBoard(board: TacticalBoard): BoardValidationReport {
  const surfaceIds = new Set(board.surfaces.map((s) => s.id));
  const orphanStairs: string[] = [];
  const connected = new Set<string>();

  for (const edge of board.edges) {
    const hasFrom = surfaceIds.has(edge.fromSurfaceId);
    const hasTo = surfaceIds.has(edge.toSurfaceId);
    if (edge.kind === 'stair' && (!hasFrom || !hasTo)) {
      orphanStairs.push(`${edge.fromSurfaceId}->${edge.toSurfaceId}`);
    }
    if (hasFrom && hasTo) {
      connected.add(edge.fromSurfaceId);
      connected.add(edge.toSurfaceId);
    }
  }

  const isolatedSurfaces = board.surfaces
    .filter((s) => s.floorId !== 'L0' && !connected.has(s.id))
    .map((s) => s.id);

  const blockedTokens = board.tokens
    .filter((t) => !surfaceIds.has(t.surfaceId))
    .map((t) => t.id);

  return {
    valid: orphanStairs.length === 0 && blockedTokens.length === 0,
    orphanStairs,
    isolatedSurfaces,
    blockedTokens,
  };
}

/**
 * Adds or updates a cell on the chosen floor (L0 or L1) WITHOUT mutating any other floor.
 */
export function paintFloorSurface(
  board: TacticalBoard,
  options: { readonly floorId: 'L0' | 'L1'; readonly x: number; readonly y: number; readonly revealed?: boolean },
): TacticalBoard {
  const zFeet = options.floorId === 'L1' ? 15 : 0;
  const id = `${options.floorId.toLowerCase()}-${options.x}-${options.y}`;
  const exists = board.surfaces.some(
    (s) => s.floorId === options.floorId && s.x === options.x && s.y === options.y,
  );
  if (exists) {
    return board;
  }
  const newCell: SurfaceCell = {
    id,
    floorId: options.floorId,
    x: options.x,
    y: options.y,
    zFeet,
    revealed: options.revealed ?? true,
  };
  return {
    ...board,
    surfaces: [...board.surfaces, newCell],
  };
}

/**
 * Toggles a door edge open/closed (and reveals its destination cell when opened).
 */
export function toggleBoardDoor(board: TacticalBoard, fromSurfaceId: string, toSurfaceId: string): TacticalBoard {
  let openedDest: string | null = null;
  const nextEdges = board.edges.map((e) => {
    if (e.kind === 'door' && e.fromSurfaceId === fromSurfaceId && e.toSurfaceId === toSurfaceId) {
      const nextClosed = !e.closed;
      if (!nextClosed) openedDest = toSurfaceId;
      return { ...e, closed: nextClosed, blocksSight: nextClosed };
    }
    return e;
  });
  const nextSurfaces = openedDest
    ? board.surfaces.map((s) => (s.id === openedDest ? { ...s, revealed: true } : s))
    : board.surfaces;
  return {
    ...board,
    surfaces: nextSurfaces,
    edges: nextEdges,
  };
}

/**
 * Constructs the D01 Bridge Acceptance Scene from D-tabletop/VIEW.md:
 * 4x4 landing (x=0..3, y=0..3, z=0) connected to a 2-wide walk (x=4..5, y=1..2, z=0),
 * with a +15 ft bridge crossing the walk at (x=4..5, y=1..2, z=15) reached only via west stair.
 */
export function createBridgeAcceptanceScene(): TacticalBoard {
  const surfaces: SurfaceCell[] = [];
  const edges: SurfaceEdge[] = [];

  for (let x = 0; x <= 3; x += 1) {
    for (let y = 0; y <= 3; y += 1) {
      surfaces.push({ id: `g-${x}-${y}`, floorId: 'L0', x, y, zFeet: 0, revealed: true });
    }
  }
  for (let x = 4; x <= 5; x += 1) {
    for (let y = 1; y <= 2; y += 1) {
      surfaces.push({ id: `walk-${x}-${y}`, floorId: 'L0', x, y, zFeet: 0, revealed: true });
      surfaces.push({ id: `bridge-${x}-${y}`, floorId: 'L1', x, y, zFeet: 15, revealed: true });
    }
  }
  // Hidden room behind closed door at x=6, y=1
  surfaces.push({ id: 'secret-6-1', floorId: 'L0', x: 6, y: 1, zFeet: 0, revealed: false });

  // Ground walk edges
  edges.push({ fromSurfaceId: 'g-3-1', toSurfaceId: 'walk-4-1', kind: 'walk' });
  edges.push({ fromSurfaceId: 'walk-4-1', toSurfaceId: 'walk-5-1', kind: 'walk' });
  // Closed door to secret room
  edges.push({ fromSurfaceId: 'walk-5-1', toSurfaceId: 'secret-6-1', kind: 'door', closed: true, blocksSight: true });
  // Bridge spans & explicit west stair from g-3-2 up to bridge-4-2 (NOT from walk-4-1 directly!)
  edges.push({ fromSurfaceId: 'g-3-2', toSurfaceId: 'bridge-4-2', kind: 'stair' });
  edges.push({ fromSurfaceId: 'bridge-4-2', toSurfaceId: 'bridge-4-1', kind: 'bridge' });
  edges.push({ fromSurfaceId: 'bridge-4-1', toSurfaceId: 'bridge-5-1', kind: 'bridge' });

  return {
    id: 'bridge-acceptance-scene',
    surfaces,
    edges,
    tokens: [
      { id: 'ally-below', surfaceId: 'walk-4-1', name: 'Ally Below', hidden: false, team: 'party' },
      { id: 'actor-bridge', surfaceId: 'bridge-4-1', name: 'Actor On Bridge', hidden: false, team: 'party' },
      { id: 'hidden-ambusher', surfaceId: 'secret-6-1', name: 'Hidden Ambusher', hidden: true, team: 'enemy' },
    ],
  };
}
