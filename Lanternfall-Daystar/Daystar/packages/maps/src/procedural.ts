import type { SurfaceCell } from './index.js';

export type AoeShape = 'burst' | 'cone' | 'line';

export interface AoeTemplateSpec {
  readonly shape: AoeShape;
  readonly originX: number;
  readonly originY: number;
  readonly radiusOrLengthFeet: number;
  readonly directionDx?: -1 | 0 | 1;
  readonly directionDy?: -1 | 0 | 1;
}

/**
 * Computes affected SurfaceCell IDs for PF1e Burst / Radius, Cone, or Line templates
 * over a 5-ft grid (independent of PixiJS).
 */
export function computeAoeAffectedSurfaces(
  surfaces: readonly SurfaceCell[],
  spec: AoeTemplateSpec,
): readonly string[] {
  const maxSquares = Math.max(1, Math.floor(spec.radiusOrLengthFeet / 5));
  const affected: string[] = [];

  for (const cell of surfaces) {
    const dx = cell.x - spec.originX;
    const dy = cell.y - spec.originY;
    const dist = Math.hypot(dx, dy);

    if (spec.shape === 'burst') {
      if (dist <= maxSquares + 0.01) {
        affected.push(cell.id);
      }
    } else if (spec.shape === 'line') {
      const dirX = spec.directionDx ?? 1;
      const dirY = spec.directionDy ?? 0;
      const dirLen = Math.hypot(dirX, dirY) || 1;
      const proj = (dx * dirX + dy * dirY) / dirLen;
      const perp = Math.abs(dx * dirY - dy * dirX) / dirLen;
      if (proj >= 0 && proj <= maxSquares + 0.01 && perp <= 0.55) {
        affected.push(cell.id);
      }
    } else if (spec.shape === 'cone') {
      const dirX = spec.directionDx ?? 1;
      const dirY = spec.directionDy ?? 0;
      const dirLen = Math.hypot(dirX, dirY) || 1;
      const proj = (dx * dirX + dy * dirY) / dirLen;
      const perp = Math.abs(dx * dirY - dy * dirX) / dirLen;
      if (proj > 0 && dist <= maxSquares + 0.01 && perp <= proj + 0.25) {
        affected.push(cell.id);
      }
    }
  }
  return affected;
}

export interface ProceduralRoomNode {
  readonly id: string;
  readonly label: string;
  readonly kind: 'entry' | 'chamber' | 'corridor' | 'vault' | 'exit';
  readonly x: number;
  readonly y: number;
  readonly widthCells: number;
  readonly heightCells: number;
}

export interface ProceduralLocationGraph {
  readonly seed: number;
  readonly rooms: readonly ProceduralRoomNode[];
  readonly links: readonly { readonly from: string; readonly to: string; readonly kind: 'door' | 'arch' | 'stair' }[];
  readonly allRoomsReachableFromEntry: boolean;
  readonly hasVerifiedExit: boolean;
}

/**
 * Phase 13: Deterministic procedural dungeon/location graph generator that validates
 * reachability from entry and verified exits BEFORE decoration.
 */
export function generateValidatedLocationGraph(seed: number, roomCount = 5): ProceduralLocationGraph {
  const count = Math.max(3, Math.min(12, Math.floor(roomCount)));
  let state = seed >>> 0 || 1;
  const nextRand = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const rooms: ProceduralRoomNode[] = [];
  const links: Array<{ from: string; to: string; kind: 'door' | 'arch' | 'stair' }> = [];

  for (let i = 0; i < count; i += 1) {
    const kind: ProceduralRoomNode['kind'] =
      i === 0 ? 'entry' : i === count - 1 ? 'exit' : i === count - 2 ? 'vault' : i % 2 === 1 ? 'corridor' : 'chamber';
    const widthCells = kind === 'corridor' ? 2 : 3 + Math.floor(nextRand() * 2);
    const heightCells = kind === 'corridor' ? 2 : 3 + Math.floor(nextRand() * 2);
    rooms.push({
      id: `room-${i}`,
      label:
        kind === 'entry'
          ? 'Gatehouse Entry'
          : kind === 'exit'
            ? 'River Postern Exit'
            : kind === 'vault'
              ? 'Sealed Vault'
              : kind === 'corridor'
                ? `Stone Passage ${i}`
                : `Watch Chamber ${i}`,
      kind,
      x: i * 4,
      y: Math.floor(nextRand() * 2) * 2,
      widthCells,
      heightCells,
    });
    if (i > 0) {
      links.push({
        from: `room-${i - 1}`,
        to: `room-${i}`,
        kind: kind === 'vault' ? 'door' : kind === 'exit' ? 'stair' : 'arch',
      });
    }
  }

  // BFS reachability check from room-0
  const adj = new Map<string, string[]>();
  for (const l of links) {
    adj.set(l.from, [...(adj.get(l.from) ?? []), l.to]);
    adj.set(l.to, [...(adj.get(l.to) ?? []), l.from]);
  }
  const visited = new Set<string>(['room-0']);
  const queue = ['room-0'];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    for (const nxt of adj.get(cur) ?? []) {
      if (!visited.has(nxt)) {
        visited.add(nxt);
        queue.push(nxt);
      }
    }
  }

  const allRoomsReachableFromEntry = rooms.every((r) => visited.has(r.id));
  const hasVerifiedExit = rooms.some((r) => r.kind === 'exit' && visited.has(r.id));

  return {
    seed,
    rooms,
    links,
    allRoomsReachableFromEntry,
    hasVerifiedExit,
  };
}
