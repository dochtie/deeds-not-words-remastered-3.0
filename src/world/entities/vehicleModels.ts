import * as THREE from 'three';
import {
  archRoof,
  ball,
  box,
  drumX,
  drumZ,
  Kit,
  lamp,
  mudguard,
  rbox,
  rod,
  v,
} from '../storybookKit';

/**
 * Storybook vehicle models: chunky rounded bodies, curved mudguards, brass lamps and
 * spoked wheels, each built as ONE vertex-coloured geometry so a whole fleet of a kind
 * is one instanced draw call (plus its ink outline).
 *
 * Space: metres, ground at y = 0, front of the vehicle towards +Z, centred on x = 0.
 * Wheels are not part of the bodies: they spin, so they are drawn by the shared wheel
 * InstancedMesh (createSpokedWheelGeometry) at the mounts vehicles.ts defines.
 */

// ---- Wheels ------------------------------------------------------------------------------------

/**
 * One spoked wheel for every vehicle: rubber tyre, painted wooden spokes, brass hub.
 * Axis along X, radius 0.38, 0.28 wide, so the old wheel mounts' scales still apply.
 */
export function createSpokedWheelGeometry(): THREE.BufferGeometry {
  const kit = new Kit();
  const tyre = new THREE.TorusGeometry(0.33, 0.06, 4, 14);
  tyre.rotateY(Math.PI / 2);
  tyre.scale(2.2, 1, 1);
  kit.add(tyre, 0x1d1a1a);
  const rim = new THREE.TorusGeometry(0.28, 0.025, 3, 12);
  rim.rotateY(Math.PI / 2);
  rim.scale(3, 1, 1);
  kit.add(rim, 0xc9ae6a);
  for (let i = 0; i < 8; i += 1) {
    const a = (i / 8) * Math.PI * 2;
    const g = new THREE.BoxGeometry(0.06, 0.26, 0.035);
    g.translate(0, 0.15, 0);
    g.rotateX(a);
    kit.add(g, 0xe2cf9c);
  }
  kit.add(drumX(0.075, 0.24, 0, 0, 0, 8), 0xd9a83c);
  kit.add(drumX(0.045, 0.3, 0, 0, 0, 6), 0x3a2a1c);
  return kit.build();
}

// ---- 1910 open tourer (borrowable motorcars) ---------------------------------------------------

/**
 * The open-top tourer: long rounded bonnet with louvres, brass radiator and lamps,
 * sweeping mudguards joined by running boards, buttoned leather seats front and back,
 * a brass-framed windscreen, steering wheel, bulb horn and a spare tyre.
 * Body panels are white-ish so the per-car instance colour paints them.
 */
