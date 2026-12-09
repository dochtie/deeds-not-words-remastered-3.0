import * as THREE from 'three';
import { attachGroupOutlines, attachInstancedOutline } from '../outline';
import { loadSculptedModel, upgradeInstancedMeshWithModel } from '../modelLoader';
import type {
  AlertStars,
  SfxName,
  Vec2,
  VehicleKind,
  VehicleSnapshot,
} from '../../types/game';
import type { InputSnapshot } from '../../core/input';
import {
  type CityLayout,
  WORLD_PLAYABLE_LIMIT,
  findNearestSafePoint,
  isPointInSolidBuilding,
  resolveCircleAABB,
  sampleClosedSpline,
} from '../cityData';

export type { VehicleSnapshot } from '../../types/game';

interface VehiclePhysicsSpec {
  radius: number;
  maxSpeed: number;
  maxReverse: number;
  accel: number;
  brake: number;
  drag: number;
  turnRate: number;
  lateralGrip: number;
  sideDismount: number;
  foreDismount: number;
  shadowW: number;
  shadowL: number;
}

const VEHICLE_SPECS: Readonly<Record<VehicleKind, VehiclePhysicsSpec>> = {
  bicycle: {
    radius: 0.65,
    maxSpeed: 15.5,
    maxReverse: 4.0,
    accel: 14.0,
    brake: 22.0,
    drag: 3.4,
    turnRate: 2.85,
    lateralGrip: 0.96,
    sideDismount: 1.45,
    foreDismount: 1.9,
    shadowW: 0.9,
    shadowL: 2.0,
  },
  motorcar: {
    radius: 1.4,
    maxSpeed: 23.5,
    maxReverse: 7.5,
    accel: 16.0,
    brake: 26.0,
    drag: 2.2,
    turnRate: 2.3,
    lateralGrip: 0.85, // Playful Edwardian arcade drift
    sideDismount: 2.25,
    foreDismount: 2.9,
    shadowW: 2.2,
    shadowL: 4.3,
  },
  delivery_van: {
    radius: 1.5,
    maxSpeed: 18.5,
    maxReverse: 6.5,
    accel: 11.5,
    brake: 22.0,
    drag: 2.5,
    turnRate: 1.95,
    lateralGrip: 0.93,
    sideDismount: 2.35,
    foreDismount: 3.2,
    shadowW: 2.4,
    shadowL: 4.9,
  },
  tram: {
    radius: 1.8,
    maxSpeed: 13.5,
    maxReverse: 0,
    accel: 6.0,
    brake: 10.0,
    drag: 0,
    turnRate: 0,
    lateralGrip: 1.0,
    sideDismount: 2.85,
    foreDismount: 5.0,
    shadowW: 2.9,
    shadowL: 8.8,
  },
};

const TRAM_STOP_DWELL_SEC = 3.0;
const TRAM_CRUISE_SPEED = 13.5;
const HORN_COOLDOWN_SEC = 0.28;
const DISMOUNT_CLEARANCE_RADIUS = 0.7;

interface WheelMount {
  localX: number;
  localY: number;
  localZ: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  steerable: boolean;
}

interface VehicleInternal {
  id: string;
  kind: VehicleKind;
  x: number;
  z: number;
  vx: number;
  vz: number;
  heading: number;
  speed: number;
  steerAngle: number;
  wheelSpin: number;
  occupied: boolean;
  // Tram-only fields
  splineT: number;
  stopWaitSec: number;
  // Visual linkage
  group: THREE.Group | null;
  instIndex: number; // Index into kind-specific InstancedMesh (bikes or trams)
  shadowIndex: number;
  wheelStart: number;
  wheelMounts: readonly WheelMount[];
  snapshot: VehicleSnapshot;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function estimateSplineLength(points: readonly Vec2[]): number {
  const steps = 240;
  let total = 0;
  let prev = sampleClosedSpline(points, 0);
  for (let i = 1; i <= steps; i += 1) {
    const curr = sampleClosedSpline(points, i / steps);
    total += Math.hypot(curr.x - prev.x, curr.z - prev.z);
    prev = curr;
  }
  return Math.max(100, total);
}

function crossedWrapTarget(prevT: number, nextT: number, targetT: number): boolean {
  if (nextT >= prevT) {
    return targetT > prevT && targetT <= nextT;
  }
  // Wrapped past 1.0 -> 0.0
  return targetT > prevT || targetT <= nextT;
}

function createBuntingTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 32;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // Purple, White, Green horizontal stripes with gold border
  ctx.fillStyle = '#6A1B9A';
  ctx.fillRect(0, 0, 128, 11);
  ctx.fillStyle = '#FAF8F2';
  ctx.fillRect(0, 11, 128, 10);
  ctx.fillStyle = '#1B7A43';
  ctx.fillRect(0, 21, 128, 11);

  ctx.fillStyle = '#1E1B18';
  ctx.font = 'bold 8px serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('VOTES FOR WOMEN', 64, 16);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createVanBannerTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#F5EFE2';
  ctx.fillRect(0, 0, 256, 64);
  ctx.fillStyle = '#6A1B9A';
  ctx.fillRect(0, 0, 256, 10);
  ctx.fillStyle = '#1B7A43';
  ctx.fillRect(0, 54, 256, 10);

