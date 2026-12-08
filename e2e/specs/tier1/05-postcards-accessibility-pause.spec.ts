import { expect, test } from '@playwright/test';
import {
  ALL_TEACHER_JUMP_IDS,
  SAVE_STORAGE_KEY,
  TEST_IDS,
  assertTelemetryInvariants,
  attachDiagnostics,
  buildSeedSave,
  closePauseMenu,
  expectZeroRuntimeErrors,
  getState,
  getTtsSpyStats,
  gotoApp,
  installTtsSpy,
  openPauseMenu,
  openTeacherTools,
  pollState,
  pressKey,
  scrapbookCardTestId,
  startNewGame,
  toggleDyslexiaMode,
} from '../../helpers/app';

test.describe('Tier 1 — History Postcards Scrapbook, Accessibility & Pause/Teacher Tools', () => {
  test('@tier1 opens History Postcard Scrapbook with P showing all 12 cards and displays unlocked primary quotes', async ({
    page,
  }) => {
    const diag = attachDiagnostics(page);
    await gotoApp(page, { clearSave: true });
    await startNewGame(page, { acceptBriefing: true, verifyCanvas: true });

    // Open Scrapbook via P hotkey (F39, F50)
    await pressKey(page, 'KeyP', 120);
    const modal = page.getByTestId(TEST_IDS.modalScrapbook);
    await expect(modal).toBeVisible({ timeout: 10_000 });

    const pausedState = await pollState(page, (s) => s.screen === 'scrapbook' && s.paused === true, {
      timeoutMs: 8_000,
      label: 'scrapbook open & paused',
    });
    expect(pausedState.collectedPostcardsCount).toBe(0);

    await expect(page.getByTestId(TEST_IDS.scrapbookCount)).toContainText(/0\s*\/\s*12/);
    const cards = page.locator('[data-testid^="scrapbook-card-"]');
    await expect(cards).toHaveCount(12);

    // Locked cards should show district discovery hints
    const scrapbookText = await modal.innerText();
    expect(scrapbookText).toMatch(/Princes|Fleet|WSPU|Market|Royal Mile|Parliament/i);

    // Close via button and verify resume
    await page.getByTestId(TEST_IDS.btnScrapbookClose).click();
    await expect(modal).toBeHidden({ timeout: 10_000 });
    await pollState(page, (s) => s.screen === 'playing' && s.paused === false, {
      timeoutMs: 8_000,
      label: 'playing after closing scrapbook',
    });

    // Verify unlocked postcard card displays primary-source historical details cleanly when persisted in save
    const seeded = buildSeedSave({
      collectedPostcards: ['pc_gude_cause_1909', 'pc_elsie_inglis'],
    });
    await page.evaluate(
      ({ key, val }) => localStorage.setItem(key, val),
      { key: SAVE_STORAGE_KEY, val: JSON.stringify(seeded) }
    );
    await page.reload({ waitUntil: 'domcontentloaded' });
    await startNewGame(page, { acceptBriefing: true, verifyCanvas: true });

    await page.getByTestId(TEST_IDS.btnOpenScrapbook).click();
    await expect(modal).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId(TEST_IDS.scrapbookCount)).toContainText(/2\s*\/\s*12/);
    await expect(cards).toHaveCount(12);

    const unlockedCard = page.getByTestId(scrapbookCardTestId('pc_gude_cause_1909'));
    await expect(unlockedCard).toBeVisible();
    const unlockedText = await unlockedCard.innerText();
    expect(unlockedText.length).toBeGreaterThan(30);
    expect(unlockedText).toMatch(/1909|Gude Cause|Edinburgh/i);

    await page.getByTestId(TEST_IDS.btnScrapbookClose).click();
    expectZeroRuntimeErrors(diag);
  });

  test('@tier1 toggles Dyslexia-Friendly Mode with reload persistence and invokes Read-Aloud TTS', async ({
    page,
  }) => {
    const diag = attachDiagnostics(page);
    await installTtsSpy(page);
    await gotoApp(page, { clearSave: true });
    await startNewGame(page, { acceptBriefing: true, verifyCanvas: true });

    // Enable Dyslexia-Friendly Mode (F53)
    const enabled = await toggleDyslexiaMode(page, true);
    expect(enabled).toBe(true);

    const hasDyslexiaClass = await page.evaluate(
      () =>
        document.documentElement.classList.contains('dyslexia-mode') ||
        document.body.classList.contains('dyslexia-mode') ||
        document.querySelector('.dyslexia-mode') !== null
    );
    expect(hasDyslexiaClass).toBe(true);

    // Reload page and confirm Dyslexia Mode persisted from localStorage (F53, F55)
    await page.reload({ waitUntil: 'domcontentloaded' });
    await startNewGame(page, { acceptBriefing: true, verifyCanvas: true });
    const postReload = await getState(page);
    expect(postReload.dyslexiaMode).toBe(true);

    // Open Strategy Report Card via Teacher Tools and invoke Read-Aloud TTS (F51, F52)
    await openTeacherTools(page);
    await page.getByTestId(TEST_IDS.btnTeacherOpenReport).click();
    await expect(page.getByTestId(TEST_IDS.modalReport)).toBeVisible({ timeout: 10_000 });

    const beforeSpy = await getTtsSpyStats(page);
    await page.getByTestId(TEST_IDS.btnReportReadAloud).click();
    await expect
      .poll(async () => (await getTtsSpyStats(page)).speakCount, { timeout: 8_000 })
      .toBeGreaterThan(beforeSpy.speakCount);

    const afterSpy = await getTtsSpyStats(page);
    expect(afterSpy.spokenTexts[afterSpy.spokenTexts.length - 1]?.trim().length ?? 0).toBeGreaterThan(10);

    await page.getByTestId(TEST_IDS.btnReportContinue).click();
    expectZeroRuntimeErrors(diag);
  });

  test('@tier1 exposes full Pause Menu and Teacher Tools controls with all 8 Mission Jump buttons', async ({
    page,
  }) => {
    const diag = attachDiagnostics(page);
    await gotoApp(page, { clearSave: true });
    await startNewGame(page, { acceptBriefing: true, verifyCanvas: true });

    // Open Pause Menu via Escape and expand Teacher Tools (F54)
    const pauseState = await openPauseMenu(page, 'escape');
    assertTelemetryInvariants(pauseState);
    expect(pauseState.paused).toBe(true);

    await openTeacherTools(page);
    const modal = page.getByTestId(TEST_IDS.modalPause);

    const requiredControls = [
      TEST_IDS.btnResumeGame,
      TEST_IDS.toggleDyslexia,
      TEST_IDS.toggleMute,
      TEST_IDS.toggleNoArrest,
      TEST_IDS.toggleFreeRoam,
      ...ALL_TEACHER_JUMP_IDS,
      TEST_IDS.btnTeacherOpenReport,
      TEST_IDS.btnTeacherResetSave,
    ];

    for (const testId of requiredControls) {
      const ctrl = modal.getByTestId(testId);
      await expect(ctrl, `Pause/Teacher control ${testId} must be visible`).toBeVisible();
      await expect(ctrl, `Pause/Teacher control ${testId} must be enabled`).toBeEnabled();
    }

    const resumed = await closePauseMenu(page);
    expect(resumed.screen).toBe('playing');
    expect(resumed.paused).toBe(false);

    expectZeroRuntimeErrors(diag);
  });
});
