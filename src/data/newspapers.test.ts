import { describe, expect, it } from 'vitest';
import type { CampaignProfile, GameState, MissionId } from '../types/game';
import { MISSIONS } from './missions';
import { createArrestNewspaper, createMissionNewspaper } from './newspapers';

const BANNED_CONTENT_REGEX =
  /\b(gun|guns|pistol|rifle|knife|knives|blood|bleed|bleeding|kill|killed|killing|murder|shoot|shot|bomb|bombs|arson|firebomb|paraffin|burn|burning|flames|acid|smash|smashed|smashing|weapon|weapons|hijack|carjack|steal|stolen|wasted|force-fed|force-feeding|trampled|crushed|injury|injuries|wound|wounded)\b/i;

const ALLOWED_ASSETS = new Set([
  './assets/art/poster_votes.png',
  './assets/art/portrait_inglis.webp',
  './assets/art/portrait_pankhurst.webp',
  './assets/art/portrait_dunlop.webp',
  './assets/art/portrait_macleod.webp',
]);

const PROFILES: readonly CampaignProfile[] = ['suffragist', 'balanced', 'suffragette'];

function makeState(overrides: Partial<GameState> = {}): GameState {
  return {
    version: 1,
    customization: { sashColor: 'wspu_tricolour', outfitStyle: 'coat_hat' },
    publicSupport: 42,
    pressCoverage: 38,
    completedMissions: ['m1_hot_off_press'],
    completedSlots: [1],
    branchChoices: {},
    collectedPostcards: ['pc_gude_cause_1909', 'pc_elsie_inglis'],
    arrestCount: 0,
    marchersRecruited: 34,
    accessibility: {
      dyslexiaMode: false,
      readAloudEnabled: false,
      muted: false,
      touchControls: 'auto',
      noArrestMode: false,
      freeRoamMode: false,
    },
    screen: 'newspaper',
    activeMissionId: null,
    activeStepIndex: 0,
    stepProgress: 0,
    alertStars: 0,
    heatCooldownSec: 0,
    radioStation: 'march_of_women',
    activeVehicleId: null,
    activeVehicleKind: null,
    currentDistrict: 'parliament_square',
    inSafeHouse: false,
    bannerUnfurledIds: [],
    ...overrides,
  };
}