  ctx.fillStyle = '#2A1D17';
  ctx.font = 'bold 20px serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('VOTES FOR WOMEN', 128, 28);
  ctx.font = 'bold 12px serif';
  ctx.fillStyle = '#6A1B9A';
  ctx.fillText('FLEET PRESS DELIVERY', 128, 45);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

const BIKE_WHEELS: readonly WheelMount[] = [
  { localX: 0, localY: 0.38, localZ: 0.62, scaleX: 0.25, scaleY: 1.0, scaleZ: 1.0, steerable: true },
  { localX: 0, localY: 0.38, localZ: -0.6, scaleX: 0.25, scaleY: 1.0, scaleZ: 1.0, steerable: false },
];

const CAR_WHEELS: readonly WheelMount[] = [
  { localX: 0.92, localY: 0.42, localZ: 1.28, scaleX: 0.68, scaleY: 1.12, scaleZ: 1.12, steerable: true },
  { localX: -0.92, localY: 0.42, localZ: 1.28, scaleX: 0.68, scaleY: 1.12, scaleZ: 1.12, steerable: true },
  { localX: 0.92, localY: 0.42, localZ: -1.18, scaleX: 0.68, scaleY: 1.12, scaleZ: 1.12, steerable: false },
  { localX: -0.92, localY: 0.42, localZ: -1.18, scaleX: 0.68, scaleY: 1.12, scaleZ: 1.12, steerable: false },
];

const VAN_WHEELS: readonly WheelMount[] = [
  { localX: 1.02, localY: 0.44, localZ: 1.48, scaleX: 0.78, scaleY: 1.16, scaleZ: 1.16, steerable: true },
  { localX: -1.02, localY: 0.44, localZ: 1.48, scaleX: 0.78, scaleY: 1.16, scaleZ: 1.16, steerable: true },
  { localX: 1.02, localY: 0.44, localZ: -1.42, scaleX: 0.78, scaleY: 1.16, scaleZ: 1.16, steerable: false },
  { localX: -1.02, localY: 0.44, localZ: -1.42, scaleX: 0.78, scaleY: 1.16, scaleZ: 1.16, steerable: false },
];

const TRAM_WHEELS: readonly WheelMount[] = [
  { localX: 1.05, localY: 0.36, localZ: 2.35, scaleX: 0.6, scaleY: 0.95, scaleZ: 0.95, steerable: false },
  { localX: -1.05, localY: 0.36, localZ: 2.35, scaleX: 0.6, scaleY: 0.95, scaleZ: 0.95, steerable: false },
  { localX: 1.05, localY: 0.36, localZ: -2.35, scaleX: 0.6, scaleY: 0.95, scaleZ: 0.95, steerable: false },
  { localX: -1.05, localY: 0.36, localZ: -2.35, scaleX: 0.6, scaleY: 0.95, scaleZ: 0.95, steerable: false },
];

function mergeColoredGeos(
  parts: readonly { geo: THREE.BufferGeometry; color: number }[],
): THREE.BufferGeometry {
  const nonIndexed: { geo: THREE.BufferGeometry; color: THREE.Color }[] = [];
  let totalVerts = 0;

  for (let i = 0; i < parts.length; i += 1) {
    const src = parts[i].geo;
    const ni = src.index ? src.toNonIndexed() : src.clone();
    if (!ni.getAttribute('normal')) {
      ni.computeVertexNormals();
    }
    const pos = ni.getAttribute('position');
    totalVerts += pos.count;
    nonIndexed.push({ geo: ni, color: new THREE.Color(parts[i].color) });
    src.dispose();
  }

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const colors = new Float32Array(totalVerts * 3);

  let offset = 0;
  for (let p = 0; p < nonIndexed.length; p += 1) {
    const { geo, color } = nonIndexed[p];
    const pos = geo.getAttribute('position');
    const norm = geo.getAttribute('normal');
    for (let i = 0; i < pos.count; i += 1) {
      const idx = (offset + i) * 3;
      positions[idx] = pos.getX(i);
      positions[idx + 1] = pos.getY(i);
      positions[idx + 2] = pos.getZ(i);
      normals[idx] = norm.getX(i);
      normals[idx + 1] = norm.getY(i);
      normals[idx + 2] = norm.getZ(i);
      colors[idx] = color.r;
      colors[idx + 1] = color.g;
      colors[idx + 2] = color.b;
    }
    offset += pos.count;
    geo.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return merged;
}

interface AmbientCabInternal {
  x: number;
  z: number;
  heading: number;
  speed: number;
  maxSpeed: number;
  wheelSpin: number;
  waypointIdx: number;
  waypoints: readonly Vec2[];
  shadowIndex: number;
  wheelStart: number;
}

const AMBIENT_CAB_LOOP_A: readonly Vec2[] = [
  { x: -194, z: -194 },
  { x: 194, z: -194 },
  { x: 194, z: 194 },
  { x: -194, z: 194 },
];

const AMBIENT_CAB_LOOP_A_REV: readonly Vec2[] = [
  { x: -206, z: 206 },
  { x: 206, z: 206 },
  { x: 206, z: -206 },
  { x: -206, z: -206 },
];

const AMBIENT_CAB_LOOP_B: readonly Vec2[] = [
  { x: 194, z: 6 },
  { x: -194, z: 6 },
  { x: -194, z: -194 },
  { x: 6, z: -194 },
  { x: 6, z: 194 },
  { x: 194, z: 194 },
];

const AMBIENT_CAB_LOOP_C: readonly Vec2[] = [
  { x: -6, z: -194 },
  { x: -6, z: 194 },
  { x: 194, z: 194 },
  { x: 194, z: -6 },
  { x: -194, z: -6 },
  { x: -194, z: -194 },
];

const AMBIENT_CAB_TINTS: readonly number[] = [
  0xdbe4f0, // Classic dark navy cab
  0xe8c7b8, // Claret burgundy tourer
  0xc8dfd0, // Bottle green motorcar
  0xf2e8d4, // Warm cream Edwardian limousine
  0xc9d7e4, // Slate blue roadster
  0xe5d3ad, // Antique ochre motorcar
];

const PARKED_CAR_TINTS: readonly number[] = [
  0xffffff, // WSPU campaign green (original)
  0xd89aa2, // Burgundy roadster
  0xa4bdd8, // Royal navy tourer
  0xeadcb8, // Cream Edwardian tourer
  0x98cbb4, // Highland teal motorcar
  0xd9b88c, // Ochre motorcar
  0xb6bcc8, // Slate grey tourer
];

export class VehicleManager {
  readonly root: THREE.Group;

  private readonly layout: CityLayout;
  private readonly tramLoopLength: number;
  private readonly vehicles: VehicleInternal[] = [];
  private readonly ambientCabs: AmbientCabInternal[] = [];
  private readonly snapshots: VehicleSnapshot[] = [];
  private activeVehicle: VehicleInternal | null = null;
  private hornCooldown = 0;

  // Instanced visual layers (compact draw calls!)
  private readonly shadowInst: THREE.InstancedMesh;
  private readonly wheelInst: THREE.InstancedMesh;
  private readonly bikeBodyInst: THREE.InstancedMesh | null = null;
  private readonly motorcarBodyInst: THREE.InstancedMesh | null = null;
  private readonly tramBodyInst: THREE.InstancedMesh;
  private readonly ambientCabInst: THREE.InstancedMesh;
  private readonly sculptedWheelKinds = new Set<VehicleKind>();
  private ambientCabSculpted = false;

  // Reusable scratch objects (zero per-frame allocations)
  private readonly dummy = new THREE.Object3D();
  private readonly updateResult: { hornTriggered?: SfxName; fenderBump?: boolean } = {};

  constructor(layout: CityLayout) {
    this.layout = layout;
    this.tramLoopLength = estimateSplineLength(layout.tramLoopPoints);
    this.root = new THREE.Group();
    this.root.name = 'vehicles_root';

    // Shared Edwardian MeshLambertMaterials
    const vertexColorMat = new THREE.MeshLambertMaterial({ vertexColors: true });
    const tyreMat = new THREE.MeshLambertMaterial({ color: 0x222020 });
    const buntingTex = createBuntingTexture();
    const buntingMat = new THREE.MeshLambertMaterial({
      color: 0xffffff,
      map: buntingTex,
    });
    const vanTex = createVanBannerTexture();
    const vanBannerMat = new THREE.MeshLambertMaterial({
      color: 0xffffff,
      map: vanTex,
    });

    // Count instances per class so InstancedMeshes are exact-sized
    let bikeCount = 0;
    let motorcarCount = 0;
    let totalWheels = 0;
    for (let i = 0; i < layout.vehicleSpawns.length; i += 1) {
      const sp = layout.vehicleSpawns[i];
      if (sp.kind === 'bicycle') {
        bikeCount += 1;
        totalWheels += BIKE_WHEELS.length;
      } else if (sp.kind === 'motorcar') {
        motorcarCount += 1;
        totalWheels += CAR_WHEELS.length;
      } else {
        totalWheels += VAN_WHEELS.length;
      }
    }
    const tramCount = 3;
    const ambientCabCount = 12;
    totalWheels += tramCount * TRAM_WHEELS.length + ambientCabCount * CAR_WHEELS.length;
    const totalVehicles = layout.vehicleSpawns.length + tramCount + ambientCabCount;

    // 1. Contact shadows (1 draw call for all vehicles + ambient cabs)
    const shadowGeo = new THREE.PlaneGeometry(1, 1);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({
      color: 0x181512,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    });
    this.shadowInst = new THREE.InstancedMesh(shadowGeo, shadowMat, totalVehicles);
    this.shadowInst.frustumCulled = false;
    this.root.add(this.shadowInst);

    // 2. Shared spinning wheels (1 draw call for all wheels)
    const wheelGeo = new THREE.CylinderGeometry(0.38, 0.38, 0.28, 10);
    wheelGeo.rotateZ(Math.PI / 2);
    this.wheelInst = new THREE.InstancedMesh(wheelGeo, tyreMat, totalWheels);
    this.wheelInst.frustumCulled = false;
    this.root.add(this.wheelInst);

    // 3. Detailed Edwardian Safety Bicycle (1 merged vertex-colored draw call for all bikes!)
    if (bikeCount > 0) {
      const boxAt = (
        w: number,
        h: number,
        d: number,
        x: number,
        y: number,
        z: number,
        rx = 0,
        rz = 0,
      ): THREE.BufferGeometry => {
        const g = new THREE.BoxGeometry(w, h, d);
        if (rx !== 0) g.rotateX(rx);
        if (rz !== 0) g.rotateZ(rz);
        g.translate(x, y, z);
        return g;
      };
      const bikeMergedGeo = mergeColoredGeos([
        // Diamond frame: top tube, down tube, seat tube, chainstays
        { geo: boxAt(0.08, 0.08, 0.72, 0, 0.84, 0.12), color: 0x1e2824 },
        { geo: boxAt(0.08, 0.08, 0.84, 0, 0.62, 0.18, 0.48), color: 0x1e2824 },
        { geo: boxAt(0.08, 0.56, 0.08, 0, 0.68, -0.18, -0.16), color: 0x1e2824 },
        { geo: boxAt(0.06, 0.07, 0.56, -0.07, 0.42, -0.34), color: 0x1e2824 },
        { geo: boxAt(0.06, 0.07, 0.56, 0.07, 0.42, -0.34), color: 0x1e2824 },
        // Front fork & mudguards
        { geo: boxAt(0.06, 0.62, 0.07, -0.08, 0.66, 0.54, 0.24), color: 0x1e2824 },
        { geo: boxAt(0.06, 0.62, 0.07, 0.08, 0.66, 0.54, 0.24), color: 0x1e2824 },
        { geo: boxAt(0.14, 0.06, 0.52, 0, 0.76, -0.58), color: 0x2b3630 },
        { geo: boxAt(0.14, 0.06, 0.5, 0, 0.76, 0.58), color: 0x2b3630 },
        // Leather saddle
        { geo: boxAt(0.24, 0.1, 0.34, 0, 0.99, -0.22), color: 0x5c341d },
        // Steering stem, swept brass handlebars & bell
        { geo: boxAt(0.07, 0.24, 0.07, 0, 0.98, 0.45), color: 0xd9a83c },
        { geo: boxAt(0.74, 0.07, 0.07, 0, 1.08, 0.43), color: 0xd9a83c },
        { geo: boxAt(0.08, 0.08, 0.18, -0.34, 1.08, 0.36), color: 0x3b2416 },
        { geo: boxAt(0.08, 0.08, 0.18, 0.34, 1.08, 0.36), color: 0x3b2416 },
        // Wicker front basket with purple-white-green Votes for Women leaflets!
        { geo: boxAt(0.36, 0.26, 0.28, 0, 0.94, 0.66), color: 0xc2985c },
        { geo: boxAt(0.28, 0.08, 0.2, 0, 1.09, 0.66), color: 0xfaf5e6 },
        { geo: boxAt(0.38, 0.06, 0.3, 0, 0.94, 0.66), color: 0x6a1b9a },
      ]);
      this.bikeBodyInst = new THREE.InstancedMesh(bikeMergedGeo, vertexColorMat, bikeCount);
      this.bikeBodyInst.frustumCulled = false;
      this.root.add(this.bikeBodyInst);
    }

    // 4. Sculpted 1909 Edwardian Double-Decker Open-Top Tram (1 merged vertex-colored draw call for ALL 3 trams!)
    const tramParts: { geo: THREE.BufferGeometry; color: number }[] = [];
    const pushTramBox = (
      w: number,
      h: number,
      d: number,
      x: number,
      y: number,
      z: number,
      color: number,
      rx = 0,
    ) => {
      const g = new THREE.BoxGeometry(w, h, d);
      if (rx !== 0) g.rotateX(rx);
      g.translate(x, y, z);
      tramParts.push({ geo: g, color });
    };

    const CRIMSON = 0x8e1f26;
    const DARK_RED = 0x61151b;
    const CREAM = 0xf4ecd8;
    const TEAK = 0x5c361e;
    const BRASS = 0xe0b243;
    const IRON = 0x222328;
    const GLASS = 0x87b3cc;
    const LAMP_GLOW = 0xffe48a;
    const PURPLE_BAND = 0x6a1b9a;

    // Undercarriage, wheel bogie skirts & wrought-iron cowcatchers
    pushTramBox(2.15, 0.36, 8.6, 0, 0.44, 0, IRON);
    pushTramBox(2.35, 0.14, 0.55, 0, 0.36, 4.45, IRON);
    pushTramBox(2.35, 0.14, 0.55, 0, 0.36, -4.45, IRON);

    // Lower deck crimson hull + recessed saloon + cream waist panel
    pushTramBox(2.48, 0.92, 6.6, 0, 1.04, 0, CRIMSON);
    pushTramBox(2.54, 0.22, 6.66, 0, 1.48, 0, CREAM);
    pushTramBox(2.32, 0.98, 6.3, 0, 2.02, 0, GLASS); // Warm glazed window core
    // Lower deck wooden window mullions (6 individual window bays per side!)
    for (let i = 0; i < 7; i += 1) {
      const wz = -3.15 + i * 1.05;
      pushTramBox(0.14, 1.02, 0.18, -1.2, 2.02, wz, TEAK);
      pushTramBox(0.14, 1.02, 0.18, 1.2, 2.02, wz, TEAK);
    }
    // Lower deck end bulkheads & saloon cornice roof
    pushTramBox(2.48, 1.05, 0.22, 0, 2.02, 3.22, DARK_RED);
    pushTramBox(2.48, 1.05, 0.22, 0, 2.02, -3.22, DARK_RED);
    pushTramBox(2.58, 0.18, 8.7, 0, 2.58, 0, TEAK);

    // Open front & rear curved boarding vestibules with crimson dash panels, brass stanchions & glowing headlamps
    pushTramBox(2.32, 0.14, 1.05, 0, 0.68, 3.78, TEAK);
    pushTramBox(2.32, 0.14, 1.05, 0, 0.68, -3.78, TEAK);
    pushTramBox(2.26, 0.95, 0.18, 0, 1.18, 4.28, CRIMSON);
    pushTramBox(2.26, 0.95, 0.18, 0, 1.18, -4.28, CRIMSON);
    pushTramBox(0.1, 1.9, 0.1, -1.08, 1.62, 4.22, BRASS);
    pushTramBox(0.1, 1.9, 0.1, 1.08, 1.62, 4.22, BRASS);
    pushTramBox(0.1, 1.9, 0.1, -1.08, 1.62, -4.22, BRASS);
    pushTramBox(0.1, 1.9, 0.1, 1.08, 1.62, -4.22, BRASS);
    // Warm glowing front & rear brass headlamps
    pushTramBox(0.36, 0.36, 0.18, 0, 1.24, 4.4, BRASS);
    pushTramBox(0.24, 0.24, 0.08, 0, 1.24, 4.5, LAMP_GLOW);
    pushTramBox(0.36, 0.36, 0.18, 0, 1.24, -4.4, BRASS);
    pushTramBox(0.24, 0.24, 0.08, 0, 1.24, -4.5, LAMP_GLOW);

    // Open-top upper deck: cream side modesty panels, gold/purple Edwardian advert strip, brass guard rails
    pushTramBox(0.14, 0.72, 8.2, -1.22, 3.02, 0, CREAM);
    pushTramBox(0.14, 0.72, 8.2, 1.22, 3.02, 0, CREAM);
    pushTramBox(0.18, 0.22, 7.2, -1.23, 3.04, 0, PURPLE_BAND); // Iconic Edinburgh tram side advert stripe
    pushTramBox(0.18, 0.22, 7.2, 1.23, 3.04, 0, PURPLE_BAND);
    // Upper deck front & rear destination boards
    pushTramBox(2.38, 0.72, 0.16, 0, 3.02, 4.18, CREAM);
    pushTramBox(2.38, 0.72, 0.16, 0, 3.02, -4.18, CREAM);
    pushTramBox(1.88, 0.26, 0.22, 0, 3.06, 4.22, IRON);
    pushTramBox(1.88, 0.26, 0.22, 0, 3.06, -4.22, IRON);
    // Brass top safety rails around the open-air upper deck
    pushTramBox(0.08, 0.08, 8.3, -1.22, 3.56, 0, BRASS);
    pushTramBox(0.08, 0.08, 8.3, 1.22, 3.56, 0, BRASS);
    pushTramBox(2.44, 0.08, 0.08, 0, 3.56, 4.18, BRASS);
    pushTramBox(2.44, 0.08, 0.08, 0, 3.56, -4.18, BRASS);
    for (let i = 0; i < 5; i += 1) {
      const pz = -3.8 + i * 1.9;
      pushTramBox(0.07, 0.24, 0.07, -1.22, 3.44, pz, BRASS);
      pushTramBox(0.07, 0.24, 0.07, 1.22, 3.44, pz, BRASS);
    }

    // Upper-deck wooden garden-seat benches (4 rows visible on the open top!)
    for (let r = 0; r < 4; r += 1) {
      const bz = -2.4 + r * 1.6;
      pushTramBox(0.76, 0.32, 0.44, -0.62, 2.82, bz, TEAK);
      pushTramBox(0.76, 0.32, 0.44, 0.62, 2.82, bz, TEAK);
    }

    // Tall angled brass trolley pole reaching skyward
    pushTramBox(0.32, 0.22, 0.32, 0, 2.74, -0.2, IRON);
    pushTramBox(0.07, 2.55, 0.07, 0, 4.05, -0.85, BRASS, -0.38);

    const tramMergedGeo = mergeColoredGeos(tramParts);
    this.tramBodyInst = new THREE.InstancedMesh(tramMergedGeo, vertexColorMat, tramCount);
    this.tramBodyInst.frustumCulled = false;
    this.root.add(this.tramBodyInst);

    // 4b. Sculpted 1910 Open-Top Motorcar Body (1 InstancedMesh draw call for ALL borrowable motorcars!)
    if (motorcarCount > 0) {
      const carGeo = this.buildMotorcarBodyGeometry();
      this.motorcarBodyInst = new THREE.InstancedMesh(carGeo, vertexColorMat, motorcarCount);
      this.motorcarBodyInst.name = 'borrowable_edwardian_motorcars';
      this.motorcarBodyInst.frustumCulled = false;
      this.root.add(this.motorcarBodyInst);
    }

    // Instantiate depot & curbside vehicles from layout.vehicleSpawns
    let nextWheelIdx = 0;
    let nextShadowIdx = 0;
    let nextBikeIdx = 0;
    let nextCarIdx = 0;

    for (let i = 0; i < layout.vehicleSpawns.length; i += 1) {
      const sp = layout.vehicleSpawns[i];
      let group: THREE.Group | null = null;
      let instIndex = -1;
      let mounts: readonly WheelMount[] = BIKE_WHEELS;

      if (sp.kind === 'bicycle') {
        instIndex = nextBikeIdx;
        nextBikeIdx += 1;
        mounts = BIKE_WHEELS;
      } else if (sp.kind === 'motorcar') {
        instIndex = nextCarIdx;
        if (this.motorcarBodyInst) {
          this.motorcarBodyInst.setColorAt(
            instIndex,
            new THREE.Color(PARKED_CAR_TINTS[instIndex % PARKED_CAR_TINTS.length]),
          );
        }
        if (sp.id === 'veh_motorcar_wspu') {
          // Iconic purple-white-green WSPU bunting wrapping the HQ campaign motorcar
          group = new THREE.Group();
          const bunting = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.3, 2.75), buntingMat);
          bunting.position.set(0, 0.94, -0.2);
          group.add(bunting);
          this.root.add(group);
        }
        nextCarIdx += 1;
        mounts = CAR_WHEELS;
      } else {
        group = this.buildDeliveryVanMesh(vertexColorMat, vanBannerMat);
        this.root.add(group);
        mounts = VAN_WHEELS;
      }

      const snapshot: VehicleSnapshot = {
        id: sp.id,
        kind: sp.kind,
        x: sp.position.x,
        z: sp.position.z,
        heading: sp.heading,
        speed: 0,
        occupied: false,
      };
      this.snapshots.push(snapshot);

      this.vehicles.push({
        id: sp.id,
        kind: sp.kind,
        x: sp.position.x,
        z: sp.position.z,
        vx: 0,
        vz: 0,
        heading: sp.heading,
        speed: 0,
        steerAngle: 0,
        wheelSpin: 0,
        occupied: false,
        splineT: 0,
        stopWaitSec: 0,
        group,
        instIndex,
        shadowIndex: nextShadowIdx,
        wheelStart: nextWheelIdx,
        wheelMounts: mounts,
        snapshot,
      });
      nextShadowIdx += 1;
      nextWheelIdx += mounts.length;
    }
    if (this.motorcarBodyInst?.instanceColor) {
      this.motorcarBodyInst.instanceColor.needsUpdate = true;
    }

    // Instantiate 3 live autonomous Double-Decker Edwardian Trams (Tram 1 rolls right past Bookshop/Princes Parade shortly after launch!)
    const initialTramTs = [0.93, 0.27, 0.60];
    for (let i = 0; i < tramCount; i += 1) {
      const startT = initialTramTs[i];
      const sample = sampleClosedSpline(layout.tramLoopPoints, startT);
      const id = `tram_${i + 1}`;
      const snapshot: VehicleSnapshot = {
        id,
        kind: 'tram',
        x: sample.x,
        z: sample.z,
        heading: sample.heading,
        speed: TRAM_CRUISE_SPEED,
        occupied: false,
      };
      this.snapshots.push(snapshot);

      this.vehicles.push({
        id,
        kind: 'tram',
        x: sample.x,
        z: sample.z,
        vx: 0,
        vz: 0,
        heading: sample.heading,
        speed: TRAM_CRUISE_SPEED,
        steerAngle: 0,
        wheelSpin: 0,
        occupied: false,
        splineT: startT,
        stopWaitSec: 0,
        group: null,
        instIndex: i,
        shadowIndex: nextShadowIdx,
        wheelStart: nextWheelIdx,
        wheelMounts: TRAM_WHEELS,
        snapshot,
      });
      nextShadowIdx += 1;
      nextWheelIdx += TRAM_WHEELS.length;
    }

    // 5. Ambient Cruising Edwardian Motor Cabs / Touring Cars (1 merged vertex-colored draw call for all 12!)
    const cabBox = (w: number, h: number, d: number, x: number, y: number, z: number, color: number) => {
      const g = new THREE.BoxGeometry(w, h, d);
      g.translate(x, y, z);
      return { geo: g, color };
    };
    const cabGeo = mergeColoredGeos([
      cabBox(1.76, 0.48, 3.65, 0, 0.72, 0, 0x3b485c), // Paintable chassis
      cabBox(1.52, 0.56, 1.32, 0, 1.12, 1.02, 0x4b5c74), // Sculpted engine bonnet
      cabBox(1.62, 1.02, 1.65, 0, 1.46, -0.58, 0x453532), // Enclosed passenger cabin
      cabBox(1.68, 0.14, 1.75, 0, 2.02, -0.58, 0x1a181c), // Flat Edwardian cab roof
      cabBox(1.48, 0.58, 1.1, 0, 1.52, -0.58, 0x9ec5db), // Glazed side windows
      cabBox(1.36, 0.58, 0.18, 0, 1.02, 1.74, 0xd9a83c), // Brass radiator grille
      cabBox(0.28, 0.28, 0.22, -0.62, 1.02, 1.78, 0xffe48a), // Glowing brass headlamps
      cabBox(0.28, 0.28, 0.22, 0.62, 1.02, 1.78, 0xffe48a),
      cabBox(0.28, 0.12, 2.9, -0.96, 0.64, 0, 0x191a1e), // Left/right running boards & fenders
      cabBox(0.28, 0.12, 2.9, 0.96, 0.64, 0, 0x191a1e),
      cabBox(0.32, 0.42, 0.95, -0.96, 0.88, 1.25, 0x191a1e),
      cabBox(0.32, 0.42, 0.95, 0.96, 0.88, 1.25, 0x191a1e),
      cabBox(0.32, 0.42, 0.95, -0.96, 0.88, -1.15, 0x191a1e),
      cabBox(0.32, 0.42, 0.95, 0.96, 0.88, -1.15, 0x191a1e),
    ]);
    this.ambientCabInst = new THREE.InstancedMesh(cabGeo, vertexColorMat, ambientCabCount);
    this.ambientCabInst.name = 'ambient_edwardian_cabs';
    this.ambientCabInst.frustumCulled = false;
    this.root.add(this.ambientCabInst);

    // v2.2 ink outlines on the big vehicle bodies (bicycles stay outline-free: too thin)
    attachInstancedOutline(this.tramBodyInst, 0.045);
    attachInstancedOutline(this.ambientCabInst, 0.04);
    if (this.motorcarBodyInst) attachInstancedOutline(this.motorcarBodyInst, 0.04);

    const cabStarts: { waypoints: readonly Vec2[]; idx: number; frac: number; maxSpeed: number }[] = [
      { waypoints: AMBIENT_CAB_LOOP_A, idx: 0, frac: 0.15, maxSpeed: 9.6 },
      { waypoints: AMBIENT_CAB_LOOP_A, idx: 1, frac: 0.45, maxSpeed: 10.4 },
      { waypoints: AMBIENT_CAB_LOOP_A, idx: 2, frac: 0.2, maxSpeed: 9.4 },
      { waypoints: AMBIENT_CAB_LOOP_A, idx: 3, frac: 0.55, maxSpeed: 10.0 },
      { waypoints: AMBIENT_CAB_LOOP_A_REV, idx: 0, frac: 0.3, maxSpeed: 9.2 },
      { waypoints: AMBIENT_CAB_LOOP_A_REV, idx: 2, frac: 0.1, maxSpeed: 9.9 },
      { waypoints: AMBIENT_CAB_LOOP_A_REV, idx: 3, frac: 0.5, maxSpeed: 9.5 },
      { waypoints: AMBIENT_CAB_LOOP_B, idx: 0, frac: 0.25, maxSpeed: 9.1 },
      { waypoints: AMBIENT_CAB_LOOP_B, idx: 2, frac: 0.5, maxSpeed: 9.7 },
      { waypoints: AMBIENT_CAB_LOOP_B, idx: 4, frac: 0.35, maxSpeed: 10.1 },
      { waypoints: AMBIENT_CAB_LOOP_C, idx: 0, frac: 0.35, maxSpeed: 9.3 },
      { waypoints: AMBIENT_CAB_LOOP_C, idx: 3, frac: 0.4, maxSpeed: 9.8 },
    ];
    for (let i = 0; i < ambientCabCount; i += 1) {
      const cfg = cabStarts[i];
      const startPt = cfg.waypoints[cfg.idx];
      const nextPt = cfg.waypoints[(cfg.idx + 1) % cfg.waypoints.length];
      const sx = startPt.x + (nextPt.x - startPt.x) * cfg.frac;
      const sz = startPt.z + (nextPt.z - startPt.z) * cfg.frac;
      this.ambientCabs.push({
        x: sx,
        z: sz,
        heading: Math.atan2(nextPt.x - startPt.x, nextPt.z - startPt.z),
        speed: cfg.maxSpeed,
        maxSpeed: cfg.maxSpeed,
        wheelSpin: 0,
        waypointIdx: (cfg.idx + 1) % cfg.waypoints.length,
        waypoints: cfg.waypoints,
        shadowIndex: nextShadowIdx,
        wheelStart: nextWheelIdx,
      });
      this.ambientCabInst.setColorAt(
        i,
        new THREE.Color(AMBIENT_CAB_TINTS[i % AMBIENT_CAB_TINTS.length]),
      );
      nextShadowIdx += 1;
      nextWheelIdx += CAR_WHEELS.length;
    }
    if (this.ambientCabInst.instanceColor) {
      this.ambientCabInst.instanceColor.needsUpdate = true;
    }

    this.syncAllVisuals();

    // Remastered 3.0: Stream sculpted Draco GLB models for every vehicle class
    upgradeInstancedMeshWithModel(this.tramBodyInst, 'edinburgh_tram', {
      onApplied: () => {
        this.sculptedWheelKinds.add('tram');
        this.syncAllVisuals();
      },
    });
    if (this.motorcarBodyInst) {
      upgradeInstancedMeshWithModel(this.motorcarBodyInst, 'edwardian_motorcar', {
        preserveInstanceColor: true,
        onApplied: () => {
          this.sculptedWheelKinds.add('motorcar');
          this.syncAllVisuals();
        },
      });
    }
    upgradeInstancedMeshWithModel(this.ambientCabInst, 'edwardian_motorcar', {
      preserveInstanceColor: true,
      onApplied: () => {
        this.ambientCabSculpted = true;
        this.syncAllVisuals();
      },
    });
    if (this.bikeBodyInst) {
      upgradeInstancedMeshWithModel(this.bikeBodyInst, 'edwardian_bicycle', {
        onApplied: () => {
          this.sculptedWheelKinds.add('bicycle');
          this.syncAllVisuals();
        },
      });
    }
    void loadSculptedModel('edwardian_press_van').then((asset) => {
      if (!asset) return;
      let upgradedAny = false;
      for (let i = 0; i < this.vehicles.length; i += 1) {
        const v = this.vehicles[i];
        if (v.kind === 'delivery_van' && v.group) {
          while (v.group.children.length > 0) {
            v.group.remove(v.group.children[0]);
          }
          const clone = asset.scene.clone(true);
          attachGroupOutlines(clone, 0.04);
          v.group.add(clone);
          upgradedAny = true;
        }
      }
      if (upgradedAny) {
        this.sculptedWheelKinds.add('delivery_van');
        this.syncAllVisuals();
      }
    });
  }

