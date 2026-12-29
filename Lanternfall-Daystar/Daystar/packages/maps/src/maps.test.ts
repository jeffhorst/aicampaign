import { describe, expect, it } from 'vitest';
import {
  type QuarterRotation,
  calibrateTopDownImport,
  createBridgeAcceptanceScene,
  filterBoardForPlayer,
  findGroundRoute,
  pickStackedSurface,
  projectIso,
} from './index.js';

describe('Phase 11 (D01 Vertical) & Phase 12 (D02 Import) map geometry and visibility', () => {
  it('D01 Vertical: picks stacked ally below (+0 ft) vs actor on bridge (+15 ft) at same (x,y) across 12 camera configs', () => {
    const board = createBridgeAcceptanceScene();
    const rotations: QuarterRotation[] = [0, 1, 2, 3];
    const zooms = [0.5, 1.0, 1.5];

    const lower = board.surfaces.find((s) => s.id === 'walk-4-1')!;
    const upper = board.surfaces.find((s) => s.id === 'bridge-4-1')!;
    expect(lower.x).toBe(upper.x);
    expect(lower.y).toBe(upper.y);

    let testedConfigs = 0;
    for (const rot of rotations) {
      for (const zoom of zooms) {
        const lowerPt = projectIso(lower.x, lower.y, lower.zFeet, rot, zoom, 500, 400);
        const upperPt = projectIso(upper.x, upper.y, upper.zFeet, rot, zoom, 500, 400);

        const pickedLower = pickStackedSurface(lowerPt.screenX, lowerPt.screenY, board.surfaces, rot, zoom, 500, 400);
        const pickedUpper = pickStackedSurface(upperPt.screenX, upperPt.screenY, board.surfaces, rot, zoom, 500, 400);

        expect(pickedLower?.id).toBe('walk-4-1');
        expect(pickedUpper?.id).toBe('bridge-4-1');
        testedConfigs += 1;
      }
    }
    expect(testedConfigs).toBe(12);

    // Ground walk cannot spontaneously jump to bridge without west stair; closed door blocks secret room
    expect(findGroundRoute(board, 'walk-4-1', 'bridge-4-1')).toBeNull();
    expect(findGroundRoute(board, 'g-3-2', 'bridge-4-1')).toEqual(['g-3-2', 'bridge-4-2', 'bridge-4-1']);
    expect(findGroundRoute(board, 'walk-5-1', 'secret-6-1')).toBeNull();

    // Server-side player filter omits hidden room and hidden enemy token completely
    const playerBoard = filterBoardForPlayer(board);
    expect(JSON.stringify(playerBoard)).not.toContain('secret-6-1');
    expect(JSON.stringify(playerBoard)).not.toContain('hidden-ambusher');
  });

  it('D02 Import: 900 px spanning 90 ft calibrates to 50 px/square and strips GM-only labels', () => {
    const res = calibrateTopDownImport({
      spanPixels: 900,
      spanFeet: 90,
      rawLabels: [
        { text: 'West Gatehouse', gmOnly: false },
        { text: 'SECRET TRAPDOOR DC 20', gmOnly: true },
      ],
    });
    expect(res.pixelsPerSquare).toBe(50);
    expect(res.squaresInSpan).toBe(18);
    expect(res.playerSafeLabels).toEqual(['West Gatehouse']);
  });
});
