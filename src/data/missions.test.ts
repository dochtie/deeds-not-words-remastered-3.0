import { describe, expect, it } from 'vitest';
import type { DistrictId, MissionDef, MissionId, MissionSlot } from '../types/game';
import { CITY_LAYOUT, WORLD_PLAYABLE_LIMIT, getDistrictAt, isPointInSolidBuilding } from '../world/cityData';
import {
  M3_BANNER_STEP_IDS,
  MINISTRY_WINDOWS,
  MISSIONS,
  MISSION_MAP,
  getAlternateBranch,
  getMissionById,
  getMissionsForSlot,
} from './missions';
import { POSTCARDS, POSTCARD_MAP, getPostcardById, getPostcardsByDistrict } from './postcards';

const BANNED_CONTENT_REGEX =
  /\b(gun|guns|pistol|rifle|knife|knives|blood|bleed|bleeding|kill|killed|killing|murder|shoot|shot|bomb|bombs|arson|firebomb|paraffin|burn|burning|flames|acid|smash|smashed|smashing|weapon|weapons|hijack|carjack|steal|stolen|wasted|force-fed|force-feeding|trampled|crushed|injury|injuries|wound|wounded)\b/i;

function missionTotals(mission: MissionDef): { support: number; press: number } {
  let support = mission.rewardSupport;
  let press = mission.rewardPress;
  for (const step of mission.steps) {
    support += step.supportDelta ?? 0;
    press += step.pressDelta ?? 0;
  }
  return { support, press };
}

function sumCampaign(ids: MissionId[]): { support: number; press: number } {
  return ids.reduce(
    (acc, id) => {
      const t = missionTotals(getMissionById(id));
      return { support: acc.support + t.support, press: acc.press + t.press };
    },
    { support: 0, press: 0 },
  );
}

