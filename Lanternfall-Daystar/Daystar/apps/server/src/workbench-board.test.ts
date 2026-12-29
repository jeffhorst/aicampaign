import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { DevicePairingRegistry, SqliteCampaignRepository } from '@lanternfall/adapters';
import { buildServer } from './app.js';

const workspaceRoot = resolve(import.meta.dirname, '..', '..', '..');
const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const d = tempDirs.pop();
    if (d) rmSync(d, { recursive: true, force: true });
  }
});

describe('Server API: Tactical Board, Map Editor, and Character Workbench', () => {
  it('enforces player fog filtering, illegal vertical jump rejection, L1-only editing, and C04 draft rejection', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'lf-wb-'));
    tempDirs.push(dir);
    const repo = new SqliteCampaignRepository(join(dir, 'wb.sqlite3'));
    const pairingRegistry = new DevicePairingRegistry();
    const app = buildServer({ repo, workspaceRoot, pairingRegistry });

    await app.inject({
      method: 'POST',
      url: '/api/v1/campaigns',
      payload: { id: 'daystar-wb', templateId: 'daystar-opening' },
    });

    // Player board hides secret room & hidden enemy
    const playerBoard = await app.inject({
      method: 'GET',
      url: '/api/v1/campaigns/daystar-wb/main/board?mode=player',
    });
    expect(playerBoard.statusCode).toBe(200);
    expect(JSON.stringify(playerBoard.json())).not.toContain('secret-6-1');
    expect(JSON.stringify(playerBoard.json())).not.toContain('hidden-ambusher');

    // Display-only token trying to request mode=editor is forced back to player fog view!
    const pair = pairingRegistry.createPairingCode('display-only', 'Tablet');
    const sess = pairingRegistry.redeemPairingCode(pair.code);
    expect(sess.ok).toBe(true);
    if (sess.ok) {
      const displayBoard = await app.inject({
        method: 'GET',
        url: '/api/v1/campaigns/daystar-wb/main/board?mode=editor',
        headers: { 'x-lanternfall-device-token': sess.value.token },
      });
      expect(displayBoard.statusCode).toBe(200);
      expect(displayBoard.json().mode).toBe('player');
      expect(JSON.stringify(displayBoard.json())).not.toContain('hidden-ambusher');
    }

    // Illegal jump from walk-4-1 straight to bridge-4-1 -> 422
    const badMove = await app.inject({
      method: 'POST',
      url: '/api/v1/campaigns/daystar-wb/main/board/move',
      payload: { tokenId: 'ally-below', targetSurfaceId: 'bridge-4-1' },
    });
    expect(badMove.statusCode).toBe(422);

    // Legal move walk-4-1 -> walk-5-1 -> 200
    const goodMove = await app.inject({
      method: 'POST',
      url: '/api/v1/campaigns/daystar-wb/main/board/move',
      payload: { tokenId: 'ally-below', targetSurfaceId: 'walk-5-1' },
    });
    expect(goodMove.statusCode).toBe(200);
    expect(goodMove.json().route).toEqual(['walk-4-1', 'walk-5-1']);

    // Editor paints L1 cell without modifying L0
    const l0Before = (
      await app.inject({ method: 'GET', url: '/api/v1/campaigns/daystar-wb/main/board?mode=editor' })
    ).json().board.surfaces.filter((s: { floorId: string }) => s.floorId === 'L0');

    const painted = await app.inject({
      method: 'POST',
      url: '/api/v1/campaigns/daystar-wb/main/board/edit',
      payload: { op: 'paint-cell', floorId: 'L1', x: 6, y: 2 },
    });
    expect(painted.statusCode).toBe(200);
    const l0After = painted.json().board.surfaces.filter((s: { floorId: string }) => s.floorId === 'L0');
    expect(l0After).toEqual(l0Before);

    // Character Workbench C04: removing prof-greatsword in Nuim draft returns 422 while live remains intact
    const wb = await app.inject({
      method: 'GET',
      url: '/api/v1/campaigns/daystar-wb/main/characters/nuim/workbench',
    });
    expect(wb.statusCode).toBe(200);
    const doc = wb.json().document;
    const brokenDraft = {
      ...doc,
      choices: doc.choices.filter((c: { id: string }) => c.id !== 'prof-greatsword'),
    };
    const draftRes = await app.inject({
      method: 'POST',
      url: '/api/v1/campaigns/daystar-wb/main/characters/nuim/draft/validate',
      payload: { draft: brokenDraft, enabledPacks: ['core-pf1', 'unchained-rogue', 'portfolio-grants'] },
    });
    expect(draftRes.statusCode).toBe(422);
    expect(draftRes.json().valid).toBe(false);

    await app.close();
    repo.close();
  });
});
