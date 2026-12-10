import * as THREE from 'three';
import { archRoof, ball as kitBall, box, drumX, drumZ, Kit, rbox, rod, v, withInkHull } from './storybookKit';

/**
 * Storybook street furniture: chunky, rounded, brightly painted pieces with a baked ink
 * outline, all sharing one vertex layout (position, normal, colour, aProp) so the whole
 * streetscape draws as a single BatchedMesh (see streetFurniture.ts).
 *
 * Each model stands on y = 0, centred on x = z = 0, facing +Z (towards the street when
 * placed along a frontage). Parts flagged paint take the instance colour; sway parts move
 * in the wind; glow parts ignore lighting (lamp glass).
 */

export type FurnitureKind =
  | 'gasLamp'
  | 'gasLampBaskets'
  | 'treeOak'
  | 'treeLime'
  | 'treeBlossom'
  | 'bayTree'
  | 'bench'
  | 'pillarBox'
  | 'kiosk'
  | 'advertColumn'
  | 'flowerBarrow'
  | 'fruitCart'
  | 'crates'
  | 'barrels'
  | 'sandwichBoard'
  | 'streetClock'
  | 'urnPlanter'
  | 'bollard'
  | 'horseTrough'
  | 'drinkingFountain'
  | 'cabShelter'
  | 'newsBundles'
  | 'milkChurns'
  | 'handcart'
  | 'flowerBed'
  | 'hedge'
  | 'tramStop'
  | 'railing'
  | 'pigeons'
  | 'streetSign'
  | 'parkedBicycle'
  | 'organGrinder'
  | 'dormer'
  | 'chimneyStack';

// ---- Palette --------------------------------------------------------------------------------

const IRON = 0x263038;
const LAMP_GREEN = 0x2e4d3e;
const BRASS = 0xe2b545;
const GLOW = 0xffe9a6;
const WOOD = 0x8a5a33;
const WOOD_DARK = 0x5e3a20;
const WOOD_LIGHT = 0xb98352;
const STONE = 0xd8c7a4;
const STONE_DARK = 0xb3a07c;
const CREAM = 0xf6efdc;
const PURPLE = 0x6a2c91;
const WSPU_GREEN = 0x1f7a45;
const RED = 0xc0262d;
const BARK = 0x6b4a2e;
const LEAF = 0xffffff; // painted per tree
const WATER = 0x6fb4cf;
const PAPER = 0xf3ead2;
const FLOWERS = [0xe0475e, 0xf2b630, 0xf3f0e6, 0xb55fd0, 0xff8c5a, 0xe86fa8];

// ---- Local shape helpers ---------------------------------------------------------------------

/** While true, the helpers build the cheaper distant version of a model. */
let LOW = false;
const lowSeg = (seg: number) => (LOW ? Math.max(4, Math.ceil(seg / 2)) : seg);
const ball = (r: number, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, seg = 6) =>
  kitBall(r, x, y, z, sx, sy, sz, LOW ? Math.max(4, seg - 2) : seg);

/** A lathed shape about the Y axis: points are [radius, height]. */
function lathe(points: [number, number][], seg: number, x = 0, y = 0, z = 0): THREE.BufferGeometry {
  seg = lowSeg(seg);
  const g = new THREE.LatheGeometry(
    points.map(([r, h]) => new THREE.Vector2(Math.max(0.0001, r), h)),
    seg,
  );
  g.translate(x, y, z);
  return g;
}

function cyl(rt: number, rb: number, h: number, seg: number, x: number, y: number, z: number): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(rt, rb, h, lowSeg(seg));
  g.translate(x, y, z);
  return g;
}

function blob(r: number, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(r, LOW ? 0 : 1);
  g.scale(sx, sy, sz);
  g.translate(x, y, z);
  return g;
}

function rotY(g: THREE.BufferGeometry, a: number): THREE.BufferGeometry {
  g.rotateY(a);
  return g;
}

/** A small posy: three chunky faceted flower heads (left out of the distant version). */
function posy(k: Kit, x: number, y: number, z: number, seed: number, r = 0.11, sway = 0): void {
  if (LOW) return;
  for (let i = 0; i < 3; i += 1) {
    const a = seed * 2.1 + i * 2.09;
    const g = new THREE.IcosahedronGeometry(r, 0);
    g.translate(x + Math.cos(a) * r * 0.9, y + (i % 2) * r * 0.5, z + Math.sin(a) * r * 0.9);
    k.prop(g, FLOWERS[(seed + i) % FLOWERS.length], { sway });
  }
}

/** A cartwheel lying in the YZ plane (axis X). */
function cartWheel(k: Kit, x: number, y: number, z: number, r: number): void {
  const tyre = new THREE.TorusGeometry(r, 0.035, 4, 12);
  tyre.rotateY(Math.PI / 2);
  tyre.translate(x, y, z);
  k.add(tyre, IRON);
  for (let i = 0; i < 6; i += 1) {
    const a = (i / 6) * Math.PI * 2;
    k.add(rod(v(x, y, z), v(x, y + Math.cos(a) * r, z + Math.sin(a) * r), 0.018, 4), WOOD_DARK);
  }
  k.add(drumX(0.05, 0.1, x, y, z, 6), BRASS);
}

// ---- Lamps -----------------------------------------------------------------------------------

