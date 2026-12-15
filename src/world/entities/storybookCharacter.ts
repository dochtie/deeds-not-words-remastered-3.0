import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { paintFace } from '../faceTexture';
import { ensureOutlineNormals, registerOutline } from '../outline';

/**
 * Storybook characters: every person in the game (the player, citizens, constables,
 * Inspector MacLeod and the marchers) is drawn from ONE shared geometry.
 *
 * The geometry holds every body shape, hat and extra (cape, creel, apron, moustache…)
 * at once. Each vertex is tagged with the body part it belongs to, the colour slot it
 * takes, and the variant group that decides whether it is shown. Per-instance
 * attributes then choose the body, hat, sash and extras, carry eight packed colours,
 * and give the limb angles. The vertex shader hides the unused variants, swings the
 * legs, arms, head and skirt about their joints, and tints each part.
 *
 * So a whole crowd of differently dressed, animated people costs one draw call, plus
 * one for its ink outline, and the CPU only writes a few floats per person per frame.
 *
 * Space: metres, feet on y = 0, facing +Z, the character's left hand on +X. Angles
 * follow three.js Euler 'XYZ' (pitch about X, then roll about Z), as the old rigs did:
 * a positive leg pitch swings the foot backwards, an arm pitch of about -2.6 raises it
 * overhead.
 */

export const CharBody = { lady: 0, gent: 1, constable: 2, worker: 3 } as const;
export type CharBodyId = (typeof CharBody)[keyof typeof CharBody];

export const CharHat = {
  none: 0,
  picture: 1,
  boater: 2,
  flatCap: 3,
  headscarf: 4,
  mortarboard: 5,
  tam: 6,
  bowler: 7,
  topHat: 8,
  helmet: 9,
  bonnet: 10,
} as const;
export type CharHatId = (typeof CharHat)[keyof typeof CharHat];

export const CharExtra = { cape: 1, creel: 2, moustache: 4, apron: 8, hood: 16, buttons: 32 } as const;

/** Rows of the pattern strip in the character atlas (sashes, skirts, shawls). 0 = plain. */
export const CharPattern = {
  none: 0,
  wspu: 1,
  suffragist: 2,
  scottish: 3,
  wfl: 4,
  gudeCause: 5,
  fishSkirt: 6,
  fishShawl: 7,
  redTartan: 8,
  apronStripe: 9,
} as const;
export type CharPatternId = (typeof CharPattern)[keyof typeof CharPattern];

export interface CharacterColours {
  coat: number;
  lower: number;
  skin: number;
  hat: number;
  hair: number;
  accent: number;
  cape: number;
  shirt: number;
}

export interface CharacterLook {
  body: CharBodyId;
  hat: CharHatId;
  /** Sash pattern, or CharPattern.none for no sash. */
  sash: CharPatternId;
  /** Bit mask of CharExtra values. */
  extras: number;
  skirtPattern?: CharPatternId;
  capePattern?: CharPatternId;
  colours: CharacterColours;
}

/** Limb angles in radians. */
export interface CharacterPose {
  leftLeg: number;
  rightLeg: number;
  leftArm: number;
  rightArm: number;
  leftArmRoll?: number;
  rightArmRoll?: number;
  headYaw?: number;
}

// ---------------------------------------------------------------------------------------------
// Rig layout (shared by the geometry builder, the shader and the prop helpers)

const PART_BODY = 0;
const PART_LLEG = 1;
const PART_RLEG = 2;
const PART_LARM = 3;
const PART_RARM = 4;
const PART_HEAD = 5;
const PART_SKIRT = 6;

/** Joint positions; also used by player.ts to hang props off the right hand. */
export const CHAR_PIVOTS = {
  leftHip: new THREE.Vector3(0.1, 0.86, 0),
  rightHip: new THREE.Vector3(-0.1, 0.86, 0),
  leftShoulder: new THREE.Vector3(0.25, 1.33, 0),
  rightShoulder: new THREE.Vector3(-0.25, 1.33, 0),
  neck: new THREE.Vector3(0, 1.42, 0),
  waist: new THREE.Vector3(0, 0.98, 0),
} as const;

/** Distance from shoulder to the palm along the hanging arm. */
export const CHAR_ARM_LENGTH = 0.56;

const SLOT_COAT = 0;
const SLOT_LOWER = 1;
const SLOT_SKIN = 2;
const SLOT_HAT = 3;
const SLOT_HAIR = 4;
const SLOT_ACCENT = 5;
const SLOT_CAPE = 6;
const SLOT_SHIRT = 7;
const SLOT_FIXED = 8; // vertex colour only

const MODE_PLAIN = 0;
const MODE_FACE = 1;
const MODE_SASH = 2;
const MODE_SKIRT = 3;
const MODE_CAPE = 4;

// Variant groups. Body groups carry a bit mask of the bodies they belong to.
const G_ALWAYS = 0;
const bodies = (...ids: CharBodyId[]): number => 1000 + ids.reduce<number>((m, id) => m | (1 << id), 0);
const hatGroup = (id: CharHatId): number => 2000 + id;
const extraGroup = (bit: number): number => 3000 + Math.round(Math.log2(bit));
const G_SASH = 4000;

const LADY = bodies(CharBody.lady);
const MEN = bodies(CharBody.gent, CharBody.constable, CharBody.worker);

// ---------------------------------------------------------------------------------------------
// Geometry

interface PartSpec {
  part: number;
  slot: number;
  group: number;
  mode?: number;
  color?: THREE.ColorRepresentation;
}

const tmpColor = new THREE.Color();

function tag(geo: THREE.BufferGeometry, spec: PartSpec): THREE.BufferGeometry {
  const g = geo;
  for (const name of Object.keys(g.attributes)) {
    if (name !== 'position' && name !== 'normal' && name !== 'uv') g.deleteAttribute(name);
  }
  if (!g.getAttribute('uv')) {
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count * 2), 2));
  }
  const n = g.getAttribute('position').count;
  const col = new Float32Array(n * 3);
  const rig = new Float32Array(n * 4);
  tmpColor.set(spec.color ?? 0xffffff);
  for (let i = 0; i < n; i += 1) {
    col[i * 3] = tmpColor.r;
    col[i * 3 + 1] = tmpColor.g;
    col[i * 3 + 2] = tmpColor.b;
    rig[i * 4] = spec.part;
    rig[i * 4 + 1] = spec.slot;
    rig[i * 4 + 2] = spec.group;
    rig[i * 4 + 3] = spec.mode ?? MODE_PLAIN;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('aRig', new THREE.BufferAttribute(rig, 4));
  ensureOutlineNormals(g);
  return g;
}

