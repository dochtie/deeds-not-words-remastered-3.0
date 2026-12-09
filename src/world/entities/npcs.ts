import * as THREE from 'three';
import { createFaceTexture } from '../faceTexture';
import { attachInstancedOutline } from '../outline';
import { upgradeInstancedMeshWithModel } from '../modelLoader';
import type { AlertStars, DistrictId, MinimapNpcBlip, Vec2 } from '../../types/game';
import {
  type AABB2D,
  type CityLayout,
  WORLD_PLAYABLE_LIMIT,
  findNearestSafePoint,
  resolveCircleAABB,
  sampleClosedSpline,
} from '../cityData';

export type { MinimapNpcBlip } from '../../types/game';

export interface NpcUpdateResult {
  bobbyHasLOS: boolean;
  caughtPlayer: boolean;
  nearbyUnralliedCitizens: number;
  whistleBlown: boolean;
}

const CITIZEN_COUNT = 140;
const BOBBY_COUNT = 11; // 10 Bobbies + 1 Inspector MacLeod
const MAX_MARCHERS = 36; // 32+ visible 3D marchers (9 rows of 4)
const MAX_HUMANOIDS = CITIZEN_COUNT + BOBBY_COUNT + MAX_MARCHERS; // 187 (all share 7 InstancedMeshes = 0 extra draw calls!)
const BANNER_BEARER_COUNT = 10;
const BLACK_MARIA_COUNT = 2;

const PATH_HISTORY_CAPACITY = 256;
const BREADCRUMB_SPACING = 0.8;
const NEARBY_CITIZEN_RADIUS = 12.5;
const MAX_FOLLOWERS = 6;
const FOLLOW_DURATION_SEC = 20;
const BOBBY_CATCH_RADIUS = 1.85;
const BLACK_MARIA_CATCH_RADIUS = 2.6;
const WHISTLE_COOLDOWN_SEC = 2.4;

const CITIZEN_COAT_COLORS = [
  0x5a4638, // Edwardian brown wool
  0x364958, // Slate blue
  0x4f5d47, // Moss tweed
  0x6b3e42, // Plum burgundy
  0x7c6a52, // Camel coat
  0x3e3b46, // Charcoal
  0x8a755b, // Tan trench
  0x2c4a4a, // Deep teal
  0xe4dac4, // Cream Edwardian summer blouse/dress
  0x24304a, // Deep navy pea coat
  0x7d3b4e, // Claret cape
  0x5c694c, // Highland olive tweed
];

const CITIZEN_HAT_COLORS = [
  0x2a2420, // Bowler dark
  0xdcc692, // Straw boater
  0x4e3c30, // Tweed cap
  0x5c2d48, // Plum bonnet
  0x333942, // Felt hat
  0xe9dec3, // Cream feathered sun hat
  0x3f5e47, // Suffragist green bonnet
];

const SKIN_TONES = [0xebc3a6, 0xe0b18f, 0xf2d1b8, 0xd49e78, 0xc78f68];

const BLACK_MARIA_LOOP: readonly Vec2[] = [
  { x: -200, z: 0 },
  { x: -100, z: 0 },
  { x: 0, z: 0 },
  { x: 0, z: 100 },
  { x: 0, z: 200 },
  { x: -100, z: 200 },
  { x: -200, z: 200 },
  { x: -200, z: 100 },
];

interface CitizenAgent {
  slotIndex: number;
  district: DistrictId;
  homeX: number;
  homeZ: number;
  x: number;
  z: number;
  heading: number;
  targetX: number;
  targetZ: number;
  speed: number;
  walkPhase: number;
  waitTimer: number;
  rallied: boolean;
  cheerTimer: number;
  startleTimer: number;
  /** v2.2: seconds left trailing behind the player after being won over. */
  followTimer: number;
  followSlot: number;
  coatColor: number;
  hatColor: number;
  skinColor: number;
  hatScaleY: number;
  hatScaleR: number;
}

interface BobbyAgent {
  slotIndex: number;
  kind: 'bobby' | 'macleod';
  waypoints: readonly Vec2[];
  waypointIndex: number;
  x: number;
  z: number;
  heading: number;
  walkPhase: number;
  alerted: boolean;
  memoryTimer: number;
  lastSeenX: number;
  lastSeenZ: number;
}

interface MarcherAgent {
  slotIndex: number;
  bannerIndex: number; // -1 if no banner
  x: number;
  z: number;
  heading: number;
  walkPhase: number;
  coatColor: number;
  hatColor: number;
  skinColor: number;
}

interface BlackMariaAgent {
  index: number;
  splineT: number;
  x: number;
  z: number;
  heading: number;
  speed: number;
}

interface BreadcrumbSample {
  x: number;
  z: number;
  heading: number;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

function wrapAngleDiff(target: number, current: number): number {
  let diff = (target - current) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

function segmentIntersectsAABB(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  box: AABB2D,
): boolean {
  const dx = bx - ax;
  const dz = bz - az;
  let tMin = 0;
  let tMax = 1;

  if (Math.abs(dx) < 1e-8) {
    if (ax < box.minX || ax > box.maxX) return false;
  } else {
    const invD = 1 / dx;
    let t1 = (box.minX - ax) * invD;
    let t2 = (box.maxX - ax) * invD;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return false;
  }

  if (Math.abs(dz) < 1e-8) {
    if (az < box.minZ || az > box.maxZ) return false;
  } else {
    const invD = 1 / dz;
    let t1 = (box.minZ - az) * invD;
    let t2 = (box.maxZ - az) * invD;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return false;
  }

  return tMax >= tMin && tMin <= 1 && tMax >= 0;
}

function hasLineOfSight(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  buildings: readonly AABB2D[],
): boolean {
  for (let i = 0; i < buildings.length; i += 1) {
    if (segmentIntersectsAABB(ax, az, bx, bz, buildings[i])) {
      return false;
    }
  }
  return true;
}

function createTricolourSashTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#6A1B9A';
  ctx.fillRect(0, 0, 64, 22);
  ctx.fillStyle = '#FAF8F2';
  ctx.fillRect(0, 22, 64, 20);
  ctx.fillStyle = '#1B7A43';
  ctx.fillRect(0, 42, 64, 22);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createMarchBannerTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#FAF8F2';
  ctx.fillRect(0, 0, 256, 128);
  ctx.fillStyle = '#6A1B9A';
  ctx.fillRect(0, 0, 256, 26);
  ctx.fillStyle = '#1B7A43';
  ctx.fillRect(0, 102, 256, 26);

  ctx.strokeStyle = '#C99A2E';
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, 248, 120);

  ctx.fillStyle = '#1D1916';
  ctx.font = 'bold 28px serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('VOTES FOR', 128, 50);
  ctx.fillStyle = '#6A1B9A';
  ctx.fillText('WOMEN!', 128, 82);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createZeroScaleMatrix(): THREE.Matrix4 {
  const m = new THREE.Matrix4();
  m.makeScale(0, 0, 0);
  return m;
}

const ZERO_MATRIX = createZeroScaleMatrix();

export class NpcManager {
  readonly root: THREE.Group;

  private readonly layout: CityLayout;
  private readonly citizens: CitizenAgent[] = [];
  private readonly bobbies: BobbyAgent[] = [];
  private readonly marchers: MarcherAgent[] = [];
  private readonly blackMarias: BlackMariaAgent[] = [];

  // Mission 6 Grand March breadcrumb ring buffer (zero per-frame allocations)
  private marchActive = false;
  private activeMarcherCount = 0;
  private readonly pathHistory: BreadcrumbSample[] = [];
  private pathHead = 0;
  private pathLength = 0;
  private elapsedTime = 0;
  private whistleCooldown = 0;
  private blackMariaVisible = false;
  private blackMariaSculpted = false;

  // Instanced visual layers: 9 draw calls at 0★-3★, 11 draw calls at 4★-5★ (< 12 total!)
  private readonly shadowInst: THREE.InstancedMesh;
  private readonly legsInst: THREE.InstancedMesh;
  private readonly torsoInst: THREE.InstancedMesh;
  private readonly armsInst: THREE.InstancedMesh;
  private readonly headInst: THREE.InstancedMesh;
  private readonly hatInst: THREE.InstancedMesh;
  private readonly sashInst: THREE.InstancedMesh;
  private readonly bannerPoleInst: THREE.InstancedMesh;
  private readonly bannerClothInst: THREE.InstancedMesh;
  private readonly blackMariaBodyInst: THREE.InstancedMesh;
  private readonly blackMariaTrimInst: THREE.InstancedMesh;

