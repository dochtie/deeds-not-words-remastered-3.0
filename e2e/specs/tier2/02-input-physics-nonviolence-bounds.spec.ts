import { expect, test } from '@playwright/test';
import {
  TEST_IDS,
  WORLD_PLAYABLE_LIMIT,
  acceptBriefingIfOpen,
  assertTelemetryInvariants,
  assertZeroViolenceOnPage,
  attachDiagnostics,
  closePauseMenu,
  distance2D,
  expectZeroRuntimeErrors,
  getState,
  gotoApp,
  holdKey,
  holdKeyUntilMoved,
  holdKeys,
  openTeacherTools,
  pressKey,
  searchNearbyAndInteract,
  startNewGame,
  teacherJumpToMission,
  waitForAnimationFrames,
  waitForTitleReady,
} from '../../helpers/app';

test.describe('Tier 2 — Input Resilience, Physics Bounds & Classroom Zero-Violence Invariants', () => {
  test('@tier2 prevents stuck keys on window blur, handles rapid key mash, and blocks Space/Arrow page scroll', async ({
    page,
  }) => {
    const diag = attachDiagnostics(page);
    await gotoApp(page, { clearSave: true });
    await startNewGame(page, { acceptBriefing: true, verifyCanvas: true });

    // Hold KeyW until player is actively moving, then dispatch window blur WHILE key is still held (E06)
    const pStart = (await getState(page)).playerPos;
    await page.keyboard.down('KeyW');
    try {
      await expect
        .poll(async () => distance2D((await getState(page)).playerPos, pStart), {
          timeout: 6_000,
          message: 'Player did not move while holding KeyW',
        })
        .toBeGreaterThanOrEqual(1.0);

      await page.evaluate(() => window.dispatchEvent(new Event('blur')));
      await waitForAnimationFrames(page, 2);
      const posAfterBlur = (await getState(page)).playerPos;

      await page.waitForTimeout(600);
      await waitForAnimationFrames(page, 4);
      const posSettled = (await getState(page)).playerPos;
      expect(
        distance2D(posSettled, posAfterBlur),
        'Player drifted after window.blur (stuck key detected)'
      ).toBeLessThan(0.35);
    } finally {
      await page.keyboard.up('KeyW');
    }

    // Confirm player still responds cleanly to fresh movement input after blur recovery
    const afterRecovery = await holdKeyUntilMoved(page, 'KeyD', 0.8, 6_000);
    expect(afterRecovery.moved).toBeGreaterThanOrEqual(0.8);

    // Rapid 30-key mash including Space & ArrowDown must stay error-free and never scroll window (E03, E06)
    const mashKeys = [
      'KeyW',
      'KeyA',
      'KeyS',
      'KeyD',
      'Space',
      'ArrowDown',
      'ArrowUp',
      'KeyE',
      'KeyF',
      'KeyR',
      'KeyM',
      'ShiftLeft',
    ];
    for (let i = 0; i < 30; i++) {
      const k = mashKeys[i % mashKeys.length];
      await page.keyboard.down(k);
      await page.waitForTimeout(25);
      await page.keyboard.up(k);
    }

    const scrollY = await page.evaluate(() => window.scrollY);
    expect(scrollY).toBe(0);
    assertTelemetryInvariants(await getState(page));
    expectZeroRuntimeErrors(diag);
  });

  test('@tier2 keeps player clear of walls on vehicle F-spam dismount and clamps movement within [-290, +290]', async ({
    page,
  }) => {
    const diag = attachDiagnostics(page);
    await gotoApp(page, { clearSave: true });
    await startNewGame(page, { acceptBriefing: true, verifyCanvas: true });

    // Jump to M2B (near WSPU Motorcar) and mount vehicle (E04, E05, F15)
    await teacherJumpToMission(page, TEST_IDS.teacherJumpM2b, { acceptBriefing: true });
    await searchNearbyAndInteract(page, {
      key: 'KeyF',
      predicate: (s) => s.activeVehicleKind !== null,
      maxDurationMs: 10_000,
    });

    // Spam F mount/dismount 8 times while steering into nearby curbs/buildings
    for (let i = 0; i < 8; i++) {
      await holdKey(page, i % 2 === 0 ? 'KeyW' : 'KeyA', 140);
      await pressKey(page, 'KeyF', 110);
      await waitForAnimationFrames(page, 1);
      const mid = await getState(page);
      assertTelemetryInvariants(mid);
    }

    // Ensure dismounted on foot
    if ((await getState(page)).activeVehicleKind !== null) {
      await pressKey(page, 'KeyF', 120);
      await waitForAnimationFrames(page, 2);
    }

    const afterSpam = await getState(page);
    assertTelemetryInvariants(afterSpam);
    expect(Math.abs(afterSpam.playerPos.x)).toBeLessThanOrEqual(WORLD_PLAYABLE_LIMIT + 0.5);
    expect(Math.abs(afterSpam.playerPos.z)).toBeLessThanOrEqual(WORLD_PLAYABLE_LIMIT + 0.5);

    // Anti-wall-trap check: at least one cardinal key must move player >= 0.5m (not trapped inside building AABB)
    let escapedDist = 0;
    for (const dir of ['KeyW', 'KeyS', 'KeyD', 'KeyA']) {
      const attempt = await holdKeyUntilMoved(page, dir, 0.5, 2_500);
      escapedDist = Math.max(escapedDist, attempt.moved);
      if (escapedDist >= 0.5) break;
    }
    expect(escapedDist, 'Player appears trapped inside an obstacle after vehicle dismount').toBeGreaterThanOrEqual(
      0.5
    );

    // Sustained sprint push sampling bounds every 400ms (F06, F15)
    await page.keyboard.down('ShiftLeft');
    await page.keyboard.down('KeyW');
    try {
      for (let i = 0; i < 7; i++) {
        await page.waitForTimeout(400);
        const sample = await getState(page);
        assertTelemetryInvariants(sample);
        expect(Math.abs(sample.playerPos.x)).toBeLessThanOrEqual(WORLD_PLAYABLE_LIMIT + 0.5);
        expect(Math.abs(sample.playerPos.z)).toBeLessThanOrEqual(WORLD_PLAYABLE_LIMIT + 0.5);
      }
    } finally {
      await page.keyboard.up('KeyW');
      await page.keyboard.up('ShiftLeft');
    }

    // Diagonal sprint slide stability
    await holdKeys(page, ['KeyW', 'KeyD', 'ShiftLeft'], 600);
    assertTelemetryInvariants(await getState(page));

    expectZeroRuntimeErrors(diag);
  });

  test('@tier2 enforces strict classroom zero-violence invariants across Title, HUD, Briefings, Scrapbook, Pause, and Report Card', async ({
    page,
  }) => {
    const diag = attachDiagnostics(page);
    await gotoApp(page, { clearSave: true });
    await waitForTitleReady(page);
    await assertZeroViolenceOnPage(page, 'Title Screen');

    // Gameplay HUD
    await startNewGame(page, { acceptBriefing: true, verifyCanvas: true });
    await assertZeroViolenceOnPage(page, 'Gameplay HUD');

    // Mission Briefings (M1, M2A, M2B, M4B, M6) (F23, F31)
    for (const jumpId of [
      TEST_IDS.teacherJumpM1,
      TEST_IDS.teacherJumpM2a,
      TEST_IDS.teacherJumpM2b,
      TEST_IDS.teacherJumpM4b,
      TEST_IDS.teacherJumpM6,
    ]) {
      await teacherJumpToMission(page, jumpId, { acceptBriefing: false });
      await assertZeroViolenceOnPage(page, `Briefing (${jumpId})`);
      await acceptBriefingIfOpen(page);
    }

    // Scrapbook
    await pressKey(page, 'KeyP', 120);
    await expect(page.getByTestId(TEST_IDS.modalScrapbook)).toBeVisible({ timeout: 10_000 });
    await assertZeroViolenceOnPage(page, 'Scrapbook Modal');
    await page.getByTestId(TEST_IDS.btnScrapbookClose).click();

    // Pause Menu & Teacher Tools
    await openTeacherTools(page);
    await assertZeroViolenceOnPage(page, 'Pause & Teacher Tools');

    // Strategy Report Card + Positive Non-Violent Framing Check
    await page.getByTestId(TEST_IDS.btnTeacherOpenReport).click();
    await expect(page.getByTestId(TEST_IDS.modalReport)).toBeVisible({ timeout: 10_000 });
    await assertZeroViolenceOnPage(page, 'Strategy Report Card');
    const reportText = await page.getByTestId(TEST_IDS.modalReport).innerText();
    expect(reportText).toMatch(/arrest|bail/i);
    await page.getByTestId(TEST_IDS.btnReportContinue).click();

    // Resume cleanly if pause is still behind
    if ((await getState(page)).screen === 'pause') {
      await closePauseMenu(page);
    }
    assertTelemetryInvariants(await getState(page));
    expectZeroRuntimeErrors(diag);
  });
});
