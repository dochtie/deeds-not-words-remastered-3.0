import { describe, expect, it } from 'vitest';
import type { AlertStars } from '../types/game';
import {
  ARREST_PRESS_BONUS,
  GameStore,
  HEAT_COOLDOWN_DURATION_SEC,
  SAVE_STORAGE_KEY,
  type StorageLike,
} from './store';

function createMemoryStorage(): StorageLike & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
    removeItem: (k: string) => {
      map.delete(k);
    },
  };
}

function createThrowingStorage(): StorageLike {
  return {
    getItem: () => {
      throw new Error('SecurityError');
    },
    setItem: () => {
      throw new Error('QuotaExceededError');
    },
    removeItem: () => {
      throw new Error('SecurityError');
    },
  };
}

describe('GameStore — Defaults, Clamping & Numeric Guards', () => {
  it('initializes clean defaults with zero active mission, zero alert, and hasExistingSave() === false', () => {
    const store = new GameStore(null);
    const s = store.getState();

    expect(s.version).toBe(1);
    expect(s.screen).toBe('title');
    expect(s.publicSupport).toBe(0);
    expect(s.pressCoverage).toBe(0);
    expect(s.alertStars).toBe(0);
    expect(s.heatCooldownSec).toBe(0);
    expect(s.arrestCount).toBe(0);
    expect(s.marchersRecruited).toBe(0);
    expect(s.completedMissions).toEqual([]);
    expect(s.completedSlots).toEqual([]);
    expect(s.collectedPostcards).toEqual([]);
    expect(s.activeMissionId).toBeNull();
    expect(store.hasExistingSave()).toBe(false);
  });

  it('clamps meters, alertStars, heatCooldownSec, and marchersRecruited and guards NaN/Infinity', () => {
    const store = new GameStore(null);

    store.adjustMeters(150, 120);
    expect(store.getState().publicSupport).toBe(100);
    expect(store.getState().pressCoverage).toBe(100);

    store.adjustMeters(-200, -50);
    expect(store.getState().publicSupport).toBe(0);
    expect(store.getState().pressCoverage).toBe(50);

    store.adjustMeters(25, 10);
    store.adjustMeters(Number.NaN, Number.POSITIVE_INFINITY);
    store.adjustMeters(Number.NEGATIVE_INFINITY, Number.NaN);
    expect(store.getState().publicSupport).toBe(25);
    expect(store.getState().pressCoverage).toBe(60);

    store.setAlertStars(-1 as AlertStars);
    expect(store.getState().alertStars).toBe(0);
    store.setAlertStars(9 as AlertStars);
    expect(store.getState().alertStars).toBe(5);
    store.setAlertStars(2.6 as AlertStars);
    expect(store.getState().alertStars).toBe(3);
    store.setHeatCooldown(7.25);
    expect(store.getState().heatCooldownSec).toBe(7.25);
    store.setHeatCooldown(99);
    expect(store.getState().heatCooldownSec).toBe(HEAT_COOLDOWN_DURATION_SEC);
    store.setHeatCooldown(-3);
    expect(store.getState().heatCooldownSec).toBe(0);
    store.setHeatCooldown(5);
    store.setAlertStars(Number.NaN as AlertStars);
    expect(store.getState().alertStars).toBe(0);
    expect(store.getState().heatCooldownSec).toBe(0);

    store.addMarchersRecruited(12);
    store.addMarchersRecruited(Number.NaN);
    store.addMarchersRecruited(Number.POSITIVE_INFINITY);
    expect(store.getState().marchersRecruited).toBe(12);
    store.addMarchersRecruited(-100);
    expect(store.getState().marchersRecruited).toBe(0);
  });
});

