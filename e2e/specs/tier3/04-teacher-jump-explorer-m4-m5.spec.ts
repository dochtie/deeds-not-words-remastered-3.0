import { expect, test } from '@playwright/test';
import {
  TEST_IDS,
  acceptBriefingIfOpen,
  assertTelemetryInvariants,
  assertZeroViolenceOnPage,
  attachDiagnostics,
  enableExplorerMode,
  expectZeroRuntimeErrors,
  getState,
  gotoApp,
  holdKeyUntilMoved,
  pressKey,
  startNewGame,
  teacherJumpToMission,
} from '../../helpers/app';

test.describe('Tier 3 — Teacher Jump + Explorer (No-Arrest) Mode Across M4A, M4B & M5 Cordon', () => {
  test('@tier3 combines Teacher Mission Jump with No-Arrest Explorer Mode across M4A, M4B, and M5 Cordon', async ({
    page,
  }) => {
    const diag = attachDiagnostics(page);
    await gotoApp(page, { clearSave: true });
    await startNewGame(page, { acceptBriefing: true, verifyCanvas: true });

    // Enable ASN / Explorer No-Arrest Mode via Pause -> Teacher Tools (E09, F54)
    const explorerState = await enableExplorerMode(page, true);
    expect(explorerState.noArrestMode).toBe(true);

    // 1. M4A Suffragist Branch (Guilds & Tea Rooms) (E07, F36)
    await teacherJumpToMission(page, TEST_IDS.teacherJumpM4a, { acceptBriefing: false });
    if (await page.getByTestId(TEST_IDS.modalBriefing).isVisible().catch(() => false)) {
      const text = await page.getByTestId(TEST_IDS.modalBriefing).innerText();
      expect(text).toMatch(/suffragist|guild|petition|inglis/i);
      await assertZeroViolenceOnPage(page, 'M4A Briefing');
      await acceptBriefingIfOpen(page);
    }
    const m4a = await getState(page);
    assertTelemetryInvariants(m4a);
    expect(m4a.activeMissionId).toBe('m4_suffragist');
    expect(m4a.alertStars).toBe(0);
    expect(m4a.noArrestMode).toBe(true);

    // 2. M4B Suffragette Branch (Non-Violent Pillar-Box Pamphlet Raids + Parliament Railings) (E08, E09, F26, F36)
    await teacherJumpToMission(page, TEST_IDS.teacherJumpM4b, { acceptBriefing: false });
    if (await page.getByTestId(TEST_IDS.modalBriefing).isVisible().catch(() => false)) {
      await assertZeroViolenceOnPage(page, 'M4B Briefing');
      const text = await page.getByTestId(TEST_IDS.modalBriefing).innerText();
      expect(text).toMatch(/pillar|pamphlet|railing|suffragette|pankhurst/i);
      await acceptBriefingIfOpen(page);
    }

    const m4b = await getState(page);
    assertTelemetryInvariants(m4b);
    expect(m4b.activeMissionId).toBe('m4_suffragette');
    expect(m4b.alertStars).toBe(0);
    expect(m4b.noArrestMode).toBe(true);
    expect(m4b.arrestCount).toBe(0);

    // Move & exercise interact (E) and chant (Space) confirming zero arrest soft-lock in Explorer Mode
    const m4bMove = await holdKeyUntilMoved(page, 'KeyW', 1.0, 6_000);
    expect(m4bMove.moved).toBeGreaterThanOrEqual(1.0);
    await pressKey(page, 'KeyE', 120);
    await pressKey(page, 'Space', 120);

    const m4bAfter = await getState(page);
    expect(m4bAfter.arrestCount).toBe(0);
    expect(m4bAfter.screen).toBe('playing');

    // 3. M5 Breaking the Cordon (Inspector MacLeod Cordon & Silk Banner) (E08, E09, F25, F37)
    await teacherJumpToMission(page, TEST_IDS.teacherJumpM5, { acceptBriefing: false });
    if (await page.getByTestId(TEST_IDS.modalBriefing).isVisible().catch(() => false)) {
      await assertZeroViolenceOnPage(page, 'M5 Briefing');
      const text = await page.getByTestId(TEST_IDS.modalBriefing).innerText();
      expect(text).toMatch(/cordon|banner|macleod|arch/i);
      await acceptBriefingIfOpen(page);
    }

    const m5 = await getState(page);
    assertTelemetryInvariants(m5);
    expect(m5.activeMissionId).toBe('m5_breaking_cordon');
    expect(m5.alertStars).toBe(0);
    expect(m5.noArrestMode).toBe(true);
    expect(m5.arrestCount).toBe(0);
    expect((await page.getByTestId(TEST_IDS.hudObjective).innerText()).trim().length).toBeGreaterThan(5);

    // Verify player is completely mobile and never trapped inside cordon/building AABBs
    let moved = 0;
    for (const dir of ['KeyW', 'KeyD', 'KeyA']) {
      const res = await holdKeyUntilMoved(page, dir, 0.8, 3_500);
      moved = Math.max(moved, res.moved);
      if (moved >= 0.8) break;
    }
    expect(moved).toBeGreaterThanOrEqual(0.8);

    const m5After = await getState(page);
    assertTelemetryInvariants(m5After);
    expect(m5After.arrestCount).toBe(0);
    expectZeroRuntimeErrors(diag);
  });
});
