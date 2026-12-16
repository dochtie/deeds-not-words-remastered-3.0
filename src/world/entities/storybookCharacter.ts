import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { paintFace } from '../faceTexture';
import { ensureOutlineNormals, registerOutline } from '../outline';

/**
 * Storybook characters: every person in the game (the player, citizens, constables,
 * Inspector MacLeod, mission givers, Parliament members and the marchers) is drawn from
 * ONE shared, richly sculpted Edwardian geometry with per-part PBR materials and
 * two-bone vertex-shader articulation (shoulders + elbows, hips + knees, skirt flow,
 * torso counter-twist and head yaw).
 *
 * All crowds remain a single draw call (+1 ink outline), keeping the Chromebook 60 FPS
 * budget intact while elevating characters from peg dolls to tailored 1909 storybook
 * figures with pleated skirts, lapels, waistcoats, epaulettes, spectacles, rosettes,
 * watch chains, sculpted hair and expressive portrait faces.
 *
 * Space: metres, feet on y = 0, facing +Z, the character's left hand on +X. Angles
 * follow three.js Euler 'XYZ' (pitch about X, then roll about Z): a positive leg pitch
 * swings the foot backwards, an arm pitch of about -2.6 raises it overhead.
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

export const CharExtra = {
  cape: 1,
  creel: 2,
  moustache: 4,
  apron: 8,
  hood: 16,
  buttons: 32,
  glasses: 64,
  rosette: 128,
  watchChain: 256,
  beard: 512,
  handbag: 1024,
} as const;

/** Rows of the pattern strip in the character atlas (sashes, skirts, shawls, weaves). 0 = plain. */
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
  strawWeave: 10,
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

/** Joint positions; also used by player.ts and remotePlayers.ts to hang props off the right hand. */
export const CHAR_PIVOTS = {
  leftHip: new THREE.Vector3(0.095, 0.86, 0),
  rightHip: new THREE.Vector3(-0.095, 0.86, 0),
  leftShoulder: new THREE.Vector3(0.215, 1.32, 0),
  rightShoulder: new THREE.Vector3(-0.215, 1.32, 0),
  neck: new THREE.Vector3(0, 1.4, 0),
  waist: new THREE.Vector3(0, 0.97, 0),
} as const;

/** Distance from shoulder to the palm along the hanging arm. */
export const CHAR_ARM_LENGTH = 0.54;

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
const MODE_STRAW = 5;

// PBR surface presets: [roughness, metalness]
const MAT_WOOL: readonly [number, number] = [0.85, 0.0];
const MAT_LINEN: readonly [number, number] = [0.76, 0.0];
const MAT_SKIN: readonly [number, number] = [0.58, 0.0];
const MAT_HAIR: readonly [number, number] = [0.46, 0.04];
const MAT_SILK: readonly [number, number] = [0.36, 0.06];
const MAT_LEATHER: readonly [number, number] = [0.28, 0.08];
const MAT_BRASS: readonly [number, number] = [0.22, 0.86];
const MAT_STRAW: readonly [number, number] = [0.88, 0.0];

// Variant groups. Body groups carry a bit mask of the bodies they belong to.
const G_ALWAYS = 0;
const bodies = (...ids: CharBodyId[]): number => 1000 + ids.reduce<number>((m, id) => m | (1 << id), 0);
const hatGroup = (id: CharHatId): number => 2000 + id;
const extraGroup = (bit: number): number => 3000 + Math.round(Math.log2(bit));
const G_SASH = 4000;

const LADY = bodies(CharBody.lady);
const MEN = bodies(CharBody.gent, CharBody.constable, CharBody.worker);
const GENT = bodies(CharBody.gent);
const CONSTABLE = bodies(CharBody.constable);
const WORKER = bodies(CharBody.worker);

// ---------------------------------------------------------------------------------------------
// Sculpted Geometry Builders

interface PartSpec {
  part: number;
  slot: number;
  group: number;
  mode?: number;
  color?: THREE.ColorRepresentation;
  mat?: readonly [number, number];
  /** Scales the ink outline hull offset (0 = no outline bloat on tiny details like noses/glasses/buttons). */
  outlineScale?: number;
}

const tmpColor = new THREE.Color();

function tag(geo: THREE.BufferGeometry, spec: PartSpec): THREE.BufferGeometry {
  const g = geo;
  const existingColor = g.getAttribute('color') as THREE.BufferAttribute | undefined;
  for (const name of Object.keys(g.attributes)) {
    if (name !== 'position' && name !== 'normal' && name !== 'uv' && name !== 'color') {
      g.deleteAttribute(name);
    }
  }
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  if (!g.getAttribute('uv')) {
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count * 2), 2));
  }
  const n = g.getAttribute('position').count;
  if (!g.index) {
    const idx = n > 65535 ? new Uint32Array(n) : new Uint16Array(n);
    for (let i = 0; i < n; i += 1) idx[i] = i;
    g.setIndex(new THREE.BufferAttribute(idx, 1));
  }
  const col = new Float32Array(n * 3);
  const rig = new Float32Array(n * 4);
  const mat = new Float32Array(n * 2);
  tmpColor.set(spec.color ?? 0xffffff);
  const [rough, metal] = spec.mat ?? MAT_WOOL;
  for (let i = 0; i < n; i += 1) {
    const cr = existingColor ? existingColor.getX(i) : 1;
    const cg = existingColor ? existingColor.getY(i) : 1;
    const cb = existingColor ? existingColor.getZ(i) : 1;
    col[i * 3] = tmpColor.r * cr;
    col[i * 3 + 1] = tmpColor.g * cg;
    col[i * 3 + 2] = tmpColor.b * cb;
    rig[i * 4] = spec.part;
    rig[i * 4 + 1] = spec.slot;
    rig[i * 4 + 2] = spec.group;
    rig[i * 4 + 3] = spec.mode ?? MODE_PLAIN;
    mat[i * 2] = rough;
    mat[i * 2 + 1] = metal;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('aRig', new THREE.BufferAttribute(rig, 4));
  g.setAttribute('aMat', new THREE.BufferAttribute(mat, 2));
  ensureOutlineNormals(g);
  const outlineScale = spec.outlineScale ?? 1;
  if (outlineScale !== 1) {
    const on = g.getAttribute('aOutlineNormal') as THREE.BufferAttribute;
    for (let i = 0; i < on.count; i += 1) {
      on.setXYZ(i, on.getX(i) * outlineScale, on.getY(i) * outlineScale, on.getZ(i) * outlineScale);
    }
  }
  return g;
}

interface LoftRing {
  y: number;
  rx: number;
  rz: number;
  xOff?: number;
  zOff?: number;
  /** Subtle chest/bust fullness on front (+Z) and back contour (-Z). */
  frontPinch?: number;
  /** Radial drapery pleat amplitude (metres). */
  pleatAmp?: number;
  /** Number of pleats around full circle. */
  pleatCount?: number;
  /** Baked ambient occlusion / shade multiplier (0.7..1.08). */
  shade?: number;
  /** Custom UV V coordinate (defaults to normalized ring index). */
  v?: number;
}

interface LoftOptions {
  capBottom?: boolean;
  capTop?: boolean;
  phiStart?: number;
  phiLength?: number;
  uRepeat?: number;
  vRepeat?: number;
  /** Also emit an inward-facing inner shell (for open-front coats, capes & cutaway peplums). */
  doubleSided?: boolean;
  innerThickness?: number;
}

/**
 * Builds an anatomically contoured, outward-facing lofted mesh from bottom-to-top rings,
 * with optional drapery pleats, front cutaways, inner lining thickness, and baked
 * vertex ambient-occlusion shading inside every fold.
 */
function sculptLoft(rings: LoftRing[], segments: number, opts: LoftOptions = {}): THREE.BufferGeometry {
  const ordered = rings.length >= 2 && rings[0].y > rings[rings.length - 1].y ? [...rings].reverse() : rings;
  const phiStart = opts.phiStart ?? 0;
  const phiLength = opts.phiLength ?? Math.PI * 2;
  const closed = Math.abs(phiLength - Math.PI * 2) < 1e-4;
  const uRepeat = opts.uRepeat ?? 1;
  const vRepeat = opts.vRepeat ?? 1;
  const cols = segments + 1;
  const rows = ordered.length;

  const positions: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  const pushShell = (inset: number, flip: boolean, shadeScale: number): void => {
    const base = positions.length / 3;
    for (let i = 0; i < rows; i += 1) {
      const r = ordered[i];
      const vNorm = r.v ?? (rows > 1 ? i / (rows - 1) : 0);
      const xOff = r.xOff ?? 0;
      const zOff = r.zOff ?? 0;
      const pleatAmp = r.pleatAmp ?? 0;
      const pleatCount = r.pleatCount ?? 10;
      const baseShade = (r.shade ?? 1) * shadeScale;
      const frontPinch = r.frontPinch ?? 0;

      for (let j = 0; j < cols; j += 1) {
        const uFrac = j / segments;
        const theta = phiStart + uFrac * phiLength;
        const sinT = Math.sin(theta);
        const cosT = Math.cos(theta);
        const pleatWave = pleatAmp !== 0 ? Math.cos(theta * pleatCount) : 0;
        const radialPleat = pleatAmp * pleatWave;
        const rx = Math.max(0.002, r.rx + radialPleat - inset);
        const rz = Math.max(0.002, r.rz + radialPleat * 0.9 - inset);
        const frontShift = cosT > 0 ? frontPinch * cosT * cosT : 0;
        const px = xOff + rx * sinT;
        const pz = zOff + rz * cosT + frontShift;
        positions.push(px, r.y, pz);
        uvs.push(uFrac * uRepeat, vNorm * vRepeat);

        // Darken pleat troughs and subtle side/back AO for painterly storybook depth
        const pleatShade = pleatAmp !== 0 ? 1 + pleatWave * 0.085 : 1;
        const sh = Math.max(0.55, Math.min(1.08, baseShade * pleatShade));
        colors.push(sh, sh, sh);
      }
    }

    for (let i = 0; i < rows - 1; i += 1) {
      for (let j = 0; j < segments; j += 1) {
        const a = base + i * cols + j;
        const b = base + i * cols + j + 1;
        const c = base + (i + 1) * cols + j;
        const d = base + (i + 1) * cols + j + 1;
        if (flip) {
          indices.push(a, d, b, a, c, d);
        } else {
          indices.push(a, b, d, a, d, c);
        }
      }
    }

    if (closed && !flip) {
      if (opts.capBottom) {
        const r0 = ordered[0];
        const centerIdx = positions.length / 3;
        const sh = Math.max(0.55, (r0.shade ?? 1) * 0.78);
        positions.push(r0.xOff ?? 0, r0.y, r0.zOff ?? 0);
        uvs.push(0.5, 0);
        colors.push(sh, sh, sh);
        for (let j = 0; j < segments; j += 1) {
          indices.push(centerIdx, base + j + 1, base + j);
        }
      }
      if (opts.capTop) {
        const rTop = ordered[rows - 1];
        const centerIdx = positions.length / 3;
        const topRow = base + (rows - 1) * cols;
        const sh = Math.min(1.06, (rTop.shade ?? 1) * 1.02);
        positions.push(rTop.xOff ?? 0, rTop.y, rTop.zOff ?? 0);
        uvs.push(0.5, 1);
        colors.push(sh, sh, sh);
        for (let j = 0; j < segments; j += 1) {
          indices.push(centerIdx, topRow + j, topRow + j + 1);
        }
      }
    }
  };

  pushShell(0, false, 1);
  if (opts.doubleSided) {
    const thick = opts.innerThickness ?? 0.012;
    const outerBase = 0;
    const innerBase = positions.length / 3;
    pushShell(thick, true, 0.74);
    // Stitch the open vertical edges & bottom hem so open-front coats look tailored, not paper-thin
    if (!closed) {
      for (let i = 0; i < rows - 1; i += 1) {
        // Left vertical edge (j = 0)
        const oa = outerBase + i * cols;
        const oc = outerBase + (i + 1) * cols;
        const ia = innerBase + i * cols;
        const ic = innerBase + (i + 1) * cols;
        indices.push(oa, oc, ic, oa, ic, ia);
        // Right vertical edge (j = segments)
        const ob = outerBase + i * cols + segments;
        const od = outerBase + (i + 1) * cols + segments;
        const ib = innerBase + i * cols + segments;
        const id = innerBase + (i + 1) * cols + segments;
        indices.push(ob, ib, id, ob, id, od);
      }
    }
    // Bottom hem rim
    for (let j = 0; j < segments; j += 1) {
      const oa = outerBase + j;
      const ob = outerBase + j + 1;
      const ia = innerBase + j;
      const ib = innerBase + j + 1;
      indices.push(oa, ia, ib, oa, ib, ob);
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

function ellipsoid(
  rx: number,
  ry: number,
  rz: number,
  x: number,
  y: number,
  z: number,
  w = 10,
  h = 7,
  rotX = 0,
  rotY = 0,
  rotZ = 0,
): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(1, w, h);
  g.scale(rx, ry, rz);
  if (rotX) g.rotateX(rotX);
  if (rotY) g.rotateY(rotY);
  if (rotZ) g.rotateZ(rotZ);
  g.translate(x, y, z);
  return g;
}

function cylinder(
  rTop: number,
  rBottom: number,
  h: number,
  seg: number,
  x: number,
  y: number,
  z: number,
  open = false,
): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(rTop, rBottom, h, seg, 1, open);
  g.translate(x, y, z);
  return g;
}

function box(w: number, h: number, d: number, x: number, y: number, z: number, rotX = 0, rotY = 0, rotZ = 0): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rotX) g.rotateX(rotX);
  if (rotY) g.rotateY(rotY);
  if (rotZ) g.rotateZ(rotZ);
  g.translate(x, y, z);
  return g;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Sculpted humanoid head derived from SphereGeometry so UV mapping (u = 0.25 -> +Z)
 * matches paintFace() seamlessly while carving a real jawline, chin, cheeks, temples,
 * brow plane and subtle vertex AO instead of a round peg ball.
 */
