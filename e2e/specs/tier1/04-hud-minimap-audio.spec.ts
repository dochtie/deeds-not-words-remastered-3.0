import { expect, test } from '@playwright/test';
import {
  TEST_IDS,
  VALID_RADIO_STATIONS,
  assertTelemetryInvariants,
  attachDiagnostics,
  expectZeroRuntimeErrors,
  getState,
  gotoApp,
  holdKey,
  holdKeyUntilMoved,
  pollState,
  pressKey,
  startNewGame,
  waitForAnimationFrames,
} from '../../helpers/app';

test.describe('Tier 1 — Main Gameplay HUD, Rotating 2D Minimap & Street Gramophone Audio', () => {
  test('@tier1 displays all Contract H HUD controls synced to live GameState', async ({ page }) => {
    const diag = attachDiagnostics(page);
    await gotoApp(page, { clearSave: true });
    const state = await startNewGame(page, { acceptBriefing: true, verifyCanvas: true });
    assertTelemetryInvariants(state);

    // Assert every core HUD element in Contract H is visible (F28, F47)
    for (const testId of [
      TEST_IDS.hudRoot,
      TEST_IDS.minimapCanvas,
      TEST_IDS.hudDistrict,
      TEST_IDS.hudSupportBar,
      TEST_IDS.hudSupportValue,
      TEST_IDS.hudPressBar,
      TEST_IDS.hudPressValue,
      TEST_IDS.hudAlertStars,
      TEST_IDS.hudObjective,
      TEST_IDS.hudRadioLabel,
      TEST_IDS.btnRadioCycle,
      TEST_IDS.btnMuteToggle,
      TEST_IDS.btnOpenScrapbook,
      TEST_IDS.btnOpenPause,
    ]) {
      await expect(page.getByTestId(testId), `HUD element ${testId} should be visible`).toBeVisible();
    }

    // Verify Support & Press readouts match window.__DNW_STATE__
    const supportText = await page.getByTestId(TEST_IDS.hudSupportValue).innerText();
    const pressText = await page.getByTestId(TEST_IDS.hudPressValue).innerText();
    expect(supportText).toContain(String(Math.round(state.publicSupport)));
    expect(pressText).toContain(String(Math.round(state.pressCoverage)));

    expectZeroRuntimeErrors(diag);
  });

  test('@tier1 renders live rotating 2D GTA minimap canvas that updates on player movement', async ({
    page,
  }) => {
    const diag = attachDiagnostics(page);
    await gotoApp(page, { clearSave: true });
    await startNewGame(page, { acceptBriefing: true, verifyCanvas: true });

    const sampleMinimap = async () =>
      page.getByTestId(TEST_IDS.minimapCanvas).evaluate((el) => {
        const canvas = el as HTMLCanvasElement;
        const ctx = canvas.getContext('2d');
        if (!ctx || canvas.width === 0 || canvas.height === 0) {
          return { width: canvas.width, height: canvas.height, nonEmpty: 0, distinct: 0, signature: '' };
        }
        const img = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
        const colors = new Set<number>();
        let nonEmpty = 0;
        const samples: number[] = [];
        const step = Math.max(4, Math.floor((canvas.width * canvas.height) / 400));
        for (let p = 0; p < canvas.width * canvas.height; p += step) {
          const i = p * 4;
          const r = img[i];
          const g = img[i + 1];
          const b = img[i + 2];
          const a = img[i + 3];
          if (a > 0) nonEmpty += 1;
          colors.add(((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4));
          samples.push(r, g, b);
        }
        return {
          width: canvas.width,
          height: canvas.height,
          nonEmpty,
          distinct: colors.size,
          signature: samples.join(','),
        };
      });

    // Wait a couple frames so minimap draws (F46)
    await waitForAnimationFrames(page, 3);
    const before = await sampleMinimap();
    expect(before.width).toBeGreaterThan(0);
    expect(before.height).toBeGreaterThan(0);
    expect(before.nonEmpty).toBeGreaterThan(10);
    expect(before.distinct).toBeGreaterThanOrEqual(4);

    // Move & turn player; minimap radar must redraw with changed pixels
    await holdKeyUntilMoved(page, 'KeyW', 3.0, 8_000);
    await holdKey(page, 'KeyD', 500);
    await waitForAnimationFrames(page, 3);

    const after = await sampleMinimap();
    expect(after.signature).not.toBe(before.signature);

    expectZeroRuntimeErrors(diag);
  });

  test('@tier1 cycles Street Gramophone radio stations via R and HUD button and toggles Classroom Mute via M', async ({
    page,
  }) => {
    const diag = attachDiagnostics(page);
    await gotoApp(page, { clearSave: true });
    const startState = await startNewGame(page, { acceptBriefing: true, verifyCanvas: true });

    // Cycle through all 4 radio states (3 stations + Off) using R and HUD button (F41, F42)
    const visitedStations = new Set<string>([startState.radioStation]);
    const visitedLabels = new Set<string>([
      (await page.getByTestId(TEST_IDS.hudRadioLabel).innerText()).trim(),
    ]);

    let currentStation = startState.radioStation;
    for (let i = 0; i < 4; i++) {
      if (i % 2 === 0) {
        await pressKey(page, 'KeyR', 120);
      } else {
        await page.getByTestId(TEST_IDS.btnRadioCycle).click();
      }
      const next = await pollState(page, (s) => s.radioStation !== currentStation, {
        timeoutMs: 8_000,
        label: `radio station change step ${i + 1}`,
      });
      currentStation = next.radioStation;
      visitedStations.add(currentStation);
      visitedLabels.add((await page.getByTestId(TEST_IDS.hudRadioLabel).innerText()).trim());
    }

    for (const station of VALID_RADIO_STATIONS) {
      expect(visitedStations.has(station), `Missing radio station "${station}" in cycle`).toBe(true);
    }
    expect(visitedLabels.size).toBeGreaterThanOrEqual(3);

    // Trigger SFX interactions (jump + interact) confirming zero external audio requests or AudioContext errors (F42)
    await pressKey(page, 'Space', 120);
    await pressKey(page, 'KeyE', 120);
    await waitForAnimationFrames(page, 2);
    if ((await getState(page)).screen !== 'playing') {
      await pressKey(page, 'Escape', 120);
      await pollState(page, (s) => s.screen === 'playing', {
        timeoutMs: 5_000,
        label: 'return to playing after beacon briefing',
      });
    }

    // Toggle Classroom Mute via M hotkey & HUD button (F43)
    const initialMuted = (await getState(page)).muted;
    await pressKey(page, 'KeyM', 120);
    const toggledOnce = await pollState(page, (s) => s.muted === !initialMuted, {
      timeoutMs: 8_000,
      label: 'mute via M key',
    });
    expect(toggledOnce.muted).toBe(!initialMuted);

    await page.getByTestId(TEST_IDS.btnMuteToggle).click();
    const toggledTwice = await pollState(page, (s) => s.muted === initialMuted, {
      timeoutMs: 8_000,
      label: 'mute via HUD button',
    });
    expect(toggledTwice.muted).toBe(initialMuted);

    expectZeroRuntimeErrors(diag);
  });
});
