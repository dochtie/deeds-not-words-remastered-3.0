import { expect, test } from '@playwright/test';
import {
  TEST_IDS,
  acceptBriefingIfOpen,
  assertTelemetryInvariants,
  assertViewportFit,
  assertZeroViolenceOnPage,
  attachDiagnostics,
  captureQcScreenshot,
  expectCanvasRendered,
  expectZeroRuntimeErrors,
  getState,
  gotoApp,
  holdKeyUntilMoved,
  openTeacherTools,
  pollState,
  pressKey,
  startNewGame,
  teacherJumpToMission,
  waitForAnimationFrames,
} from '../../helpers/app';

test.describe('Tier 4 — Classroom Finale: M6 Grand March & P7 Strategy Report Card', () => {
  test('@tier4 P7 Finale Classroom Journey: Teacher Jump to M6 Grand March, 30+ Marcher Formation, Chanting & Strategy Report Card', async ({
    page,
  }) => {
    const diag = attachDiagnostics(page);
    await page.setViewportSize({ width: 1280, height: 720 });
    await gotoApp(page, { clearSave: true });
    await startNewGame(page, { acceptBriefing: true, verifyCanvas: true });

    // Teacher opens Pause -> Teacher Tools Drawer and captures QC screenshot (F54)
    await openTeacherTools(page);
    await captureQcScreenshot(page, '09_pause_teacher_tools');

    // Jump straight to Mission 6: The Grand March (F27, F38)
    await teacherJumpToMission(page, TEST_IDS.teacherJumpM6, { acceptBriefing: false });
    const briefing = page.getByTestId(TEST_IDS.modalBriefing);
    if (await briefing.isVisible().catch(() => false)) {
      await expect(page.getByTestId(TEST_IDS.briefingTitle)).toContainText(/March/i);
      await acceptBriefingIfOpen(page);
    }

    const m6Start = await pollState(
      page,
      (s) => s.activeMissionId === 'm6_grand_march' && s.screen === 'playing' && s.webglOk,
      { timeoutMs: 15_000, label: 'M6 Grand March playing' }
    );
    assertTelemetryInvariants(m6Start);
    expect(m6Start.alertStars).toBe(0);
    expect(m6Start.drawCalls).toBeGreaterThan(0);
    expect(m6Start.drawCalls).toBeLessThan(80); // Must hold Chromebook <80 draw-call budget even with 30+ marchers!

    // Let the 30+ 3D marcher formation settle behind the player, lead procession forward & chant with Space (E03, F27)
    await waitForAnimationFrames(page, 4);
    const marchMove = await holdKeyUntilMoved(page, 'KeyW', 2.0, 8_000);
    expect(marchMove.moved).toBeGreaterThanOrEqual(2.0);

    for (let i = 0; i < 3; i++) {
      await pressKey(page, 'Space', 130);
      await waitForAnimationFrames(page, 2);
    }

    const afterChant = await getState(page);
    assertTelemetryInvariants(afterChant);
    expect(afterChant.drawCalls).toBeLessThan(80);
    await expectCanvasRendered(page);
    await captureQcScreenshot(page, '05_m6_grand_march');

    // Open End-of-Game P7 Strategy Report Card for classroom debrief (F51)
    await openTeacherTools(page);
    await page.getByTestId(TEST_IDS.btnTeacherOpenReport).click();

    const reportModal = page.getByTestId(TEST_IDS.modalReport);
    await expect(reportModal).toBeVisible({ timeout: 10_000 });
    const reportState = await pollState(page, (s) => s.screen === 'report' && s.paused === true, {
      timeoutMs: 10_000,
      label: 'report card open',
    });

    await assertZeroViolenceOnPage(page, 'P7 Strategy Report Card');

    // Verify every Contract H Report Card field is populated and synced
    await expect(page.getByTestId(TEST_IDS.reportProfile)).toContainText(
      /suffragist|balanced|suffragette/i
    );
    await expect(page.getByTestId(TEST_IDS.reportSupport)).toContainText(/\d+/);
    await expect(page.getByTestId(TEST_IDS.reportPress)).toContainText(/\d+/);
    await expect(page.getByTestId(TEST_IDS.reportArrests)).toContainText(/\d+/);
    await expect(page.getByTestId(TEST_IDS.reportPostcards)).toContainText(/\d+\s*\/\s*12/);
    await expect(page.getByTestId(TEST_IDS.reportMarchers)).toContainText(/\d+/);

    // Verify 3 distinct Curriculum for Excellence (CfE) Second Level reflection prompts
    const cfeBox = page.getByTestId(TEST_IDS.reportCfePrompts);
    await expect(cfeBox).toBeVisible();
    const promptItemCount = await cfeBox.locator('li, p, .prompt-item, [data-prompt]').count();
    const cfeText = (await cfeBox.innerText()).trim();
    const numberedMatches = cfeText.match(/(?:^|\n)\s*[123][.)]/g)?.length ?? 0;
    expect(
      promptItemCount >= 3 || numberedMatches >= 3,
      `Expected 3 CfE reflection prompts (items=${promptItemCount}, numbered=${numberedMatches})`
    ).toBe(true);
    expect(cfeText.length).toBeGreaterThan(80);

    // Verify action controls visible and single-screen Chromebook fit for Google Classroom screenshot
    await expect(page.getByTestId(TEST_IDS.btnReportReadAloud)).toBeVisible();
    await expect(page.getByTestId(TEST_IDS.btnReportPrint)).toBeVisible();
    await expect(page.getByTestId(TEST_IDS.btnReportContinue)).toBeVisible();
    await assertViewportFit(page, [
      TEST_IDS.reportProfile,
      TEST_IDS.reportCfePrompts,
      TEST_IDS.btnReportContinue,
    ]);

    await captureQcScreenshot(page, '06_strategy_report_card');

    // Continue cleanly into Free-Roam playing mode
    await page.getByTestId(TEST_IDS.btnReportContinue).click();
    await expect(reportModal).toBeHidden({ timeout: 10_000 });
    const postReport = await pollState(page, (s) => s.screen === 'playing' && s.paused === false, {
      timeoutMs: 10_000,
      label: 'return to playing after report card',
    });
    assertTelemetryInvariants(reportState);
    assertTelemetryInvariants(postReport);
    expectZeroRuntimeErrors(diag);
  });
});