function buildSculptedHead(centerY: number): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(1, 14, 10);
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const col = new Float32Array(pos.count * 3);
  const rx = 0.148;
  const ry = 0.172;
  const rz = 0.156;

  for (let i = 0; i < pos.count; i += 1) {
    const ux = pos.getX(i);
    const uy = pos.getY(i);
    const uz = pos.getZ(i);

    // Taper jaw & chin smoothly below cheekbones
    const jawT = smoothstep(-0.08, -0.88, uy);
    const jawNarrow = 1 - 0.3 * jawT;
    // Slight temple narrowing above ears for refined skull silhouette
    const templeT = smoothstep(0.1, 0.55, uy) * smoothstep(0.55, 0.92, Math.abs(ux));
    let x = ux * rx * jawNarrow * (1 - 0.05 * templeT);
    let y = uy * ry;
    let z = uz * rz;

    // Gentle chin projection on lower front, pull skull base inward at rear
    if (uz > 0) {
      const chinMask = smoothstep(-0.28, -0.82, uy) * smoothstep(0.25, 0.85, uz);
      z += 0.015 * chinMask;
      y -= 0.008 * chinMask;
      // Subtle cheekbone contour & brow plane
      const cheekMask = Math.exp(-Math.pow((uy + 0.1) / 0.24, 2)) * smoothstep(0.2, 0.75, Math.abs(ux)) * uz;
      x += Math.sign(ux) * 0.007 * cheekMask;
      const browMask = Math.exp(-Math.pow((uy - 0.24) / 0.14, 2)) * smoothstep(0.5, 0.95, uz);
      z += 0.006 * browMask;
    } else {
      const napeT = smoothstep(-0.1, -0.85, uy) * smoothstep(0.1, 0.85, -uz);
      z += 0.022 * napeT; // pull back of lower jaw inward toward neck
    }

    pos.setXYZ(i, x, y + centerY, z);

    // Soft painterly vertex AO: gently darker under chin/jaw & nape, warm light on forehead
    const underChinAO = 1 - 0.16 * smoothstep(-0.25, -0.92, uy);
    const topWarmth = 1 + 0.03 * smoothstep(0.15, 0.85, uy);
    const sh = underChinAO * topWarmth;
    col[i * 3] = sh;
    col[i * 3 + 1] = sh * 0.99;
    col[i * 3 + 2] = sh * 0.98;
  }

  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

/**
 * Sculpted Edwardian laced ankle boot / Oxford shoe with rounded toe cap, instep vamp,
 * low heel block and ground-flush sole (y = 0.00..0.11).
 */
function buildSculptedBoot(x: number, isLady: boolean): THREE.BufferGeometry[] {
  const w = isLady ? 0.048 : 0.062;
  const h = isLady ? 0.045 : 0.054;
  const len = isLady ? 0.092 : 0.122;
  const zMid = isLady ? 0.022 : 0.042;
  const ankle = sculptLoft(
    [
      { y: 0.03, rx: w * 0.96, rz: w * 1.04, zOff: -0.005, shade: 0.9 },
      { y: 0.085, rx: w * 0.9, rz: w * 0.96, zOff: -0.008, shade: 0.95 },
      { y: isLady ? 0.145 : 0.125, rx: w * 0.86, rz: w * 0.9, zOff: -0.008, shade: 0.86 },
    ],
    7,
    { capTop: true },
  );
  ankle.translate(x, 0, 0);

  // Sculpted foot vamp & rounded toe box
  const vamp = ellipsoid(w, h, len, x, h + 0.012, zMid, 7, 5);
  // Crisp sole platform sitting flush at y = 0.00
  const sole = sculptLoft(
    [
      { y: 0.0, rx: w * 1.02, rz: len * 0.96, zOff: zMid, shade: 0.72 },
      { y: 0.024, rx: w * 1.04, rz: len * 0.98, zOff: zMid, shade: 0.82 },
    ],
    8,
    { capBottom: true, capTop: true },
  );
  sole.translate(x, 0, 0);

  // Subtle Edwardian heel block at rear
  const heel = box(w * 1.35, 0.028, 0.055, x, 0.014, -0.025);
  return [ankle, vamp, sole, heel];
}

/**
 * Sculpted tailored sleeve + elbow transition + cuffed wrist (aligned with CHAR_PIVOTS
 * shoulders and the shader's elbow bend at y = 1.07).
 */
function buildSculptedSleeve(x: number, yTop: number, isLady: boolean): THREE.BufferGeometry {
  const rings: LoftRing[] = isLady
    ? [
        { y: yTop - 0.455, rx: 0.042, rz: 0.044, xOff: x, shade: 0.86 }, // wrist
        { y: yTop - 0.37, rx: 0.049, rz: 0.05, xOff: x, shade: 0.94 }, // mid forearm
        { y: yTop - 0.25, rx: 0.058, rz: 0.059, xOff: x, shade: 0.92 }, // elbow
        { y: yTop - 0.14, rx: 0.072, rz: 0.074, xOff: x, shade: 0.98 }, // tapered puff
        { y: yTop - 0.05, rx: 0.092, rz: 0.09, xOff: x, shade: 1.04 }, // Edwardian leg-of-mutton puff
        { y: yTop + 0.025, rx: 0.064, rz: 0.064, xOff: x - Math.sign(x) * 0.025, shade: 1.0 }, // shoulder seam
      ]
    : [
        { y: yTop - 0.455, rx: 0.048, rz: 0.05, xOff: x, shade: 0.88 }, // wrist
        { y: yTop - 0.35, rx: 0.056, rz: 0.058, xOff: x, shade: 0.95 }, // forearm
        { y: yTop - 0.25, rx: 0.062, rz: 0.064, xOff: x, shade: 0.93 }, // elbow
        { y: yTop - 0.12, rx: 0.072, rz: 0.074, xOff: x, shade: 0.99 }, // bicep
        { y: yTop - 0.01, rx: 0.078, rz: 0.078, xOff: x - Math.sign(x) * 0.012, shade: 1.04 }, // tailored shoulder cap
        { y: yTop + 0.032, rx: 0.052, rz: 0.052, xOff: x - Math.sign(x) * 0.032, shade: 1.0 },
      ];
  return sculptLoft(rings, 8, { capBottom: true, capTop: true });
}

/** Sculpted hand (palm + slightly cupped fingers + angled thumb silhouette). */
function buildSculptedHand(x: number, yWrist: number, side: number): THREE.BufferGeometry[] {
  const palm = ellipsoid(0.038, 0.048, 0.028, x, yWrist - 0.048, 0.006, 6, 4);
  const fingers = ellipsoid(0.032, 0.04, 0.022, x, yWrist - 0.088, 0.012, 5, 4, -0.18);
  const thumb = ellipsoid(0.017, 0.03, 0.018, x - side * 0.028, yWrist - 0.048, 0.026, 5, 3, -0.25, 0, side * 0.35);
  return [palm, fingers, thumb];
}

/** Sculpted articulated trouser leg (hip -> contoured thigh -> subtle knee -> tapered cuff). */
function buildSculptedTrouserLeg(x: number): THREE.BufferGeometry {
  return sculptLoft(
    [
      { y: 0.1, rx: 0.064, rz: 0.068, xOff: x, zOff: 0.004, shade: 0.84 }, // cuff above boot
      { y: 0.24, rx: 0.068, rz: 0.072, xOff: x, zOff: -0.002, shade: 0.92 }, // calf
      { y: 0.42, rx: 0.074, rz: 0.078, xOff: x, zOff: 0.004, shade: 0.96 }, // knee
      { y: 0.52, rx: 0.078, rz: 0.082, xOff: x, zOff: 0.006, shade: 0.98 }, // upper knee
      { y: 0.72, rx: 0.086, rz: 0.09, xOff: x, zOff: 0.002, shade: 0.96 }, // thigh
      { y: 0.88, rx: 0.09, rz: 0.092, xOff: x, zOff: 0, shade: 0.88 }, // hip
    ],
    8,
    { capBottom: true, capTop: true },
  );
}

