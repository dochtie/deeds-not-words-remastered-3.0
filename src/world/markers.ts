import * as THREE from 'three';
import type {
  CharacterPortraitId,
  LandmarkId,
  MissionDef,
  MissionStep,
  PostcardDef,
  Vec2,
  Vec3,
} from '../types/game';
import { type CityLayout, isPointInSolidBuilding } from './cityData';
import { M3_BANNER_STEP_IDS } from '../data/missions';
import { createFaceTexture } from './faceTexture';
import { attachGroupOutlines } from './outline';

export interface WorldMarkers {
  root: THREE.Group;
  syncMissions(
    available: readonly MissionDef[],
    activeStep: MissionStep | null,
    unfurledBanners: readonly string[],
  ): void;
  syncPostcards(postcards: readonly PostcardDef[], collectedIds: ReadonlySet<string>): void;
  setStreetEvent(worldPos: Vec2 | null): void;
  setPrompt(worldPos: Vec3 | null, label: string): void;
  /** v2.2: mission givers turn to face the player. */
  setViewerPos(x: number, z: number): void;
  update(dt: number): void;
  dispose(): void;
}

type BeaconColorKey = 'gold' | 'green' | 'purple' | 'teal';

interface BeaconSlot {
  group: THREE.Group;
  beam: THREE.Mesh;
  ring: THREE.Mesh;
  diamond: THREE.Mesh;
  baseRadius: number;
  isActiveStep: boolean;
  phase: number;
}

interface GiverRig {
  group: THREE.Group;
  torsoMat: THREE.MeshLambertMaterial;
  skirtMat: THREE.MeshLambertMaterial;
  hatMat: THREE.MeshLambertMaterial;
  featherMat: THREE.MeshLambertMaterial;
  sashMat: THREE.MeshLambertMaterial;
  label: THREE.Sprite;
  labelCanvas: HTMLCanvasElement | null;
  labelTex: THREE.CanvasTexture | null;
  labelText: string;
  armL: THREE.Group;
  armR: THREE.Group;
  phase: number;
}

const GIVER_STYLES: Record<
  CharacterPortraitId,
  { torso: number; skirt: number; hat: number; feather: number; sash: number }
> = {
  pankhurst: { torso: 0x3d2b52, skirt: 0x2a1f38, hat: 0x2b2233, feather: 0x8e44ad, sash: 0x6a1b9a },
  inglis: { torso: 0x2f4a3a, skirt: 0x223428, hat: 0x3b3b3b, feather: 0xb71c1c, sash: 0xb71c1c },
  dunlop: { torso: 0x2f3a55, skirt: 0x232a3f, hat: 0x5a3d6b, feather: 0x1b7a43, sash: 0x6a1b9a },
  macleod: { torso: 0x1b2433, skirt: 0x161c27, hat: 0x111318, feather: 0x111318, sash: 0x1b2433 },
};

function drawNameLabel(canvas: HTMLCanvasElement, name: string, subtitle: string): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = 'rgba(250, 244, 228, 0.95)';
  ctx.beginPath();
  ctx.roundRect(8, 8, w - 16, h - 16, 18);
  ctx.fill();
  ctx.strokeStyle = '#3a2a1c';
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.fillStyle = '#2a1d14';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  let size = 34;
  ctx.font = `bold ${size}px Georgia, serif`;
  while (ctx.measureText(name).width > w - 50 && size > 16) {
    size -= 2;
    ctx.font = `bold ${size}px Georgia, serif`;
  }
  ctx.fillText(name, w / 2, h * 0.42);
  ctx.fillStyle = '#6a1b9a';
  ctx.font = `italic 22px Georgia, serif`;
  ctx.fillText(subtitle, w / 2, h * 0.75);
}

interface SkylineBannerSlot {
  id: string;
  index: number;
  x: number;
  y: number;
  z: number;
  width: number;
  height: number;
  visible: boolean;
  phase: number;
}

interface PostcardSlot {
  visible: boolean;
  x: number;
  z: number;
  baseY: number;
  phase: number;
}

const BEACON_COLORS: Record<BeaconColorKey, number> = {
  gold: 0xf0b429,
  green: 0x1b7a43,
  purple: 0x6a1b9a,
  teal: 0x14b8a6,
};