function ellipsoid(rx: number, ry: number, rz: number, x: number, y: number, z: number, w = 8, h = 6): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(1, w, h);
  g.scale(rx, ry, rz);
  g.translate(x, y, z);
  return g;
}

/**
 * A shape spun about the Y axis from [radius, height] points.
 *
 * LatheGeometry only faces outwards when the profile runs anticlockwise in the
 * (radius, height) plane, e.g. bottom to top up the outside. Profiles drawn the other
 * way (a skirt from waist down to hem, a cape from collar down to edge) come out
 * inside-out: the material draws front faces only, so the near side vanishes and the
 * shape looks see-through. So the profile is turned round whenever it runs clockwise.
 */
function lathe(profile: [number, number][], segments: number, zScale = 1): THREE.BufferGeometry {
  let area = 0;
  for (let i = 0; i < profile.length; i += 1) {
    const [r0, y0] = profile[i];
    const [r1, y1] = profile[(i + 1) % profile.length];
    area += r0 * y1 - r1 * y0;
  }
  const points = area < 0 ? [...profile].reverse() : profile;
  const g = new THREE.LatheGeometry(
    points.map(([r, y]) => new THREE.Vector2(r, y)),
    segments,
  );
  g.scale(1, 1, zScale);
  g.computeVertexNormals();
  return g;
}

function cylinder(rTop: number, rBottom: number, h: number, seg: number, x: number, y: number, z: number, open = false): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(rTop, rBottom, h, seg, 1, open);
  g.translate(x, y, z);
  return g;
}

function box(w: number, h: number, d: number, x: number, y: number, z: number): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  g.translate(x, y, z);
  return g;
}

/** A tapered limb hanging from a joint: capsule-ish cylinder with rounded ends. */
function limb(r0: number, r1: number, length: number, x: number, yTop: number, z = 0, seg = 7): THREE.BufferGeometry[] {
  return [
    cylinder(r0, r1, length, seg, x, yTop - length / 2, z, true),
    ellipsoid(r0, r0, r0, x, yTop, z, seg, 4),
  ];
}

const BOOT = 0x2a211c;
const STOCKING = 0x3a2e2a;
const WICKER = 0x9a7444;
const WICKER_DARK = 0x6b4f2c;

function buildCharacterGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const add = (spec: PartSpec, ...geos: THREE.BufferGeometry[]): void => {
    for (const g of geos) parts.push(tag(g, spec));
  };
  const L = CHAR_PIVOTS.leftShoulder;
  const R = CHAR_PIVOTS.rightShoulder;

  // ---- Head, face and neck (everyone) ---------------------------------------------------
  const head = new THREE.SphereGeometry(0.205, 16, 12);
  head.scale(0.96, 1.05, 0.98);
  head.translate(0, 1.565, 0);
  add({ part: PART_HEAD, slot: SLOT_SKIN, group: G_ALWAYS, mode: MODE_FACE }, head);
  add({ part: PART_HEAD, slot: SLOT_SKIN, group: G_ALWAYS }, ellipsoid(0.034, 0.042, 0.032, 0, 1.545, 0.2, 6, 4));
  add({ part: PART_BODY, slot: SLOT_SKIN, group: G_ALWAYS }, cylinder(0.068, 0.075, 0.16, 8, 0, 1.4, 0, true));

  // Hair: ladies' hair piled up with a bun; men's short and neat
  const ladyCrown = new THREE.SphereGeometry(0.218, 14, 5, 0, Math.PI * 2, 0, Math.PI * 0.4);
  ladyCrown.scale(1.0, 1.08, 1.0);
  ladyCrown.translate(0, 1.565, -0.01);
  const ladyBack = new THREE.SphereGeometry(0.214, 8, 6, Math.PI, Math.PI, 0, Math.PI * 0.72);
  ladyBack.translate(0, 1.565, -0.005);
  add(
    { part: PART_HEAD, slot: SLOT_HAIR, group: LADY },
    ladyCrown,
    ladyBack,
    ellipsoid(0.11, 0.09, 0.1, 0, 1.7, -0.12, 8, 6),
    ellipsoid(0.07, 0.06, 0.06, 0, 1.6, -0.21, 6, 4),
  );
  const manCrown = new THREE.SphereGeometry(0.214, 14, 4, 0, Math.PI * 2, 0, Math.PI * 0.34);
  manCrown.translate(0, 1.565, -0.008);
  const manBack = new THREE.SphereGeometry(0.21, 8, 5, Math.PI, Math.PI, 0, Math.PI * 0.62);
  manBack.translate(0, 1.565, -0.006);
  add({ part: PART_HEAD, slot: SLOT_HAIR, group: MEN }, manCrown, manBack);

  // ---- Lady: bodice, leg-of-mutton sleeves, bell skirt, little boots ------------------------
  add(
    { part: PART_BODY, slot: SLOT_COAT, group: LADY },
    lathe([[0.001, 0.95], [0.15, 0.96], [0.165, 1.06], [0.19, 1.18], [0.2, 1.28], [0.15, 1.36], [0.075, 1.4]], 12, 0.74),
  );
  add({ part: PART_BODY, slot: SLOT_SHIRT, group: LADY }, (() => {
    // High lace collar and a little brooch-pinned jabot
    const g = cylinder(0.078, 0.085, 0.07, 8, 0, 1.41, 0, true);
    return g;
  })(), ellipsoid(0.05, 0.075, 0.025, 0, 1.31, 0.135, 6, 4));
  add({ part: PART_BODY, slot: SLOT_ACCENT, group: LADY }, ellipsoid(0.022, 0.022, 0.012, 0, 1.36, 0.15, 5, 3));
  add({ part: PART_BODY, slot: SLOT_ACCENT, group: LADY }, (() => {
    const g = new THREE.TorusGeometry(0.158, 0.018, 3, 14);
    g.rotateX(Math.PI / 2);
    g.scale(1, 1, 0.76);
    g.translate(0, 0.98, 0);
    return g;
  })());
  const skirt = lathe([[0.155, 0.99], [0.2, 0.9], [0.29, 0.62], [0.38, 0.3], [0.44, 0.06], [0.44, 0.04], [0.001, 0.04]], 14, 0.9);
  {
    // Pattern UVs: four repeats round the hem, two up the skirt
    const uv = skirt.getAttribute('uv');
    for (let i = 0; i < uv.count; i += 1) uv.setXY(i, uv.getX(i) * 4, uv.getY(i) * 2);
  }
  add({ part: PART_SKIRT, slot: SLOT_LOWER, group: LADY, mode: MODE_SKIRT }, skirt);
  // Hem band: the skirt colour, a shade darker
  add({ part: PART_SKIRT, slot: SLOT_LOWER, group: LADY, color: 0xa8a8a8 }, (() => {
    const g = new THREE.TorusGeometry(0.43, 0.02, 3, 16);
    g.rotateX(Math.PI / 2);
    g.scale(1, 1, 0.9);
    g.translate(0, 0.09, 0);
    return g;
  })());
  for (const [part, x] of [[PART_LLEG, 0.1], [PART_RLEG, -0.1]] as const) {
    add({ part, slot: SLOT_FIXED, group: LADY, color: STOCKING }, cylinder(0.05, 0.045, 0.78, 5, x, 0.47, 0, true));
    add({ part, slot: SLOT_FIXED, group: LADY, color: BOOT }, ellipsoid(0.06, 0.055, 0.1, x, 0.05, 0.04, 6, 4));
  }
  for (const [part, p, s] of [[PART_LARM, L, 1], [PART_RARM, R, -1]] as const) {
    add(
      { part, slot: SLOT_COAT, group: LADY },
      ellipsoid(0.085, 0.13, 0.085, p.x + s * 0.02, p.y - 0.07, 0, 8, 6),
      cylinder(0.055, 0.045, 0.34, 6, p.x + s * 0.02, p.y - 0.34, 0, true),
    );
    add({ part, slot: SLOT_SHIRT, group: LADY }, cylinder(0.05, 0.052, 0.04, 6, p.x + s * 0.02, p.y - 0.5, 0, true));
    add({ part, slot: SLOT_SKIN, group: LADY }, ellipsoid(0.05, 0.06, 0.045, p.x + s * 0.02, p.y - 0.56, 0, 6, 4));
  }

  // ---- Men: torso, coat tails, trousers, boots ------------------------------------------
  add(
    { part: PART_BODY, slot: SLOT_COAT, group: MEN },
    lathe([[0.001, 0.8], [0.17, 0.81], [0.165, 0.95], [0.19, 1.12], [0.215, 1.26], [0.17, 1.35], [0.08, 1.4]], 12, 0.72),
  );
  // Shirt front and tie (gent), neckerchief (worker), high collar (constable)
  add({ part: PART_BODY, slot: SLOT_SHIRT, group: bodies(CharBody.gent) }, (() => {
    const g = new THREE.CylinderGeometry(0.0, 0.07, 0.2, 3, 1);
    g.rotateY(Math.PI);
    g.scale(1, 1, 0.3);
    g.rotateX(Math.PI);
    g.translate(0, 1.29, 0.14);
    return g;
  })());
  add({ part: PART_BODY, slot: SLOT_ACCENT, group: bodies(CharBody.gent) }, ellipsoid(0.022, 0.07, 0.015, 0, 1.28, 0.155, 5, 4));
  add({ part: PART_BODY, slot: SLOT_ACCENT, group: bodies(CharBody.worker) }, ellipsoid(0.09, 0.04, 0.075, 0, 1.36, 0.03, 8, 4));
  add({ part: PART_BODY, slot: SLOT_COAT, group: bodies(CharBody.constable) }, cylinder(0.082, 0.09, 0.07, 10, 0, 1.38, 0, true));
  // Frock coat skirt (gent), long tunic (constable)
  add(
    { part: PART_SKIRT, slot: SLOT_COAT, group: bodies(CharBody.gent) },
    lathe([[0.172, 0.98], [0.185, 0.8], [0.215, 0.55], [0.001, 0.55]], 12, 0.78),
  );
  add(
    { part: PART_SKIRT, slot: SLOT_COAT, group: bodies(CharBody.constable) },
    lathe([[0.172, 0.98], [0.188, 0.8], [0.205, 0.62], [0.001, 0.62]], 12, 0.78),
  );
  // Constable's belt with buckle
  add({ part: PART_BODY, slot: SLOT_FIXED, group: bodies(CharBody.constable), color: 0x15151a }, (() => {
    const g = new THREE.TorusGeometry(0.172, 0.022, 3, 14);
    g.rotateX(Math.PI / 2);
    g.scale(1, 1, 0.75);
    g.translate(0, 0.96, 0);
    return g;
  })());
  add({ part: PART_BODY, slot: SLOT_ACCENT, group: bodies(CharBody.constable) }, box(0.06, 0.05, 0.02, 0, 0.96, 0.13));
  for (const [part, x] of [[PART_LLEG, 0.1], [PART_RLEG, -0.1]] as const) {
    add({ part, slot: SLOT_LOWER, group: MEN }, ...limb(0.078, 0.066, 0.8, x, 0.88));
    add({ part, slot: SLOT_FIXED, group: MEN, color: BOOT }, ellipsoid(0.072, 0.06, 0.13, x, 0.055, 0.045, 6, 4));
  }
  for (const [part, p, s] of [[PART_LARM, L, 1], [PART_RARM, R, -1]] as const) {
    add({ part, slot: SLOT_COAT, group: MEN }, ...limb(0.072, 0.058, 0.48, p.x + s * 0.01, p.y - 0.01));
    add({ part, slot: SLOT_SHIRT, group: bodies(CharBody.gent) }, cylinder(0.058, 0.06, 0.04, 6, p.x + s * 0.01, p.y - 0.49, 0, true));
    add({ part, slot: SLOT_SKIN, group: MEN }, ellipsoid(0.055, 0.065, 0.05, p.x + s * 0.01, p.y - 0.55, 0, 6, 4));
  }

  // ---- Sash: a band slung from the left shoulder to the right hip ------------------------
  {
    const band = new THREE.CylinderGeometry(0.245, 0.245, 0.1, 16, 1, true);
    band.scale(1, 1, 0.74);
    band.rotateZ(0.66);
    band.translate(0, 1.13, 0.005);
    add({ part: PART_BODY, slot: SLOT_FIXED, group: G_SASH, mode: MODE_SASH }, band);
  }

  // ---- Hats (all ride on the head) -------------------------------------------------------
  const top = 1.565 + 0.205 * 1.05; // crown of the head
  const H = (id: CharHatId, slot: number, ...geos: THREE.BufferGeometry[]): void =>
    add({ part: PART_HEAD, slot, group: hatGroup(id) }, ...geos);

  // Large Edwardian picture hat: wide brim, crown, ribbon and a sweeping plume
  {
    const brim = cylinder(0.38, 0.39, 0.03, 16, 0, top - 0.05, 0);
    const crown = cylinder(0.17, 0.2, 0.13, 10, 0, top + 0.02, 0);
    const brimTilt = new THREE.Matrix4().makeRotationX(-0.12);
    for (const g of [brim, crown]) {
      g.translate(0, -(top - 0.05), 0);
      g.applyMatrix4(brimTilt);
      g.translate(0, top - 0.05, -0.02);
    }
    H(CharHat.picture, SLOT_HAT, brim, crown);
    const band = cylinder(0.205, 0.205, 0.045, 10, 0, top - 0.015, -0.02, true);
    const plume = ellipsoid(0.06, 0.05, 0.2, 0.16, top + 0.06, -0.06, 6, 4);
    const flower = ellipsoid(0.06, 0.05, 0.06, -0.17, top + 0.0, 0.08, 6, 4);
    H(CharHat.picture, SLOT_ACCENT, band, plume, flower);
  }
  // Straw boater
  H(CharHat.boater, SLOT_HAT, cylinder(0.3, 0.3, 0.025, 14, 0, top - 0.035, 0), cylinder(0.17, 0.17, 0.11, 10, 0, top + 0.02, 0));
  H(CharHat.boater, SLOT_ACCENT, cylinder(0.175, 0.175, 0.04, 10, 0, top - 0.005, 0, true));
  // Flat cap
  {
    const crown = new THREE.SphereGeometry(0.235, 12, 4, 0, Math.PI * 2, 0, Math.PI / 2);
    crown.scale(1, 0.38, 1.06);
    crown.translate(0, top - 0.06, 0.01);
    const peak = new THREE.CylinderGeometry(0.16, 0.16, 0.025, 8, 1, false, -Math.PI / 2, Math.PI);
    peak.scale(1.15, 1, 0.9);
    peak.translate(0, top - 0.06, 0.13);
    H(CharHat.flatCap, SLOT_HAT, crown, peak);
  }
  // Fishwife's headscarf knotted behind
  {
    const scarf = new THREE.SphereGeometry(0.225, 12, 6, 0, Math.PI * 2, 0, Math.PI * 0.56);
    scarf.rotateX(-0.45);
    scarf.translate(0, 1.565, -0.01);
    H(CharHat.headscarf, SLOT_HAT, scarf, ellipsoid(0.06, 0.05, 0.05, 0, 1.47, -0.2, 6, 4));
    H(CharHat.headscarf, SLOT_ACCENT, ellipsoid(0.04, 0.1, 0.02, 0.04, 1.38, -0.21, 5, 4), ellipsoid(0.04, 0.09, 0.02, -0.04, 1.39, -0.2, 5, 4));
  }
  // Graduate's mortarboard with tassel
  {
    const board = box(0.46, 0.03, 0.46, 0, top + 0.03, 0);
    board.rotateY(Math.PI / 4);
    H(CharHat.mortarboard, SLOT_HAT, cylinder(0.2, 0.21, 0.1, 10, 0, top - 0.03, 0), board);
    H(CharHat.mortarboard, SLOT_ACCENT, box(0.025, 0.16, 0.025, 0.2, top - 0.03, 0.04), ellipsoid(0.025, 0.012, 0.025, 0, top + 0.05, 0));
  }
  // Tam o' shanter with toorie
  H(CharHat.tam, SLOT_HAT, ellipsoid(0.26, 0.085, 0.26, 0.03, top - 0.01, -0.02, 12, 5));
  H(CharHat.tam, SLOT_ACCENT, cylinder(0.2, 0.2, 0.045, 12, 0, top - 0.055, 0, true), ellipsoid(0.05, 0.05, 0.05, 0.03, top + 0.08, -0.02, 6, 4));
  // Bowler
  {
    const dome = new THREE.SphereGeometry(0.19, 12, 5, 0, Math.PI * 2, 0, Math.PI / 2);
    dome.scale(1, 0.95, 1.04);
    dome.translate(0, top - 0.03, 0);
    const brim = lathe([[0.19, top - 0.03], [0.25, top - 0.04], [0.27, top - 0.015], [0.26, top - 0.05], [0.19, top - 0.05]], 14, 1.06);
    H(CharHat.bowler, SLOT_HAT, dome, brim);
    H(CharHat.bowler, SLOT_ACCENT, cylinder(0.192, 0.192, 0.03, 12, 0, top - 0.015, 0, true));
  }
  // Top hat
  H(CharHat.topHat, SLOT_HAT, cylinder(0.16, 0.15, 0.3, 12, 0, top + 0.1, 0), cylinder(0.26, 0.26, 0.022, 14, 0, top - 0.045, 0));
  H(CharHat.topHat, SLOT_ACCENT, cylinder(0.153, 0.153, 0.05, 12, 0, top - 0.005, 0, true));
  // Edwardian custodian helmet with star badge and crest knob
  {
    const helmet = lathe(
      [[0.001, top + 0.25], [0.08, top + 0.24], [0.15, top + 0.16], [0.2, top + 0.02], [0.22, top - 0.08], [0.25, top - 0.11], [0.24, top - 0.13], [0.2, top - 0.11]],
      12,
      1.1,
    );
    helmet.translate(0, 0, -0.01);
    H(CharHat.helmet, SLOT_HAT, helmet);
    const badge = ellipsoid(0.055, 0.065, 0.015, 0, top + 0.02, 0.205, 6, 4);
    H(CharHat.helmet, SLOT_ACCENT, badge, ellipsoid(0.03, 0.03, 0.03, 0, top + 0.26, -0.01, 5, 3));
  }
  // Bonnet framing the face, tied with a ribbon bow
  {
    const bonnet = new THREE.SphereGeometry(0.245, 10, 6, Math.PI * 0.95, Math.PI * 1.1, 0, Math.PI * 0.62);
    bonnet.rotateX(-0.25);
    bonnet.translate(0, 1.58, -0.02);
    const brim = new THREE.TorusGeometry(0.21, 0.035, 4, 12, Math.PI * 1.15);
    brim.rotateZ(-Math.PI * 0.075);
    brim.rotateX(-0.3);
    brim.translate(0, 1.6, 0.06);
    H(CharHat.bonnet, SLOT_HAT, bonnet, brim);
    H(CharHat.bonnet, SLOT_ACCENT, ellipsoid(0.05, 0.035, 0.03, 0.12, 1.4, 0.1, 5, 3));
  }

  // ---- Extras ---------------------------------------------------------------------------
  // Shoulder cape / shawl
  {
    const cape = lathe([[0.09, 1.41], [0.2, 1.36], [0.31, 1.22], [0.4, 1.02], [0.41, 1.0]], 14, 0.82);
    const uv = cape.getAttribute('uv');
    for (let i = 0; i < uv.count; i += 1) uv.setXY(i, uv.getX(i) * 5, uv.getY(i) * 1.5);
    add({ part: PART_BODY, slot: SLOT_CAPE, group: extraGroup(CharExtra.cape), mode: MODE_CAPE }, cape);
  }
  // Graduate's hood: a short coloured capelet
  add(
    { part: PART_BODY, slot: SLOT_CAPE, group: extraGroup(CharExtra.hood) },
    lathe([[0.09, 1.41], [0.2, 1.37], [0.27, 1.27], [0.28, 1.24]], 12, 0.8),
  );
  // Fishwife's creel (wicker basket) on the back
  {
    const creel = cylinder(0.2, 0.16, 0.42, 9, 0, 1.02, -0.32);
    add({ part: PART_BODY, slot: SLOT_FIXED, group: extraGroup(CharExtra.creel), color: WICKER }, creel);
    const strap = new THREE.TorusGeometry(0.19, 0.022, 3, 10);
    strap.rotateX(Math.PI / 2);
    strap.translate(0, 1.22, -0.32);
    add({ part: PART_BODY, slot: SLOT_FIXED, group: extraGroup(CharExtra.creel), color: WICKER_DARK }, strap);
  }
  // Moustache
  {
    const m1 = ellipsoid(0.05, 0.018, 0.02, 0.035, 1.5, 0.193, 5, 3);
    add({ part: PART_HEAD, slot: SLOT_HAIR, group: extraGroup(CharExtra.moustache) }, m1, ellipsoid(0.05, 0.018, 0.02, -0.035, 1.5, 0.193, 5, 3));
  }
  // Apron over the skirt
  {
    const apron = new THREE.CylinderGeometry(0.21, 0.4, 0.78, 6, 1, true, -Math.PI * 0.32, Math.PI * 0.64);
    apron.scale(1, 1, 0.95);
    apron.translate(0, 0.57, 0.012);
    const uv = apron.getAttribute('uv');
    for (let i = 0; i < uv.count; i += 1) uv.setXY(i, uv.getX(i) * 2, uv.getY(i) * 2);
    add({ part: PART_SKIRT, slot: SLOT_SHIRT, group: extraGroup(CharExtra.apron) }, apron);
  }
  // Brass buttons down the front (constables, gents' coats)
  for (let i = 0; i < 5; i += 1) {
    const y = 1.24 - i * 0.075;
    add({ part: PART_BODY, slot: SLOT_ACCENT, group: extraGroup(CharExtra.buttons) }, ellipsoid(0.016, 0.016, 0.01, 0, y, 0.148 - i * 0.004, 4, 2));
  }

  const merged = mergeGeometries(parts, false);
  if (!merged) throw new Error('storybook character: geometry merge failed');
  for (const p of parts) p.dispose();
  merged.computeBoundingSphere();
  return merged;
}