function gasLamp(baskets: boolean): Kit {
  const k = new Kit();
  // Stepped base, fluted tapering column, a collar, the ladder arms and the lantern
  k.add(cyl(0.3, 0.34, 0.3, 8, 0, 0.15, 0), LAMP_GREEN);
  k.add(cyl(0.22, 0.28, 0.35, 8, 0, 0.45, 0), LAMP_GREEN);
  k.add(cyl(0.09, 0.14, 2.9, 8, 0, 2.05, 0), LAMP_GREEN);
  k.add(cyl(0.15, 0.15, 0.12, 8, 0, 1.0, 0), BRASS);
  k.add(cyl(0.14, 0.11, 0.18, 8, 0, 3.5, 0), LAMP_GREEN);
  k.add(rod(v(-0.42, 3.4, 0), v(0.42, 3.4, 0), 0.03, 4), LAMP_GREEN);
  k.add(ball(0.05, -0.44, 3.4, 0, 1, 1, 1, 5), BRASS);
  k.add(ball(0.05, 0.44, 3.4, 0, 1, 1, 1, 5), BRASS);
  // Lantern: tapering glass with a dark frame, a crown and a finial
  k.add(cyl(0.2, 0.2, 0.06, 6, 0, 3.62, 0), LAMP_GREEN);
  k.prop(cyl(0.3, 0.2, 0.55, 6, 0, 3.92, 0), GLOW, { glow: true });
  k.add(cyl(0.38, 0.32, 0.08, 6, 0, 4.23, 0), LAMP_GREEN);
  k.add(cyl(0.05, 0.3, 0.26, 6, 0, 4.4, 0), LAMP_GREEN);
  k.add(ball(0.07, 0, 4.58, 0, 1, 1, 1, 6), BRASS);
  if (baskets) {
    for (const sx of [-1, 1]) {
      const x = sx * 0.4;
      k.prop(rod(v(x, 3.38, 0), v(x, 3.0, 0), 0.012, 3), IRON, { sway: 0.4 });
      k.prop(ball(0.22, x, 2.86, 0, 1, 0.7, 1, 7), 0x6b4a2e, { sway: 0.5 });
      k.prop(blob(0.24, x, 2.95, 0, 1, 0.7, 1), 0x4f8f45, { sway: 0.6 });
      posy(k, x, 3.02, 0, sx > 0 ? 0 : 3, 0.09, 0.6);
      k.prop(blob(0.1, x + sx * 0.12, 2.72, 0.08, 1, 1.4, 1), 0x3f7a3a, { sway: 0.8 });
    }
  }
  return k;
}

// ---- Trees ---------------------------------------------------------------------------------

/** Puffy storybook tree: trunk with root flare and a crown of overlapping lumps. */
function tree(kind: 'oak' | 'lime' | 'blossom'): Kit {
  const k = new Kit();
  const tall = kind === 'lime' ? 1.35 : kind === 'blossom' ? 0.75 : 1;
  k.add(lathe([[0.42, 0], [0.3, 0.25], [0.22, 0.8], [0.2, 2.6 * tall], [0.001, 2.7 * tall]], 7), BARK);
  // Branch stubs into the crown
  k.add(rod(v(0, 2.0 * tall, 0), v(0.7, 2.9 * tall, 0.2), 0.08, 5), BARK);
  k.add(rod(v(0, 2.2 * tall, 0), v(-0.6, 3.1 * tall, -0.3), 0.08, 5), BARK);
  const lumps: [number, number, number, number, number][] =
    kind === 'lime'
      ? [
          [0, 3.4, 0, 1.6, 1.25],
          [0, 4.8, 0, 1.4, 1.2],
          [0, 5.9, 0, 0.95, 1.2],
          [0.9, 4.0, 0.3, 0.9, 1],
          [-0.8, 4.3, -0.4, 0.9, 1],
        ]
      : kind === 'blossom'
        ? [
            [0, 2.6, 0, 1.25, 0.85],
            [0.9, 2.4, 0.3, 0.8, 0.85],
            [-0.85, 2.5, -0.2, 0.85, 0.85],
            [0.1, 3.2, 0.4, 0.8, 0.85],
          ]
        : [
            [0, 3.7, 0, 1.9, 0.9],
            [1.35, 3.3, 0.4, 1.25, 0.9],
            [-1.3, 3.4, -0.3, 1.3, 0.9],
            [0.3, 3.4, 1.25, 1.2, 0.9],
            [-0.2, 3.5, -1.3, 1.2, 0.9],
            [0.2, 4.7, 0.1, 1.3, 0.9],
          ];
  lumps.forEach(([x, y, z, r, sy], i) => {
    // Lower lumps a little darker so the crown reads as round
    const shade = y < (kind === 'lime' ? 4 : kind === 'blossom' ? 2.6 : 3.6) ? 0xc8cdc4 : LEAF;
    k.prop(blob(r, x, y, z, 1, sy, 1), i === 0 ? 0xdde2d8 : shade, { paint: true, sway: Math.min(1, (y - 2) / 4) });
  });
  if (kind === 'blossom') {
    for (let i = 0; i < 7; i += 1) {
      const a = i * 0.9;
      k.prop(ball(0.12, Math.cos(a) * 1.1, 2.4 + (i % 3) * 0.45, Math.sin(a) * 1.1, 1, 1, 1, 5), 0xfff3f6, { sway: 0.7 });
    }
  }
  return k;
}

function bayTree(): Kit {
  const k = new Kit();
  k.add(rbox(0.7, 0.6, 0.7, 0.08, 0, 0.3, 0), WOOD);
  k.add(box(0.74, 0.08, 0.74, 0, 0.52, 0), WSPU_GREEN);
  k.add(cyl(0.05, 0.06, 0.9, 5, 0, 1.0, 0), BARK);
  k.prop(blob(0.5, 0, 1.6, 0), 0x47803f, { sway: 0.3 });
  return k;
}

// ---- Seats, posts and boxes -----------------------------------------------------------------

