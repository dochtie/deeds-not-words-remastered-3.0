import { expect, test } from '@playwright/test';
import {
  TEST_IDS,
  assertTelemetryInvariants,
  attachDiagnostics,
  distance2D,
  expectZeroRuntimeErrors,
  getState,
  gotoApp,
  holdKeyUntilMoved,
  movePlayerTowards,
  pollState,
  pressKey,
  searchNearbyAndInteract,
  startNewGame,
  teacherJumpToMission,
  waitForAnimationFrames,
} from '../../helpers/app';

test.describe('Tier 1 — Borrowable Edwardian Vehicles & Live Double-Decker Trams', () => {
  test('@tier1 borrows Safety Bicycle with F, rides, rings bell with Space, and dismounts cleanly', async ({
    page,
  }) => {
    const diag = attachDiagnostics(page);
    await gotoApp(page, { clearSave: true });
    await startNewGame(page, { acceptBriefing: true, verifyCanvas: true });

    // M1 starts right beside the Bookshop Safety Bicycle depot (F19, F23)
    await teacherJumpToMission(page, TEST_IDS.teacherJumpM1, { acceptBriefing: true });

    const mounted = await searchNearbyAndInteract(page, {
      key: 'KeyF',
      predicate: (s) => s.activeVehicleKind === 'bicycle',
      maxDurationMs: 12_000,
    });
    expect(mounted.matched, 'Expected to mount Safety Bicycle near M1 start via [F]').toBe(true);
    expect(mounted.state.activeVehicleKind).toBe('bicycle');

    // Ride bicycle forward, ring bell with Space, then dismount via F
    const ride = await holdKeyUntilMoved(page, 'KeyW', 3.0, 6_000);
    expect(ride.moved).toBeGreaterThanOrEqual(3.0);

    await pressKey(page, 'Space', 120); // Bicycle bell SFX
    await waitForAnimationFrames(page, 2);

    await pressKey(page, 'KeyF', 120);
    const dismounted = await pollState(page, (s) => s.activeVehicleKind === null, {
      timeoutMs: 8_000,
      label: 'dismount bicycle',
    });
    assertTelemetryInvariants(dismounted);
    expectZeroRuntimeErrors(diag);
  });

  test('@tier1 borrows WSPU 1910 Open-Top Motorcar at WSPU HQ, drives, honks horn, and exits', async ({
    page,
  }) => {
    const diag = attachDiagnostics(page);
    await gotoApp(page, { clearSave: true });
    await startNewGame(page, { acceptBriefing: true, verifyCanvas: true });

    // M2B / M4A start right beside WSPU HQ Motorcar depot (F20, F23)
    await teacherJumpToMission(page, TEST_IDS.teacherJumpM2b, { acceptBriefing: true });

    const mounted = await searchNearbyAndInteract(page, {
      key: 'KeyF',
      predicate: (s) => s.activeVehicleKind === 'motorcar',
      maxDurationMs: 12_000,
    });
    expect(mounted.matched, 'Expected to mount WSPU Motorcar near M2B start via [F]').toBe(true);
    expect(mounted.state.activeVehicleKind).toBe('motorcar');

    // Drive forward and verify brisk displacement + speedometer/HUD stability
    const drive = await holdKeyUntilMoved(page, 'KeyW', 5.0, 7_000);
    expect(drive.moved).toBeGreaterThanOrEqual(5.0);

    // Honk vintage AHOOGA! horn
    await pressKey(page, 'Space', 130);
    await waitForAnimationFrames(page, 2);

    // Dismount safely
    await pressKey(page, 'KeyF', 120);
    const dismounted = await pollState(page, (s) => s.activeVehicleKind === null, {
      timeoutMs: 8_000,
      label: 'exit motorcar',
    });
    assertTelemetryInvariants(dismounted);
    expectZeroRuntimeErrors(diag);
  });

  test('@tier1 borrows Press Delivery Van in Fleet Press Quarter and drives non-violently', async ({
    page,
  }) => {
    const diag = attachDiagnostics(page);
    await gotoApp(page, { clearSave: true });
    await startNewGame(page, { acceptBriefing: true, verifyCanvas: true });

    // Start near Market Square (M3), skirt west edge of Clocktower (130, -68), then straight north to Fleet Press Van (147, -124) (F08, F21)
    await teacherJumpToMission(page, TEST_IDS.teacherJumpM3, { acceptBriefing: true });
    await movePlayerTowards(page, 130, -68, { maxDurationMs: 22_000, tolerance: 7 });
    await movePlayerTowards(page, 147, -124, { maxDurationMs: 32_000, tolerance: 5.5 });

    const mounted = await searchNearbyAndInteract(page, {
      key: 'KeyF',
      predicate: (s) => s.activeVehicleKind === 'delivery_van',
      maxDurationMs: 12_000,
    });
    expect(mounted.matched, 'Expected to borrow the Press Delivery Van in Fleet Press Quarter').toBe(true);

    const drive = await holdKeyUntilMoved(page, 'KeyW', 3.0, 6_000);
    expect(drive.moved).toBeGreaterThanOrEqual(3.0);

    await pressKey(page, 'Space', 120); // Horn
    await pressKey(page, 'KeyF', 120); // Exit
    const dismounted = await pollState(page, (s) => s.activeVehicleKind === null, {
      timeoutMs: 8_000,
      label: 'exit delivery van',
    });
    assertTelemetryInvariants(dismounted);
    expectZeroRuntimeErrors(diag);
  });

  test('@tier1 boards live autonomous Double-Decker Tram with F, rides passively, and alights safely', async ({
    page,
  }) => {
    const diag = attachDiagnostics(page);
    await gotoApp(page, { clearSave: true });
    await startNewGame(page, { acceptBriefing: true, verifyCanvas: true });

    // Step 12m east onto the West Walk / Princes Parade tram rails (X = -200, Z = -150) right beside spawn (F22)
    await movePlayerTowards(page, -200, -150, { maxDurationMs: 15_000, tolerance: 3.5 });

    // Wait on the tram tracks for one of the 3 live double-decker trams to roll up, pressing F when prompted
    const prompt = page.getByTestId(TEST_IDS.hudPrompt);
    const deadline = Date.now() + 55_000;
    let boarded = false;
    while (Date.now() < deadline) {
      const s = await getState(page);
      if (s.activeVehicleKind === 'tram') {
        boarded = true;
        break;
      }
      const promptVisible = await prompt.isVisible().catch(() => false);
      const promptText = promptVisible ? await prompt.innerText().catch(() => '') : '';
      if (/tram/i.test(promptText) || /\[f\]/i.test(promptText)) {
        await pressKey(page, 'KeyF', 120);
        await waitForAnimationFrames(page, 2);
        const afterF = await getState(page);
        if (afterF.activeVehicleKind === 'tram') {
          boarded = true;
          break;
        }
        // If we accidentally mounted a parked bike/car instead of tram, dismount immediately
        if (afterF.activeVehicleKind !== null) {
          await pressKey(page, 'KeyF', 120);
        }
      }
      await page.waitForTimeout(250);
    }

    expect(boarded, 'Expected to board a live Double-Decker Tram along Princes Parade').toBe(true);

    // Passive autonomous transit: DO NOT press W/A/S/D — tram must carry the player >= 5m
    const posOnBoard = (await getState(page)).playerPos;
    const afterRide = await pollState(
      page,
      (s) => s.activeVehicleKind === 'tram' && distance2D(s.playerPos, posOnBoard) >= 5.0,
      { timeoutMs: 18_000, label: 'autonomous tram transit >= 5m' }
    );
    expect(distance2D(afterRide.playerPos, posOnBoard)).toBeGreaterThanOrEqual(5.0);

    // Alight cleanly with F and confirm player can walk freely
    await pressKey(page, 'KeyF', 120);
    const alighted = await pollState(page, (s) => s.activeVehicleKind === null, {
      timeoutMs: 8_000,
      label: 'alight tram',
    });
    assertTelemetryInvariants(alighted);
    const walkAfter = await holdKeyUntilMoved(page, 'KeyW', 0.8, 5_000);
    expect(walkAfter.moved).toBeGreaterThanOrEqual(0.8);

    expectZeroRuntimeErrors(diag);
  });
});
