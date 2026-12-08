import { describe, expect, it } from 'vitest';
import type { DirectorContext, DirectorEvent, MissionId, NewspaperIssue, ScreenMode } from '../types/game';
import { CITY_LAYOUT } from '../world/cityData';
import { GameStore } from '../state/store';
import {
  EXPLORER_ESCAPE_DISTANCE_M,
  GRAND_MARCH_INITIAL_CONTINGENT,
  MissionDirector,
} from './missionDirector';

function makeCtx(overrides: Partial<DirectorContext> = {}): DirectorContext {
  return {
    playerPos: { ...CITY_LAYOUT.playerStart },
    activeVehicleKind: null,
    interactPressed: false,
    chantPressed: false,
    nearbyCitizenCount: 0,
    bobbyHasLOS: false,
    dt: 0.1,
    ...overrides,
  };
}

/**
 * Drives an entire mission purely through DirectorContext inputs (zero state shortcuts).
 */
function runMissionHeadlessly(
  director: MissionDirector,
  store: GameStore,
  missionId: MissionId,
): { events: DirectorEvent[]; newspaper: NewspaperIssue | null } {
  store.startMission(missionId);
  store.setScreen('playing');

  const allEvents: DirectorEvent[] = [];
  let newspaper: NewspaperIssue | null = null;
  let guard = 0;

  while (store.getState().activeMissionId === missionId && guard < 120) {
    guard += 1;
    const step = director.getActiveStep();
    if (!step) break;

    let ctx: DirectorContext;
    switch (step.kind) {
      case 'enter_vehicle':
        ctx = makeCtx({
          playerPos: { ...step.interactPos },
          activeVehicleKind: step.requiredVehicle ?? 'bicycle',
        });
        break;
      case 'reach_location':
        ctx = makeCtx({
          playerPos: { ...step.interactPos },
          activeVehicleKind: step.requiredVehicle ?? null,
        });
        break;
      case 'interact_point':
        ctx = makeCtx({
          playerPos: { ...step.interactPos },
          activeVehicleKind: step.requiredVehicle ?? null,
          interactPressed: true,
        });
        break;
      case 'rally_citizens':
        ctx = makeCtx({
          playerPos: { ...step.interactPos },
          interactPressed: true,
          nearbyCitizenCount: 3,
        });
        break;
      case 'chant_challenge':
        ctx = makeCtx({
          playerPos: { ...step.interactPos },
          chantPressed: true,
        });
        break;
      case 'escape_heat':
        // Duck into the designated Safe House (step.interactPos)
        ctx = makeCtx({
          playerPos: { ...step.interactPos },
          bobbyHasLOS: false,
          dt: 0.5,
        });
        break;
      case 'grand_march_checkpoint':
        ctx = makeCtx({
          playerPos: { ...step.interactPos },
          chantPressed: true,
          nearbyCitizenCount: 4,
        });
        break;
    }

    const stepEvents = director.update(ctx);
    allEvents.push(...stepEvents);
    const completeEvt = stepEvents.find((e) => e.type === 'mission_complete');
    if (completeEvt?.newspaper) {
      newspaper = completeEvt.newspaper;
    }
  }

  return { events: allEvents, newspaper };
}