function bench(): Kit {
  const k = new Kit();
  for (const sx of [-0.95, 0.95]) {
    // Scrolled cast-iron ends
    k.add(rod(v(sx, 0, 0.28), v(sx, 0.48, 0.22), 0.045, 5), IRON);
    k.add(rod(v(sx, 0, -0.28), v(sx, 0.95, -0.34), 0.045, 5), IRON);
    k.add(rod(v(sx, 0.48, 0.3), v(sx, 0.48, -0.3), 0.04, 5), IRON);
    k.add(ball(0.07, sx, 0.62, 0.3, 1, 1, 1, 5), IRON);
  }
  for (let i = 0; i < 4; i += 1) k.add(rbox(2.2, 0.06, 0.12, 0.03, 0, 0.5, 0.22 - i * 0.15), WOOD_LIGHT);
  for (let i = 0; i < 3; i += 1) k.add(rbox(2.2, 0.12, 0.05, 0.02, 0, 0.66 + i * 0.15, -0.3 - i * 0.015), WOOD_LIGHT);
  return k;
}

function pillarBox(): Kit {
  const k = new Kit();
  k.add(cyl(0.36, 0.36, 0.12, 12, 0, 0.06, 0), IRON);
  k.add(cyl(0.3, 0.32, 1.25, 12, 0, 0.72, 0), RED);
  k.add(cyl(0.37, 0.34, 0.1, 12, 0, 1.38, 0), RED);
  k.add(lathe([[0.36, 0], [0.33, 0.1], [0.22, 0.24], [0.001, 0.3]], 12, 0, 1.42, 0), RED);
  k.add(box(0.3, 0.05, 0.06, 0, 1.17, 0.3), 0x1a1214); // posting slot
  k.add(rbox(0.16, 0.16, 0.04, 0.02, 0, 0.92, 0.31), BRASS); // royal cypher plate
  k.add(box(0.2, 0.1, 0.03, 0, 0.66, 0.31), CREAM); // collection times
  return k;
}

function bollard(): Kit {
  const k = new Kit();
  k.add(lathe([[0.16, 0], [0.14, 0.1], [0.11, 0.6], [0.14, 0.68], [0.1, 0.78], [0.001, 0.86]], 8), IRON);
  k.add(cyl(0.13, 0.13, 0.05, 8, 0, 0.5, 0), BRASS);
  return k;
}

function streetSign(): Kit {
  const k = new Kit();
  k.add(cyl(0.05, 0.07, 2.6, 6, 0, 1.3, 0), LAMP_GREEN);
  k.add(ball(0.07, 0, 2.66, 0, 1, 1, 1, 5), BRASS);
  for (const [ry, y] of [[0, 2.35], [Math.PI / 2, 2.05]] as const) {
    k.add(rotY(rbox(0.95, 0.24, 0.04, 0.03, 0.5, y, 0), ry), 0x22407a);
    k.add(rotY(box(0.8, 0.07, 0.05, 0.5, y, 0), ry), CREAM);
  }
  return k;
}

function tramStop(): Kit {
  const k = new Kit();
  k.add(cyl(0.07, 0.1, 3.1, 6, 0, 1.55, 0), LAMP_GREEN);
  k.add(cyl(0.14, 0.14, 0.12, 6, 0, 0.06, 0), LAMP_GREEN);
  k.add(rbox(0.9, 0.55, 0.06, 0.04, 0, 2.75, 0), 0xa8322a);
  k.add(rbox(0.72, 0.36, 0.07, 0.03, 0, 2.75, 0), CREAM);
  k.add(box(0.5, 0.08, 0.075, 0, 2.75, 0), 0xa8322a);
  k.add(ball(0.08, 0, 3.15, 0, 1, 1, 1, 5), BRASS);
  return k;
}

function railing(): Kit {
  const k = new Kit();
  k.add(rod(v(-2, 1.45, 0), v(2, 1.45, 0), 0.04, 4), IRON);
  k.add(rod(v(-2, 0.3, 0), v(2, 0.3, 0), 0.04, 4), IRON);
  for (let x = -1.8; x <= 1.81; x += 0.3) {
    k.add(rod(v(x, 0, 0), v(x, 1.62, 0), 0.022, 4), IRON);
    const tip = new THREE.ConeGeometry(0.05, 0.16, 4);
    tip.translate(x, 1.7, 0);
    k.add(tip, BRASS);
  }
  for (const x of [-2, 2]) {
    k.add(cyl(0.07, 0.08, 1.8, 6, x, 0.9, 0), IRON);
    k.add(ball(0.09, x, 1.86, 0, 1, 1, 1, 5), BRASS);
  }
  return k;
}

function streetClock(): Kit {
  const k = new Kit();
  k.add(cyl(0.34, 0.4, 0.4, 8, 0, 0.2, 0), LAMP_GREEN);
  k.add(cyl(0.11, 0.16, 3.0, 8, 0, 1.9, 0), LAMP_GREEN);
  k.add(cyl(0.2, 0.2, 0.1, 8, 0, 1.2, 0), BRASS);
  // A drum clock with a face each side
  k.add(drumZ(0.52, 0.52, 0.3, 0, 3.75, 0, 16), LAMP_GREEN);
  for (const sz of [1, -1]) {
    k.add(drumZ(0.44, 0.44, 0.02, 0, 3.75, sz * 0.16, 16), CREAM);
    k.add(rotY(box(0.04, 0.3, 0.02, 0, 3.86, sz * 0.175), 0), 0x1a1214);
    const minute = new THREE.BoxGeometry(0.035, 0.36, 0.02);
    minute.translate(0, 0.16, 0);
    minute.rotateZ(-1.1);
    minute.translate(0, 3.75, sz * 0.18);
    k.add(minute, 0x1a1214);
    const torus = new THREE.TorusGeometry(0.47, 0.04, 4, 16);
    torus.translate(0, 3.75, sz * 0.16);
    k.add(torus, BRASS);
  }
  k.add(ball(0.12, 0, 4.36, 0, 1, 1, 1, 6), BRASS);
  return k;
}

// ---- Kiosks, columns, shelters ------------------------------------------------------------