// ---------------------------------------------------------------------------------------------
// Atlas: two painted faces and the pattern strips

const ATLAS = 512;
const STRIP_TOP = 192;
const STRIP_H = 32;

function paintStrip(ctx: CanvasRenderingContext2D, row: number, draw: (x: number, y: number, w: number, h: number) => void): void {
  const y = STRIP_TOP + row * STRIP_H;
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, y, ATLAS, STRIP_H);
  ctx.clip();
  draw(0, y, ATLAS, STRIP_H);
  ctx.restore();
}

function bands(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, colours: string[]): void {
  const bh = h / colours.length;
  colours.forEach((c, i) => {
    ctx.fillStyle = c;
    ctx.fillRect(x, y + i * bh, w, bh + 0.5);
  });
}

function tartan(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  base: string,
  lines: { c: string; width: number; at: number }[],
  cell = 32,
): void {
  ctx.fillStyle = base;
  ctx.fillRect(x, y, w, h);
  ctx.globalAlpha = 0.55;
  for (const l of lines) {
    ctx.fillStyle = l.c;
    for (let cx = x; cx < x + w; cx += cell) ctx.fillRect(cx + l.at * cell, y, l.width, h);
    for (let cy = y; cy < y + h; cy += cell) ctx.fillRect(x, cy + l.at * cell, w, l.width);
  }
  ctx.globalAlpha = 1;
}

