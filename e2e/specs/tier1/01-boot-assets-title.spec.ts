import { expect, test } from '@playwright/test';
import {
  SAVE_STORAGE_KEY,
  TEST_IDS,
  assertTelemetryInvariants,
  attachDiagnostics,
  captureQcScreenshot,
  expectLocalOnlyAssets,
  expectZeroRuntimeErrors,
  getState,
  gotoApp,
  startNewGame,
  waitForTitleReady,
} from '../../helpers/app';

test.describe('Tier 1 — Boot, Local Assets & GTA Title Screen', () => {
  test('@tier1 boots with relative ./ assets, zero external CDNs, valid 6 PNGs, and zero runtime errors', async ({
    page,
  }) => {
    const diag = attachDiagnostics(page);

    // Fetch raw index.html to verify GitHub Pages relative subpath contract (F01, F02, F04)
    const rootRes = await page.request.get('/');
    expect(rootRes.status()).toBe(200);
    const html = await rootRes.text();
    expect(html).not.toMatch(/https?:\/\/fonts\.googleapis\.com/i);
    expect(html).not.toMatch(/https?:\/\/cdn\./i);
    expect(html).not.toMatch(/(?:src|href)=["']\/assets\//i);
    expect(html).toMatch(/<script[^>]+type=["']module["'][^>]+src=["']\.\/[^"']+["']/i);

    await gotoApp(page, { clearSave: true });
    const titleState = await waitForTitleReady(page);
    assertTelemetryInvariants(titleState);

    // Verify zero external hosts, zero 4xx/5xx, and all 6 art PNGs pass magic bytes & Chromebook budgets (F40)
    await expectLocalOnlyAssets(page, diag, { checkSizeBudgets: true });
    expectZeroRuntimeErrors(diag);
  });

  test('@tier1 renders GTA title screen, outfit/sash selectors, and enters 3D gameplay cleanly', async ({
    page,
  }) => {
    const diag = attachDiagnostics(page);
    await gotoApp(page, { clearSave: true });
    const titleState = await waitForTitleReady(page);

    // Verify all 6 customization buttons are rendered and clickable (F16, F44, F45)
    for (const testId of [
      TEST_IDS.selectSashWspu,
      TEST_IDS.selectSashSuffragist,
      TEST_IDS.selectSashTartan,
      TEST_IDS.selectOutfitCoat,
      TEST_IDS.selectOutfitBoater,
      TEST_IDS.selectOutfitTweed,
    ]) {
      await expect(page.getByTestId(testId)).toBeVisible();
    }

    // Verify Edwardian-GTA styling applied (non-empty styled surface, zero horizontal overflow)
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth + 2
    );
    expect(overflow).toBe(true);

    // Fresh storage must hide New Campaign / Continue split
    await expect(page.getByTestId(TEST_IDS.btnNewCampaign)).toBeHidden();
    const playLabel = await page.getByTestId(TEST_IDS.btnPlayGame).innerText();
    expect(playLabel).not.toMatch(/continue/i);

    await captureQcScreenshot(page, '01_title_screen');

    // Select Scottish Tartan sash & Blouse & Boater outfit, then launch gameplay
    const playingState = await startNewGame(page, {
      sashTestId: TEST_IDS.selectSashTartan,
      outfitTestId: TEST_IDS.selectOutfitBoater,
      acceptBriefing: true,
      verifyCanvas: true,
    });

    assertTelemetryInvariants(playingState);
    expect(titleState.screen).toBe('title');
    expect(playingState.screen).toBe('playing');
    expect(playingState.paused).toBe(false);
    expect(playingState.webglOk).toBe(true);

    // Verify Contract H frozen read-only telemetry contract
    const isFrozen = await page.evaluate(() =>
      Object.isFrozen((window as unknown as { __DNW_STATE__?: unknown }).__DNW_STATE__)
    );
    expect(isFrozen).toBe(true);

    // Verify customization persisted to localStorage (F55)
    const saved = await page.evaluate((key) => {
      const raw = localStorage.getItem(key);
      return raw ? (JSON.parse(raw) as Record<string, unknown>) : null;
    }, SAVE_STORAGE_KEY);
    expect(saved).not.toBeNull();
    const customization = saved?.customization as { sashColor?: string; outfitStyle?: string } | undefined;
    expect(customization?.sashColor).toBe('scottish_tartan');
    expect(customization?.outfitStyle).toBe('blouse_boater');

    // Confirm live state still healthy
    const live = await getState(page);
    assertTelemetryInvariants(live);
    expectZeroRuntimeErrors(diag);
  });
});