/** A hexagonal newspaper kiosk with a domed roof, poster panels and the day's papers. */
function kiosk(): Kit {
  const k = new Kit();
  const R = 1.15;
  k.add(cyl(R + 0.1, R + 0.14, 0.2, 6, 0, 0.1, 0), STONE_DARK);
  k.prop(cyl(R, R, 2.3, 6, 0, 1.35, 0), 0xffffff, { paint: true });
  // Poster panels on five sides, the serving hatch on the front (+Z)
  const posters = [PURPLE, CREAM, WSPU_GREEN, 0xe8b53a, CREAM];
  for (let i = 0; i < 6; i += 1) {
    const a = (i / 6) * Math.PI * 2 + Math.PI / 6; // face normals of the hexagon
    if (i === 5) continue;
    const g = new THREE.BoxGeometry(0.9, 1.25, 0.03);
    g.translate(0, 1.45, R * Math.cos(Math.PI / 6) + 0.02);
    g.rotateY(a + Math.PI / 6 + Math.PI);
    k.add(g, posters[i]);
    const band = new THREE.BoxGeometry(0.9, 0.22, 0.035);
    band.translate(0, 1.75, R * Math.cos(Math.PI / 6) + 0.025);
    band.rotateY(a + Math.PI / 6 + Math.PI);
    k.add(band, i % 2 ? PURPLE : 0x1a1a24);
  }
  // Hatch on +Z with a counter of papers and a hanging placard
  const front = R * Math.cos(Math.PI / 6);
  k.add(box(1.0, 0.75, 0.06, 0, 1.55, front + 0.02), 0x2a1d17);
  k.add(rbox(1.2, 0.08, 0.45, 0.03, 0, 1.15, front + 0.18), WOOD);
  for (let i = 0; i < 3; i += 1) k.add(box(0.32, 0.06 + i * 0.03, 0.3, -0.38 + i * 0.38, 1.22 + i * 0.015, front + 0.2), PAPER);
  k.add(rbox(0.62, 0.8, 0.04, 0.03, 0.75, 0.55, front + 0.25), CREAM);
  k.add(box(0.5, 0.14, 0.05, 0.75, 0.75, front + 0.26), PURPLE);
  k.add(box(0.5, 0.08, 0.05, 0.75, 0.45, front + 0.26), 0x1a1a24);
  // Cornice, domed roof and finial
  k.prop(cyl(R + 0.22, R + 0.06, 0.2, 6, 0, 2.6, 0), 0xc8c8c8, { paint: true });
  k.add(lathe([[R + 0.28, 0], [R + 0.05, 0.25], [0.7, 0.6], [0.25, 0.95], [0.001, 1.05]], 6, 0, 2.7, 0), LAMP_GREEN);
  k.add(cyl(0.05, 0.05, 0.4, 5, 0, 3.9, 0), BRASS);
  k.add(ball(0.1, 0, 4.1, 0, 1, 1, 1, 6), BRASS);
  return k;
}

/** An advertising column wrapped in coloured bills, with a little green dome. */
function advertColumn(): Kit {
  const k = new Kit();
  k.add(cyl(0.72, 0.78, 0.3, 12, 0, 0.15, 0), STONE_DARK);
  k.add(cyl(0.6, 0.62, 2.6, 12, 0, 1.6, 0), LAMP_GREEN);
  const bills = [CREAM, PURPLE, 0xe8b53a, WSPU_GREEN, CREAM, RED, 0x7ab8d6, CREAM];
  for (let i = 0; i < bills.length; i += 1) {
    const g = new THREE.CylinderGeometry(0.635, 0.635, i % 2 ? 1.1 : 1.5, 3, 1, true, (i / bills.length) * Math.PI * 2, (Math.PI * 2) / bills.length);
    g.translate(0, i % 2 ? 1.85 : 1.6, 0);
    k.add(g, bills[i]);
  }
  k.add(cyl(0.74, 0.66, 0.16, 12, 0, 2.96, 0), LAMP_GREEN);
  k.add(lathe([[0.72, 0], [0.55, 0.3], [0.2, 0.6], [0.001, 0.68]], 12, 0, 3.04, 0), LAMP_GREEN);
  k.add(ball(0.1, 0, 3.78, 0, 1, 1, 1, 6), BRASS);
  return k;
}

/** A green timber cabmen's shelter with a pitched roof and little windows. */
function cabShelter(): Kit {
  const k = new Kit();
  k.prop(rbox(2.0, 2.0, 3.6, 0.06, 0, 1.1, 0), 0xffffff, { paint: true });
  k.add(box(2.06, 0.12, 3.66, 0, 0.12, 0), WOOD_DARK);
  for (const sx of [1, -1]) {
    for (const z of [-1.1, 0, 1.1]) {
      k.add(box(0.03, 0.55, 0.7, sx * 1.01, 1.45, z), 0xbfe0ee);
      k.add(box(0.035, 0.08, 0.78, sx * 1.01, 1.76, z), CREAM);
    }
  }
  k.add(box(0.8, 1.5, 0.04, 0, 0.9, 1.81), WOOD_DARK);
  // Pitched roof with a chimney
  const roof = new THREE.CylinderGeometry(1.35, 1.35, 3.9, 3, 1, false);
  roof.rotateX(Math.PI / 2);
  roof.rotateZ(Math.PI);
  roof.scale(1, 0.55, 1);
  roof.translate(0, 2.47, 0);
  k.add(roof, 0x3b4048);
  k.add(box(0.3, 0.6, 0.3, 0.5, 2.8, -1.1), 0x7b4536);
  k.add(cyl(0.08, 0.1, 0.2, 6, 0.5, 3.18, -1.1), 0xa86042);
  return k;
}