describe('MissionDirector — Screen Guard, Global Heat Decay, Safe Houses & Trams', () => {
  it('ignores updates whenever screen !== playing', () => {
    const store = new GameStore(null);
    const director = new MissionDirector(store);
    store.startMission('m1_hot_off_press');
    store.setAlertStars(2);

    const blockedScreens: ScreenMode[] = ['title', 'pause', 'briefing', 'newspaper', 'scrapbook', 'report'];
    for (const screen of blockedScreens) {
      store.setScreen(screen);
      const evts = director.update(
        makeCtx({
          playerPos: { ...CITY_LAYOUT.safeHouses[0].entryPos },
          activeVehicleKind: 'bicycle',
          dt: 15,
        }),
      );
      expect(evts).toEqual([]);
      expect(store.getState().alertStars).toBe(2);
      expect(store.getState().activeStepIndex).toBe(0);
    }
  });

  it('clears alert after 12s out of Bobby LOS, resets cooldown on LOS regain, clears faster on tram, and clears instantly in Safe Houses', () => {
    const store = new GameStore(null);
    const director = new MissionDirector(store);
    store.setScreen('playing');

    // 12s LOS break
    store.setAlertStars(3);
    director.update(makeCtx({ playerPos: { x: 0, z: 0 }, bobbyHasLOS: false, dt: 11.9 }));
    expect(store.getState().alertStars).toBe(3);
    expect(store.getState().heatCooldownSec).toBeCloseTo(11.9, 5);

    // Bobby spots player -> cooldown resets to 0
    director.update(makeCtx({ playerPos: { x: 0, z: 0 }, bobbyHasLOS: true, dt: 0.1 }));
    expect(store.getState().heatCooldownSec).toBe(0);
    expect(store.getState().alertStars).toBe(3);

    // Complete 12s break
    const clearEvts = director.update(
      makeCtx({ playerPos: { x: 0, z: 0 }, bobbyHasLOS: false, dt: 12.0 }),
    );
    expect(store.getState().alertStars).toBe(0);
    expect(clearEvts.some((e) => e.type === 'alert_cleared')).toBe(true);

    // Tram clears at 2x rate (6.0s)
    store.setAlertStars(4);
    director.update(
      makeCtx({ playerPos: { x: 0, z: 0 }, activeVehicleKind: 'tram', bobbyHasLOS: false, dt: 5.9 }),
    );
    expect(store.getState().alertStars).toBe(4);
    const tramEvts = director.update(
      makeCtx({ playerPos: { x: 0, z: 0 }, activeVehicleKind: 'tram', bobbyHasLOS: false, dt: 0.2 }),
    );
    expect(store.getState().alertStars).toBe(0);
    expect(tramEvts.some((e) => e.type === 'alert_cleared')).toBe(true);

    // Both Safe Houses clear 5★ instantly
    for (const sh of CITY_LAYOUT.safeHouses) {
      store.setAlertStars(5);
      const shEvts = director.update(makeCtx({ playerPos: { ...sh.entryPos }, bobbyHasLOS: true }));
      expect(store.getState().alertStars).toBe(0);
      expect(store.getState().inSafeHouse).toBe(true);
      expect(shEvts.some((e) => e.type === 'alert_cleared')).toBe(true);
    }
  });
});