  // Reusable scratch objects (zero per-frame allocations)
  private readonly dummy = new THREE.Object3D();
  private readonly scratchColor = new THREE.Color();
  private readonly updateResult: NpcUpdateResult = {
    bobbyHasLOS: false,
    caughtPlayer: false,
    nearbyUnralliedCitizens: 0,
    whistleBlown: false,
  };
  private readonly blipPool: MinimapNpcBlip[] = [];
  private readonly activeBlips: MinimapNpcBlip[] = [];
  private readonly rallyCandidates: { citizen: CitizenAgent; distSq: number }[] = [];
  /** v2.2: citizen indices won over since the last consumeRecentRallies() call (for speech bubbles). */
  private readonly recentRallies: number[] = [];
  private followerCount = 0;
  private playerHeadingForFollowers = 0;

  constructor(layout: CityLayout) {
    this.layout = layout;
    this.root = new THREE.Group();
    this.root.name = 'npcs_root';

    const rand = seededRand(19091911);

    // Pre-allocate breadcrumb ring buffer
    for (let i = 0; i < PATH_HISTORY_CAPACITY; i += 1) {
      this.pathHistory.push({ x: layout.playerStart.x, z: layout.playerStart.z, heading: 0 });
    }

    // Pre-allocate minimap blip pool (11 Bobbies/MacLeod + 2 Black Marias + 12 Marcher blips)
    for (let i = 0; i < 32; i += 1) {
      this.blipPool.push({ x: 0, z: 0, kind: 'bobby', alerted: false });
    }

    // --- Create 11 InstancedMesh layers (9 active below 4★, 11 at 4★+) ---
    const shadowGeo = new THREE.CircleGeometry(0.38, 10);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({
      color: 0x1a1612,
      transparent: true,
      opacity: 0.3,
      depthWrite: false,
    });
    this.shadowInst = new THREE.InstancedMesh(shadowGeo, shadowMat, MAX_HUMANOIDS);
    this.shadowInst.frustumCulled = false;
    this.root.add(this.shadowInst);

    const legGeo = new THREE.BoxGeometry(0.14, 0.62, 0.16);
    const legMat = new THREE.MeshLambertMaterial({ color: 0x262220 });
    this.legsInst = new THREE.InstancedMesh(legGeo, legMat, MAX_HUMANOIDS * 2);
    this.legsInst.frustumCulled = false;
    this.root.add(this.legsInst);

    const torsoGeo = new THREE.BoxGeometry(0.44, 0.68, 0.28);
    const whiteLambert = new THREE.MeshLambertMaterial({ color: 0xffffff });
    this.torsoInst = new THREE.InstancedMesh(torsoGeo, whiteLambert, MAX_HUMANOIDS);
    this.torsoInst.frustumCulled = false;
    this.root.add(this.torsoInst);

    const armGeo = new THREE.BoxGeometry(0.12, 0.5, 0.13);
    const armMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
    this.armsInst = new THREE.InstancedMesh(armGeo, armMat, MAX_HUMANOIDS * 2);
    this.armsInst.frustumCulled = false;
    this.root.add(this.armsInst);

    // Painted faces: white base × per-citizen skin instance colour; features stay dark
    const headGeo = new THREE.SphereGeometry(0.175, 12, 8);
    const npcFaceTex = createFaceTexture({
      skin: '#ffffff',
      hair: '#56443a',
      ink: '#1c130f',
      lip: '#9b3f38',
      cheek: 'rgba(230, 120, 110, 0.35)',
      size: 128,
    });
    const headMat = new THREE.MeshLambertMaterial({ color: 0xffffff, map: npcFaceTex });
    this.headInst = new THREE.InstancedMesh(headGeo, headMat, MAX_HUMANOIDS);
    this.headInst.frustumCulled = false;
    this.root.add(this.headInst);

    const hatGeo = new THREE.CylinderGeometry(0.16, 0.24, 0.22, 8);
    const hatMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
    this.hatInst = new THREE.InstancedMesh(hatGeo, hatMat, MAX_HUMANOIDS);
    this.hatInst.frustumCulled = false;
    this.root.add(this.hatInst);

    const sashGeo = new THREE.BoxGeometry(0.48, 0.12, 0.31);
    const sashTex = createTricolourSashTexture();
    const sashMat = new THREE.MeshLambertMaterial({
      color: 0xffffff,
      map: sashTex,
    });
    this.sashInst = new THREE.InstancedMesh(sashGeo, sashMat, MAX_HUMANOIDS);
    this.sashInst.frustumCulled = false;
    this.root.add(this.sashInst);

    const poleGeo = new THREE.CylinderGeometry(0.025, 0.025, 1.9, 6);
    const poleMat = new THREE.MeshLambertMaterial({ color: 0x6b4b32 });
    this.bannerPoleInst = new THREE.InstancedMesh(poleGeo, poleMat, BANNER_BEARER_COUNT);
    this.bannerPoleInst.frustumCulled = false;
    this.bannerPoleInst.visible = false;
    this.root.add(this.bannerPoleInst);

    const clothGeo = new THREE.BoxGeometry(1.18, 0.62, 0.05);
    const bannerTex = createMarchBannerTexture();
    const clothMat = new THREE.MeshLambertMaterial({
      color: 0xffffff,
      map: bannerTex,
    });
    this.bannerClothInst = new THREE.InstancedMesh(clothGeo, clothMat, BANNER_BEARER_COUNT);
    this.bannerClothInst.frustumCulled = false;
    this.bannerClothInst.visible = false;
    this.root.add(this.bannerClothInst);

    // 4★-5★ Black Maria Vintage Police Vans (2 instances, hidden below 4★)
    const bmBodyMat = new THREE.MeshLambertMaterial({ color: 0x162238 });
    this.blackMariaBodyInst = new THREE.InstancedMesh(
      new THREE.BoxGeometry(2.05, 1.78, 4.35),
      bmBodyMat,
      BLACK_MARIA_COUNT,
    );
    this.blackMariaBodyInst.frustumCulled = false;
    this.blackMariaBodyInst.visible = false;
    this.root.add(this.blackMariaBodyInst);

    const bmTrimMat = new THREE.MeshLambertMaterial({ color: 0xd9a83c });
    this.blackMariaTrimInst = new THREE.InstancedMesh(
      new THREE.BoxGeometry(2.1, 0.32, 4.42),
      bmTrimMat,
      BLACK_MARIA_COUNT,
    );
    this.blackMariaTrimInst.frustumCulled = false;
    this.blackMariaTrimInst.visible = false;
    this.root.add(this.blackMariaTrimInst);

    // v2.2 ink outlines (inverted hull, shares instance matrices — +1 draw call per layer)
    attachInstancedOutline(this.legsInst, 0.022);
    attachInstancedOutline(this.torsoInst, 0.024);
    attachInstancedOutline(this.armsInst, 0.02);
    attachInstancedOutline(this.headInst, 0.022);
    attachInstancedOutline(this.hatInst, 0.022);
    attachInstancedOutline(this.blackMariaBodyInst, 0.05);

    // Remastered 3.0: Stream sculpted 1909 Edinburgh Black Maria patrol van GLB
    upgradeInstancedMeshWithModel(this.blackMariaBodyInst, 'black_maria', {
      onApplied: () => {
        this.blackMariaSculpted = true;
        this.blackMariaTrimInst.visible = false;
      },
    });

    // --- 1. Populate 140 Edwardian Citizens across 12 lively street pockets (0 extra draw calls!) ---
    const citizenZones: readonly {
      district: DistrictId;
      cx: number;
      cz: number;
      spread: number;
      count: number;
    }[] = [
      // Princes Parade, Bookshop frontage & Gardens strollers (32)
      { district: 'princes_parade', cx: -145, cz: -195, spread: 42, count: 18 },
      { district: 'princes_parade', cx: -206, cz: -155, spread: 34, count: 14 },
      // Market Square bustling shoppers & Clocktower plaza (28)
      { district: 'market_square', cx: 124, cz: -32, spread: 38, count: 18 },
      { district: 'market_square', cx: 188, cz: -10, spread: 42, count: 10 },
      // Fleet Press Quarter newsrooms & boulevard commuters (20)
      { district: 'fleet_press', cx: 145, cz: -185, spread: 44, count: 12 },
      { district: 'fleet_press', cx: 98, cz: -135, spread: 38, count: 8 },
      // WSPU HQ, Tea Rooms & Central Avenue commuters (22)
      { district: 'wspu_hq', cx: -145, cz: -10, spread: 44, count: 12 },
      { district: 'wspu_hq', cx: -40, cz: 0, spread: 50, count: 10 },
      // Royal Mile, Assembly Arch & Bail House shoppers (20)
      { district: 'royal_mile', cx: -95, cz: 175, spread: 46, count: 12 },
      { district: 'royal_mile', cx: -196, cz: 110, spread: 42, count: 8 },
      // Parliament Square crowds & Westminster spectators (18)
      { district: 'parliament_square', cx: 155, cz: 150, spread: 42, count: 12 },
      { district: 'parliament_square', cx: 60, cz: 196, spread: 44, count: 6 },
    ];

    let slot = 0;
    for (let z = 0; z < citizenZones.length; z += 1) {
      const zone = citizenZones[z];
      for (let i = 0; i < zone.count; i += 1) {
        const angle = (i / zone.count) * Math.PI * 2 + rand() * 0.6;
        const dist = 4 + rand() * zone.spread;
        const rawX = clamp(zone.cx + Math.cos(angle) * dist, -WORLD_PLAYABLE_LIMIT + 4, WORLD_PLAYABLE_LIMIT - 4);
        const rawZ = clamp(zone.cz + Math.sin(angle) * dist, -WORLD_PLAYABLE_LIMIT + 4, WORLD_PLAYABLE_LIMIT - 4);
        const safe = findNearestSafePoint(rawX, rawZ, 0.8, 0);

        const coatColor = CITIZEN_COAT_COLORS[Math.floor(rand() * CITIZEN_COAT_COLORS.length)];
        const hatColor = CITIZEN_HAT_COLORS[Math.floor(rand() * CITIZEN_HAT_COLORS.length)];
        const skinColor = SKIN_TONES[Math.floor(rand() * SKIN_TONES.length)];

        const citizen: CitizenAgent = {
          slotIndex: slot,
          district: zone.district,
          homeX: zone.cx,
          homeZ: zone.cz,
          x: safe.x,
          z: safe.z,
          heading: rand() * Math.PI * 2,
          targetX: safe.x,
          targetZ: safe.z,
          speed: 1.7 + rand() * 0.9,
          walkPhase: rand() * Math.PI * 2,
          waitTimer: rand() * 2.5,
          rallied: false,
          cheerTimer: 0,
          startleTimer: 0,
          followTimer: 0,
          followSlot: 0,
          coatColor,
          hatColor,
          skinColor,
          hatScaleY: 0.75 + rand() * 0.45,
          hatScaleR: 0.95 + rand() * 0.35,
        };
        this.citizens.push(citizen);
        this.applyHumanoidColors(slot, coatColor, skinColor, hatColor, 0xffffff);
        slot += 1;
      }
    }

    // --- 2. Populate Inspector MacLeod + 10 Patrolling Bobbies ---
    const bobbyRoutes: readonly { kind: 'bobby' | 'macleod'; pts: readonly Vec2[] }[] = [
      // Inspector MacLeod patrolling Parliament Square & Meridian Avenue cordon
      {
        kind: 'macleod',
        pts: [
          { x: 196, z: 120 },
          { x: 196, z: 190 },
          { x: 145, z: 195 },
          { x: 100, z: 150 },
        ],
      },
      // Parliament Square Bobbies (3)
      {
        kind: 'bobby',
        pts: [
          { x: 185, z: 112 },
          { x: 185, z: 175 },
          { x: 125, z: 175 },
          { x: 125, z: 112 },
        ],
      },
      {
        kind: 'bobby',
        pts: [
          { x: 200, z: 198 },
          { x: 95, z: 198 },
          { x: 95, z: 115 },
          { x: 200, z: 115 },
        ],
      },
      {
        kind: 'bobby',
        pts: [
          { x: 100, z: 190 },
          { x: 100, z: 100 },
          { x: 200, z: 100 },
        ],
      },
      // Market Square Bobbies (2)
      {
        kind: 'bobby',
        pts: [
          { x: 108, z: -12 },
          { x: 188, z: -12 },
          { x: 188, z: -86 },
          { x: 108, z: -86 },
        ],
      },
      {
        kind: 'bobby',
        pts: [
          { x: 200, z: -90 },
          { x: 200, z: 60 },
          { x: 105, z: 60 },
          { x: 105, z: -90 },
        ],
      },
      // Princes Parade Bobbies (2)
      {
        kind: 'bobby',
        pts: [
          { x: -190, z: -200 },
          { x: -30, z: -200 },
          { x: -30, z: -102 },
          { x: -190, z: -102 },
        ],
      },
      {
        kind: 'bobby',
        pts: [
          { x: -100, z: -205 },
          { x: -100, z: -105 },
          { x: -195, z: -105 },
        ],
      },
      // Fleet Press Quarter Bobby (1)
      {
        kind: 'bobby',
        pts: [
          { x: 96, z: -200 },
          { x: 200, z: -200 },
          { x: 200, z: -105 },
          { x: 96, z: -105 },
        ],
      },
      // WSPU HQ Bobby (1)
      {
        kind: 'bobby',
        pts: [
          { x: -200, z: -90 },
          { x: -200, z: 80 },
          { x: -100, z: 80 },
          { x: -100, z: -90 },
        ],
      },
      // Royal Mile Bobby (1)
      {
        kind: 'bobby',
        pts: [
          { x: -10, z: 110 },
          { x: -10, z: 200 },
          { x: -120, z: 200 },
          { x: -120, z: 110 },
        ],
      },
    ];

    for (let i = 0; i < bobbyRoutes.length; i += 1) {
      const def = bobbyRoutes[i];
      const safeStart = findNearestSafePoint(def.pts[0].x, def.pts[0].z, 0.8, 0);
      const safeWaypoints = def.pts.map((p) => findNearestSafePoint(p.x, p.z, 0.8, 0));

      const bobby: BobbyAgent = {
        slotIndex: slot,
        kind: def.kind,
        waypoints: safeWaypoints,
        waypointIndex: safeWaypoints.length > 1 ? 1 : 0,
        x: safeStart.x,
        z: safeStart.z,
        heading: 0,
        walkPhase: rand() * Math.PI * 2,
        alerted: false,
        memoryTimer: 0,
        lastSeenX: safeStart.x,
        lastSeenZ: safeStart.z,
      };
      this.bobbies.push(bobby);

      const coatHex = def.kind === 'macleod' ? 0x0f1d3a : 0x182848;
      const helmetHex = def.kind === 'macleod' ? 0xc59b32 : 0x14223c;
      this.applyHumanoidColors(slot, coatHex, SKIN_TONES[i % SKIN_TONES.length], helmetHex, 0xffffff);
      slot += 1;
    }

    // --- 3. Pre-allocate 36 Grand Marchers (hidden until startGrandMarch) ---
    let nextBanner = 0;
    for (let i = 0; i < MAX_MARCHERS; i += 1) {
      const coatColor = CITIZEN_COAT_COLORS[(i * 3) % CITIZEN_COAT_COLORS.length];
      const hatColor = CITIZEN_HAT_COLORS[(i * 2) % CITIZEN_HAT_COLORS.length];
      const skinColor = SKIN_TONES[i % SKIN_TONES.length];

      // Give 10 marchers waving "VOTES FOR WOMEN" banners (front rows + alternating flanks)
      let bannerIndex = -1;
      if (nextBanner < BANNER_BEARER_COUNT && (i < 4 || i % 4 === 0 || i % 4 === 3)) {
        bannerIndex = nextBanner;
        nextBanner += 1;
      }

      this.marchers.push({
        slotIndex: slot,
        bannerIndex,
        x: layout.playerStart.x,
        z: layout.playerStart.z,
        heading: 0,
        walkPhase: (i % 4) * 0.4,
        coatColor,
        hatColor,
        skinColor,
      });

      this.applyHumanoidColors(slot, coatColor, skinColor, hatColor, 0xffffff);
      this.hideHumanoidSlot(slot);
      slot += 1;
    }

    for (let b = 0; b < BANNER_BEARER_COUNT; b += 1) {
      this.bannerPoleInst.setMatrixAt(b, ZERO_MATRIX);
      this.bannerClothInst.setMatrixAt(b, ZERO_MATRIX);
    }

    // --- 4. Pre-allocate 2 Black Maria Police Vans ---
    for (let i = 0; i < BLACK_MARIA_COUNT; i += 1) {
      const startT = i * 0.5;
      const sample = sampleClosedSpline(BLACK_MARIA_LOOP, startT);
      this.blackMarias.push({
        index: i,
        splineT: startT,
        x: sample.x,
        z: sample.z,
        heading: sample.heading,
        speed: 14.5,
      });
    }

    this.flushInstanceBuffers();
  }