function drinkingFountain(): Kit {
  const k = new Kit();
  k.add(cyl(0.95, 1.05, 0.3, 8, 0, 0.15, 0), STONE_DARK);
  k.add(lathe([[0.9, 0], [0.95, 0.45], [0.82, 0.5], [0.8, 0.12]], 8, 0, 0.3, 0), STONE);
  k.add(cyl(0.8, 0.8, 0.04, 8, 0, 0.7, 0), WATER);
  k.add(lathe([[0.32, 0], [0.22, 0.3], [0.18, 1.3], [0.28, 1.45], [0.001, 1.5]], 8, 0, 0.3, 0), STONE);
  k.add(lathe([[0.42, 0], [0.4, 0.06], [0.2, 0.35], [0.001, 0.45]], 8, 0, 1.75, 0), LAMP_GREEN);
  k.add(ball(0.09, 0, 2.25, 0, 1, 1, 1, 6), BRASS);
  for (let i = 0; i < 4; i += 1) {
    const a = (i / 4) * Math.PI * 2;
    k.add(rod(v(Math.cos(a) * 0.2, 1.25, Math.sin(a) * 0.2), v(Math.cos(a) * 0.4, 1.2, Math.sin(a) * 0.4), 0.03, 4), BRASS);
  }
  return k;
}

function horseTrough(): Kit {
  const k = new Kit();
  k.add(rbox(3.0, 0.75, 1.0, 0.1, 0, 0.38, 0), STONE);
  k.add(box(2.7, 0.05, 0.75, 0, 0.7, 0), WATER);
  k.add(rbox(3.1, 0.1, 1.1, 0.04, 0, 0.78, 0), STONE_DARK);
  k.add(rbox(0.5, 1.4, 0.5, 0.06, 1.6, 0.7, -0.15), STONE);
  k.add(drumZ(0.05, 0.05, 0.3, 1.6, 1.1, 0.15, 6), BRASS);
  k.add(box(0.36, 0.2, 0.04, 1.6, 1.25, 0.11), CREAM);
  return k;
}

// ---- Trade and clutter ----------------------------------------------------------------------

function flowerBarrow(): Kit {
  const k = new Kit();
  // Tilted cart bed on two wheels, buckets of flowers, a striped umbrella
  k.prop(rbox(1.6, 0.35, 0.9, 0.05, 0, 0.85, 0), 0xffffff, { paint: true });
  k.add(rod(v(-0.8, 0.85, 0.32), v(-1.5, 0.95, 0.32), 0.035, 4), WOOD_DARK);
  k.add(rod(v(-0.8, 0.85, -0.32), v(-1.5, 0.95, -0.32), 0.035, 4), WOOD_DARK);
  k.add(rod(v(-0.7, 0.68, 0.3), v(-0.7, 0, 0.3), 0.03, 4), WOOD_DARK);
  k.add(rod(v(-0.7, 0.68, -0.3), v(-0.7, 0, -0.3), 0.03, 4), WOOD_DARK);
  cartWheel(k, 0, 0.42, 0.52, 0.4);
  cartWheel(k, 0, 0.42, -0.52, 0.4);
  k.add(rod(v(0, 0.42, -0.52), v(0, 0.42, 0.52), 0.03, 4), IRON);
  let s = 0;
  for (const x of [-0.45, 0.05, 0.55]) {
    for (const z of [-0.2, 0.2]) {
      k.add(cyl(0.16, 0.13, 0.25, 7, x, 1.13, z), 0x7a8c92);
      posy(k, x, 1.33, z, s, 0.11, 0.15);
      k.add(ball(0.12, x + 0.03, 1.27, z - 0.04, 1, 1.1, 1, 5), 0x4f8f45);
      s += 1;
    }
  }
  k.add(rod(v(0.7, 0.9, 0.35), v(0.7, 2.45, 0.35), 0.025, 4), WOOD_DARK);
  for (let i = 0; i < 8; i += 1) {
    const g = new THREE.ConeGeometry(1.0, 0.45, 2, 1, true, (i / 8) * Math.PI * 2, Math.PI / 4);
    g.translate(0.7, 2.55, 0.35);
    k.prop(g, i % 2 ? CREAM : 0xffffff, { paint: i % 2 === 0, sway: 0.15 });
  }
  return k;
}

function fruitCart(): Kit {
  const k = new Kit();
  k.add(rbox(2.0, 0.5, 1.1, 0.06, 0, 0.85, 0), WOOD);
  for (const sx of [-0.85, 0.85]) for (const sz of [-0.45, 0.45]) k.add(rod(v(sx, 0.6, sz), v(sx, 0, sz), 0.04, 4), WOOD_DARK);
  cartWheel(k, 0.5, 0.35, 0.6, 0.32);
  cartWheel(k, 0.5, 0.35, -0.6, 0.32);
  const fruit = [0xc8282e, 0xf08a24, 0x9cc43a, 0xf2d24a];
  for (let i = 0; i < 4; i += 1) {
    const x = -0.72 + i * 0.48;
    k.add(rbox(0.44, 0.2, 0.9, 0.03, x, 1.17, 0), WOOD_LIGHT);
    for (let j = 0; j < 6; j += 1) k.add(ball(0.09, x + ((j % 2) - 0.5) * 0.18, 1.32 + (j % 3) * 0.04, -0.3 + Math.floor(j / 2) * 0.3, 1, 1, 1, 5), fruit[i]);
  }
  // Canvas canopy on four poles
  for (const sx of [-0.95, 0.95]) for (const sz of [-0.5, 0.5]) k.add(rod(v(sx, 1.1, sz), v(sx, 2.2, sz), 0.025, 4), WOOD_DARK);
  for (let i = 0; i < 5; i += 1) k.prop(box(0.44, 0.06, 1.3, -0.88 + i * 0.44, 2.25 + (i % 2) * 0.01, 0), i % 2 ? CREAM : 0xffffff, { paint: i % 2 === 0, sway: 0.1 });
  return k;
}