export function buildTourerGeometry(): THREE.BufferGeometry {
  const PAINT = 0xffffff; // tinted per car
  const PAINT_DARK = 0xb9c4bd;
  const LEATHER = 0x6b3a1f;
  const LEATHER_DARK = 0x4a2814;
  const BRASS = 0xe0b243;
  const IRON = 0x24262b;
  const GLASS = 0xbfe0ee;
  const k = new Kit();
  // Chassis tub with a rolled top edge
  k.paint(rbox(1.6, 0.62, 2.7, 0.16, 0, 0.88, -0.45, 2), PAINT);
  k.paint(rbox(1.66, 0.08, 2.74, 0.04, 0, 1.2, -0.45), PAINT_DARK);
  // Bonnet: rounded, slightly narrower, with louvres down each side
  k.paint(rbox(1.24, 0.58, 1.3, 0.2, 0, 1.0, 1.32, 2), PAINT);
  for (let i = 0; i < 5; i += 1) {
    const z = 0.9 + i * 0.2;
    k.paint(box(0.02, 0.24, 0.05, 0.62, 1.0, z), PAINT_DARK);
    k.paint(box(0.02, 0.24, 0.05, -0.62, 1.0, z), PAINT_DARK);
  }
  // Brass radiator with honeycomb face and a cap
  k.add(rbox(1.08, 0.74, 0.16, 0.06, 0, 1.06, 2.02), BRASS);
  k.add(box(0.9, 0.56, 0.02, 0, 1.06, 2.105), 0x8a6a2a);
  k.add(drumZ(0.05, 0.05, 0.12, 0, 1.47, 2.0, 8), BRASS);
  k.add(ball(0.05, 0, 1.52, 2.0), BRASS);
  // Lamps and bulb horn
  lamp(k, 0.58, 1.2, 2.12, 0.15);
  lamp(k, -0.58, 1.2, 2.12, 0.15);
  k.add(drumZ(0.09, 0.03, 0.35, 0.78, 1.38, 1.62, 8), BRASS);
  k.add(ball(0.07, 0.78, 1.38, 1.4, 1, 1, 1.2), 0x2a1a12);
  // Mudguards over all four wheels, running boards between them
  for (const sx of [1, -1]) {
    k.paint(mudguard(0.52, 0.36, sx * 0.92, 0.42, 1.28), PAINT_DARK);
    k.paint(mudguard(0.52, 0.36, sx * 0.92, 0.42, -1.18), PAINT_DARK);
    k.add(rbox(0.38, 0.06, 1.55, 0.03, sx * 0.94, 0.45, 0.05), IRON);
    k.add(box(0.06, 0.18, 1.5, sx * 0.79, 0.53, 0.05), IRON);
  }
  // Seats: buttoned leather benches with rolled tops
  k.add(rbox(1.36, 0.26, 0.7, 0.1, 0, 1.18, 0.08), LEATHER);
  k.add(rbox(1.36, 0.55, 0.2, 0.09, 0, 1.45, -0.3), LEATHER);
  k.add(rbox(1.42, 0.3, 0.8, 0.1, 0, 1.2, -1.05), LEATHER);
  k.add(rbox(1.42, 0.62, 0.22, 0.1, 0, 1.52, -1.5), LEATHER);
  for (const sx of [-0.4, 0, 0.4]) {
    k.add(box(0.05, 0.05, 0.03, sx, 1.52, -0.19), LEATHER_DARK);
    k.add(box(0.05, 0.05, 0.03, sx, 1.6, -1.38), LEATHER_DARK);
  }
  // Windscreen in a brass frame; steering column and wheel
  k.add(box(1.4, 0.5, 0.03, 0, 1.6, 0.56), GLASS);
  k.add(rod(v(-0.72, 1.22, 0.56), v(-0.72, 1.88, 0.56), 0.03), BRASS);
  k.add(rod(v(0.72, 1.22, 0.56), v(0.72, 1.88, 0.56), 0.03), BRASS);
  k.add(rod(v(-0.72, 1.86, 0.56), v(0.72, 1.86, 0.56), 0.03), BRASS);
  k.add(rod(v(0.36, 1.05, 0.62), v(0.36, 1.58, 0.28), 0.03), IRON);
  {
    const wheel = new THREE.TorusGeometry(0.19, 0.025, 5, 16);
    wheel.rotateX(-Math.PI / 2 + 0.6);
    wheel.translate(0.36, 1.6, 0.27);
    k.add(wheel, 0x3a2a1c);
  }
  // Spare tyre strapped at the back
  {
    const spare = new THREE.TorusGeometry(0.33, 0.07, 5, 14);
    spare.translate(0, 1.15, -1.86);
    k.add(spare, 0x1d1a1a);
    k.add(drumZ(0.12, 0.12, 0.1, 0, 1.15, -1.86, 10), BRASS);
  }
  // Rear lamp
  k.add(drumZ(0.07, 0.07, 0.1, 0.62, 1.0, -1.82, 8), 0xc0392b);
  return k.build();
}

// ---- Motor cab (ambient traffic) -----------------------------------------------------------

/**
 * A landaulette motor cab: tourer front, an enclosed rear cabin with arched roof and
 * windows, a folded hood, and a taxi meter by the driver. Tinted per cab.
 */