describe('GameStore — Exact A04 Campaign Profile Matrix', () => {
  it('computes suffragist, balanced, and suffragette profiles across all threshold boundaries', () => {
    const checkProfile = (
      support: number,
      press: number,
      branches: Partial<Record<2 | 4, 'suffragist' | 'suffragette'>> = {},
    ) => {
      const storage = createMemoryStorage();
      storage.setItem(
        SAVE_STORAGE_KEY,
        JSON.stringify({
          version: 1,
          publicSupport: support,
          pressCoverage: press,
          branchChoices: branches,
        }),
      );
      return new GameStore(storage).getCampaignProfile();
    };

    // Pure diff thresholds
    expect(checkProfile(45, 30)).toBe('suffragist'); // diff = +15
    expect(checkProfile(44, 30)).toBe('balanced'); // diff = +14
    expect(checkProfile(30, 45)).toBe('suffragette'); // diff = -15
    expect(checkProfile(30, 44)).toBe('balanced'); // diff = -14
    expect(checkProfile(50, 50)).toBe('balanced'); // diff = 0

    // Dual Suffragist branch tie-breaker
    expect(checkProfile(51, 50, { 2: 'suffragist', 4: 'suffragist' })).toBe('suffragist');
    expect(checkProfile(50, 50, { 2: 'suffragist', 4: 'suffragist' })).toBe('balanced');
    expect(checkProfile(49, 50, { 2: 'suffragist', 4: 'suffragist' })).toBe('balanced');

    // Dual Suffragette branch tie-breaker
    expect(checkProfile(49, 50, { 2: 'suffragette', 4: 'suffragette' })).toBe('suffragette');
    expect(checkProfile(50, 50, { 2: 'suffragette', 4: 'suffragette' })).toBe('balanced');
    expect(checkProfile(51, 50, { 2: 'suffragette', 4: 'suffragette' })).toBe('balanced');

    // Split branches require +/-15 diff
    expect(checkProfile(60, 50, { 2: 'suffragist', 4: 'suffragette' })).toBe('balanced');
    expect(checkProfile(65, 50, { 2: 'suffragist', 4: 'suffragette' })).toBe('suffragist');
    expect(checkProfile(50, 65, { 2: 'suffragist', 4: 'suffragette' })).toBe('suffragette');
  });
});

describe('GameStore — Save/Load Persistence, Reload Reset & Corruption Resilience', () => {
  it('round-trips full persisted state, resets alertStars/screen on reload, and restores M3 skyline banners', () => {
    const storage = createMemoryStorage();
    const store1 = new GameStore(storage);

    store1.setCustomization({ sashColor: 'scottish_tartan', outfitStyle: 'tweed_cap' });
    store1.adjustMeters(30, 20);
    store1.collectPostcard('pc_gude_cause_1909');
    store1.addMarchersRecruited(15);
    store1.setAccessibility({ dyslexiaMode: true, noArrestMode: true });
    store1.startMission('m3_deeds_on_skyline');
    store1.completeActiveMission();
    store1.setAlertStars(5);
    store1.setHeatCooldown(9);
    store1.setScreen('playing');

    // Simulate tampered runtime fields in storage to verify reload reset invariant
    const rawObj = JSON.parse(storage.getItem(SAVE_STORAGE_KEY)!);
    rawObj.alertStars = 5;
    rawObj.heatCooldownSec = 9;
    rawObj.screen = 'playing';
    rawObj.activeMissionId = 'm5_breaking_cordon';
    storage.setItem(SAVE_STORAGE_KEY, JSON.stringify(rawObj));

    const store2 = new GameStore(storage);
    const s2 = store2.getState();
    expect(store2.hasExistingSave()).toBe(true);
    expect(s2.customization).toEqual({ sashColor: 'scottish_tartan', outfitStyle: 'tweed_cap' });
    expect(s2.publicSupport).toBe(34); // 30 + M3 rewardSupport (4)
    expect(s2.pressCoverage).toBe(26); // 20 + M3 rewardPress (6)
    expect(s2.collectedPostcards).toEqual(['pc_gude_cause_1909']);
    expect(s2.marchersRecruited).toBe(15);
    expect(s2.accessibility.dyslexiaMode).toBe(true);
    expect(s2.accessibility.noArrestMode).toBe(true);
    expect(s2.completedMissions).toEqual(['m3_deeds_on_skyline']);
    expect(s2.completedSlots).toEqual([3]);
    expect(s2.bannerUnfurledIds).toHaveLength(3);

    // Reload invariants
    expect(s2.alertStars).toBe(0);
    expect(s2.heatCooldownSec).toBe(0);
    expect(s2.screen).toBe('title');
    expect(s2.activeMissionId).toBeNull();

    // resetSave clears storage and restores defaults
    store2.resetSave();
    expect(storage.getItem(SAVE_STORAGE_KEY)).toBeNull();
    expect(store2.hasExistingSave()).toBe(false);
    expect(store2.getState().publicSupport).toBe(0);
    expect(store2.getState().completedMissions).toEqual([]);
  });

  it('handles corrupt JSON, wrong schema version, dirty v1 values, and throwing storage gracefully', () => {
    for (const bad of ['{not-json', 'null', '[]', '123', JSON.stringify({ version: 2, publicSupport: 90 })]) {
      const storage = createMemoryStorage();
      storage.setItem(SAVE_STORAGE_KEY, bad);
      const store = new GameStore(storage);
      expect(store.hasExistingSave()).toBe(false);
      expect(store.getState().publicSupport).toBe(0);
    }

    // Dirty v1 object gets sanitized cleanly
    const dirtyStorage = createMemoryStorage();
    dirtyStorage.setItem(
      SAVE_STORAGE_KEY,
      JSON.stringify({
        version: 1,
        customization: { sashColor: 'invalid_sash', outfitStyle: 'invalid_outfit' },
        publicSupport: 999,
        pressCoverage: -40,
        completedMissions: ['m2_suffragist', 'm2_suffragist', 'not_a_mission'],
        completedSlots: [99],
        collectedPostcards: ['pc_act_1918', 'pc_act_1918', 'fake_card'],
        arrestCount: -5,
        marchersRecruited: 12.9,
        accessibility: { dyslexiaMode: 'yes', touchControls: 'bogus', muted: true },
      }),
    );
    const sanitized = new GameStore(dirtyStorage).getState();
    expect(sanitized.customization).toEqual({ sashColor: 'wspu_tricolour', outfitStyle: 'coat_hat' });
    expect(sanitized.publicSupport).toBe(100);
    expect(sanitized.pressCoverage).toBe(0);
    expect(sanitized.completedMissions).toEqual(['m2_suffragist']);
    expect(sanitized.completedSlots).toEqual([2]);
    expect(sanitized.branchChoices[2]).toBe('suffragist');
    expect(sanitized.collectedPostcards).toEqual(['pc_act_1918']);
    expect(sanitized.arrestCount).toBe(0);
    expect(sanitized.marchersRecruited).toBe(12);
    expect(sanitized.accessibility.dyslexiaMode).toBe(false);
    expect(sanitized.accessibility.touchControls).toBe('auto');
    expect(sanitized.accessibility.muted).toBe(true);

    // Throwing storage never crashes
    const blocked = new GameStore(createThrowingStorage());
    expect(() => {
      blocked.adjustMeters(10, 10);
      blocked.collectPostcard('pc_act_1918');
      blocked.recordArrest();
      blocked.resetSave();
    }).not.toThrow();
  });
});