  rallyNearbyCitizens(pos: Vec2, radius: number, maxCount: number): number {
    if (maxCount <= 0 || radius <= 0) return 0;

    const rSq = radius * radius;
    this.rallyCandidates.length = 0;

    for (let i = 0; i < this.citizens.length; i += 1) {
      const c = this.citizens[i];
      if (c.rallied) continue; // Strict anti-farming: never re-rally already converted citizens
      const dx = c.x - pos.x;
      const dz = c.z - pos.z;
      const dSq = dx * dx + dz * dz;
      if (dSq <= rSq) {
        this.rallyCandidates.push({ citizen: c, distSq: dSq });
      }
    }

    if (this.rallyCandidates.length === 0) return 0;

    // Sort closest unrallied citizens first
    this.rallyCandidates.sort((a, b) => a.distSq - b.distSq);

    const convertCount = Math.min(maxCount, this.rallyCandidates.length);
    for (let i = 0; i < convertCount; i += 1) {
      const c = this.rallyCandidates[i].citizen;
      c.rallied = true;
      c.cheerTimer = 3.6;
      // v2.2: newly won-over citizens trail behind the player for a while (max 6 at once)
      if (!this.marchActive && this.countFollowers() < MAX_FOLLOWERS) {
        c.followTimer = FOLLOW_DURATION_SEC;
        c.followSlot = this.followerCount % MAX_FOLLOWERS;
        this.followerCount += 1;
      }
      const idx = this.citizens.indexOf(c);
      if (idx >= 0 && this.recentRallies.length < 16) this.recentRallies.push(idx);
      // Ensure bright Purple-White-Green suffrage sash is crisp
      this.scratchColor.setHex(0xffffff);
      this.sashInst.setColorAt(c.slotIndex, this.scratchColor);
    }

    if (this.sashInst.instanceColor) {
      this.sashInst.instanceColor.needsUpdate = true;
    }

    // During Mission 6 Grand March, rallying onlookers grows the visible procession up to cap
    if (this.marchActive) {
      this.activeMarcherCount = Math.min(MAX_MARCHERS, this.activeMarcherCount + convertCount);
    }

    return convertCount;
  }