function crates(): Kit {
  const k = new Kit();
  const crate = (x: number, y: number, z: number, ry: number, fill: number | null) => {
    k.add(rotY(rbox(0.6, 0.42, 0.45, 0.03, 0, 0, 0), ry).translate(x, y + 0.21, z), WOOD_LIGHT);
    k.add(rotY(box(0.62, 0.06, 0.47, 0, 0.08, 0), ry).translate(x, y + 0.21, z), WOOD_DARK);
    if (fill !== null) for (let j = 0; j < 4; j += 1) k.add(ball(0.1, x - 0.14 + (j % 2) * 0.28, y + 0.45, z - 0.1 + Math.floor(j / 2) * 0.2, 1, 0.9, 1, 5), fill);
  };
  crate(0, 0, 0, 0.1, 0x9cc43a);
  crate(0.62, 0, 0.08, -0.15, 0xc8282e);
  crate(0.3, 0.42, 0.02, 0.3, null);
  return k;
}

function barrels(): Kit {
  const k = new Kit();
  const barrel = (x: number, z: number, y = 0) => {
    k.add(lathe([[0.26, 0], [0.33, 0.2], [0.35, 0.4], [0.33, 0.6], [0.26, 0.8], [0.001, 0.8]], 9, x, y, z), WOOD);
    for (const h of [0.12, 0.68]) k.add(cyl(0.3, 0.3, 0.05, 9, x, y + h, z), IRON);
  };
  barrel(0, 0);
  barrel(0.7, 0.1);
  barrel(0.35, -0.55);
  return k;
}

function sandwichBoard(): Kit {
  const k = new Kit();
  for (const sz of [1, -1]) {
    const g = new THREE.BoxGeometry(0.7, 1.0, 0.04);
    g.rotateX(sz * 0.2);
    g.translate(0, 0.5, sz * 0.1);
    k.add(g, WOOD_DARK);
    const p = new THREE.BoxGeometry(0.58, 0.86, 0.02);
    p.rotateX(sz * 0.2);
    p.translate(0, 0.5, sz * 0.125);
    k.add(p, CREAM);
    for (const [y, c, w] of [[0.8, PURPLE, 0.46], [0.6, 0x1a1a24, 0.4], [0.45, 0x1a1a24, 0.3], [0.25, WSPU_GREEN, 0.46]] as const) {
      const b = new THREE.BoxGeometry(w, y === 0.8 || y === 0.25 ? 0.1 : 0.05, 0.02);
      b.translate(0, y - 0.5, 0);
      b.rotateX(sz * 0.2);
      b.translate(0, 0.5, sz * 0.135);
      k.add(b, c);
    }
  }
  return k;
}

function urnPlanter(): Kit {
  const k = new Kit();
  k.add(lathe([[0.3, 0], [0.32, 0.12], [0.16, 0.3], [0.18, 0.45], [0.45, 0.75], [0.5, 0.82], [0.001, 0.82]], 10), STONE);
  k.prop(blob(0.48, 0, 1.0, 0, 1, 0.7, 1), 0x4f8f45, { sway: 0.15 });
  posy(k, 0.15, 1.18, 0.12, 0, 0.1);
  posy(k, -0.2, 1.12, -0.1, 3, 0.1);
  k.prop(blob(0.14, 0.4, 0.82, 0.2, 1, 1.6, 1), 0x3f7a3a, { sway: 0.3 });
  return k;
}

function flowerBed(): Kit {
  const k = new Kit();
  k.add(cyl(1.6, 1.7, 0.3, 12, 0, 0.15, 0), STONE);
  k.add(cyl(1.45, 1.45, 0.06, 12, 0, 0.31, 0), 0x5a3a24);
  k.prop(blob(0.7, 0, 0.55, 0, 1.2, 0.55, 1.2), 0x4f8f45, { sway: 0.1 });
  for (let i = 0; i < 9; i += 1) {
    const a = (i / 9) * Math.PI * 2;
    posy(k, Math.cos(a) * 1.05, 0.45, Math.sin(a) * 1.05, i, 0.13, 0.15);
  }
  return k;
}

function hedge(): Kit {
  const k = new Kit();
  k.prop(rbox(3.6, 1.0, 0.9, 0.38, 0, 0.5, 0, 2), 0xffffff, { paint: true, sway: 0.05 });
  for (let i = 0; i < 4; i += 1) k.prop(blob(0.42, -1.35 + i * 0.9, 1.0, 0, 1, 0.55, 1), 0xe6e9e2, { paint: true, sway: 0.1 });
  return k;
}

function newsBundles(): Kit {
  const k = new Kit();
  const bundle = (x: number, y: number, z: number, ry: number, tie: number) => {
    k.add(rotY(rbox(0.55, 0.28, 0.4, 0.04, 0, 0, 0), ry).translate(x, y + 0.14, z), PAPER);
    k.add(rotY(box(0.57, 0.3, 0.05, 0, 0, 0), ry).translate(x, y + 0.14, z), tie);
    k.add(rotY(box(0.05, 0.3, 0.42, 0, 0, 0), ry).translate(x, y + 0.14, z), tie);
  };
  bundle(0, 0, 0, 0.1, PURPLE);
  bundle(0.6, 0, -0.05, -0.2, WSPU_GREEN);
  bundle(0.3, 0.28, 0, 0.4, PURPLE);
  bundle(-0.05, 0.28, 0.02, -0.3, 0xc0392b);
  bundle(0.25, 0.56, -0.02, 0.1, WSPU_GREEN);
  return k;
}

function milkChurns(): Kit {
  const k = new Kit();
  const churn = (x: number, z: number) => {
    k.add(lathe([[0.2, 0], [0.22, 0.05], [0.22, 0.5], [0.12, 0.65], [0.1, 0.78], [0.14, 0.8], [0.001, 0.84]], 9, x, 0, z), 0xc9cfd4);
    k.add(cyl(0.225, 0.225, 0.05, 9, x, 0.3, z), 0x8a9096);
  };
  churn(0, 0);
  churn(0.45, 0.05);
  churn(0.2, 0.42);
  return k;
}