describe('missions — Graph Integrity, Branches & Dual-Meter Budget', () => {
  it('defines 12 unique missions across slots 1..9 with matching beacon colours and branch helpers', () => {
    expect(MISSIONS).toHaveLength(12);
    expect(Object.keys(MISSION_MAP)).toHaveLength(12);
    expect(MINISTRY_WINDOWS).toHaveLength(6);

    const missionIds = new Set<string>();
    const newspaperKeys = new Set<string>();
    const stepIds = new Set<string>();

    for (const m of MISSIONS) {
      expect(missionIds.has(m.id)).toBe(false);
      missionIds.add(m.id);
      expect(newspaperKeys.has(m.newspaperKey)).toBe(false);
      newspaperKeys.add(m.newspaperKey);
      expect(getMissionById(m.id)).toBe(m);

      for (const s of m.steps) {
        expect(stepIds.has(s.id)).toBe(false);
        stepIds.add(s.id);
      }
    }

    // Main/Joint slots: 1, 3, 5, 7, 8, 9 -> 1 mission each, gold beacons
    for (const slot of [1, 3, 5, 7, 8, 9] as MissionSlot[]) {
      const slotMissions = getMissionsForSlot(slot);
      expect(slotMissions).toHaveLength(1);
      expect(slotMissions[0].path).toBe('joint');
      expect(getAlternateBranch(slotMissions[0].id)).toBeNull();
      for (const s of slotMissions[0].steps) {
        expect(s.beaconColor).toBe('gold');
      }
    }

    // Branch slots: 2, 4, 6 -> 1 suffragist (green) + 1 suffragette (purple)
    for (const slot of [2, 4, 6] as MissionSlot[]) {
      const slotMissions = getMissionsForSlot(slot);
      expect(slotMissions).toHaveLength(2);
      const suffragist = slotMissions.find((m) => m.path === 'suffragist');
      const suffragette = slotMissions.find((m) => m.path === 'suffragette');
      expect(suffragist).toBeDefined();
      expect(suffragette).toBeDefined();
      expect(getAlternateBranch(suffragist!.id)?.id).toBe(suffragette!.id);
      expect(getAlternateBranch(suffragette!.id)?.id).toBe(suffragist!.id);

      for (const s of suffragist!.steps) expect(s.beaconColor).toBe('green');
      for (const s of suffragette!.steps) expect(s.beaconColor).toBe('purple');
    }

    // All 6 empty Ministry windows sit cleanly outside building AABBs inside their declared districts
    for (const mw of MINISTRY_WINDOWS) {
      expect(isPointInSolidBuilding(mw.interactPos.x, mw.interactPos.z, 1.5, 0)).toBe(false);
      expect(getDistrictAt(mw.interactPos.x, mw.interactPos.z)).toBe(mw.district);
    }
  });

  it('implements the exact step structure for all 12 missions (incl. M3 elevated visualPos & Slots 5-7)', () => {
    const m1 = getMissionById('m1_hot_off_press');
    expect(m1.steps).toHaveLength(4);
    expect(m1.steps[0].kind).toBe('enter_vehicle');
    expect(m1.steps[0].requiredVehicle).toBe('bicycle');
    expect(m1.steps[1].kind).toBe('interact_point');
    expect(m1.steps[2].kind).toBe('rally_citizens');
    expect(m1.steps[2].requiredCount).toBe(8);
    expect(m1.steps[3].kind).toBe('reach_location');

    const m2a = getMissionById('m2_suffragist');
    expect(m2a.steps[0].kind).toBe('rally_citizens');
    expect(m2a.steps[0].requiredCount).toBe(10);
    expect(m2a.steps[2].kind).toBe('chant_challenge');

    const m2b = getMissionById('m2_suffragette');
    expect(m2b.steps[0].kind).toBe('enter_vehicle');
    expect(m2b.steps[0].requiredVehicle).toBe('motorcar');
    expect(m2b.steps[2].kind).toBe('interact_point');
    expect(m2b.steps[2].alertOnComplete).toBe(2);
    expect(m2b.steps[3].kind).toBe('escape_heat');

    const m3 = getMissionById('m3_deeds_on_skyline');
    expect(m3.steps).toHaveLength(4);
    expect(M3_BANNER_STEP_IDS).toHaveLength(3);
    for (let i = 0; i < 3; i += 1) {
      expect(m3.steps[i].id).toBe(M3_BANNER_STEP_IDS[i]);
      expect(m3.steps[i].kind).toBe('interact_point');
      expect(m3.steps[i].visualPos).toBeDefined();
      expect(m3.steps[i].visualPos!.y).toBeGreaterThanOrEqual(8);
    }
    expect(m3.steps[3].kind).toBe('escape_heat');

    const m4a = getMissionById('m4_suffragist');
    expect(m4a.steps[0].kind).toBe('enter_vehicle');
    expect(m4a.steps[0].requiredVehicle).toBe('motorcar');
    expect(m4a.steps.slice(1).every((s) => s.kind === 'interact_point')).toBe(true);
    expect(m4a.steps.slice(1)).toHaveLength(4);

    const m4b = getMissionById('m4_suffragette');
    expect(m4b.steps.slice(0, 4).every((s) => s.kind === 'interact_point')).toBe(true);
    expect(m4b.steps[4].kind).toBe('chant_challenge');
    expect(m4b.steps[4].alertOnComplete).toBe(4);

    const m5Census = getMissionById('m5_census_boycott');
    expect(m5Census.atmosphere).toBe('twilight');
    expect(m5Census.steps).toHaveLength(5);

    const m6a = getMissionById('m6_chalk_boycott');
    expect(m6a.steps.slice(0, 4).every((s) => s.chalkAction === true)).toBe(true);

    const m6b = getMissionById('m6_broken_pane');
    expect(m6b.steps.slice(0, 4).every((s) => Boolean(s.windowTargetId))).toBe(true);
    expect(m6b.steps[4].kind).toBe('escape_heat');

    const m7Press = getMissionById('m7_underground_press');
    expect(m7Press.steps[0].requiredVehicle).toBe('delivery_van');
    expect(m7Press.steps[2].requiresTimingBar).toBe(true);
    expect(m7Press.steps[4].leafletAction).toBe(true);

    const m8 = getMissionById('m5_breaking_cordon');
    expect(m8.steps[0].kind).toBe('interact_point');
    expect(m8.steps[1].kind).toBe('reach_location');

    const m9 = getMissionById('m6_grand_march');
    expect(m9.steps[0].kind).toBe('interact_point');
    expect(m9.steps.slice(1, 4).every((s) => s.kind === 'grand_march_checkpoint')).toBe(true);
    expect(m9.steps[4].kind).toBe('interact_point');
  });

  it('maintains classroom-balanced meters (with explicit 1912 Broken Pane trade-off) and reachable Suffragist/Balanced/Suffragette profiles', () => {
    for (const m of MISSIONS) {
      expect(m.rewardSupport).toBeGreaterThanOrEqual(0);
      expect(m.rewardPress).toBeGreaterThanOrEqual(0);
      for (const s of m.steps) {
        if (s.windowTargetId) {
          // 1912 Argument of the Broken Pane explicitly teaches Press vs Support trade-off
          expect(s.supportDelta).toBe(-2);
          expect(s.pressDelta).toBeGreaterThan(0);
        } else {
          expect(s.supportDelta ?? 0).toBeGreaterThanOrEqual(0);
          expect(s.pressDelta ?? 0).toBeGreaterThanOrEqual(0);
        }
      }
    }

    const m2aTotals = missionTotals(getMissionById('m2_suffragist'));
    const m4aTotals = missionTotals(getMissionById('m4_suffragist'));
    const m6aTotals = missionTotals(getMissionById('m6_chalk_boycott'));
    const m2bTotals = missionTotals(getMissionById('m2_suffragette'));
    const m4bTotals = missionTotals(getMissionById('m4_suffragette'));
    const m6bTotals = missionTotals(getMissionById('m6_broken_pane'));
    expect(m2aTotals.support).toBeGreaterThan(m2aTotals.press);
    expect(m4aTotals.support).toBeGreaterThan(m4aTotals.press);
    expect(m6aTotals.support).toBeGreaterThan(m6aTotals.press);
    expect(m2bTotals.press).toBeGreaterThan(m2bTotals.support);
    expect(m4bTotals.press).toBeGreaterThan(m4bTotals.support);
    expect(m6bTotals.press).toBeGreaterThan(m6bTotals.support);

    const pureSuffragist = sumCampaign([
      'm1_hot_off_press',
      'm2_suffragist',
      'm3_deeds_on_skyline',
      'm4_suffragist',
      'm5_census_boycott',
      'm6_chalk_boycott',
      'm7_underground_press',
      'm5_breaking_cordon',
      'm6_grand_march',
    ]);
    expect(pureSuffragist.support - pureSuffragist.press).toBeGreaterThanOrEqual(15);

    const pureSuffragette = sumCampaign([
      'm1_hot_off_press',
      'm2_suffragette',
      'm3_deeds_on_skyline',
      'm4_suffragette',
      'm5_census_boycott',
      'm6_broken_pane',
      'm7_underground_press',
      'm5_breaking_cordon',
      'm6_grand_march',
    ]);
    expect(pureSuffragette.support - pureSuffragette.press).toBeLessThanOrEqual(-15);

    const balancedA = sumCampaign([
      'm1_hot_off_press',
      'm2_suffragist',
      'm3_deeds_on_skyline',
      'm4_suffragette',
      'm5_census_boycott',
      'm6_chalk_boycott',
      'm7_underground_press',
      'm5_breaking_cordon',
      'm6_grand_march',
    ]);
    expect(Math.abs(balancedA.support - balancedA.press)).toBeLessThan(35);

    const balancedB = sumCampaign([
      'm1_hot_off_press',
      'm2_suffragette',
      'm3_deeds_on_skyline',
      'm4_suffragist',
      'm5_census_boycott',
      'm6_chalk_boycott',
      'm7_underground_press',
      'm5_breaking_cordon',
      'm6_grand_march',
    ]);
    expect(Math.abs(balancedB.support - balancedB.press)).toBeLessThan(35);
  });

  it('places every mission startPos and step interactPos inside playable limits, >= 1.5m clear of buildings, and in the declared district', () => {
    for (const m of MISSIONS) {
      expect(Math.abs(m.startPos.x)).toBeLessThanOrEqual(WORLD_PLAYABLE_LIMIT);
      expect(Math.abs(m.startPos.z)).toBeLessThanOrEqual(WORLD_PLAYABLE_LIMIT);
      expect(
        isPointInSolidBuilding(m.startPos.x, m.startPos.z, 1.5, 0),
        `Mission ${m.id} startPos overlaps building`,
      ).toBe(false);

      for (const s of m.steps) {
        expect(Math.abs(s.interactPos.x)).toBeLessThanOrEqual(WORLD_PLAYABLE_LIMIT);
        expect(Math.abs(s.interactPos.z)).toBeLessThanOrEqual(WORLD_PLAYABLE_LIMIT);
        expect(
          isPointInSolidBuilding(s.interactPos.x, s.interactPos.z, 1.5, 0),
          `Step ${s.id} interactPos overlaps building`,
        ).toBe(false);
        expect(
          getDistrictAt(s.interactPos.x, s.interactPos.z),
          `Step ${s.id} district mismatch`,
        ).toBe(s.district);
        expect(s.radius).toBeGreaterThanOrEqual(4);
      }
    }
  });

  it('keeps every alert-escalating step strictly outside all Safe House radii (dist > radius + 2m)', () => {
    for (const m of MISSIONS) {
      for (const s of m.steps) {
        if ((s.alertOnComplete ?? 0) <= 0) continue;
        for (const sh of CITY_LAYOUT.safeHouses) {
          const dist = Math.hypot(
            s.interactPos.x - sh.entryPos.x,
            s.interactPos.z - sh.entryPos.z,
          );
          expect(
            dist,
            `Step ${s.id} (alertOnComplete=${s.alertOnComplete}) is only ${dist.toFixed(2)}m from Safe House ${sh.id} (radius=${sh.radius}m)`,
          ).toBeGreaterThan(sh.radius + 2);
        }
      }
    }
  });
});