  findNearestInteractable(pos: Vec2, maxDist = 5.5): VehicleSnapshot | null {
    let best: VehicleInternal | null = null;
    let bestDist = Infinity;

    for (let i = 0; i < this.vehicles.length; i += 1) {
      const v = this.vehicles[i];
      if (v.occupied) continue;
      // Trams are longer, so allow boarding smoothly anywhere along their length
      const limit = v.kind === 'tram' ? maxDist + 2.4 : maxDist;
      const d = Math.hypot(v.x - pos.x, v.z - pos.z);
      if (d <= limit && d < bestDist) {
        bestDist = d;
        best = v;
      }
    }

    return best ? best.snapshot : null;
  }

  enterVehicle(id: string): VehicleSnapshot | null {
    const target = this.vehicles.find((v) => v.id === id);
    if (!target) return null;

    if (this.activeVehicle && this.activeVehicle !== target) {
      this.activeVehicle.occupied = false;
      this.activeVehicle.snapshot.occupied = false;
    }

    target.occupied = true;
    target.snapshot.occupied = true;
    this.activeVehicle = target;
    return target.snapshot;
  }

  exitCurrentVehicle(activeAlert: AlertStars): Vec2 | null {
    const v = this.activeVehicle;
    if (!v) return null;

    v.occupied = false;
    v.snapshot.occupied = false;
    this.activeVehicle = null;

    const spec = VEHICLE_SPECS[v.kind];
    const safeX = Number.isFinite(v.x) ? clamp(v.x, -WORLD_PLAYABLE_LIMIT, WORLD_PLAYABLE_LIMIT) : 0;
    const safeZ = Number.isFinite(v.z) ? clamp(v.z, -WORLD_PLAYABLE_LIMIT, WORLD_PLAYABLE_LIMIT) : 0;
    const safeH = Number.isFinite(v.heading) ? v.heading : 0;

    // Forward = (sin(h), cos(h)), Right = (-cos(h), sin(h))
    const fx = Math.sin(safeH);
    const fz = Math.cos(safeH);
    const rx = -Math.cos(safeH);
    const rz = Math.sin(safeH);

    // Critical Edge Cases (E04, E05): test [right, left, rear, front] offsets
    const candidates: readonly [number, number][] = [
      [safeX + rx * spec.sideDismount, safeZ + rz * spec.sideDismount], // right
      [safeX - rx * spec.sideDismount, safeZ - rz * spec.sideDismount], // left
      [safeX - fx * spec.foreDismount, safeZ - fz * spec.foreDismount], // rear
      [safeX + fx * spec.foreDismount, safeZ + fz * spec.foreDismount], // front
    ];

    for (let i = 0; i < candidates.length; i += 1) {
      const cx = candidates[i][0];
      const cz = candidates[i][1];
      if (
        Number.isFinite(cx) &&
        Number.isFinite(cz) &&
        Math.abs(cx) <= WORLD_PLAYABLE_LIMIT &&
        Math.abs(cz) <= WORLD_PLAYABLE_LIMIT &&
        !isPointInSolidBuilding(cx, cz, DISMOUNT_CLEARANCE_RADIUS, activeAlert)
      ) {
        return { x: cx, z: cz };
      }
    }

    // Fallback: guaranteed building-free safe point near vehicle
    const fallback = findNearestSafePoint(safeX, safeZ, DISMOUNT_CLEARANCE_RADIUS, activeAlert);
    return {
      x: clamp(Number.isFinite(fallback.x) ? fallback.x : 0, -WORLD_PLAYABLE_LIMIT, WORLD_PLAYABLE_LIMIT),
      z: clamp(Number.isFinite(fallback.z) ? fallback.z : 0, -WORLD_PLAYABLE_LIMIT, WORLD_PLAYABLE_LIMIT),
    };
  }

