import { expect, test } from '@playwright/test';
import {
  SAVE_STORAGE_KEY,
  TEST_IDS,
  acceptBriefingIfOpen,
  assertTelemetryInvariants,
  attachDiagnostics,
  captureQcScreenshot,
  dismissNewspaperIfOpen,
  expectZeroRuntimeErrors,
  getState,
  gotoApp,
  pressKey,
  searchNearbyAndInteract,
  setToggleState,
  startNewGame,
  teacherJumpToMission,
  waitForAnimationFrames,
  waitForTitleReady,
  type PersistedSaveV1Seed,
} from '../../helpers/app';

test.describe('Tier 3 — Mission 1, Dual Meters, Anti-Farming & Reload Save Persistence', () => {
  test('@tier3 completes Mission 1 briefing, bicycle step, anti-farming check, and reload save persistence', async ({
    page,
  }) => {
    const diag = attachDiagnostics(page);
    await gotoApp(page, { clearSave: true });
    await waitForTitleReady(page);

    // Customize avatar with Scottish Tartan sash & Tweed Cap, then launch (F16, F45)
    await startNewGame(page, {
      sashTestId: TEST_IDS.selectSashTartan,
      outfitTestId: TEST_IDS.selectOutfitTweed,
      acceptBriefing: true,
      verifyCanvas: true,
    });

    // Jump to M1 with briefing kept open so we verify Dr Elsie Inglis Briefing Card (F33, F48)
    await teacherJumpToMission(page, TEST_IDS.teacherJumpM1, { acceptBriefing: false });
    const briefing = page.getByTestId(TEST_IDS.modalBriefing);
    if (await briefing.isVisible().catch(() => false)) {
      const portrait = page.getByTestId(TEST_IDS.briefingPortrait);
      await expect(portrait).toBeVisible();
      const portraitInfo = await portrait.evaluate((img) => {
        const el = img as HTMLImageElement;
        return { src: el.getAttribute('src') ?? el.src, ok: el.complete && el.naturalWidth > 0 };
      });
      expect(portraitInfo.ok, 'M1 briefing portrait must decode cleanly').toBe(true);
      expect(portraitInfo.src).toMatch(/portrait_inglis\.(png|webp)/);

      await expect(page.getByTestId(TEST_IDS.briefingTitle)).toContainText(/Hot Off the Press/i);
      await expect(page.getByTestId(TEST_IDS.briefingBadge)).toBeVisible();
      await expect(page.getByTestId(TEST_IDS.btnBriefingReadAloud)).toBeVisible();

      await captureQcScreenshot(page, '03_mission_briefing');
      await acceptBriefingIfOpen(page);
    }

    const activeM1 = await getState(page);
    assertTelemetryInvariants(activeM1);
    expect(activeM1.activeMissionId).toBe('m1_hot_off_press');
    expect(activeM1.alertStars).toBe(0);

    // HUD objective & Support/Press readouts must be populated and synced (F28, F47)
    const objText = (await page.getByTestId(TEST_IDS.hudObjective).innerText()).trim();
    expect(objText.length).toBeGreaterThan(5);
    expect(await page.getByTestId(TEST_IDS.hudSupportValue).innerText()).toContain(
      String(Math.round(activeM1.publicSupport))
    );
    expect(await page.getByTestId(TEST_IDS.hudPressValue).innerText()).toContain(
      String(Math.round(activeM1.pressCoverage))
    );

    // Step 1 real gameplay: sweep locally with keyboard and mount nearby Safety Bicycle (F19, F33)
    const mounted = await searchNearbyAndInteract(page, {
      key: 'KeyF',
      predicate: (s) => s.activeVehicleKind === 'bicycle' || s.activeStepIndex > 0,
      maxDurationMs: 12_000,
    });
    expect(
      mounted.matched,
      'Expected M1 first step (Safety Bicycle) to engage via real keyboard input'
    ).toBe(true);

    // E15 anti-farming invariant: pressing E 5 times rapidly in place cannot overflow progress or meters
    const beforeMash = await getState(page);
    for (let i = 0; i < 5; i++) {
      await pressKey(page, 'KeyE', 110);
      await waitForAnimationFrames(page, 1);
    }
    const afterMash = await getState(page);
    assertTelemetryInvariants(afterMash);
    expect(afterMash.stepProgress - beforeMash.stepProgress).toBeLessThanOrEqual(1);

    // If a newspaper modal opened organically, verify & dismiss it (F49)
    if (await page.getByTestId(TEST_IDS.modalNewspaper).isVisible().catch(() => false)) {
      await expect(page.getByTestId(TEST_IDS.newspaperHeadline)).not.toBeEmpty();
      await captureQcScreenshot(page, '04_newspaper_frontpage');
      await dismissNewspaperIfOpen(page);
    }

    // Toggle Dyslexia & Mute so we verify full PersistedSaveV1 round-trip across reload (F53, F55)
    await setToggleState(page, TEST_IDS.toggleDyslexia, true, (s) => s.dyslexiaMode);
    await setToggleState(page, TEST_IDS.toggleMute, true, (s) => s.muted);

    const preReload = await getState(page);
    const savedRaw = await page.evaluate((key) => localStorage.getItem(key), SAVE_STORAGE_KEY);
    expect(savedRaw, 'deeds_not_words_save_v1 must be persisted in localStorage').not.toBeNull();

    const parsedSave = JSON.parse(savedRaw!) as PersistedSaveV1Seed;
    expect(parsedSave.version).toBe(1);
    expect(parsedSave.customization.sashColor).toBe('scottish_tartan');
    expect(parsedSave.customization.outfitStyle).toBe('tweed_cap');
    expect(parsedSave.accessibility.dyslexiaMode).toBe(true);
    expect(parsedSave.accessibility.muted).toBe(true);

    // Full page reload: verify Continue flow & persisted state (E02: alertStars === 0 on reload)
    await page.reload({ waitUntil: 'domcontentloaded' });
    const reloadedTitle = await waitForTitleReady(page);
    expect(reloadedTitle.dyslexiaMode).toBe(true);
    expect(reloadedTitle.muted).toBe(true);
    expect(reloadedTitle.alertStars).toBe(0);

    const playBtnText = await page.getByTestId(TEST_IDS.btnPlayGame).innerText();
    const newCampaignVisible = await page
      .getByTestId(TEST_IDS.btnNewCampaign)
      .isVisible()
      .catch(() => false);
    expect(
      /continue|resume/i.test(playBtnText) || newCampaignVisible,
      `Expected Continue UX after reload (playBtn="${playBtnText}", btnNewCampaignVisible=${newCampaignVisible})`
    ).toBe(true);

    // Click Continue and verify state restored
    const resumed = await startNewGame(page, {
      forceNewCampaign: false,
      acceptBriefing: true,
      verifyCanvas: true,
    });
    assertTelemetryInvariants(resumed);
    expect(resumed.publicSupport).toBe(preReload.publicSupport);
    expect(resumed.pressCoverage).toBe(preReload.pressCoverage);
    expect(resumed.dyslexiaMode).toBe(true);
    expect(resumed.muted).toBe(true);
    expect(resumed.alertStars).toBe(0);

    expectZeroRuntimeErrors(diag);
  });
});
