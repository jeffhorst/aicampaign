import { spawn, type ChildProcess } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { expect, test } from '@playwright/test';

const workspaceRoot = resolve(import.meta.dirname, '..');
const evidenceDir = resolve(workspaceRoot, 'local', 'evidence', 'phases-ui');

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

test('Interactive Tactical Board (PixiJS), Map Editor, Character Workbench (C04), and Companion Display (F02) E2E', async ({
  browser,
}) => {
  mkdirSync(evidenceDir, { recursive: true });
  const dataDir = mkdtempSync(join(tmpdir(), 'lanternfall-ui-e2e-'));
  const port = 4274;
  const baseUrl = `http://127.0.0.1:${port}`;
  const proc = startServer(dataDir, port);

  const hostContext = await browser.newContext({ viewport: { width: 1280, height: 840 } });
  const page = await hostContext.newPage();

  try {
    await waitForHealth(baseUrl);
    await page.goto(baseUrl);

    // Load Daystar opening profile
    await page.getByTestId('load-daystar-btn').click();
    await expect(page.getByTestId('workspace-tabs')).toBeVisible();

    // 1. Tactical Board & Map Editor (Phases 11-12)
    await page.getByTestId('tab-board').click();
    await expect(page.getByTestId('tactical-board-panel')).toBeVisible();
    await expect(page.getByTestId('board-telemetry')).toContainText('View: player');
    await expect(page.getByTestId('board-telemetry')).toContainText('Visible Tokens: 2');

    // Rotate camera and verify canvas element rendered
    await page.getByTestId('board-rotate-btn').click();
    await expect(page.locator('[data-testid="iso-canvas-container"] canvas')).toBeVisible();

    // Test illegal vertical jump walk-4-1 -> bridge-4-1
    await page.getByTestId('move-illegal-bridge-btn').click();
    await expect(page.getByTestId('board-status')).toContainText('No legal ground route');

    // Test legal ground move walk-4-1 -> walk-5-1
    await page.getByTestId('move-to-walk51-btn').click();
    await expect(page.getByTestId('board-status')).toContainText('walk-4-1 -> walk-5-1');

    // Switch to GM Map Editor, paint L1 cell, and run D02 900px/90ft calibrator
    await page.getByTestId('board-mode-toggle').click();
    await expect(page.getByTestId('map-editor-controls')).toBeVisible();
    await page.getByTestId('paint-cell-btn').click();
    await expect(page.getByTestId('board-status')).toContainText('lower floors left unchanged');
    await page.getByTestId('calibrate-map-btn').click();
    await expect(page.getByTestId('calibration-result')).toContainText('50 px / 5-ft square');
    await expect(page.getByTestId('calibration-result')).not.toContainText('SECRET TRAPDOOR');

    await page.screenshot({ path: join(evidenceDir, '05-tactical-board-desktop.png'), fullPage: true });

    // 2. Character Workbench (Phase 06 · C04)
    await page.getByTestId('tab-character').click();
    await expect(page.getByTestId('character-workbench-panel')).toBeVisible();
    await expect(page.getByTestId('live-derived-stats')).toContainText('AC 17');

    // Remove prerequisite prof-greatsword -> explicit rejection while live stats remain unchanged!
    await page.getByTestId('remove-choice-prof-greatsword').click();
    await expect(page.getByTestId('draft-validation-banner')).toContainText('prof-greatsword');
    await expect(page.getByTestId('live-derived-stats')).toContainText('AC 17');

    // Run idempotent re-import diff
    await page.getByTestId('simulate-reimport-btn').click();
    await expect(page.getByTestId('reimport-result')).toContainText('preserved live HP');

    await page.screenshot({ path: join(evidenceDir, '06-character-workbench-desktop.png'), fullPage: true });

    // 3. Devices, LAN Companion Display & Speech Fallback (Phases 04, 10, 15)
    await page.getByTestId('tab-devices').click();
    await expect(page.getByTestId('devices-immersion-panel')).toBeVisible();

    // Test E02 Speech interruption preserving typed draft
    await page.getByTestId('start-narration-btn').click();
    await expect(page.getByTestId('active-captions')).toBeVisible();
    await page.getByTestId('speech-draft-input').fill('Hold the east door and watch the stairs.');
    await page.getByTestId('interrupt-commit-btn').click();
    await expect(page.getByTestId('active-captions')).toBeHidden();
    await expect(page.getByTestId('speech-committed-intent')).toContainText('Hold the east door');

    // Generate a display-only LAN session link
    await page.getByTestId('create-display-session-btn').click();
    const displayUrl = await page.getByTestId('display-link-box').inputValue();
    expect(displayUrl).toContain('displayToken=');

    await page.screenshot({ path: join(evidenceDir, '07-devices-immersion-desktop.png'), fullPage: true });

    // 4. Open SECOND browser context at smaller mobile/tablet viewport as Display-Only Companion (F02 LAN)
    const displayContext = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const displayPage = await displayContext.newPage();
    await displayPage.goto(displayUrl);
    await expect(displayPage.getByTestId('display-only-badge')).toBeVisible();
    await expect(displayPage.getByTestId('declare-action-btn')).toBeDisabled();

    // Prove server-side 403 rejection if display-only client attempts raw POST /commands
    const displayToken = new URL(displayUrl).searchParams.get('displayToken')!;
    const rawStatus = await displayPage.evaluate(
      async ({ token }) => {
        const r = await fetch('/api/v1/campaigns/daystar-opening/main/commands', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-lanternfall-device-token': token },
          body: JSON.stringify({
            id: 'illegal-display-cmd',
            expectedRevision: 0,
            type: 'declare-action',
            data: { text: 'Trying to hijack turn' },
          }),
        });
        return r.status;
      },
      { token: displayToken },
    );
    expect(rawStatus).toBe(403);

    await displayPage.screenshot({ path: join(evidenceDir, '08-companion-display-mobile.png'), fullPage: true });
    await displayContext.close();
  } finally {
    await hostContext.close();
    proc.kill();
    await new Promise((r) => setTimeout(r, 300));
    rmSync(dataDir, { recursive: true, force: true });
  }
});