  getActiveVehicle(): VehicleSnapshot | null {
    return this.activeVehicle ? this.activeVehicle.snapshot : null;
  }

  getAllSnapshots(): readonly VehicleSnapshot[] {
    return this.snapshots;
  }

  /**
   * Safety governor triggered if a speeding vehicle brushes close to a pedestrian:
   * immediately brakes the car to zero so pupils can never run over or squash anyone!
   */
  applyEmergencyBrake(): void {
    const v = this.activeVehicle;
    if (!v || v.kind === 'tram') return;
    v.speed = 0;
    v.vx *= 0.1;
    v.vz *= 0.1;
    v.snapshot.speed = 0;
  }

  update(
    dt: number,
    input: InputSnapshot,
    activeAlert: AlertStars,
    playerPos?: Vec2,
  ): { hornTriggered?: SfxName; fenderBump?: boolean } {
    const safeDt = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.05) : 0;
    this.updateResult.hornTriggered = undefined;
    this.updateResult.fenderBump = false;

    if (this.hornCooldown > 0) {
      this.hornCooldown = Math.max(0, this.hornCooldown - safeDt);
    }

    // Horn / Bell when pressing Space inside any active vehicle
    if (this.activeVehicle && input.jumpOrAction && this.hornCooldown <= 0) {
      this.hornCooldown = HORN_COOLDOWN_SEC;
      if (this.activeVehicle.kind === 'bicycle') {
        this.updateResult.hornTriggered = 'bike_bell';
      } else if (this.activeVehicle.kind === 'tram') {
        this.updateResult.hornTriggered = 'tram_bell';
      } else {
        this.updateResult.hornTriggered = 'car_horn';
      }
    }

