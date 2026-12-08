import { expect, test } from '@playwright/test';
import {
  TEST_IDS,
  assertTelemetryInvariants,
  attachDiagnostics,
  captureQcScreenshot,
  comparePngBuffers,
  distance2D,
  dragCamera,
  expectCanvasRendered,
  expectZeroRuntimeErrors,
  getState,
  gotoApp,
  holdKey,
  holdKeyUntilMoved,
  holdKeys,
  movePlayerTowards,
  pollState,
  pressKey,
  startNewGame,
  teacherJumpToMission,
  waitForAnimationFrames,
  type DistrictId,
} from '../../helpers/app';

test.describe('Tier 1 — 3D World Render, Movement, Camera & 6 Districts', () => {
  test('@tier1 renders live 3D WebGL2 city within Chromebook draw-call (<80) and DPR (<=1.5) budgets', async ({
    browser,
    baseURL,
  }) => {
    const context = await browser.newContext({
      baseURL,
      viewport: { width: 1366, height: 768 },
      deviceScaleFactor: 2, // Verify renderer caps DPR <= 1.5 even on HiDPI screens (F03)
    });
    const page = await context.newPage();
    const diag = attachDiagnostics(page);

    try {
      await gotoApp(page, { clearSave: true });
      await startNewGame(page, { acceptBriefing: true, verifyCanvas: true });

      const activeState = await pollState(page, (s) => s.webglOk && s.fps > 0 && s.drawCalls > 0, {
        timeoutMs: 20_000,
        label: 'webglOk && fps > 0 && drawCalls > 0',
      });

      assertTelemetryInvariants(activeState);
      expect(activeState.webglOk).toBe(true);
      expect(activeState.drawCalls).toBeGreaterThan(0);
      expect(activeState.drawCalls).toBeLessThan(80);
      expect(activeState.fps).toBeGreaterThan(0);

      // Verify DPR <= 1.5 backing buffer cap on game-canvas
      const canvasMetrics = await page.getByTestId(TEST_IDS.gameCanvas).evaluate((el) => {
        const canvas = el as HTMLCanvasElement;
        const rect = canvas.getBoundingClientRect();
        return {
          backingWidth: canvas.width,
          backingHeight: canvas.height,
          cssWidth: rect.width,
          cssHeight: rect.height,
        };
      });
      expect(canvasMetrics.backingWidth).toBeGreaterThan(0);
      expect(canvasMetrics.backingWidth).toBeLessThanOrEqual(Math.ceil(canvasMetrics.cssWidth * 1.5) + 4);
      expect(canvasMetrics.backingHeight).toBeLessThanOrEqual(Math.ceil(canvasMetrics.cssHeight * 1.5) + 4);

      // Verify rendered 3D scene is textured & non-blank via Playwright screenshot (F13, F14)
      const { buffer, stats } = await expectCanvasRendered(page);
      expect(buffer.length).toBeGreaterThan(8_000);
      expect(stats.nonBlank).toBe(true);

      await captureQcScreenshot(page, '02_gameplay_3d');
      expectZeroRuntimeErrors(diag);
    } finally {
      await context.close();
    }
  });

  test('@tier1 moves 3rd-person player with WASD/Arrows, Shift sprint, Space jump, and mouse-drag chase camera', async ({
    page,
  }) => {
    const diag = attachDiagnostics(page);
    await gotoApp(page, { clearSave: true });
    await startNewGame(page, { acceptBriefing: true, verifyCanvas: true });

    // Forward walk (KeyW) (F16, F18)
    const walk = await holdKeyUntilMoved(page, 'KeyW', 2.5, 8_000);
    expect(walk.moved).toBeGreaterThanOrEqual(2.5);

    // Arrow key & strafe/steer + diagonal AABB collision slide check (F15, F18)
    const pBeforeDiag = (await getState(page)).playerPos;
    await holdKeys(page, ['KeyW', 'KeyD', 'ShiftLeft'], 900);
    const afterSprint = await getState(page);
    assertTelemetryInvariants(afterSprint);
    expect(distance2D(afterSprint.playerPos, pBeforeDiag)).toBeGreaterThan(0.5);

    // Arrow keys control
    await holdKey(page, 'ArrowLeft', 350);
    await holdKey(page, 'ArrowUp', 500);
    assertTelemetryInvariants(await getState(page));

    // Space jump triggers cleanly without scrolling the page (F16, F18)
    await pressKey(page, 'Space', 140);
    await waitForAnimationFrames(page, 2);
    const scrollY = await page.evaluate(() => window.scrollY);
    expect(scrollY).toBe(0);

    // Mouse-drag chase camera orbit changes rendered 3D view (F17)
    const beforeOrbit = await page.getByTestId(TEST_IDS.gameCanvas).screenshot({ type: 'png' });
    await dragCamera(page, 240, -25, 14);
    const afterOrbit = await page.getByTestId(TEST_IDS.gameCanvas).screenshot({ type: 'png' });
    const diff = comparePngBuffers(beforeOrbit, afterOrbit);
    expect(diff.changedRatio).toBeGreaterThan(0.02);

    expectZeroRuntimeErrors(diag);
  });

  test('@tier1 navigates across Edwardian districts and updates HUD district label accurately', async ({
    page,
  }) => {
    const diag = attachDiagnostics(page);
    await gotoApp(page, { clearSave: true });
    await startNewGame(page, { acceptBriefing: true, verifyCanvas: true });

    const observedDistricts = new Set<DistrictId>();
    const districtLabelPairs: Array<{ id: DistrictId; hudText: string }> = [];

    const recordCurrentDistrict = async () => {
      const s = await getState(page);
      assertTelemetryInvariants(s);
      observedDistricts.add(s.currentDistrict);
      const hudText = (await page.getByTestId(TEST_IDS.hudDistrict).innerText()).trim();
      expect(hudText.length).toBeGreaterThan(2);
      districtLabelPairs.push({ id: s.currentDistrict, hudText });
    };

    // Visit districts via Teacher Mission Jumps (NW, CW, CE/NE, SW) (F06-F12)
    await teacherJumpToMission(page, TEST_IDS.teacherJumpM1, { acceptBriefing: true });
    await recordCurrentDistrict();

    await teacherJumpToMission(page, TEST_IDS.teacherJumpM2b, { acceptBriefing: true });
    await recordCurrentDistrict();

    await teacherJumpToMission(page, TEST_IDS.teacherJumpM3, { acceptBriefing: true });
    await recordCurrentDistrict();

    await teacherJumpToMission(page, TEST_IDS.teacherJumpM6, { acceptBriefing: true });
    await recordCurrentDistrict();

    // Travel along central boulevard toward Fleet Press (NE) / Parliament Square (SE)
    await movePlayerTowards(page, 180, -200, { maxDurationMs: 12_000, tolerance: 25 });
    await recordCurrentDistrict();

    await movePlayerTowards(page, 180, 180, { maxDurationMs: 12_000, tolerance: 25 });
    await recordCurrentDistrict();

    // Confirm multiple distinct districts visited and HUD label changed accordingly
    expect(observedDistricts.size).toBeGreaterThanOrEqual(4);
    const uniqueLabels = new Set(districtLabelPairs.map((p) => p.hudText.toLowerCase()));
    expect(uniqueLabels.size).toBeGreaterThanOrEqual(4);

    expectZeroRuntimeErrors(diag);
  });
});