function handcart(): Kit {
  const k = new Kit();
  k.add(rbox(1.2, 0.12, 0.8, 0.03, 0, 0.55, 0), WOOD);
  k.add(box(1.2, 0.3, 0.05, 0, 0.75, 0.38), WOOD);
  k.add(box(1.2, 0.3, 0.05, 0, 0.75, -0.38), WOOD);
  cartWheel(k, 0.1, 0.38, 0.47, 0.36);
  cartWheel(k, 0.1, 0.38, -0.47, 0.36);
  k.add(rod(v(-0.6, 0.55, 0.3), v(-1.4, 0.75, 0.3), 0.03, 4), WOOD_DARK);
  k.add(rod(v(-0.6, 0.55, -0.3), v(-1.4, 0.75, -0.3), 0.03, 4), WOOD_DARK);
  k.add(rod(v(-0.5, 0.55, 0), v(-0.5, 0, 0), 0.03, 4), WOOD_DARK);
  // A sack and a parcel aboard
  k.add(ball(0.3, -0.1, 0.85, 0.05, 1.1, 0.8, 0.9, 7), 0xcdb48a);
  k.add(rbox(0.4, 0.3, 0.35, 0.04, 0.35, 0.78, -0.08), 0xa0794e);
  return k;
}

function pigeons(): Kit {
  const k = new Kit();
  const bird = (x: number, z: number, ry: number) => {
    const body = ball(0.1, 0, 0.1, 0, 1, 0.8, 1.5, 6);
    const head = ball(0.055, 0, 0.2, 0.12, 1, 1, 1, 5);
    const beak = new THREE.ConeGeometry(0.02, 0.05, 4);
    beak.rotateX(Math.PI / 2);
    beak.translate(0, 0.2, 0.18);
    const tail = box(0.08, 0.02, 0.1, 0, 0.12, -0.17);
    for (const [g, c] of [[body, 0x8d94a0], [head, 0x6d7484], [beak, 0xe8a24a], [tail, 0x5a606c]] as const) {
      g.rotateY(ry);
      g.translate(x, 0, z);
      k.add(g, c);
    }
  };
  bird(0, 0, 0.3);
  bird(0.45, 0.2, 2.2);
  bird(-0.3, 0.4, -1.2);
  bird(0.2, -0.45, 4.0);
  return k;
}

function parkedBicycle(): Kit {
  const k = new Kit();
  // A bicycle leaning on its stand, sideways to +Z
  const wheel = (z: number) => {
    const t = new THREE.TorusGeometry(0.36, 0.03, 4, 14);
    t.rotateY(Math.PI / 2);
    t.translate(0, 0.38, z);
    k.add(t, 0x1d1a1a);
    k.add(drumX(0.04, 0.08, 0, 0.38, z, 6), BRASS);
    for (let i = 0; i < 4; i += 1) {
      const a = (i / 4) * Math.PI;
      k.add(rod(v(0, 0.38 - Math.cos(a) * 0.33, z - Math.sin(a) * 0.33), v(0, 0.38 + Math.cos(a) * 0.33, z + Math.sin(a) * 0.33), 0.008, 3), 0xd8d0b8);
    }
  };
  wheel(0.6);
  wheel(-0.58);
  const F = 0x2a4a7a;
  k.add(rod(v(0, 0.98, 0.45), v(0, 0.48, 0.05), 0.03, 5), F);
  k.add(rod(v(0, 0.48, 0.05), v(0, 0.36, -0.05), 0.03, 5), F);
  k.add(rod(v(0, 0.36, -0.05), v(0, 0.98, -0.25), 0.03, 5), F);
  k.add(rod(v(0, 0.38, -0.58), v(0, 0.36, -0.05), 0.02, 4), F);
  k.add(rod(v(0, 0.38, -0.58), v(0, 0.92, -0.25), 0.02, 4), F);
  k.add(rod(v(0, 0.38, 0.6), v(0, 0.98, 0.48), 0.022, 4), F);
  k.add(ball(0.11, 0, 1.0, -0.25, 1, 0.35, 1.5, 6), 0x5c341d);
  k.add(rod(v(-0.28, 1.1, 0.34), v(0.28, 1.1, 0.34), 0.018, 4), BRASS);
  k.add(rbox(0.34, 0.22, 0.26, 0.05, 0, 0.98, 0.72), 0xc2985c);
  const out = k;
  return out;
}

function organGrinder(): Kit {
  const k = new Kit();
  k.add(rod(v(0, 0, 0), v(0, 0.9, 0), 0.04, 5), WOOD_DARK);
  k.add(rbox(0.8, 0.6, 0.5, 0.06, 0, 1.15, 0), 0x8a2434);
  k.add(rbox(0.7, 0.45, 0.04, 0.04, 0, 1.15, 0.26), 0xe2b545);
  for (let i = 0; i < 6; i += 1) k.add(cyl(0.025, 0.025, 0.25 + (i % 3) * 0.06, 5, -0.25 + i * 0.1, 1.15, 0.29), 0xf6efdc);
  k.add(rod(v(0.42, 1.2, 0), v(0.55, 1.2, 0), 0.02, 4), BRASS);
  k.add(rod(v(0.55, 1.2, 0), v(0.55, 1.05, 0.1), 0.02, 4), BRASS);
  // A shawl over the top and a tin cup on the side
  k.add(rbox(0.84, 0.06, 0.54, 0.03, 0, 1.47, 0), 0x2f7a4a);
  k.add(cyl(0.06, 0.05, 0.1, 6, -0.45, 1.05, 0.1), 0xc9cfd4);
  return k;
}