/** Sculpted wide undulating Edwardian picture hat brim (graceful dip & wave, never a flat disc). */
function buildPictureHatBrim(topY: number): THREE.BufferGeometry {
  const segs = 16;
  const rings: { r: number; yOff: number; wave: number; shade: number }[] = [
    { r: 0.145, yOff: 0.012, wave: 0.006, shade: 0.84 },
    { r: 0.23, yOff: 0.008, wave: 0.016, shade: 0.96 },
    { r: 0.325, yOff: -0.006, wave: 0.026, shade: 1.03 },
    { r: 0.345, yOff: -0.016, wave: 0.028, shade: 0.92 }, // rolled edge outer
    { r: 0.325, yOff: -0.026, wave: 0.026, shade: 0.76 }, // underside outer
    { r: 0.22, yOff: -0.012, wave: 0.015, shade: 0.7 }, // underside mid
    { r: 0.145, yOff: -0.008, wave: 0.005, shade: 0.66 }, // underside inner
  ];
  const cols = segs + 1;
  const positions: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i < rings.length; i += 1) {
    const rk = rings[i];
    for (let j = 0; j < cols; j += 1) {
      const u = j / segs;
      const theta = u * Math.PI * 2;
      const sinT = Math.sin(theta);
      const cosT = Math.cos(theta);
      // Graceful Edwardian asymmetrical upsweep on the left side + soft front/back dip
      const yWave = rk.wave * (Math.cos(theta * 2) * 0.55 + sinT * 0.65);
      const px = rk.r * sinT * 1.04;
      const pz = rk.r * cosT * 0.98;
      positions.push(px, topY - 0.055 + rk.yOff + yWave, pz - 0.015);
      uvs.push(u, i / (rings.length - 1));
      colors.push(rk.shade, rk.shade, rk.shade);
    }
  }
  for (let i = 0; i < rings.length - 1; i += 1) {
    for (let j = 0; j < segs; j += 1) {
      const a = i * cols + j;
      const b = i * cols + j + 1;
      const c = (i + 1) * cols + j;
      const d = (i + 1) * cols + j + 1;
      // Profile goes radially outward on top then inward on bottom -> (a, d, b), (a, c, d) faces up on top & down on bottom
      indices.push(a, d, b, a, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

const BOOT = 0x261e19;
const BOOT_DARK = 0x18161a;
const STOCKING = 0x3a2e2a;
const WICKER = 0xa27a46;
const WICKER_DARK = 0x6b4e2b;
const GOLD = 0xd9a83c;
const LEATHER_BAG = 0x4b2e22;

function buildCharacterGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const add = (spec: PartSpec, ...geos: THREE.BufferGeometry[]): void => {
    for (const g of geos) parts.push(tag(g, spec));
  };
  const L = CHAR_PIVOTS.leftShoulder;
  const R = CHAR_PIVOTS.rightShoulder;

  // =========================================================================================
  // 1. HEAD, EARS, SCULPTED NOSE, NECK & LAYERED HAIR (shared + body-tailored)
  // =========================================================================================
  const headY = 1.545;
  add(
    { part: PART_HEAD, slot: SLOT_SKIN, group: G_ALWAYS, mode: MODE_FACE, mat: MAT_SKIN, outlineScale: 0.78 },
    buildSculptedHead(headY),
  );
  // Sculpted nose bridge + tip (zero outline bloat so the face stays clean and portrait-like)
  add(
    { part: PART_HEAD, slot: SLOT_SKIN, group: G_ALWAYS, mat: MAT_SKIN, outlineScale: 0 },
    ellipsoid(0.02, 0.032, 0.024, 0, headY - 0.018, 0.154, 7, 5, -0.18),
    ellipsoid(0.023, 0.016, 0.018, 0, headY - 0.036, 0.16, 6, 4),
  );
  // Sculpted ears
  add(
    { part: PART_HEAD, slot: SLOT_SKIN, group: G_ALWAYS, mat: MAT_SKIN, outlineScale: 0.45 },
    ellipsoid(0.022, 0.038, 0.028, 0.146, headY - 0.01, -0.008, 6, 5, 0, -0.2, -0.08),
    ellipsoid(0.022, 0.038, 0.028, -0.146, headY - 0.01, -0.008, 6, 5, 0, 0.2, 0.08),
  );
  // Tapered anatomical neck transitioning into collar
  add(
    { part: PART_BODY, slot: SLOT_SKIN, group: G_ALWAYS, mat: MAT_SKIN, outlineScale: 0.55 },
    sculptLoft(
      [
        { y: 1.33, rx: 0.072, rz: 0.068, shade: 0.9 },
        { y: 1.4, rx: 0.056, rz: 0.056, shade: 0.94 },
        { y: 1.46, rx: 0.058, rz: 0.058, shade: 0.84 }, // soft AO under jaw
      ],
      10,
    ),
  );

  // ---- Ladies' Hair: 1909 Edwardian Gibson-Girl soft pompadour waves & braided chignon bun ----
  {
    const crown = new THREE.SphereGeometry(0.164, 12, 6, 0, Math.PI * 2, 0, Math.PI * 0.45);
    crown.scale(0.99, 1.1, 1.06);
    crown.translate(0, headY + 0.009, -0.008);

    const backSweep = new THREE.SphereGeometry(0.163, 10, 6, Math.PI * 0.9, Math.PI * 1.2, 0, Math.PI * 0.78);
    backSweep.scale(1.0, 1.08, 1.04);
    backSweep.translate(0, headY + 0.004, -0.01);

    // Billowing Gibson-girl side puffs framing the temples (peeking neatly below hat brims!)
    const leftWave = ellipsoid(0.066, 0.072, 0.095, 0.118, headY + 0.042, 0.018, 7, 5, 0.1, 0.28, -0.22);
    const rightWave = ellipsoid(0.066, 0.072, 0.095, -0.118, headY + 0.042, 0.018, 7, 5, 0.1, -0.28, 0.22);
    const leftPuff = ellipsoid(0.05, 0.058, 0.068, 0.132, headY - 0.012, -0.025, 6, 4, 0, 0.2, 0);
    const rightPuff = ellipsoid(0.05, 0.058, 0.068, -0.132, headY - 0.012, -0.025, 6, 4, 0, -0.2, 0);

    // Rich nape chignon bun tucked cleanly at the back so it never pokes through hats
    const chignon = ellipsoid(0.092, 0.076, 0.082, 0, headY + 0.018, -0.158, 8, 5);
    const chignonTwist = ellipsoid(0.062, 0.052, 0.056, 0, headY - 0.042, -0.168, 6, 4);
    add(
      { part: PART_HEAD, slot: SLOT_HAIR, group: LADY, mat: MAT_HAIR, outlineScale: 0.72 },
      crown,
      backSweep,
      leftWave,
      rightWave,
      leftPuff,
      rightPuff,
      chignon,
      chignonTwist,
    );
  }

  // ---- Men's Hair: Sculpted Edwardian side-parted hair with clean forehead clearance & sideburns ----
  {
    const manCrown = new THREE.SphereGeometry(0.165, 12, 6, 0, Math.PI * 2, 0, Math.PI * 0.41);
    manCrown.scale(0.98, 1.09, 1.06);
    manCrown.translate(0, headY + 0.012, -0.005);

    const manBack = new THREE.SphereGeometry(0.163, 10, 6, Math.PI * 0.92, Math.PI * 1.16, 0, Math.PI * 0.72);
    manBack.scale(0.98, 1.08, 1.04);
    manBack.translate(0, headY + 0.004, -0.01);

    // Sculpted side-parted top wave nestled smoothly above the crown
    const partSweep = ellipsoid(0.088, 0.036, 0.095, -0.025, headY + 0.16, 0.018, 7, 4, -0.08, 0.08, 0.12);
    // Tapered sideburns in front of the ears
    const sbL = ellipsoid(0.016, 0.044, 0.024, 0.142, headY + 0.004, 0.024, 5, 4, 0, 0, 0.08);
    const sbR = ellipsoid(0.016, 0.044, 0.024, -0.142, headY + 0.004, 0.024, 5, 4, 0, 0, -0.08);
    add(
      { part: PART_HEAD, slot: SLOT_HAIR, group: MEN, mat: MAT_HAIR, outlineScale: 0.65 },
      manCrown,
      manBack,
      partSweep,
      sbL,
      sbR,
    );
  }

  // =========================================================================================
  // 2. LADY: TAILORED 1909 JACKET, LAPELS, LACE BLOUSE, PEPLUM, PLEATED SKIRT & BOOTS
  // =========================================================================================
  // Contoured Edwardian jacket torso (structured shoulders -> bust -> trim waist)
  add(
    { part: PART_BODY, slot: SLOT_COAT, group: LADY, mat: MAT_WOOL },
    sculptLoft(
      [
        { y: 0.95, rx: 0.134, rz: 0.106, zOff: -0.006, shade: 0.84 }, // cinched waist
        { y: 1.06, rx: 0.146, rz: 0.114, zOff: 0.0, frontPinch: 0.012, shade: 0.94 }, // ribcage
        { y: 1.19, rx: 0.172, rz: 0.126, zOff: 0.006, frontPinch: 0.026, shade: 1.02 }, // chest contour
        { y: 1.31, rx: 0.194, rz: 0.118, zOff: -0.002, frontPinch: 0.01, shade: 1.04 }, // broad shoulder yoke
        { y: 1.375, rx: 0.142, rz: 0.092, zOff: -0.006, shade: 1.0 }, // collarbone
        { y: 1.4, rx: 0.074, rz: 0.072, zOff: -0.004, shade: 0.9 }, // collar base
      ],
      12,
      { capTop: true },
    ),
  );

  // Flared Edwardian jacket peplum on PART_SKIRT so it moves cleanly with the skirt with generous clearance
  add(
    { part: PART_SKIRT, slot: SLOT_COAT, group: LADY, mat: MAT_WOOL, outlineScale: 0.82 },
    sculptLoft(
      [
        { y: 0.78, rx: 0.242, rz: 0.208, zOff: -0.012, pleatAmp: 0.007, pleatCount: 8, shade: 0.88 },
        { y: 0.88, rx: 0.198, rz: 0.168, zOff: -0.008, pleatAmp: 0.004, pleatCount: 8, shade: 0.96 },
        { y: 0.97, rx: 0.148, rz: 0.12, zOff: -0.006, shade: 0.86 },
      ],
      12,
      { phiStart: 0.34, phiLength: Math.PI * 2 - 0.68, doubleSided: true, innerThickness: 0.008 },
    ),
  );

  // Tailored notched jacket lapels (flush, zero outline bloat) + shawl collar wrap around neck
  add(
    { part: PART_BODY, slot: SLOT_COAT, group: LADY, color: 0xe2e2e2, mat: MAT_WOOL, outlineScale: 0 },
    box(0.054, 0.21, 0.013, 0.062, 1.245, 0.128, -0.08, 0.28, -0.26),
    box(0.054, 0.21, 0.013, -0.062, 1.245, 0.128, -0.08, -0.28, 0.26),
    // Back collar roll
    sculptLoft(
      [
        { y: 1.375, rx: 0.088, rz: 0.084, zOff: -0.005, shade: 0.96 },
        { y: 1.425, rx: 0.095, rz: 0.09, zOff: -0.008, shade: 1.02 },
      ],
      9,
      { phiStart: 0.55, phiLength: Math.PI * 2 - 1.1, doubleSided: true, innerThickness: 0.008 },
    ),
  );

  // High-neck Edwardian lace blouse / chemisette tucked inside the V-lapels + jabot pleats
  add(
    { part: PART_BODY, slot: SLOT_SHIRT, group: LADY, mat: MAT_LINEN, outlineScale: 0.25 },
    sculptLoft(
      [
        { y: 1.375, rx: 0.069, rz: 0.068, shade: 0.96 },
        { y: 1.438, rx: 0.064, rz: 0.064, shade: 1.03 },
      ],
      8,
    ),
    ellipsoid(0.056, 0.115, 0.026, 0, 1.255, 0.132, 7, 5, -0.08),
    // Delicate vertical jabot ruffle folds
    ellipsoid(0.02, 0.085, 0.016, 0, 1.27, 0.149, 5, 4),
  );

  // Cameo brooch at the throat (gleaming metallic accent)
  add(
    { part: PART_BODY, slot: SLOT_ACCENT, group: LADY, mat: MAT_BRASS, outlineScale: 0 },
    ellipsoid(0.021, 0.025, 0.012, 0, 1.365, 0.144, 6, 4),
  );

  // Cinched waist belt & metallic buckle
  add(
    { part: PART_BODY, slot: SLOT_ACCENT, group: LADY, color: 0xcccccc, mat: MAT_LEATHER, outlineScale: 0.35 },
    sculptLoft(
      [
        { y: 0.945, rx: 0.15, rz: 0.122, zOff: -0.006, shade: 0.88 },
        { y: 0.992, rx: 0.15, rz: 0.122, zOff: -0.006, shade: 1.02 },
      ],
      12,
    ),
  );
  add(
    { part: PART_BODY, slot: SLOT_FIXED, group: LADY, color: GOLD, mat: MAT_BRASS, outlineScale: 0 },
    box(0.048, 0.044, 0.018, 0, 0.968, 0.121),
  );

  // 8-pleat gored 1909 Edwardian walking skirt (cleanly tapered under the peplum, zero clipping!)
  const ladySkirt = sculptLoft(
    [
      { y: 0.062, rx: 0.345, rz: 0.325, zOff: -0.02, pleatAmp: 0.022, pleatCount: 8, shade: 0.86 },
      { y: 0.27, rx: 0.298, rz: 0.28, zOff: -0.018, pleatAmp: 0.018, pleatCount: 8, shade: 0.94 },
      { y: 0.56, rx: 0.236, rz: 0.214, zOff: -0.014, pleatAmp: 0.012, pleatCount: 8, shade: 1.0 },
      { y: 0.82, rx: 0.17, rz: 0.144, zOff: -0.01, pleatAmp: 0.004, pleatCount: 8, shade: 0.94 },
      { y: 0.97, rx: 0.132, rz: 0.106, zOff: -0.006, pleatAmp: 0.001, pleatCount: 8, shade: 0.82 },
    ],
    16,
    { capBottom: true, uRepeat: 4, vRepeat: 2 },
  );
  add({ part: PART_SKIRT, slot: SLOT_LOWER, group: LADY, mode: MODE_SKIRT, mat: MAT_WOOL }, ladySkirt);

  // Stitched contrasting hem trim band
  add(
    { part: PART_SKIRT, slot: SLOT_LOWER, group: LADY, color: 0x9e9e9e, mat: MAT_WOOL, outlineScale: 0.45 },
    sculptLoft(
      [
        { y: 0.075, rx: 0.349, rz: 0.329, zOff: -0.02, pleatAmp: 0.022, pleatCount: 8, shade: 0.9 },
        { y: 0.122, rx: 0.339, rz: 0.319, zOff: -0.02, pleatAmp: 0.021, pleatCount: 8, shade: 0.98 },
      ],
      16,
    ),
  );
  // Subtle cream petticoat ruffle peeking beneath the walking skirt hem
  add(
    { part: PART_SKIRT, slot: SLOT_SHIRT, group: LADY, color: 0xeae5da, mat: MAT_LINEN, outlineScale: 0.25 },
    sculptLoft(
      [
        { y: 0.048, rx: 0.312, rz: 0.295, zOff: -0.018, pleatAmp: 0.012, pleatCount: 12, shade: 0.85 },
        { y: 0.074, rx: 0.305, rz: 0.288, zOff: -0.018, pleatAmp: 0.01, pleatCount: 12, shade: 0.92 },
      ],
      14,
    ),
  );

  // Lady legs (stockings + sculpted laced Edwardian ankle boots)
  for (const [part, x] of [
    [PART_LLEG, CHAR_PIVOTS.leftHip.x],
    [PART_RLEG, CHAR_PIVOTS.rightHip.x],
  ] as const) {
    add(
      { part, slot: SLOT_FIXED, group: LADY, color: STOCKING, mat: MAT_WOOL, outlineScale: 0.6 },
      cylinder(0.048, 0.042, 0.74, 7, x, 0.49, 0, true),
    );
    add(
      { part, slot: SLOT_FIXED, group: LADY, color: BOOT, mat: MAT_LEATHER, outlineScale: 0.7 },
      ...buildSculptedBoot(x, true),
    );
  }

  // Lady arms: Edwardian puffed sleeves, turned-back cuffs, lace wrist trim & sculpted hands
  for (const [part, p, s] of [
    [PART_LARM, L, 1],
    [PART_RARM, R, -1],
  ] as const) {
    const ax = p.x + s * 0.008;
    add({ part, slot: SLOT_COAT, group: LADY, mat: MAT_WOOL, outlineScale: 0.72 }, buildSculptedSleeve(ax, p.y, true));
    // Turned-back jacket cuff
    add(
      { part, slot: SLOT_COAT, group: LADY, color: 0xcdcdcd, mat: MAT_WOOL, outlineScale: 0.45 },
      sculptLoft(
        [
          { y: p.y - 0.46, rx: 0.048, rz: 0.05, xOff: ax, shade: 0.9 },
          { y: p.y - 0.405, rx: 0.052, rz: 0.053, xOff: ax, shade: 1.0 },
        ],
        8,
      ),
    );
    // Crisp white lace shirt cuff peeking out
    add(
      { part, slot: SLOT_SHIRT, group: LADY, mat: MAT_LINEN, outlineScale: 0.35 },
      cylinder(0.045, 0.048, 0.032, 8, ax, p.y - 0.474, 0, true),
    );
    // Sculpted hand
    add(
      { part, slot: SLOT_SKIN, group: LADY, mat: MAT_SKIN, outlineScale: 0.5 },
      ...buildSculptedHand(ax, p.y - 0.47, s),
    );
  }

  // =========================================================================================
  // 3. MEN (GENT, CONSTABLE, WORKER): TAILORED COATS, WAISTCOATS, EPAULETTES & TROUSERS
  // =========================================================================================
  // Broad sculpted male upper torso
  add(
    { part: PART_BODY, slot: SLOT_COAT, group: MEN, mat: MAT_WOOL },
    sculptLoft(
      [
        { y: 0.84, rx: 0.168, rz: 0.126, zOff: -0.004, shade: 0.86 }, // hips
        { y: 0.97, rx: 0.164, rz: 0.124, zOff: -0.004, shade: 0.92 }, // waist
        { y: 1.14, rx: 0.194, rz: 0.138, zOff: 0.004, frontPinch: 0.018, shade: 0.99 }, // ribcage
        { y: 1.29, rx: 0.224, rz: 0.138, zOff: 0.002, frontPinch: 0.012, shade: 1.04 }, // broad tailored shoulders
        { y: 1.365, rx: 0.162, rz: 0.104, zOff: -0.004, shade: 1.0 }, // trapezius
        { y: 1.4, rx: 0.082, rz: 0.078, zOff: -0.004, shade: 0.9 }, // collar base
      ],
      12,
      { capTop: true },
    ),
  );

  // ---- Gentleman: waistcoat front, wing-collar shirt, silk cravat, lapels, cutaway frock tails ----
  add(
    { part: PART_BODY, slot: SLOT_LOWER, group: GENT, color: 0xc8c8c8, mat: MAT_WOOL, outlineScale: 0 },
    sculptLoft(
      [
        { y: 0.94, rx: 0.102, rz: 0.036, zOff: 0.108, shade: 0.88 },
        { y: 1.15, rx: 0.106, rz: 0.042, zOff: 0.12, shade: 0.98 },
        { y: 1.25, rx: 0.088, rz: 0.036, zOff: 0.122, shade: 0.96 },
      ],
      7,
      { phiStart: -Math.PI * 0.45, phiLength: Math.PI * 0.9 },
    ),
  );
  // Crisp white shirt V-front & high wing collar
  add(
    { part: PART_BODY, slot: SLOT_SHIRT, group: GENT, mat: MAT_LINEN, outlineScale: 0.2 },
    sculptLoft(
      [
        { y: 1.372, rx: 0.074, rz: 0.072, shade: 0.96 },
        { y: 1.432, rx: 0.071, rz: 0.07, shade: 1.04 },
      ],
      8,
    ),
    ellipsoid(0.056, 0.105, 0.025, 0, 1.295, 0.14, 6, 4, -0.06),
  );
  // Knotted silk necktie / cravat
  add(
    { part: PART_BODY, slot: SLOT_ACCENT, group: GENT, mat: MAT_SILK, outlineScale: 0 },
    ellipsoid(0.022, 0.024, 0.018, 0, 1.355, 0.156, 5, 4),
    ellipsoid(0.024, 0.078, 0.015, 0, 1.275, 0.154, 5, 4),
  );
  // Tailored flush notched frock-coat lapels + sleek hip pocket welts (zero outline bloat)
  add(
    { part: PART_BODY, slot: SLOT_COAT, group: GENT, color: 0xe0e0e0, mat: MAT_WOOL, outlineScale: 0 },
    box(0.056, 0.24, 0.012, 0.072, 1.235, 0.138, -0.06, 0.3, -0.22),
    box(0.056, 0.24, 0.012, -0.072, 1.235, 0.138, -0.06, -0.3, 0.22),
    box(0.072, 0.02, 0.009, 0.122, 0.935, 0.092, 0, 0.56, 0),
    box(0.072, 0.02, 0.009, -0.122, 0.935, 0.092, 0, -0.56, 0),
  );
  // Wide-cutaway Edwardian frock-coat tails (trousers show cleanly in front with zero thigh clipping!)
  add(
    { part: PART_SKIRT, slot: SLOT_COAT, group: GENT, mat: MAT_WOOL, outlineScale: 0.82 },
    sculptLoft(
      [
        { y: 0.56, rx: 0.236, rz: 0.192, zOff: -0.016, pleatAmp: 0.006, pleatCount: 6, shade: 0.86 },
        { y: 0.76, rx: 0.214, rz: 0.168, zOff: -0.01, shade: 0.95 },
        { y: 0.96, rx: 0.176, rz: 0.136, zOff: -0.004, shade: 0.9 },
      ],
      12,
      { phiStart: 0.66, phiLength: Math.PI * 2 - 1.32, doubleSided: true, innerThickness: 0.01 },
    ),
  );

  // ---- Constable & Inspector MacLeod: Stand collar, epaulettes, Sam Browne belt, police tunic ----
  add(
    { part: PART_BODY, slot: SLOT_COAT, group: CONSTABLE, mat: MAT_WOOL, outlineScale: 0.55 },
    sculptLoft(
      [
        { y: 1.365, rx: 0.084, rz: 0.082, shade: 0.94 },
        { y: 1.438, rx: 0.08, rz: 0.078, shade: 1.02 },
      ],
      10,
    ),
  );
  // Crisp collar insignia trim + structured shoulder epaulettes (matching Inspector MacLeod's portrait!)
  add(
    { part: PART_BODY, slot: SLOT_ACCENT, group: CONSTABLE, mat: MAT_BRASS, outlineScale: 0 },
    box(0.07, 0.016, 0.016, 0, 1.402, 0.081),
    // Left & right epaulette straps with metallic piping & shoulder buttons
    box(0.095, 0.022, 0.056, 0.168, 1.358, -0.004, 0, 0, -0.28),
    box(0.095, 0.022, 0.056, -0.168, 1.358, -0.004, 0, 0, 0.28),
    ellipsoid(0.014, 0.014, 0.014, 0.132, 1.376, -0.004, 5, 3),
    ellipsoid(0.014, 0.014, 0.014, -0.132, 1.376, -0.004, 5, 3),
  );
  // Structured constable tunic skirt with clear thigh room
  add(
    { part: PART_SKIRT, slot: SLOT_COAT, group: CONSTABLE, mat: MAT_WOOL, outlineScale: 0.82 },
    sculptLoft(
      [
        { y: 0.62, rx: 0.224, rz: 0.18, zOff: -0.01, shade: 0.88 },
        { y: 0.79, rx: 0.2, rz: 0.156, zOff: -0.006, shade: 0.96 },
        { y: 0.96, rx: 0.174, rz: 0.134, zOff: -0.004, shade: 0.9 },
      ],
      12,
      { phiStart: 0.26, phiLength: Math.PI * 2 - 0.52, doubleSided: true, innerThickness: 0.01 },
    ),
  );
  // Heavy polished black leather duty belt + gleaming metallic buckle
  add(
    { part: PART_BODY, slot: SLOT_FIXED, group: CONSTABLE, color: 0x16161c, mat: MAT_LEATHER, outlineScale: 0.45 },
    sculptLoft(
      [
        { y: 0.935, rx: 0.176, rz: 0.136, zOff: -0.004, shade: 0.9 },
        { y: 0.992, rx: 0.176, rz: 0.136, zOff: -0.004, shade: 1.05 },
      ],
      12,
    ),
  );
  add(
    { part: PART_BODY, slot: SLOT_ACCENT, group: CONSTABLE, mat: MAT_BRASS, outlineScale: 0 },
    box(0.068, 0.06, 0.024, 0, 0.964, 0.138),
  );

  // ---- Worker: Open sack-coat lapels, collared work shirt, knotted neckerchief, rugged belt ----
  add(
    { part: PART_BODY, slot: SLOT_SHIRT, group: WORKER, mat: MAT_LINEN, outlineScale: 0.2 },
    ellipsoid(0.066, 0.108, 0.026, 0, 1.275, 0.132, 6, 4),
  );
  add(
    { part: PART_BODY, slot: SLOT_ACCENT, group: WORKER, mat: MAT_LINEN, outlineScale: 0.35 },
    // Neckerchief wrap around neck + front knot + dangling triangular scarf tails
    sculptLoft(
      [
        { y: 1.345, rx: 0.095, rz: 0.088, zOff: 0.004, shade: 0.92 },
        { y: 1.405, rx: 0.084, rz: 0.078, zOff: 0.002, shade: 1.04 },
      ],
      10,
    ),
    ellipsoid(0.032, 0.028, 0.028, 0, 1.355, 0.102, 5, 4),
    box(0.04, 0.09, 0.012, 0.018, 1.295, 0.142, -0.1, 0, -0.22),
    box(0.038, 0.078, 0.012, -0.022, 1.3, 0.14, -0.1, 0, 0.25),
  );
  add(
    { part: PART_BODY, slot: SLOT_COAT, group: WORKER, color: 0xdadada, mat: MAT_WOOL, outlineScale: 0 },
    box(0.054, 0.21, 0.012, 0.074, 1.225, 0.134, -0.05, 0.28, -0.18),
    box(0.054, 0.21, 0.012, -0.074, 1.225, 0.134, -0.05, -0.28, 0.18),
    // Flush low-profile utility pocket flaps
    box(0.072, 0.065, 0.009, 0.114, 0.94, 0.106, 0, 0.44, 0),
    box(0.072, 0.065, 0.009, -0.114, 0.94, 0.106, 0, -0.44, 0),
  );
  add(
    { part: PART_BODY, slot: SLOT_FIXED, group: WORKER, color: 0x3b2618, mat: MAT_LEATHER, outlineScale: 0.35 },
    sculptLoft(
      [
        { y: 0.87, rx: 0.172, rz: 0.132, zOff: -0.004, shade: 0.9 },
        { y: 0.916, rx: 0.172, rz: 0.132, zOff: -0.004, shade: 1.02 },
      ],
      12,
    ),
  );

  // ---- Men's Articulated Trousers, Boots & Suit Sleeves ----
  for (const [part, x] of [
    [PART_LLEG, CHAR_PIVOTS.leftHip.x],
    [PART_RLEG, CHAR_PIVOTS.rightHip.x],
  ] as const) {
    add({ part, slot: SLOT_LOWER, group: MEN, mat: MAT_WOOL, outlineScale: 0.82 }, buildSculptedTrouserLeg(x));
    add(
      { part, slot: SLOT_FIXED, group: bodies(CharBody.gent, CharBody.worker), color: BOOT, mat: MAT_LEATHER, outlineScale: 0.72 },
      ...buildSculptedBoot(x, false),
    );
    add(
      { part, slot: SLOT_FIXED, group: CONSTABLE, color: BOOT_DARK, mat: MAT_LEATHER, outlineScale: 0.72 },
      ...buildSculptedBoot(x, false),
    );
  }

  for (const [part, p, s] of [
    [PART_LARM, L, 1],
    [PART_RARM, R, -1],
  ] as const) {
    const ax = p.x + s * 0.012;
    add({ part, slot: SLOT_COAT, group: MEN, mat: MAT_WOOL, outlineScale: 0.72 }, buildSculptedSleeve(ax, p.y, false));
    // Crisp white dress shirt cuff (gents) & traditional striped constable duty cuff band
    add(
      { part, slot: SLOT_SHIRT, group: GENT, mat: MAT_LINEN, outlineScale: 0.3 },
      cylinder(0.049, 0.051, 0.036, 8, ax, p.y - 0.47, 0, true),
    );
    add(
      { part, slot: SLOT_SHIRT, group: CONSTABLE, color: 0xdce4f0, mat: MAT_LINEN, outlineScale: 0.3 },
      cylinder(0.053, 0.053, 0.032, 8, ax, p.y - 0.42, 0, true),
    );
    add(
      { part, slot: SLOT_SKIN, group: MEN, mat: MAT_SKIN, outlineScale: 0.5 },
      ...buildSculptedHand(ax, p.y - 0.47, s),
    );
  }

  // =========================================================================================
  // 4. SUFFRAGE SASH: Contoured diagonal ribbon draped cleanly across chest + hip bow
  // =========================================================================================
  {
    const sashBand = new THREE.CylinderGeometry(0.205, 0.205, 0.092, 16, 1, true);
    sashBand.scale(1.07, 1, 0.8);
    sashBand.rotateZ(0.66);
    sashBand.translate(0.004, 1.15, 0.008);
    add({ part: PART_BODY, slot: SLOT_FIXED, group: G_SASH, mode: MODE_SASH, mat: MAT_SILK, outlineScale: 0.35 }, sashBand);

    // Draped ribbon knot & trailing fringed ends at the right hip
    const knot = ellipsoid(0.032, 0.034, 0.026, -0.165, 0.96, 0.058, 5, 4);
    const tail1 = box(0.05, 0.17, 0.012, -0.182, 0.86, 0.062, 0.05, 0.35, -0.12);
    const tail2 = box(0.044, 0.14, 0.012, -0.165, 0.875, 0.032, -0.05, 0.55, 0.08);
    add(
      { part: PART_BODY, slot: SLOT_FIXED, group: G_SASH, mode: MODE_SASH, mat: MAT_SILK, outlineScale: 0.25 },
      knot,
      tail1,
      tail2,
    );
  }

  // =========================================================================================
  // 5. PERIOD 1909 HATS (fitted cleanly to the sculpted head, zero hair poke-through)
  // =========================================================================================
  const top = headY + 0.172; // 1.717 m
  const H = (
    id: CharHatId,
    slot: number,
    mat: readonly [number, number],
    outlineScale: number,
    ...geos: THREE.BufferGeometry[]
  ): void => add({ part: PART_HEAD, slot, group: hatGroup(id), mat, outlineScale }, ...geos);

  // 1) Wide undulating Edwardian picture hat with sculpted ostrich plumes & silk roses
  {
    const brim = buildPictureHatBrim(top);
    const crown = sculptLoft(
      [
        { y: top - 0.045, rx: 0.165, rz: 0.168, zOff: -0.015, shade: 0.92 },
        { y: top + 0.032, rx: 0.152, rz: 0.155, zOff: -0.015, shade: 1.02 },
        { y: top + 0.072, rx: 0.11, rz: 0.112, zOff: -0.015, shade: 1.05 },
      ],
      16,
      { capTop: true },
    );
    const tilt = new THREE.Matrix4().makeRotationX(-0.11);
    for (const g of [brim, crown]) {
      g.translate(0, -(top - 0.045), 0.015);
      g.applyMatrix4(tilt);
      g.translate(0, top - 0.045, -0.015);
    }
    H(CharHat.picture, SLOT_HAT, MAT_WOOL, 0.82, brim, crown);

    const band = cylinder(0.167, 0.17, 0.042, 16, 0, top - 0.022, -0.015, true);
    band.rotateX(-0.11);
    // Layered sweeping Edwardian ostrich plumes (accent + cream highlight plume, like Pankhurst's portrait!)
    const plumeCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.08, top + 0.015, 0.05),
      new THREE.Vector3(0.17, top + 0.085, 0.0),
      new THREE.Vector3(0.24, top + 0.065, -0.14),
    ]);
    const plume1 = new THREE.TubeGeometry(plumeCurve, 10, 0.036, 7, false);
    const flower1 = ellipsoid(0.045, 0.036, 0.045, -0.135, top - 0.012, 0.088, 7, 5);
    const flower2 = ellipsoid(0.032, 0.026, 0.032, -0.095, top - 0.008, 0.122, 6, 4);
    H(CharHat.picture, SLOT_ACCENT, MAT_SILK, 0.45, band, plume1, flower1, flower2);

    const plume2 = ellipsoid(0.042, 0.026, 0.125, 0.185, top + 0.068, -0.055, 7, 5, -0.18, 0.35, -0.2);
    add(
      { part: PART_HEAD, slot: SLOT_SHIRT, group: hatGroup(CharHat.picture), mat: MAT_SILK, outlineScale: 0.35 },
      plume2,
    );
  }

  // 2) Crisp woven Edwardian straw boater with grosgrain ribbon & side bow
  {
    const brim = sculptLoft(
      [
        { y: top - 0.042, rx: 0.255, rz: 0.26, shade: 0.86 },
        { y: top - 0.022, rx: 0.258, rz: 0.263, shade: 1.03 },
      ],
      18,
      { capBottom: true, capTop: true, uRepeat: 4, vRepeat: 1 },
    );
    const crown = sculptLoft(
      [
        { y: top - 0.024, rx: 0.158, rz: 0.165, shade: 0.94 },
        { y: top + 0.064, rx: 0.154, rz: 0.161, shade: 1.04 },
        { y: top + 0.072, rx: 0.142, rz: 0.148, shade: 1.05 },
      ],
      16,
      { capTop: true, uRepeat: 3, vRepeat: 1 },
    );
    add(
      { part: PART_HEAD, slot: SLOT_HAT, group: hatGroup(CharHat.boater), mode: MODE_STRAW, mat: MAT_STRAW, outlineScale: 0.78 },
      brim,
      crown,
    );
    const band = cylinder(0.161, 0.162, 0.04, 16, 0, top + 0.0, 0, true);
    band.scale(1, 1, 1.04);
    const bowL = ellipsoid(0.028, 0.022, 0.036, 0.162, top, 0.035, 6, 4);
    const bowR = ellipsoid(0.028, 0.022, 0.036, 0.162, top, -0.028, 6, 4);
    H(CharHat.boater, SLOT_ACCENT, MAT_SILK, 0.35, band, bowL, bowR);
  }

  // 3) Sculpted 8-panel Edwardian tweed flat cap with stitched peak & crown button
  {
    const crown = new THREE.SphereGeometry(0.188, 14, 6, 0, Math.PI * 2, 0, Math.PI * 0.55);
    crown.scale(1.02, 0.44, 1.12);
    crown.rotateX(0.08);
    crown.translate(0, top - 0.045, 0.018);
    const peak = new THREE.CylinderGeometry(0.145, 0.148, 0.018, 10, 1, false, -Math.PI / 2, Math.PI);
    peak.scale(1.06, 1, 0.85);
    peak.rotateX(0.14);
    peak.translate(0, top - 0.054, 0.118);
    const btn = ellipsoid(0.014, 0.008, 0.014, 0, top + 0.034, 0.01, 5, 3);
    H(CharHat.flatCap, SLOT_HAT, MAT_WOOL, 0.72, crown, peak, btn);
  }

  // 4) Draped fishwife headscarf knotted cleanly at the nape
  {
    const scarf = new THREE.SphereGeometry(0.178, 14, 7, 0, Math.PI * 2, 0, Math.PI * 0.58);
    scarf.rotateX(-0.42);
    scarf.translate(0, headY + 0.008, -0.012);
    const knot = ellipsoid(0.052, 0.044, 0.046, 0, headY - 0.075, -0.172, 7, 5);
    H(CharHat.headscarf, SLOT_HAT, MAT_LINEN, 0.72, scarf, knot);
    H(
      CharHat.headscarf,
      SLOT_ACCENT,
      MAT_LINEN,
      0.4,
      ellipsoid(0.036, 0.088, 0.018, 0.034, headY - 0.15, -0.18, 6, 4, 0.12, 0, -0.12),
      ellipsoid(0.036, 0.08, 0.018, -0.034, headY - 0.145, -0.176, 6, 4, 0.12, 0, 0.12),
    );
  }

  // 5) Academic graduate mortarboard with bevelled board, cord & hanging tassel
  {
    const cap = sculptLoft(
      [
        { y: top - 0.072, rx: 0.164, rz: 0.168, shade: 0.88 },
        { y: top + 0.008, rx: 0.152, rz: 0.156, shade: 0.98 },
      ],
      14,
      { capTop: true },
    );
    const board = box(0.39, 0.022, 0.39, 0, top + 0.028, 0, -0.06, Math.PI / 4, 0);
    H(CharHat.mortarboard, SLOT_HAT, MAT_WOOL, 0.78, cap, board);
    const cord = box(0.18, 0.012, 0.012, 0.095, top + 0.042, 0.02, 0, -0.18, -0.05);
    const tassel = cylinder(0.01, 0.022, 0.145, 7, 0.188, top - 0.032, 0.045);
    const btn = ellipsoid(0.02, 0.012, 0.02, 0, top + 0.044, 0, 6, 4);
    H(CharHat.mortarboard, SLOT_ACCENT, MAT_SILK, 0.3, cord, tassel, btn);
  }

  // 6) Scottish Tam o' Shanter with slouching knitted crown, headband & toorie pom-pom
  {
    const crown = sculptLoft(
      [
        { y: top - 0.05, rx: 0.162, rz: 0.166, shade: 0.84 },
        { y: top - 0.005, rx: 0.232, rz: 0.232, xOff: 0.025, zOff: -0.015, shade: 1.02 },
        { y: top + 0.046, rx: 0.18, rz: 0.18, xOff: 0.025, zOff: -0.015, shade: 1.05 },
        { y: top + 0.062, rx: 0.06, rz: 0.06, xOff: 0.025, zOff: -0.015, shade: 1.02 },
      ],
      16,
      { capTop: true },
    );
    H(CharHat.tam, SLOT_HAT, MAT_WOOL, 0.75, crown);
    H(
      CharHat.tam,
      SLOT_ACCENT,
      MAT_WOOL,
      0.45,
      cylinder(0.165, 0.165, 0.038, 16, 0, top - 0.052, 0, true),
      ellipsoid(0.042, 0.038, 0.042, 0.025, top + 0.08, -0.015, 7, 5),
    );
  }

  // 7) Edwardian Bowler / Derby hat with curled rolled brim & silk band
  {
    const dome = new THREE.SphereGeometry(0.166, 16, 8, 0, Math.PI * 2, 0, Math.PI * 0.54);
    dome.scale(1.0, 0.96, 1.05);
    dome.translate(0, top - 0.032, 0);
    const brim = sculptLoft(
      [
        { y: top - 0.044, rx: 0.166, rz: 0.174, shade: 0.82 },
        { y: top - 0.046, rx: 0.228, rz: 0.236, shade: 0.94 },
        { y: top - 0.024, rx: 0.236, rz: 0.244, shade: 1.04 },
        { y: top - 0.016, rx: 0.224, rz: 0.232, shade: 0.96 },
      ],
      18,
      { doubleSided: true, innerThickness: 0.01 },
    );
    H(CharHat.bowler, SLOT_HAT, MAT_WOOL, 0.78, dome, brim);
    const band = cylinder(0.169, 0.169, 0.03, 16, 0, top - 0.018, 0, true);
    band.scale(1, 1, 1.05);
    H(CharHat.bowler, SLOT_ACCENT, MAT_SILK, 0.35, band);
  }

  // 8) Silk Edwardian Top Hat with subtle bell flare & curled side brim
  {
    const crown = sculptLoft(
      [
        { y: top - 0.042, rx: 0.152, rz: 0.16, shade: 0.92 },
        { y: top + 0.085, rx: 0.146, rz: 0.154, shade: 0.98 },
        { y: top + 0.22, rx: 0.162, rz: 0.17, shade: 1.04 },
      ],
      18,
      { capTop: true },
    );
    const brim = sculptLoft(
      [
        { y: top - 0.048, rx: 0.154, rz: 0.162, shade: 0.84 },
        { y: top - 0.048, rx: 0.232, rz: 0.24, shade: 0.96 },
        { y: top - 0.03, rx: 0.238, rz: 0.246, shade: 1.04 },
      ],
      18,
      { doubleSided: true, innerThickness: 0.01 },
    );
    H(CharHat.topHat, SLOT_HAT, MAT_SILK, 0.8, crown, brim);
    const band = cylinder(0.154, 0.154, 0.046, 16, 0, top - 0.015, 0, true);
    band.scale(1, 1, 1.05);
    H(CharHat.topHat, SLOT_ACCENT, MAT_SILK, 0.35, band);
  }

  // 9) Authentic 1909 British Bobby Custodian Helmet with comb, chinstrap, finial & star badge
  {
    const helmet = sculptLoft(
      [
        { y: top - 0.105, rx: 0.2, rz: 0.232, zOff: -0.005, shade: 0.82 }, // lower brim
        { y: top - 0.075, rx: 0.186, rz: 0.212, zOff: -0.005, shade: 0.9 },
        { y: top - 0.015, rx: 0.172, rz: 0.188, zOff: -0.008, shade: 0.96 },
        { y: top + 0.085, rx: 0.142, rz: 0.154, zOff: -0.008, shade: 1.02 },
        { y: top + 0.172, rx: 0.095, rz: 0.105, zOff: -0.008, shade: 1.04 },
        { y: top + 0.215, rx: 0.042, rz: 0.048, zOff: -0.008, shade: 1.04 },
      ],
      18,
      { capTop: true, doubleSided: true, innerThickness: 0.01 },
    );
    // Subtle raised comb spine over the crown
    const comb = box(0.022, 0.095, 0.16, 0, top + 0.155, -0.008);
    H(CharHat.helmet, SLOT_HAT, MAT_WOOL, 0.82, helmet, comb);

    // Metallic helmet star plate, top rose-finial & chinstrap band
    const badge = ellipsoid(0.046, 0.056, 0.014, 0, top + 0.025, 0.176, 8, 6);
    const badgeCore = ellipsoid(0.022, 0.022, 0.016, 0, top + 0.025, 0.184, 6, 4);
    const finial = ellipsoid(0.032, 0.024, 0.032, 0, top + 0.228, -0.008, 7, 5);
    H(CharHat.helmet, SLOT_ACCENT, MAT_BRASS, 0.2, badge, badgeCore, finial);
  }

  // 10) Arched Edwardian Poke-Bonnet with gathered brim & ribbon bow under the chin
  {
    const hood = new THREE.SphereGeometry(0.192, 14, 8, Math.PI * 0.92, Math.PI * 1.16, 0, Math.PI * 0.64);
    hood.rotateX(-0.22);
    hood.translate(0, headY + 0.015, -0.016);
    const brim = new THREE.TorusGeometry(0.172, 0.028, 6, 16, Math.PI * 1.12);
    brim.rotateZ(-Math.PI * 0.06);
    brim.rotateX(-0.26);
    brim.translate(0, headY + 0.03, 0.055);
    H(CharHat.bonnet, SLOT_HAT, MAT_WOOL, 0.76, hood, brim);
    H(
      CharHat.bonnet,
      SLOT_ACCENT,
      MAT_SILK,
      0.35,
      ellipsoid(0.042, 0.03, 0.026, 0.095, headY - 0.125, 0.092, 6, 4),
      box(0.022, 0.11, 0.012, 0.115, headY - 0.06, 0.072, 0, 0, 0.26),
      box(0.022, 0.11, 0.012, -0.115, headY - 0.06, 0.072, 0, 0, -0.26),
    );
  }

  // =========================================================================================
  // 6. EXTRAS (cape, creel, handlebar moustache, pleated apron, hood, double-row buttons,
  //    gold spectacles, suffrage rosette, watch/whistle chain, beard, leather handbag)
  // =========================================================================================

  // Cape / Scottish Shawl (wide pleated drape sweeping cleanly over puffed sleeves!)
  {
    const cape = sculptLoft(
      [
        { y: 0.94, rx: 0.39, rz: 0.305, zOff: -0.012, pleatAmp: 0.015, pleatCount: 10, shade: 0.86 },
        { y: 1.1, rx: 0.365, rz: 0.28, zOff: -0.01, pleatAmp: 0.011, pleatCount: 10, shade: 0.94 },
        { y: 1.24, rx: 0.34, rz: 0.245, zOff: -0.008, pleatAmp: 0.006, pleatCount: 10, shade: 0.99 },
        { y: 1.33, rx: 0.285, rz: 0.2, zOff: -0.006, pleatAmp: 0.002, pleatCount: 10, shade: 1.03 },
        { y: 1.395, rx: 0.105, rz: 0.096, zOff: -0.004, shade: 0.94 },
      ],
      16,
      { doubleSided: true, innerThickness: 0.009, uRepeat: 5, vRepeat: 1.5 },
    );
    add(
      { part: PART_BODY, slot: SLOT_CAPE, group: extraGroup(CharExtra.cape), mode: MODE_CAPE, mat: MAT_WOOL, outlineScale: 0.8 },
      cape,
    );
  }

  // Graduate's academic hood (shaped draped capelet with contrast edging)
  add(
    { part: PART_BODY, slot: SLOT_CAPE, group: extraGroup(CharExtra.hood), mat: MAT_SILK, outlineScale: 0.72 },
    sculptLoft(
      [
        { y: 1.2, rx: 0.245, rz: 0.195, zOff: -0.018, pleatAmp: 0.007, pleatCount: 8, shade: 0.92 },
        { y: 1.32, rx: 0.215, rz: 0.165, zOff: -0.01, shade: 1.02 },
        { y: 1.395, rx: 0.098, rz: 0.09, zOff: -0.004, shade: 0.95 },
      ],
      16,
      { doubleSided: true, innerThickness: 0.01 },
    ),
  );

  // Fishwife's woven wicker creel basket on the back + shoulder straps
  {
    const creel = sculptLoft(
      [
        { y: 0.83, rx: 0.145, rz: 0.125, zOff: -0.275, shade: 0.86 },
        { y: 1.02, rx: 0.168, rz: 0.142, zOff: -0.285, shade: 0.98 },
        { y: 1.23, rx: 0.195, rz: 0.165, zOff: -0.295, shade: 1.04 },
      ],
      14,
      { capBottom: true, doubleSided: true, innerThickness: 0.015, uRepeat: 4, vRepeat: 2 },
    );
    add(
      { part: PART_BODY, slot: SLOT_FIXED, group: extraGroup(CharExtra.creel), mode: MODE_STRAW, color: WICKER, mat: MAT_STRAW, outlineScale: 0.75 },
      creel,
    );
    const rim = new THREE.TorusGeometry(0.18, 0.018, 5, 14);
    rim.rotateX(Math.PI / 2);
    rim.scale(1.06, 1, 0.88);
    rim.translate(0, 1.235, -0.295);
    add(
      { part: PART_BODY, slot: SLOT_FIXED, group: extraGroup(CharExtra.creel), color: WICKER_DARK, mat: MAT_LEATHER, outlineScale: 0.5 },
      rim,
    );
  }

  // Sweeping Edwardian handlebar moustache (curved tapered horns — like Inspector MacLeod's portrait!)
  {
    const mkSide = (side: number): THREE.BufferGeometry => {
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, headY - 0.055, 0.156),
        new THREE.Vector3(side * 0.045, headY - 0.06, 0.154),
        new THREE.Vector3(side * 0.088, headY - 0.072, 0.132),
        new THREE.Vector3(side * 0.112, headY - 0.06, 0.118),
      ]);
      const tube = new THREE.TubeGeometry(curve, 8, 0.015, 6, false);
      return tube;
    };
    add(
      { part: PART_HEAD, slot: SLOT_HAIR, group: extraGroup(CharExtra.moustache), mat: MAT_HAIR, outlineScale: 0.35 },
      mkSide(1),
      mkSide(-1),
    );
  }

  // Pleated Edwardian market/housekeeper apron with waistband
  {
    const apron = sculptLoft(
      [
        { y: 0.17, rx: 0.338, rz: 0.318, zOff: -0.014, pleatAmp: 0.014, pleatCount: 10, shade: 0.9 },
        { y: 0.56, rx: 0.252, rz: 0.232, zOff: -0.008, pleatAmp: 0.009, pleatCount: 10, shade: 1.0 },
        { y: 0.95, rx: 0.154, rz: 0.128, zOff: -0.002, shade: 0.94 },
      ],
      14,
      { phiStart: -Math.PI * 0.34, phiLength: Math.PI * 0.68, doubleSided: true, innerThickness: 0.008, uRepeat: 2, vRepeat: 2 },
    );
    add({ part: PART_SKIRT, slot: SLOT_SHIRT, group: extraGroup(CharExtra.apron), mat: MAT_LINEN, outlineScale: 0.55 }, apron);
  }

  // Double-breasted gleaming brass/silver buttons (8 buttons in 2 crisp vertical columns!)
  for (let i = 0; i < 4; i += 1) {
    const y = 1.265 - i * 0.072;
    const z = 0.146 - i * 0.005;
    add(
      { part: PART_BODY, slot: SLOT_ACCENT, group: extraGroup(CharExtra.buttons), mat: MAT_BRASS, outlineScale: 0 },
      ellipsoid(0.013, 0.013, 0.009, 0.038, y, z, 6, 4),
      ellipsoid(0.013, 0.013, 0.009, -0.038, y, z, 6, 4),
    );
  }

  // Round gold-rimmed Edwardian spectacles (Dr Elsie Inglis & scholarly citizens/MPs!)
  {
    const rLens = 0.033;
    const eyeY = headY + 0.012;
    const eyeZ = 0.148;
    const leftRim = new THREE.TorusGeometry(rLens, 0.0046, 5, 14);
    leftRim.translate(0.049, eyeY, eyeZ);
    const rightRim = new THREE.TorusGeometry(rLens, 0.0046, 5, 14);
    rightRim.translate(-0.049, eyeY, eyeZ);
    const bridge = box(0.034, 0.007, 0.007, 0, eyeY + 0.006, eyeZ + 0.004);
    const templeL = box(0.007, 0.007, 0.135, 0.084, eyeY + 0.002, eyeZ - 0.068, 0, -0.32, 0);
    const templeR = box(0.007, 0.007, 0.135, -0.084, eyeY + 0.002, eyeZ - 0.068, 0, 0.32, 0);
    add(
      { part: PART_HEAD, slot: SLOT_FIXED, group: extraGroup(CharExtra.glasses), color: GOLD, mat: MAT_BRASS, outlineScale: 0 },
      leftRim,
      rightRim,
      bridge,
      templeL,
      templeR,
    );
  }

  // Suffrage rosette lapel badge with hanging ribbons (left chest — matches Pankhurst & Inglis portraits!)
  {
    const rx = 0.095;
    const ry = 1.245;
    const rz = 0.142;
    const outerRing = ellipsoid(0.034, 0.034, 0.012, rx, ry, rz, 9, 5, -0.08, 0.32, 0);
    const midWhite = ellipsoid(0.022, 0.022, 0.014, rx + 0.002, ry, rz + 0.004, 8, 4, -0.08, 0.32, 0);
    const centerDot = ellipsoid(0.011, 0.011, 0.015, rx + 0.003, ry, rz + 0.007, 6, 4);
    const rib1 = box(0.016, 0.068, 0.008, rx - 0.01, ry - 0.044, rz - 0.004, -0.08, 0.32, -0.16);
    const rib2 = box(0.016, 0.068, 0.008, rx + 0.012, ry - 0.044, rz - 0.006, -0.08, 0.32, 0.16);
    add(
      { part: PART_BODY, slot: SLOT_ACCENT, group: extraGroup(CharExtra.rosette), mat: MAT_SILK, outlineScale: 0 },
      outerRing,
      centerDot,
      rib1,
      rib2,
    );
    add(
      { part: PART_BODY, slot: SLOT_SHIRT, group: extraGroup(CharExtra.rosette), mat: MAT_SILK, outlineScale: 0 },
      midWhite,
    );
  }

  // Gleaming brass pocket-watch / police whistle chain draped across chest (MacLeod, Bobbies, Gents!)
  {
    const chainCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.038, 1.245, 0.152),
      new THREE.Vector3(-0.02, 1.185, 0.156),
      new THREE.Vector3(-0.085, 1.198, 0.142),
      new THREE.Vector3(-0.122, 1.232, 0.118),
    ]);
    const chain = new THREE.TubeGeometry(chainCurve, 10, 0.0065, 5, false);
    const whistle = cylinder(0.011, 0.011, 0.042, 6, -0.122, 1.235, 0.118);
    whistle.rotateZ(0.45);
    add(
      { part: PART_BODY, slot: SLOT_FIXED, group: extraGroup(CharExtra.watchChain), color: GOLD, mat: MAT_BRASS, outlineScale: 0 },
      chain,
      whistle,
    );
  }

  // Unified sculpted Edwardian gentleman/worker jaw-hugging trimmed beard
  {
    const jawBeard = sculptLoft(
      [
        { y: headY - 0.185, rx: 0.048, rz: 0.042, zOff: 0.088, shade: 0.84 }, // tapered chin tip
        { y: headY - 0.15, rx: 0.094, rz: 0.072, zOff: 0.074, shade: 0.94 }, // lower chin
        { y: headY - 0.105, rx: 0.128, rz: 0.098, zOff: 0.056, shade: 1.0 }, // jawline
        { y: headY - 0.06, rx: 0.142, rz: 0.114, zOff: 0.036, shade: 0.96 }, // cheek transition
      ],
      10,
      { phiStart: -Math.PI * 0.44, phiLength: Math.PI * 0.88, capBottom: true },
    );
    const chinFill = ellipsoid(0.064, 0.042, 0.052, 0, headY - 0.148, 0.098, 6, 4);
    add(
      { part: PART_HEAD, slot: SLOT_HAIR, group: extraGroup(CharExtra.beard), mat: MAT_HAIR, outlineScale: 0.35 },
      jawBeard,
      chinFill,
    );
  }

  // Structured Edwardian leather satchel / reticule carried on the left wrist (swings with left arm!)
  {
    const hx = L.x + 0.034;
    const hy = L.y - 0.535;
    const bagBody = sculptLoft(
      [
        { y: hy - 0.17, rx: 0.036, rz: 0.112, xOff: hx, zOff: 0.016, shade: 0.84 },
        { y: hy - 0.08, rx: 0.034, rz: 0.105, xOff: hx, zOff: 0.016, shade: 0.98 },
        { y: hy - 0.015, rx: 0.022, rz: 0.092, xOff: hx, zOff: 0.016, shade: 1.02 },
      ],
      8,
      { capBottom: true, capTop: true },
    );
    const handle = new THREE.TorusGeometry(0.048, 0.007, 4, 8, Math.PI);
    handle.rotateY(Math.PI / 2);
    handle.translate(hx, hy - 0.015, 0.016);
    add(
      { part: PART_LARM, slot: SLOT_FIXED, group: extraGroup(CharExtra.handbag), color: LEATHER_BAG, mat: MAT_LEATHER, outlineScale: 0.5 },
      bagBody,
      handle,
    );
    add(
      { part: PART_LARM, slot: SLOT_FIXED, group: extraGroup(CharExtra.handbag), color: GOLD, mat: MAT_BRASS, outlineScale: 0 },
      box(0.03, 0.016, 0.184, hx, hy - 0.016, 0.016),
    );
  }

  const merged = mergeGeometries(parts, false);
  if (!merged) throw new Error('storybook character: geometry merge failed');
  for (const p of parts) p.dispose();
  merged.computeBoundingSphere();
  return merged;
}

