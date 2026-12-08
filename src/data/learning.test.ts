import { describe, expect, it } from 'vitest';
import { MISSIONS } from './missions';
import { POSTCARDS } from './postcards';
import { MISSION_QUIZZES, PATH_REASONS, POSTCARD_DID_YOU_KNOW, REAL_OR_GAME } from './learning';
import { STEP_CHALLENGES } from './stepChallenges';
import { decodeProgressCode, encodeProgressCode, progressToCsv } from './progressCode';
import { UNLOCKS, findNewUnlocks, isStyleAvailable } from './unlocks';

describe('v2.2 learning content', () => {
  it('has one well-formed quiz and Real-or-Game panel for every mission', () => {
    for (const m of MISSIONS) {
      const q = MISSION_QUIZZES[m.id];
      expect(q, m.id).toBeDefined();
      expect(q.options).toHaveLength(3);
      expect(new Set(q.options).size).toBe(3);
      expect([0, 1, 2]).toContain(q.correctIndex);
      expect(q.explain.length).toBeGreaterThan(20);

      const rg = REAL_OR_GAME[m.id];
      expect(rg.real.length).toBeGreaterThan(0);
      expect(rg.game.length).toBeGreaterThan(0);
    }
  });

  it('does not always put the right answer in the same place', () => {
    const positions = new Set(Object.values(MISSION_QUIZZES).map((q) => q.correctIndex));
    expect(positions.size).toBe(3);
  });

  it('offers three reasons per path for each branch slot', () => {
    for (const slot of [2, 4, 6] as const) {
      expect(PATH_REASONS[slot].suffragist).toHaveLength(3);
      expect(PATH_REASONS[slot].suffragette).toHaveLength(3);
      expect(PATH_REASONS[slot].history.length).toBeGreaterThan(40);
    }
  });

  it('has a Did-you-know fact for every postcard', () => {
    for (const p of POSTCARDS) {
      expect(POSTCARD_DID_YOU_KNOW[p.id], p.id).toBeTruthy();
    }
  });

  it('only attaches step challenges to real mission steps', () => {
    const stepIds = new Set(MISSIONS.flatMap((m) => m.steps.map((s) => s.id)));
    for (const id of Object.keys(STEP_CHALLENGES)) {
      expect(stepIds.has(id), id).toBe(true);
    }
    for (const spec of Object.values(STEP_CHALLENGES)) {
      if (spec.kind === 'persuade') {
        expect(spec.options).toHaveLength(3);
        expect(spec.options.filter((o) => o.best)).toHaveLength(1);
      }
      if (spec.kind === 'slogan') {
        expect(spec.slogan).toMatch(/^[A-Z ]+$/);
      }
    }
  });
});

describe('v2.2 progress codes', () => {
  const sample = {
    pupilName: "Ella-Rose O'Neil",
    completedSlots: [1, 2, 3, 5] as const,
    branchChoices: { 2: 'suffragette', 4: 'suffragist' } as const,
    quizAnswers: { m1_hot_off_press: true, m2_suffragette: false, m3_deeds_on_skyline: true },
    collectedPostcards: ['pc_gude_cause_1909', 'pc_act_1928', 'pc_elsie_inglis'],
    publicSupport: 47,
    pressCoverage: 63,
    arrestCount: 2,
  };

  it('round-trips a pupil progress code', () => {
    const code = encodeProgressCode({ ...sample, completedSlots: [...sample.completedSlots] });
    expect(code).toMatch(/^DNW-ELLAROSEONEI-[0-9A-Z]{5}-[0-9A-Z]{5}-[0-9A-Z]{5}-[0-9A-Z]{2}$/);
    const decoded = decodeProgressCode(code.toLowerCase());
    expect(decoded).not.toBeNull();
    expect(decoded!.name).toBe('Ellaroseonei');
    expect(decoded!.completedSlots).toEqual([1, 2, 3, 5]);
    expect(decoded!.branches).toEqual({ 2: 'suffragette', 4: 'suffragist', 6: undefined });
    expect(decoded!.quizAnswered).toBe(3);
    expect(decoded!.quizCorrect).toBe(2);
    expect(decoded!.postcards).toBe(3);
    expect(decoded!.support).toBe(47);
    expect(decoded!.press).toBe(63);
    expect(decoded!.arrests).toBe(2);
  });

  it('rejects typos via the checksum and junk input', () => {
    const code = encodeProgressCode({ ...sample, completedSlots: [...sample.completedSlots] });
    const chars = code.split('');
    const i = code.indexOf('-', 4) + 3;
    chars[i] = chars[i] === 'A' ? 'B' : 'A';
    expect(decodeProgressCode(chars.join(''))).toBeNull();
    expect(decodeProgressCode('hello')).toBeNull();
    expect(decodeProgressCode('')).toBeNull();
  });

  it('builds a CSV with a header row', () => {
    const code = encodeProgressCode({ ...sample, completedSlots: [...sample.completedSlots] });
    const csv = progressToCsv([decodeProgressCode(code)!]);
    const lines = csv.split('\n');
    expect(lines[0]).toContain('Name');
    expect(lines[1]).toContain('Ellaroseonei,4,Suffragette,Suffragist');
  });

  it('uses PUPIL when no name is given', () => {
    const code = encodeProgressCode({ ...sample, completedSlots: [], pupilName: '' });
    expect(code.startsWith('DNW-PUPIL-')).toBe(true);
  });
});

describe('v2.2 wardrobe unlocks', () => {
  it('unlocks styles as missions and postcards are completed', () => {
    const fresh = { completedSlots: [], collectedPostcards: [], seenUnlocks: [] };
    expect(findNewUnlocks(fresh)).toEqual([]);
    expect(isStyleAvailable('coat_hat', fresh)).toBe(true);
    expect(isStyleAvailable('fishwife_shawl', fresh)).toBe(false);

    const later = {
      completedSlots: [1, 2, 3] as (1 | 2 | 3)[],
      collectedPostcards: ['a', 'b', 'c', 'd', 'e', 'f'],
      seenUnlocks: ['outfit_fishwife'],
    };
    const ids = findNewUnlocks(later).map((u) => u.id);
    expect(ids).toEqual(['sash_wfl', 'outfit_tartan']);
    expect(UNLOCKS.every((u) => u.requirement.length > 0 && u.history.length > 0)).toBe(true);
  });
});