describe('newspapers — Dynamic Edwardian Front Pages', () => {
  it('generates valid issues across all 8 missions x 3 profiles and arrests x 3 profiles with strictly relative ./assets/art/ paths', () => {
    const state = makeState({ arrestCount: 1 });

    for (const mission of MISSIONS) {
      for (const profile of PROFILES) {
        const issue = createMissionNewspaper(mission.id, state, profile);
        expect(issue.variant).toBe(mission.id === 'm6_grand_march' ? 'finale' : 'mission');
        expect(issue.posterAsset).toMatch(/^\.\/assets\/art\/[a-z0-9_]+\.(png|webp)$/);
        expect(ALLOWED_ASSETS.has(issue.posterAsset)).toBe(true);
        expect(issue.posterAsset.startsWith('/')).toBe(false);
        expect(issue.posterAsset.startsWith('http')).toBe(false);
        expect(issue.supportDelta).toBe(mission.rewardSupport);
        expect(issue.pressDelta).toBe(mission.rewardPress);
        expect(issue.supportDelta).toBeGreaterThanOrEqual(0);
        expect(issue.pressDelta).toBeGreaterThanOrEqual(0);
      }
    }

    for (const profile of PROFILES) {
      const arrest = createArrestNewspaper(state, profile);
      expect(arrest.variant).toBe('arrest');
      expect(arrest.headline).toMatch(/ARRESTED/i);
      expect(arrest.headline).toMatch(/BAILED OUT/i);
      expect(arrest.supportDelta).toBe(0);
      expect(arrest.pressDelta).toBe(5);
      expect(arrest.posterAsset).toBe('./assets/art/portrait_macleod.webp');
    }
  });

  it('varies mastheads and editorial voice across all 3 campaign profiles (and headlines on M6 finale)', () => {
    const state = makeState();

    for (const mission of MISSIONS) {
      const issues = PROFILES.map((p) => createMissionNewspaper(mission.id, state, p));
      const mastheads = new Set(issues.map((i) => i.masthead));
      const editorials = new Set(issues.map((i) => `${i.headline}|${i.subheadline}|${i.body}`));
      expect(mastheads.size).toBe(3);
      expect(editorials.size).toBe(3);
    }

    const finaleHeadlines = new Set(
      PROFILES.map((p) => createMissionNewspaper('m6_grand_march', state, p).headline),
    );
    expect(finaleHeadlines.size).toBe(3);

    const arrestMastheads = new Set(PROFILES.map((p) => createArrestNewspaper(state, p).masthead));
    expect(arrestMastheads.size).toBe(3);
  });

  it('dynamically injects live stats (support, press, arrests, marchers, postcards, district)', () => {
    const lowState = makeState({
      publicSupport: 24,
      pressCoverage: 19,
      arrestCount: 0,
      marchersRecruited: 32,
      collectedPostcards: ['pc_gude_cause_1909', 'pc_elsie_inglis'],
      currentDistrict: 'market_square',
    });
    const highState = makeState({
      publicSupport: 88,
      pressCoverage: 91,
      arrestCount: 3,
      marchersRecruited: 58,
      collectedPostcards: Array.from({ length: 12 }, (_, i) => `pc_${i}`),
      currentDistrict: 'parliament_square',
    });

    const fLow = createMissionNewspaper('m6_grand_march', lowState, 'balanced');
    const fHigh = createMissionNewspaper('m6_grand_march', highState, 'balanced');
    expect(fLow.subheadline).toContain('32');
    expect(fHigh.subheadline).toContain('58');
    expect(fLow.editionNote).toContain('2/12');
    expect(fHigh.editionNote).toContain('12/12');
    expect(fLow.editionNote).toContain('0 arrests');
    expect(fHigh.editionNote).toContain('3 times');
    expect(fLow.body).toContain('24%');
    expect(fHigh.body).toContain('88%');

    const a1 = createArrestNewspaper(makeState({ arrestCount: 1, currentDistrict: 'market_square' }), 'suffragette');
    const a3 = createArrestNewspaper(makeState({ arrestCount: 3, currentDistrict: 'parliament_square' }), 'suffragette');
    expect(a1.headline).not.toBe(a3.headline);
    expect(a1.subheadline).toContain('Market Square');
    expect(a3.subheadline).toContain('Parliament Square');
    expect(a3.editionNote).toContain('Arrests: 3');
  });

  it('enforces the Strict Non-Violence Content Guard across all 27 generated newspaper combinations', () => {
    const state = makeState({ arrestCount: 2, marchersRecruited: 45 });
    const allIds: MissionId[] = MISSIONS.map((m) => m.id);

    for (const id of allIds) {
      for (const profile of PROFILES) {
        const issue = createMissionNewspaper(id, state, profile);
        const combined = [
          issue.masthead,
          issue.dateLine,
          issue.headline,
          issue.subheadline,
          issue.body,
          issue.editionNote,
        ].join(' ');
        expect(BANNED_CONTENT_REGEX.test(combined), `Banned term in ${id}/${profile}`).toBe(false);
      }
    }

    for (const profile of PROFILES) {
      const arrest = createArrestNewspaper(state, profile);
      const combined = [
        arrest.masthead,
        arrest.dateLine,
        arrest.headline,
        arrest.subheadline,
        arrest.body,
        arrest.editionNote,
      ].join(' ');
      expect(BANNED_CONTENT_REGEX.test(combined), `Banned term in arrest/${profile}`).toBe(false);
    }
  });
});