function createBannerClothTexture(): THREE.CanvasTexture {
  const w = 512;
  const h = 192;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // WSPU Tricolour Horizontal Stripes (Purple / Cream / Green)
  ctx.fillStyle = '#6a1b9a';
  ctx.fillRect(0, 0, w, 46);
  ctx.fillStyle = '#faf8f2';
  ctx.fillRect(0, 46, w, 100);
  ctx.fillStyle = '#1b7a43';
  ctx.fillRect(0, 146, w, 46);

  // Comic-ink border & golden trim
  ctx.strokeStyle = '#141019';
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, w - 10, h - 10);
  ctx.strokeStyle = '#f0b429';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(10, 46);
  ctx.lineTo(w - 10, 46);
  ctx.moveTo(10, 146);
  ctx.lineTo(w - 10, 146);
  ctx.stroke();

  // Bold Edwardian Serif Headline
  ctx.fillStyle = '#141019';
  ctx.font = 'bold 46px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('VOTES FOR WOMEN', w / 2, h / 2 + 2);

  // Small motto in top & bottom stripes
  ctx.fillStyle = '#f8cc74';
  ctx.font = 'bold 17px sans-serif';
  ctx.fillText('★ DEEDS NOT WORDS • 1909 ★', w / 2, 24);
  ctx.fillStyle = '#faf8f2';
  ctx.fillText('EDINBURGH & LONDON', w / 2, 169);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 2;
  tex.needsUpdate = true;
  return tex;
}

function createPostcardTexture(): THREE.CanvasTexture {
  const w = 256;
  const h = 160;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#fff5d6';
  ctx.fillRect(0, 0, w, h);

  // Ornate gold & ink border
  ctx.strokeStyle = '#f0b429';
  ctx.lineWidth = 12;
  ctx.strokeRect(6, 6, w - 12, h - 12);
  ctx.strokeStyle = '#141019';
  ctx.lineWidth = 4;
  ctx.strokeRect(12, 12, w - 24, h - 24);

  // WSPU Corner Stamp
  ctx.fillStyle = '#6a1b9a';
  ctx.fillRect(w - 64, 20, 40, 46);
  ctx.fillStyle = '#1b7a43';
  ctx.fillRect(w - 64, 52, 40, 14);
  ctx.strokeStyle = '#faf8f2';
  ctx.lineWidth = 2;
  ctx.strokeRect(w - 61, 23, 34, 40);

  // Vertical postcard divider & text lines
  ctx.strokeStyle = '#b4986c';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(w * 0.54, 24);
  ctx.lineTo(w * 0.54, h - 24);
  ctx.stroke();

  ctx.fillStyle = '#6a1b9a';
  ctx.font = 'bold 26px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('1909', 76, 68);
  ctx.fillStyle = '#141019';
  ctx.font = 'bold 17px Georgia, serif';
  ctx.fillText('HISTORY', 76, 98);
  ctx.fillStyle = '#1b7a43';
  ctx.font = 'bold 15px sans-serif';
  ctx.fillText('POSTCARD', 76, 122);

  // Address lines right side
  ctx.fillStyle = '#8b7752';
  ctx.fillRect(w * 0.6, 86, 72, 4);
  ctx.fillRect(w * 0.6, 104, 72, 4);
  ctx.fillRect(w * 0.6, 122, 56, 4);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function drawPromptCanvas(canvas: HTMLCanvasElement, label: string): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  // Pill background with crisp comic-ink & gold border
  const padX = 16;
  const padY = 18;
  const bw = w - padX * 2;
  const bh = h - padY * 2;

  ctx.fillStyle = 'rgba(20, 16, 25, 0.92)';
  ctx.beginPath();
  ctx.roundRect(padX, padY, bw, bh, 22);
  ctx.fill();

  ctx.strokeStyle = '#f0b429';
  ctx.lineWidth = 5;
  ctx.stroke();

  // WSPU tricolour left badge stripe
  ctx.fillStyle = '#6a1b9a';
  ctx.fillRect(padX + 12, padY + 14, 12, 22);
  ctx.fillStyle = '#faf8f2';
  ctx.fillRect(padX + 12, padY + 36, 12, 20);
  ctx.fillStyle = '#1b7a43';
  ctx.fillRect(padX + 12, padY + 56, 12, 22);

  // Crisp prompt text (auto-scales down if long)
  ctx.fillStyle = '#faf8f2';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  let fontSize = 34;
  ctx.font = `bold ${fontSize}px sans-serif`;
  while (ctx.measureText(label).width > bw - 68 && fontSize > 18) {
    fontSize -= 2;
    ctx.font = `bold ${fontSize}px sans-serif`;
  }
  ctx.fillText(label, w / 2 + 6, h / 2 + 2);
}

function resolveMissionBeaconColor(mission: MissionDef): BeaconColorKey {
  if (mission.path === 'suffragist') return 'green';
  if (mission.path === 'suffragette') return 'purple';
  return 'gold';
}