describe('GameStore — Arrest/Bail, Postcards, Radio, Vehicles & Subscriptions', () => {
  it('handles recordArrest() with +5 press, 0★ reset, progress preservation, and M5/M2B anti-exploit rewind', () => {
    const store = new GameStore(null);
    store.collectPostcard('pc_act_1928');
    store.startMission('m1_hot_off_press');
    store.completeActiveMission();

    // Mid-M5 arrest rewinds to step 0
    store.startMission('m5_breaking_cordon');
    store.advanceStep();
    store.setAlertStars(3);
    store.setHeatCooldown(8);

    const pressBefore = store.getState().pressCoverage;
    const arrestPaper = store.recordArrest();

    expect(arrestPaper.variant).toBe('arrest');
    expect(store.getState().arrestCount).toBe(1);
    expect(store.getState().pressCoverage).toBe(pressBefore + ARREST_PRESS_BONUS);
    expect(store.getState().alertStars).toBe(0);
    expect(store.getState().heatCooldownSec).toBe(0);
    expect(store.getState().activeMissionId).toBe('m5_breaking_cordon');
    expect(store.getState().activeStepIndex).toBe(0);
    expect(store.getState().completedMissions).toEqual(['m1_hot_off_press']);
    expect(store.getState().collectedPostcards).toEqual(['pc_act_1928']);

    // Mid-M2B escape_heat rewinds by 1 step
    store.startMission('m2_suffragette');
    store.advanceStep(); // 1
    store.advanceStep(); // 2
    store.advanceStep(); // 3 (escape_heat)
    store.setAlertStars(2);
    store.recordArrest();
    expect(store.getState().activeStepIndex).toBe(2);

    // Mid-M4B chant_challenge keeps step index and resets stepProgress
    store.startMission('m4_suffragette');
    store.advanceStep(); // 1
    store.advanceStep(); // 2
    store.advanceStep(); // 3
    store.advanceStep(); // 4 (chant_challenge)
    store.setStepProgress(4);
    store.recordArrest();
    expect(store.getState().activeStepIndex).toBe(4);
    expect(store.getState().stepProgress).toBe(0);
  });

  it('deduplicates postcards, cycles radio, couples active vehicle fields, supports safe mid-dispatch unsubscribe, and guards replay reward farming', () => {
    const store = new GameStore(null);

    expect(store.collectPostcard('pc_gude_cause_1909')).toBe(true);
    expect(store.collectPostcard('pc_gude_cause_1909')).toBe(false);
    expect(store.collectPostcard('unknown_card')).toBe(false);

    expect(store.getState().radioStation).toBe('march_of_women');
    expect(store.cycleRadio()).toBe('edwardian_ragtime');
    expect(store.cycleRadio()).toBe('city_ambience');
    expect(store.cycleRadio()).toBe('off');
    expect(store.cycleRadio()).toBe('march_of_women');

    store.setActiveVehicle('veh_bike_bookshop', 'bicycle');
    expect(store.getState().activeVehicleKind).toBe('bicycle');
    store.setActiveVehicle(null, 'bicycle');
    expect(store.getState().activeVehicleId).toBeNull();
    expect(store.getState().activeVehicleKind).toBeNull();

    let countA = 0;
    let countB = 0;
    let unsubA: (() => void) | null = null;
    unsubA = store.subscribe(() => {
      countA += 1;
      unsubA?.();
    });
    const unsubB = store.subscribe(() => {
      countB += 1;
    });
    store.setScreen('playing');
    store.setScreen('pause');
    expect(countA).toBe(1);
    expect(countB).toBe(2);
    unsubB();

    // completeActiveMission throws if none active
    expect(() => store.completeActiveMission()).toThrow();

    // Replay deduplication: completing M1 twice does not double-award reward meters
    store.startMission('m1_hot_off_press');
    store.completeActiveMission();
    const afterFirst = {
      support: store.getState().publicSupport,
      press: store.getState().pressCoverage,
    };
    store.startMission('m1_hot_off_press');
    store.completeActiveMission();
    expect(store.getState().publicSupport).toBe(afterFirst.support);
    expect(store.getState().pressCoverage).toBe(afterFirst.press);
  });

  it('deep-freezes state snapshots on init and every update so external tampering cannot corrupt internal state', () => {
    const store = new GameStore(null);

    const assertDeepFrozen = (snap: ReturnType<GameStore['getState']>) => {
      expect(Object.isFrozen(snap)).toBe(true);
      expect(Object.isFrozen(snap.customization)).toBe(true);
      expect(Object.isFrozen(snap.accessibility)).toBe(true);
      expect(Object.isFrozen(snap.branchChoices)).toBe(true);
      expect(Object.isFrozen(snap.completedMissions)).toBe(true);
      expect(Object.isFrozen(snap.completedSlots)).toBe(true);
      expect(Object.isFrozen(snap.collectedPostcards)).toBe(true);
      expect(Object.isFrozen(snap.bannerUnfurledIds)).toBe(true);
    };

    const initial = store.getState();
    assertDeepFrozen(initial);

    // Mutating a snapshot must throw in strict mode and leave internal store untouched
    expect(() => {
      (initial as unknown as { publicSupport: number }).publicSupport = 99;
    }).toThrow(TypeError);
    expect(() => {
      (initial.completedMissions as unknown as string[]).push('m6_grand_march');
    }).toThrow(TypeError);
    expect(() => {
      (initial.accessibility as unknown as { noArrestMode: boolean }).noArrestMode = true;
    }).toThrow(TypeError);
    expect(store.getState().publicSupport).toBe(0);
    expect(store.getState().completedMissions).toEqual([]);
    expect(store.getState().accessibility.noArrestMode).toBe(false);

    // After mutations, new snapshots remain deeply frozen
    store.setCustomization({ sashColor: 'scottish_tartan' });
    store.setAccessibility({ dyslexiaMode: true });
    store.collectPostcard('pc_act_1918');
    store.markBannerUnfurled('m3_s1_banner_clocktower');
    store.startMission('m2_suffragist');
    store.completeActiveMission();
    assertDeepFrozen(store.getState());
  });

  it('rewinds M3 escape_heat step (m3_s4_evade_bobbies) to step 2 on recordArrest() to block free-win exploits', () => {
    const store = new GameStore(null);
    store.startMission('m3_deeds_on_skyline');
    store.advanceStep(); // 1
    store.advanceStep(); // 2 (m3_s3_banner_monument)
    store.markBannerUnfurled('m3_s1_banner_clocktower');
    store.markBannerUnfurled('m3_s2_banner_fleet_press');
    store.markBannerUnfurled('m3_s3_banner_monument');
    store.advanceStep(); // 3 (m3_s4_evade_bobbies — escape_heat)
    store.setAlertStars(2);

    const arrestPaper = store.recordArrest();
    expect(arrestPaper.variant).toBe('arrest');
    expect(store.getState().activeMissionId).toBe('m3_deeds_on_skyline');
    expect(store.getState().activeStepIndex).toBe(2);
    expect(store.getState().alertStars).toBe(0);
    expect(store.getState().completedMissions).not.toContain('m3_deeds_on_skyline');
  });
});
