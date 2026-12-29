import { spawn, type ChildProcess } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { expect, test } from '@playwright/test';

const workspaceRoot = resolve(import.meta.dirname, '..');
const evidenceDir = resolve(workspaceRoot, 'local', 'evidence', 'phase-01');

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

test('Phase 01 E2E: two outcomes, declined hypothetical, restart mid-roll, Daystar loader, and desktop/mobile captures', async ({
  page,
}) => {
  mkdirSync(evidenceDir, { recursive: true });
  const dataDir = mkdtempSync(join(tmpdir(), 'lanternfall-e2e-'));
  const port = 4273;
  const baseUrl = `http://127.0.0.1:${port}`;
  let proc = startServer(dataDir, port);

  try {
    await waitForHealth(baseUrl);

    // 1. Open launcher on desktop viewport & capture launcher screenshot
    await page.setViewportSize({ width: 1280, height: 840 });
    await page.goto(baseUrl);
    await expect(page.getByTestId('gm-mode-badge')).toContainText('Scripted Local Sample');
    await page.screenshot({ path: join(evidenceDir, '01-launcher-desktop.png'), fullPage: true });

    // 2. Start neutral sample ("Rowan") -> test declined hypothetical -> zero state change
    await page.getByLabel('Hero Name').fill('Rowan');
    await page.getByLabel(/Optional Slot ID/).fill('outcome-quiet');
    await page.getByTestId('start-sample-btn').click();
    await expect(page.getByTestId('scene-meta')).toContainText('rev:0');

    await page.getByTestId('action-input').fill('Could I leap across the wet stone gap?');
    await page.getByTestId('preview-action-btn').click();
    await expect(page.getByTestId('preview-box')).toBeVisible();
    await expect(page.getByTestId('preview-box')).toContainText('No State Change');
    await page.getByTestId('decline-preview-btn').click();
    await expect(page.getByTestId('preview-box')).toBeHidden();
    await expect(page.getByTestId('scene-meta')).toContainText('rev:0');
    await expect(page.getByTestId('scene-meta')).toContainText('time:0m 00s');

    // 3. Approach 1 (Quiet Stealth): declare action -> leaves pending roll -> RESTART SERVER MID-ROLL
    await page.getByTestId('approach-muffle-grate').click();
    await page.getByTestId('declare-action-btn').click();
    await expect(page.getByTestId('pending-roll-box')).toBeVisible();
    await expect(page.getByTestId('pending-roll-box')).toContainText('roll-grate-1');
    await page.screenshot({ path: join(evidenceDir, '02-pending-roll-desktop.png'), fullPage: true });

    // Kill and restart server mid-roll
    proc.kill();
    await new Promise((r) => setTimeout(r, 400));
    proc = startServer(dataDir, port);
    await waitForHealth(baseUrl);

    // Reload browser and resume the exact pending roll
    await page.goto(baseUrl);
    await page.getByTestId('resume-outcome-quiet').click();
    await expect(page.getByTestId('pending-roll-box')).toBeVisible();
    await expect(page.getByTestId('pending-roll-box')).toContainText('roll-grate-1');

    // Submit high physical die face (18) -> quiet success into Flooded Gallery (second decision!)
    await page.getByTestId('die-face-input-0').fill('18');
    await page.getByTestId('submit-roll-btn').click();
    await expect(page.getByTestId('pending-roll-box')).toBeHidden();
    await expect(page.locator('#scene-heading')).toContainText('Flooded Gallery');
    await expect(page.getByTestId('journal-list')).toContainText('Unrevealed Observer #1');
    await expect(page.getByTestId('journal-list')).not.toContainText('Guild Lookout');

    // Capture small LAN-browser / mobile viewport during play
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: join(evidenceDir, '03-play-mobile.png'), fullPage: true });
    await page.setViewportSize({ width: 1280, height: 840 });

    // 4. Play SECOND distinct outcome (Parley with Ferryman) in a second synthetic campaign
    await page.getByRole('button', { name: 'All Campaigns' }).click();
    await page.getByLabel('Hero Name').fill('Bram');
    await page.getByLabel(/Optional Slot ID/).fill('outcome-parley');
    await page.getByTestId('start-sample-btn').click();
    await page.getByTestId('approach-parley-ferryman').click();
    await page.getByTestId('declare-action-btn').click();
    await page.getByTestId('die-face-input-0').fill('16');
    await page.getByTestId('submit-roll-btn').click();
    await expect(page.locator('#scene-heading')).toContainText('Pier Parley');

    // 5. Load opt-in Daystar Opening Profile and verify all 4 heroes, portraits, and overwrite block
    await page.getByRole('button', { name: 'All Campaigns' }).click();
    await page.getByTestId('load-daystar-btn').click();
    await expect(page.getByTestId('party-card-nuim')).toContainText('Nuim Daystar');
    await expect(page.getByTestId('party-card-nuim')).toContainText('2,000 XP');
    await expect(page.getByTestId('party-card-mauve')).toContainText('Disable Device: +12');
    await expect(page.getByTestId('party-card-quinn')).toContainText('School: Universalist');
    await expect(page.getByTestId('party-card-sonya')).toContainText('Sonya of Sarenrae');
    // Verify portraits actually rendered (naturalWidth > 0)
    const portraitWidths = await page.locator('.avatar-img').evaluateAll((imgs) =>
      imgs.map((el) => (el as HTMLImageElement).naturalWidth),
    );
    expect(portraitWidths).toHaveLength(4);
    for (const w of portraitWidths) {
      expect(w).toBeGreaterThan(0);
    }
    await page.screenshot({ path: join(evidenceDir, '04-daystar-profile-desktop.png'), fullPage: true });

    // Attempting to overwrite existing daystar-opening slot shows explicit conflict banner
    await page.getByRole('button', { name: 'All Campaigns' }).click();
    await page.getByTestId('load-daystar-btn').click();
    await expect(page.getByTestId('error-banner')).toContainText('already exists');
  } finally {
    proc.kill();
    await new Promise((r) => setTimeout(r, 300));
    rmSync(dataDir, { recursive: true, force: true });
  }
});
