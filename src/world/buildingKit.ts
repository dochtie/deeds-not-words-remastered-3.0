import * as THREE from 'three';
import type { Vec3 } from '../types/game';
import type { AABB2D } from './cityData';
import type { FurniturePlacement } from './streetFurniture';

/**
 * The building kit: every ordinary city block becomes a terrace of separate houses.
 *
 * A block keeps its collision box exactly. Visually it is a ring of houses round its
 * edge, each with its own width, height (in whole storeys), painted front, tint and roof
 * (hipped or mansard slate, or a flat roof behind a stone parapet), plus a cornice,
 * dormer windows and a chimney stack. A lower core fills the middle of the block.
 * Narrow blocks are a single row of houses running through from street to street.
 *
 * All houses of one style share one instanced mesh, so the draw count barely changes.
 */

export type RoofKind = 'hip' | 'mansard' | 'flat';

export interface HouseUnit {
  cx: number;
  cz: number;
  /** Footprint size along X and Z */
  sx: number;
  sz: number;
  /** Wall height (to the cornice) */
  h: number;
  roof: RoofKind;
  roofH: number;
  /** The ridge (and the street the house faces) runs along this axis */
  ridge: 'x' | 'z';
  /** Which way the front faces (unit vector along x or z) */
  fx: number;
  fz: number;
  /** Facade choice for the painted-front shader: [upper bay, ground floor] */
  facade: [number, number];
  tint: string;
}

export interface BlockPlan {
  houses: HouseUnit[];
  /** Height of the core box filling the middle of the block (0: none) */
  coreH: number;
  /** Dormers and chimney stacks, for the street-furniture batch */
  rooftops: FurniturePlacement[];
  chimneyTops: Vec3[];
}

export interface KitStyle {
  storeyH: number;
  /** Facade choice for one house: random in [0, 1) values in, [bay, band] out */
  facade: (r1: number, r2: number, width: number) => [number, number];
  tints: readonly string[];
  /** Allow flat roofs behind a parapet */
  flat: boolean;
  /** House widths (m) */
  minW: number;
  maxW: number;
}

/** Hipped roof slope run as a fraction of the house width at each end. */
const HIP_END = 0.3;

/** How high the roof stands at a distance `d` in from the front eave, as a fraction of roofH. */
function roofProfile(roof: RoofKind, d: number, depth: number): number {
  if (roof === 'hip') return Math.min(1, d / (depth / 2));
  if (roof === 'mansard') {
    const lower = 0.14 * depth;
    if (d < lower) return (0.65 * d) / lower;
    return 0.65 + 0.35 * Math.min(1, (d - lower) / (0.36 * depth));
  }
  return 0;
}

/** Splits a length into house widths between minW and maxW, varied but summing exactly. */
function splitWidths(L: number, minW: number, maxW: number, rand: () => number): number[] {
  const avg = (minW + maxW) / 2;
  const n = Math.max(1, Math.round(L / avg));
  const r = Array.from({ length: n }, () => 0.72 + rand() * 0.56);
  const sum = r.reduce((a, b) => a + b, 0);
  return r.map((x) => (L * x) / sum);
}