    for (let i = 0; i < this.vehicles.length; i += 1) {
      const v = this.vehicles[i];
      if (v.kind === 'tram') {
        this.updateTram(v, safeDt);
      } else {
        this.updateRoadVehicle(v, safeDt, v.occupied ? input : null, activeAlert);
      }
    }

    this.updateAmbientCabs(safeDt, playerPos);

    // Gentle non-violent Vehicle-to-Vehicle Bumper Separation (active car vs parked & cruising cars)
    if (this.activeVehicle && this.activeVehicle.kind !== 'tram') {
      const av = this.activeVehicle;
      const aRad = VEHICLE_SPECS[av.kind].radius;
      const movingFast = Math.abs(av.speed) > 2.4;

      for (let i = 0; i < this.vehicles.length; i += 1) {
        const other = this.vehicles[i];
        if (other === av) continue;
        const minDist = aRad + VEHICLE_SPECS[other.kind].radius + 0.35;
        const dx = av.x - other.x;
        const dz = av.z - other.z;
        const dist = Math.hypot(dx, dz);
        if (dist < minDist && dist > 1e-4) {
          const push = minDist - dist;
          av.x = clamp(av.x + (dx / dist) * push, -WORLD_PLAYABLE_LIMIT, WORLD_PLAYABLE_LIMIT);
          av.z = clamp(av.z + (dz / dist) * push, -WORLD_PLAYABLE_LIMIT, WORLD_PLAYABLE_LIMIT);
          av.speed *= -0.22;
          av.vx *= -0.22;
          av.vz *= -0.22;
          if (movingFast) {
            this.updateResult.fenderBump = true;
          }
        }
      }

      for (let i = 0; i < this.ambientCabs.length; i += 1) {
        const cab = this.ambientCabs[i];
        const minDist = aRad + 1.55;
        const dx = av.x - cab.x;
        const dz = av.z - cab.z;
        const dist = Math.hypot(dx, dz);
        if (dist < minDist && dist > 1e-4) {
          const push = minDist - dist;
          av.x = clamp(av.x + (dx / dist) * push, -WORLD_PLAYABLE_LIMIT, WORLD_PLAYABLE_LIMIT);
          av.z = clamp(av.z + (dz / dist) * push, -WORLD_PLAYABLE_LIMIT, WORLD_PLAYABLE_LIMIT);
          av.speed *= -0.25;
          av.vx *= -0.25;
          av.vz *= -0.25;
          cab.speed = 0;
          if (movingFast) {
            this.updateResult.fenderBump = true;
          }
        }
      }
    }

