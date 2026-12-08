import { expect, test } from '@playwright/test';
import {
  TEST_IDS,
  VALID_RADIO_STATIONS,
  assertTelemetryInvariants,
  attachDiagnostics,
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
  setToggleState,
  startNewGame,
  waitForAnimationFrames,
} from '../../helpers/app';

test.describe('Tier 3 — Audio/Mute/TTS Coordination & Touch Controls Interaction', () => {
  test('@tier3 coordinates Street Gramophone Radio, 3-way Classroom Mute sync, and Read-Aloud TTS cancellation', async ({
    page,
  }) => {
    const diag = attachDiagnostics(page);
    await installTtsSpy(page);

    await gotoApp(page, { clearSave: true });
    // First user click on Title unlocks Web Audio cleanly (E13)
    const startState = await startNewGame(page, { acceptBriefing: true, verifyCanvas: true });

    // 1. Full 4-station cycle alternating KeyR and HUD btn-radio-cycle (F41, F42)
    let prev = startState.radioStation;
    const seen = new Set<string>([prev]);
    for (let i = 0; i < 4; i++) {
      if (i < 2) {
        await pressKey(page, 'KeyR', 120);
      } else {
        await page.getByTestId(TEST_IDS.btnRadioCycle).click();
      }
      const next = await pollState(page, (s) => s.radioStation !== prev, {
        timeoutMs: 8_000,
        label: `radio cycle ${i + 1}`,
      });
      prev = next.radioStation;
      seen.add(prev);
    }
    for (const st of VALID_RADIO_STATIONS) {
      expect(seen.has(st), `Expected radio station ${st} during 4-step cycle`).toBe(true);
    }
    expect(prev).toBe(startState.radioStation);

    // 2. Three-way Classroom Mute sync: KeyM <-> Pause toggle-mute <-> HUD btn-mute-toggle (F43)
    await setToggleState(page, TEST_IDS.toggleMute, false, (s) => s.muted);
    await pressKey(page, 'KeyM', 120);
    await pollState(page, (s) => s.muted === true, { timeoutMs: 8_000, label: 'KeyM mutes' });

    await setToggleState(page, TEST_IDS.toggleMute, false, (s) => s.muted);
    await page.getByTestId(TEST_IDS.btnMuteToggle).click();
    await pollState(page, (s) => s.muted === true, {
      timeoutMs: 8_000,
      label: 'HUD btn-mute-toggle mutes',
    });
    await page.getByTestId(TEST_IDS.btnMuteToggle).click();
    await pollState(page, (s) => s.muted === false, {
      timeoutMs: 8_000,
      label: 'HUD btn-mute-toggle unmutes',
    });

    // 3. TTS Speak -> Cancel on modal close -> Cancel on Classroom Mute (E10, F43, F52)
    await openTeacherTools(page);
    await page.getByTestId(TEST_IDS.btnTeacherOpenReport).click();
    await expect(page.getByTestId(TEST_IDS.modalReport)).toBeVisible({ timeout: 10_000 });

    const beforeSpeak = await getTtsSpyStats(page);
    await page.getByTestId(TEST_IDS.btnReportReadAloud).click();
    await expect
      .poll(async () => (await getTtsSpyStats(page)).speakCount, { timeout: 8_000 })
      .toBeGreaterThan(beforeSpeak.speakCount);

    const afterSpeak = await getTtsSpyStats(page);
    await page.getByTestId(TEST_IDS.btnReportContinue).click();
    await expect(page.getByTestId(TEST_IDS.modalReport)).toBeHidden({ timeout: 10_000 });

    await expect
      .poll(async () => (await getTtsSpyStats(page)).cancelCount, {
        timeout: 8_000,
        message: 'Closing modal must cancel active Read-Aloud TTS',
      })
      .toBeGreaterThan(afterSpeak.cancelCount);

    // Re-open Report Card, start Read-Aloud, then Mute via KeyM -> must cancel TTS immediately
    await openTeacherTools(page);
    await page.getByTestId(TEST_IDS.btnTeacherOpenReport).click();
    await expect(page.getByTestId(TEST_IDS.modalReport)).toBeVisible({ timeout: 10_000 });
    await page.getByTestId(TEST_IDS.btnReportReadAloud).click();
    await waitForAnimationFrames(page, 2);

    const beforeMuteCancel = await getTtsSpyStats(page);
    await pressKey(page, 'KeyM', 120);
    await expect
      .poll(async () => (await getTtsSpyStats(page)).cancelCount, {
        timeout: 8_000,
        message: 'Pressing M (Classroom Mute) must cancel active Read-Aloud TTS',
      })
      .toBeGreaterThan(beforeMuteCancel.cancelCount);

    await page.getByTestId(TEST_IDS.btnReportContinue).click();
    assertTelemetryInvariants(await getState(page));
    expectZeroRuntimeErrors(diag);
  });

  test('@tier3 activates Touch Controls on touch-capable Chromebook and drives pointer/touch inputs cleanly', async ({
    browser,
    baseURL,
  }) => {
    const context = await browser.newContext({
      baseURL,
      viewport: { width: 1280, height: 720 },
      hasTouch: true,
    });
    const page = await context.newPage();
    const diag = attachDiagnostics(page);

    try {
      await gotoApp(page, { clearSave: true });
      await startNewGame(page, { acceptBriefing: true, verifyCanvas: true });

      const touchControls = page.getByTestId(TEST_IDS.touchControls);

      // If 'auto' did not activate solely from hasTouch (Chromium omits window.ontouchstart),
      // enable Touch Controls cleanly via Pause Menu (F18, F47)
      if (!(await touchControls.isVisible().catch(() => false))) {
        await openPauseMenu(page);
        const modal = page.getByTestId(TEST_IDS.modalPause);
        const touchToggle = modal
          .locator('[data-testid*="touch"], button, input[type="checkbox"], select')
          .filter({ hasText: /touch/i })
          .first();
        if (await touchToggle.isVisible().catch(() => false)) {
          await touchToggle.click();
        } else {
          const labelledToggle = modal.getByLabel(/touch/i).first();
          if (await labelledToggle.isVisible().catch(() => false)) {
            await labelledToggle.click();
          }
        }
        await closePauseMenu(page);
      }

      await expect(touchControls).toBeVisible({ timeout: 10_000 });

      // Inspect interactive touch buttons inside touch-controls and verify viewport bounds
      const buttons = touchControls.locator('button, [role="button"]');
      const btnCount = await buttons.count();
      expect(btnCount, 'touch-controls should contain interactive D-pad/action controls').toBeGreaterThanOrEqual(
        1
      );

      for (let i = 0; i < Math.min(btnCount, 6); i++) {
        const btn = buttons.nth(i);
        if (await btn.isVisible().catch(() => false)) {
          const box = await btn.boundingBox();
          expect(box).not.toBeNull();
          expect(box!.x + box!.width).toBeLessThanOrEqual(1282);
          expect(box!.y + box!.height).toBeLessThanOrEqual(722);
        }
      }

      // Exercise real pointer press-and-hold on a touch control
      const firstBtn = buttons.first();
      const box = await firstBtn.boundingBox();
      if (box) {
        const cx = box.x + box.width * 0.5;
        const cy = box.y + box.height * 0.5;
        await page.mouse.move(cx, cy);
        await page.mouse.down();
        await page.waitForTimeout(300);
        await page.mouse.up();
      }
      await waitForAnimationFrames(page, 2);

      assertTelemetryInvariants(await getState(page));
      expectZeroRuntimeErrors(diag);
    } finally {
      await context.close();
    }
  });
});
