import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { SqliteCampaignRepository } from '@lanternfall/adapters';
import { buildServer } from './app.js';

const workspaceRoot = resolve(import.meta.dirname, '..', '..', '..');
const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const d = tempDirs.pop();
    if (d) rmSync(d, { recursive: true, force: true });
  }
});

describe('Antigravity-first GM Bridge: dispatch outbox, fenced JSON paste, disclosure block, and inbox consume', () => {
  it('dispatches player-safe outbox, commits fenced ```json reply, blocks private leak, and consumes inbox once', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'lf-agy-bridge-'));
    tempDirs.push(dir);
    const bridgeDir = join(dir, 'bridge');
    const repo = new SqliteCampaignRepository(join(dir, 'agy.sqlite3'));
    const app = buildServer({ repo, workspaceRoot, bridgeDir });

    await app.inject({
      method: 'POST',
      url: '/api/v1/campaigns',
      payload: { id: 'agy-camp', templateId: 'sunken-lockhouse', heroName: 'Rowan' },
    });

    // 1. Dispatch turn -> writes player-safe outbox with zero private truths
    const disp = await app.inject({
      method: 'POST',
      url: '/api/v1/campaigns/agy-camp/main/bridge/dispatch',
      payload: { playerIntent: 'I study the timber pier footings from under the culvert.' },
    });
    expect(disp.statusCode).toBe(200);
    const outboxPath = join(bridgeDir, 'outbox-agy-camp-main.json');
    expect(existsSync(outboxPath)).toBe(true);
    const outboxRaw = readFileSync(outboxPath, 'utf-8');
    expect(outboxRaw).toContain('player-safe-only');
    expect(outboxRaw).not.toContain('Factor Brev');
    expect(disp.json().promptText).toContain('ANTIGRAVITY GM TURN');

    // 2. Paste markdown-fenced ```json reply straight from Antigravity chat
    const fencedReply = `Here is the turn outcome:

\`\`\`json
{
  "narration": "Rain sheets off the culvert lip as you trace fresh iron boot-scuffs along the wet piling.",
  "companionSpeech": { "actorId": "tamsin", "text": "Fresh iron cleats—someone came down here ten minutes ago." },
  "nextPrompt": "Follow the scuffs or check the sluice chain?",
  "elapsedSecondsDelta": 12
}
\`\`\`
`;
    const applied = await app.inject({
      method: 'POST',
      url: '/api/v1/campaigns/agy-camp/main/bridge/apply-text',
      payload: { rawText: fencedReply, expectedRevision: 0 },
    });
    expect(applied.statusCode).toBe(200);
    expect(applied.json().revision).toBe(1);
    expect(applied.json().view.gmMode).toBe('prompt-bridge');
    expect(applied.json().view.elapsedSeconds).toBe(12);

    // 3. Disclosure guard rejects reply leaking private GM truth
    const leakRes = await app.inject({
      method: 'POST',
      url: '/api/v1/campaigns/agy-camp/main/bridge/apply-text',
      payload: {
        rawText: JSON.stringify({
          narration: 'Ferryman Hal holds a forged river-toll ledger sealed inside the brass dispatch box for Factor Brev.',
          nextPrompt: 'What next?',
        }),
        expectedRevision: 1,
      },
    });
    expect(leakRes.statusCode).toBe(403);

    // 4. Antigravity writes inbox file directly -> consume-inbox commits once and removes file
    const inboxPath = join(bridgeDir, 'inbox-agy-camp-main.json');
    writeFileSync(
      inboxPath,
      JSON.stringify({
        narration: 'The lantern beam sweeps past the archway, leaving the lower culvert in deep shadow.',
        nextPrompt: 'Move now or wait another count?',
        elapsedSecondsDelta: 6,
      }),
      'utf-8',
    );

    const firstConsume = await app.inject({
      method: 'POST',
      url: '/api/v1/campaigns/agy-camp/main/bridge/consume-inbox',
    });
    expect(firstConsume.statusCode).toBe(200);
    expect(firstConsume.json().found).toBe(true);
    expect(firstConsume.json().revision).toBe(2);
    expect(existsSync(inboxPath)).toBe(false);

    // Second consume returns found: false (no duplicate commit!)
    const secondConsume = await app.inject({
      method: 'POST',
      url: '/api/v1/campaigns/agy-camp/main/bridge/consume-inbox',
    });
    expect(secondConsume.statusCode).toBe(200);
    expect(secondConsume.json().found).toBe(false);

    await app.close();
    repo.close();
  });
});