describe('postcards — 12 Verified Scottish & UK Suffrage History Postcards', () => {
  it('contains 12 sequentially numbered postcards, 2 per district, with split 1918 & 1928 Acts', () => {
    expect(POSTCARDS).toHaveLength(12);
    expect(Object.keys(POSTCARD_MAP)).toHaveLength(12);

    const ids = new Set<string>();
    POSTCARDS.forEach((p, idx) => {
      expect(p.number).toBe(idx + 1);
      expect(ids.has(p.id)).toBe(false);
      ids.add(p.id);
      expect(getPostcardById(p.id)).toBe(p);
    });

    const districts: DistrictId[] = [
      'princes_parade',
      'fleet_press',
      'wspu_hq',
      'market_square',
      'royal_mile',
      'parliament_square',
    ];
    for (const d of districts) {
      const cards = getPostcardsByDistrict(d);
      expect(cards).toHaveLength(2);
      const sep = Math.hypot(
        cards[0].position.x - cards[1].position.x,
        cards[0].position.z - cards[1].position.z,
      );
      expect(sep).toBeGreaterThanOrEqual(40);
    }

    // A02 split verification
    expect(POSTCARDS[10].id).toBe('pc_act_1918');
    expect(POSTCARDS[10].year).toBe('6 February 1918');
    expect(POSTCARDS[11].id).toBe('pc_act_1928');
    expect(POSTCARDS[11].year).toBe('2 July 1928');
  });

  it('guarantees >= 1.5m spatial clearance, matching districts, and P7-appropriate reading level', () => {
    for (const p of POSTCARDS) {
      expect(Math.abs(p.position.x)).toBeLessThanOrEqual(WORLD_PLAYABLE_LIMIT);
      expect(Math.abs(p.position.z)).toBeLessThanOrEqual(WORLD_PLAYABLE_LIMIT);
      expect(isPointInSolidBuilding(p.position.x, p.position.z, 1.5, 0)).toBe(false);
      expect(getDistrictAt(p.position.x, p.position.z)).toBe(p.district);

      const words = p.summary.trim().split(/\s+/).length;
      expect(words).toBeGreaterThanOrEqual(35);
      expect(words).toBeLessThanOrEqual(55);
      expect(p.quote.trim().length).toBeGreaterThanOrEqual(15);
      expect(p.attribution.trim().length).toBeGreaterThan(0);
      expect(p.year.trim().length).toBeGreaterThan(0);
    }
  });

  it('enforces the Strict Non-Violence & P7 Safeguarding Content Guard across all missions and postcards', () => {
    for (const m of MISSIONS) {
      const texts = [m.title, m.subtitle, m.giverName, m.historicalNote, ...m.briefingLines, ...m.steps.map((s) => s.instruction)];
      for (const text of texts) {
        expect(BANNED_CONTENT_REGEX.test(text), `Banned term in mission ${m.id}: ${text}`).toBe(false);
      }
    }
    for (const p of POSTCARDS) {
      const texts = [p.title, p.year, p.summary, p.quote, p.attribution];
      for (const text of texts) {
        expect(BANNED_CONTENT_REGEX.test(text), `Banned term in postcard ${p.id}: ${text}`).toBe(false);
      }
    }
  });
});
