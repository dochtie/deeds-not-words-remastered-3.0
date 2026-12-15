import * as THREE from 'three';
import type { Vec2 } from '../types/game';
import type { AABB2D, CityLayout } from './cityData';
import {
  buildFurnitureGeometry,
  buildFurnitureGeometryFar,
  FURNITURE_RADIUS,
  type FurnitureKind,
} from './streetFurnitureModels';

/**
 * The city's street furniture: lamps, trees, kiosks, benches, carts and clutter, placed by
 * rule along every pavement, shop front, junction and square, and drawn as ONE BatchedMesh
 * (one draw call; each piece is culled on its own and faded out by distance).
 *
 * Nothing here collides: the furniture is dressing, so missions, chases and the crowd
 * behave exactly as before. It keeps clear of roads, doors, mission spots, safe-house
 * entries, vehicle spawns and each other.
 */

export interface FurniturePlacement {
  kind: FurnitureKind;
  x: number;
  z: number;
  /** Height of the base above the ground (rooftop dormers and chimneys) */
  y?: number;
  /** Rotation about Y; the model's front (+Z) turns to face this way. */
  ry: number;
  scale?: number;
  /** Paint colour for the parts that take one (tree leaves, kiosk panels, carts). */
  tint?: number;
}

export interface StreetFurniture {
  readonly mesh: THREE.BatchedMesh;
  readonly placements: readonly FurniturePlacement[];
  /** Lantern positions (x, z) and heights, for the twilight glow halos. */
  readonly lamps: readonly { x: number; z: number; y: number }[];
  readonly kioskPositions: readonly Vec2[];
  update(dt: number, cameraPos: THREE.Vector3): void;
  dispose(): void;
}

// ---- Placement --------------------------------------------------------------------------------

/** A tiny seeded random generator, so the city is dressed the same way every time. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Exclusion {
  x: number;
  z: number;
  r: number;
}

interface PlanInput {
  layout: CityLayout;
  /** Points to keep clear (mission steps, postcards, ...), with a clear radius each. */
  exclusions: readonly Exclusion[];
  /** Placements decided elsewhere (pillar boxes, railings, the old park trees). */
  fixed: readonly FurniturePlacement[];
}

const TREE_GREENS = [0x5d9b4f, 0x6fae55, 0x4f8a45, 0x7fb45a, 0x8cba5e, 0x689f4a];
const BLOSSOMS = [0xf58fb8, 0xf7a8c8, 0xe7729f, 0xfab3cf];
const SHELTER_PAINTS = [0x2f6b4a, 0x7a2434, 0x2a3e6a, 0x5a2a6e];
const CART_PAINTS = [0x2f6b9a, 0xb5442e, 0x2f7a4a, 0x8a2a5a, 0xd08a2a];
const HEDGE_GREENS = [0x5a9a4c, 0x4e8c44, 0x66a356];

/** Park and market areas (world rectangles) that get their own dressing. */
const PARKS = [
  { minX: -178, maxX: -114, minZ: -178, maxZ: -114 }, // Princes Gardens
  { minX: 120, maxX: 180, minZ: 120, maxZ: 180 }, // Parliament Square
];
const MARKET = { minX: 104, maxX: 184, minZ: -84, maxZ: -14 };

const inRect = (r: { minX: number; maxX: number; minZ: number; maxZ: number }, x: number, z: number) =>
  x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ;