// ---------------------------------------------------------------------------------------------
// High-Resolution 1024x1024 Atlas: 4 illustrated faces (2x2 top half) + 10 crisp textile strips

const ATLAS = 1024;
const STRIP_TOP = 512;
const STRIP_H = 44;

function paintStrip(
  ctx: CanvasRenderingContext2D,
  row: number,
  draw: (x: number, y: number, w: number, h: number) => void,
): void {
  const y = STRIP_TOP + row * STRIP_H;
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, y, ATLAS, STRIP_H);
  ctx.clip();
  draw(0, y, ATLAS, STRIP_H);
  ctx.restore();
}

/** Subtle woven cloth grain overlay so sashes & textiles feel like real fabric, not plastic. */
function overlayFabricWeave(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, alpha = 0.08): void {
  ctx.save();
  ctx.fillStyle = `rgba(30, 20, 14, ${alpha})`;
  for (let gx = x; gx < x + w; gx += 4) ctx.fillRect(gx, y, 1, h);
  ctx.fillStyle = `rgba(255, 250, 240, ${alpha * 0.7})`;
  for (let gy = y; gy < y + h; gy += 4) ctx.fillRect(x, gy, w, 1);
  ctx.restore();
}

function bands(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  colours: string[],
  goldPiping = false,
): void {
  const bh = h / colours.length;
  colours.forEach((c, i) => {
    ctx.fillStyle = c;
    ctx.fillRect(x, y + i * bh, w, bh + 0.6);
  });
  if (goldPiping) {
    ctx.fillStyle = '#d9a83c';
    ctx.fillRect(x, y + 2, w, 2.5);
    ctx.fillRect(x, y + h - 4.5, w, 2.5);
  }
  overlayFabricWeave(ctx, x, y, w, h, 0.08);
}