  /** Indices of citizens won over since last call (drained). */
  consumeRecentRallies(out: number[]): number[] {
    out.length = 0;
    for (let i = 0; i < this.recentRallies.length; i += 1) out.push(this.recentRallies[i]);
    this.recentRallies.length = 0;
    return out;
  }

  /** World position of a citizen's head (for speech bubbles). Returns false if unknown. */
  getCitizenHeadPos(index: number, out: { x: number; y: number; z: number }): boolean {
    const c = this.citizens[index];
    if (!c) return false;
    out.x = c.x;
    out.y = 2.25;
    out.z = c.z;
    return true;
  }

  private countFollowers(): number {
    let n = 0;
    for (let i = 0; i < this.citizens.length; i += 1) {
      if (this.citizens[i].followTimer > 0) n += 1;
    }
    return n;
  }

  startGrandMarch(startPos: Vec2, initialCount: number): void {
    this.marchActive = true;
    this.activeMarcherCount = clamp(Math.max(32, Math.floor(initialCount)), 32, MAX_MARCHERS);
    this.bannerPoleInst.visible = true;
    this.bannerClothInst.visible = true;

    const safeStartX = Number.isFinite(startPos.x)
      ? clamp(startPos.x, -WORLD_PLAYABLE_LIMIT, WORLD_PLAYABLE_LIMIT)
      : this.layout.playerStart.x;
    const safeStartZ = Number.isFinite(startPos.z)
      ? clamp(startPos.z, -WORLD_PLAYABLE_LIMIT, WORLD_PLAYABLE_LIMIT)
      : this.layout.playerStart.z;

    // Pre-populate breadcrumb ring buffer trailing south-west cleanly behind startPos
    const initialHeading = 0; // Facing along march start
    this.pathHead = PATH_HISTORY_CAPACITY - 1;
    this.pathLength = PATH_HISTORY_CAPACITY;
    for (let i = 0; i < PATH_HISTORY_CAPACITY; i += 1) {
      const stepsBack = PATH_HISTORY_CAPACITY - 1 - i;
      const sample = this.pathHistory[i];
      sample.x = clamp(
        safeStartX - Math.sin(initialHeading) * stepsBack * BREADCRUMB_SPACING,
        -WORLD_PLAYABLE_LIMIT,
        WORLD_PLAYABLE_LIMIT,
      );
      sample.z = clamp(
        safeStartZ - Math.cos(initialHeading) * stepsBack * BREADCRUMB_SPACING,
        -WORLD_PLAYABLE_LIMIT,
        WORLD_PLAYABLE_LIMIT,
      );
      sample.heading = initialHeading;
    }

    // Immediately place all active marchers into crisp 4-abreast rows behind startPos
    for (let i = 0; i < MAX_MARCHERS; i += 1) {
      const m = this.marchers[i];
      if (i < this.activeMarcherCount) {
        const col = i % 4;
        const row = Math.floor(i / 4);
        const crumb = this.getBreadcrumbStepsBack((row + 1) * 3);
        const rx = -Math.cos(crumb.heading);
        const rz = Math.sin(crumb.heading);
        const lat = (col - 1.5) * 1.45;
        const safe = findNearestSafePoint(crumb.x + rx * lat, crumb.z + rz * lat, 0.45, 0);
        m.x = safe.x;
        m.z = safe.z;
        m.heading = crumb.heading;
      } else {
        this.hideHumanoidSlot(m.slotIndex);
      }
    }
    this.syncAllInstances();
  }

  stopGrandMarch(): void {
    if (!this.marchActive) return;
    this.marchActive = false;
    this.activeMarcherCount = 0;
    this.bannerPoleInst.visible = false;
    this.bannerClothInst.visible = false;

    for (let i = 0; i < this.marchers.length; i += 1) {
      this.hideHumanoidSlot(this.marchers[i].slotIndex);
    }
    for (let b = 0; b < BANNER_BEARER_COUNT; b += 1) {
      this.bannerPoleInst.setMatrixAt(b, ZERO_MATRIX);
      this.bannerClothInst.setMatrixAt(b, ZERO_MATRIX);
    }
    this.flushInstanceBuffers();
  }

  resetBobbiesAfterBail(): void {
    for (let i = 0; i < this.bobbies.length; i += 1) {
      const b = this.bobbies[i];
      const home = b.waypoints[0];
      b.x = home.x;
      b.z = home.z;
      b.waypointIndex = b.waypoints.length > 1 ? 1 : 0;
      b.alerted = false;
      b.memoryTimer = 0;
      b.lastSeenX = home.x;
      b.lastSeenZ = home.z;
    }

    this.whistleCooldown = 0;
    this.setBlackMariaVisibility(false);
    this.syncAllInstances();
  }

  resetCitizens(): void {
    for (let i = 0; i < this.citizens.length; i += 1) {
      this.citizens[i].rallied = false;
      this.citizens[i].cheerTimer = 0;
      this.citizens[i].startleTimer = 0;
      this.citizens[i].followTimer = 0;
    }
    this.followerCount = 0;
    this.recentRallies.length = 0;
    this.syncAllInstances();
  }