describe('MissionDirector — Step Mechanics, Explorer Mode & Branch Exclusivity', () => {
  it('enforces rally_citizens proximity/citizen checks and M3 banner unfurling', () => {
    const store = new GameStore(null);
    const director = new MissionDirector(store);
    store.startMission('m1_hot_off_press');
    store.setScreen('playing');

    // Advance to step 2 (rally_citizens)
    store.advanceStep();
    store.advanceStep();
    const step = director.getActiveStep()!;
    expect(step.kind).toBe('rally_citizens');

    // Zero nearby citizens -> no progress
    director.update(makeCtx({ playerPos: { ...step.interactPos }, interactPressed: true, nearbyCitizenCount: 0 }));
    expect(store.getState().stepProgress).toBe(0);

    // Outside radius -> no progress
    director.update(makeCtx({ playerPos: { x: -250, z: -250 }, interactPressed: true, nearbyCitizenCount: 5 }));
    expect(store.getState().stepProgress).toBe(0);

    // Valid rally
    const evts = director.update(
      makeCtx({ playerPos: { ...step.interactPos }, interactPressed: true, nearbyCitizenCount: 2 }),
    );
    expect(store.getState().stepProgress).toBe(1);
    expect(evts.some((e) => e.type === 'citizen_rallied')).toBe(true);

    // M3 banner unfurling populates bannerUnfurledIds
    const res = runMissionHeadlessly(director, store, 'm3_deeds_on_skyline');
    expect(res.newspaper?.variant).toBe('mission');
    expect(res.events.filter((e) => e.type === 'banner_unfurled')).toHaveLength(3);
    expect(store.getState().bannerUnfurledIds).toHaveLength(3);
  });

  it('supports Explorer Mode (noArrestMode) clean getaways in M2B (Safe House, Tram, and >= 100m move) and M4B chant under 4★', () => {
    const reachM2bEscape = () => {
      const store = new GameStore(null);
      const director = new MissionDirector(store);
      store.setAccessibility({ noArrestMode: true });
      store.startMission('m2_suffragette');
      store.setScreen('playing');

      // Complete steps 0, 1, 2
      for (let i = 0; i < 3; i += 1) {
        const s = director.getActiveStep()!;
        director.update(
          makeCtx({
            playerPos: { ...s.interactPos },
            activeVehicleKind: s.requiredVehicle ?? 'motorcar',
            interactPressed: s.kind === 'interact_point',
          }),
        );
      }
      expect(director.getActiveStep()?.kind).toBe('escape_heat');
      expect(store.getState().alertStars).toBe(2);
      return { store, director };
    };

    // Way 1: Safe House
    {
      const { store, director } = reachM2bEscape();
      const evts = director.update(
        makeCtx({ playerPos: { ...CITY_LAYOUT.safeHouses[0].entryPos }, bobbyHasLOS: true }),
      );
      expect(evts.some((e) => e.type === 'mission_complete')).toBe(true);
      expect(store.getState().alertStars).toBe(0);
    }

    // Way 2: Tram
    {
      const { store, director } = reachM2bEscape();
      const evts = director.update(
        makeCtx({ playerPos: { ...CITY_LAYOUT.mpStagePos }, activeVehicleKind: 'tram', bobbyHasLOS: true }),
      );
      expect(evts.some((e) => e.type === 'mission_complete')).toBe(true);
      expect(store.getState().alertStars).toBe(0);
    }

    // Way 3: Moving >= 100m from escapeOrigin (and staying < 100m does NOT prematurely complete)
    {
      const { store, director } = reachM2bEscape();
      const stayEvts = director.update(
        makeCtx({ playerPos: { x: CITY_LAYOUT.mpStagePos.x + 10, z: CITY_LAYOUT.mpStagePos.z }, bobbyHasLOS: true }),
      );
      expect(stayEvts.some((e) => e.type === 'mission_complete')).toBe(false);
      expect(store.getState().alertStars).toBe(2);

      const farEvts = director.update(
        makeCtx({
          playerPos: {
            x: CITY_LAYOUT.mpStagePos.x - (EXPLORER_ESCAPE_DISTANCE_M + 5),
            z: CITY_LAYOUT.mpStagePos.z,
          },
          bobbyHasLOS: true,
        }),
      );
      expect(farEvts.some((e) => e.type === 'mission_complete')).toBe(true);
      expect(store.getState().alertStars).toBe(0);
    }

    // M4B railings chant under 4★ Alert completes cleanly in Explorer Mode
    {
      const store = new GameStore(null);
      const director = new MissionDirector(store);
      store.setAccessibility({ noArrestMode: true });
      store.startMission('m4_suffragette');
      store.setScreen('playing');

      for (let i = 0; i < 4; i += 1) {
        const s = director.getActiveStep()!;
        director.update(makeCtx({ playerPos: { ...s.interactPos }, interactPressed: true }));
      }
      const chantStep = director.getActiveStep()!;
      expect(chantStep.kind).toBe('chant_challenge');
      // First chant escalates to 4★
      director.update(makeCtx({ playerPos: { ...chantStep.interactPos }, chantPressed: true }));
      expect(store.getState().alertStars).toBe(4);
      // Remaining 5 chants complete M4B
      let completed = false;
      for (let i = 1; i < (chantStep.requiredCount ?? 6); i += 1) {
        const evts = director.update(makeCtx({ playerPos: { ...chantStep.interactPos }, chantPressed: true }));
        if (evts.some((e) => e.type === 'mission_complete')) completed = true;
      }
      expect(completed).toBe(true);
      expect(store.getState().completedMissions).toContain('m4_suffragette');
    }
  });

  it('enforces sequential slot unlocking, M2/M4 branch exclusivity, and Free-Roam hiding', () => {
    const store = new GameStore(null);
    const director = new MissionDirector(store);

    expect(director.getAvailableMissions().map((m) => m.id)).toEqual(['m1_hot_off_press']);

    // Free-roam hides start beacons
    store.setAccessibility({ freeRoamMode: true });
    expect(director.getAvailableMissions()).toEqual([]);
    store.setAccessibility({ freeRoamMode: false });

    // Complete M1 -> unlocks both M2 branches
    runMissionHeadlessly(director, store, 'm1_hot_off_press');
    expect(director.getAvailableMissions().map((m) => m.id)).toEqual(['m2_suffragist', 'm2_suffragette']);

    // Starting M2A immediately hides M2B
    store.startMission('m2_suffragist');
    expect(director.getAvailableMissions()).toEqual([]);

    // Completing M2A advances strictly to M3
    runMissionHeadlessly(director, store, 'm2_suffragist');
    expect(director.getAvailableMissions().map((m) => m.id)).toEqual(['m3_deeds_on_skyline']);
  });
});

