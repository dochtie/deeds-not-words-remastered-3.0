import { expect, test } from '@playwright/test';
import {
  TEST_IDS,
  acceptBriefingIfOpen,
  assertTelemetryInvariants,
  assertViewportFit,
  attachDiagnostics,
  captureQcScreenshot,
  closePauseMenu,
  distance2D,
  expectZeroRuntimeErrors,
  getState,
  gotoApp,
  holdKeys,
  openPauseMenu,
  openTeacherTools,
  pollState,
  pressKey,
  startNewGame,
  teacherJumpToMission,
  toggleDyslexiaMode,
  waitForTitleReady,
} from '../../helpers/app';

test.describe('Tier 2 — Chromebook Viewport Fit with Dyslexia Mode & Modal Simulation Freeze', () => {
  for (const vp of [
    { width: 1280, height: 720, label: '1280x720' },
    { width: 1366, height: 768, label: '1366x768' },
  ]) {
    test(`@tier2 fits all HUD and modals without clipping at ${vp.label} with Dyslexia Mode enabled`, async ({
      page,
    }) => {
      const diag = attachDiagnostics(page);
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await gotoApp(page, { clearSave: true });
      await startNewGame(page, { acceptBriefing: true, verifyCanvas: true });

      // Enable Dyslexia-Friendly Mode and reload so Title Screen is audited with .dyslexia-mode active (E14, F44, F53)
      const dyslexiaOn = await toggleDyslexiaMode(page, true);
      expect(dyslexiaOn).toBe(true);

      await page.reload({ waitUntil: 'domcontentloaded' });
      await waitForTitleReady(page);
      expect((await getState(page)).dyslexiaMode).toBe(true);

      const hasClass = await page.evaluate(
        () =>
          document.documentElement.classList.contains('dyslexia-mode') ||
          document.body.classList.contains('dyslexia-mode') ||
          document.querySelector('.dyslexia-mode') !== null
      );
      expect(hasClass).toBe(true);

      // 1. Title Screen fit
      await assertViewportFit(page, [TEST_IDS.titleSplashImg, TEST_IDS.btnPlayGame]);

      // 2. Gameplay HUD fit
      await startNewGame(page, { acceptBriefing: true, verifyCanvas: true });
      await assertViewportFit(page, [
        TEST_IDS.minimapCanvas,
        TEST_IDS.btnRadioCycle,
        TEST_IDS.btnMuteToggle,
        TEST_IDS.btnOpenScrapbook,
        TEST_IDS.btnOpenPause,
      ]);

      if (vp.width === 1280 && vp.height === 720) {
        await captureQcScreenshot(page, '07_dyslexia_1280x720');
      }

      // 3. Briefing Modal fit
      await teacherJumpToMission(page, TEST_IDS.teacherJumpM1, { acceptBriefing: false });
      if (await page.getByTestId(TEST_IDS.modalBriefing).isVisible().catch(() => false)) {
        await assertViewportFit(page, [
          TEST_IDS.briefingTitle,
          TEST_IDS.btnBriefingReadAloud,
          TEST_IDS.btnBriefingAccept,
        ]);
        await acceptBriefingIfOpen(page);
      }

      // 4. Scrapbook Modal fit
      await pressKey(page, 'KeyP', 120);
      await expect(page.getByTestId(TEST_IDS.modalScrapbook)).toBeVisible({ timeout: 10_000 });
      await assertViewportFit(page, [TEST_IDS.scrapbookCount, TEST_IDS.btnScrapbookClose]);
      await page.getByTestId(TEST_IDS.btnScrapbookClose).click();

      // 5. Pause Menu fit
      await openPauseMenu(page);
      await assertViewportFit(page, [TEST_IDS.btnResumeGame]);

      // 6. Strategy Report Card single-screen Google Classroom screenshot fit
      await openTeacherTools(page);
      await page.getByTestId(TEST_IDS.btnTeacherOpenReport).click();
      await expect(page.getByTestId(TEST_IDS.modalReport)).toBeVisible({ timeout: 10_000 });
      await assertViewportFit(page, [
        TEST_IDS.reportProfile,
        TEST_IDS.reportCfePrompts,
        TEST_IDS.btnReportContinue,
      ]);
      await page.getByTestId(TEST_IDS.btnReportContinue).click();

      assertTelemetryInvariants(await getState(page));
      expectZeroRuntimeErrors(diag);
    });
  }

  test('@tier2 freezes world simulation and suppresses movement keys while Pause, Scrapbook, or Briefing modals are open', async ({
    page,
  }) => {
    const diag = attachDiagnostics(page);
    await gotoApp(page, { clearSave: true });
    await startNewGame(page, { acceptBriefing: true, verifyCanvas: true });

    // 1. Pause Menu freeze check (E03, F54)
    const pauseState = await openPauseMenu(page, 'escape');
    expect(pauseState.paused).toBe(true);
    const posAtPause = { ...pauseState.playerPos };

    await holdKeys(page, ['KeyW', 'KeyD'], 650);
    await pressKey(page, 'Space', 120);
    await pressKey(page, 'ArrowDown', 120);

    const posAfterPauseInput = (await getState(page)).playerPos;
    expect(distance2D(posAfterPauseInput, posAtPause)).toBe(0);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);

    await closePauseMenu(page);

    // 2. Scrapbook Modal freeze check (F50)
    await pressKey(page, 'KeyP', 120);
    await expect(page.getByTestId(TEST_IDS.modalScrapbook)).toBeVisible({ timeout: 10_000 });
    const scrapState = await pollState(page, (s) => s.paused === true, {
      timeoutMs: 8_000,
      label: 'paused while scrapbook open',
    });
    const posAtScrap = { ...scrapState.playerPos };

    await holdKeys(page, ['KeyW', 'KeyA'], 650);
    await pressKey(page, 'Space', 120);
    expect(distance2D((await getState(page)).playerPos, posAtScrap)).toBe(0);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);

    await page.getByTestId(TEST_IDS.btnScrapbookClose).click();
    await pollState(page, (s) => s.screen === 'playing' && s.paused === false, {
      timeoutMs: 8_000,
      label: 'resumed after scrapbook close',
    });

    // 3. Briefing Modal freeze check (F48)
    await teacherJumpToMission(page, TEST_IDS.teacherJumpM1, { acceptBriefing: false });
    if (await page.getByTestId(TEST_IDS.modalBriefing).isVisible().catch(() => false)) {
      const briefState = await pollState(page, (s) => s.paused === true, {
        timeoutMs: 8_000,
        label: 'paused while briefing open',
      });
      const posAtBrief = { ...briefState.playerPos };
      await holdKeys(page, ['KeyW', 'KeyD'], 600);
      expect(distance2D((await getState(page)).playerPos, posAtBrief)).toBe(0);
      await acceptBriefingIfOpen(page);
    }

    assertTelemetryInvariants(await getState(page));
    expectZeroRuntimeErrors(diag);
  });
});