export function buildMotorCabGeometry(): THREE.BufferGeometry {
  const PAINT = 0xffffff;
  const PAINT_DARK = 0xaeb6bf;
  const ROOF = 0x2a2628;
  const BRASS = 0xe0b243;
  const IRON = 0x24262b;
  const GLASS = 0xbfe0ee;
  const LEATHER = 0x5a3420;
  const k = new Kit();
  k.paint(rbox(1.62, 0.6, 3.5, 0.16, 0, 0.86, -0.05, 2), PAINT_DARK);
  k.paint(rbox(1.22, 0.56, 1.25, 0.2, 0, 1.0, 1.3, 2), PAINT);
  for (let i = 0; i < 4; i += 1) {
    k.paint(box(0.02, 0.22, 0.05, 0.61, 1.0, 0.95 + i * 0.22), PAINT_DARK);
    k.paint(box(0.02, 0.22, 0.05, -0.61, 1.0, 0.95 + i * 0.22), PAINT_DARK);
  }
  k.add(rbox(1.06, 0.7, 0.15, 0.06, 0, 1.05, 1.98), BRASS);
  k.add(box(0.88, 0.54, 0.02, 0, 1.05, 2.06), 0x8a6a2a);
  lamp(k, 0.56, 1.18, 2.08, 0.14);
  lamp(k, -0.56, 1.18, 2.08, 0.14);
  // Driver's bench and the cabin behind
  k.add(rbox(1.3, 0.24, 0.6, 0.09, 0, 1.18, 0.35), LEATHER);
  k.paint(rbox(1.56, 1.1, 1.7, 0.18, 0, 1.68, -0.85, 2), PAINT);
  {
    // Arched cabin roof
    k.add(archRoof(0.85, Math.PI * 0.32, 1.76, 0.4, 2.02, -0.85), ROOF);
  }
  for (const sx of [1, -1]) {
    k.add(rbox(0.04, 0.5, 1.2, 0.03, sx * 0.785, 1.88, -0.85), GLASS);
    k.paint(box(0.05, 0.56, 0.05, sx * 0.79, 1.88, -0.85), PAINT_DARK);
    k.add(mudguard(0.52, 0.36, sx * 0.92, 0.42, 1.28), IRON);
    k.add(mudguard(0.52, 0.36, sx * 0.92, 0.42, -1.18), IRON);
    k.add(rbox(0.36, 0.06, 1.5, 0.03, sx * 0.94, 0.45, 0.05), IRON);
    // Brass door handle
    k.add(box(0.03, 0.03, 0.12, sx * 0.8, 1.55, -0.4), BRASS);
  }
  k.add(box(1.36, 0.46, 0.03, 0, 1.92, 0.04), GLASS); // front cabin window
  // Taxi meter on a stalk beside the driver
  k.add(rod(v(0.7, 1.2, 0.6), v(0.7, 1.55, 0.6), 0.02), IRON);
  k.add(rbox(0.14, 0.18, 0.1, 0.03, 0.7, 1.62, 0.6), 0xc0392b);
  // Folded hood over the back of the cabin
  k.add(rbox(1.5, 0.22, 0.4, 0.1, 0, 2.08, -1.7, 2), ROOF);
  k.add(drumZ(0.07, 0.07, 0.1, 0.62, 1.0, -1.8, 8), 0xc0392b);
  return k.build();
}

// ---- Fleet Press delivery van --------------------------------------------------------------

/**
 * A 1909 motor van: bonneted cab with an overhanging roof, a tall cargo box with an
 * arched roof, a brass roof rail piled with tied bundles of newspapers, and mudguards.
 * The "VOTES FOR WOMEN" side boards are drawn separately (they carry a texture).
 */