  /**
   * Respectful Historical Traffic Safety:
   * - Citizens briskly sidestep approaching cars well in advance (zero squashing!).
   * - If a fast-moving vehicle still brushes close, the citizen leaps nimbly onto the
   *   pavement with an indignantly raised arm and returns { collided: true } so the game
   *   emergency-brakes the car and applies a Public Support / Constable Alert reminder.
   */
  checkVehicleCitizenCollisions(
    vehPos: Vec2,
    vehHeading: number,
    vehSpeed: number,
    vehRadius: number,
  ): { collided: boolean; citizenPos: Vec2 | null } {
    const absSpeed = Math.abs(vehSpeed);
    if (absSpeed < 2.2) {
      return { collided: false, citizenPos: null };
    }

    const fx = Math.sin(vehHeading);
    const fz = Math.cos(vehHeading);
    const rx = -Math.cos(vehHeading);
    const rz = Math.sin(vehHeading);
    const warnDist = 5.6;
    const hitDist = vehRadius + 1.15;

    let collided = false;
    let hitPos: Vec2 | null = null;

    for (let i = 0; i < this.citizens.length; i += 1) {
      const c = this.citizens[i];
      const dx = c.x - vehPos.x;
      const dz = c.z - vehPos.z;
      const distSq = dx * dx + dz * dz;
      if (distSq > warnDist * warnDist) continue;

      const dist = Math.sqrt(Math.max(distSq, 1e-6));
      const sideSign = dx * rx + dz * rz >= 0 ? 1 : -1;

      if (dist <= hitDist) {
        // Nimble Edwardian leap sideways clear onto the pavement — zero injury!
        const leapX = c.x + rx * sideSign * 2.6 + (dx / dist) * 0.9;
        const leapZ = c.z + rz * sideSign * 2.6 + (dz / dist) * 0.9;
        const safe = resolveCircleAABB(c.x, c.z, leapX, leapZ, 0.5, 0);
        c.x = safe.x;
        c.z = safe.z;
        c.heading = Math.atan2(vehPos.x - c.x, vehPos.z - c.z);
        c.startleTimer = 1.65;
        c.waitTimer = 1.8;
        if (!collided) {
          collided = true;
          hitPos = { x: c.x, z: c.z };
        }
      } else if (dx * fx + dz * fz > 0.2) {
        // Preventive brisk sidestep away from approaching bonnet
        const sidestepX = c.x + rx * sideSign * 0.22;
        const sidestepZ = c.z + rz * sideSign * 0.22;
        const safe = resolveCircleAABB(c.x, c.z, sidestepX, sidestepZ, 0.45, 0);
        c.x = safe.x;
        c.z = safe.z;
        c.heading = Math.atan2(rx * sideSign, rz * sideSign);
      }
    }

    return { collided, citizenPos: hitPos };
  }

  gatherCrowdAround(pos: Vec2, searchRadius: number, maxCount: number): void {
    const r2 = searchRadius * searchRadius;
    let gathered = 0;
    for (let i = 0; i < this.citizens.length && gathered < maxCount; i += 1) {
      const c = this.citizens[i];
      const dx = c.x - pos.x;
      const dz = c.z - pos.z;
      if (dx * dx + dz * dz <= r2) {
        const angle = (gathered / Math.max(1, maxCount)) * Math.PI * 2;
        const ringR = 3.2 + (gathered % 3) * 1.4;
        const safe = findNearestSafePoint(
          pos.x + Math.cos(angle) * ringR,
          pos.z + Math.sin(angle) * ringR,
          0.7,
          0,
        );
        c.targetX = safe.x;
        c.targetZ = safe.z;
        c.waitTimer = 0;
        gathered += 1;
      }
    }
  }

  getMinimapBlips(): readonly MinimapNpcBlip[] {
    this.activeBlips.length = 0;
    let poolIdx = 0;

    // 1. Bobbies & Inspector MacLeod
    for (let i = 0; i < this.bobbies.length && poolIdx < this.blipPool.length; i += 1) {
      const b = this.bobbies[i];
      const blip = this.blipPool[poolIdx];
      blip.x = b.x;
      blip.z = b.z;
      blip.kind = b.kind;
      blip.alerted = b.alerted;
      this.activeBlips.push(blip);
      poolIdx += 1;
    }

    // 2. 4★–5★ Black Maria Vans (only when active)
    if (this.blackMariaVisible) {
      for (let i = 0; i < this.blackMarias.length && poolIdx < this.blipPool.length; i += 1) {
        const bm = this.blackMarias[i];
        const blip = this.blipPool[poolIdx];
        blip.x = bm.x;
        blip.z = bm.z;
        blip.kind = 'black_maria';
        blip.alerted = true;
        this.activeBlips.push(blip);
        poolIdx += 1;
      }
    }

    // 3. Representative Grand March blips (every 4th marcher -> clean column trail on radar)
    if (this.marchActive) {
      for (
        let i = 0;
        i < this.activeMarcherCount && poolIdx < this.blipPool.length;
        i += 4
      ) {
        const m = this.marchers[i];
        const blip = this.blipPool[poolIdx];
        blip.x = m.x;
        blip.z = m.z;
        blip.kind = 'marcher';
        blip.alerted = false;
        this.activeBlips.push(blip);
        poolIdx += 1;
      }
    }

    return this.activeBlips;
  }

  update(
    dt: number,
    playerPos: Vec2,
    playerHeading: number,
    alertStars: AlertStars,
    noArrestMode: boolean,
    inSafeHouse: boolean,
  ): NpcUpdateResult {
    const safeDt = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.05) : 0;
    this.elapsedTime += safeDt;
    if (this.whistleCooldown > 0) {
      this.whistleCooldown = Math.max(0, this.whistleCooldown - safeDt);
    }

    this.updateResult.bobbyHasLOS = false;
    this.updateResult.caughtPlayer = false;
    this.updateResult.nearbyUnralliedCitizens = 0;
    this.updateResult.whistleBlown = false;

    const px = Number.isFinite(playerPos.x) ? playerPos.x : 0;
    const pz = Number.isFinite(playerPos.z) ? playerPos.z : 0;
    const pHeading = Number.isFinite(playerHeading) ? playerHeading : 0;

    // 1. Update 50 Edwardian Citizens (polite non-violent stepping aside + cheer bounce)
    this.playerHeadingForFollowers = pHeading;
    this.updateCitizens(safeDt, px, pz);

    // 2. Update 11 Bobbies & Inspector MacLeod (vision cones, building-occluded LOS, pursuit)
    this.updateBobbies(safeDt, px, pz, alertStars, noArrestMode, inSafeHouse);

    // 3. Update 4★-5★ Black Maria Police Vans
    this.updateBlackMarias(safeDt, px, pz, alertStars, noArrestMode, inSafeHouse);

    // 4. Update Mission 6 Grand March 4-Abreast Breadcrumb Formation
    if (this.marchActive) {
      this.updateGrandMarch(safeDt, px, pz, pHeading);
    }

    // 5. Commit all transforms to InstancedMesh buffers
    this.syncAllInstances();
    return this.updateResult;
  }

