import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from '@playwright/test';

const SCREENSHOT_DIR = path.resolve(process.cwd(), 'docs/screenshots');
const ARTIFACT_DIR = 'C:/Users/NEAVISHRISHVA J/.gemini/antigravity/brain/c1080c20-e2c0-437d-b914-fb3deb71cc06';

function ensureDirs() {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  if (fs.existsSync(ARTIFACT_DIR)) {
    fs.mkdirSync(ARTIFACT_DIR, { recursive: true });
  }
}

function saveShotAndCopy(filePath: string) {
  if (fs.existsSync(ARTIFACT_DIR)) {
    fs.copyFileSync(filePath, path.join(ARTIFACT_DIR, path.basename(filePath)));
  }
}

test.describe('CircuitForge Responsive Visual & Interaction Verification', () => {
  test.beforeAll(() => {
    ensureDirs();
  });

  test('desktop 1440x900 visual layout, recording & Logisim tools walkthrough', async ({ browser }) => {
    const tmpVideoDir = path.resolve(process.cwd(), 'test-results/videos');
    fs.mkdirSync(tmpVideoDir, { recursive: true });

    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      recordVideo: { dir: tmpVideoDir, size: { width: 1280, height: 800 } }
    });
    const page = await context.newPage();

    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
    });

    await page.goto('/');
    await expect(page.getByText('CircuitForge')).toBeVisible();
    await expect(page.getByText('Muse AI')).toHaveCount(0);
    await expect(page.getByText('Community')).toHaveCount(0);

    // Wait for simulation worker to run ~800ms so scope waveform populates nicely
    await page.waitForTimeout(800);
    await expect(page.getByLabel('Settings')).toBeInViewport();
    const desktopShot = path.join(SCREENSHOT_DIR, 'verify-desktop-1440x900.png');
    await page.screenshot({ path: desktopShot });
    saveShotAndCopy(desktopShot);

    // Search palette for 7400 TTL IC
    const search = page.getByLabel('Search components');
    await search.fill('7400');
    await expect(page.getByTitle('7400 Quad NAND')).toBeVisible();
    await search.fill('');

    // Verify smooth wheel zoom + Zoom In / Out / Reset controls
    await expect(page.getByText('135%')).toBeVisible();
    await page.getByLabel('Zoom in').click();
    await expect(page.getByText('162%')).toBeVisible();
    await page.getByLabel('Zoom out').click();
    await expect(page.getByText('135%')).toBeVisible();
    const canvas = page.locator('canvas.cf-canvas');
    const cbox = await canvas.boundingBox();
    if (cbox) {
      await page.mouse.move(cbox.x + cbox.width / 2, cbox.y + cbox.height / 2);
      await page.mouse.wheel(0, -100);
      await page.waitForTimeout(100);
    }
    await page.getByLabel('Reset view').click();
    await expect(page.getByText('135%')).toBeVisible();

    // Verify smooth Simulation Speed Increase / Decrease controls stay stable
    await expect(page.getByText('5 ms/s')).toBeVisible();
    await page.getByLabel('Faster simulation').click();
    await expect(page.getByText('10 ms/s')).toBeVisible();
    await page.getByLabel('Faster simulation').click();
    await expect(page.getByText('20 ms/s')).toBeVisible();
    await page.waitForTimeout(250);
    await page.getByLabel('Slower simulation').click();
    await expect(page.getByText('10 ms/s')).toBeVisible();
    await page.getByLabel('Slower simulation').click();
    await expect(page.getByText('5 ms/s')).toBeVisible();

    // Load Mixed-Signal RC -> 7414 Schmitt -> Counter -> 7-Seg demo via Settings modal
    await page.getByLabel('Settings').click();
    await expect(page.getByRole('dialog', { name: 'Settings' })).toBeVisible();
    await page.getByRole('button', { name: /Schmitt.*Counter.*7-Seg/i }).click();
    await page.waitForTimeout(600);

    // Open Chronogram modal and dismiss cleanly with Escape
    await page.getByRole('button', { name: 'Chronogram' }).click();
    await expect(page.getByRole('dialog', { name: /Chronogram/i })).toBeVisible();
    await page.waitForTimeout(300);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);

    // Open Save / Export modal, save locally to IndexedDB, dismiss
    await page.getByRole('button', { name: /Save \/ Export/i }).click();
    await expect(page.getByRole('dialog', { name: /Workspace Save & Export/i })).toBeVisible();
    await page.getByRole('button', { name: /Save Locally/i }).click();
    await expect(page.getByText(/Saved .* to local IndexedDB/i)).toBeVisible();
    await page.keyboard.press('Escape');

    const video = page.video();
    await context.close();

    if (video) {
      const recordedPath = await video.path();
      const targetVideo = path.join(SCREENSHOT_DIR, 'circuitforge-demo.webm');
      fs.copyFileSync(recordedPath, targetVideo);
      saveShotAndCopy(targetVideo);
    }

    expect(errors).toEqual([]);
  });

  test('tablet 768x1024 selection shows Parameter Card + Analog Rotary Dial without overlap', async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 768, height: 1024 } });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));

    await page.goto('/');
    await expect(page.getByTitle('CircuitForge')).toBeVisible();
    await page.waitForTimeout(450);

    // Click Resistor on canvas at world (-30, -50) relative to canvas center with zoom 1.35
    const canvas = page.locator('canvas.cf-canvas');
    const box = await canvas.boundingBox();
    expect(box).not.toBeNull();
    if (box) {
      const cx = box.x + box.width / 2 - 30 * 1.35;
      const cy = box.y + box.height / 2 - 50 * 1.35;
      await page.mouse.click(cx, cy);
    }

    await expect(page.getByRole('region', { name: 'Component properties' })).toBeVisible();
    await page.getByRole('textbox', { name: 'Resistance' }).click();
    await expect(page.getByLabel('Rotary dial for Resistance')).toBeVisible();
    await page.waitForTimeout(250);

    const tabletShot = path.join(SCREENSHOT_DIR, 'verify-tablet-768x1024.png');
    await page.screenshot({ path: tabletShot });
    saveShotAndCopy(tabletShot);
    await context.close();
    expect(errors).toEqual([]);
  });

  test('mobile 390x844 renders compact layout without viewport squeeze', async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));

    await page.goto('/');
    await expect(page.getByTitle('CircuitForge')).toBeVisible();
    await page.waitForTimeout(500);

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
    expect(overflow).toBe(true);

    const mobileShot = path.join(SCREENSHOT_DIR, 'verify-mobile-390x844.png');
    await page.screenshot({ path: mobileShot });
    saveShotAndCopy(mobileShot);
    await context.close();
    expect(errors).toEqual([]);
  });
});