export function buildDeliveryVanGeometry(): THREE.BufferGeometry {
  const BODY = 0x5a2049;
  const BODY_DARK = 0x3f1533;
  const CAB = 0x262a33;
  const BRASS = 0xe0b243;
  const IRON = 0x1d1f24;
  const GLASS = 0xbfe0ee;
  const PAPER = 0xf3ead2;
  const TWINE = 0x6a1b9a;
  const k = new Kit();
  // Cargo box with an arched roof
  k.add(rbox(1.96, 1.5, 2.9, 0.14, 0, 1.38, -0.68, 2), BODY);
  k.add(archRoof(1.05, Math.PI * 0.35, 3.0, 0.45, 1.85, -0.68), BODY_DARK);
  // Rear doors with brass handles and hinges
  k.add(box(0.02, 1.3, 0.03, 0, 1.4, -2.14), BODY_DARK);
  k.add(box(0.08, 0.06, 0.06, 0.12, 1.4, -2.15), BRASS);
  k.add(box(0.08, 0.06, 0.06, -0.12, 1.4, -2.15), BRASS);
  // Cab: bonnet, cab body, roof overhang, windscreen
  k.add(rbox(1.24, 0.6, 1.05, 0.2, 0, 1.0, 1.6, 2), CAB);
  k.add(rbox(1.78, 1.25, 0.95, 0.12, 0, 1.2, 0.75, 2), CAB);
  k.add(rbox(1.9, 0.12, 1.35, 0.05, 0, 1.9, 0.9), CAB);
  k.add(box(1.5, 0.5, 0.03, 0, 1.55, 1.23), GLASS);
  for (const sx of [1, -1]) {
    k.add(rbox(0.03, 0.45, 0.6, 0.02, sx * 0.895, 1.55, 0.78), GLASS);
    k.add(mudguard(0.56, 0.4, sx * 1.02, 0.44, 1.48), IRON);
    k.add(mudguard(0.56, 0.4, sx * 1.02, 0.44, -1.42), IRON);
    k.add(rbox(0.36, 0.06, 2.1, 0.03, sx * 1.04, 0.46, 0.03), IRON);
  }
  k.add(rbox(1.06, 0.7, 0.15, 0.06, 0, 1.05, 2.15), BRASS);
  k.add(box(0.88, 0.54, 0.02, 0, 1.05, 2.23), 0x8a6a2a);
  lamp(k, 0.62, 1.2, 2.2, 0.15);
  lamp(k, -0.62, 1.2, 2.2, 0.15);
  // Brass roof rail and bundles of the latest edition, tied in the colours
  for (const sx of [1, -1]) k.add(rod(v(sx * 0.82, 2.4, -1.95), v(sx * 0.82, 2.4, 0.55), 0.03), BRASS);
  const bundles: [number, number, number][] = [
    [-0.42, 2.48, -1.35],
    [0.42, 2.48, -1.35],
    [0.0, 2.48, -0.55],
    [-0.25, 2.78, -0.95],
    [0.38, 2.46, 0.15],
  ];
  for (const [x, y, z] of bundles) {
    k.add(rbox(0.66, 0.3, 0.78, 0.05, x, y, z), PAPER);
    k.add(box(0.68, 0.06, 0.8, x, y, z), TWINE);
    k.add(box(0.07, 0.32, 0.8, x, y, z), TWINE);
  }
  return k.build();
}

// ---- Safety bicycle ----------------------------------------------------------------------