function computeBannerAnchor(
  layout: CityLayout,
  landmarkId: LandmarkId,
  fallback: Vec3,
): { pos: Vec3; width: number; height: number } {
  const b = layout.buildings.find((item) => item.landmarkId === landmarkId);
  if (!b) {
    return { pos: fallback, width: 14, height: 4.6 };
  }
  const spanX = b.maxX - b.minX;
  return {
    pos: {
      x: (b.minX + b.maxX) / 2,
      y: Math.max(10, b.height * 0.72),
      z: b.maxZ + 0.55,
    },
    width: Math.min(18, Math.max(12.5, spanX * 0.78)),
    height: 4.8,
  };
}

export function createWorldMarkers(layout: CityLayout): WorldMarkers {
  const root = new THREE.Group();
  root.name = 'world_markers_root';

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };
  const trackTex = <T extends THREE.Texture>(t: T): T => {
    textures.push(t);
    return t;
  };

  // --- 1. Mission Beacons Pool (Shared Geometries & Materials — Zero Sync Allocations) ---
  const beamGeo = trackGeo(new THREE.CylinderGeometry(0.75, 1.25, 22, 12, 1, true));
  beamGeo.translate(0, 11, 0);
  const ringGeo = trackGeo(new THREE.RingGeometry(1.5, 2.25, 24));
  ringGeo.rotateX(-Math.PI / 2);
  const diamondGeo = trackGeo(new THREE.OctahedronGeometry(0.85, 0));

  const beamMats: Record<BeaconColorKey, THREE.MeshBasicMaterial> = {
    gold: trackMat(
      new THREE.MeshBasicMaterial({
        color: BEACON_COLORS.gold,
        transparent: true,
        opacity: 0.24,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    ),
    green: trackMat(
      new THREE.MeshBasicMaterial({
        color: BEACON_COLORS.green,
        transparent: true,
        opacity: 0.26,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    ),
    purple: trackMat(
      new THREE.MeshBasicMaterial({
        color: BEACON_COLORS.purple,
        transparent: true,
        opacity: 0.28,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    ),
    teal: trackMat(
      new THREE.MeshBasicMaterial({
        color: BEACON_COLORS.teal,
        transparent: true,
        opacity: 0.26,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    ),
  };

  const solidMats: Record<BeaconColorKey, THREE.MeshBasicMaterial> = {
    gold: trackMat(
      new THREE.MeshBasicMaterial({
        color: BEACON_COLORS.gold,
        transparent: true,
        opacity: 0.88,
        side: THREE.DoubleSide,
      }),
    ),
    green: trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x34c76f,
        transparent: true,
        opacity: 0.88,
        side: THREE.DoubleSide,
      }),
    ),
    purple: trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xb05ae6,
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
      }),
    ),
    teal: trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x2dd4bf,
        transparent: true,
        opacity: 0.92,
        side: THREE.DoubleSide,
      }),
    ),
  };

  const MAX_BEACON_POOL = 6;
  const beaconPool: BeaconSlot[] = [];
  for (let i = 0; i < MAX_BEACON_POOL; i += 1) {
    const group = new THREE.Group();
    group.visible = false;

    const beam = new THREE.Mesh(beamGeo, beamMats.gold);
    const ring = new THREE.Mesh(ringGeo, solidMats.gold);
    ring.position.y = 0.22;
    const diamond = new THREE.Mesh(diamondGeo, solidMats.gold);
    diamond.position.y = 4.2;

    group.add(beam, ring, diamond);
    root.add(group);
    beaconPool.push({
      group,
      beam,
      ring,
      diamond,
      baseRadius: 1,
      isActiveStep: false,
      phase: i * 1.1,
    });
  }

  // --- 1b. v2.2 Mission-giver characters standing beside start beacons (with name labels) ---
  const giverFaceTex = createFaceTexture({ skin: '#e9c3a4', hair: '#4a3426', size: 128 });
  if (giverFaceTex) trackTex(giverFaceTex);
  const giverHeadMat = trackMat(new THREE.MeshLambertMaterial({ map: giverFaceTex, color: giverFaceTex ? 0xffffff : 0xe9c3a4 }));
  const giverSkinMat = trackMat(new THREE.MeshLambertMaterial({ color: 0xe9c3a4 }));
  const giverBootMat = trackMat(new THREE.MeshLambertMaterial({ color: 0x1f1915 }));
  const giverSkirtGeo = trackGeo(new THREE.CylinderGeometry(0.24, 0.42, 0.95, 10));
  const giverTorsoGeo = trackGeo(new THREE.BoxGeometry(0.46, 0.55, 0.28));
  const giverArmGeo = trackGeo(new THREE.BoxGeometry(0.13, 0.52, 0.14));
  giverArmGeo.translate(0, -0.22, 0);
  const giverHandGeo = trackGeo(new THREE.SphereGeometry(0.07, 6, 4));
  const giverHeadGeo = trackGeo(new THREE.SphereGeometry(0.19, 16, 10));
  const giverBrimGeo = trackGeo(new THREE.CylinderGeometry(0.4, 0.42, 0.04, 14));
  const giverCrownGeo = trackGeo(new THREE.CylinderGeometry(0.2, 0.22, 0.18, 10));
  const giverFeatherGeo = trackGeo(new THREE.BoxGeometry(0.05, 0.24, 0.14));
  const giverSashGeo = trackGeo(new THREE.BoxGeometry(0.54, 0.11, 0.31));
  const giverPlinthGeo = trackGeo(new THREE.CylinderGeometry(0.62, 0.7, 0.16, 16));
  const giverPlinthMat = trackMat(new THREE.MeshLambertMaterial({ color: 0x8a6d4b }));

  const giverRigs: GiverRig[] = [];
  for (let i = 0; i < MAX_BEACON_POOL - 1; i += 1) {
    const group = new THREE.Group();
    group.visible = false;
    const torsoMat = trackMat(new THREE.MeshLambertMaterial({ color: 0x3d2b52 }));
    const skirtMat = trackMat(new THREE.MeshLambertMaterial({ color: 0x2a1f38 }));
    const hatMat = trackMat(new THREE.MeshLambertMaterial({ color: 0x2b2233 }));
    const featherMat = trackMat(new THREE.MeshLambertMaterial({ color: 0x8e44ad }));
    const sashMat = trackMat(new THREE.MeshLambertMaterial({ color: 0x6a1b9a }));

    const plinth = new THREE.Mesh(giverPlinthGeo, giverPlinthMat);
    plinth.position.y = 0.08;
    const skirt = new THREE.Mesh(giverSkirtGeo, skirtMat);
    skirt.position.y = 0.62;
    const legs = new THREE.Mesh(giverArmGeo, giverBootMat);
    legs.scale.set(2.2, 0.4, 1.2);
    legs.position.y = 0.26;
    const torso = new THREE.Mesh(giverTorsoGeo, torsoMat);
    torso.position.y = 1.36;
    const sash = new THREE.Mesh(giverSashGeo, sashMat);
    sash.position.set(0, 1.36, 0.005);
    sash.rotation.z = -0.62;
    const head = new THREE.Mesh(giverHeadGeo, giverHeadMat);
    head.position.y = 1.84;
    const brim = new THREE.Mesh(giverBrimGeo, hatMat);
    brim.position.y = 2.0;
    const crown = new THREE.Mesh(giverCrownGeo, hatMat);
    crown.position.y = 2.1;
    const feather = new THREE.Mesh(giverFeatherGeo, featherMat);
    feather.position.set(0.2, 2.18, -0.03);
    feather.rotation.z = -0.4;

    const armL = new THREE.Group();
    armL.position.set(0.3, 1.6, 0);
    armL.add(new THREE.Mesh(giverArmGeo, torsoMat));
    const handL = new THREE.Mesh(giverHandGeo, giverSkinMat);
    handL.position.y = -0.5;
    armL.add(handL);
    const armR = new THREE.Group();
    armR.position.set(-0.3, 1.6, 0);
    armR.add(new THREE.Mesh(giverArmGeo, torsoMat));
    const handR = new THREE.Mesh(giverHandGeo, giverSkinMat);
    handR.position.y = -0.5;
    armR.add(handR);

    group.add(plinth, legs, skirt, torso, sash, head, brim, crown, feather, armL, armR);
    attachGroupOutlines(group, 0.022, (m) => m !== plinth);

    let labelCanvas: HTMLCanvasElement | null = null;
    let labelTex: THREE.CanvasTexture | null = null;
    if (typeof document !== 'undefined') {
      labelCanvas = document.createElement('canvas');
      labelCanvas.width = 512;
      labelCanvas.height = 128;
      labelTex = trackTex(new THREE.CanvasTexture(labelCanvas));
      labelTex.colorSpace = THREE.SRGBColorSpace;
    }
    const labelMat = trackMat(
      new THREE.SpriteMaterial({ map: labelTex, transparent: true, depthWrite: false, fog: false }),
    );
    const label = new THREE.Sprite(labelMat);
    label.scale.set(3.6, 0.9, 1);
    label.position.y = 2.85;
    label.renderOrder = 5;
    group.add(label);

    root.add(group);
    giverRigs.push({
      group,
      torsoMat,
      skirtMat,
      hatMat,
      featherMat,
      sashMat,
      label,
      labelCanvas,
      labelTex,
      labelText: '',
      armL,
      armR,
      phase: i * 1.7,
    });
  }
  let viewerX = 0;
  let viewerZ = 0;

  // --- 2. M3 Giant Skyline "VOTES FOR WOMEN" Banners ---
  const bannerTex = trackTex(createBannerClothTexture());
  const bannerClothMat = trackMat(
    new THREE.MeshLambertMaterial({
      map: bannerTex,
      side: THREE.DoubleSide,
    }),
  );
  const bannerPoleMat = trackMat(new THREE.MeshLambertMaterial({ color: '#f0b429' }));
  const bannerClothGeo = trackGeo(new THREE.PlaneGeometry(1, 1));
  const bannerPoleGeo = trackGeo(new THREE.CylinderGeometry(0.16, 0.16, 1.08, 6));
  bannerPoleGeo.rotateZ(Math.PI / 2);

  const bannerSpecs: { id: string; landmarkId: LandmarkId; fallback: Vec3 }[] = [
    {
      id: M3_BANNER_STEP_IDS[0],
      landmarkId: 'market_clocktower',
      fallback: { x: 149, y: 23, z: -43.45 },
    },
    {
      id: M3_BANNER_STEP_IDS[1],
      landmarkId: 'fleet_press_hall',
      fallback: { x: 147, y: 15.8, z: -135.45 },
    },
    {
      id: M3_BANNER_STEP_IDS[2],
      landmarkId: 'princes_monument',
      fallback: { x: -147, y: 24.5, z: -137.45 },
    },
  ];

  const scratchObj = new THREE.Object3D();
  const ZERO_MATRIX = new THREE.Matrix4().makeScale(0, 0, 0);

  const bannerPoleInst = new THREE.InstancedMesh(bannerPoleGeo, bannerPoleMat, bannerSpecs.length);
  bannerPoleInst.name = 'skyline_banners_poles';
  bannerPoleInst.frustumCulled = false;
  bannerPoleInst.visible = false;
  root.add(bannerPoleInst);

  const bannerClothInst = new THREE.InstancedMesh(bannerClothGeo, bannerClothMat, bannerSpecs.length);
  bannerClothInst.name = 'skyline_banners_cloths';
  bannerClothInst.frustumCulled = false;
  bannerClothInst.visible = false;
  root.add(bannerClothInst);

  const bannerSlots = new Map<string, SkylineBannerSlot>();
  const bannerList: SkylineBannerSlot[] = [];
  bannerSpecs.forEach((spec, idx) => {
    const anchor = computeBannerAnchor(layout, spec.landmarkId, spec.fallback);
    const slot: SkylineBannerSlot = {
      id: spec.id,
      index: idx,
      x: anchor.pos.x,
      y: anchor.pos.y,
      z: anchor.pos.z,
      width: anchor.width,
      height: anchor.height,
      visible: false,
      phase: idx * 1.4,
    };
    bannerSlots.set(spec.id, slot);
    bannerList.push(slot);
    bannerPoleInst.setMatrixAt(idx, ZERO_MATRIX);
    bannerClothInst.setMatrixAt(idx, ZERO_MATRIX);
  });
  bannerPoleInst.instanceMatrix.needsUpdate = true;
  bannerClothInst.instanceMatrix.needsUpdate = true;

  // --- 3. Spinning Glowing Golden History Postcards Instanced Pool (2 draw calls total!) ---
  const postcardTex = trackTex(createPostcardTexture());
  const postcardGeo = trackGeo(new THREE.BoxGeometry(1.3, 0.85, 0.12));
  const postcardHaloGeo = trackGeo(new THREE.TorusGeometry(0.95, 0.065, 6, 20));
  const postcardMat = trackMat(new THREE.MeshBasicMaterial({ map: postcardTex }));
  const postcardHaloMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xf0b429,
      transparent: true,
      opacity: 0.72,
    }),
  );

  const MAX_POSTCARD_POOL = 16;
  const postcardCardInst = new THREE.InstancedMesh(postcardGeo, postcardMat, MAX_POSTCARD_POOL);
  postcardCardInst.name = 'history_postcards_cards';
  postcardCardInst.frustumCulled = false;
  postcardCardInst.visible = false;
  root.add(postcardCardInst);

  const postcardHaloInst = new THREE.InstancedMesh(postcardHaloGeo, postcardHaloMat, MAX_POSTCARD_POOL);
  postcardHaloInst.name = 'history_postcards_halos';
  postcardHaloInst.frustumCulled = false;
  postcardHaloInst.visible = false;
  root.add(postcardHaloInst);

  const postcardPool: PostcardSlot[] = [];
  for (let i = 0; i < MAX_POSTCARD_POOL; i += 1) {
    postcardPool.push({
      visible: false,
      x: 0,
      z: 0,
      baseY: 1.9,
      phase: i * 0.65,
    });
    postcardCardInst.setMatrixAt(i, ZERO_MATRIX);
    postcardHaloInst.setMatrixAt(i, ZERO_MATRIX);
  }
  postcardCardInst.instanceMatrix.needsUpdate = true;
  postcardHaloInst.instanceMatrix.needsUpdate = true;

  // --- 4. Floating 3D [E]/[F] World Prompt Sprite (Redrawn Only When Label Changes) ---
  const promptCanvas = document.createElement('canvas');
  promptCanvas.width = 512;
  promptCanvas.height = 128;
  const promptTex = trackTex(new THREE.CanvasTexture(promptCanvas));
  promptTex.colorSpace = THREE.SRGBColorSpace;
  const promptMat = trackMat(
    new THREE.SpriteMaterial({
      map: promptTex,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    }),
  );
  const promptSprite = new THREE.Sprite(promptMat);
  promptSprite.scale.set(2.4, 0.8, 1);
  promptSprite.renderOrder = 20;
  promptSprite.visible = false;
  root.add(promptSprite);

  let lastPromptLabel = '';
  let promptBaseY = 0;
  let elapsed = 0;
  let activeBannerCount = 0;
  let activePostcardCount = 0;

  const syncBannerMatrices = (): void => {
    let visibleCount = 0;
    for (let i = 0; i < bannerList.length; i += 1) {
      const bSlot = bannerList[i];
      if (!bSlot.visible) {
        bannerPoleInst.setMatrixAt(bSlot.index, ZERO_MATRIX);
        bannerClothInst.setMatrixAt(bSlot.index, ZERO_MATRIX);
        continue;
      }
      visibleCount += 1;
      scratchObj.position.set(bSlot.x, bSlot.y + bSlot.height / 2 + 0.14, bSlot.z);
      scratchObj.rotation.set(0, 0, 0);
      scratchObj.scale.set(bSlot.width, 1, 1);
      scratchObj.updateMatrix();
      bannerPoleInst.setMatrixAt(bSlot.index, scratchObj.matrix);

      const wave = Math.sin(elapsed * 2.2 + bSlot.phase);
      scratchObj.position.set(bSlot.x, bSlot.y, bSlot.z + wave * 0.25);
      scratchObj.rotation.set(wave * 0.09, 0, 0);
      scratchObj.scale.set(bSlot.width, bSlot.height, 1);
      scratchObj.updateMatrix();
      bannerClothInst.setMatrixAt(bSlot.index, scratchObj.matrix);
    }
    activeBannerCount = visibleCount;
    bannerPoleInst.visible = visibleCount > 0;
    bannerClothInst.visible = visibleCount > 0;
    bannerPoleInst.instanceMatrix.needsUpdate = true;
    bannerClothInst.instanceMatrix.needsUpdate = true;
  };

  const syncPostcardMatrices = (): void => {
    for (let i = 0; i < postcardPool.length; i += 1) {
      const p = postcardPool[i];
      if (!p.visible) {
        postcardCardInst.setMatrixAt(i, ZERO_MATRIX);
        postcardHaloInst.setMatrixAt(i, ZERO_MATRIX);
        continue;
      }
      const bobY = p.baseY + Math.sin(elapsed * 2.8 + p.phase) * 0.28;

      scratchObj.position.set(p.x, bobY, p.z);
      scratchObj.rotation.set(0, elapsed * 1.9 + p.phase, 0);
      scratchObj.scale.set(1, 1, 1);
      scratchObj.updateMatrix();
      postcardCardInst.setMatrixAt(i, scratchObj.matrix);

      scratchObj.position.set(p.x, bobY, p.z);
      scratchObj.rotation.set(
        Math.sin(elapsed * 1.5 + p.phase) * 0.35,
        -elapsed * 1.1 + p.phase,
        0,
      );
      scratchObj.scale.set(1, 1, 1);
      scratchObj.updateMatrix();
      postcardHaloInst.setMatrixAt(i, scratchObj.matrix);
    }
    postcardCardInst.visible = activePostcardCount > 0;
    postcardHaloInst.visible = activePostcardCount > 0;
    postcardCardInst.instanceMatrix.needsUpdate = true;
    postcardHaloInst.instanceMatrix.needsUpdate = true;
  };

  return {
    root,

    syncMissions(
      available: readonly MissionDef[],
      activeStep: MissionStep | null,
      unfurledBanners: readonly string[],
    ) {
      const missionBeaconLimit = MAX_BEACON_POOL - 1;
      let used = 0;

      // Active mission step gets highest visual priority
      if (activeStep && used < missionBeaconLimit) {
        const slot = beaconPool[used];
        const colorKey = activeStep.beaconColor;
        slot.group.visible = true;
        slot.group.position.set(activeStep.interactPos.x, 0, activeStep.interactPos.z);
        slot.beam.material = beamMats[colorKey];
        slot.ring.material = solidMats[colorKey];
        slot.diamond.material = solidMats[colorKey];
        slot.beam.scale.set(1.25, 1.25, 1.25);
        slot.baseRadius = Math.min(2.6, Math.max(1.1, activeStep.radius * 0.14));
        slot.isActiveStep = true;
        used += 1;

        // If activeStep provides a custom visualPos for a banner not yet positioned, track its coordinates
        if (activeStep.visualPos && bannerSlots.has(activeStep.id)) {
          const bSlot = bannerSlots.get(activeStep.id)!;
          bSlot.x = activeStep.visualPos.x;
          bSlot.y = activeStep.visualPos.y;
          bSlot.z = activeStep.visualPos.z + 0.2;
        }
      }

      // Available mission start beacons (each with its mission-giver standing beside it)
      let giversUsed = 0;
      for (let i = 0; i < available.length && used < missionBeaconLimit; i += 1) {
        const m = available[i];
        const slot = beaconPool[used];
        const rig = giverRigs[giversUsed];
        if (rig) {
          const style = GIVER_STYLES[m.giver] ?? GIVER_STYLES.pankhurst;
          rig.torsoMat.color.setHex(style.torso);
          rig.skirtMat.color.setHex(style.skirt);
          rig.hatMat.color.setHex(style.hat);
          rig.featherMat.color.setHex(style.feather);
          rig.sashMat.color.setHex(style.sash);
          rig.group.visible = true;
          // Stand beside the beacon on clear pavement (never inside a wall)
          const offsets: readonly [number, number][] = [
            [2.6, 0.8],
            [-2.6, 0.8],
            [0.8, 2.6],
            [0.8, -2.6],
            [3.4, -1.2],
          ];
          let ox = offsets[0][0];
          let oz = offsets[0][1];
          for (const [cx, cz] of offsets) {
            if (!isPointInSolidBuilding(m.startPos.x + cx, m.startPos.z + cz, 0.8, 0)) {
              ox = cx;
              oz = cz;
              break;
            }
          }
          rig.group.position.set(m.startPos.x + ox, 0, m.startPos.z + oz);
          const text = `${m.giverName}|${m.title}`;
          if (text !== rig.labelText && rig.labelCanvas && rig.labelTex) {
            rig.labelText = text;
            drawNameLabel(rig.labelCanvas, m.giverName, m.title);
            rig.labelTex.needsUpdate = true;
          }
          giversUsed += 1;
        }
        const colorKey = resolveMissionBeaconColor(m);
        slot.group.visible = true;
        slot.group.position.set(m.startPos.x, 0, m.startPos.z);
        slot.beam.material = beamMats[colorKey];
        slot.ring.material = solidMats[colorKey];
        slot.diamond.material = solidMats[colorKey];
        slot.beam.scale.set(1, 0.9, 1);
        slot.baseRadius = 1.05;
        slot.isActiveStep = false;
        used += 1;
      }

      for (let i = used; i < missionBeaconLimit; i += 1) {
        beaconPool[i].group.visible = false;
      }
      for (let i = giversUsed; i < giverRigs.length; i += 1) {
        giverRigs[i].group.visible = false;
      }

      // Sync permanent 3D skyline unfurled banners
      for (let i = 0; i < bannerList.length; i += 1) {
        bannerList[i].visible = unfurledBanners.includes(bannerList[i].id);
      }
      syncBannerMatrices();
    },

    syncPostcards(postcards: readonly PostcardDef[], collectedIds: ReadonlySet<string>) {
      let used = 0;
      for (let i = 0; i < postcards.length && used < MAX_POSTCARD_POOL; i += 1) {
        const card = postcards[i];
        if (collectedIds.has(card.id)) continue;
        const slot = postcardPool[used];
        slot.visible = true;
        slot.x = card.position.x;
        slot.z = card.position.z;
        used += 1;
      }
      for (let i = used; i < MAX_POSTCARD_POOL; i += 1) {
        postcardPool[i].visible = false;
      }
      activePostcardCount = used;
      syncPostcardMatrices();
    },

    setStreetEvent(worldPos: Vec2 | null) {
      const slot = beaconPool[MAX_BEACON_POOL - 1];
      if (!worldPos) {
        slot.group.visible = false;
        return;
      }
      slot.group.visible = true;
      slot.group.position.set(worldPos.x, 0, worldPos.z);
      slot.beam.material = beamMats.teal;
      slot.ring.material = solidMats.teal;
      slot.diamond.material = solidMats.teal;
      slot.beam.scale.set(1.05, 0.85, 1.05);
      slot.baseRadius = 1.45;
      slot.isActiveStep = true;
    },

    setPrompt(worldPos: Vec3 | null, label: string) {
      const trimmed = label.trim();
      if (!worldPos || trimmed.length === 0) {
        promptSprite.visible = false;
        return;
      }
      if (trimmed !== lastPromptLabel) {
        lastPromptLabel = trimmed;
        drawPromptCanvas(promptCanvas, trimmed);
        promptTex.needsUpdate = true;
      }
      promptBaseY = worldPos.y;
      promptSprite.position.set(worldPos.x, worldPos.y, worldPos.z);
      promptSprite.visible = true;
    },

    setViewerPos(x: number, z: number) {
      viewerX = x;
      viewerZ = z;
    },

    update(dt: number) {
      const safeDt = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.05) : 0;
      elapsed += safeDt;

      // Mission givers: face the player, beckon when close
      for (let i = 0; i < giverRigs.length; i += 1) {
        const rig = giverRigs[i];
        if (!rig.group.visible) continue;
        const dx = viewerX - rig.group.position.x;
        const dz = viewerZ - rig.group.position.z;
        const dist = Math.hypot(dx, dz);
        const target = Math.atan2(dx, dz);
        let diff = (target - rig.group.rotation.y) % (Math.PI * 2);
        if (diff > Math.PI) diff -= Math.PI * 2;
        if (diff < -Math.PI) diff += Math.PI * 2;
        rig.group.rotation.y += diff * Math.min(1, safeDt * 3);
        const beckon = dist < 16;
        const wave = Math.sin(elapsed * (beckon ? 6 : 1.5) + rig.phase);
        rig.armR.rotation.x = beckon ? -2.3 + wave * 0.35 : wave * 0.06;
        rig.armR.rotation.z = beckon ? -0.25 : 0;
        rig.armL.rotation.x = -wave * 0.05;
        rig.label.position.y = 2.85 + Math.sin(elapsed * 2 + rig.phase) * 0.06;
        // Up close the on-screen prompt already names the giver; hide the label so it never fills the camera
        rig.label.visible = dist > 7;
      }

      // Animate visible mission beacons
      for (let i = 0; i < beaconPool.length; i += 1) {
        const b = beaconPool[i];
        if (!b.group.visible) continue;
        const pulse = 1 + Math.sin(elapsed * 3.4 + b.phase) * 0.14;
        const ringScale = b.baseRadius * pulse;
        b.ring.scale.set(ringScale, ringScale, 1);
        b.diamond.rotation.y = elapsed * (b.isActiveStep ? 2.4 : 1.6) + b.phase;
        b.diamond.position.y = 4.2 + Math.sin(elapsed * 3.0 + b.phase) * 0.55;
      }

      // Gently billow unfurled skyline banners
      if (activeBannerCount > 0) {
        for (let i = 0; i < bannerList.length; i += 1) {
          const bSlot = bannerList[i];
          if (!bSlot.visible) continue;
          const wave = Math.sin(elapsed * 2.2 + bSlot.phase);
          scratchObj.position.set(bSlot.x, bSlot.y, bSlot.z + wave * 0.25);
          scratchObj.rotation.set(wave * 0.09, 0, 0);
          scratchObj.scale.set(bSlot.width, bSlot.height, 1);
          scratchObj.updateMatrix();
          bannerClothInst.setMatrixAt(bSlot.index, scratchObj.matrix);
        }
        bannerClothInst.instanceMatrix.needsUpdate = true;
      }

      // Spin & bob glowing golden History Postcards
      if (activePostcardCount > 0) {
        syncPostcardMatrices();
      }

      // Subtle floating hover for world [E]/[F] prompt
      if (promptSprite.visible) {
        promptSprite.position.y = promptBaseY + Math.sin(elapsed * 3.6) * 0.16;
      }
    },

    dispose() {
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
      for (const t of textures) t.dispose();
    },
  };
}