function tartan(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  base: string,
  lines: { c: string; width: number; at: number }[],
  cell = 44,
): void {
  ctx.fillStyle = base;
  ctx.fillRect(x, y, w, h);
  ctx.globalAlpha = 0.56;
  for (const l of lines) {
    ctx.fillStyle = l.c;
    for (let cx = x; cx < x + w; cx += cell) ctx.fillRect(cx + l.at * cell, y, l.width, h);
    for (let cy = y; cy < y + h; cy += cell) ctx.fillRect(x, cy + l.at * cell, w, l.width);
  }
  ctx.globalAlpha = 1;
  overlayFabricWeave(ctx, x, y, w, h, 0.09);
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

  // 4 high-res (512x256) portrait faces arranged in a 2x2 grid in the top 1024x512 half:
  // (0,0) = lady, (1,0) = gent, (0,1) = constable, (1,1) = worker
  const face = document.createElement('canvas');
  face.width = 512;
  face.height = 256;
  const fctx = face.getContext('2d');
  if (fctx) {
    const faceSpecs: readonly { col: number; row: number; archetype: 'lady' | 'gent' | 'constable' | 'worker' }[] = [
      { col: 0, row: 0, archetype: 'lady' },
      { col: 1, row: 0, archetype: 'gent' },
      { col: 0, row: 1, archetype: 'constable' },
      { col: 1, row: 1, archetype: 'worker' },
    ];
    for (const fs of faceSpecs) {
      fctx.clearRect(0, 0, 512, 256);
      paintFace(fctx, 512, 256, { skin: '#ffffff', hair: null, archetype: fs.archetype });
      ctx.drawImage(face, fs.col * 512, fs.row * 256);
    }
  }

  paintStrip(ctx, CharPattern.wspu, (x, y, w, h) => bands(ctx, x, y, w, h, ['#5b1f7a', '#f6f1e4', '#1d7a43'], true));
  paintStrip(ctx, CharPattern.suffragist, (x, y, w, h) => bands(ctx, x, y, w, h, ['#b3261e', '#f6f1e4', '#1d7a43'], true));
  paintStrip(ctx, CharPattern.scottish, (x, y, w, h) =>
    tartan(ctx, x, y, w, h, '#1d5c3c', [
      { c: '#18264a', width: 12, at: 0.1 },
      { c: '#c0392b', width: 4, at: 0.7 },
      { c: '#e8d9a6', width: 2.5, at: 0.45 },
    ]),
  );
  paintStrip(ctx, CharPattern.wfl, (x, y, w, h) => bands(ctx, x, y, w, h, ['#1d7a43', '#f6f1e4', '#e0b030'], true));
  paintStrip(ctx, CharPattern.gudeCause, (x, y, w, h) =>
    bands(ctx, x, y, w, h, ['#5b1f7a', '#e8b53a', '#e8b53a', '#e8b53a', '#5b1f7a'], false),
  );
  paintStrip(ctx, CharPattern.fishSkirt, (x, y, w, h) => {
    for (let i = 0; i < w; i += 44) {
      ctx.fillStyle = '#c23a2c';
      ctx.fillRect(x + i, y, 22, h);
      ctx.fillStyle = '#f2e9d8';
      ctx.fillRect(x + i + 22, y, 13, h);
      ctx.fillStyle = '#2a4a8a';
      ctx.fillRect(x + i + 35, y, 9, h);
    }
    overlayFabricWeave(ctx, x, y, w, h, 0.08);
  });
  paintStrip(ctx, CharPattern.fishShawl, (x, y, w, h) =>
    tartan(
      ctx,
      x,
      y,
      w,
      h,
      '#1f3a7a',
      [
        { c: '#f2e9d8', width: 7, at: 0.2 },
        { c: '#f2e9d8', width: 2.5, at: 0.7 },
      ],
      24,
    ),
  );
  paintStrip(ctx, CharPattern.redTartan, (x, y, w, h) =>
    tartan(ctx, x, y, w, h, '#a61e22', [
      { c: '#14301f', width: 11, at: 0.15 },
      { c: '#111111', width: 4, at: 0.6 },
      { c: '#e8c060', width: 2, at: 0.85 },
    ]),
  );
  paintStrip(ctx, CharPattern.apronStripe, (x, y, w, h) => {
    ctx.fillStyle = '#f4efe4';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = '#5a7bb0';
    for (let i = 0; i < w; i += 16) ctx.fillRect(x + i, y, 5, h);
    overlayFabricWeave(ctx, x, y, w, h, 0.06);
  });
  paintStrip(ctx, CharPattern.strawWeave, (x, y, w, h) => {
    // Crisp woven boater straw / wicker pattern on a bright base (tinted by instance colour!)
    ctx.fillStyle = '#fbf7ec';
    ctx.fillRect(x, y, w, h);
    for (let gy = 0; gy < h; gy += 6) {
      const shift = (Math.floor(gy / 6) % 2) * 8;
      ctx.fillStyle = 'rgba(130, 96, 48, 0.22)';
      ctx.fillRect(x, y + gy, w, 1.5);
      for (let gx = shift; gx < w; gx += 16) {
        ctx.fillStyle = 'rgba(120, 86, 40, 0.18)';
        ctx.fillRect(x + gx, y + gy, 7, 4.5);
      }
    }
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

// ---------------------------------------------------------------------------------------------
// Shaders: Two-bone articulation (elbows + knees) + per-part PBR roughness/metalness + fabric weave

const RIG_VERTEX_HEADER = /* glsl */ `
attribute vec4 aRig;      // part, slot, group, uv mode
attribute vec2 aMat;      // roughness, metalness
attribute vec4 iLimbs;    // left leg, right leg, left arm, right arm (pitch)
attribute vec4 iLimbs2;   // left arm roll, right arm roll, head yaw, skirt + 16 * cape pattern
attribute vec4 iStyle;    // body, hat, sash pattern, extras mask
attribute vec4 iColA;     // packed RGB: coat, lower, skin, hat
attribute vec4 iColB;     // packed RGB: hair, accent, cape, shirt
varying vec2 vRigUv;
varying vec2 vRigMat;
varying vec3 vRigLocalPos;
flat varying float vRigMode;
flat varying float vRigRow;
flat varying vec2 vRigFaceOffset;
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
  vRigMat = aMat;
  vRigLocalPos = position;
  vRigMode = 0.0;
  vRigRow = 0.0;
  float fCol = mod(float(body), 2.0);
  float fRow = floor(float(body) / 2.0);
  vRigFaceOffset = vec2(fCol * 0.5, 0.75 - fRow * 0.25);

  if (!rigVisible(group, body, hat, sash, extras)) {
    rigPos = vec3(0.0);
    return;
  }

  // Subtle natural upper-body counter-twist against the walking stride
  float strideDiff = clamp((iLimbs.x - iLimbs.y) * 0.5, -1.0, 1.0);
  float torsoTwist = -strideDiff * 0.075;

  // Under a long walking skirt the legs take slightly shorter steps so boots stay inside the hem
  float stride = body == 0 ? 0.48 : 1.0;

  if (part == 0) {
    // Upper torso: gentle stride counter-twist above the waist
    float tw = smoothstep(0.92, 1.32, position.y);
    mat3 tRot = rigRotY(torsoTwist * tw);
    vec3 waist = vec3(0.0, 0.97, 0.0);
    rigRot = tRot;
    rigPos = tRot * (position - waist) + waist;
    rigNrm = rigRot * normal;
  } else if (part == 1 || part == 2) {
    float side = part == 1 ? 1.0 : -1.0;
    float hipPitch = (part == 1 ? iLimbs.x : iLimbs.y) * stride;
    vec3 hip = vec3(side * 0.095, 0.86, 0.0);
    vec3 knee = vec3(side * 0.095, 0.47, 0.0);
    float kneeW = smoothstep(0.53, 0.41, position.y);
    // Natural knee flexion on push-off (positive hipPitch) AND seated/pedalling knees (negative hipPitch)
    float kneeBend = clamp(max(0.0, hipPitch * 0.55) + max(0.0, (-hipPitch - 0.3) * 0.95), 0.0, 1.35);
    mat3 kRot = rigRotX(kneeBend * kneeW);
    mat3 hRot = rigRotX(hipPitch);
    vec3 pLocal = kRot * (position - knee) + knee;
    rigRot = hRot * kRot;
    rigPos = hRot * (pLocal - hip) + hip;
    rigNrm = rigRot * normal;
  } else if (part == 3 || part == 4) {
    float side = part == 3 ? 1.0 : -1.0;
    float armPitch = part == 3 ? iLimbs.z : iLimbs.w;
    float armRoll = part == 3 ? iLimbs2.x : iLimbs2.y;
    vec3 shoulder = vec3(side * 0.215, 1.32, 0.0);
    vec3 elbow = vec3(side * 0.222, 1.07, 0.0);
    float elbowW = smoothstep(1.13, 1.01, position.y);
    // Relaxed natural elbow bend + dynamic forward swing; releases smoothly when raising megaphone/placard
    float raiseRelease = smoothstep(-1.05, -1.65, armPitch);
    float elbowPitch = mix(-0.2 - clamp(-armPitch * 0.4, 0.0, 0.42), -0.05, raiseRelease);
    mat3 eRot = rigRotX(elbowPitch * elbowW);
    mat3 sRot = rigRotY(torsoTwist) * rigRotX(armPitch) * rigRotZ(armRoll);
    vec3 pLocal = eRot * (position - elbow) + elbow;
    rigRot = sRot * eRot;
    rigPos = sRot * (pLocal - shoulder) + shoulder;
    rigNrm = rigRot * normal;
  } else if (part == 5) {
    vec3 neck = vec3(0.0, 1.4, 0.0);
    rigRot = rigRotY(iLimbs2.z + torsoTwist * 0.35);
    rigPos = rigRot * (position - neck) + neck;
    rigNrm = rigRot * normal;
  } else if (part == 6) {
    vec3 waist = vec3(0.0, 0.97, 0.0);
    float sway = strideDiff * 0.075;
    float billow = -abs(strideDiff) * 0.045;
    rigRot = rigRotZ(sway) * rigRotX(billow);
    rigPos = rigRot * (position - waist) + waist;
    rigNrm = rigRot * normal;
  }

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
  else if (mode == 5) { vRigMode = 2.0; vRigRow = ${CharPattern.strawWeave.toFixed(1)}; }
}
`;

const RIG_FRAGMENT_HEADER = /* glsl */ `
uniform sampler2D uCharAtlas;
varying vec2 vRigUv;
varying vec2 vRigMat;
varying vec3 vRigLocalPos;
flat varying float vRigMode;
flat varying float vRigRow;
flat varying vec2 vRigFaceOffset;
`;

const RIG_FRAGMENT_MAP = /* glsl */ `
{
  vec2 rdx = dFdx(vRigUv);
  vec2 rdy = dFdy(vRigUv);
  if (vRigMode > 0.5) {
    vec2 ruv;
    vec2 rs;
    if (vRigMode < 1.5) {
      // 2x2 face atlas in the top half, with 2px border inset against mip bleeding
      float padU = 2.0 / ${ATLAS.toFixed(1)};
      float padV = 2.0 / ${ATLAS.toFixed(1)};
      rs = vec2(0.5 - padU * 2.0, 0.25 - padV * 2.0);
      ruv = vec2(
        vRigFaceOffset.x + padU + clamp(vRigUv.x, 0.0, 1.0) * rs.x,
        vRigFaceOffset.y + padV + clamp(vRigUv.y, 0.0, 1.0) * rs.y
      );
    } else {
      vec2 f = fract(vRigUv);
      float top = 1.0 - (${STRIP_TOP.toFixed(1)} + ${STRIP_H.toFixed(1)} * vRigRow) / ${ATLAS.toFixed(1)};
      float span = (${STRIP_H.toFixed(1)} - 4.0) / ${ATLAS.toFixed(1)};
      rs = vec2(1.0, span);
      ruv = vec2(f.x, top - 2.0 / ${ATLAS.toFixed(1)} - (1.0 - f.y) * span);
    }
    diffuseColor *= textureGrad(uCharAtlas, ruv, rdx * rs, rdy * rs);
  } else if (vRigMat.x > 0.72) {
    // Subtle hand-painted wool / tweed micro-weave on solid garments so coats never look like smooth plastic
    float w1 = sin(vRigLocalPos.y * 125.0 + vRigLocalPos.x * 70.0) * sin(vRigLocalPos.z * 95.0 - vRigLocalPos.y * 55.0);
    float w2 = sin(vRigLocalPos.x * 160.0 + vRigLocalPos.z * 160.0) * 0.5;
    float weave = 1.0 + (w1 * 0.028 + w2 * 0.014);
    diffuseColor.rgb *= weave;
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
    roughness: 1.0,
    metalness: 1.0,
    envMapIntensity: 0.9,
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
      .replace('#include <map_fragment>', RIG_FRAGMENT_MAP)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = vRigMat.x;')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = vRigMat.y;');
  };
  mat.customProgramCacheKey = () => 'storybook-character-pbr-v3';
  sharedMaterial = mat;
  return mat;
}

function getCharacterOutlineMaterial(thickness: number): THREE.MeshBasicMaterial {
  const cached = outlineMaterials.get(thickness);
  if (cached) return cached;
  const mat = new THREE.MeshBasicMaterial({ color: '#1b1520', side: THREE.BackSide });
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
  float outlineDepthBoost = clamp(-outlineOrigin.z * 0.032, 0.85, 2.8);
  if (rigPos != vec3(0.0)) transformed += (rigRot * aOutlineNormal) * uOutlineThickness * outlineDepthBoost;
}`,
      );
  };
  mat.customProgramCacheKey = () => `storybook-character-outline-v3-${thickness}`;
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

    // Refined ink outline thickness for clean storybook editorial linework
    const outlineWidth = (opts.outlineThickness ?? 0.018) * 0.78;
    this.outline = new THREE.InstancedMesh(geo, getCharacterOutlineMaterial(outlineWidth), capacity);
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
    const o = id * LOOK_STRIDE;
    this.lookData[o + 2] = sash;
    // Also pin a suffrage lapel rosette when won over to the cause!
    if (sash !== CharPattern.none) {
      this.lookData[o + 3] = (this.lookData[o + 3] | CharExtra.rosette) >>> 0;
    } else {
      this.lookData[o + 3] = (this.lookData[o + 3] & ~CharExtra.rosette) >>> 0;
    }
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