/** A ladies' safety bicycle with a swept frame, sprung saddle and a wicker basket of leaflets. */
export function buildBicycleGeometry(): THREE.BufferGeometry {
  const FRAME = 0x1f3a2c;
  const BRASS = 0xd9a83c;
  const LEATHER = 0x5c341d;
  const WICKER = 0xc2985c;
  const k = new Kit();
  const crank = v(0, 0.36, -0.05);
  const seat = v(0, 0.98, -0.25);
  const head = v(0, 0.98, 0.48);
  // Step-through frame: down tube swooping low, seat tube, stays
  k.add(rod(head, v(0, 0.5, 0.05), 0.03), FRAME);
  k.add(rod(v(0, 0.5, 0.05), crank, 0.03), FRAME);
  k.add(rod(crank, seat, 0.03), FRAME);
  for (const sx of [0.06, -0.06]) {
    k.add(rod(v(sx, 0.38, -0.6), v(sx * 0.5, 0.36, -0.05), 0.018), FRAME);
    k.add(rod(v(sx, 0.38, -0.6), v(sx * 0.3, 0.92, -0.25), 0.018), FRAME);
    k.add(rod(v(sx, 0.38, 0.62), v(sx * 0.3, 0.98, 0.5), 0.02), FRAME);
  }
  // Mudguards
  k.add(mudguard(0.44, 0.09, 0, 0.38, -0.6, Math.PI * 0.9), FRAME);
  k.add(mudguard(0.44, 0.09, 0, 0.38, 0.62, Math.PI * 0.7), FRAME);
  // Chain guard, crank and pedals
  k.add(rbox(0.03, 0.14, 0.62, 0.03, 0.07, 0.37, -0.33), FRAME);
  k.add(drumX(0.09, 0.05, 0.06, 0.36, -0.05, 12), BRASS);
  k.add(box(0.12, 0.03, 0.06, 0.14, 0.24, -0.05), 0x2a2a2a);
  k.add(box(0.12, 0.03, 0.06, -0.14, 0.48, -0.05), 0x2a2a2a);
  // Sprung leather saddle
  k.add(ball(0.12, 0, 1.0, -0.25, 1.0, 0.35, 1.5), LEATHER);
  k.add(rod(v(0.05, 0.94, -0.33), v(0.05, 0.99, -0.33), 0.012), BRASS);
  k.add(rod(v(-0.05, 0.94, -0.33), v(-0.05, 0.99, -0.33), 0.012), BRASS);
  // Swept-back handlebars with cork grips and a bell
  k.add(rod(head, v(0, 1.1, 0.46), 0.025), BRASS);
  k.add(rod(v(-0.3, 1.12, 0.32), v(0, 1.1, 0.46), 0.018), BRASS);
  k.add(rod(v(0.3, 1.12, 0.32), v(0, 1.1, 0.46), 0.018), BRASS);
  k.add(drumX(0.03, 0.12, -0.33, 1.12, 0.3, 6), 0x3b2416);
  k.add(drumX(0.03, 0.12, 0.33, 1.12, 0.3, 6), 0x3b2416);
  k.add(ball(0.035, 0.12, 1.13, 0.43, 1, 0.7, 1), BRASS);
  // Wicker basket full of purple, white and green leaflets
  k.add(rbox(0.38, 0.24, 0.28, 0.06, 0, 0.96, 0.72), WICKER);
  k.add(box(0.3, 0.05, 0.2, 0, 1.08, 0.72), 0xfaf5e6);
  k.add(box(0.12, 0.05, 0.12, -0.08, 1.11, 0.7), 0x6a1b9a);
  k.add(box(0.12, 0.05, 0.12, 0.08, 1.11, 0.74), 0x1b7a43);
  return k.build();
}

// ---- Edinburgh electric tram --------------------------------------------------------------

/**
 * An open-top double-deck tram in madder-red and cream: rounded saloon with a row of
 * arched windows, open platforms with dashes and brass stanchions, a spiral stair at
 * each end, garden seats on the open top behind decency boards, lamps, and the trolley
 * pole reaching up to the wires.
 */