  private updateCitizens(dt: number, px: number, pz: number): void {
    const nearbyRadiusSq = NEARBY_CITIZEN_RADIUS * NEARBY_CITIZEN_RADIUS;
    const politeRadiusSq = 2.8 * 2.8;

    for (let i = 0; i < this.citizens.length; i += 1) {
      const c = this.citizens[i];
      const dxP = c.x - px;
      const dzP = c.z - pz;
      const distPlayerSq = dxP * dxP + dzP * dzP;

      if (!c.rallied && distPlayerSq <= nearbyRadiusSq) {
        this.updateResult.nearbyUnralliedCitizens += 1;
      }

      // Skip AABB & stroll math for citizens far beyond fog visibility (keeps 140 citizens silky-fast on Chromebooks!)
      if (distPlayerSq > 165 * 165) {
        continue;
      }

      if (c.startleTimer > 0) {
        c.startleTimer = Math.max(0, c.startleTimer - dt);
        c.heading = Math.atan2(px - c.x, pz - c.z);
        continue;
      }

      if (c.cheerTimer > 0) {
        c.cheerTimer = Math.max(0, c.cheerTimer - dt);
        // Face player and cheer proudly
        c.heading = Math.atan2(px - c.x, pz - c.z);
        continue;
      }

      if (dt <= 0) continue;

      // v2.2 Followers: trail in a loose fan behind the player, then settle where they end up
      if (c.followTimer > 0) {
        c.followTimer = Math.max(0, c.followTimer - dt);
        if (c.followTimer === 0 || this.marchActive || distPlayerSq > 60 * 60) {
          c.followTimer = 0;
          c.homeX = c.x;
          c.homeZ = c.z;
          c.targetX = c.x;
          c.targetZ = c.z;
          c.waitTimer = 1.5;
          continue;
        }
        const h = this.playerHeadingForFollowers;
        const row = Math.floor(c.followSlot / 3);
        const col = (c.followSlot % 3) - 1;
        const back = 3.4 + row * 1.6;
        const side = col * 1.5;
        const tx = px - Math.sin(h) * back - Math.cos(h) * side;
        const tz = pz - Math.cos(h) * back + Math.sin(h) * side;
        const fx = tx - c.x;
        const fz = tz - c.z;
        const fd = Math.hypot(fx, fz);
        if (fd > 0.6) {
          const spd = Math.min(8.5, 2.2 + fd * 1.4);
          const resolved = resolveCircleAABB(
            c.x,
            c.z,
            c.x + (fx / fd) * spd * dt,
            c.z + (fz / fd) * spd * dt,
            0.45,
            0,
          );
          c.x = resolved.x;
          c.z = resolved.z;
          c.heading += wrapAngleDiff(Math.atan2(fx, fz), c.heading) * Math.min(1, dt * 8);
          c.walkPhase += dt * spd * 2.2;
        } else {
          c.heading += wrapAngleDiff(Math.atan2(-dxP, -dzP), c.heading) * Math.min(1, dt * 4);
        }
        continue;
      }

      // Strict Non-Violence: citizens politely step aside from player & vehicles
      if (distPlayerSq < politeRadiusSq && distPlayerSq > 1e-4) {
        const dist = Math.sqrt(distPlayerSq);
        const pushSpeed = 3.2;
        const stepX = c.x + (dxP / dist) * pushSpeed * dt;
        const stepZ = c.z + (dzP / dist) * pushSpeed * dt;
        const resolved = resolveCircleAABB(c.x, c.z, stepX, stepZ, 0.45, 0);
        c.x = resolved.x;
        c.z = resolved.z;
        c.heading = Math.atan2(dxP, dzP);
        c.walkPhase += dt * 7.5;
        continue;
      }

      if (c.waitTimer > 0) {
        c.waitTimer -= dt;
        if (c.waitTimer <= 0) {
          // Pick a nearby pavement/square wander target around district anchor
          const pseudoAngle = (this.elapsedTime * 1.7 + i * 2.39996) % (Math.PI * 2);
          const wanderDist = 10 + ((i * 7) % 24);
          c.targetX = clamp(
            c.homeX + Math.cos(pseudoAngle) * wanderDist,
            -WORLD_PLAYABLE_LIMIT + 4,
            WORLD_PLAYABLE_LIMIT - 4,
          );
          c.targetZ = clamp(
            c.homeZ + Math.sin(pseudoAngle) * wanderDist,
            -WORLD_PLAYABLE_LIMIT + 4,
            WORLD_PLAYABLE_LIMIT - 4,
          );
        }
        continue;
      }

      const toX = c.targetX - c.x;
      const toZ = c.targetZ - c.z;
      const toDist = Math.hypot(toX, toZ);
      if (toDist < 1.2) {
        c.waitTimer = 1.4 + (i % 3) * 0.7;
        continue;
      }

      const dirX = toX / toDist;
      const dirZ = toZ / toDist;
      const nextX = c.x + dirX * c.speed * dt;
      const nextZ = c.z + dirZ * c.speed * dt;
      const resolved = resolveCircleAABB(c.x, c.z, nextX, nextZ, 0.45, 0);
      c.x = resolved.x;
      c.z = resolved.z;

      if (resolved.collided) {
        // Pick a fresh clear stroll target on next tick
        c.waitTimer = 0.6;
      }

      const desiredH = Math.atan2(dirX, dirZ);
      c.heading += wrapAngleDiff(desiredH, c.heading) * Math.min(1, dt * 7);
      c.walkPhase += dt * c.speed * 2.2;
    }
  }

  private updateBobbies(
    dt: number,
    px: number,
    pz: number,
    alertStars: AlertStars,
    noArrestMode: boolean,
    inSafeHouse: boolean,
  ): void {
    const canChase = alertStars >= 1 && !inSafeHouse;
    const visionRange =
      alertStars >= 4 ? 38 : alertStars === 3 ? 32 : 26;
    const visionCosThreshold = Math.cos((65 * Math.PI) / 180);
    const closeSenseRange = 7.5;
    const chaseSpeed =
      alertStars === 1
        ? 5.5
        : alertStars === 2
          ? 6.4
          : alertStars === 3
            ? 7.4
            : alertStars === 4
              ? 8.2
              : 8.8;
    const patrolSpeed = 2.6;
    const buildings = this.layout.buildings;

    for (let i = 0; i < this.bobbies.length; i += 1) {
      const b = this.bobbies[i];
      const dxP = px - b.x;
      const dzP = pz - b.z;
      const distP = Math.hypot(dxP, dzP);

      let seesPlayer = false;
      if (canChase && distP <= visionRange) {
        const fx = Math.sin(b.heading);
        const fz = Math.cos(b.heading);
        const dot = distP > 1e-4 ? (dxP * fx + dzP * fz) / distP : 1;
        const inCone = b.alerted || distP <= closeSenseRange || dot >= visionCosThreshold;

        if (inCone && hasLineOfSight(b.x, b.z, px, pz, buildings)) {
          seesPlayer = true;
          this.updateResult.bobbyHasLOS = true;
          b.lastSeenX = px;
          b.lastSeenZ = pz;
          b.memoryTimer = 4.2;

          if (!b.alerted) {
            b.alerted = true;
            if (this.whistleCooldown <= 0) {
              this.updateResult.whistleBlown = true;
              this.whistleCooldown = WHISTLE_COOLDOWN_SEC;
            }
          }
        }
      }

      if (!canChase) {
        b.alerted = false;
        b.memoryTimer = 0;
      } else if (!seesPlayer && b.alerted) {
        b.memoryTimer = Math.max(0, b.memoryTimer - dt);
        if (b.memoryTimer <= 0) {
          b.alerted = false;
        }
      }

      // Non-violent catch check (strictly disabled in Explorer / noArrestMode or Safe House)
      if (canChase && !noArrestMode && distP <= BOBBY_CATCH_RADIUS) {
        this.updateResult.caughtPlayer = true;
      }

      if (dt <= 0) continue;

      // Determine steering target: chase player (or last-seen pos) vs. calm patrol loop
      let targetX: number;
      let targetZ: number;
      let moveSpeed: number;

      if (canChase && b.alerted) {
        targetX = seesPlayer ? px : b.lastSeenX;
        targetZ = seesPlayer ? pz : b.lastSeenZ;
        moveSpeed = b.kind === 'macleod' ? chaseSpeed + 0.45 : chaseSpeed;
      } else {
        const wp = b.waypoints[b.waypointIndex];
        targetX = wp.x;
        targetZ = wp.z;
        moveSpeed = patrolSpeed;

        if (Math.hypot(targetX - b.x, targetZ - b.z) < 1.5) {
          b.waypointIndex = (b.waypointIndex + 1) % b.waypoints.length;
        }
      }

      const toX = targetX - b.x;
      const toZ = targetZ - b.z;
      const toDist = Math.hypot(toX, toZ);
      if (toDist > 0.2) {
        const dirX = toX / toDist;
        const dirZ = toZ / toDist;
        const stepDist = Math.min(toDist, moveSpeed * dt);
        const resolved = resolveCircleAABB(
          b.x,
          b.z,
          b.x + dirX * stepDist,
          b.z + dirZ * stepDist,
          0.5,
          alertStars,
        );
        b.x = resolved.x;
        b.z = resolved.z;

        const desiredH = Math.atan2(dirX, dirZ);
        b.heading += wrapAngleDiff(desiredH, b.heading) * Math.min(1, dt * 10);
        b.walkPhase += dt * moveSpeed * 1.9;
      }
    }
  }

