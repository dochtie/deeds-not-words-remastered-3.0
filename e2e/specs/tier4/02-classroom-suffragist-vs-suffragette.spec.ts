import { expect, test } from '@playwright/test';
import {
  SAVE_STORAGE_KEY,
  TEST_IDS,
  assertTelemetryInvariants,
  attachDiagnostics,
  buildSeedSave,
  expectZeroRuntimeErrors,
  getState,
  gotoApp,
  openTeacherTools,
  startNewGame,
  teacherJumpToMission,
} from '../../helpers/app';

test.describe('Tier 4 — Suffragist vs. Suffragette vs. Balanced Campaign Profiles', () => {
  test('@tier4 compares Suffragist (NUWSS), Suffragette (WSPU), and Balanced pupil strategy profiles on Report Card', async ({
    page,
  }) => {
    const diag = attachDiagnostics(page);
    await gotoApp(page, { clearSave: true });
    await startNewGame(page, { acceptBriefing: true, verifyCanvas: true });

    // 1. Verify all 4 branching missions are distinct & accessible via Teacher Jump (E07, F32, F34, F36)
    const branchChecks = [
      { jump: TEST_IDS.teacherJumpM2a, expected: 'm2_suffragist' as const },
      { jump: TEST_IDS.teacherJumpM4a, expected: 'm4_suffragist' as const },
      { jump: TEST_IDS.teacherJumpM2b, expected: 'm2_suffragette' as const },
      { jump: TEST_IDS.teacherJumpM4b, expected: 'm4_suffragette' as const },
    ];
    for (const item of branchChecks) {
      const s = await teacherJumpToMission(page, item.jump, {
        acceptBriefing: true,
        expectedMissionId: item.expected,
      });
      assertTelemetryInvariants(s);
      expect(s.activeMissionId).toBe(item.expected);
    }

    // 2. Verify Campaign Profile calculation on Strategy Report Card for 3 distinct P7 pupil saves (A04, F28, F51)
    const pupilCases = [
      {
        label: 'Suffragist (NUWSS) Campaign',
        save: buildSeedSave({
          publicSupport: 82,
          pressCoverage: 26,
          completedMissions: [
            'm1_hot_off_press',
            'm2_suffragist',
            'm3_deeds_on_skyline',
            'm4_suffragist',
            'm5_breaking_cordon',
            'm6_grand_march',
          ],
          completedSlots: [1, 2, 3, 4, 5, 6],
          branchChoices: { 2: 'suffragist', 4: 'suffragist' },
          collectedPostcards: ['pc_gude_cause_1909', 'pc_elsie_inglis', 'pc_millicent_fawcett'],
          arrestCount: 0,
          marchersRecruited: 42,
        }),
        expectedProfileRe: /suffragist/i,
      },
      {
        label: 'Suffragette (WSPU) Campaign',
        save: buildSeedSave({
          publicSupport: 28,
          pressCoverage: 86,
          completedMissions: [
            'm1_hot_off_press',
            'm2_suffragette',
            'm3_deeds_on_skyline',
            'm4_suffragette',
            'm5_breaking_cordon',
            'm6_grand_march',
          ],
          completedSlots: [1, 2, 3, 4, 5, 6],
          branchChoices: { 2: 'suffragette', 4: 'suffragette' },
          collectedPostcards: ['pc_emmeline_pankhurst', 'pc_marion_dunlop'],
          arrestCount: 3,
          marchersRecruited: 36,
        }),
        expectedProfileRe: /suffragette/i,
      },
      {
        label: 'Balanced Campaign',
        save: buildSeedSave({
          publicSupport: 60,
          pressCoverage: 58,
          completedMissions: [
            'm1_hot_off_press',
            'm2_suffragist',
            'm3_deeds_on_skyline',
            'm4_suffragette',
            'm5_breaking_cordon',
            'm6_grand_march',
          ],
          completedSlots: [1, 2, 3, 4, 5, 6],
          branchChoices: { 2: 'suffragist', 4: 'suffragette' },
          collectedPostcards: ['pc_act_1918', 'pc_act_1928'],
          arrestCount: 1,
          marchersRecruited: 48,
        }),
        expectedProfileRe: /balanced|united/i,
      },
    ];

    for (const pupil of pupilCases) {
      await page.evaluate(
        ({ key, val }) => localStorage.setItem(key, val),
        { key: SAVE_STORAGE_KEY, val: JSON.stringify(pupil.save) }
      );
      await page.reload({ waitUntil: 'domcontentloaded' });
      await startNewGame(page, {
        forceNewCampaign: false,
        acceptBriefing: true,
        verifyCanvas: true,
      });

      const live = await getState(page);
      assertTelemetryInvariants(live);
      expect(live.publicSupport, `${pupil.label}: publicSupport`).toBe(pupil.save.publicSupport);
      expect(live.pressCoverage, `${pupil.label}: pressCoverage`).toBe(pupil.save.pressCoverage);

      await openTeacherTools(page);
      await page.getByTestId(TEST_IDS.btnTeacherOpenReport).click();
      await expect(page.getByTestId(TEST_IDS.modalReport)).toBeVisible({ timeout: 10_000 });

      await expect(
        page.getByTestId(TEST_IDS.reportProfile),
        `${pupil.label} profile mismatch`
      ).toContainText(pupil.expectedProfileRe);
      await expect(page.getByTestId(TEST_IDS.reportSupport)).toContainText(
        String(pupil.save.publicSupport)
      );
      await expect(page.getByTestId(TEST_IDS.reportPress)).toContainText(
        String(pupil.save.pressCoverage)
      );
      await expect(page.getByTestId(TEST_IDS.reportArrests)).toContainText(
        String(pupil.save.arrestCount)
      );
      await expect(page.getByTestId(TEST_IDS.reportPostcards)).toContainText(
        new RegExp(`${pupil.save.collectedPostcards.length}\\s*\\/\\s*12`)
      );
      await expect(page.getByTestId(TEST_IDS.reportMarchers)).toContainText(
        String(pupil.save.marchersRecruited)
      );

      await page.getByTestId(TEST_IDS.btnReportContinue).click();
      await expect(page.getByTestId(TEST_IDS.modalReport)).toBeHidden({ timeout: 10_000 });
    }

    expectZeroRuntimeErrors(diag);
  });
});