export function planStreetFurniture({ layout, exclusions, fixed }: PlanInput): FurniturePlacement[] {
  const rand = mulberry32(1909);
  const pick = <T>(list: readonly T[]): T => list[Math.floor(rand() * list.length) % list.length];
  const out: FurniturePlacement[] = [];

  // Spatial hash of what is placed so far, for spacing
  const CELL = 8;
  const grid = new Map<string, { x: number; z: number; r: number }[]>();
  const cellKey = (cx: number, cz: number) => `${cx},${cz}`;
  const occupy = (x: number, z: number, r: number) => {
    const k = cellKey(Math.floor(x / CELL), Math.floor(z / CELL));
    let list = grid.get(k);
    if (!list) grid.set(k, (list = []));
    list.push({ x, z, r });
  };
  const crowded = (x: number, z: number, r: number, gap: number) => {
    const cx = Math.floor(x / CELL);
    const cz = Math.floor(z / CELL);
    const reach = Math.ceil((r + 3 + gap) / CELL);
    for (let i = -reach; i <= reach; i += 1) {
      for (let j = -reach; j <= reach; j += 1) {
        const list = grid.get(cellKey(cx + i, cz + j));
        if (!list) continue;
        for (const o of list) if (Math.hypot(o.x - x, o.z - z) < o.r + r + gap) return true;
      }
    }
    return false;
  };

  /** How far (x, z) is outside the nearest carriageway (negative: on the road). */
  const roadClearance = (x: number, z: number) => {
    let best = Infinity;
    for (const road of layout.roads) {
      const across = road.axis === 'x' ? z : x;
      const along = road.axis === 'x' ? x : z;
      if (along < road.from - 2 || along > road.to + 2) continue;
      best = Math.min(best, Math.abs(across - road.center) - road.width / 2);
    }
    return best;
  };
  const distToBox = (x: number, z: number, b: AABB2D) => {
    const dx = Math.max(b.minX - x, 0, x - b.maxX);
    const dz = Math.max(b.minZ - z, 0, z - b.maxZ);
    return Math.hypot(dx, dz);
  };
  const buildingClearance = (x: number, z: number) => {
    let best = Infinity;
    for (const b of layout.buildings) best = Math.min(best, distToBox(x, z, b));
    return best;
  };
  const excluded = (x: number, z: number, r: number) => {
    for (const e of exclusions) if (Math.hypot(e.x - x, e.z - z) < e.r + r) return true;
    return false;
  };

  /** Places it if the spot is clear: off the road, off buildings, clear of key spots and others. */
  const tryPlace = (p: FurniturePlacement, opts: { kerb?: number; gap?: number; wall?: number } = {}): boolean => {
    const r = FURNITURE_RADIUS[p.kind] * (p.scale ?? 1);
    // Trunks and posts sit on the pavement; crowns may overhang the kerb
    const footprint = p.kind.startsWith('tree') ? 0.6 : r;
    if (Math.abs(p.x) > 288 || Math.abs(p.z) > 288) return false;
    if (roadClearance(p.x, p.z) < (opts.kerb ?? 0.5) + footprint * 0.5) return false;
    if (buildingClearance(p.x, p.z) < (opts.wall ?? 0.4) + footprint * 0.6) return false;
    if (excluded(p.x, p.z, footprint)) return false;
    if (crowded(p.x, p.z, r, opts.gap ?? 0.6)) return false;
    occupy(p.x, p.z, r);
    out.push(p);
    return true;
  };

  for (const f of fixed) {
    occupy(f.x, f.z, FURNITURE_RADIUS[f.kind]);
    out.push(f);
  }

  const boulevards = layout.roads.filter((r) => !r.isAlley);
  const alleys = layout.roads.filter((r) => r.isAlley);
  const crossings = (road: (typeof layout.roads)[number]) =>
    layout.roads.filter((o) => o.axis !== road.axis).map((o) => ({ c: o.center, half: o.width / 2 }));

  // 1. Junction corners: kiosks, bill columns, clocks, fountains, cab shelters and signs
  // (No kiosks here: a kiosk is where a suffragette swaps her hat to shake off the police, so
  // only the five kiosks the game always had are placed, as fixed placements.)
  const cornerKinds: FurnitureKind[] = ['advertColumn', 'streetClock', 'drinkingFountain', 'cabShelter', 'advertColumn', 'horseTrough', 'urnPlanter', 'streetClock'];
  let corner = 0;
  for (const a of boulevards.filter((r) => r.axis === 'x')) {
    for (const b of boulevards.filter((r) => r.axis === 'z')) {
      const half = 11;
      for (const [sx, sz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]] as const) {
        const kind = cornerKinds[corner % cornerKinds.length];
        corner += 1;
        const off = half + FURNITURE_RADIUS[kind] + 2.2;
        // Face the junction
        const ry = Math.atan2(-sx, -sz);
        tryPlace({ kind, x: b.center + sx * off, z: a.center + sz * off, ry, tint: pick(SHELTER_PAINTS) }, { kerb: 1 });
        tryPlace({ kind: 'streetSign', x: b.center + sx * (half + 1.3), z: a.center + sz * (half + 1.3), ry: rand() * 0.4 }, { kerb: 0.6 });
        for (const t of [3.2, 5.0]) {
          tryPlace({ kind: 'bollard', x: b.center + sx * (half + 0.8), z: a.center + sz * (half + t + 1.5), ry: 0 }, { kerb: 0.3, gap: 0.3 });
          tryPlace({ kind: 'bollard', x: b.center + sx * (half + t + 1.5), z: a.center + sz * (half + 0.8), ry: 0 }, { kerb: 0.3, gap: 0.3 });
        }
      }
    }
  }

  // 2. Kerbside rows: gas lamps and street trees on the boulevards, lamps in the alleys
  for (const road of [...boulevards, ...alleys]) {
    const cross = crossings(road);
    const alley = !!road.isAlley;
    for (const side of [1, -1]) {
      const lampOff = road.width / 2 + (alley ? 0.9 : 1.4);
      const treeOff = road.width / 2 + 2.6;
      const step = alley ? 32 : 26;
      for (let t = road.from + 8; t <= road.to - 8; t += step / 2) {
        const nearCross = cross.some((c) => Math.abs(t - c.c) < c.half + 5);
        if (nearCross) continue;
        const isLampSlot = Math.round((t - road.from - 8) / (step / 2)) % 2 === 0;
        const at = (off: number) =>
          road.axis === 'x' ? { x: t, z: road.center + side * off } : { x: road.center + side * off, z: t };
        if (isLampSlot) {
          const p = at(lampOff);
          const shops = layout.buildings.some((b) => b.style === 'shopfront' && distToBox(p.x, p.z, b) < 14);
          tryPlace({ kind: shops ? 'gasLampBaskets' : 'gasLamp', ...p, ry: road.axis === 'x' ? 0 : Math.PI / 2 }, { kerb: 0.4, gap: 0.3 });
        } else if (!alley) {
          const p = at(treeOff);
          const kind: FurnitureKind = rand() < 0.65 ? 'treeLime' : rand() < 0.5 ? 'treeOak' : 'treeBlossom';
          const scale = 0.85 + rand() * 0.3;
          const tint = kind === 'treeBlossom' ? pick(BLOSSOMS) : pick(TREE_GREENS);
          if (!tryPlace({ kind, ...p, ry: rand() * Math.PI * 2, scale, tint }, { kerb: 0.8, gap: -1.2 })) {
            // No room for a tree: a bench or a planter instead
            const alt = at(lampOff + 0.6);
            const ry = road.axis === 'x' ? (side > 0 ? Math.PI : 0) : side > 0 ? -Math.PI / 2 : Math.PI / 2;
            tryPlace({ kind: rand() < 0.5 ? 'bench' : 'urnPlanter', ...alt, ry }, { kerb: 0.6 });
          }
        } else if (rand() < 0.3) {
          // Alleys: the odd handcart, barrels or crates by the kerb
          const p = at(lampOff + 0.8);
          tryPlace({ kind: pick<FurnitureKind>(['barrels', 'crates', 'handcart', 'milkChurns']), ...p, ry: rand() * Math.PI * 2, tint: pick(CART_PAINTS) }, { kerb: 0.4 });
        }
      }
    }
  }

  // 2b. The middle of the wide pavements: little groups (a bench between planters, a
  // flower seller, a pile of news bundles, a lamp-lit bill column, pigeons)
  const clusters: { items: { kind: FurnitureKind; dx: number; dz: number; ry?: number }[] }[] = [
    { items: [{ kind: 'bench', dx: 0, dz: 0 }, { kind: 'urnPlanter', dx: -1.9, dz: 0 }, { kind: 'urnPlanter', dx: 1.9, dz: 0 }] },
    { items: [{ kind: 'flowerBarrow', dx: 0, dz: 0, ry: Math.PI / 2 }, { kind: 'crates', dx: 1.8, dz: 0.4 }] },
    { items: [{ kind: 'newsBundles', dx: 0, dz: 0 }, { kind: 'sandwichBoard', dx: 1.4, dz: 0.3 }, { kind: 'pigeons', dx: -1.6, dz: 0.8 }] },
    { items: [{ kind: 'advertColumn', dx: 0, dz: 0 }, { kind: 'pigeons', dx: 1.8, dz: 1 }] },
    { items: [{ kind: 'fruitCart', dx: 0, dz: 0, ry: Math.PI / 2 }, { kind: 'barrels', dx: 1.9, dz: 0.2 }] },
    { items: [{ kind: 'bench', dx: 0, dz: 0 }, { kind: 'bayTree', dx: -1.8, dz: 0 }, { kind: 'bayTree', dx: 1.8, dz: 0 }] },
    { items: [{ kind: 'drinkingFountain', dx: 0, dz: 0 }, { kind: 'pigeons', dx: 1.6, dz: -0.6 }] },
    { items: [{ kind: 'handcart', dx: 0, dz: 0, ry: Math.PI / 2 }, { kind: 'milkChurns', dx: 1.5, dz: 0.2 }, { kind: 'crates', dx: -1.6, dz: 0 }] },
    { items: [{ kind: 'parkedBicycle', dx: 0, dz: 0, ry: Math.PI / 2 }, { kind: 'parkedBicycle', dx: 0.9, dz: 0, ry: Math.PI / 2 }, { kind: 'urnPlanter', dx: -1.6, dz: 0 }] },
  ];
  for (const road of boulevards) {
    const cross = crossings(road);
    for (const side of [1, -1]) {
      for (let t = road.from + 14 + rand() * 6; t <= road.to - 10; t += 11 + rand() * 7) {
        if (cross.some((c) => Math.abs(t - c.c) < c.half + 8)) continue;
        if (rand() < 0.2) continue;
        const off = road.width / 2 + 5 + rand() * 3;
        // Local frame: u runs along the road, w points away from it
        const cl = pick(clusters);
        const facing = road.axis === 'x' ? (side > 0 ? 0 : Math.PI) : side > 0 ? Math.PI / 2 : -Math.PI / 2;
        // Benches and boards face the road
        const faceRoad = facing + Math.PI;
        for (const it of cl.items) {
          const u = t + it.dx;
          const w = off + it.dz;
          const p = road.axis === 'x' ? { x: u, z: road.center + side * w } : { x: road.center + side * w, z: u };
          tryPlace({ kind: it.kind, ...p, ry: faceRoad + (it.ry ?? 0) + (rand() - 0.5) * 0.2, tint: pick(CART_PAINTS) }, { kerb: 2.5, gap: 0.15 });
        }
      }
    }
  }

  // 3. Frontages: shop clutter, planters and benches along every street-facing wall
  const frontageKinds: Record<string, readonly FurnitureKind[]> = {
    shopfront: ['sandwichBoard', 'crates', 'barrels', 'bayTree', 'bench', 'parkedBicycle', 'urnPlanter', 'milkChurns', 'flowerBarrow', 'bayTree', 'sandwichBoard'],
    sandstone: ['urnPlanter', 'bench', 'bayTree', 'parkedBicycle', 'urnPlanter'],
    red_brick: ['barrels', 'crates', 'newsBundles', 'handcart', 'newsBundles', 'milkChurns', 'parkedBicycle'],
    landmark: ['urnPlanter', 'bayTree'],
  };
  const density: Record<string, number> = { shopfront: 0.85, sandstone: 0.45, red_brick: 0.6, landmark: 0.3 };
  for (const b of layout.buildings) {
    const kinds = frontageKinds[b.style] ?? frontageKinds.sandstone;
    const faces = [
      { ax: 'x', fixedC: b.maxZ, from: b.minX, to: b.maxX, out: 1, ry: 0 },
      { ax: 'x', fixedC: b.minZ, from: b.minX, to: b.maxX, out: -1, ry: Math.PI },
      { ax: 'z', fixedC: b.maxX, from: b.minZ, to: b.maxZ, out: 1, ry: Math.PI / 2 },
      { ax: 'z', fixedC: b.minX, from: b.minZ, to: b.maxZ, out: -1, ry: -Math.PI / 2 },
    ] as const;
    for (const f of faces) {
      const mid = (f.from + f.to) / 2;
      for (let t = f.from + 3; t <= f.to - 3; t += 3.4) {
        if (Math.abs(t - mid) < 3.2) continue; // keep the door clear
        if (rand() > (density[b.style] ?? 0.2)) continue;
        const kind = pick(kinds);
        const off = 0.6 + FURNITURE_RADIUS[kind] * 0.8;
        const p = f.ax === 'x' ? { x: t, z: f.fixedC + f.out * off } : { x: f.fixedC + f.out * off, z: t };
        // Only fronts that face a street: a road within 26 m
        if (roadClearance(p.x, p.z) > 26) continue;
        const ry = kind === 'parkedBicycle' || kind === 'flowerBarrow' ? f.ry + Math.PI / 2 : f.ry;
        tryPlace({ kind, ...p, ry: ry + (rand() - 0.5) * 0.3, tint: pick(CART_PAINTS) }, { wall: 0.2, kerb: 1.5 });
      }
    }
  }

  // 4. Squares, gardens and open ground: trees in clumps, benches, flowers, the market
  for (let gx = -286; gx <= 286; gx += 7) {
    for (let gz = -286; gz <= 286; gz += 7) {
      const x = gx + (rand() - 0.5) * 5;
      const z = gz + (rand() - 0.5) * 5;
      const roadC = roadClearance(x, z);
      const wallC = buildingClearance(x, z);
      if (roadC < 4 || wallC < 3) continue;
      const roll = rand();
      if (PARKS.some((r) => inRect(r, x, z))) {
        if (roll < 0.34) {
          const kind: FurnitureKind = rand() < 0.6 ? 'treeOak' : rand() < 0.5 ? 'treeBlossom' : 'treeLime';
          tryPlace({ kind, x, z, ry: rand() * 6.28, scale: 0.85 + rand() * 0.35, tint: kind === 'treeBlossom' ? pick(BLOSSOMS) : pick(TREE_GREENS) }, { gap: 0.2 });
        } else if (roll < 0.42) tryPlace({ kind: 'flowerBed', x, z, ry: 0 });
        else if (roll < 0.5) tryPlace({ kind: 'bench', x, z, ry: Math.round(rand() * 4) * (Math.PI / 2) });
        else if (roll < 0.56) tryPlace({ kind: 'hedge', x, z, ry: rand() < 0.5 ? 0 : Math.PI / 2, tint: pick(HEDGE_GREENS) });
        else if (roll < 0.6) tryPlace({ kind: 'pigeons', x, z, ry: rand() * 6.28 }, { gap: 0.2 });
      } else if (inRect(MARKET, x, z)) {
        if (roll < 0.8) {
          const kind = pick<FurnitureKind>(['fruitCart', 'flowerBarrow', 'crates', 'barrels', 'crates', 'pigeons', 'handcart', 'milkChurns', 'fruitCart', 'flowerBarrow', 'sandwichBoard']);
          tryPlace({ kind, x, z, ry: rand() * 6.28, tint: pick(CART_PAINTS) }, { gap: 0.4 });
        }
      } else if (wallC > 3.5 && roadC > 5) {
        // Ordinary open ground between blocks: a tree, a bench, the odd planter or pigeons
        if (roll < 0.22) {
          const kind: FurnitureKind = rand() < 0.5 ? 'treeOak' : rand() < 0.6 ? 'treeLime' : 'treeBlossom';
          tryPlace({ kind, x, z, ry: rand() * 6.28, scale: 0.8 + rand() * 0.35, tint: kind === 'treeBlossom' ? pick(BLOSSOMS) : pick(TREE_GREENS) }, { gap: 0.5 });
        } else if (roll < 0.27) tryPlace({ kind: 'bench', x, z, ry: rand() * 6.28 });
        else if (roll < 0.31) tryPlace({ kind: 'urnPlanter', x, z, ry: 0 });
        else if (roll < 0.35) tryPlace({ kind: 'pigeons', x, z, ry: rand() * 6.28 }, { gap: 0.2 });
        else if (roll < 0.38) tryPlace({ kind: 'flowerBed', x, z, ry: 0 });
        else if (roll < 0.4) tryPlace({ kind: 'bayTree', x, z, ry: 0 });
      }
    }
  }
  // The organ grinder plays in the market
  for (const [x, z] of [[132, -34], [150, -20], [120, -60]] as const) {
    if (tryPlace({ kind: 'organGrinder', x, z, ry: Math.PI * 0.75 })) break;
  }
  return out;
}

