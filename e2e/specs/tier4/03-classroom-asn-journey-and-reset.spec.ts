import { expect, test } from '@playwright/test';
import {
  SAVE_STORAGE_KEY,
  TEST_IDS,
  assertTelemetryInvariants,
  attachDiagnostics,
  buildSeedSave,
  captureQcScreenshot,
  expectZeroRuntimeErrors,
  getState,
  getTtsSpyStats,
  gotoApp,
  installTtsSpy,
  pressKey,
  resetSaveViaTeacherTools,
  setToggleState,
  startNewGame,
  waitForTitleReady,
} from '../../helpers/app';

test.describe('Tier 4 — ASN Pupil Journey, 12-Card Scrapbook & Between-Class Teacher Reset', () => {
  test('@tier4 supports full ASN P7 journey (Dyslexia, Read-Aloud, Explorer Mode, Free-Roam, Scrapbook) and clean Teacher Reset between classes', async ({
    page,
  }) => {
    const diag = attachDiagnostics(page);
    await installTtsSpy(page);

    // Seed prior pupil progress (1 collected postcard + completed M1 + 2 arrests) to prove Continue & full Reset
    const initialProgress = buildSeedSave({
      customization: { sashColor: 'suffragist_r_w_g', outfitStyle: 'blouse_boater' },
      publicSupport: 44,
      pressCoverage: 30,
      completedMissions: ['m1_hot_off_press'],
      completedSlots: [1],
      collectedPostcards: ['pc_gude_cause_1909', 'pc_elsie_inglis'],
      arrestCount: 2,
      marchersRecruited: 12,
    });

    await gotoApp(page, {
      seedStorage: { [SAVE_STORAGE_KEY]: JSON.stringify(initialProgress) },
    });
    await startNewGame(page, {
      forceNewCampaign: false,
      acceptBriefing: true,
      verifyCanvas: true,
    });

    // 1. Enable all ASN classroom supports: Dyslexia Mode + Explorer (No-Arrest) + Free-Roam (E09, F53, F54)
    await setToggleState(page, TEST_IDS.toggleDyslexia, true, (s) => s.dyslexiaMode);
    await setToggleState(page, TEST_IDS.toggleNoArrest, true, (s) => s.noArrestMode);
    await setToggleState(page, TEST_IDS.toggleFreeRoam, true, (s) => s.freeRoamMode);

    const asnState = await getState(page);
    assertTelemetryInvariants(asnState);
    expect(asnState.dyslexiaMode).toBe(true);
    expect(asnState.noArrestMode).toBe(true);
    expect(asnState.freeRoamMode).toBe(true);
    expect(asnState.collectedPostcardsCount).toBe(2);

    // 2. Open 12-Card History Postcard Scrapbook with P, verify cards/hints/Read-Aloud & capture QC PNG (E11, F39, F50, F52)
    await pressKey(page, 'KeyP', 120);
    const scrapbook = page.getByTestId(TEST_IDS.modalScrapbook);
    await expect(scrapbook).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId(TEST_IDS.scrapbookCount)).toContainText(/2\s*\/\s*12/);

    const cards = page.locator('[data-testid^="scrapbook-card-"]');
    await expect(cards).toHaveCount(12);
    const scrapbookText = await scrapbook.innerText();
    expect(scrapbookText).toMatch(/Princes|Fleet|WSPU|Market|Royal Mile|Parliament/i);

    await captureQcScreenshot(page, '08_scrapbook_12_cards');

    // Trigger Read-Aloud on an unlocked postcard if present in Scrapbook
    const scrapbookTtsBtn = scrapbook
      .locator('button')
      .filter({ hasText: /read aloud|listen|speak/i })
      .first();
    if (await scrapbookTtsBtn.isVisible().catch(() => false)) {
      const spyBefore = await getTtsSpyStats(page);
      await scrapbookTtsBtn.click();
      await expect
        .poll(async () => (await getTtsSpyStats(page)).speakCount, { timeout: 6_000 })
        .toBeGreaterThan(spyBefore.speakCount);
    }

    await page.getByTestId(TEST_IDS.btnScrapbookClose).click();
    await expect(scrapbook).toBeHidden({ timeout: 10_000 });

    // 3. Reload page and verify ASN accessibility toggles & postcards persisted cleanly (F55)
    await page.reload({ waitUntil: 'domcontentloaded' });
    await startNewGame(page, {
      forceNewCampaign: false,
      acceptBriefing: true,
      verifyCanvas: true,
    });
    const afterReload = await getState(page);
    expect(afterReload.dyslexiaMode).toBe(true);
    expect(afterReload.noArrestMode).toBe(true);
    expect(afterReload.collectedPostcardsCount).toBe(2);
    expect(afterReload.completedSlots).toContain(1);

    // 4. Between-Class Teacher Reset Save -> full reload must yield completely fresh state (F45, F54, F55)
    await resetSaveViaTeacherTools(page);
    await page.reload({ waitUntil: 'domcontentloaded' });

    const freshTitle = await waitForTitleReady(page);
    assertTelemetryInvariants(freshTitle);
    expect(freshTitle.completedSlots).toEqual([]);
    expect(freshTitle.collectedPostcardsCount).toBe(0);
    expect(freshTitle.arrestCount).toBe(0);
    expect(freshTitle.alertStars).toBe(0);

    await expect(page.getByTestId(TEST_IDS.btnNewCampaign)).toBeHidden();
    expect(await page.getByTestId(TEST_IDS.btnPlayGame).innerText()).not.toMatch(/continue/i);

    expectZeroRuntimeErrors(diag);
  });
});