  private updateBlackMarias(
    dt: number,
    px: number,
    pz: number,
    alertStars: AlertStars,
    noArrestMode: boolean,
    inSafeHouse: boolean,
  ): void {
    const shouldShow = alertStars >= 4;
    if (shouldShow !== this.blackMariaVisible) {
      this.setBlackMariaVisibility(shouldShow);
    }
    if (!shouldShow) return;

    const loopLen = 800; // Perimeter of 200x200 boulevard circuit
    const buildings = this.layout.buildings;

    for (let i = 0; i < this.blackMarias.length; i += 1) {
      const bm = this.blackMarias[i];
      if (dt > 0) {
        bm.splineT = (bm.splineT + (bm.speed * dt) / loopLen) % 1;
        const sample = sampleClosedSpline(BLACK_MARIA_LOOP, bm.splineT);
        bm.x = sample.x;
        bm.z = sample.z;
        bm.heading = sample.heading;
      }

      if (!inSafeHouse) {
        const distP = Math.hypot(px - bm.x, pz - bm.z);
        if (distP <= 32 && hasLineOfSight(bm.x, bm.z, px, pz, buildings)) {
          this.updateResult.bobbyHasLOS = true;
        }
        if (!noArrestMode && distP <= BLACK_MARIA_CATCH_RADIUS) {
          this.updateResult.caughtPlayer = true;
        }
      }
    }
  }

  private updateGrandMarch(dt: number, px: number, pz: number, playerHeading: number): void {
    // Push player position into breadcrumb ring buffer when moved >= BREADCRUMB_SPACING
    const latest = this.pathHistory[this.pathHead];
    const movedFromHead = Math.hypot(px - latest.x, pz - latest.z);
    if (movedFromHead >= BREADCRUMB_SPACING) {
      this.pathHead = (this.pathHead + 1) % PATH_HISTORY_CAPACITY;
      const slot = this.pathHistory[this.pathHead];
      slot.x = px;
      slot.z = pz;
      slot.heading =
        movedFromHead > 0.1 ? Math.atan2(px - latest.x, pz - latest.z) : playerHeading;
      if (this.pathLength < PATH_HISTORY_CAPACITY) {
        this.pathLength += 1;
      }
    }

    const followAlpha = dt > 0 ? 1 - Math.exp(-6.5 * dt) : 1;

    // Position 32-36 marchers in crisp 4-abreast rows behind player trail (zero player snagging!)
    for (let i = 0; i < this.activeMarcherCount; i += 1) {
      const m = this.marchers[i];
      const col = i % 4;
      const row = Math.floor(i / 4);
      const trailSteps = (row + 1) * 3;
      const crumb = this.getBreadcrumbStepsBack(trailSteps);

      // Perpendicular right vector of breadcrumb heading
      const rx = -Math.cos(crumb.heading);
      const rz = Math.sin(crumb.heading);
      const lateralOffset = (col - 1.5) * 1.45;

      const targetX = clamp(
        crumb.x + rx * lateralOffset,
        -WORLD_PLAYABLE_LIMIT,
        WORLD_PLAYABLE_LIMIT,
      );
      const targetZ = clamp(
        crumb.z + rz * lateralOffset,
        -WORLD_PLAYABLE_LIMIT,
        WORLD_PLAYABLE_LIMIT,
      );

      const prevX = m.x;
      const prevZ = m.z;
      const nextX = prevX + (targetX - prevX) * followAlpha;
      const nextZ = prevZ + (targetZ - prevZ) * followAlpha;
      const stepDist = Math.hypot(nextX - prevX, nextZ - prevZ);

      // Light wall sliding so wing marchers stay out of solid buildings without blocking player
      const resolved = resolveCircleAABB(prevX, prevZ, nextX, nextZ, 0.4, 0);
      m.x = resolved.x;
      m.z = resolved.z;

      const moveDx = resolved.x - prevX;
      const moveDz = resolved.z - prevZ;
      const desiredH =
        stepDist > 0.03
          ? Math.atan2(
              moveDx + Math.sin(crumb.heading) * 0.25,
              moveDz + Math.cos(crumb.heading) * 0.25,
            )
          : crumb.heading;
      m.heading += wrapAngleDiff(desiredH, m.heading) * Math.min(1, dt * 8 + 0.05);

      // Lively synchronized marching cadence
      const marchCadence = stepDist > 0.02 ? 8.5 : 3.2;
      m.walkPhase += dt * marchCadence;
    }
  }

  private getBreadcrumbStepsBack(stepsBack: number): BreadcrumbSample {
    const clampedSteps = Math.min(stepsBack, Math.max(0, this.pathLength - 1));
    const idx =
      (this.pathHead - clampedSteps + PATH_HISTORY_CAPACITY) % PATH_HISTORY_CAPACITY;
    return this.pathHistory[idx];
  }

  private setBlackMariaVisibility(visible: boolean): void {
    this.blackMariaVisible = visible;
    this.blackMariaBodyInst.visible = visible;
    this.blackMariaTrimInst.visible = visible && !this.blackMariaSculpted;
  }

  private applyHumanoidColors(
    slot: number,
    coatHex: number,
    skinHex: number,
    hatHex: number,
    sashHex: number,
  ): void {
    this.scratchColor.setHex(coatHex);
    this.torsoInst.setColorAt(slot, this.scratchColor);
    this.armsInst.setColorAt(slot * 2, this.scratchColor);
    this.armsInst.setColorAt(slot * 2 + 1, this.scratchColor);

    this.scratchColor.setHex(skinHex);
    this.headInst.setColorAt(slot, this.scratchColor);

    this.scratchColor.setHex(hatHex);
    this.hatInst.setColorAt(slot, this.scratchColor);

    this.scratchColor.setHex(sashHex);
    this.sashInst.setColorAt(slot, this.scratchColor);
  }

  private hideHumanoidSlot(slot: number): void {
    this.shadowInst.setMatrixAt(slot, ZERO_MATRIX);
    this.legsInst.setMatrixAt(slot * 2, ZERO_MATRIX);
    this.legsInst.setMatrixAt(slot * 2 + 1, ZERO_MATRIX);
    this.torsoInst.setMatrixAt(slot, ZERO_MATRIX);
    this.armsInst.setMatrixAt(slot * 2, ZERO_MATRIX);
    this.armsInst.setMatrixAt(slot * 2 + 1, ZERO_MATRIX);
    this.headInst.setMatrixAt(slot, ZERO_MATRIX);
    this.hatInst.setMatrixAt(slot, ZERO_MATRIX);
    this.sashInst.setMatrixAt(slot, ZERO_MATRIX);
  }