// ---- Drawing -----------------------------------------------------------------------------

/** Drawn out to this distance (m); small clutter fades out sooner. */
const FAR: Partial<Record<FurnitureKind, number>> = {
  chimneyStack: 260,
  dormer: 200,
  treeOak: 260,
  treeLime: 260,
  treeBlossom: 220,
  kiosk: 200,
  cabShelter: 200,
  advertColumn: 180,
  gasLamp: 170,
  gasLampBaskets: 170,
  streetClock: 170,
  hedge: 160,
  horseTrough: 140,
  drinkingFountain: 140,
};
const NEAR_CLUTTER = 80;
/** Full detail (flowers, small trims, ink outline) inside this distance; the cheaper model beyond. */
const NEAR_DETAIL = 38;

export function createFurnitureMaterial(): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.78,
    metalness: 0.06,
    envMapIntensity: 0.85,
  });
  const uTime = { value: 0 };
  mat.userData.uTime = uTime;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uTime;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aProp;\nuniform float uTime;\nvarying float vGlow;')
      .replace(
        '#include <color_vertex>',
        `#include <color_vertex>
#ifdef USE_BATCHING_COLOR
  vColor.rgb = color.rgb * mix( vec3( 1.0 ), getBatchingColor( getIndirectIndex( gl_DrawID ) ).rgb, aProp.x );
#endif
vGlow = aProp.z;`,
      )
      .replace(
        '#include <begin_vertex>',
        `vec3 transformed = vec3( position );
#ifdef USE_BATCHING
if ( aProp.y > 0.0 ) {
  vec3 rootPos = batchingMatrix[ 3 ].xyz;
  float ph = uTime * 1.4 + rootPos.x * 0.13 + rootPos.z * 0.09;
  float k = aProp.y * clamp( position.y * 0.2, 0.0, 1.2 );
  transformed.x += sin( ph ) * 0.07 * k;
  transformed.z += cos( ph * 0.83 ) * 0.05 * k;
}
#endif`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vGlow;')
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        totalEmissiveRadiance += diffuseColor.rgb * vGlow * 1.35;`,
      );
  };
  mat.customProgramCacheKey = () => 'storybook_furniture_pbr_v2';
  return mat;
}

export function createStreetFurniture(placements: readonly FurniturePlacement[]): StreetFurniture {
  const kinds = [...new Set(placements.map((p) => p.kind))];
  // Each kind twice: the full model near the camera, a cheaper one further off
  const geos = new Map<FurnitureKind, [THREE.BufferGeometry, THREE.BufferGeometry]>();
  let verts = 0;
  for (const k of kinds) {
    const near = buildFurnitureGeometry(k);
    const far = buildFurnitureGeometryFar(k);
    geos.set(k, [near, far]);
    verts += near.getAttribute('position').count + far.getAttribute('position').count;
  }
  const material = createFurnitureMaterial();
  const mesh = new THREE.BatchedMesh(Math.max(1, placements.length), Math.max(3, verts), 0, material);
  mesh.name = 'street_furniture';
  mesh.sortObjects = false; // opaque: sorting costs CPU and buys nothing
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  const geoIds = new Map<FurnitureKind, [number, number]>();
  for (const [k, [near, far]] of geos) geoIds.set(k, [mesh.addGeometry(near), mesh.addGeometry(far)]);

  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3();
  const pos = new THREE.Vector3();
  const yAxis = new THREE.Vector3(0, 1, 0);
  const colour = new THREE.Color();
  const ids: number[] = [];
  const cullDist: number[] = [];
  const nearGeo: number[] = [];
  const farGeo: number[] = [];
  const isNear: boolean[] = [];
  const hideRadius: number[] = [];
  const lamps: { x: number; z: number; y: number }[] = [];
  const kioskPositions: Vec2[] = [];
  for (const p of placements) {
    const id = mesh.addInstance(geoIds.get(p.kind)![1]);
    const sc = p.scale ?? 1;
    m.compose(pos.set(p.x, p.y ?? 0, p.z), q.setFromAxisAngle(yAxis, p.ry), s.set(sc, sc, sc));
    mesh.setMatrixAt(id, m);
    mesh.setColorAt(id, colour.set(p.tint ?? 0xffffff));
    ids.push(id);
    cullDist.push(FAR[p.kind] ?? NEAR_CLUTTER);
    nearGeo.push(geoIds.get(p.kind)![0]);
    farGeo.push(geoIds.get(p.kind)![1]);
    isNear.push(false);
    hideRadius.push(FURNITURE_RADIUS[p.kind] * (p.scale ?? 1) + 0.7);
    if (p.kind === 'gasLamp' || p.kind === 'gasLampBaskets') lamps.push({ x: p.x, z: p.z, y: 3.92 });
    if (p.kind === 'kiosk') kioskPositions.push({ x: p.x, z: p.z });
  }
  for (const [near, far] of geos.values()) {
    near.dispose();
    far.dispose();
  }

  // Distance fade: re-check every few metres of camera travel
  const lastCam = new THREE.Vector3(Infinity, 0, 0);
  const lastFull = new THREE.Vector3(Infinity, 0, 0);
  const uTime = material.userData.uTime as { value: number };
  return {
    mesh,
    placements,
    lamps,
    kioskPositions,
    update(dt, cameraPos) {
      uTime.value += dt;
      if (lastCam.distanceToSquared(cameraPos) < 0.09) return;
      // Full pass (distance fade and detail) every few metres; in between, only the
      // pieces close enough that the camera could be inside one
      const full = lastFull.distanceToSquared(cameraPos) >= 16;
      lastCam.copy(cameraPos);
      if (full) lastFull.copy(cameraPos);
      const lowCam = cameraPos.y < 9;
      for (let i = 0; i < ids.length; i += 1) {
        const p = placements[i];
        const d = Math.hypot(p.x - cameraPos.x, p.z - cameraPos.z);
        if (!full && d > 14) continue;
        // Hide a piece the camera has swung into (a tree crown filling the screen)
        const inside = lowCam && !p.y && d < hideRadius[i];
        const show = d < cullDist[i] && !inside;
        if (mesh.getVisibleAt(ids[i]) !== show) mesh.setVisibleAt(ids[i], show);
        const near = d < NEAR_DETAIL;
        if (show && near !== isNear[i]) {
          mesh.setGeometryIdAt(ids[i], near ? nearGeo[i] : farGeo[i]);
          isNear[i] = near;
        }
      }
    },
    dispose() {
      mesh.dispose();
      material.dispose();
    },
  };
}