describe('MissionDirector — Full Headless Campaign Playthroughs', () => {
  it('completes a full 9-slot Suffragist campaign (M1 -> M2A -> M3 -> M4A -> M5 -> M6A -> M7 -> M8 -> M9)', () => {
    const store = new GameStore(null);
    const director = new MissionDirector(store);
    const path: MissionId[] = [
      'm1_hot_off_press',
      'm2_suffragist',
      'm3_deeds_on_skyline',
      'm4_suffragist',
      'm5_census_boycott',
      'm6_chalk_boycott',
      'm7_underground_press',
      'm5_breaking_cordon',
      'm6_grand_march',
    ];

    let finalePaper: NewspaperIssue | null = null;
    for (const id of path) {
      const res = runMissionHeadlessly(director, store, id);
      if (id === 'm6_grand_march') finalePaper = res.newspaper;
    }

    const s = store.getState();
    expect(s.completedSlots).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(s.bannerUnfurledIds).toHaveLength(3);
    expect(s.marchersRecruited).toBeGreaterThanOrEqual(GRAND_MARCH_INITIAL_CONTINGENT);
    expect(store.getCampaignProfile()).toBe('suffragist');
    expect(finalePaper?.variant).toBe('finale');
    expect(director.getAvailableMissions()).toEqual([]);
  });

  it('completes a full 9-slot Suffragette campaign (incl. 1912 Argument of the Broken Pane unlocking Free-Roam windows)', () => {
    const store = new GameStore(null);
    const director = new MissionDirector(store);
    const path: MissionId[] = [
      'm1_hot_off_press',
      'm2_suffragette',
      'm3_deeds_on_skyline',
      'm4_suffragette',
      'm5_census_boycott',
      'm6_broken_pane',
      'm7_underground_press',
      'm5_breaking_cordon',
      'm6_grand_march',
    ];

    let finalePaper: NewspaperIssue | null = null;
    for (const id of path) {
      const res = runMissionHeadlessly(director, store, id);
      if (id === 'm6_grand_march') finalePaper = res.newspaper;
    }

    const s = store.getState();
    expect(s.completedSlots).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(s.brokenWindows).toHaveLength(4);
    expect(s.windowSmashingUnlocked).toBe(true);
    expect(store.getCampaignProfile()).toBe('suffragette');
    expect(finalePaper?.variant).toBe('finale');
  });

  it('completes a Balanced 9-slot campaign with mid-cordon arrest recovery', () => {
    const store = new GameStore(null);
    const director = new MissionDirector(store);

    runMissionHeadlessly(director, store, 'm1_hot_off_press');
    runMissionHeadlessly(director, store, 'm2_suffragist');
    runMissionHeadlessly(director, store, 'm3_deeds_on_skyline');
    runMissionHeadlessly(director, store, 'm4_suffragette');
    runMissionHeadlessly(director, store, 'm5_census_boycott');
    runMissionHeadlessly(director, store, 'm6_chalk_boycott');
    runMissionHeadlessly(director, store, 'm7_underground_press');

    // Start Breaking the Cordon (Slot 8), pick up Silk Banner, get arrested mid-mission, then recover cleanly
    store.startMission('m5_breaking_cordon');
    store.setScreen('playing');
    const step0 = director.getActiveStep()!;
    director.update(makeCtx({ playerPos: { ...step0.interactPos }, interactPressed: true }));
    expect(store.getState().activeStepIndex).toBe(1);
    expect(store.getState().alertStars).toBe(2);

    const arrestIssue = store.recordArrest();
    expect(arrestIssue.variant).toBe('arrest');
    expect(store.getState().arrestCount).toBe(1);
    expect(store.getState().activeStepIndex).toBe(0);

    // Finish Slot 8 and Slot 9 cleanly
    runMissionHeadlessly(director, store, 'm5_breaking_cordon');
    const m6Res = runMissionHeadlessly(director, store, 'm6_grand_march');

    expect(store.getState().completedSlots).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(store.getState().branchChoices).toEqual({ 2: 'suffragist', 4: 'suffragette', 6: 'suffragist' });
    expect(store.getState().arrestCount).toBe(1);
    expect(m6Res.newspaper?.variant).toBe('finale');
  });
});

