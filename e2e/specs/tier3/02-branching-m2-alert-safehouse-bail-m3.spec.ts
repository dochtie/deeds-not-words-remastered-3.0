import { expect, test } from '@playwright/test';
import {
  TEST_IDS,
  acceptBriefingIfOpen,
  assertTelemetryInvariants,
  assertZeroViolenceOnPage,
  attachDiagnostics,
  captureQcScreenshot,
  dismissNewspaperIfOpen,
  expectZeroRuntimeErrors,
  getState,
  gotoApp,
  holdKeyUntilMoved,
  pressKey,
  searchNearbyAndInteract,
  startNewGame,
  teacherJumpToMission,
} from '../../helpers/app';

test.describe('Tier 3 — Branching M2A vs M2B, Alert/Bail Safety & Mission 3 Skyline', () => {
  test('@tier3 supports M2A Suffragist vs M2B Suffragette branching with authentic portraits and Motorcar launch', async ({
    page,
  }) => {
    const diag = attachDiagnostics(page);
    await gotoApp(page, { clearSave: true });
    await startNewGame(page, { acceptBriefing: true, verifyCanvas: true });

    // 1. M2A Suffragist Branch (Dr Elsie Inglis) (E07, F32, F34, F48)
    await teacherJumpToMission(page, TEST_IDS.teacherJumpM2a, { acceptBriefing: false });
    const briefing = page.getByTestId(TEST_IDS.modalBriefing);
    if (await briefing.isVisible().catch(() => false)) {
      const src = await page.getByTestId(TEST_IDS.briefingPortrait).getAttribute('src');
      expect(src ?? '').toMatch(/portrait_inglis\.(png|webp)/);
      const badgeAndBody = await briefing.innerText();
      expect(badgeAndBody).toMatch(/suffragist|nuwss/i);
      await acceptBriefingIfOpen(page);
    }

    const m2aState = await getState(page);
    assertTelemetryInvariants(m2aState);
    expect(m2aState.activeMissionId).toBe('m2_suffragist');
    expect(m2aState.alertStars).toBe(0);
    expect((await page.getByTestId(TEST_IDS.hudObjective).innerText()).trim().length).toBeGreaterThan(5);

    // 2. M2B Suffragette Branch (Emmeline Pankhurst) (E07, F32, F34, F48)
    await teacherJumpToMission(page, TEST_IDS.teacherJumpM2b, { acceptBriefing: false });
    if (await briefing.isVisible().catch(() => false)) {
      const src = await page.getByTestId(TEST_IDS.briefingPortrait).getAttribute('src');
      expect(src ?? '').toMatch(/portrait_pankhurst\.(png|webp)/);
      const badgeAndBody = await briefing.innerText();
      expect(badgeAndBody).toMatch(/suffragette|wspu/i);
      await acceptBriefingIfOpen(page);
    }

    const m2bState = await getState(page);
    assertTelemetryInvariants(m2bState);
    expect(m2bState.activeMissionId).toBe('m2_suffragette');
    expect(m2bState.alertStars).toBe(0);
    expect(m2bState.currentDistrict).toBe('wspu_hq');

    // Borrow nearby WSPU Open-Top Motorcar & drive smoothly with zero soft-lock (F20, F29, F30)
    const mountedCar = await searchNearbyAndInteract(page, {
      key: 'KeyF',
      predicate: (s) => s.activeVehicleKind === 'motorcar',
      maxDurationMs: 12_000,
    });
    expect(mountedCar.matched, 'Expected WSPU Motorcar available near M2B start').toBe(true);
    const drive = await holdKeyUntilMoved(page, 'KeyW', 3.0, 6_000);
    expect(drive.moved).toBeGreaterThanOrEqual(3.0);

    // Verify Alert Stars HUD renders cleanly and matches telemetry
    await expect(page.getByTestId(TEST_IDS.hudAlertStars)).toBeVisible();
    assertTelemetryInvariants(await getState(page));

    expectZeroRuntimeErrors(diag);
  });

  test('@tier3 launches Mission 3 Deeds on the Skyline with Marion Wallace Dunlop briefing and non-violent alert handling', async ({
    page,
  }) => {
    const diag = attachDiagnostics(page);
    await gotoApp(page, { clearSave: true });
    await startNewGame(page, { acceptBriefing: true, verifyCanvas: true });

    // Jump to M3 (Deeds on the Skyline — Marion Wallace Dunlop) (F35, F48)
    await teacherJumpToMission(page, TEST_IDS.teacherJumpM3, { acceptBriefing: false });
    const briefing = page.getByTestId(TEST_IDS.modalBriefing);
    if (await briefing.isVisible().catch(() => false)) {
      const portrait = page.getByTestId(TEST_IDS.briefingPortrait);
      const portraitInfo = await portrait.evaluate((img) => {
        const el = img as HTMLImageElement;
        return { src: el.getAttribute('src') ?? el.src, ok: el.complete && el.naturalWidth > 0 };
      });
      expect(portraitInfo.ok, 'M3 briefing portrait must decode cleanly').toBe(true);
      expect(portraitInfo.src).toMatch(/portrait_dunlop\.(png|webp)/);
      await expect(page.getByTestId(TEST_IDS.briefingTitle)).toContainText(/Deeds on the Skyline/i);
      await acceptBriefingIfOpen(page);
    }

    const m3State = await getState(page);
    assertTelemetryInvariants(m3State);
    expect(m3State.activeMissionId).toBe('m3_deeds_on_skyline');
    expect(m3State.alertStars).toBe(0);
    expect((await page.getByTestId(TEST_IDS.hudObjective).innerText()).trim().length).toBeGreaterThan(5);

    // Walk and attempt nearby banner interaction without soft-lock (F25, F26, F31, F35)
    const walk = await holdKeyUntilMoved(page, 'KeyW', 1.5, 6_000);
    expect(walk.moved).toBeGreaterThanOrEqual(1.5);
    await pressKey(page, 'KeyE', 120);

    // If an arrest or mission newspaper opened organically, verify non-violent Edwardian front page (F31, F49)
    if (await page.getByTestId(TEST_IDS.modalNewspaper).isVisible().catch(() => false)) {
      await assertZeroViolenceOnPage(page, 'Dynamic Newspaper Front Page');
      await expect(page.getByTestId(TEST_IDS.newspaperHeadline)).not.toBeEmpty();
      await expect(page.getByTestId(TEST_IDS.newspaperSubheadline)).not.toBeEmpty();
      await expect(page.getByTestId(TEST_IDS.newspaperBody)).not.toBeEmpty();
      await expect(page.getByTestId(TEST_IDS.btnNewspaperReadAloud)).toBeVisible();
      await captureQcScreenshot(page, '04_newspaper_frontpage');
      await dismissNewspaperIfOpen(page);
    }

    assertTelemetryInvariants(await getState(page));
    expectZeroRuntimeErrors(diag);
  });
});