// ---- Catalogue ------------------------------------------------------------------------------

// ---- Rooftops -------------------------------------------------------------------------------

/** A dormer window with a rounded lead cap; front faces +Z, it reaches 2.6 m back into the roof. */
function dormer(): Kit {
  const k = new Kit();
  const SLATE = 0x4d5868;
  k.add(box(1.8, 1.55, 2.6, 0, 0.78, -1.3), SLATE);
  // Rounded cap over the front
  const cap = archRoof(1.05, Math.PI * 0.42, 2.8, 0.55, 1.45, -1.25);
  k.add(cap, 0x3f4856);
  // Painted frame, glass and glazing bars
  k.add(rbox(1.42, 1.18, 0.12, 0.05, 0, 0.82, 0.02), CREAM);
  k.add(box(1.08, 0.86, 0.06, 0, 0.84, 0.07), 0x2c3a55);
  k.add(box(0.06, 0.86, 0.04, 0, 0.84, 0.11), CREAM);
  k.add(box(1.08, 0.06, 0.04, 0, 0.9, 0.11), CREAM);
  // A warm lamp-lit pane and a window box of flowers
  k.prop(box(0.48, 0.36, 0.03, 0.27, 0.66, 0.1), GLOW, { glow: true });
  k.add(rbox(1.3, 0.2, 0.3, 0.04, 0, 0.18, 0.2), WOOD);
  for (let i = 0; i < 4; i += 1) posy(k, -0.45 + i * 0.3, 0.34, 0.22, i + 3, 0.1, 0.4);
  return k;
}

/** A sooty brick chimney stack with a stone cope and a row of terracotta pots. */
function chimneyStack(): Kit {
  const k = new Kit();
  k.add(box(2.4, 3.2, 1.1, 0, 1.6, 0), 0x8a4a38);
  k.add(box(2.42, 0.22, 1.12, 0, 1.2, 0), 0x7a3f30);
  k.add(rbox(2.7, 0.3, 1.35, 0.05, 0, 3.3, 0), STONE);
  for (let i = 0; i < 3; i += 1) {
    const x = -0.75 + i * 0.75;
    k.add(lathe([[0.2, 0], [0.24, 0.1], [0.18, 0.5], [0.22, 0.62], [0.2, 0.7]], 6, x, 3.45, 0), 0xb8643c);
  }
  return k;
}

const BUILDERS: Record<FurnitureKind, () => Kit> = {
  dormer,
  chimneyStack,
  gasLamp: () => gasLamp(false),
  gasLampBaskets: () => gasLamp(true),
  treeOak: () => tree('oak'),
  treeLime: () => tree('lime'),
  treeBlossom: () => tree('blossom'),
  bayTree,
  bench,
  pillarBox,
  kiosk,
  advertColumn,
  flowerBarrow,
  fruitCart,
  crates,
  barrels,
  sandwichBoard,
  streetClock,
  urnPlanter,
  bollard,
  horseTrough,
  drinkingFountain,
  cabShelter,
  newsBundles,
  milkChurns,
  handcart,
  flowerBed,
  hedge,
  tramStop,
  railing,
  pigeons,
  streetSign,
  parkedBicycle,
  organGrinder,
};

/** Ink outline thickness per model, in metres: big pieces get a bolder line. */
const INK: Partial<Record<FurnitureKind, number>> = {
  treeOak: 0.06,
  treeLime: 0.06,
  treeBlossom: 0.05,
  kiosk: 0.04,
  cabShelter: 0.045,
  advertColumn: 0.04,
  horseTrough: 0.035,
  hedge: 0.045,
  pigeons: 0.012,
  railing: 0.015,
  parkedBicycle: 0.012,
  streetSign: 0.018,
  bollard: 0.018,
  dormer: 0.04,
  chimneyStack: 0.05,
};

export const FURNITURE_KINDS = Object.keys(BUILDERS) as FurnitureKind[];

/**
 * The distant version of one kind: rounder parts with fewer facets, no flowers or small
 * trims, and no ink hull (a line that thin is lost at that distance anyway).
 */
export function buildFurnitureGeometryFar(kind: FurnitureKind): THREE.BufferGeometry {
  LOW = true;
  try {
    return BUILDERS[kind]().dropSmallParts(0.24).buildProp();
  } finally {
    LOW = false;
  }
}

/** The finished geometry for one kind: vertex-coloured, with aProp and its ink hull. */
export function buildFurnitureGeometry(kind: FurnitureKind): THREE.BufferGeometry {
  return withInkHull(BUILDERS[kind]().buildProp(), INK[kind] ?? 0.025);
}

/** Collision radius (m) used for spacing when the furniture is placed. */
export const FURNITURE_RADIUS: Record<FurnitureKind, number> = {
  gasLamp: 0.5,
  gasLampBaskets: 0.6,
  treeOak: 2.6,
  treeLime: 1.8,
  treeBlossom: 1.6,
  bayTree: 0.5,
  bench: 1.2,
  pillarBox: 0.5,
  kiosk: 1.7,
  advertColumn: 0.9,
  flowerBarrow: 1.5,
  fruitCart: 1.4,
  crates: 0.9,
  barrels: 0.9,
  sandwichBoard: 0.5,
  streetClock: 0.6,
  urnPlanter: 0.6,
  bollard: 0.3,
  horseTrough: 1.7,
  drinkingFountain: 1.1,
  cabShelter: 2.1,
  newsBundles: 0.7,
  milkChurns: 0.6,
  handcart: 1.3,
  flowerBed: 1.8,
  hedge: 1.9,
  tramStop: 0.5,
  railing: 2.0,
  pigeons: 0.6,
  streetSign: 0.6,
  parkedBicycle: 0.8,
  organGrinder: 0.7,
  dormer: 1.0,
  chimneyStack: 1.3,
};
