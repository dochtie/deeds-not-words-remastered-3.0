import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { attachGroupOutlines, attachInstancedOutline } from '../outline';
import { mountSketchfabModel } from '../landmarkModels';
import {
  buildBicycleGeometry,
  buildDeliveryVanGeometry,
  buildMotorCabGeometry,
  buildTourerGeometry,
  buildTramGeometry,
  createSpokedWheelGeometry,
  createVehicleMaterial,
} from './vehicleModels';
import type {
  AlertStars,
  BikeTrickKind,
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
/**
 * Beyond this distance from the player a vehicle swaps its detailed 3D model for the cheap
 * instanced storybook body, so pupils' Chromebooks only draw the models they are close to.
 */
const VEHICLE_MODEL_LOD_DIST = 70;
const VEHICLE_MODEL_LOD_DIST2 = VEHICLE_MODEL_LOD_DIST * VEHICLE_MODEL_LOD_DIST;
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
  /** Radians, positive lifts the front wheel (wheelie), negative lifts the rear (stoppie). */
  trickPitch: number;
  trickHop: number;
  trickHopVel: number;
  /** Radians still to turn for an in-progress 360. */
  spinRemain: number;
  occupied: boolean;
  // Tram-only fields
  splineT: number;
  stopWaitSec: number;
  // Visual linkage
  group: THREE.Group | null;
  sketchfabGroup: THREE.Group | null;
  sketchfabReady: boolean;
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

// Paint colours (multiply the white body panels only; brass, glass and leather keep theirs)
const AMBIENT_CAB_TINTS: readonly number[] = [
  0x2c3a5a, // Navy cab
  0x7a2232, // Claret
  0x2c5a3c, // Bottle green
  0xe9dcc0, // Cream limousine
  0x4f6684, // Slate blue
  0xc28f3a, // Ochre
];

const PARKED_CAR_TINTS: readonly number[] = [
  0x2f7a4a, // WSPU campaign green
  0x8a2434, // Burgundy roadster
  0x2e4a78, // Royal navy tourer
  0xeadcb8, // Cream tourer
  0x2f8072, // Highland teal
  0xc9923e, // Ochre
  0x6a7486, // Slate grey
];

export class VehicleManager {
  readonly root: THREE.Group;

  private readonly layout: CityLayout;
  private readonly tramLoopLength: number;
  private readonly vehicles: VehicleInternal[] = [];
  private readonly ambientCabs: AmbientCabInternal[] = [];
  private readonly snapshots: VehicleSnapshot[] = [];
  private activeVehicle: VehicleInternal | null = null;
  /** Last known player position, used to pick near (3D model) or far (instanced body) vehicles. */
  private lodViewer: { x: number; z: number } | null = null;
  private hornCooldown = 0;
  private bikeTrickCommands: {
    wheelie: boolean;
    stoppie: boolean;
    hop: boolean;
    spin: boolean;
  } | null = null;
  private completedTricks: BikeTrickKind[] = [];
  private wheelieLatched = false;
  private stoppieLatched = false;
  private stoppieHold = 0;

  // Instanced visual layers (compact draw calls!)
  private readonly shadowInst: THREE.InstancedMesh;
  private readonly wheelInst: THREE.InstancedMesh;
  private readonly bikeBodyInst: THREE.InstancedMesh | null = null;
  private readonly motorcarBodyInst: THREE.InstancedMesh | null = null;
  private readonly tramBodyInst: THREE.InstancedMesh;
  private readonly ambientCabInst: THREE.InstancedMesh;

  // Reusable scratch objects (zero per-frame allocations)
  private readonly dummy = new THREE.Object3D();
  private readonly updateResult: { hornTriggered?: SfxName; fenderBump?: boolean } = {};

  constructor(layout: CityLayout) {
    this.layout = layout;
    this.tramLoopLength = estimateSplineLength(layout.tramLoopPoints);
    this.root = new THREE.Group();
    this.root.name = 'vehicles_root';

    // Shared Edwardian PBR MeshStandardMaterials
    const vertexColorMat = createVehicleMaterial();
    const buntingTex = createBuntingTexture();
    const buntingMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: buntingTex,
      roughness: 0.72,
      metalness: 0.04,
    });
    const vanTex = createVanBannerTexture();
    const vanBannerMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: vanTex,
      roughness: 0.62,
      metalness: 0.05,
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
      opacity: 0.28,
      depthWrite: false,
    });
    this.shadowInst = new THREE.InstancedMesh(shadowGeo, shadowMat, totalVehicles);
    this.shadowInst.frustumCulled = false;
    this.root.add(this.shadowInst);

    // 2. Shared spinning spoked wheels (1 draw call for procedural/ambient wheels)
    this.wheelInst = new THREE.InstancedMesh(createSpokedWheelGeometry(), vertexColorMat, totalWheels);
    this.wheelInst.frustumCulled = false;
    this.wheelInst.castShadow = true;
    this.wheelInst.receiveShadow = true;
    this.root.add(this.wheelInst);

    // 3. Detailed Edwardian Safety Bicycle (procedural fallback until Sketchfab GLB mounts)
    if (bikeCount > 0) {
      const bikeMergedGeo = buildBicycleGeometry();
      this.bikeBodyInst = new THREE.InstancedMesh(bikeMergedGeo, vertexColorMat, bikeCount);
      this.bikeBodyInst.frustumCulled = false;
      this.bikeBodyInst.castShadow = true;
      this.bikeBodyInst.receiveShadow = true;
      this.root.add(this.bikeBodyInst);
    }

    // 4. Edwardian Tram fallback until Sketchfab vintage_tram.glb mounts
    const tramMergedGeo = buildTramGeometry();
    this.tramBodyInst = new THREE.InstancedMesh(tramMergedGeo, vertexColorMat, tramCount);
    this.tramBodyInst.frustumCulled = false;
    this.tramBodyInst.castShadow = true;
    this.tramBodyInst.receiveShadow = true;
    this.root.add(this.tramBodyInst);

    // 4b. Edwardian Motorcar fallback until Sketchfab vintage_motorcar.glb mounts
    if (motorcarCount > 0) {
      const carGeo = buildTourerGeometry();
      this.motorcarBodyInst = new THREE.InstancedMesh(carGeo, vertexColorMat, motorcarCount);
      this.motorcarBodyInst.name = 'borrowable_edwardian_motorcars';
      this.motorcarBodyInst.frustumCulled = false;
      this.motorcarBodyInst.castShadow = true;
      this.motorcarBodyInst.receiveShadow = true;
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

      const vehRec: VehicleInternal = {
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
        trickPitch: 0,
        trickHop: 0,
        trickHopVel: 0,
        spinRemain: 0,
        occupied: false,
        splineT: 0,
        stopWaitSec: 0,
        group,
        sketchfabGroup: null,
        sketchfabReady: false,
        instIndex,
        shadowIndex: nextShadowIdx,
        wheelStart: nextWheelIdx,
        wheelMounts: mounts,
        snapshot,
      };

      // Mount Sketchfab 3D GLB vehicles over procedural fallbacks
      const sfRoot = new THREE.Group();
      sfRoot.name = `sf_vehicle_${sp.id}`;
      this.root.add(sfRoot);
      vehRec.sketchfabGroup = sfRoot;

      if (sp.kind === 'motorcar') {
        mountSketchfabModel(sfRoot, 'vintage_motorcar', {
          targetLength: 3.9,
          maxBox: { x: 2.1, y: 2.35 },
          envMapIntensity: 1.2,
          minRoughness: 0.18,
          onMounted: () => {
            vehRec.sketchfabReady = true;
            this.syncAllVisuals();
          },
        });
      } else if (sp.kind === 'bicycle') {
        mountSketchfabModel(sfRoot, 'vintage_bicycle', {
          targetLength: 1.85,
          maxBox: { y: 1.2 },
          envMapIntensity: 1.15,
          onMounted: () => {
            vehRec.sketchfabReady = true;
            this.syncAllVisuals();
          },
        });
      } else if (sp.kind === 'delivery_van') {
        mountSketchfabModel(sfRoot, 'delivery_van', {
          rotY: Math.PI / 2,
          targetLength: 4.5,
          maxBox: { x: 2.3, y: 2.75 },
          envMapIntensity: 1.1,
          fallback: group ?? undefined,
          onMounted: () => {
            vehRec.sketchfabReady = true;
            this.syncAllVisuals();
          },
        });
      }

      this.vehicles.push(vehRec);
      nextShadowIdx += 1;
      nextWheelIdx += mounts.length;
    }
    if (this.motorcarBodyInst?.instanceColor) {
      this.motorcarBodyInst.instanceColor.needsUpdate = true;
    }

    // Instantiate 3 live autonomous Edwardian Trams (upgraded with Sketchfab vintage_tram.glb)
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

      const tramSf = new THREE.Group();
      tramSf.name = `sf_${id}`;
      this.root.add(tramSf);

      const tramRec: VehicleInternal = {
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
        trickPitch: 0,
        trickHop: 0,
        trickHopVel: 0,
        spinRemain: 0,
        occupied: false,
        splineT: startT,
        stopWaitSec: 0,
        group: null,
        sketchfabGroup: tramSf,
        sketchfabReady: false,
        instIndex: i,
        shadowIndex: nextShadowIdx,
        wheelStart: nextWheelIdx,
        wheelMounts: TRAM_WHEELS,
        snapshot,
      };

      mountSketchfabModel(tramSf, 'vintage_tram', {
        stripPattern: /Plane001/i,
        targetLength: 8.6,
        maxBox: { x: 2.8, y: 4.1 },
        envMapIntensity: 1.15,
        onMounted: () => {
          tramRec.sketchfabReady = true;
          this.syncAllVisuals();
        },
      });

      this.vehicles.push(tramRec);
      nextShadowIdx += 1;
      nextWheelIdx += TRAM_WHEELS.length;
    }

    // 5. Ambient Cruising Edwardian Motor Cabs / Touring Cars (1 merged vertex-colored draw call for all 12!)
    const cabGeo = buildMotorCabGeometry();
    this.ambientCabInst = new THREE.InstancedMesh(cabGeo, vertexColorMat, ambientCabCount);
    this.ambientCabInst.name = 'ambient_edwardian_cabs';
    this.ambientCabInst.frustumCulled = false;
    this.ambientCabInst.castShadow = true;
    this.ambientCabInst.receiveShadow = true;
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

  /**
   * Put the nearest free Safety Bicycle under the pupil and mount it.
   * World bikes are local to each client, so every pupil can have one.
   */
  lendParadeBicycle(pos: Vec2, heading: number): VehicleSnapshot | null {
    let best: VehicleInternal | null = null;
    let bestDist = Infinity;
    for (let i = 0; i < this.vehicles.length; i += 1) {
      const v = this.vehicles[i];
      if (v.kind !== 'bicycle' || v.occupied) continue;
      const d = Math.hypot(v.x - pos.x, v.z - pos.z);
      if (d < bestDist) {
        bestDist = d;
        best = v;
      }
    }
    if (!best) return null;
    const safeH = Number.isFinite(heading) ? heading : best.heading;
    best.x = pos.x;
    best.z = pos.z;
    best.heading = safeH;
    best.speed = 0;
    best.vx = 0;
    best.vz = 0;
    best.trickPitch = 0;
    best.trickHop = 0;
    best.trickHopVel = 0;
    best.spinRemain = 0;
    best.snapshot.x = pos.x;
    best.snapshot.z = pos.z;
    best.snapshot.heading = safeH;
    best.snapshot.speed = 0;
    return this.enterVehicle(best.id);
  }

  /** Called each frame while a pupil is in the Safety Bicycle Display. Null leaves riding unchanged. */
  setBicycleTrickCommands(
    commands: { wheelie: boolean; stoppie: boolean; hop: boolean; spin: boolean } | null,
  ): void {
    this.bikeTrickCommands = commands;
  }

  consumeCompletedTricks(): BikeTrickKind[] {
    const done = this.completedTricks;
    this.completedTricks = [];
    return done;
  }

  getBicycleTrickPose(): { trick: BikeTrickKind | null; amount: number; pitch: number; hop: number } {
    const v = this.activeVehicle;
    if (!v || v.kind !== 'bicycle') {
      return { trick: null, amount: 0, pitch: 0, hop: 0 };
    }
    const hop = v.trickHop;
    const pitch = v.trickPitch;
    if (v.spinRemain > 0.05) {
      return { trick: 'spin', amount: Math.min(1, v.spinRemain / (Math.PI * 2)), pitch, hop };
    }
    if (hop > 0.08) {
      return { trick: 'hop', amount: Math.min(1, hop / 0.7), pitch, hop };
    }
    if (pitch > 0.08) {
      return { trick: 'wheelie', amount: Math.min(1, pitch / 0.78), pitch, hop };
    }
    if (pitch < -0.08) {
      return { trick: 'stoppie', amount: Math.min(1, -pitch / 0.55), pitch, hop };
    }
    return { trick: null, amount: 0, pitch: 0, hop: 0 };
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
    if (playerPos && Number.isFinite(playerPos.x) && Number.isFinite(playerPos.z)) {
      this.lodViewer = { x: playerPos.x, z: playerPos.z };
    }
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
    this.stepBicycleTricks(v, dt);
  }

  /**
   * Wheelie, 360, stoppie and hop on the occupied Safety Bicycle.
   * A trick is reported once, when it actually lands: the front wheel up,
   * a full turn finished, the rear wheel up, or the hop leaving the ground.
   */
  private stepBicycleTricks(v: VehicleInternal, dt: number): void {
    const commands = v.occupied && v.kind === 'bicycle' ? this.bikeTrickCommands : null;
    if (!commands && v.trickPitch === 0 && v.trickHop === 0 && v.spinRemain === 0 && v.trickHopVel === 0) {
      return;
    }

    if (commands?.spin && v.spinRemain <= 0 && v.speed >= 2) {
      v.spinRemain = Math.PI * 2;
    }
    if (v.spinRemain > 0) {
      const step = Math.min(v.spinRemain, 9.6 * dt);
      v.heading += step;
      v.spinRemain -= step;
      if (v.spinRemain <= 0.001) {
        v.spinRemain = 0;
        this.completedTricks.push('spin');
      }
    }

    if (commands?.stoppie) this.stoppieHold = 0.55;
    this.stoppieHold = Math.max(0, this.stoppieHold - dt);

    let targetPitch = 0;
    if (this.stoppieHold > 0 && v.speed >= 3.2) {
      targetPitch = -0.55;
    } else if (commands?.wheelie && v.speed >= 4.2) {
      targetPitch = 0.78;
    }
    v.trickPitch += (targetPitch - v.trickPitch) * Math.min(1, dt * 7);

    if (v.trickPitch > 0.5 && !this.wheelieLatched) {
      this.wheelieLatched = true;
      this.completedTricks.push('wheelie');
    } else if (v.trickPitch < 0.15) {
      this.wheelieLatched = false;
    }

    if (v.trickPitch < -0.38 && !this.stoppieLatched) {
      this.stoppieLatched = true;
      this.completedTricks.push('stoppie');
    } else if (v.trickPitch > -0.1) {
      this.stoppieLatched = false;
    }

    if (commands?.hop && v.trickHop <= 0.02 && v.trickHopVel <= 0 && v.speed >= 1.5) {
      v.trickHopVel = 4.6;
      this.completedTricks.push('hop');
    }
    if (v.trickHop > 0 || v.trickHopVel !== 0) {
      v.trickHop += v.trickHopVel * dt;
      v.trickHopVel -= 14 * dt;
      if (v.trickHop <= 0) {
        v.trickHop = 0;
        v.trickHopVel = 0;
      }
    }
  }

  private syncAllVisuals(): void {
    const dummy = this.dummy;

    for (let i = 0; i < this.vehicles.length; i += 1) {
      const v = this.vehicles[i];
      const spec = VEHICLE_SPECS[v.kind];
      const sinH = Math.sin(v.heading);
      const cosH = Math.cos(v.heading);

      // Near vehicles (and the one being driven) show the detailed model; far ones the instanced body.
      // The delivery van has no instanced body, so it always keeps its model once loaded.
      let showModel = v.sketchfabReady;
      if (showModel && v.kind !== 'delivery_van' && v !== this.activeVehicle && this.lodViewer) {
        const dx = v.x - this.lodViewer.x;
        const dz = v.z - this.lodViewer.z;
        showModel = dx * dx + dz * dz < VEHICLE_MODEL_LOD_DIST2;
      }

      // 1. Update contact shadow
      dummy.rotation.order = 'YXZ';
      dummy.position.set(v.x, 0.035, v.z);
      dummy.rotation.set(0, v.heading, 0);
      dummy.scale.set(spec.shadowW, 1, spec.shadowL);
      dummy.updateMatrix();
      this.shadowInst.setMatrixAt(v.shadowIndex, dummy.matrix);

      // 2. Update spinning wheels (zero-scale procedural wheels once Sketchfab GLB with built-in wheels mounts)
      const mounts = v.wheelMounts;
      for (let w = 0; w < mounts.length; w += 1) {
        if (showModel) {
          dummy.position.set(0, -100, 0);
          dummy.scale.set(0, 0, 0);
          dummy.updateMatrix();
          this.wheelInst.setMatrixAt(v.wheelStart + w, dummy.matrix);
          continue;
        }
        const m = mounts[w];
        // Local +X is (cosH, -sinH), local +Z is (sinH, cosH)
        const wx = v.x + cosH * m.localX + sinH * m.localZ;
        const wz = v.z - sinH * m.localX + cosH * m.localZ;
        const wheelLift = Math.max(0, Math.sin(v.trickPitch) * m.localZ);
        dummy.position.set(wx, m.localY + v.trickHop + wheelLift, wz);
        dummy.rotation.set(v.wheelSpin, v.heading + (m.steerable ? v.steerAngle : 0), 0);
        dummy.scale.set(m.scaleX, m.scaleY, m.scaleZ);
        dummy.updateMatrix();
        this.wheelInst.setMatrixAt(v.wheelStart + w, dummy.matrix);
      }

      // 3. Update vehicle body (and Sketchfab GLB group when loaded)
      const bodyScale = showModel ? 0 : 1;
      if (v.sketchfabGroup) {
        v.sketchfabGroup.visible = showModel;
        if (v.kind === 'bicycle') {
          v.sketchfabGroup.rotation.order = 'YXZ';
          v.sketchfabGroup.position.set(v.x, v.trickHop + Math.abs(Math.sin(v.trickPitch)) * 0.12, v.z);
          v.sketchfabGroup.rotation.set(-v.trickPitch, v.heading, 0);
        } else {
          v.sketchfabGroup.position.set(v.x, 0, v.z);
          v.sketchfabGroup.rotation.set(0, v.heading, 0);
        }
      }

      if (v.kind === 'bicycle') {
        if (this.bikeBodyInst && v.instIndex >= 0) {
          dummy.rotation.order = 'YXZ';
          dummy.position.set(v.x, v.trickHop + Math.abs(Math.sin(v.trickPitch)) * 0.12, v.z);
          dummy.rotation.set(-v.trickPitch, v.heading, 0);
          dummy.scale.set(bodyScale, bodyScale, bodyScale);
          dummy.updateMatrix();
          this.bikeBodyInst.setMatrixAt(v.instIndex, dummy.matrix);
          dummy.rotation.order = 'XYZ';
        }
      } else if (v.kind === 'motorcar') {
        if (this.motorcarBodyInst && v.instIndex >= 0) {
          dummy.position.set(v.x, 0, v.z);
          dummy.rotation.set(0, v.heading, 0);
          dummy.scale.set(bodyScale, bodyScale, bodyScale);
          dummy.updateMatrix();
          this.motorcarBodyInst.setMatrixAt(v.instIndex, dummy.matrix);
        }
        if (v.group) {
          v.group.position.set(v.x, 0, v.z);
          v.group.rotation.y = v.heading;
        }
      } else if (v.kind === 'tram') {
        dummy.scale.set(bodyScale, bodyScale, bodyScale);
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
        const wx = cab.x + cosH * m.localX + sinH * m.localZ;
        const wz = cab.z - sinH * m.localX + cosH * m.localZ;
        dummy.position.set(wx, m.localY, wz);
        dummy.rotation.set(cab.wheelSpin, cab.heading, 0);
        dummy.scale.set(m.scaleX, m.scaleY, m.scaleZ);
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

  private buildDeliveryVanMesh(
    vertexColorMat: THREE.MeshStandardMaterial,
    bannerMat: THREE.MeshStandardMaterial,
  ): THREE.Group {
    const group = new THREE.Group();
    group.name = 'press_delivery_van';

    const bodyMerged = buildDeliveryVanGeometry();
    const vanBody = new THREE.Mesh(bodyMerged, vertexColorMat);
    vanBody.castShadow = true;
    vanBody.receiveShadow = true;
    group.add(vanBody);
    attachGroupOutlines(vanBody, 0.04);

    // "VOTES FOR WOMEN" boards on both sides of the cargo box (1 draw call)
    const boardL = new THREE.PlaneGeometry(2.42, 0.82);
    boardL.rotateY(Math.PI / 2);
    boardL.translate(0.995, 1.42, -0.68);
    const boardR = new THREE.PlaneGeometry(2.42, 0.82);
    boardR.rotateY(-Math.PI / 2);
    boardR.translate(-0.995, 1.42, -0.68);
    const sideSign = new THREE.Mesh(mergeGeometries([boardL, boardR]), bannerMat);
    group.add(sideSign);

    return group;
  }
}