export function planBlock(b: AABB2D, style: KitStyle, rand: () => number): BlockPlan {
  const W = b.maxX - b.minX;
  const Dz = b.maxZ - b.minZ;
  const houses: HouseUnit[] = [];
  const rooftops: FurniturePlacement[] = [];
  const chimneyTops: Vec3[] = [];
  const S = style.storeyH;

  const storeysUp = () => {
    const r = rand();
    return r < 0.4 ? 0 : r < 0.78 ? 1 : 2;
  };
  const pickRoof = (): RoofKind => {
    const r = rand();
    if (style.flat && r < 0.18) return 'flat';
    return r < 0.62 ? 'hip' : 'mansard';
  };

  /** A row of houses along `axis`, from `from` to `to`, `depth` deep, fronts facing (fx, fz). */
  const row = (axis: 'x' | 'z', from: number, to: number, across: number, depth: number, fx: number, fz: number) => {
    const widths = splitWidths(to - from, style.minW, style.maxW, rand);
    let t = from;
    widths.forEach((w, i) => {
      const mid = t + w / 2;
      t += w;
      const corner = i === 0 || i === widths.length - 1;
      // Corner houses stand a storey prouder now and then, like a corner tenement
      const up = storeysUp() + (corner && rand() < 0.45 ? 1 : 0);
      const h = b.height + up * S;
      const roof = pickRoof();
      const roofH = roof === 'flat' ? 0 : Math.min(6.2, Math.max(3, depth * (roof === 'hip' ? 0.42 : 0.5)));
      const house: HouseUnit = {
        cx: axis === 'x' ? mid : across,
        cz: axis === 'x' ? across : mid,
        sx: axis === 'x' ? w : depth,
        sz: axis === 'x' ? depth : w,
        h,
        roof,
        roofH,
        ridge: axis,
        fx,
        fz,
        facade: style.facade(rand(), rand(), w),
        tint: style.tints[Math.floor(rand() * style.tints.length) % style.tints.length],
      };
      houses.push(house);

      const ry = Math.atan2(fx, fz); // turns a model's +Z front to face (fx, fz)
      const along = (u: number, inset: number) => ({
        // u: along the ridge from the house centre; inset: in from the front eave
        x: house.cx + (axis === 'x' ? u : 0) + fx * (depth / 2 - inset),
        z: house.cz + (axis === 'z' ? u : 0) + fz * (depth / 2 - inset),
      });

      // Dormers on the front slope
      if (roof !== 'flat' && w >= 6.5) {
        const inset = roof === 'mansard' ? 0.1 * depth : 1.4;
        const y = h + roofH * roofProfile(roof, inset, depth) - 0.15;
        const reach = w / 2 - (roof === 'hip' ? HIP_END * w * 0.55 : 0.2 * w) - 1.1;
        const count = reach <= 0 ? 1 : Math.min(3, Math.max(1, Math.floor((reach * 2) / 3.4) + 1));
        for (let k = 0; k < count; k += 1) {
          const u = count === 1 ? 0 : -reach + (2 * reach * k) / (count - 1);
          rooftops.push({ kind: 'dormer', ...along(u, inset), y, ry });
        }
      }
      // A chimney stack at one end of the ridge (or on the flat roof by the party wall)
      const end = rand() < 0.5 ? -1 : 1;
      const ridgeHalf = roof === 'hip' ? w / 2 - HIP_END * w : roof === 'mansard' ? 0.3 * w : w / 2 - 1.6;
      const u = end * Math.max(0, ridgeHalf - 0.4);
      const c = along(u, roof === 'flat' ? depth * 0.7 : depth / 2);
      const baseY = roof === 'flat' ? h + 0.4 : h + roofH - 1.3;
      rooftops.push({ kind: 'chimneyStack', ...c, y: baseY, ry: axis === 'x' ? 0 : Math.PI / 2 });
      if (rand() < 0.55) chimneyTops.push({ x: c.x, y: baseY + 4.1, z: c.z });
    });
  };

  const D = Math.min(12, Math.max(8, Math.min(W, Dz) * 0.3));
  if (Math.min(W, Dz) < 2 * D + 6) {
    // Narrow block: one row running through, fronts on the longer streets
    if (W >= Dz) row('x', b.minX, b.maxX, (b.minZ + b.maxZ) / 2, Dz, 0, 1);
    else row('z', b.minZ, b.maxZ, (b.minX + b.maxX) / 2, W, 1, 0);
    return { houses, coreH: 0, rooftops, chimneyTops };
  }
  // A ring of houses round the block: front and back rows run the full width
  row('x', b.minX, b.maxX, b.maxZ - D / 2, D, 0, 1);
  row('x', b.minX, b.maxX, b.minZ + D / 2, D, 0, -1);
  row('z', b.minZ + D, b.maxZ - D, b.maxX - D / 2, D, 1, 0);
  row('z', b.minZ + D, b.maxZ - D, b.minX + D / 2, D, -1, 0);
  const minH = Math.min(...houses.map((h) => h.h));
  return { houses, coreH: Math.max(4, minH - 1.2), rooftops, chimneyTops };
}

// ---- Roof geometry -------------------------------------------------------------------------

function fromTriangles(tris: number[][]): THREE.BufferGeometry {
  const pos: number[] = [];
  for (const t of tris) pos.push(...t);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

/** Quad a-b-c-d (counter-clockwise seen from outside) as two triangles. */
const quad = (a: number[], b: number[], c: number[], d: number[]) => [[...a, ...b, ...c], [...a, ...c, ...d]];

/**
 * Unit hipped roof: base 1 x 1 at y = 0, ridge along X at y = 1.
 * Flat-shaded faces, so the painted slate follows each slope.
 */
export function createHipRoofGeometry(): THREE.BufferGeometry {
  const f = HIP_END;
  const A = [-0.5, 0, 0.5];
  const B = [0.5, 0, 0.5];
  const C = [0.5, 0, -0.5];
  const Dp = [-0.5, 0, -0.5];
  const R0 = [-0.5 + f, 1, 0];
  const R1 = [0.5 - f, 1, 0];
  const tris = [
    ...quad(A, B, R1, R0), // front slope (+Z)
    ...quad(C, Dp, R0, R1), // back slope
    [...B, ...C, ...R1], // right hip
    [...Dp, ...A, ...R0], // left hip
  ];
  return fromTriangles(tris);
}

/** Unit mansard roof: a steep lower slope to a shoulder, a gentler one up to a short ridge. */
export function createMansardRoofGeometry(): THREE.BufferGeometry {
  const A = [-0.5, 0, 0.5];
  const B = [0.5, 0, 0.5];
  const C = [0.5, 0, -0.5];
  const Dp = [-0.5, 0, -0.5];
  const a = [-0.42, 0.65, 0.36];
  const b = [0.42, 0.65, 0.36];
  const c = [0.42, 0.65, -0.36];
  const d = [-0.42, 0.65, -0.36];
  const R0 = [-0.3, 1, 0];
  const R1 = [0.3, 1, 0];
  const tris = [
    ...quad(A, B, b, a),
    ...quad(B, C, c, b),
    ...quad(C, Dp, d, c),
    ...quad(Dp, A, a, d),
    ...quad(a, b, R1, R0),
    ...quad(c, d, R0, R1),
    [...b, ...c, ...R1],
    [...d, ...a, ...R0],
  ];
  return fromTriangles(tris);
}

/** Matrix placing a unit roof on a house: ridge along the house's ridge axis, with eaves overhang. */
export function roofMatrix(h: HouseUnit, out: THREE.Matrix4, overhang = 0.45): THREE.Matrix4 {
  const along = h.ridge === 'x' ? h.sx : h.sz;
  const across = h.ridge === 'x' ? h.sz : h.sx;
  const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), h.ridge === 'x' ? 0 : Math.PI / 2);
  return out.compose(
    new THREE.Vector3(h.cx, h.h, h.cz),
    q,
    new THREE.Vector3(along + overhang * 2, h.roofH, across + overhang * 2),
  );
}
