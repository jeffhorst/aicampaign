import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { SqliteCampaignRepository } from '@lanternfall/adapters';
import { buildServer } from './app.js';

const workspaceRoot = resolve(import.meta.dirname, '..', '..', '..');
const tempDirs: string[] = [];

function makeTempDb(): string {
  const dir = mkdtempSync(join(tmpdir(), 'lanternfall-p01-'));
  tempDirs.push(dir);
  return join(dir, 'test.sqlite3');
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

describe('Phase 01 server integration & invariants', () => {
  it('supports restart mid-roll, duplicate submit idempotency (B01), and zero private leak (B02/A04)', async () => {
    const dbPath = makeTempDb();

    // First server instance: create sample, declare stealth action (leaves pending roll)
    let repo = new SqliteCampaignRepository(dbPath, { deterministicSeed: 1234 });
    let app = buildServer({ repo, workspaceRoot });

    const created = await app.inject({
      method: 'POST',
      url: '/api/v1/campaigns',
      payload: { id: 'lock-trial', heroName: 'Avery', templateId: 'sunken-lockhouse' },
    });
    expect(created.statusCode).toBe(201);
    const createdBody = created.json();
    expect(createdBody.view.party[0].name).toBe('Avery');
    // Private truth canary must never appear in public view
    expect(JSON.stringify(createdBody)).not.toContain('Factor Brev');
    expect(JSON.stringify(createdBody)).not.toContain('Guild Lookout');

    // Preview hypothetical -> zero state change
    const previewRes = await app.inject({
      method: 'POST',
      url: '/api/v1/campaigns/lock-trial/main/preview',
      payload: { kind: 'hypothetical', question: 'Could I lift the grate quietly?' },
    });
    expect(previewRes.statusCode).toBe(200);
    expect(previewRes.json().mutated).toBe(false);
    expect(previewRes.json().revision).toBe(0);

    // Declare action -> pending physical d20 roll created
    const actRes = await app.inject({
      method: 'POST',
      url: '/api/v1/campaigns/lock-trial/main/commands',
      payload: {
        id: 'act-grate-1',
        expectedRevision: 0,
        type: 'declare-action',
        data: { text: 'I wrap the chain with the rag and lift the grate.', approachId: 'muffle-grate' },
      },
    });
    expect(actRes.statusCode).toBe(200);
    const pendingId = actRes.json().view.pendingRoll.id as string;
    expect(pendingId).toBe('roll-grate-1');

    // Simulate full process restart mid-roll
    await app.close();
    repo.close();

    repo = new SqliteCampaignRepository(dbPath, { deterministicSeed: 1234 });
    app = buildServer({ repo, workspaceRoot });

    const resumed = await app.inject({
      method: 'GET',
      url: '/api/v1/campaigns/lock-trial/main/view',
    });
    expect(resumed.statusCode).toBe(200);
    expect(resumed.json().view.revision).toBe(1);
    expect(resumed.json().view.pendingRoll.id).toBe(pendingId);

    // Submit physical die face TWICE with identical command envelope (B01)
    const rollEnvelope = {
      id: 'roll-submit-1',
      expectedRevision: 1,
      type: 'submit-roll',
      data: { requestId: pendingId, faces: [15], method: 'manual' },
    };
    const firstSubmit = await app.inject({
      method: 'POST',
      url: '/api/v1/campaigns/lock-trial/main/commands',
      payload: rollEnvelope,
    });
    expect(firstSubmit.statusCode).toBe(200);
    expect(firstSubmit.json().duplicate).toBe(false);
    expect(firstSubmit.json().revision).toBe(2);
    expect(firstSubmit.json().view.pendingRoll).toBeNull();
    expect(firstSubmit.json().view.receipts).toHaveLength(1);
    // A04: Opposed check shows neutral label, NEVER true identity
    expect(firstSubmit.json().view.receipts[0].opposed.actorLabel).toBe('Unrevealed Observer #1');
    expect(JSON.stringify(firstSubmit.json())).not.toContain('Guild Lookout');

    const dupSubmit = await app.inject({
      method: 'POST',
      url: '/api/v1/campaigns/lock-trial/main/commands',
      payload: rollEnvelope,
    });
    expect(dupSubmit.statusCode).toBe(200);
    expect(dupSubmit.json().duplicate).toBe(true);
    expect(dupSubmit.json().revision).toBe(2);
    expect(dupSubmit.json().view.receipts).toHaveLength(1);

    // Reusing same command ID with DIFFERENT payload -> 409 Conflict
    const conflictSubmit = await app.inject({
      method: 'POST',
      url: '/api/v1/campaigns/lock-trial/main/commands',
      payload: { ...rollEnvelope, data: { requestId: pendingId, faces: [19], method: 'manual' } },
    });
    expect(conflictSubmit.statusCode).toBe(409);

    // Export Prompt GM Bridge packet -> player-safe only
    const bridgeExport = await app.inject({
      method: 'POST',
      url: '/api/v1/campaigns/lock-trial/main/bridge/export',
      payload: { playerIntent: 'I inspect the timber gallery carefully.' },
    });
    expect(bridgeExport.statusCode).toBe(200);
    expect(bridgeExport.json().packet.scope).toBe('player-safe-only');
    expect(JSON.stringify(bridgeExport.json())).not.toContain('Factor Brev');

    // Apply reviewed Prompt GM Bridge reply -> distinct mode label
    const bridgeCommit = await app.inject({
      method: 'POST',
      url: '/api/v1/campaigns/lock-trial/main/commands',
      payload: {
        id: 'bridge-reply-1',
        expectedRevision: 2,
        type: 'apply-bridge-reply',
        data: {
          narration: 'Rain drips through the warped cedar rafters while Tamsin points toward a dry ledger alcove.',
          companionSpeech: { actorId: 'tamsin', text: 'Keep the lamp low—the mortar here echoes.' },
          nextPrompt: 'What do you inspect first?',
          elapsedSecondsDelta: 12,
        },
      },
    });
    expect(bridgeCommit.statusCode).toBe(200);
    expect(bridgeCommit.json().view.gmMode).toBe('prompt-bridge');

    await app.close();
    repo.close();
  });

  it('Daystar opt-in profile loader starts all four at lv2/2000 XP, serves portraits, and refuses overwrite', async () => {
    const dbPath = makeTempDb();
    const repo = new SqliteCampaignRepository(dbPath);
    const app = buildServer({ repo, workspaceRoot });

    const created = await app.inject({
      method: 'POST',
      url: '/api/v1/campaigns',
      payload: { id: 'daystar-opening', templateId: 'daystar-opening' },
    });
    expect(created.statusCode).toBe(201);
    const view = created.json().view;
    expect(view.party.map((a: { id: string }) => a.id)).toEqual(['nuim', 'mauve', 'quinn', 'sonya']);
    expect(view.party.map((a: { controller: string }) => a.controller)).toEqual(['human', 'AI', 'AI', 'AI']);
    for (const actor of view.party) {
      expect(actor.level).toBe(2);
      expect(actor.xp).toBe(2000);
    }
    expect(view.party[1].skills['Disable Device'].ranks).toBe(2);
    expect(view.party[1].skills['Disable Device'].total).toBe(12);
    expect(view.party[2].arcaneSchool).toBe('Universalist');
    expect(view.party[2].schoolSlots).toBe(0);

    // Real portraits are served as sanitized PNGs
    for (const id of ['portrait-nuim', 'portrait-mauve', 'portrait-quinn', 'portrait-sonya']) {
      const img = await app.inject({
        method: 'GET',
        url: `/api/v1/campaigns/daystar-opening/main/media/${id}`,
      });
      expect(img.statusCode).toBe(200);
      expect(img.headers['content-type']).toBe('image/png');
    }

    // Attempting to load over an existing campaign MUST fail with 409 Conflict
    const overwrite = await app.inject({
      method: 'POST',
      url: '/api/v1/campaigns',
      payload: { id: 'daystar-opening', templateId: 'daystar-opening' },
    });
    expect(overwrite.statusCode).toBe(409);

    await app.close();
    repo.close();
  });
});