  private writeHumanoidPose(
    slot: number,
    x: number,
    z: number,
    heading: number,
    walkPhase: number,
    bobY: number,
    showSash: boolean,
    isCheering: boolean,
    hatScaleY: number,
    hatScaleR: number,
    heightScale: number,
    holdingBanner: boolean,
  ): void {
    const dummy = this.dummy;
    const sinH = Math.sin(heading);
    const cosH = Math.cos(heading);
    const swing = Math.sin(walkPhase) * 0.48;

    dummy.rotation.order = 'YXZ';

    // Contact shadow
    dummy.position.set(x, 0.03, z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    this.shadowInst.setMatrixAt(slot, dummy.matrix);

    // Legs (2 instances)
    const legOffset = 0.11;
    dummy.position.set(x + cosH * legOffset, 0.31 * heightScale + bobY * 0.3, z - sinH * legOffset);
    dummy.rotation.set(swing, heading, 0);
    dummy.scale.set(1, heightScale, 1);
    dummy.updateMatrix();
    this.legsInst.setMatrixAt(slot * 2, dummy.matrix);

    dummy.position.set(x - cosH * legOffset, 0.31 * heightScale + bobY * 0.3, z + sinH * legOffset);
    dummy.rotation.set(-swing, heading, 0);
    dummy.scale.set(1, heightScale, 1);
    dummy.updateMatrix();
    this.legsInst.setMatrixAt(slot * 2 + 1, dummy.matrix);

    // Torso
    dummy.position.set(x, 0.96 * heightScale + bobY, z);
    dummy.rotation.set(0, heading, 0);
    dummy.scale.set(1, heightScale, 1);
    dummy.updateMatrix();
    this.torsoInst.setMatrixAt(slot, dummy.matrix);

    // Arms (2 instances)
    const armOffset = 0.28;
    const leftArmPitch = isCheering ? -2.6 + Math.sin(this.elapsedTime * 11 + slot) * 0.22 : -swing * 0.85;
    const rightArmPitch = holdingBanner
      ? -1.45
      : isCheering
        ? -2.6 - Math.sin(this.elapsedTime * 11 + slot) * 0.22
        : swing * 0.85;

    dummy.position.set(
      x + cosH * armOffset,
      1.02 * heightScale + bobY + (isCheering ? 0.22 : 0),
      z - sinH * armOffset,
    );
    dummy.rotation.set(leftArmPitch, heading, 0);
    dummy.scale.set(1, heightScale, 1);
    dummy.updateMatrix();
    this.armsInst.setMatrixAt(slot * 2, dummy.matrix);

    dummy.position.set(
      x - cosH * armOffset,
      1.02 * heightScale + bobY + (isCheering || holdingBanner ? 0.2 : 0),
      z + sinH * armOffset,
    );
    dummy.rotation.set(rightArmPitch, heading, 0);
    dummy.scale.set(1, heightScale, 1);
    dummy.updateMatrix();
    this.armsInst.setMatrixAt(slot * 2 + 1, dummy.matrix);

    // Head
    dummy.position.set(x, 1.44 * heightScale + bobY, z);
    dummy.rotation.set(0, heading, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    this.headInst.setMatrixAt(slot, dummy.matrix);

    // Hat / Edwardian Bobby Helmet
    dummy.position.set(x, (1.58 + 0.08 * hatScaleY) * heightScale + bobY, z);
    dummy.rotation.set(0, heading, 0);
    dummy.scale.set(hatScaleR, hatScaleY, hatScaleR);
    dummy.updateMatrix();
    this.hatInst.setMatrixAt(slot, dummy.matrix);

    // Bright Purple-White-Green Suffrage Sash (or MacLeod brass badge)
    if (showSash) {
      dummy.position.set(x, 0.99 * heightScale + bobY, z);
      dummy.rotation.set(0, heading, -0.58);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      this.sashInst.setMatrixAt(slot, dummy.matrix);
    } else {
      this.sashInst.setMatrixAt(slot, ZERO_MATRIX);
    }
  }

  private syncAllInstances(): void {
    // 1. Citizens
    for (let i = 0; i < this.citizens.length; i += 1) {
      const c = this.citizens[i];
      const startled = c.startleTimer > 0;
      const cheering = c.cheerTimer > 0;
      const bob = startled
        ? Math.sin(Math.min(1, c.startleTimer / 0.55) * Math.PI) * 0.42 +
          Math.abs(Math.sin(this.elapsedTime * 14 + i)) * 0.1
        : cheering
          ? Math.abs(Math.sin(this.elapsedTime * 9.5 + i)) * 0.2
          : Math.abs(Math.cos(c.walkPhase)) * 0.04;
      this.writeHumanoidPose(
        c.slotIndex,
        c.x,
        c.z,
        c.heading,
        c.walkPhase,
        bob,
        c.rallied,
        cheering || startled,
        c.hatScaleY,
        c.hatScaleR,
        1.0,
        false,
      );
    }

    // 2. Bobbies & Inspector MacLeod
    for (let i = 0; i < this.bobbies.length; i += 1) {
      const b = this.bobbies[i];
      const isMacLeod = b.kind === 'macleod';
      const bob = Math.abs(Math.cos(b.walkPhase)) * (b.alerted ? 0.065 : 0.035);
      // Tall dark-blue Edwardian police helmets; Inspector MacLeod wears tall gilded helmet
      this.writeHumanoidPose(
        b.slotIndex,
        b.x,
        b.z,
        b.heading,
        b.walkPhase,
        bob,
        false,
        false,
        isMacLeod ? 1.92 : 1.62,
        isMacLeod ? 1.12 : 0.92,
        isMacLeod ? 1.12 : 1.03,
        false,
      );
    }

    // 3. Grand Marchers & Waving "VOTES FOR WOMEN" Banners
    if (this.marchActive) {
      const dummy = this.dummy;
      for (let i = 0; i < MAX_MARCHERS; i += 1) {
        const m = this.marchers[i];
        if (i >= this.activeMarcherCount) {
          this.hideHumanoidSlot(m.slotIndex);
          if (m.bannerIndex >= 0) {
            this.bannerPoleInst.setMatrixAt(m.bannerIndex, ZERO_MATRIX);
            this.bannerClothInst.setMatrixAt(m.bannerIndex, ZERO_MATRIX);
          }
          continue;
        }

        const bob = Math.abs(Math.sin(m.walkPhase)) * 0.06;
        const hasBanner = m.bannerIndex >= 0;
        this.writeHumanoidPose(
          m.slotIndex,
          m.x,
          m.z,
          m.heading,
          m.walkPhase,
          bob,
          true, // Every Grand Marcher proudly wears Purple-White-Green sash!
          !hasBanner && Math.sin(this.elapsedTime * 3.5 + i) > 0.72,
          0.95,
          1.12,
          1.0,
          hasBanner,
        );

        if (hasBanner) {
          const sinH = Math.sin(m.heading);
          const cosH = Math.cos(m.heading);
          const sway = Math.sin(this.elapsedTime * 4.2 + i * 0.9) * 0.1;
          // Held slightly forward-right of marcher
          const bx = m.x - cosH * 0.34 + sinH * 0.24;
          const bz = m.z + sinH * 0.34 + cosH * 0.24;

          dummy.rotation.order = 'YXZ';
          dummy.position.set(bx, 1.85 + bob, bz);
          dummy.rotation.set(sway * 0.5, m.heading, sway);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          this.bannerPoleInst.setMatrixAt(m.bannerIndex, dummy.matrix);

          dummy.position.set(bx, 2.52 + bob, bz);
          dummy.rotation.set(sway * 0.5, m.heading, sway);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          this.bannerClothInst.setMatrixAt(m.bannerIndex, dummy.matrix);
        }
      }
    }

    // 4. 4★–5★ Black Maria Vans
    if (this.blackMariaVisible) {
      const dummy = this.dummy;
      dummy.rotation.order = 'YXZ';
      for (let i = 0; i < this.blackMarias.length; i += 1) {
        const bm = this.blackMarias[i];
        dummy.position.set(bm.x, this.blackMariaSculpted ? 0 : 1.15, bm.z);
        dummy.rotation.set(0, bm.heading, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        this.blackMariaBodyInst.setMatrixAt(bm.index, dummy.matrix);

        dummy.position.set(bm.x, 2.12, bm.z);
        dummy.updateMatrix();
        this.blackMariaTrimInst.setMatrixAt(bm.index, dummy.matrix);
      }
    }

    this.flushInstanceBuffers();
  }

  private flushInstanceBuffers(): void {
    this.shadowInst.instanceMatrix.needsUpdate = true;
    this.legsInst.instanceMatrix.needsUpdate = true;
    this.torsoInst.instanceMatrix.needsUpdate = true;
    this.armsInst.instanceMatrix.needsUpdate = true;
    this.headInst.instanceMatrix.needsUpdate = true;
    this.hatInst.instanceMatrix.needsUpdate = true;
    this.sashInst.instanceMatrix.needsUpdate = true;
    this.bannerPoleInst.instanceMatrix.needsUpdate = true;
    this.bannerClothInst.instanceMatrix.needsUpdate = true;
    this.blackMariaBodyInst.instanceMatrix.needsUpdate = true;
    this.blackMariaTrimInst.instanceMatrix.needsUpdate = true;

    if (this.torsoInst.instanceColor) this.torsoInst.instanceColor.needsUpdate = true;
    if (this.armsInst.instanceColor) this.armsInst.instanceColor.needsUpdate = true;
    if (this.headInst.instanceColor) this.headInst.instanceColor.needsUpdate = true;
    if (this.hatInst.instanceColor) this.hatInst.instanceColor.needsUpdate = true;
    if (this.sashInst.instanceColor) this.sashInst.instanceColor.needsUpdate = true;
  }
}