describe('MissionDirector — Anti-Exploit & Precision Regressions', () => {
  it('blocks M3 escape_heat arrest free-win and recovers cleanly without re-farming step rewards', () => {
    const store = new GameStore(null);
    const director = new MissionDirector(store);
    store.startMission('m3_deeds_on_skyline');
    store.setScreen('playing');

    // Unfurl all 3 skyline banners to reach step 3 (escape_heat)
    for (let i = 0; i < 3; i += 1) {
      const s = director.getActiveStep()!;
      director.update(makeCtx({ playerPos: { ...s.interactPos }, interactPressed: true }));
    }
    expect(director.getActiveStep()?.id).toBe('m3_s4_evade_bobbies');
    expect(store.getState().alertStars).toBe(2);

    const supportAfter3rdBanner = store.getState().publicSupport;
    const pressAfter3rdBanner = store.getState().pressCoverage;

    // Arrest during M3 escape_heat rewinds to step 2
    store.recordArrest();
    expect(store.getState().activeStepIndex).toBe(2);
    expect(store.getState().alertStars).toBe(0);
    const pressAfterArrest = store.getState().pressCoverage;

    // Next frame at Calton Bail House must NOT auto-complete M3
    const respawnEvts = director.update(
      makeCtx({ playerPos: { ...CITY_LAYOUT.bailHouseRespawn }, dt: 0.05 }),
    );
    expect(respawnEvts.some((e) => e.type === 'mission_complete')).toBe(false);
    expect(store.getState().activeMissionId).toBe('m3_deeds_on_skyline');
    expect(store.getState().completedMissions).not.toContain('m3_deeds_on_skyline');

    // Re-trigger step 2 (m3_s3_banner_monument): no soft-lock, re-raises 2★, does NOT re-farm deltas
    const monumentStep = director.getActiveStep()!;
    expect(monumentStep.id).toBe('m3_s3_banner_monument');
    director.update(makeCtx({ playerPos: { ...monumentStep.interactPos }, interactPressed: true }));
    expect(store.getState().activeStepIndex).toBe(3);
    expect(store.getState().alertStars).toBe(2);
    expect(store.getState().publicSupport).toBe(supportAfter3rdBanner);
    expect(store.getState().pressCoverage).toBe(pressAfterArrest);
    expect(pressAfterArrest).toBe(pressAfter3rdBanner + 5);

    // Escape Bobbies legitimately into Safe House -> completes M3 cleanly
    const escapeStep = director.getActiveStep()!;
    const finishEvts = director.update(makeCtx({ playerPos: { ...escapeStep.interactPos } }));
    expect(finishEvts.some((e) => e.type === 'mission_complete')).toBe(true);
    expect(store.getState().completedMissions).toContain('m3_deeds_on_skyline');
  });

  it('prevents Teacher Jump replay farming across all 8 missions and resets step tracking on store.resetSave()', () => {
    const allMissions: MissionId[] = [
      'm1_hot_off_press',
      'm2_suffragist',
      'm2_suffragette',
      'm3_deeds_on_skyline',
      'm4_suffragist',
      'm4_suffragette',
      'm5_breaking_cordon',
      'm6_grand_march',
    ];

    for (const missionId of allMissions) {
      const store = new GameStore(null);
      const director = new MissionDirector(store);

      const first = runMissionHeadlessly(director, store, missionId);
      expect(first.newspaper).not.toBeNull();
      const afterFirst = {
        support: store.getState().publicSupport,
        press: store.getState().pressCoverage,
        marchers: store.getState().marchersRecruited,
      };

      // Replay the already-completed mission via Teacher Jump
      const replay = runMissionHeadlessly(director, store, missionId);
      expect(replay.newspaper).not.toBeNull();
      expect(store.getState().publicSupport, `${missionId} farmed Support`).toBe(afterFirst.support);
      expect(store.getState().pressCoverage, `${missionId} farmed Press`).toBe(afterFirst.press);
      expect(store.getState().marchersRecruited, `${missionId} farmed Marchers`).toBe(
        afterFirst.marchers,
      );
    }

    // Verify store.resetSave() clears awarded step history for a fresh campaign
    const store = new GameStore(null);
    const director = new MissionDirector(store);
    runMissionHeadlessly(director, store, 'm1_hot_off_press');
    const firstSupport = store.getState().publicSupport;
    expect(firstSupport).toBeGreaterThan(0);

    store.resetSave();
    runMissionHeadlessly(director, store, 'm1_hot_off_press');
    expect(store.getState().publicSupport).toBe(firstSupport);
  });

  it('prevents arrest-rewind step delta farming on M2B megaphone step', () => {
    const store = new GameStore(null);
    const director = new MissionDirector(store);
    store.startMission('m2_suffragette');
    store.setScreen('playing');

    // Complete steps 0, 1, 2
    for (let i = 0; i < 3; i += 1) {
      const s = director.getActiveStep()!;
      director.update(
        makeCtx({
          playerPos: { ...s.interactPos },
          activeVehicleKind: s.requiredVehicle ?? 'motorcar',
          interactPressed: s.kind === 'interact_point',
        }),
      );
    }
    const supportAfter1st = store.getState().publicSupport;
    const pressAfter1st = store.getState().pressCoverage;

    // Arrest rewinds to step 2 (m2b_s3_megaphone) and adds +5 Press
    store.recordArrest();
    expect(store.getState().activeStepIndex).toBe(2);
    const pressAfterArrest = store.getState().pressCoverage;
    expect(pressAfterArrest).toBe(pressAfter1st + 5);

    // Re-completing step 2 must NOT re-award m2b_s3_megaphone deltas (+2 Support, +8 Press)
    const megaphoneStep = director.getActiveStep()!;
    director.update(makeCtx({ playerPos: { ...megaphoneStep.interactPos }, interactPressed: true }));
    expect(store.getState().activeStepIndex).toBe(3);
    expect(store.getState().alertStars).toBe(2);
    expect(store.getState().publicSupport).toBe(supportAfter1st);
    expect(store.getState().pressCoverage).toBe(pressAfterArrest);
  });

  it('retains M5 Silk Banner 2★ alert on the next frame while standing at the pickup point', () => {
    const store = new GameStore(null);
    const director = new MissionDirector(store);
    store.startMission('m5_breaking_cordon');
    store.setScreen('playing');

    const pickupStep = director.getActiveStep()!;
    expect(pickupStep.id).toBe('m5_s1_collect_banner');

    director.update(makeCtx({ playerPos: { ...pickupStep.interactPos }, interactPressed: true, dt: 0.016 }));
    expect(store.getState().alertStars).toBe(2);
    expect(store.getState().inSafeHouse).toBe(false);

    // Next frame at the exact same pickup position must preserve 2★
    director.update(makeCtx({ playerPos: { ...pickupStep.interactPos }, interactPressed: false, dt: 0.016 }));
    expect(store.getState().alertStars).toBe(2);
    expect(store.getState().inSafeHouse).toBe(false);
  });

  it('clears 5★ tram alert at exact t = 6.0s (120 x 0.05s ticks) without IEEE-754 drift', () => {
    const store = new GameStore(null);
    const director = new MissionDirector(store);
    store.setScreen('playing');
    store.setAlertStars(5);

    for (let i = 0; i < 119; i += 1) {
      director.update(
        makeCtx({ playerPos: { x: 0, z: 0 }, activeVehicleKind: 'tram', bobbyHasLOS: false, dt: 0.05 }),
      );
    }
    expect(store.getState().alertStars).toBe(5);

    const clearEvts = director.update(
      makeCtx({ playerPos: { x: 0, z: 0 }, activeVehicleKind: 'tram', bobbyHasLOS: false, dt: 0.05 }),
    );
    expect(store.getState().alertStars).toBe(0);
    expect(clearEvts.some((e) => e.type === 'alert_cleared')).toBe(true);
  });

  it('uses "VOTES FOR WOMEN!" motto for Suffragist soapbox chants and "DEEDS NOT WORDS!" for Suffragette railings chants', () => {
    const storeA = new GameStore(null);
    const dirA = new MissionDirector(storeA);
    storeA.startMission('m2_suffragist');
    storeA.setScreen('playing');
    storeA.advanceStep(); // 1
    storeA.advanceStep(); // 2 (m2a_s3_soapbox_speech)
    const soapbox = dirA.getActiveStep()!;
    const evtsA = dirA.update(makeCtx({ playerPos: { ...soapbox.interactPos }, chantPressed: true }));
    expect(evtsA.some((e) => e.toast?.includes('VOTES FOR WOMEN!'))).toBe(true);

    const storeB = new GameStore(null);
    const dirB = new MissionDirector(storeB);
    storeB.startMission('m4_suffragette');
    storeB.setScreen('playing');
    for (let i = 0; i < 4; i += 1) storeB.advanceStep();
    const railings = dirB.getActiveStep()!;
    const evtsB = dirB.update(makeCtx({ playerPos: { ...railings.interactPos }, chantPressed: true }));
    expect(evtsB.some((e) => e.toast?.includes('DEEDS NOT WORDS!'))).toBe(true);
  });
});