export function buildTramGeometry(): THREE.BufferGeometry {
  const MADDER = 0x8e1f26;
  const CREAM = 0xf4ecd8;
  const TEAK = 0x6a3f22;
  const BRASS = 0xe0b243;
  const IRON = 0x24252a;
  const GLASS = 0xb4d3e2;
  const ADVERT = 0x6a1b9a;
  const k = new Kit();
  // Truck and lifeguards
  k.add(rbox(2.0, 0.34, 6.2, 0.08, 0, 0.46, 0), IRON);
  k.add(box(2.2, 0.08, 0.5, 0, 0.3, 4.4), IRON);
  k.add(box(2.2, 0.08, 0.5, 0, 0.3, -4.4), IRON);
  // Lower saloon: madder rocker panels, cream window band, arched windows, roof
  k.add(rbox(2.42, 0.95, 6.5, 0.14, 0, 1.08, 0, 2), MADDER);
  k.add(rbox(2.46, 0.16, 6.56, 0.06, 0, 1.55, 0), CREAM);
  k.add(rbox(2.3, 1.0, 6.3, 0.1, 0, 2.08, 0), GLASS);
  for (let i = 0; i <= 6; i += 1) {
    const z = -3.0 + i * 1.0;
    for (const sx of [1, -1]) k.add(rbox(0.1, 1.02, 0.16, 0.04, sx * 1.16, 2.08, z), TEAK);
  }
  for (let i = 0; i < 6; i += 1) {
    const z = -2.5 + i * 1.0;
    for (const sx of [1, -1]) {
      const arch = new THREE.CylinderGeometry(0.42, 0.42, 0.1, 10, 1, false, 0, Math.PI);
      arch.rotateZ(Math.PI / 2);
      arch.scale(1, 0.4, 1);
      arch.translate(sx * 1.17, 2.5, z);
      k.add(arch, TEAK);
    }
  }
  k.add(rbox(2.5, 0.22, 6.6, 0.08, 0, 2.66, 0), CREAM);
  // Upper deck floor overhanging the platforms
  k.add(rbox(2.5, 0.12, 8.6, 0.05, 0, 2.8, 0), TEAK);
  // Platforms, curved dashes with lamps and route boards
  for (const sz of [1, -1]) {
    k.add(rbox(2.3, 0.12, 1.0, 0.04, 0, 0.7, sz * 3.75), TEAK);
    const dash = new THREE.CylinderGeometry(1.15, 1.15, 0.95, 16, 1, true, sz > 0 ? -Math.PI / 2 : Math.PI / 2, Math.PI);
    dash.scale(1, 1, 0.45);
    dash.translate(0, 1.2, sz * 3.95);
    k.add(dash, MADDER);
    k.add(rbox(2.32, 0.08, 1.1, 0.03, 0, 1.68, sz * 3.95), CREAM);
    lamp(k, 0, 1.3, sz * 4.48, 0.16);
    for (const sx of [1, -1]) k.add(rod(v(sx * 1.05, 0.76, sz * 4.2), v(sx * 1.05, 2.78, sz * 4.2), 0.035), BRASS);
    // Spiral stair up to the top deck
    for (let s = 0; s < 7; s += 1) {
      const a = (s / 7) * Math.PI * 0.95;
      const r = 0.55;
      const x = Math.cos(a) * r * (sz > 0 ? 1 : -1);
      const z = sz * (3.6 + Math.sin(a) * 0.4);
      k.add(box(0.5, 0.05, 0.28, x, 0.95 + s * 0.27, z), TEAK);
    }
    k.add(rod(v(0, 0.76, sz * 3.6), v(0, 2.8, sz * 3.6), 0.04), BRASS);
  }
  // Top deck: decency boards with a purple advert band, brass rail, garden seats
  for (const sx of [1, -1]) {
    k.add(rbox(0.1, 0.7, 8.2, 0.04, sx * 1.2, 3.2, 0), CREAM);
    k.add(box(0.12, 0.26, 6.6, sx * 1.2, 3.22, 0), ADVERT);
    k.add(rod(v(sx * 1.2, 3.62, -4.1), v(sx * 1.2, 3.62, 4.1), 0.035), BRASS);
  }
  for (const sz of [1, -1]) {
    const end = new THREE.CylinderGeometry(1.2, 1.2, 0.7, 16, 1, true, sz > 0 ? -Math.PI / 2 : Math.PI / 2, Math.PI);
    end.scale(1, 1, 0.3);
    end.translate(0, 3.2, sz * 4.1);
    k.add(end, CREAM);
  }
  for (let r = 0; r < 5; r += 1) {
    const z = -2.8 + r * 1.4;
    for (const sx of [1, -1]) {
      k.add(rbox(0.8, 0.08, 0.42, 0.03, sx * 0.55, 3.1, z), TEAK);
      k.add(rbox(0.8, 0.32, 0.06, 0.03, sx * 0.55, 3.32, z - 0.2), TEAK);
      k.add(rod(v(sx * 0.55, 2.86, z), v(sx * 0.55, 3.06, z), 0.03), IRON);
    }
  }
  // Trolley pole and its wheel
  k.add(rbox(0.36, 0.22, 0.36, 0.05, 0, 2.97, 0.2), IRON);
  k.add(rod(v(0, 3.05, 0.2), v(0, 5.6, -2.0), 0.04), IRON);
  k.add(drumX(0.08, 0.04, 0, 5.62, -2.02, 10), BRASS);
  // Destination boxes at each end of the top deck
  k.add(rbox(1.2, 0.3, 0.12, 0.04, 0, 3.75, 4.12), IRON);
  k.add(rbox(1.2, 0.3, 0.12, 0.04, 0, 3.75, -4.12), IRON);
  k.add(box(1.05, 0.18, 0.02, 0, 3.75, 4.19), CREAM);
  k.add(box(1.05, 0.18, 0.02, 0, 3.75, -4.19), CREAM);
  return k.build();
}

// ---- Black Maria (police van) --------------------------------------------------------------

