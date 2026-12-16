import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  CHAR_PIVOTS,
  CharBody,
  CharExtra,
  CharHat,
  CharPattern,
  CharacterCrowd,
  getCharacterGeometry,
} from './storybookCharacter';
import {
  MACLEOD_LOOK,
  MAIN_CHARACTER_LOOKS,
  SPEAKER_LOOK,
  citizenLook,
  constableLook,
  marcherLook,
  mpLook,
  playerLook,
  withSash,
} from './characterLooks';
import type { OutfitStyle, SashColor } from '../../types/game';

describe('storybookCharacter geometry & wardrobe integrity', () => {
  it('builds a valid, grounded, finite shared geometry with PBR & rig attributes', () => {
    const geo = getCharacterGeometry();
    const pos = geo.getAttribute('position') as THREE.BufferAttribute;
    const nrm = geo.getAttribute('normal') as THREE.BufferAttribute;
    const rig = geo.getAttribute('aRig') as THREE.BufferAttribute;
    const mat = geo.getAttribute('aMat') as THREE.BufferAttribute;
    const outline = geo.getAttribute('aOutlineNormal') as THREE.BufferAttribute;

    expect(geo.index).not.toBeNull();
    expect(pos.count).toBeGreaterThan(2000);
    expect(pos.count).toBeLessThan(12000);
    expect(nrm.count).toBe(pos.count);
    expect(rig.count).toBe(pos.count);
    expect(mat.count).toBe(pos.count);
    expect(outline.count).toBe(pos.count);

    let minY = Infinity;
    let maxY = -Infinity;
    const groups = new Set<number>();

    for (let i = 0; i < pos.count; i += 1) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      expect(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)).toBe(true);
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;

      const rough = mat.getX(i);
      const metal = mat.getY(i);
      expect(rough).toBeGreaterThanOrEqual(0);
      expect(rough).toBeLessThanOrEqual(1);
      expect(metal).toBeGreaterThanOrEqual(0);
      expect(metal).toBeLessThanOrEqual(1);

      groups.add(Math.round(rig.getZ(i)));
    }

    // Grounded cleanly at y = 0 and standing at realistic Edwardian height (~1.95 m with tallest hats)
    expect(minY).toBeGreaterThanOrEqual(-0.02);
    expect(minY).toBeLessThanOrEqual(0.02);
    expect(maxY).toBeGreaterThan(1.85);
    expect(maxY).toBeLessThan(2.2);

    // Every hat variant (1..10) and every extra (bits 0..10) and sash (4000) is present
    for (let h = 1; h <= CharHat.bonnet; h += 1) {
      expect(groups.has(2000 + h)).toBe(true);
    }
    for (const bit of Object.values(CharExtra)) {
      const extraId = 3000 + Math.round(Math.log2(bit));
      expect(groups.has(extraId)).toBe(true);
    }
    expect(groups.has(4000)).toBe(true);
  });

  it('keeps CHAR_PIVOTS anatomically ordered from feet to neck', () => {
    expect(CHAR_PIVOTS.leftHip.y).toBeGreaterThan(0.75);
    expect(CHAR_PIVOTS.waist.y).toBeGreaterThan(CHAR_PIVOTS.leftHip.y);
    expect(CHAR_PIVOTS.leftShoulder.y).toBeGreaterThan(CHAR_PIVOTS.waist.y);
    expect(CHAR_PIVOTS.neck.y).toBeGreaterThan(CHAR_PIVOTS.leftShoulder.y);
    expect(CHAR_PIVOTS.leftShoulder.x).toBeGreaterThan(0);
    expect(CHAR_PIVOTS.rightShoulder.x).toBe(-CHAR_PIVOTS.leftShoulder.x);
  });

  it('produces valid looks for all player outfits, named characters, and crowds', () => {
    const outfits: OutfitStyle[] = [
      'coat_hat',
      'blouse_boater',
      'tweed_cap',
      'fishwife_shawl',
      'graduate_gown',
      'tartan_cloak',
    ];
    const sashes: SashColor[] = [
      'wspu_tricolour',
      'suffragist_r_w_g',
      'scottish_tartan',
      'wfl_green_gold',
      'gude_cause_gold',
    ];

    for (const outfitStyle of outfits) {
      for (const sashColor of sashes) {
        const look = playerLook({ outfitStyle, sashColor });
        expect(look.body).toBe(CharBody.lady);
        expect(look.sash).not.toBe(CharPattern.none);
      }
    }

    // Named characters carry their signature portrait details
    expect(MAIN_CHARACTER_LOOKS.inglis.extras & CharExtra.glasses).toBeTruthy();
    expect(MAIN_CHARACTER_LOOKS.inglis.extras & CharExtra.rosette).toBeTruthy();
    expect(MAIN_CHARACTER_LOOKS.pankhurst.extras & CharExtra.rosette).toBeTruthy();
    expect(MACLEOD_LOOK.extras & CharExtra.watchChain).toBeTruthy();
    expect(MACLEOD_LOOK.extras & CharExtra.moustache).toBeTruthy();
    expect(SPEAKER_LOOK.body).toBe(CharBody.gent);

    // Deterministic crowd generation & sash promotion
    let seed = 42;
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const crowd = new CharacterCrowd(12);
    const idMat = new THREE.Matrix4();
    crowd.begin();
    for (let i = 0; i < 6; i += 1) {
      const look = i === 0 ? withSash(citizenLook(rand)) : i < 3 ? citizenLook(rand) : i === 3 ? constableLook(rand) : i === 4 ? marcherLook(rand) : mpLook(rand);
      crowd.setLook(i, look);
      expect(crowd.push(i, idMat, 0.2, -0.2, -0.15, 0.15)).toBe(true);
    }
    crowd.setSash(1, CharPattern.wspu);
    crowd.end();
    expect(crowd.drawn).toBe(6);
    crowd.dispose();
  });
});