function createCharacterAtlas(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS;
  canvas.height = ATLAS;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, ATLAS, ATLAS);

  // Faces are painted on white so the instance skin colour tints them
  const face = document.createElement('canvas');
  face.width = 256;
  face.height = 128;
  const fctx = face.getContext('2d');
  if (fctx) {
    paintFace(fctx, 256, 128, { skin: '#ffffff', hair: null, ink: '#2a1b16', lip: '#b0524a', cheek: 'rgba(232, 112, 104, 0.42)' });
    // Lashes for the ladies
    fctx.strokeStyle = '#2a1b16';
    fctx.lineWidth = 1.6;
    for (const side of [-1, 1]) {
      const ex = 64 + side * 12;
      fctx.beginPath();
      fctx.moveTo(ex + side * 3, 52);
      fctx.lineTo(ex + side * 7, 49);
      fctx.stroke();
    }
    ctx.drawImage(face, 0, 0);
    fctx.clearRect(0, 0, 256, 128);
    paintFace(fctx, 256, 128, { skin: '#ffffff', hair: null, ink: '#24170f', lip: '#9a4a40', cheek: 'rgba(220, 120, 100, 0.2)' });
    // Heavier brows for the men
    fctx.strokeStyle = '#24170f';
    fctx.lineWidth = 3.2;
    for (const side of [-1, 1]) {
      fctx.beginPath();
      fctx.moveTo(64 + side * 6, 46);
      fctx.lineTo(64 + side * 19, 45);
      fctx.stroke();
    }
    ctx.drawImage(face, 256, 0);
  }

  paintStrip(ctx, CharPattern.wspu, (x, y, w, h) => bands(ctx, x, y, w, h, ['#5b1f7a', '#f6f1e4', '#1d7a43']));
  paintStrip(ctx, CharPattern.suffragist, (x, y, w, h) => bands(ctx, x, y, w, h, ['#b3261e', '#f6f1e4', '#1d7a43']));
  paintStrip(ctx, CharPattern.scottish, (x, y, w, h) =>
    tartan(ctx, x, y, w, h, '#1d5c3c', [
      { c: '#18264a', width: 10, at: 0.1 },
      { c: '#c0392b', width: 3, at: 0.7 },
      { c: '#e8d9a6', width: 2, at: 0.45 },
    ]),
  );
  paintStrip(ctx, CharPattern.wfl, (x, y, w, h) => bands(ctx, x, y, w, h, ['#1d7a43', '#f6f1e4', '#e0b030']));
  paintStrip(ctx, CharPattern.gudeCause, (x, y, w, h) => bands(ctx, x, y, w, h, ['#5b1f7a', '#e8b53a', '#e8b53a', '#e8b53a', '#5b1f7a']));
  paintStrip(ctx, CharPattern.fishSkirt, (x, y, w, h) => {
    for (let i = 0; i < w; i += 32) {
      ctx.fillStyle = '#c23a2c';
      ctx.fillRect(x + i, y, 16, h);
      ctx.fillStyle = '#f2e9d8';
      ctx.fillRect(x + i + 16, y, 10, h);
      ctx.fillStyle = '#2a4a8a';
      ctx.fillRect(x + i + 26, y, 6, h);
    }
  });
  paintStrip(ctx, CharPattern.fishShawl, (x, y, w, h) =>
    tartan(ctx, x, y, w, h, '#1f3a7a', [
      { c: '#f2e9d8', width: 6, at: 0.2 },
      { c: '#f2e9d8', width: 2, at: 0.7 },
    ], 16),
  );
  paintStrip(ctx, CharPattern.redTartan, (x, y, w, h) =>
    tartan(ctx, x, y, w, h, '#a61e22', [
      { c: '#14301f', width: 9, at: 0.15 },
      { c: '#111111', width: 3, at: 0.6 },
      { c: '#e8c060', width: 1, at: 0.85 },
    ]),
  );
  paintStrip(ctx, CharPattern.apronStripe, (x, y, w, h) => {
    ctx.fillStyle = '#f4efe4';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = '#5a7bb0';
    for (let i = 0; i < w; i += 12) ctx.fillRect(x + i, y, 4, h);
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 2;
  tex.needsUpdate = true;
  return tex;
}

// ---------------------------------------------------------------------------------------------
// Shaders

const RIG_VERTEX_HEADER = /* glsl */ `
attribute vec4 aRig;      // part, slot, group, uv mode
attribute vec4 iLimbs;    // left leg, right leg, left arm, right arm (pitch)
attribute vec4 iLimbs2;   // left arm roll, right arm roll, head yaw, skirt + 16 * cape pattern
attribute vec4 iStyle;    // body, hat, sash pattern, extras mask
attribute vec4 iColA;     // packed RGB: coat, lower, skin, hat
attribute vec4 iColB;     // packed RGB: hair, accent, cape, shirt
varying vec2 vRigUv;
flat varying float vRigMode;
flat varying float vRigRow;
flat varying float vRigFace;
vec3 rigPos;
vec3 rigNrm;
mat3 rigRot;
vec3 rigTint;

mat3 rigRotX(float a) { float c = cos(a), s = sin(a); return mat3(1.0, 0.0, 0.0, 0.0, c, s, 0.0, -s, c); }
mat3 rigRotY(float a) { float c = cos(a), s = sin(a); return mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c); }
mat3 rigRotZ(float a) { float c = cos(a), s = sin(a); return mat3(c, s, 0.0, -s, c, 0.0, 0.0, 0.0, 1.0); }

vec3 rigUnpack(float f) {
  float r = floor(f / 65536.0);
  float g = floor((f - r * 65536.0) / 256.0);
  float b = f - r * 65536.0 - g * 256.0;
  vec3 c = vec3(r, g, b) / 255.0;
  return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c));
}

bool rigVisible(int g, int body, int hat, int sash, int extras) {
  if (g >= 4000) return sash > 0;
  if (g >= 3000) return ((extras >> (g - 3000)) & 1) == 1;
  if (g >= 2000) return (g - 2000) == hat;
  if (g >= 1000) return (((g - 1000) >> body) & 1) == 1;
  return true;
}

void rigCompute() {
  int part = int(aRig.x + 0.5);
  int slot = int(aRig.y + 0.5);
  int group = int(aRig.z + 0.5);
  int mode = int(aRig.w + 0.5);
  int body = int(iStyle.x + 0.5);
  int hat = int(iStyle.y + 0.5);
  int sash = int(iStyle.z + 0.5);
  int extras = int(iStyle.w + 0.5);

  rigRot = mat3(1.0);
  rigPos = position;
  rigNrm = normal;
  rigTint = vec3(1.0);
  vRigUv = uv;
  vRigMode = 0.0;
  vRigRow = 0.0;
  vRigFace = body == 0 ? 0.0 : 0.5;

  if (!rigVisible(group, body, hat, sash, extras)) {
    rigPos = vec3(0.0);
    return;
  }

  vec3 pivot = vec3(0.0);
  // Under a long skirt the legs take shorter steps, so the feet stay inside the hem
  float stride = body == 0 ? 0.42 : 1.0;
  if (part == 1) { pivot = vec3(0.1, 0.86, 0.0); rigRot = rigRotX(iLimbs.x * stride); }
  else if (part == 2) { pivot = vec3(-0.1, 0.86, 0.0); rigRot = rigRotX(iLimbs.y * stride); }
  else if (part == 3) { pivot = vec3(0.25, 1.33, 0.0); rigRot = rigRotX(iLimbs.z) * rigRotZ(iLimbs2.x); }
  else if (part == 4) { pivot = vec3(-0.25, 1.33, 0.0); rigRot = rigRotX(iLimbs.w) * rigRotZ(iLimbs2.y); }
  else if (part == 5) { pivot = vec3(0.0, 1.42, 0.0); rigRot = rigRotY(iLimbs2.z); }
  else if (part == 6) { pivot = vec3(0.0, 0.98, 0.0); rigRot = rigRotZ(iLimbs.x * 0.07) * rigRotX(-abs(iLimbs.x) * 0.05); }
  rigPos = rigRot * (position - pivot) + pivot;
  rigNrm = rigRot * normal;

  if (slot == 0) rigTint = rigUnpack(iColA.x);
  else if (slot == 1) rigTint = rigUnpack(iColA.y);
  else if (slot == 2) rigTint = rigUnpack(iColA.z);
  else if (slot == 3) rigTint = rigUnpack(iColA.w);
  else if (slot == 4) rigTint = rigUnpack(iColB.x);
  else if (slot == 5) rigTint = rigUnpack(iColB.y);
  else if (slot == 6) rigTint = rigUnpack(iColB.z);
  else if (slot == 7) rigTint = rigUnpack(iColB.w);

  float skirtRow = mod(iLimbs2.w, 16.0);
  float capeRow = floor(iLimbs2.w / 16.0);
  if (mode == 1) { vRigMode = 1.0; }
  else if (mode == 2) { vRigMode = 2.0; vRigRow = float(sash); }
  else if (mode == 3 && skirtRow > 0.5) { vRigMode = 2.0; vRigRow = skirtRow; rigTint = vec3(1.0); }
  else if (mode == 4 && capeRow > 0.5) { vRigMode = 2.0; vRigRow = capeRow; rigTint = vec3(1.0); }
}
`;

const RIG_FRAGMENT_HEADER = /* glsl */ `
uniform sampler2D uCharAtlas;
varying vec2 vRigUv;
flat varying float vRigMode;
flat varying float vRigRow;
flat varying float vRigFace;
`;

const RIG_FRAGMENT_MAP = /* glsl */ `
{
  vec2 rdx = dFdx(vRigUv);
  vec2 rdy = dFdy(vRigUv);
  if (vRigMode > 0.5) {
    vec2 ruv;
    vec2 rs;
    if (vRigMode < 1.5) {
      rs = vec2(0.5, 0.25);
      ruv = vec2(vRigFace + vRigUv.x * 0.5, 0.75 + vRigUv.y * 0.25);
    } else {
      vec2 f = fract(vRigUv);
      float top = 1.0 - (${STRIP_TOP.toFixed(1)} + ${STRIP_H.toFixed(1)} * vRigRow) / ${ATLAS.toFixed(1)};
      float span = (${STRIP_H.toFixed(1)} - 4.0) / ${ATLAS.toFixed(1)};
      rs = vec2(1.0, span);
      ruv = vec2(f.x, top - 2.0 / ${ATLAS.toFixed(1)} - (1.0 - f.y) * span);
    }
    diffuseColor *= textureGrad(uCharAtlas, ruv, rdx * rs, rdy * rs);
  }
}
`;

let sharedGeometry: THREE.BufferGeometry | null = null;
let sharedAtlas: THREE.Texture | null = null;
let sharedMaterial: THREE.MeshStandardMaterial | null = null;
const outlineMaterials = new Map<number, THREE.MeshBasicMaterial>();

function getAtlas(): THREE.Texture {
  if (!sharedAtlas) {
    sharedAtlas = createCharacterAtlas() ?? new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
    sharedAtlas.needsUpdate = true;
  }
  return sharedAtlas;
}

function getCharacterMaterial(): THREE.MeshStandardMaterial {
  if (sharedMaterial) return sharedMaterial;
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.72,
    metalness: 0.04,
    envMapIntensity: 0.78,
  });
  const uniforms = { uCharAtlas: { value: getAtlas() } };
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${RIG_VERTEX_HEADER}`)
      .replace('#include <color_vertex>', '#include <color_vertex>\nrigCompute();\nvColor.rgb *= rigTint;')
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = rigNrm;')
      .replace('#include <begin_vertex>', 'vec3 transformed = rigPos;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${RIG_FRAGMENT_HEADER}`)
      .replace('#include <map_fragment>', RIG_FRAGMENT_MAP);
  };
  mat.customProgramCacheKey = () => 'storybook-character-pbr-v2';
  sharedMaterial = mat;
  return mat;
}