/**
 * The Black Maria: a tall, dark police van with small barred windows, gold coach lines,
 * a "POLICE" board, a lamp on the roof and four fixed wheels (it is only ever seen
 * on the move at a distance, chasing).
 */
export function buildBlackMariaGeometry(): THREE.BufferGeometry {
  const BODY = 0x1a2338;
  const BODY_DARK = 0x111827;
  const GOLD = 0xd9a83c;
  const IRON = 0x1b1c20;
  const k = new Kit();
  k.add(rbox(2.05, 1.75, 3.1, 0.16, 0, 1.5, -0.55, 2), BODY);
  k.add(archRoof(1.1, Math.PI * 0.35, 3.2, 0.45, 2.1, -0.55), BODY_DARK);
  // Gold coach lines and the POLICE board
  for (const sx of [1, -1]) {
    k.add(box(0.02, 0.04, 2.9, sx * 1.03, 1.0, -0.55), GOLD);
    k.add(box(0.02, 0.04, 2.9, sx * 1.03, 2.2, -0.55), GOLD);
    // Two small barred windows each side
    for (const z of [-1.3, 0.1]) {
      k.add(box(0.03, 0.34, 0.5, sx * 1.02, 1.95, z), 0x0a0c12);
      for (let b = 0; b < 4; b += 1) k.add(box(0.035, 0.36, 0.03, sx * 1.03, 1.95, z - 0.18 + b * 0.12), GOLD);
    }
    k.add(mudguard(0.58, 0.42, sx * 1.04, 0.46, 1.5), IRON);
    k.add(mudguard(0.58, 0.42, sx * 1.04, 0.46, -1.45), IRON);
  }
  k.add(rbox(1.3, 0.28, 0.06, 0.04, 0, 2.45, 1.0), GOLD);
  k.add(box(1.15, 0.18, 0.02, 0, 2.45, 1.035), BODY_DARK);
  // Cab and bonnet at the front
  k.add(rbox(1.8, 1.2, 0.9, 0.12, 0, 1.25, 1.4, 2), BODY);
  k.add(rbox(1.24, 0.6, 1.0, 0.2, 0, 1.0, 2.2, 2), BODY_DARK);
  k.add(box(1.5, 0.45, 0.03, 0, 1.6, 1.86), 0x9fc0d0);
  k.add(rbox(1.04, 0.66, 0.14, 0.05, 0, 1.04, 2.74), GOLD);
  lamp(k, 0.6, 1.18, 2.78, 0.14);
  lamp(k, -0.6, 1.18, 2.78, 0.14);
  // Blue police lamp on the roof
  k.add(drumZ(0.12, 0.12, 0.22, 0, 2.5, 1.55, 10), 0x2a5fc8);
  // Fixed wheels
  const wheel = createSpokedWheelGeometry();
  for (const [x, z] of [[1.04, 1.5], [-1.04, 1.5], [1.04, -1.45], [-1.04, -1.45]] as const) {
    const w = wheel.clone();
    w.scale(0.9, 1.25, 1.25);
    w.translate(x, 0.47, z);
    k.addColored(w);
  }
  wheel.dispose();
  return k.build();
}

// ---- Material ----------------------------------------------------------------------------

/**
 * PBR coachwork material for every vehicle body. Painted panels (`aPaint = 1`)
 * take per-instance lacquer colour with glossy specular reflections, while
 * brass, leather, timber, and rubber keep their own calibrated sheen.
 */
export function createVehicleMaterial(): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.44,
    metalness: 0.18,
    envMapIntensity: 1.15,
  });
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aPaint;\nvarying float vPaintFlag;')
      .replace(
        '#include <color_vertex>',
        `#include <color_vertex>
vPaintFlag = aPaint;
#ifdef USE_INSTANCING_COLOR
  vColor.xyz = color.xyz * mix( vec3( 1.0 ), instanceColor.xyz, aPaint );
#endif`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vPaintFlag;')
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        roughnessFactor = mix(0.46, 0.24, vPaintFlag);`,
      )
      .replace(
        '#include <metalnessmap_fragment>',
        `#include <metalnessmap_fragment>
        metalnessFactor = mix(0.18, 0.28, vPaintFlag);`,
      );
  };
  mat.customProgramCacheKey = () => 'storybook_vehicle_paint_pbr_v2';
  return mat;
}
