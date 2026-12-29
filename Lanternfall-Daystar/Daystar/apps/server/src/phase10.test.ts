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

describe('Phase 10 (LAN & Companion Displays · F02 LAN)', () => {
  it('F02 LAN: display-only device can read view but is rejected on commands; expired code & revoked device blocked', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'lf-p10-'));
    tempDirs.push(dir);

    let nowMs = 1_000_000;
    const pairingRegistry = new DevicePairingRegistry({ now: () => nowMs });
    const repo = new SqliteCampaignRepository(join(dir, 'lan.sqlite3'));
    const app = buildServer({ repo, workspaceRoot, pairingRegistry });

    // Create sample campaign on host
    const created = await app.inject({
      method: 'POST',
      url: '/api/v1/campaigns',
      payload: { id: 'lan-camp', templateId: 'sunken-lockhouse' },
    });
    expect(created.statusCode).toBe(201);

    // Issue a display-only pairing code (60s TTL)
    const pairRes = await app.inject({
      method: 'POST',
      url: '/api/v1/local/pairing',
      payload: { role: 'display-only', label: 'Living Room Tablet', ttlMs: 60_000 },
    });
    expect(pairRes.statusCode).toBe(201);
    const code = pairRes.json().pairing.code as string;

    // Redeem pairing code -> gets display-only session token
    const redeemRes = await app.inject({
      method: 'POST',
      url: '/api/v1/pairing/redeem',
      payload: { code },
    });
    expect(redeemRes.statusCode).toBe(200);
    const { token: displayToken, deviceId } = redeemRes.json().session as { token: string; deviceId: string };

    // Second redemption of same one-use code -> 403
    const reuseRes = await app.inject({
      method: 'POST',
      url: '/api/v1/pairing/redeem',
      payload: { code },
    });
    expect(reuseRes.statusCode).toBe(403);

    // Display device CAN fetch public view (and sees zero private secrets)
    const viewRes = await app.inject({
      method: 'GET',
      url: '/api/v1/campaigns/lan-camp/main/view',
      headers: { 'x-lanternfall-device-token': displayToken },
    });
    expect(viewRes.statusCode).toBe(200);
    expect(JSON.stringify(viewRes.json())).not.toContain('Factor Brev');

    // Display device CANNOT submit gameplay command -> 403 FORBIDDEN, revision stays 0!
    const cmdRes = await app.inject({
      method: 'POST',
      url: '/api/v1/campaigns/lan-camp/main/commands',
      headers: { 'x-lanternfall-device-token': displayToken },
      payload: {
        id: 'display-attempt',
        expectedRevision: 0,
        type: 'declare-action',
        data: { text: 'I force the winch.' },
      },
    });
    expect(cmdRes.statusCode).toBe(403);
    expect(repo.getPublicView('lan-camp', 'main').ok && (repo.getPublicView('lan-camp', 'main') as { value: { revision: number } }).value.revision).toBe(0);

    // Revoke device -> even GET view is now rejected (403)
    const revokeRes = await app.inject({
      method: 'POST',
      url: `/api/v1/local/devices/${deviceId}/revoke`,
    });
    expect(revokeRes.statusCode).toBe(200);

    const revokedView = await app.inject({
      method: 'GET',
      url: '/api/v1/campaigns/lan-camp/main/view',
      headers: { 'x-lanternfall-device-token': displayToken },
    });
    expect(revokedView.statusCode).toBe(403);

    // Expired pairing code rejected
    const expPair = await app.inject({
      method: 'POST',
      url: '/api/v1/local/pairing',
      payload: { role: 'player-control', label: 'Expired Phone', ttlMs: 5_000 },
    });
    nowMs += 10_000;
    const expRedeem = await app.inject({
      method: 'POST',
      url: '/api/v1/pairing/redeem',
      payload: { code: expPair.json().pairing.code },
    });
    expect(expRedeem.statusCode).toBe(403);

    await app.close();
    repo.close();
  });
});