    for (let i = 0; i < this.vehicles.length; i += 1) {
      const v = this.vehicles[i];
      v.snapshot.x = v.x;
      v.snapshot.z = v.z;
      v.snapshot.heading = v.heading;
      v.snapshot.speed = v.speed;
      v.snapshot.occupied = v.occupied;
    }

    this.syncAllVisuals();
    return this.updateResult;
  }

  private updateAmbientCabs(dt: number, playerPos?: Vec2): void {
    if (dt <= 0) return;

    for (let i = 0; i < this.ambientCabs.length; i += 1) {
      const cab = this.ambientCabs[i];
      const target = cab.waypoints[cab.waypointIdx];
      const dx = target.x - cab.x;
      const dz = target.z - cab.z;
      const dist = Math.hypot(dx, dz);

      if (dist < 4.5) {
        cab.waypointIdx = (cab.waypointIdx + 1) % cab.waypoints.length;
      }

      const desiredHeading = Math.atan2(dx, dz);
      let dH = desiredHeading - cab.heading;
      while (dH > Math.PI) dH -= Math.PI * 2;
      while (dH < -Math.PI) dH += Math.PI * 2;
      cab.heading += clamp(dH, -2.2 * dt, 2.2 * dt);

      // Politely brake to 0 if player, parked car, or another cruising cab is ahead
      let blocked = false;
      const fx = Math.sin(cab.heading);
      const fz = Math.cos(cab.heading);

      if (playerPos) {
        const px = playerPos.x - cab.x;
        const pz = playerPos.z - cab.z;
        const pDist = Math.hypot(px, pz);
        if (pDist < 10.5 && px * fx + pz * fz > -1.5) {
          blocked = true;
        }
      }
      if (!blocked) {
        for (let vIdx = 0; vIdx < this.vehicles.length; vIdx += 1) {
          const v = this.vehicles[vIdx];
          const vx = v.x - cab.x;
          const vz = v.z - cab.z;
          const vDist = Math.hypot(vx, vz);
          if (vDist < 10.5 && vx * fx + vz * fz > 1.0) {
            blocked = true;
            break;
          }
        }
      }
      if (!blocked) {
        for (let j = 0; j < this.ambientCabs.length; j += 1) {
          if (j === i) continue;
          const other = this.ambientCabs[j];
          const ox = other.x - cab.x;
          const oz = other.z - cab.z;
          const oDist = Math.hypot(ox, oz);
          if (oDist < 11.0 && ox * fx + oz * fz > 2.0) {
            blocked = true;
            break;
          }
        }
      }

      const targetSpeed = blocked ? 0 : cab.maxSpeed;
      const accel = blocked ? 18 : 7;
      if (cab.speed < targetSpeed) {
        cab.speed = Math.min(targetSpeed, cab.speed + accel * dt);
      } else {
        cab.speed = Math.max(targetSpeed, cab.speed - accel * dt);
      }

      const move = cab.speed * dt;
      cab.x = clamp(cab.x + fx * move, -WORLD_PLAYABLE_LIMIT, WORLD_PLAYABLE_LIMIT);
      cab.z = clamp(cab.z + fz * move, -WORLD_PLAYABLE_LIMIT, WORLD_PLAYABLE_LIMIT);
      cab.wheelSpin += move / 0.38;
    }
  }

  private updateTram(v: VehicleInternal, dt: number): void {
    if (dt <= 0) return;

    if (v.stopWaitSec > 0) {
      v.stopWaitSec = Math.max(0, v.stopWaitSec - dt);
      v.speed = 0;
      return;
    }

    const prevT = v.splineT;
    const dtT = (TRAM_CRUISE_SPEED * dt) / this.tramLoopLength;
    let nextT = (prevT + dtT) % 1;
    if (nextT < 0) nextT += 1;

    // Check if tram reached any of the 4 stops along the loop
    const stops = this.layout.tramStops;
    for (let s = 0; s < stops.length; s += 1) {
      const stop = stops[s];
      if (crossedWrapTarget(prevT, nextT, stop.splineT)) {
        nextT = stop.splineT;
        v.stopWaitSec = TRAM_STOP_DWELL_SEC;
        v.speed = 0;
        break;
      }
    }

    v.splineT = nextT;
    const sample = sampleClosedSpline(this.layout.tramLoopPoints, v.splineT);
    const moved = Math.hypot(sample.x - v.x, sample.z - v.z);
    v.x = clamp(sample.x, -WORLD_PLAYABLE_LIMIT, WORLD_PLAYABLE_LIMIT);
    v.z = clamp(sample.z, -WORLD_PLAYABLE_LIMIT, WORLD_PLAYABLE_LIMIT);
    v.heading = sample.heading;
    if (v.stopWaitSec <= 0) {
      v.speed = TRAM_CRUISE_SPEED;
    }
    v.wheelSpin += moved / 0.36;
  }

  private updateRoadVehicle(
    v: VehicleInternal,
    dt: number,
    input: InputSnapshot | null,
    activeAlert: AlertStars,
  ): void {
    if (dt <= 0) return;
    const spec = VEHICLE_SPECS[v.kind];

    const throttle = input ? input.moveZ : 0;
    const steerInput = input ? input.moveX : 0;
    const boostMult = input && input.sprint ? 1.12 : 1.0;

    // Forward acceleration / braking / reverse
    if (throttle > 0.05) {
      if (v.speed < -0.5) {
        v.speed += spec.brake * dt;
      } else {
        v.speed += throttle * spec.accel * boostMult * dt;
      }
    } else if (throttle < -0.05) {
      if (v.speed > 0.5) {
        v.speed -= spec.brake * dt;
      } else {
        v.speed += throttle * spec.accel * 0.72 * dt;
      }
    } else {
      // Natural rolling friction (faster when parked/unoccupied)
      const decel = (input ? spec.drag : spec.drag * 3.5) * dt;
      if (Math.abs(v.speed) <= decel) {
        v.speed = 0;
      } else {
        v.speed -= Math.sign(v.speed) * decel;
      }
    }

    v.speed = clamp(v.speed, -spec.maxReverse, spec.maxSpeed * boostMult);

    // Visual front wheel steer angle
    const targetSteer = -steerInput * 0.42;
    v.steerAngle += (targetSteer - v.steerAngle) * Math.min(1, dt * 10);

    // Steering turns heading when moving (Right = -heading in our +Z forward system)
    const speedAbs = Math.abs(v.speed);
    if (speedAbs > 0.15 && Math.abs(steerInput) > 0.02) {
      const speedFactor = clamp(speedAbs / 5.0, 0.28, 1.0);
      const dirSign = v.speed >= 0 ? 1 : -1;
      v.heading -= steerInput * spec.turnRate * speedFactor * dirSign * dt;
    }

    const fx = Math.sin(v.heading);
    const fz = Math.cos(v.heading);
    const desiredVx = fx * v.speed;
    const desiredVz = fz * v.speed;

    // Lateral drift blend (gives the WSPU Motorcar a fun GTA III arcade cornering feel)
    const gripBlend = 1 - Math.pow(1 - spec.lateralGrip, dt * 60);
    v.vx += (desiredVx - v.vx) * clamp(gripBlend, 0.12, 1.0);
    v.vz += (desiredVz - v.vz) * clamp(gripBlend, 0.12, 1.0);

    if (speedAbs < 0.02 && Math.hypot(v.vx, v.vz) < 0.05) {
      v.vx = 0;
      v.vz = 0;
      return;
    }

    const prevX = v.x;
    const prevZ = v.z;
    const nextX = prevX + v.vx * dt;
    const nextZ = prevZ + v.vz * dt;

    const resolved = resolveCircleAABB(prevX, prevZ, nextX, nextZ, spec.radius, activeAlert);
    v.x = clamp(resolved.x, -WORLD_PLAYABLE_LIMIT, WORLD_PLAYABLE_LIMIT);
    v.z = clamp(resolved.z, -WORLD_PLAYABLE_LIMIT, WORLD_PLAYABLE_LIMIT);

    if (resolved.collided) {
      // Non-violent gentle bounce/damp against buildings or barricades
      v.speed *= 0.42;
      v.vx *= 0.42;
      v.vz *= 0.42;
    }

    const actualDist = Math.hypot(v.x - prevX, v.z - prevZ);
    v.wheelSpin += (v.speed >= 0 ? 1 : -1) * (actualDist / 0.38);
  }

  private syncAllVisuals(): void {
    const dummy = this.dummy;

    for (let i = 0; i < this.vehicles.length; i += 1) {
      const v = this.vehicles[i];
      const spec = VEHICLE_SPECS[v.kind];
      const sinH = Math.sin(v.heading);
      const cosH = Math.cos(v.heading);

      // 1. Update contact shadow
      dummy.rotation.order = 'YXZ';
      dummy.position.set(v.x, 0.035, v.z);
      dummy.rotation.set(0, v.heading, 0);
      dummy.scale.set(spec.shadowW, 1, spec.shadowL);
      dummy.updateMatrix();
      this.shadowInst.setMatrixAt(v.shadowIndex, dummy.matrix);

      // 2. Update spinning wheels (hidden when sculpted GLB already includes sculpted wheels)
      const mounts = v.wheelMounts;
      const hideProceduralWheels = this.sculptedWheelKinds.has(v.kind);
      for (let w = 0; w < mounts.length; w += 1) {
        const m = mounts[w];
        if (hideProceduralWheels) {
          dummy.position.set(v.x, -10, v.z);
          dummy.scale.set(0, 0, 0);
        } else {
          // Local +X is (cosH, -sinH), local +Z is (sinH, cosH)
          const wx = v.x + cosH * m.localX + sinH * m.localZ;
          const wz = v.z - sinH * m.localX + cosH * m.localZ;
          dummy.position.set(wx, m.localY, wz);
          dummy.rotation.set(v.wheelSpin, v.heading + (m.steerable ? v.steerAngle : 0), 0);
          dummy.scale.set(m.scaleX, m.scaleY, m.scaleZ);
        }
        dummy.updateMatrix();
        this.wheelInst.setMatrixAt(v.wheelStart + w, dummy.matrix);
      }

      // 3. Update vehicle body
      if (v.kind === 'bicycle') {
        if (this.bikeBodyInst && v.instIndex >= 0) {
          dummy.position.set(v.x, 0, v.z);
          dummy.rotation.set(0, v.heading, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          this.bikeBodyInst.setMatrixAt(v.instIndex, dummy.matrix);
        }
      } else if (v.kind === 'motorcar') {
        if (this.motorcarBodyInst && v.instIndex >= 0) {
          dummy.position.set(v.x, 0, v.z);
          dummy.rotation.set(0, v.heading, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          this.motorcarBodyInst.setMatrixAt(v.instIndex, dummy.matrix);
        }
        if (v.group) {
          v.group.position.set(v.x, 0, v.z);
          v.group.rotation.y = v.heading;
        }
      } else if (v.kind === 'tram') {
        // Double-decker Edwardian tram (1 merged vertex-colored instanced mesh)
        dummy.scale.set(1, 1, 1);
        dummy.rotation.set(0, v.heading, 0);
        dummy.position.set(v.x, 0, v.z);
        dummy.updateMatrix();
        this.tramBodyInst.setMatrixAt(v.instIndex, dummy.matrix);
      } else if (v.group) {
        v.group.position.set(v.x, 0, v.z);
        v.group.rotation.y = v.heading;
      }
    }

    // 4. Sync ambient cruising Edwardian motor cabs (body + shadow + spinning wheels)
    for (let i = 0; i < this.ambientCabs.length; i += 1) {
      const cab = this.ambientCabs[i];
      const sinH = Math.sin(cab.heading);
      const cosH = Math.cos(cab.heading);

      dummy.rotation.order = 'YXZ';
      dummy.position.set(cab.x, 0.035, cab.z);
      dummy.rotation.set(0, cab.heading, 0);
      dummy.scale.set(2.2, 1, 4.3);
      dummy.updateMatrix();
      this.shadowInst.setMatrixAt(cab.shadowIndex, dummy.matrix);

      for (let w = 0; w < CAR_WHEELS.length; w += 1) {
        const m = CAR_WHEELS[w];
        if (this.ambientCabSculpted) {
          dummy.position.set(cab.x, -10, cab.z);
          dummy.scale.set(0, 0, 0);
        } else {
          const wx = cab.x + cosH * m.localX + sinH * m.localZ;
          const wz = cab.z - sinH * m.localX + cosH * m.localZ;
          dummy.position.set(wx, m.localY, wz);
          dummy.rotation.set(cab.wheelSpin, cab.heading, 0);
          dummy.scale.set(m.scaleX, m.scaleY, m.scaleZ);
        }
        dummy.updateMatrix();
        this.wheelInst.setMatrixAt(cab.wheelStart + w, dummy.matrix);
      }

      dummy.position.set(cab.x, 0, cab.z);
      dummy.rotation.set(0, cab.heading, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      this.ambientCabInst.setMatrixAt(i, dummy.matrix);
    }

    this.shadowInst.instanceMatrix.needsUpdate = true;
    this.wheelInst.instanceMatrix.needsUpdate = true;
    if (this.bikeBodyInst) this.bikeBodyInst.instanceMatrix.needsUpdate = true;
    if (this.motorcarBodyInst) this.motorcarBodyInst.instanceMatrix.needsUpdate = true;
    this.tramBodyInst.instanceMatrix.needsUpdate = true;
    this.ambientCabInst.instanceMatrix.needsUpdate = true;
  }

  private buildMotorcarBodyGeometry(): THREE.BufferGeometry {
    const part = (
      w: number,
      h: number,
      d: number,
      x: number,
      y: number,
      z: number,
      color: number,
      rx = 0,
    ) => {
      const g = new THREE.BoxGeometry(w, h, d);
      if (rx !== 0) g.rotateX(rx);
      g.translate(x, y, z);
      return { geo: g, color };
    };

    const BODY_TONE = 0x26744c;
    const BONNET_TONE = 0x1b5638;
    const LEATHER = 0x5c341d;
    const BRASS = 0xe0b243;
    const LAMP_GLOW = 0xffe694;
    const GLASS = 0x9fd0e6;
    const IRON = 0x1f2126;

    // Sculpted 1910 Open-Top Edwardian Tourer (1 merged vertex-colored instanced draw call!)
    return mergeColoredGeos([
      // Lower chassis tub & stepped open-top cabin walls
      part(1.76, 0.56, 3.65, 0, 0.78, -0.05, BODY_TONE),
      part(1.48, 0.54, 1.38, 0, 1.18, 1.06, BONNET_TONE), // Tapered engine bonnet
      part(1.66, 0.36, 0.24, 0, 1.24, -1.72, BODY_TONE), // Rear deck backrest rail
      // Running boards & curved Edwardian mudguard fenders over all 4 wheels
      part(0.3, 0.1, 2.75, -0.98, 0.62, 0.05, IRON),
      part(0.3, 0.1, 2.75, 0.98, 0.62, 0.05, IRON),
      part(0.34, 0.4, 1.02, -0.98, 0.88, 1.28, IRON),
      part(0.34, 0.4, 1.02, 0.98, 0.88, 1.28, IRON),
      part(0.34, 0.4, 1.02, -0.98, 0.88, -1.18, IRON),
      part(0.34, 0.4, 1.02, 0.98, 0.88, -1.18, IRON),
      // Tufted leather bench seat & front bolsters
      part(1.52, 0.58, 0.88, 0, 1.32, -0.88, LEATHER),
      part(1.48, 0.28, 0.72, 0, 1.08, -0.08, LEATHER),
      // Brass radiator grille, badge & twin glowing headlamps
      part(1.36, 0.68, 0.22, 0, 1.04, 1.82, BRASS),
      part(0.32, 0.32, 0.28, -0.62, 1.06, 1.88, BRASS),
      part(0.32, 0.32, 0.28, 0.62, 1.06, 1.88, BRASS),
      part(0.22, 0.22, 0.08, -0.62, 1.06, 2.02, LAMP_GLOW),
      part(0.22, 0.22, 0.08, 0.62, 1.06, 2.02, LAMP_GLOW),
      // Brass-framed Edwardian windscreen & slanted steering column
      part(1.56, 0.52, 0.06, 0, 1.66, 0.36, GLASS),
      part(1.62, 0.08, 0.09, 0, 1.94, 0.36, BRASS),
      part(0.08, 0.56, 0.09, -0.78, 1.66, 0.36, BRASS),
      part(0.08, 0.56, 0.09, 0.78, 1.66, 0.36, BRASS),
      part(0.08, 0.62, 0.08, 0.38, 1.32, 0.24, BRASS, -0.45),
      part(0.36, 0.07, 0.36, 0.38, 1.54, 0.04, LEATHER, -0.45),
      // Rear-mounted Edwardian spare tyre
      part(0.84, 0.84, 0.22, 0, 1.12, -1.94, IRON),
      part(0.46, 0.46, 0.25, 0, 1.12, -1.94, BRASS),
    ]);
  }

  private buildDeliveryVanMesh(
    vertexColorMat: THREE.MeshLambertMaterial,
    bannerMat: THREE.MeshLambertMaterial,
  ): THREE.Group {
    const group = new THREE.Group();
    group.name = 'press_delivery_van';

    const part = (
      w: number,
      h: number,
      d: number,
      x: number,
      y: number,
      z: number,
      color: number,
    ) => {
      const g = new THREE.BoxGeometry(w, h, d);
      g.translate(x, y, z);
      return { geo: g, color };
    };

    const BURGUNDY = 0x521d43;
    const DARK_CAB = 0x242830;
    const BRASS = 0xe0b243;
    const LAMP_GLOW = 0xffe694;
    const GLASS = 0x9fd0e6;
    const PAPER = 0xf5ecd6;
    const TWINE = 0x6a1b9a;
    const IRON = 0x1b1d22;

    // Sculpted Fleet Press Delivery Van (1 merged vertex-colored draw call!)
    const bodyMerged = mergeColoredGeos([
      // Main enclosed cargo box + rounded roof trim + cab
      part(1.94, 1.72, 2.85, 0, 1.48, -0.68, BURGUNDY),
      part(2.02, 0.14, 2.94, 0, 2.38, -0.68, DARK_CAB),
      part(1.76, 1.24, 1.5, 0, 1.18, 1.32, DARK_CAB),
      part(1.82, 0.14, 1.4, 0, 1.85, 1.26, DARK_CAB),
      part(1.56, 0.56, 0.08, 0, 1.52, 2.04, GLASS), // Cab windscreen
      // Brass radiator & twin glowing headlamps
      part(1.36, 0.68, 0.22, 0, 1.0, 2.12, BRASS),
      part(0.32, 0.32, 0.26, -0.66, 1.02, 2.16, BRASS),
      part(0.32, 0.32, 0.26, 0.66, 1.02, 2.16, BRASS),
      part(0.22, 0.22, 0.08, -0.66, 1.02, 2.3, LAMP_GLOW),
      part(0.22, 0.22, 0.08, 0.66, 1.02, 2.3, LAMP_GLOW),
      // Running boards & mudguard fenders
      part(0.3, 0.1, 3.1, -1.06, 0.64, 0.05, IRON),
      part(0.3, 0.1, 3.1, 1.06, 0.64, 0.05, IRON),
      part(0.34, 0.42, 1.08, -1.06, 0.9, 1.48, IRON),
      part(0.34, 0.42, 1.08, 1.06, 0.9, 1.48, IRON),
      part(0.34, 0.42, 1.08, -1.06, 0.9, -1.42, IRON),
      part(0.34, 0.42, 1.08, 1.06, 0.9, -1.42, IRON),
      // Brass roof rack & stacked bundles of Votes for Women newspapers!
      part(1.76, 0.08, 2.3, 0, 2.52, -0.68, BRASS),
      part(0.68, 0.36, 0.82, -0.42, 2.72, -1.05, PAPER),
      part(0.68, 0.36, 0.82, 0.42, 2.72, -1.05, PAPER),
      part(0.72, 0.32, 0.78, 0.0, 2.7, -0.15, PAPER),
      part(0.74, 0.08, 0.84, -0.42, 2.72, -1.05, TWINE),
      part(0.74, 0.08, 0.84, 0.42, 2.72, -1.05, TWINE),
      part(0.76, 0.08, 0.8, 0.0, 2.7, -0.15, TWINE),
    ]);
    const vanBody = new THREE.Mesh(bodyMerged, vertexColorMat);
    group.add(vanBody);
    attachGroupOutlines(vanBody, 0.04);

    // "VOTES FOR WOMEN" side panel board (1 draw call)
    const sideSign = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.82, 2.42), bannerMat);
    sideSign.position.set(0, 1.56, -0.68);
    group.add(sideSign);

    return group;
  }
}