function getCharacterOutlineMaterial(thickness: number): THREE.MeshBasicMaterial {
  const cached = outlineMaterials.get(thickness);
  if (cached) return cached;
  const mat = new THREE.MeshBasicMaterial({ color: '#1d1622', side: THREE.BackSide });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uOutlineThickness = { value: thickness };
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>\n${RIG_VERTEX_HEADER}\nattribute vec3 aOutlineNormal;\nuniform float uOutlineThickness;`,
      )
      .replace(
        '#include <begin_vertex>',
        `rigCompute();
vec3 transformed = rigPos;
{
  vec4 outlineOrigin = modelViewMatrix * instanceMatrix * vec4(0.0, 0.9, 0.0, 1.0);
  float outlineDepthBoost = clamp(-outlineOrigin.z * 0.035, 1.0, 3.2);
  if (rigPos != vec3(0.0)) transformed += (rigRot * aOutlineNormal) * uOutlineThickness * outlineDepthBoost;
}`,
      );
  };
  mat.customProgramCacheKey = () => `storybook-character-outline-${thickness}`;
  outlineMaterials.set(thickness, mat);
  return mat;
}

/** The shared geometry (built on first use). */
export function getCharacterGeometry(): THREE.BufferGeometry {
  if (!sharedGeometry) sharedGeometry = buildCharacterGeometry();
  return sharedGeometry;
}

// ---------------------------------------------------------------------------------------------
// Crowd: an instanced set of characters

export interface CharacterCrowdOptions {
  name?: string;
  outlineThickness?: number;
}

const LOOK_STRIDE = 13; // style(4) colA(4) colB(4) patterns(1)
const cullSphere = new THREE.Sphere();

/**
 * An InstancedMesh of storybook characters with its outline hull.
 *
 * Looks are stored per character id with setLook(). Each frame, call begin(), then
 * push() every character with its transform and limb angles, then end(). push() skips
 * characters outside the camera view or beyond the draw distance (when a view is set
 * with setView), and packs the rest at the front of the instance buffers, so the GPU
 * only ever processes the people that can be seen.
 */
export class CharacterCrowd {
  readonly mesh: THREE.InstancedMesh;
  readonly outline: THREE.InstancedMesh;
  private readonly limbs: THREE.InstancedBufferAttribute;
  private readonly limbs2: THREE.InstancedBufferAttribute;
  private readonly style: THREE.InstancedBufferAttribute;
  private readonly colA: THREE.InstancedBufferAttribute;
  private readonly colB: THREE.InstancedBufferAttribute;
  private readonly lookData: Float32Array;
  private count = 0;
  private frustum: THREE.Frustum | null = null;
  private readonly viewPos = new THREE.Vector3();
  private maxDistSq = Infinity;

  constructor(readonly capacity: number, opts: CharacterCrowdOptions = {}) {
    // Each crowd wraps the shared vertex buffers with its own instance buffers
    const base = getCharacterGeometry();
    const geo = new THREE.BufferGeometry();
    geo.index = base.index;
    for (const [name, attr] of Object.entries(base.attributes)) geo.setAttribute(name, attr);
    geo.boundingSphere = base.boundingSphere;
    const inst = (size: number): THREE.InstancedBufferAttribute => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(capacity * size), size);
      a.setUsage(THREE.DynamicDrawUsage);
      return a;
    };
    this.limbs = inst(4);
    this.limbs2 = inst(4);
    this.style = inst(4);
    this.colA = inst(4);
    this.colB = inst(4);
    geo.setAttribute('iLimbs', this.limbs);
    geo.setAttribute('iLimbs2', this.limbs2);
    geo.setAttribute('iStyle', this.style);
    geo.setAttribute('iColA', this.colA);
    geo.setAttribute('iColB', this.colB);
    this.lookData = new Float32Array(capacity * LOOK_STRIDE);

    this.mesh = new THREE.InstancedMesh(geo, getCharacterMaterial(), capacity);
    this.mesh.name = opts.name ?? 'storybook_characters';
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.count = 0;

    this.outline = new THREE.InstancedMesh(geo, getCharacterOutlineMaterial(opts.outlineThickness ?? 0.02), capacity);
    this.outline.instanceMatrix = this.mesh.instanceMatrix;
    this.outline.frustumCulled = false;
    this.outline.count = 0;
    this.outline.name = `${this.mesh.name}_outline`;
    this.mesh.add(this.outline);
    registerOutline(this.outline, this.mesh);
  }

  /** Stores how character `id` looks (0 <= id < capacity). */
  setLook(id: number, look: CharacterLook): void {
    const c = look.colours;
    const o = id * LOOK_STRIDE;
    const d = this.lookData;
    d[o] = look.body;
    d[o + 1] = look.hat;
    d[o + 2] = look.sash;
    d[o + 3] = look.extras;
    d[o + 4] = c.coat & 0xffffff;
    d[o + 5] = c.lower & 0xffffff;
    d[o + 6] = c.skin & 0xffffff;
    d[o + 7] = c.hat & 0xffffff;
    d[o + 8] = c.hair & 0xffffff;
    d[o + 9] = c.accent & 0xffffff;
    d[o + 10] = c.cape & 0xffffff;
    d[o + 11] = c.shirt & 0xffffff;
    d[o + 12] = (look.skirtPattern ?? 0) + 16 * (look.capePattern ?? 0);
  }

  /** Changes only the sash of a stored look (a citizen won over to the cause). */
  setSash(id: number, sash: CharPatternId): void {
    this.lookData[id * LOOK_STRIDE + 2] = sash;
  }

  /**
   * Culls pushed characters against this camera's view and draw distance. Pass null to
   * draw everyone pushed (the player). The crowd must sit at the world origin.
   */
  setView(camera: THREE.Camera | null, maxDistance = Infinity): void {
    if (!camera) {
      this.frustum = null;
      return;
    }
    this.frustum ??= new THREE.Frustum();
    camera.updateMatrixWorld();
    const pm = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(pm);
    this.viewPos.setFromMatrixPosition(camera.matrixWorld);
    this.maxDistSq = maxDistance * maxDistance;
  }

  begin(): void {
    this.count = 0;
  }

  /**
   * Adds character `id` this frame. Returns false if it was culled. Leg and arm angles
   * are pitches; rolls lift the arms sideways; headYaw turns the head.
   */
  push(
    id: number,
    matrix: THREE.Matrix4,
    leftLeg: number,
    rightLeg: number,
    leftArm: number,
    rightArm: number,
    leftRoll = 0,
    rightRoll = 0,
    headYaw = 0,
  ): boolean {
    if (this.count >= this.capacity) return false;
    if (this.frustum) {
      const e = matrix.elements;
      const dx = e[12] - this.viewPos.x;
      const dz = e[14] - this.viewPos.z;
      if (dx * dx + dz * dz > this.maxDistSq) return false;
      cullSphere.center.set(e[12], e[13] + 0.9, e[14]);
      cullSphere.radius = 1.4;
      if (!this.frustum.intersectsSphere(cullSphere)) return false;
    }
    const n = this.count;
    this.mesh.setMatrixAt(n, matrix);
    this.limbs.setXYZW(n, leftLeg, rightLeg, leftArm, rightArm);
    const d = this.lookData;
    const o = id * LOOK_STRIDE;
    this.limbs2.setXYZW(n, leftRoll, rightRoll, headYaw, d[o + 12]);
    this.style.setXYZW(n, d[o], d[o + 1], d[o + 2], d[o + 3]);
    this.colA.setXYZW(n, d[o + 4], d[o + 5], d[o + 6], d[o + 7]);
    this.colB.setXYZW(n, d[o + 8], d[o + 9], d[o + 10], d[o + 11]);
    this.count = n + 1;
    return true;
  }

  end(): void {
    const n = this.count;
    this.mesh.count = n;
    this.outline.count = n;
    for (const a of [this.mesh.instanceMatrix, this.limbs, this.limbs2, this.style, this.colA, this.colB]) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, n * a.itemSize);
      a.needsUpdate = true;
    }
  }

  /** Characters drawn this frame. */
  get drawn(): number {
    return this.count;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
  }
}

/**
 * Where the right hand is, in the character's own space, for a given right-arm pitch and
 * roll: lets the player hold a megaphone or placard that follows the shader-driven arm.
 */
export function rightHandTransform(pitch: number, roll: number, target: THREE.Object3D): void {
  target.position.copy(CHAR_PIVOTS.rightShoulder);
  target.rotation.set(pitch, 0, roll, 'XYZ');
}
