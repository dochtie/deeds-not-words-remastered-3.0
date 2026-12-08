import { expect, test } from '@playwright/test';
import {
  SAVE_STORAGE_KEY,
  TEST_IDS,
  acceptBriefingIfOpen,
  assertTelemetryInvariants,
  attachDiagnostics,
  buildSeedSave,
  expectZeroRuntimeErrors,
  getState,
  gotoApp,
  holdKeyUntilMoved,
  openTeacherTools,
  pressKey,
  setToggleState,
  startNewGame,
  stubMissingTts,
  teacherJumpToMission,
  waitForAnimationFrames,
  waitForTitleReady,
} from '../../helpers/app';

test.describe('Tier 2 — Storage Corruption, Missing TTS & WebGL Context Resilience', () => {
  test('@tier2 recovers cleanly from corrupt JSON, wrong schema versions, and out-of-range seeded meters', async ({
    page,
  }) => {
    const diag = attachDiagnostics(page);

    // Case 2.1a: Corrupt unparseable JSON in deeds_not_words_save_v1 (E01)
    await gotoApp(page, {
      seedStorage: { [SAVE_STORAGE_KEY]: '{not_valid_json!!!' },
    });
    const corruptState = await waitForTitleReady(page);
    assertTelemetryInvariants(corruptState);
    expect(corruptState.completedSlots).toEqual([]);
    expect(corruptState.collectedPostcardsCount).toBe(0);
    expect(corruptState.arrestCount).toBe(0);
    expect(corruptState.alertStars).toBe(0);
    await expect(page.getByTestId(TEST_IDS.btnNewCampaign)).toBeHidden();
    expect(await page.getByTestId(TEST_IDS.btnPlayGame).innerText()).not.toMatch(/continue/i);

    // Case 2.1b: Wrong schema version + invalid field types (E01)
    await page.evaluate((key) => {
      localStorage.setItem(
        key,
        JSON.stringify({ version: 99, publicSupport: 'bad', completedSlots: null })
      );
    }, SAVE_STORAGE_KEY);
    await page.reload({ waitUntil: 'domcontentloaded' });
    const badVersionState = await waitForTitleReady(page);
    assertTelemetryInvariants(badVersionState);
    expect(badVersionState.alertStars).toBe(0);

    // Case 2.1b2: Valid version: 1 but truncated missing fields (E01)
    await page.evaluate((key) => {
      localStorage.setItem(key, JSON.stringify({ version: 1 }));
    }, SAVE_STORAGE_KEY);
    await page.reload({ waitUntil: 'domcontentloaded' });
    const partialState = await waitForTitleReady(page);
    assertTelemetryInvariants(partialState);
    expect(partialState.alertStars).toBe(0);

    // Case 2.1d: Out-of-range meters and rogue alertStars in seeded save must clamp cleanly (E02)
    const rogueSave = {
      ...buildSeedSave({
        publicSupport: 999,
        pressCoverage: -42,
      }),
      alertStars: 9,
    };
    await page.evaluate(
      ({ key, val }) => localStorage.setItem(key, val),
      { key: SAVE_STORAGE_KEY, val: JSON.stringify(rogueSave) }
    );
    await page.reload({ waitUntil: 'domcontentloaded' });
    const clampedTitle = await waitForTitleReady(page);
    assertTelemetryInvariants(clampedTitle);
    expect(clampedTitle.publicSupport).toBeGreaterThanOrEqual(0);
    expect(clampedTitle.publicSupport).toBeLessThanOrEqual(100);
    expect(clampedTitle.pressCoverage).toBeGreaterThanOrEqual(0);
    expect(clampedTitle.pressCoverage).toBeLessThanOrEqual(100);
    expect(clampedTitle.alertStars).toBe(0);

    // Confirm game still launches cleanly into 3D gameplay
    const playing = await startNewGame(page, { acceptBriefing: true, verifyCanvas: true });
    assertTelemetryInvariants(playing);
    expectZeroRuntimeErrors(diag);
  });

  test('@tier2 runs smoothly in-memory when localStorage throws SecurityError and QuotaExceededError', async ({
    page,
  }) => {
    const diag = attachDiagnostics(page);

    // Simulate locked-down school Chromebook blocking localStorage completely (E01, F55)
    await page.addInitScript(() => {
      Storage.prototype.getItem = function () {
        throw new DOMException('Storage blocked by Chromebook policy', 'SecurityError');
      };
      Storage.prototype.setItem = function () {
        throw new DOMException('Quota exceeded', 'QuotaExceededError');
      };
      Storage.prototype.removeItem = function () {
        throw new DOMException('Storage blocked', 'SecurityError');
      };
    });

    await gotoApp(page);
    await waitForTitleReady(page);

    // Continue must not appear when storage is unavailable
    await expect(page.getByTestId(TEST_IDS.btnNewCampaign)).toBeHidden();

    const playing = await startNewGame(page, { acceptBriefing: true, verifyCanvas: true });
    assertTelemetryInvariants(playing);
    expect(playing.webglOk).toBe(true);

    // Verify movement and in-memory accessibility toggles work without uncaught exceptions
    const move = await holdKeyUntilMoved(page, 'KeyW', 1.0, 6_000);
    expect(move.moved).toBeGreaterThanOrEqual(1.0);

    const afterDyslexia = await setToggleState(
      page,
      TEST_IDS.toggleDyslexia,
      true,
      (s) => s.dyslexiaMode
    );
    expect(afterDyslexia.dyslexiaMode).toBe(true);

    const afterMute = await setToggleState(page, TEST_IDS.toggleMute, true, (s) => s.muted);
    expect(afterMute.muted).toBe(true);

    expectZeroRuntimeErrors(diag);
  });

  test('@tier2 degrades gracefully with zero ReferenceError when window.speechSynthesis is undefined', async ({
    page,
  }) => {
    const diag = attachDiagnostics(page);
    await stubMissingTts(page);

    await gotoApp(page, { clearSave: true });
    await startNewGame(page, { acceptBriefing: true, verifyCanvas: true });

    // Confirm browser really has no speechSynthesis
    const hasSpeech = await page.evaluate(
      () => 'speechSynthesis' in window && Boolean(window.speechSynthesis)
    );
    expect(hasSpeech).toBe(false);

    // 1. Briefing Read-Aloud control (E10, F52)
    await teacherJumpToMission(page, TEST_IDS.teacherJumpM1, { acceptBriefing: false });
    const briefingModal = page.getByTestId(TEST_IDS.modalBriefing);
    if (await briefingModal.isVisible().catch(() => false)) {
      const btn = page.getByTestId(TEST_IDS.btnBriefingReadAloud);
      if ((await btn.isVisible().catch(() => false)) && (await btn.isEnabled().catch(() => false))) {
        await btn.click();
      }
      await acceptBriefingIfOpen(page);
    }

    // 2. Scrapbook Read-Aloud control (if rendered)
    await pressKey(page, 'KeyP', 120);
    const scrapbook = page.getByTestId(TEST_IDS.modalScrapbook);
    await expect(scrapbook).toBeVisible({ timeout: 10_000 });
    const scrapbookTtsBtn = scrapbook
      .locator('button')
      .filter({ hasText: /read aloud|listen/i })
      .first();
    if (
      (await scrapbookTtsBtn.isVisible().catch(() => false)) &&
      (await scrapbookTtsBtn.isEnabled().catch(() => false))
    ) {
      await scrapbookTtsBtn.click();
    }
    await page.getByTestId(TEST_IDS.btnScrapbookClose).click();
    await expect(scrapbook).toBeHidden({ timeout: 10_000 });

    // 3. Report Card Read-Aloud control
    await openTeacherTools(page);
    await page.getByTestId(TEST_IDS.btnTeacherOpenReport).click();
    const report = page.getByTestId(TEST_IDS.modalReport);
    await expect(report).toBeVisible({ timeout: 10_000 });
    const reportTtsBtn = page.getByTestId(TEST_IDS.btnReportReadAloud);
    if (
      (await reportTtsBtn.isVisible().catch(() => false)) &&
      (await reportTtsBtn.isEnabled().catch(() => false))
    ) {
      await reportTtsBtn.click();
    }
    await page.getByTestId(TEST_IDS.btnReportContinue).click();
    await expect(report).toBeHidden({ timeout: 10_000 });

    expectZeroRuntimeErrors(diag);
  });

  test('@tier2 handles synthetic WebGL context loss and restore without unhandled exceptions', async ({
    page,
  }) => {
    const diag = attachDiagnostics(page);
    await gotoApp(page, { clearSave: true });
    await startNewGame(page, { acceptBriefing: true, verifyCanvas: true });

    // Dispatch synthetic webglcontextlost + webglcontextrestored events on game-canvas (F03)
    const eventResult = await page.getByTestId(TEST_IDS.gameCanvas).evaluate((el) => {
      const canvas = el as HTMLCanvasElement;
      const lostEvt = new Event('webglcontextlost', { cancelable: true });
      const notCancelled = canvas.dispatchEvent(lostEvt);
      const prevented = lostEvt.defaultPrevented || !notCancelled;
      const restoredEvt = new Event('webglcontextrestored', { cancelable: false });
      canvas.dispatchEvent(restoredEvt);
      return { prevented };
    });

    await waitForAnimationFrames(page, 4);
    const state = await getState(page);
    assertTelemetryInvariants(state);
    expect(eventResult.prevented, 'webglcontextlost handler should call preventDefault()').toBe(true);
    expect(state.webglOk).toBe(true);

    // Ignore intentional synthetic context-lost console warnings while enforcing 0 pageErrors & 0 console.errors
    expectZeroRuntimeErrors(diag, { ignoreWebglErrors: true });
  });
});
