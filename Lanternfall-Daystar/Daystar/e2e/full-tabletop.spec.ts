import { spawn, type ChildProcess } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { expect, test } from '@playwright/test';

const workspaceRoot = resolve(import.meta.dirname, '..');
const evidenceDir = resolve(workspaceRoot, 'local', 'evidence', 'full-tabletop');

async function waitForHealth(baseUrl: string, timeoutMs = 15000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${baseUrl}/api/v1/health`);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`Server did not become healthy at ${baseUrl}`);
}

function startServer(dataDir: string, port: number): ChildProcess {
  return spawn(process.execPath, ['apps/server/dist/index.js'], {
    cwd: workspaceRoot,
    env: {
      ...process.env,
      LANTERNFALL_HOST: '127.0.0.1',
      LANTERNFALL_PORT: String(port),
      LANTERNFALL_DATA_DIR: dataDir,
    },
    stdio: 'pipe',
  });
}

test('Full Tabletop E2E: Combat C01/C03, Economy/Light/XP/Story C05-C07/A03, SQLite-persisted Level-Up & Board, AoE/Assets/Backup', async ({
  page,
}) => {
  mkdirSync(evidenceDir, { recursive: true });
  const dataDir = mkdtempSync(join(tmpdir(), 'lanternfall-full-e2e-'));
  const port = 4275;
  const baseUrl = `http://127.0.0.1:${port}`;
  let proc = startServer(dataDir, port);

  try {
    await waitForHealth(baseUrl);
    await page.setViewportSize({ width: 1280, height: 860 });
    await page.goto(baseUrl);

    // Load Daystar opening profile
    await page.getByTestId('load-daystar-btn').click();
    await expect(page.getByTestId('workspace-tabs')).toBeVisible();

    // 0. Antigravity GM Bridge flow: dispatch turn + paste fenced ```json reply
    await page.getByTestId('action-input').fill('I check our marching order and step onto the Bellwater road.');
    await page.getByTestId('open-bridge-btn').click();
    await expect(page.getByTestId('bridge-panel')).toBeVisible();
    await expect(page.getByTestId('bridge-export-box')).toContainText('ANTIGRAVITY GM TURN');
    await page.getByTestId('bridge-reply-input').fill(
      '```json\n{"narration":"Morning mist curls off Bellwater creek as Mauve takes point ten paces ahead.","companionSpeech":{"actorId":"mauve","text":"Clear tracks to the ford, little brother."},"nextPrompt":"Set the pace or inspect the ford?","elapsedSecondsDelta":12}\n```',
    );
    await page.getByTestId('apply-bridge-btn').click();
    await expect(page.getByTestId('gm-mode-badge')).toContainText('Antigravity Prompt GM Bridge');
    await expect(page.getByTestId('scene-text')).toContainText('Morning mist curls off Bellwater creek');
    await page.screenshot({ path: join(evidenceDir, '12-antigravity-bridge-desktop.png'), fullPage: true });

    // 1. Combat & Stunts tab (Phase 09 · C01 worked trace + nonviolent XP resolution)
    await page.getByTestId('tab-combat').click();
    await page.getByTestId('start-combat-btn').click();
    await expect(page.getByTestId('combatant-opponent-1')).toContainText('HP 30/30');
    await page.getByTestId('combat-attack-btn').click();
    // Worked fighter trace: 23 hits, 13 raw, 8 HP after DR 5 -> 30 -> 22 HP!
    await expect(page.getByTestId('combatant-opponent-1')).toContainText('HP 22/30');
    await expect(page.getByTestId('combat-receipts')).toContainText('= 23 vs normal AC 21');
    await page.getByTestId('next-turn-btn').click();
    await page.getByTestId('record-stunt-btn').click();
    await page.screenshot({ path: join(evidenceDir, '09-combat-stunts-desktop.png'), fullPage: true });
    await page.getByTestId('resolve-nonviolent-btn').click();
    await expect(page.getByTestId('combat-status')).toContainText('Awarded 600 XP');

    // 2. Economy, Light, XP & Story tab (Phases 07-08 · C05, C06, C07, A03)
    await page.getByTestId('tab-economy').click();
    await expect(page.getByTestId('economy-story-panel')).toBeVisible();
    // C06 Light search: 18 min remaining vs 30 min search -> stops at 18 min, 3 flasks untouched!
    await page.getByTestId('run-light-search-btn').click();
    await expect(page.getByTestId('light-search-result')).toContainText('18 minutes');
    await expect(page.getByTestId('light-status')).toContainText('Reserve oil flasks: 3');
    // C05 Duplicate objective XP rejected; discovery bonus succeeds
    await page.getByTestId('award-obj-diplomacy-btn').click();
    await page.getByTestId('award-obj-combat-dup-btn').click();
    await expect(page.getByTestId('xp-status')).toContainText('already awarded');
    await page.getByTestId('award-bonus-discovery-btn').click();
    // C07 Independent difficulty axis
    await page.getByTestId('diff-tactics-select').selectOption('ruthless');
    await expect(page.getByTestId('difficulty-summary')).toContainText('Death: standard · Tactics: ruthless · Balance: party-aware');
    // Phase 07 NPC promotion + A03 early deduction
    await page.getByTestId('promote-npc-ferryman').click();
    await expect(page.getByTestId('npc-card-npc-ferryman')).toContainText('recurring');
    await page.getByTestId('submit-deduction-btn').click();
    await expect(page.getByTestId('deduction-result')).toContainText('remained immutable');
    await page.screenshot({ path: join(evidenceDir, '10-economy-story-desktop.png'), fullPage: true });

    // 3. Tactical Board AoE overlay, Local Asset Library & Procedural Graph + SQLite persistence
    await page.getByTestId('tab-board').click();
    await page.getByTestId('aoe-burst-btn').click();
    await expect(page.getByTestId('aoe-status')).toContainText('BURST');
    await page.getByTestId('register-asset-btn').click();
    await expect(page.getByTestId('asset-count')).toContainText('Stored Local Assets: 1');
    await page.getByTestId('gen-procedural-btn').click();
    await expect(page.getByTestId('procedural-result')).toContainText('Reachable: true');
    await page.screenshot({ path: join(evidenceDir, '11-board-aoe-assets-desktop.png'), fullPage: true });

    // 4. Character Level-Up persistence + Online SQLite Backup + Full Server Restart Verification!
    await page.getByTestId('tab-character').click();
    await page.getByTestId('commit-levelup-btn').click();
    await expect(page.getByTestId('draft-validation-banner')).toContainText('Level 3');

    await page.getByTestId('tab-devices').click();
    await page.getByTestId('run-backup-btn').click();
    await expect(page.getByTestId('backup-status')).toContainText('Verified online SQLite backup');

    // Restart server completely and verify Level 3 + Combat Receipts + Assets survived in SQLite!
    proc.kill();
    await new Promise((r) => setTimeout(r, 400));
    proc = startServer(dataDir, port);
    await waitForHealth(baseUrl);

    await page.goto(baseUrl);
    await page.getByTestId('resume-daystar-opening').click();
    await page.getByTestId('tab-character').click();
    await expect(page.getByTestId('commit-levelup-btn')).toContainText('Commit Level 4');
    await page.getByTestId('tab-board').click();
    await expect(page.getByTestId('asset-count')).toContainText('Stored Local Assets: 1');
  } finally {
    proc.kill();
    await new Promise((r) => setTimeout(r, 300));
    rmSync(dataDir, { recursive: true, force: true });
  }
});
