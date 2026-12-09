import * as THREE from 'three';
import type { AlertStars, Vec2, Vec3 } from '../types/game';
import {
  WORLD_HALF_SIZE,
  isPointInSolidBuilding,
  sampleClosedSpline,
  type AABB2D,
  type CityLayout,
} from './cityData';
import { MINISTRY_WINDOWS } from '../data/missions';
import type { ProceduralTextureSet } from './textures';
import { loadSculptedModel, upgradeInstancedMeshWithModel } from './modelLoader';
import { attachGroupOutlines, attachInstancedOutline } from './outline';

export type AtmosphereMode = 'golden_hour' | 'twilight';

export interface BuiltCity {
  root: THREE.Group;
  barricadeMeshes: Map<string, THREE.Object3D>;
  kioskPositions: readonly Vec2[];
  chimneyTops: readonly Vec3[];
  setAlertBarricades(alertStars: AlertStars): void;
  setAtmosphere(mode: AtmosphereMode, scene?: THREE.Scene): void;
  syncBrokenWindows(brokenIds: ReadonlySet<string>): void;
  /** 0..9 completed mission slots: more WSPU bunting appears across the city as the campaign grows. */
  setCelebrationLevel(completedSlots: number): void;
  /** Keeps the sky dome and sun centred on the camera so they are always inside the far plane. */
  followCamera(cameraPos: THREE.Vector3): void;
  /** Current fog / horizon colour (for restoring fog after indoor rooms). */
  getFogColor(): THREE.Color;
  update(dt: number): void;
  dispose(): void;
}

interface BuntingRibbonRef {
  x: number;
  y: number;
  z: number;
  scaleX: number;
  rotY: number;
  baseRotX: number;
  phase: number;
}

/**
 * Lightweight, dependency-free geometry merger for non-indexed/indexed BufferGeometries
 * that share position, normal, and uv attributes. Keeps Chromebook draw calls minimal.
 */
function mergeBufferGeometries(rawList: readonly THREE.BufferGeometry[]): THREE.BufferGeometry {
  const nonIndexed: THREE.BufferGeometry[] = [];
  let totalVerts = 0;

  for (const g of rawList) {
    const ni = g.index ? g.toNonIndexed() : g.clone();
    if (!ni.getAttribute('normal')) {
      ni.computeVertexNormals();
    }
    const pos = ni.getAttribute('position');
    if (!ni.getAttribute('uv')) {
      const dummyUv = new Float32Array(pos.count * 2);
      ni.setAttribute('uv', new THREE.BufferAttribute(dummyUv, 2));
    }
    totalVerts += pos.count;
    nonIndexed.push(ni);
  }

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);

  let vOffset = 0;
  for (const ni of nonIndexed) {
    const pos = ni.getAttribute('position');
    const norm = ni.getAttribute('normal');
    const uv = ni.getAttribute('uv');
    for (let i = 0; i < pos.count; i += 1) {
      const i3 = (vOffset + i) * 3;
      const i2 = (vOffset + i) * 2;
      positions[i3] = pos.getX(i);
      positions[i3 + 1] = pos.getY(i);
      positions[i3 + 2] = pos.getZ(i);
      normals[i3] = norm.getX(i);
      normals[i3 + 1] = norm.getY(i);
      normals[i3 + 2] = norm.getZ(i);
      uvs[i2] = uv.getX(i);
      uvs[i2 + 1] = uv.getY(i);
    }
    vOffset += pos.count;
    ni.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  return merged;
}

function transformedBox(
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  rotY = 0,
): THREE.BufferGeometry {
  const geo = new THREE.BoxGeometry(w, h, d);
  if (rotY !== 0) geo.rotateY(rotY);
  geo.translate(x, y, z);
  return geo;
}

function transformedCylinder(
  rTop: number,
  rBottom: number,
  h: number,
  radialSegments: number,
  x: number,
  y: number,
  z: number,
): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(rTop, rBottom, h, radialSegments);
  geo.translate(x, y, z);
  return geo;
}

function transformedCone(
  radius: number,
  h: number,
  radialSegments: number,
  x: number,
  y: number,
  z: number,
  rotY = 0,
): THREE.BufferGeometry {
  const geo = new THREE.ConeGeometry(radius, h, radialSegments);
  if (rotY !== 0) geo.rotateY(rotY);
  geo.translate(x, y, z);
  return geo;
}

/** v2.2 sky palettes — the fog colour equals the horizon so distant streets melt into the sky. */
interface SkyPalette {
  zenith: string;
  upper: string;
  lower: string;
  horizon: string;
  glow: string;
  fog: string;
}

const SKY_PALETTES: Record<AtmosphereMode, SkyPalette> = {
  golden_hour: {
    zenith: '#4b70aa',
    upper: '#8ea9cb',
    lower: '#e6cfae',
    horizon: '#f0d7ad',
    glow: '#ffc26e',
    fog: '#ead3ad',
  },
  twilight: {
    zenith: '#0e1230',
    upper: '#2c2b5c',
    lower: '#6d4a72',
    horizon: '#4c3a5e',
    glow: '#ff9466',
    fog: '#463858',
  },
};

const SKY_RADIUS = 300;
/** Direction the low evening sun is seen in (also drives the warm key light). */
const SUN_DIR = new THREE.Vector3(-0.72, 0.2, -0.5).normalize();

function paintSkyDomeColors(geo: THREE.BufferGeometry, mode: AtmosphereMode): void {
  const pos = geo.getAttribute('position');
  let attr = geo.getAttribute('color') as THREE.BufferAttribute | undefined;
  const colors = attr ? (attr.array as Float32Array) : new Float32Array(pos.count * 3);
  const pal = SKY_PALETTES[mode];

  const zenith = new THREE.Color(pal.zenith);
  const upper = new THREE.Color(pal.upper);
  const lower = new THREE.Color(pal.lower);
  const horizon = new THREE.Color(pal.horizon);
  const fog = new THREE.Color(pal.fog);
  const glow = new THREE.Color(pal.glow);
  const tmp = new THREE.Color();
  const sunXZ = new THREE.Vector2(SUN_DIR.x, SUN_DIR.z).normalize();

  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i) / SKY_RADIUS;
    const y = pos.getY(i) / SKY_RADIUS;
    const z = pos.getZ(i) / SKY_RADIUS;
    if (y < 0) {
      tmp.copy(fog);
    } else if (y < 0.1) {
      tmp.copy(horizon).lerp(lower, y / 0.1);
    } else if (y < 0.38) {
      tmp.copy(lower).lerp(upper, (y - 0.1) / 0.28);
    } else {
      tmp.copy(upper).lerp(zenith, Math.min(1, (y - 0.38) / 0.5));
    }
    // Warm glow around the setting sun, strongest near the horizon
    const h = Math.hypot(x, z) || 1;
    const facing = Math.max(0, (x / h) * sunXZ.x + (z / h) * sunXZ.y);
    const glowAmt = Math.pow(facing, 3) * Math.exp(-Math.max(0, y) * 3.2) * (mode === 'twilight' ? 0.75 : 0.65);
    if (y > -0.02) tmp.lerp(glow, glowAmt);
    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }

  if (!attr) {
    attr = new THREE.BufferAttribute(colors, 3);
    geo.setAttribute('color', attr);
  } else {
    attr.needsUpdate = true;
  }
}

function createSkyDome(): { mesh: THREE.Mesh; geo: THREE.BufferGeometry; mat: THREE.Material } {
  const geo = new THREE.SphereGeometry(SKY_RADIUS, 36, 18);
  paintSkyDomeColors(geo, 'golden_hour');

  const mat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'edwardian_golden_sky';
  mesh.renderOrder = -10;
  mesh.frustumCulled = false;
  return { mesh, geo, mat };
}

function createSunTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,250,225,1)');
  g.addColorStop(0.16, 'rgba(255,236,170,1)');
  g.addColorStop(0.24, 'rgba(255,205,120,0.55)');
  g.addColorStop(0.55, 'rgba(255,170,90,0.14)');
  g.addColorStop(1, 'rgba(255,150,80,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Vertical dark-to-clear gradient used for the ambient-occlusion band at the foot of walls. */
function createWallBaseShadeTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 4;
  c.height = 64;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  const g = ctx.createLinearGradient(0, 64, 0, 0);
  g.addColorStop(0, 'rgba(255,255,255,0.62)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.22)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 4, 64);
  const tex = new THREE.CanvasTexture(c);
  return tex;
}

/** Each district gets its own stone colour so pupils can tell where they are at a glance. */
const DISTRICT_STONE_TINT: Record<string, string> = {
  princes_parade: '#fff0d6', // honey sandstone of the New Town
  fleet_press: '#d8cdc6', // soot from the printing works
  wspu_hq: '#fbeee8', // cream terraces with a lilac hint
  market_square: '#ffe6cf', // warm busy market
  royal_mile: '#c9c3bb', // grey Old Town stone
  parliament_square: '#fff8ec', // pale grand civic stone
};

function createSignAtlasTexture(labels: readonly { title: string; subtitle: string; accent: string }[]): THREE.CanvasTexture {
  const width = 512;
  const rowH = 96;
  const height = rowH * labels.length;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  labels.forEach((item, idx) => {
    const y0 = idx * rowH;
    ctx.fillStyle = '#191421';
    ctx.fillRect(0, y0, width, rowH);
    ctx.strokeStyle = '#f0b429';
    ctx.lineWidth = 5;
    ctx.strokeRect(5, y0 + 5, width - 10, rowH - 10);
    ctx.fillStyle = item.accent;
    ctx.fillRect(10, y0 + 10, 18, rowH - 20);
    ctx.fillRect(width - 28, y0 + 10, 18, rowH - 20);

    ctx.fillStyle = '#faf8f2';
    ctx.font = 'bold 30px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(item.title, width / 2, y0 + 38);

    ctx.fillStyle = '#f8cc74';
    ctx.font = 'bold 17px sans-serif';
    ctx.fillText(item.subtitle, width / 2, y0 + 70);
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 2;
  tex.needsUpdate = true;
  return tex;
}

function createClockFaceTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#4e3c26';
  ctx.fillRect(0, 0, size, size);

  ctx.fillStyle = '#fff5d6';
  ctx.beginPath();
  ctx.arc(128, 128, 108, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#141019';
  ctx.lineWidth = 10;
  ctx.stroke();

  ctx.strokeStyle = '#c89228';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(128, 128, 92, 0, Math.PI * 2);
  ctx.stroke();

  // Hour ticks
  ctx.strokeStyle = '#141019';
  ctx.lineWidth = 6;
  for (let i = 0; i < 12; i += 1) {
    const a = (i / 12) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(128 + Math.cos(a) * 76, 128 + Math.sin(a) * 76);
    ctx.lineTo(128 + Math.cos(a) * 98, 128 + Math.sin(a) * 98);
    ctx.stroke();
  }

  // Hands at 10:10
  ctx.lineCap = 'round';
  ctx.lineWidth = 11;
  ctx.beginPath();
  ctx.moveTo(128, 128);
  ctx.lineTo(86, 98);
  ctx.stroke();

  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(128, 128);
  ctx.lineTo(176, 84);
  ctx.stroke();

  ctx.fillStyle = '#141019';
  ctx.beginPath();
  ctx.arc(128, 128, 11, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createBarricadeTexture(): THREE.CanvasTexture {
  const [w, h] = [256, 64];
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#1b2740';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#faf8f2';
  for (let x = -64; x < w + 64; x += 48) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 22, 0);
    ctx.lineTo(x + 6, h);
    ctx.lineTo(x - 16, h);
    ctx.closePath();
    ctx.fill();
  }
  ctx.strokeStyle = '#141019';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, w - 4, h - 4);

  ctx.fillStyle = '#b81d24';
  ctx.fillRect(46, 14, 164, 36);
  ctx.fillStyle = '#faf8f2';
  ctx.font = 'bold 20px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('POLICE CORDON', w / 2, h / 2 + 1);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function makeAtlasQuad(
  width: number,
  height: number,
  rowIndex: number,
  totalRows: number,
  x: number,
  y: number,
  z: number,
  rotY: number,
): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(width, height);
  const uv = geo.getAttribute('uv');
  // Canvas top is row 0 -> V = 1.0 down to 1 - 1/totalRows
  const vMax = 1 - rowIndex / totalRows;
  const vMin = 1 - (rowIndex + 1) / totalRows;
  for (let i = 0; i < uv.count; i += 1) {
    const v = uv.getY(i);
    uv.setY(i, v > 0.5 ? vMax : vMin);
  }
  if (rotY !== 0) geo.rotateY(rotY);
  geo.translate(x, y, z);
  return geo;
}

function isOnRoadCorridor(x: number, z: number, pad = 2.5): boolean {
  const blvdHalf = 11 + pad;
  const alleyHalf = 5 + pad;
  if (
    Math.abs(x + 200) < blvdHalf ||
    Math.abs(x) < blvdHalf ||
    Math.abs(x - 200) < blvdHalf ||
    Math.abs(z + 200) < blvdHalf ||
    Math.abs(z) < blvdHalf ||
    Math.abs(z - 200) < blvdHalf
  ) {
    return true;
  }
  if (
    Math.abs(x + 100) < alleyHalf ||
    Math.abs(x - 100) < alleyHalf ||
    Math.abs(z + 100) < alleyHalf ||
    Math.abs(z - 100) < alleyHalf
  ) {
    return true;
  }
  return false;
}

function isNearKeyZone(layout: CityLayout, x: number, z: number, minDist = 7.5): boolean {
  const pts: Vec2[] = [
    layout.playerStart,
    layout.bailHouseRespawn,
    layout.mpStagePos,
    layout.soapboxPos,
    layout.railingsPos,
    ...layout.safeHouses.map((s) => s.entryPos),
    ...layout.vehicleSpawns.map((v) => v.position),
    ...layout.pillarBoxes.map((p) => p.position),
    ...layout.tramStops.map((t) => t.position),
  ];
  for (const p of pts) {
    if (Math.hypot(x - p.x, z - p.z) < minDist) {
      return true;
    }
  }
  return false;
}

export function buildEdwardianCity(
  layout: CityLayout,
  textures: ProceduralTextureSet,
): BuiltCity {
  const root = new THREE.Group();
  root.name = 'edwardian_city_root';

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const ownedTextures: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };
  const trackTex = <T extends THREE.Texture>(t: T): T => {
    ownedTextures.push(t);
    return t;
  };

  // --- 1. Golden-Hour Sky Dome & Warm Lighting (Zero Realtime Shadow Maps) ---
  const sky = createSkyDome();
  trackGeo(sky.geo);
  trackMat(sky.mat);
  root.add(sky.mesh);

  // Warm key light from the low sun + cool sky fill = painterly warm/cool contrast
  const hemiLight = new THREE.HemisphereLight('#c3d0ea', '#6e5a47', 0.9);
  hemiLight.position.set(0, 120, 0);
  root.add(hemiLight);

  const sunLight = new THREE.DirectionalLight('#ffcf8c', 1.45);
  sunLight.position.set(-190, 150, -130);
  root.add(sunLight);

  // Glowing low sun disc that follows the camera with the sky dome
  const sunTex = createSunTexture();
  if (sunTex) trackTex(sunTex);
  const sunMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: sunTex,
      color: '#ffffff',
      transparent: true,
      depthWrite: false,
      fog: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  const sunDisc = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(90, 90)), sunMat);
  sunDisc.name = 'low_evening_sun';
  sunDisc.renderOrder = -9;
  sunDisc.frustumCulled = false;
  root.add(sunDisc);

  // Drifting Low-Poly Edwardian Sky Clouds (1 InstancedMesh = +1 draw call)
  const cloudParts = [
    transformedBox(18, 4.5, 11, 0, 0, 0),
    transformedBox(12, 5.8, 9, -6, 2.2, 1),
    transformedBox(11, 4.8, 8.5, 6.5, 1.5, -1),
  ];
  const cloudGeo = trackGeo(mergeBufferGeometries(cloudParts));
  cloudParts.forEach((g) => g.dispose());
  const cloudMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: '#fff0dc',
      fog: false,
      transparent: true,
      opacity: 0.92,
    }),
  );
  const cloudCount = 16;
  const cloudInst = new THREE.InstancedMesh(cloudGeo, cloudMat, cloudCount);
  cloudInst.name = 'edwardian_drifting_clouds';
  cloudInst.frustumCulled = false;
  const cloudSpecs: { x: number; y: number; z: number; sx: number; sy: number; sz: number; speed: number }[] = [];
  const cloudDummy = new THREE.Object3D();
  for (let i = 0; i < cloudCount; i += 1) {
    const angle = (i / cloudCount) * Math.PI * 2;
    const radius = 150 + (i % 4) * 58;
    const spec = {
      x: Math.cos(angle) * radius,
      y: 92 + (i % 5) * 14,
      z: Math.sin(angle) * radius,
      sx: 1.0 + (i % 3) * 0.45,
      sy: 0.85 + (i % 2) * 0.3,
      sz: 0.95 + ((i + 1) % 3) * 0.35,
      speed: 2.2 + (i % 4) * 0.75,
    };
    cloudSpecs.push(spec);
    cloudDummy.position.set(spec.x, spec.y, spec.z);
    cloudDummy.scale.set(spec.sx, spec.sy, spec.sz);
    cloudDummy.updateMatrix();
    cloudInst.setMatrixAt(i, cloudDummy.matrix);
  }
  cloudInst.instanceMatrix.needsUpdate = true;
  root.add(cloudInst);

  // --- 2. Ground Base & Textured Edinburgh Flagstone Pavements ---
  const groundGeo = trackGeo(new THREE.PlaneGeometry(WORLD_HALF_SIZE * 2 + 120, WORLD_HALF_SIZE * 2 + 120));
  groundGeo.rotateX(-Math.PI / 2);
  const groundMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.pavement,
      normalMap: textures.pavementNormal,
      normalScale: new THREE.Vector2(0.7, 0.7),
      color: '#e8dec8',
      roughness: 0.88,
      metalness: 0.04,
    }),
  );
  const groundMesh = new THREE.Mesh(groundGeo, groundMat);
  groundMesh.position.y = 0;
  root.add(groundMesh);

  // Princes Gardens & Market Square Civic Aprons (merged green grass lawns)
  const grassParts: THREE.BufferGeometry[] = [];
  const grassRects = [
    // Princes Gardens central lawns around the Gothic Monument
    { x: -147, z: -147, w: 68, d: 68 },
    // Princes Parade north verge strip
    { x: -147, z: -214, w: 72, d: 6 },
    // Parliament Square ceremonial green lawn
    { x: 150, z: 148, w: 58, d: 52 },
    // Market Square pocket garden
    { x: 150, z: -22, w: 42, d: 18 },
  ];
  for (const r of grassRects) {
    const p = new THREE.PlaneGeometry(r.w, r.d);
    const uv = p.getAttribute('uv');
    for (let i = 0; i < uv.count; i += 1) {
      uv.setXY(i, uv.getX(i) * (r.w / 24), uv.getY(i) * (r.d / 24));
    }
    p.rotateX(-Math.PI / 2);
    p.translate(r.x, 0.04, r.z);
    grassParts.push(p);
  }
  const grassGeo = trackGeo(mergeBufferGeometries(grassParts));
  grassParts.forEach((g) => g.dispose());
  const grassMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.gardenGrass,
      normalMap: textures.gardenGrassNormal,
      normalScale: new THREE.Vector2(0.5, 0.5),
      roughness: 0.94,
      metalness: 0.0,
    }),
  );
  root.add(new THREE.Mesh(grassGeo, grassMat));

  // --- 3. Cobblestone Boulevards & Alleys (Merged Single Draw Call!) ---
  const roadParts: THREE.BufferGeometry[] = [];
  for (const seg of layout.roads) {
    const length = Math.abs(seg.to - seg.from);
    const mid = (seg.from + seg.to) / 2;
    const isX = seg.axis === 'x';
    const w = isX ? length : seg.width;
    const d = isX ? seg.width : length;
    const plane = new THREE.PlaneGeometry(w, d);
    const uv = plane.getAttribute('uv');
    for (let i = 0; i < uv.count; i += 1) {
      uv.setXY(i, uv.getX(i) * (w / 10), uv.getY(i) * (d / 10));
    }
    plane.rotateX(-Math.PI / 2);
    plane.translate(isX ? mid : seg.center, seg.isAlley ? 0.07 : 0.09, isX ? seg.center : mid);
    roadParts.push(plane);
  }
  const roadGeo = trackGeo(mergeBufferGeometries(roadParts));
  roadParts.forEach((g) => g.dispose());
  const roadMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.cobblestone,
      normalMap: textures.cobblestoneNormal,
      normalScale: new THREE.Vector2(1.1, 1.1),
      roughness: 0.72,
      metalness: 0.08,
    }),
  );
  root.add(new THREE.Mesh(roadGeo, roadMat));

  // 3b. Raised Granite Curbs & Stone Crosswalks Along Major Boulevards (1 Merged Draw Call!)
  const curbParts: THREE.BufferGeometry[] = [];
  const blvdCenters = [-200, 0, 200];
  const crossSpans: [number, number][] = [
    [-286, -212],
    [-188, -12],
    [12, 188],
    [212, 286],
  ];
  for (const c of blvdCenters) {
    for (const [a, b] of crossSpans) {
      const len = b - a;
      const mid = (a + b) / 2;
      // X-axis boulevard curbs (north & south granite kerbstones)
      curbParts.push(transformedBox(len, 0.16, 0.65, mid, 0.08, c - 11.3));
      curbParts.push(transformedBox(len, 0.16, 0.65, mid, 0.08, c + 11.3));
      // Z-axis boulevard curbs (west & east granite kerbstones)
      curbParts.push(transformedBox(0.65, 0.16, len, c - 11.3, 0.08, mid));
      curbParts.push(transformedBox(0.65, 0.16, len, c + 11.3, 0.08, mid));
    }
  }
  // Stone pedestrian crosswalk bands at the 9 main boulevard intersections
  for (const ix of blvdCenters) {
    for (const iz of blvdCenters) {
      for (const offset of [-13.5, 13.5]) {
        for (const s of [-6, 0, 6]) {
          curbParts.push(transformedBox(2.4, 0.05, 2.2, ix + offset, 0.105, iz + s));
          curbParts.push(transformedBox(2.2, 0.05, 2.4, ix + s, 0.105, iz + offset));
        }
      }
    }
  }
  const curbGeo = trackGeo(mergeBufferGeometries(curbParts));
  curbParts.forEach((g) => g.dispose());
  const curbMat = trackMat(new THREE.MeshLambertMaterial({ color: '#d8ccb6' }));
  root.add(new THREE.Mesh(curbGeo, curbMat));

  // --- 4. Continuous Tram Rail Ribbon Along layout.tramLoopPoints (1 Draw Call!) ---
  const tramSamples = 180;
  const railHalfW = 2.4;
  const tramPositions: number[] = [];
  const tramNormals: number[] = [];
  const tramUvs: number[] = [];
  let accumDist = 0;
  let prevSample = sampleClosedSpline(layout.tramLoopPoints, 0);

  const ringPts: { lx: number; lz: number; rx: number; rz: number; v: number }[] = [];
  for (let i = 0; i <= tramSamples; i += 1) {
    const t = i / tramSamples;
    const s = sampleClosedSpline(layout.tramLoopPoints, t);
    if (i > 0) {
      accumDist += Math.hypot(s.x - prevSample.x, s.z - prevSample.z);
    }
    prevSample = s;
    // Perpendicular right vector to heading (dx = sin(h), dz = cos(h)) -> right = (cos(h), -sin(h))
    const rxDir = Math.cos(s.heading);
    const rzDir = -Math.sin(s.heading);
    ringPts.push({
      lx: s.x - rxDir * railHalfW,
      lz: s.z - rzDir * railHalfW,
      rx: s.x + rxDir * railHalfW,
      rz: s.z + rzDir * railHalfW,
      v: accumDist / 7,
    });
  }
  for (let i = 0; i < tramSamples; i += 1) {
    const a = ringPts[i];
    const b = ringPts[i + 1];
    const y = 0.13;
    // Triangle 1: aL, bL, aR
    tramPositions.push(a.lx, y, a.lz, b.lx, y, b.lz, a.rx, y, a.rz);
    tramNormals.push(0, 1, 0, 0, 1, 0, 0, 1, 0);
    tramUvs.push(0, a.v, 0, b.v, 1, a.v);
    // Triangle 2: bL, bR, aR
    tramPositions.push(b.lx, y, b.lz, b.rx, y, b.rz, a.rx, y, a.rz);
    tramNormals.push(0, 1, 0, 0, 1, 0, 0, 1, 0);
    tramUvs.push(0, b.v, 1, b.v, 1, a.v);
  }
  const tramRibbonGeo = trackGeo(new THREE.BufferGeometry());
  tramRibbonGeo.setAttribute('position', new THREE.Float32BufferAttribute(tramPositions, 3));
  tramRibbonGeo.setAttribute('normal', new THREE.Float32BufferAttribute(tramNormals, 3));
  tramRibbonGeo.setAttribute('uv', new THREE.Float32BufferAttribute(tramUvs, 2));
  const tramRibbonMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.tramRail,
      normalMap: textures.tramRailNormal,
      normalScale: new THREE.Vector2(1.15, 1.15),
      roughness: 0.58,
      metalness: 0.18,
    }),
  );
  root.add(new THREE.Mesh(tramRibbonGeo, tramRibbonMat));

  // --- 5. Instanced Buildings Grouped by Style + Pitched Slate Roofs + Contact Shadows ---
  const byStyle: Record<'sandstone' | 'red_brick' | 'shopfront' | 'landmark', AABB2D[]> = {
    sandstone: [],
    red_brick: [],
    shopfront: [],
    landmark: [],
  };
  for (const b of layout.buildings) {
    byStyle[b.style].push(b);
  }

  const unitBox = trackGeo(new THREE.BoxGeometry(1, 1, 1));
  const unitRoof = trackGeo(new THREE.ConeGeometry(Math.SQRT1_2, 1, 4));
  unitRoof.rotateY(Math.PI / 4);
  const unitShadow = trackGeo(new THREE.PlaneGeometry(1, 1));
  unitShadow.rotateX(-Math.PI / 2);

  const sandstoneMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.sandstone,
      normalMap: textures.sandstoneNormal,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughness: 0.88,
      metalness: 0.04,
    }),
  );
  const redBrickMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.redBrick,
      normalMap: textures.redBrickNormal,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughness: 0.86,
      metalness: 0.04,
    }),
  );
  const shopfrontMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.shopfront,
      normalMap: textures.shopfrontNormal,
      normalScale: new THREE.Vector2(0.8, 0.8),
      roughness: 0.68,
      metalness: 0.08,
    }),
  );
  const landmarkBaseMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.sandstone,
      normalMap: textures.sandstoneNormal,
      normalScale: new THREE.Vector2(0.85, 0.85),
      color: '#f3e7cf',
      roughness: 0.84,
      metalness: 0.05,
    }),
  );
  const slateRoofMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.slateRoof,
      normalMap: textures.slateRoofNormal,
      normalScale: new THREE.Vector2(1.0, 1.0),
      roughness: 0.72,
      metalness: 0.1,
    }),
  );
  const shadowMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: '#1b1614',
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    }),
  );

  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  const districtTint = new THREE.Color();

  function addBuildingInstances(
    list: readonly AABB2D[],
    mat: THREE.Material,
    tints: readonly string[],
    heightScaleFn?: (b: AABB2D) => number,
  ): void {
    if (list.length === 0) return;
    const inst = new THREE.InstancedMesh(unitBox, mat, list.length);
    list.forEach((b, i) => {
      const w = b.maxX - b.minX;
      const d = b.maxZ - b.minZ;
      const h = heightScaleFn ? heightScaleFn(b) : b.height;
      dummy.position.set((b.minX + b.maxX) / 2, h / 2, (b.minZ + b.maxZ) / 2);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(w, h, d);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
      tint.set(tints[i % tints.length]);
      districtTint.set(DISTRICT_STONE_TINT[b.district] ?? '#ffffff');
      tint.multiply(districtTint);
      inst.setColorAt(i, tint);
    });
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    root.add(inst);
  }

  addBuildingInstances(byStyle.sandstone, sandstoneMat, ['#fff8ec', '#f2e6cf', '#e9d8bc']);
  addBuildingInstances(byStyle.red_brick, redBrickMat, ['#ffffff', '#f2d9d4', '#e8cfc8']);
  addBuildingInstances(byStyle.shopfront, shopfrontMat, ['#fffaf0', '#f4ebd9', '#ebe3d5']);
  // For landmarks, use lower sculpted base footprints so bespoke spires/arches crown them cleanly
  const landmarkBases = byStyle.landmark.filter(
    (b) => b.landmarkId !== 'assembly_arch' && b.landmarkId !== 'princes_monument',
  );
  addBuildingInstances(
    landmarkBases,
    landmarkBaseMat,
    ['#fff3da', '#f0dec0', '#e8d4b4'],
    (b) => {
      if (b.landmarkId === 'parliament_palace') return 18;
      if (b.landmarkId === 'market_clocktower') return 26;
      return b.height;
    },
  );

  // Pitched slate roofs over non-landmark buildings
  const nonLandmarks = [...byStyle.sandstone, ...byStyle.red_brick, ...byStyle.shopfront];
  const roofInst = new THREE.InstancedMesh(unitRoof, slateRoofMat, nonLandmarks.length);
  nonLandmarks.forEach((b, i) => {
    const w = b.maxX - b.minX + 1.2;
    const d = b.maxZ - b.minZ + 1.2;
    const roofH = Math.min(5.5, Math.max(2.6, Math.min(w, d) * 0.14));
    dummy.position.set((b.minX + b.maxX) / 2, b.height + roofH / 2, (b.minZ + b.maxZ) / 2);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(w, roofH, d);
    dummy.updateMatrix();
    roofInst.setMatrixAt(i, dummy.matrix);
  });
  roofInst.instanceMatrix.needsUpdate = true;
  root.add(roofInst);

  // Ground ambient contact shadows under every building
  const contactShadowInst = new THREE.InstancedMesh(unitShadow, shadowMat, layout.buildings.length);
  layout.buildings.forEach((b, i) => {
    const w = b.maxX - b.minX + 3.4;
    const d = b.maxZ - b.minZ + 3.4;
    dummy.position.set((b.minX + b.maxX) / 2 + 1.1, 0.025, (b.minZ + b.maxZ) / 2 + 1.1);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(w, 1, d);
    dummy.updateMatrix();
    contactShadowInst.setMatrixAt(i, dummy.matrix);
  });
  contactShadowInst.instanceMatrix.needsUpdate = true;
  root.add(contactShadowInst);

  // v2.2 Fake ambient occlusion: a soft dark band at the foot of every wall (1 draw call)
  const wallShadeTex = createWallBaseShadeTexture();
  if (wallShadeTex) trackTex(wallShadeTex);
  const wallBandGeo = trackGeo(new THREE.CylinderGeometry(Math.SQRT1_2, Math.SQRT1_2, 1, 4, 1, true));
  wallBandGeo.rotateY(Math.PI / 4);
  const wallBandMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: '#1d140f',
      alphaMap: wallShadeTex,
      transparent: true,
      depthWrite: false,
      opacity: wallShadeTex ? 1 : 0.25,
    }),
  );
  const wallBandInst = new THREE.InstancedMesh(wallBandGeo, wallBandMat, layout.buildings.length);
  wallBandInst.name = 'wall_base_ao_band';
  layout.buildings.forEach((b, i) => {
    const w = b.maxX - b.minX + 0.08;
    const d = b.maxZ - b.minZ + 0.08;
    const bandH = 2.6;
    dummy.position.set((b.minX + b.maxX) / 2, bandH / 2 + 0.01, (b.minZ + b.maxZ) / 2);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(w, bandH, d);
    dummy.updateMatrix();
    wallBandInst.setMatrixAt(i, dummy.matrix);
  });
  wallBandInst.instanceMatrix.needsUpdate = true;
  root.add(wallBandInst);

  // --- 6. Iconic Architectural Flourishes for All 8 Landmarks (Merged by Material) ---
  const stoneTrimGeos: THREE.BufferGeometry[] = [];
  const darkSlateGeos: THREE.BufferGeometry[] = [];
  const goldAccentGeos: THREE.BufferGeometry[] = [];
  const purpleAccentGeos: THREE.BufferGeometry[] = [];
  const greenAccentGeos: THREE.BufferGeometry[] = [];
  const woodAccentGeos: THREE.BufferGeometry[] = [];
  const clockFaceGeos: THREE.BufferGeometry[] = [];
  const glowLampGeos: THREE.BufferGeometry[] = [];

  const findLandmark = (id: string) => layout.buildings.find((b) => b.landmarkId === id);

  // 6a. Parliament Palace (Neo-Gothic wings + Big Ben Clocktower Spire)
  const parl = findLandmark('parliament_palace');
  if (parl) {
    const cx = (parl.minX + parl.maxX) / 2;
    const cz = (parl.minZ + parl.maxZ) / 2;
    // Steep palace roof & central lantern
    darkSlateGeos.push(transformedBox(parl.maxX - parl.minX - 2, 3.2, parl.maxZ - parl.minZ - 2, cx, 19.6, cz));
    // Grand Clocktower rising at NW corner facing Parliament Square
    const tx = parl.minX + 10;
    const tz = parl.minZ + 10;
    stoneTrimGeos.push(transformedBox(12, 34, 12, tx, 17, tz));
    stoneTrimGeos.push(transformedBox(13.4, 2, 13.4, tx, 27, tz));
    stoneTrimGeos.push(transformedBox(13.4, 1.8, 13.4, tx, 34.5, tz));
    // Gothic Spire Roof & Golden Pinnacle
    darkSlateGeos.push(transformedCone(8.4, 11, 4, tx, 40.5, tz, Math.PI / 4));
    goldAccentGeos.push(transformedCylinder(0.25, 0.7, 4.5, 6, tx, 47.5, tz));
    // 4 Illuminated Clock Faces on Parliament Clocktower
    const dialOffsets: [number, number, number][] = [
      [0, 6.15, 0],
      [0, -6.15, Math.PI],
      [-6.15, 0, -Math.PI / 2],
      [6.15, 0, Math.PI / 2],
    ];
    for (const [dx, dz, ry] of dialOffsets) {
      const cf = new THREE.PlaneGeometry(7.2, 7.2);
      cf.rotateY(ry);
      cf.translate(tx + dx, 30.8, tz + dz);
      clockFaceGeos.push(cf);
    }
    // Corner Gothic Turrets
    for (const [ox, oz] of [
      [parl.maxX - 4, parl.minZ + 4],
      [parl.minX + 4, parl.maxZ - 4],
      [parl.maxX - 4, parl.maxZ - 4],
    ]) {
      stoneTrimGeos.push(transformedBox(5.5, 26, 5.5, ox, 13, oz));
      darkSlateGeos.push(transformedCone(4.2, 7.5, 4, ox, 29.7, oz, Math.PI / 4));
      goldAccentGeos.push(transformedCylinder(0.15, 0.35, 2.2, 5, ox, 34.2, oz));
    }
    // Ceremonial West Portico Columns facing Parliament Square
    for (let z = parl.minZ + 16; z <= parl.maxZ - 14; z += 8) {
      stoneTrimGeos.push(transformedCylinder(0.8, 0.9, 12, 8, parl.minX - 0.8, 6, z));
    }
  }

  // 6b. Princes Gothic Monument (Edinburgh Scott-Monument inspired stepped Gothic Spire!)
  const mon = findLandmark('princes_monument');
  if (mon) {
    const cx = (mon.minX + mon.maxX) / 2;
    const cz = (mon.minZ + mon.maxZ) / 2;
    // Procedural fallback kept in its own group so sculpted scott_monument.glb swaps in cleanly
    const monFallback = new THREE.Group();
    const monStoneParts: THREE.BufferGeometry[] = [
      transformedBox(18, 2.4, 18, cx, 1.2, cz),
      transformedBox(8.2, 8.0, 8.2, cx, 24.2, cz),
    ];
    const monSlateParts: THREE.BufferGeometry[] = [
      transformedBox(11.5, 8.5, 11.5, cx, 16.5, cz),
      transformedCone(6.4, 13.5, 4, cx, 34.8, cz, Math.PI / 4),
    ];
    for (const [ox, oz] of [
      [-6.2, -6.2],
      [6.2, -6.2],
      [-6.2, 6.2],
      [6.2, 6.2],
    ]) {
      monStoneParts.push(transformedBox(3.4, 14, 3.4, cx + ox, 9.4, cz + oz));
      monSlateParts.push(transformedCone(2.4, 5.5, 4, cx + ox, 19.1, cz + oz, Math.PI / 4));
    }
    const monStoneGeo = trackGeo(mergeBufferGeometries(monStoneParts));
    monStoneParts.forEach((g) => g.dispose());
    const monSlateGeo = trackGeo(mergeBufferGeometries(monSlateParts));
    monSlateParts.forEach((g) => g.dispose());
    monFallback.add(
      new THREE.Mesh(monStoneGeo, trackMat(new THREE.MeshLambertMaterial({ color: '#eadcc3' }))),
      new THREE.Mesh(monSlateGeo, trackMat(new THREE.MeshLambertMaterial({ map: textures.slateRoof, color: '#5c6a7d' }))),
    );
    root.add(monFallback);

    void loadSculptedModel('scott_monument').then((asset) => {
      if (!asset) return;
      const clone = asset.scene.clone(true);
      clone.position.set(cx, 0, cz);
      attachGroupOutlines(clone, 0.08);
      root.add(clone);
      monFallback.visible = false;
    });
  }

  // 6c. Market Clocktower + Soapbox Podium
  const mct = findLandmark('market_clocktower');
  if (mct) {
    const cx = (mct.minX + mct.maxX) / 2;
    const cz = (mct.minZ + mct.maxZ) / 2;
    stoneTrimGeos.push(transformedBox(19.6, 1.8, 19.6, cx, 26.2, cz));
    darkSlateGeos.push(transformedCone(13.2, 9.5, 4, cx, 31.8, cz, Math.PI / 4));
    goldAccentGeos.push(transformedCylinder(0.2, 0.5, 3.6, 6, cx, 37.8, cz));
    // 4 Clock Dials
    const mDials: [number, number, number][] = [
      [0, 9.15, 0],
      [0, -9.15, Math.PI],
      [-9.15, 0, -Math.PI / 2],
      [9.15, 0, Math.PI / 2],
    ];
    for (const [dx, dz, ry] of mDials) {
      const cf = new THREE.PlaneGeometry(7.6, 7.6);
      cf.rotateY(ry);
      cf.translate(cx + dx, 20.5, cz + dz);
      clockFaceGeos.push(cf);
    }
  }
  // Wooden Soapbox Podium at layout.soapboxPos (Market Square)
  woodAccentGeos.push(transformedBox(2.6, 0.7, 2.6, layout.soapboxPos.x, 0.35, layout.soapboxPos.z));
  woodAccentGeos.push(transformedBox(1.8, 0.45, 1.8, layout.soapboxPos.x, 0.92, layout.soapboxPos.z));
  greenAccentGeos.push(transformedBox(2.7, 0.18, 2.7, layout.soapboxPos.x, 0.72, layout.soapboxPos.z));

  // MP Speech Stage at layout.mpStagePos (Parliament Square)
  woodAccentGeos.push(transformedBox(7.2, 0.85, 4.4, layout.mpStagePos.x, 0.42, layout.mpStagePos.z));
  woodAccentGeos.push(transformedBox(1.2, 1.35, 0.9, layout.mpStagePos.x, 1.5, layout.mpStagePos.z - 1.1));
  purpleAccentGeos.push(transformedBox(7.4, 0.25, 4.6, layout.mpStagePos.x, 0.88, layout.mpStagePos.z));

  // 6d. Fleet Press Hall (Victorian sawtooth skylight roof & gilded cornice)
  const fleet = findLandmark('fleet_press_hall');
  if (fleet) {
    const cx = (fleet.minX + fleet.maxX) / 2;
    const cz = (fleet.minZ + fleet.maxZ) / 2;
    stoneTrimGeos.push(transformedBox(fleet.maxX - fleet.minX + 1.4, 1.4, fleet.maxZ - fleet.minZ + 1.4, cx, fleet.height + 0.4, cz));
    for (let z = fleet.minZ + 8; z <= fleet.maxZ - 8; z += 12) {
      darkSlateGeos.push(transformedBox(fleet.maxX - fleet.minX - 6, 3.2, 6.5, cx, fleet.height + 2.4, z));
    }
    goldAccentGeos.push(transformedBox(22, 1.1, 1.1, cx, 7.6, fleet.maxZ + 0.55));
  }

  // 6e. WSPU HQ & Tea Rooms (Purple-White-Green Awning + Flagpoles + Safe House Lamp)
  const wspu = findLandmark('wspu_hq');
  if (wspu) {
    const cx = (wspu.minX + wspu.maxX) / 2;
    const cz = (wspu.minZ + wspu.maxZ) / 2;
    darkSlateGeos.push(transformedCone(24, 5.2, 4, cx, wspu.height + 2.6, cz, Math.PI / 4));
    // Tricolour Front Awning over Tea Rooms entrance (south face z = -42)
    purpleAccentGeos.push(transformedBox(26, 0.9, 3.6, cx, 5.4, wspu.maxZ + 1.8));
    greenAccentGeos.push(transformedBox(26, 0.35, 3.8, cx, 4.85, wspu.maxZ + 1.85));
    // Roof Flagpoles
    goldAccentGeos.push(transformedCylinder(0.14, 0.18, 9, 6, cx - 12, wspu.height + 4.5, wspu.maxZ - 2));
    goldAccentGeos.push(transformedCylinder(0.14, 0.18, 9, 6, cx + 12, wspu.height + 4.5, wspu.maxZ - 2));
    purpleAccentGeos.push(transformedBox(4.8, 2.2, 0.2, cx - 9.6, wspu.height + 7.4, wspu.maxZ - 2));
    greenAccentGeos.push(transformedBox(4.8, 2.2, 0.2, cx + 14.4, wspu.height + 7.4, wspu.maxZ - 2));
    // Warm Safe House Entrance Lantern
    glowLampGeos.push(transformedBox(1.6, 1.6, 1.6, cx, 6.8, wspu.maxZ + 1.1));
  }

  // 6f. Dr Elsie Inglis's Bookshop (Green Edwardian Awning + Safe House Lantern)
  const book = findLandmark('bookshop');
  if (book) {
    const cx = (book.minX + book.maxX) / 2;
    const cz = (book.minZ + book.maxZ) / 2;
    darkSlateGeos.push(transformedCone(22, 4.6, 4, cx, book.height + 2.3, cz, Math.PI / 4));
    // East facade faces entryPos (-214, -158)
    greenAccentGeos.push(transformedBox(3.4, 0.9, 20, book.maxX + 1.7, 5.2, cz));
    goldAccentGeos.push(transformedBox(3.5, 0.28, 20.2, book.maxX + 1.75, 4.7, cz));
    glowLampGeos.push(transformedBox(1.5, 1.5, 1.5, book.maxX + 1.1, 6.6, cz));
  }

  // 6g. Royal Mile Assembly Arch (Ceremonial Triumphal Stone Arch!)
  const arch = findLandmark('assembly_arch');
  if (arch) {
    const cx = (arch.minX + arch.maxX) / 2;
    const cz = (arch.minZ + arch.maxZ) / 2;
    const w = arch.maxX - arch.minX;
    const d = arch.maxZ - arch.minZ;
    // Left and Right Massive Piers + Top Entablature + Pediment + Tricolour Banner Crest
    stoneTrimGeos.push(transformedBox(7.2, 15.5, d, arch.minX + 3.6, 7.75, cz));
    stoneTrimGeos.push(transformedBox(7.2, 15.5, d, arch.maxX - 3.6, 7.75, cz));
    stoneTrimGeos.push(transformedBox(w + 1.6, 4.8, d + 1.4, cx, 17.6, cz));
    darkSlateGeos.push(transformedBox(w - 2, 2.2, d - 2, cx, 21.1, cz));
    purpleAccentGeos.push(transformedBox(12, 2.2, 0.6, cx, 17.6, arch.maxZ + 0.8));
    greenAccentGeos.push(transformedBox(12, 0.9, 0.65, cx, 16.0, arch.maxZ + 0.8));
    goldAccentGeos.push(transformedCylinder(0.25, 0.5, 4, 6, cx, 23.6, cz));
  }

  // 6h. Calton Bail House & Police Station (Civic Pediment + Iconic Blue Constabulary Lamp)
  const bail = findLandmark('calton_bail_house');
  if (bail) {
    const cx = (bail.minX + bail.maxX) / 2;
    const cz = (bail.minZ + bail.maxZ) / 2;
    darkSlateGeos.push(transformedBox(bail.maxX - bail.minX - 2, 2.4, bail.maxZ - bail.minZ - 2, cx, bail.height + 1.2, cz));
    stoneTrimGeos.push(transformedBox(16, 4.2, 3.2, cx, 14.5, bail.maxZ + 0.8));
    stoneTrimGeos.push(transformedCylinder(0.75, 0.85, 11, 8, cx - 5.5, 5.5, bail.maxZ + 1.2));
    stoneTrimGeos.push(transformedCylinder(0.75, 0.85, 11, 8, cx + 5.5, 5.5, bail.maxZ + 1.2));
    // Glowing iconic Edwardian Blue Police Station Lamp
    const blueLampGeo = trackGeo(new THREE.SphereGeometry(0.95, 10, 8));
    const blueLampMat = trackMat(new THREE.MeshBasicMaterial({ color: '#3b82f6' }));
    const blueLamp = new THREE.Mesh(blueLampGeo, blueLampMat);
    blueLamp.position.set(cx, 6.8, bail.maxZ + 2.2);
    root.add(blueLamp);
  }

  // Flush merged landmark meshes (8 draw calls total for all 8 landmarks!)
  const addMerged = (list: THREE.BufferGeometry[], mat: THREE.Material) => {
    if (list.length === 0) return;
    const geo = trackGeo(mergeBufferGeometries(list));
    list.forEach((g) => g.dispose());
    root.add(new THREE.Mesh(geo, mat));
  };

  addMerged(stoneTrimGeos, trackMat(new THREE.MeshLambertMaterial({ color: '#e5d4b1' })));
  addMerged(darkSlateGeos, trackMat(new THREE.MeshLambertMaterial({ map: textures.slateRoof, color: '#5c6a7d' })));
  addMerged(goldAccentGeos, trackMat(new THREE.MeshLambertMaterial({ color: '#f0b429' })));
  addMerged(purpleAccentGeos, trackMat(new THREE.MeshLambertMaterial({ color: '#6a1b9a' })));
  addMerged(greenAccentGeos, trackMat(new THREE.MeshLambertMaterial({ color: '#1b7a43' })));
  addMerged(woodAccentGeos, trackMat(new THREE.MeshLambertMaterial({ color: '#7a4f2b' })));
  const clockTex = trackTex(createClockFaceTexture());
  addMerged(clockFaceGeos, trackMat(new THREE.MeshBasicMaterial({ map: clockTex })));
  addMerged(glowLampGeos, trackMat(new THREE.MeshBasicMaterial({ color: '#ffe599' })));

  // --- 7. Wall Poster Decals (textures.posterVotes) on hasPosterWall Buildings (1 Draw Call!) ---
  const posterBuildings = layout.buildings.filter((b) => b.hasPosterWall);
  const posterTransforms: { x: number; y: number; z: number; rotY: number }[] = [];
  for (const b of posterBuildings) {
    const cx = (b.minX + b.maxX) / 2;
    const cz = (b.minZ + b.maxZ) / 2;
    // Place poster on street-facing south and/or east facade
    posterTransforms.push({ x: cx, y: 4.4, z: b.maxZ + 0.16, rotY: 0 });
    if (b.maxX - b.minX > 36) {
      posterTransforms.push({ x: b.maxX + 0.16, y: 4.4, z: cz, rotY: Math.PI / 2 });
    }
  }
  if (posterTransforms.length > 0) {
    const posterQuadGeo = trackGeo(new THREE.PlaneGeometry(3.4, 5.1));
    const posterMat = trackMat(new THREE.MeshLambertMaterial({ map: textures.posterVotes }));
    const posterInst = new THREE.InstancedMesh(posterQuadGeo, posterMat, posterTransforms.length);
    posterTransforms.forEach((pt, i) => {
      dummy.position.set(pt.x, pt.y, pt.z);
      dummy.rotation.set(0, pt.rotY, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      posterInst.setMatrixAt(i, dummy.matrix);
    });
    posterInst.instanceMatrix.needsUpdate = true;
    root.add(posterInst);
  }

  // --- 8. Instanced Street Furniture (Gaslamps, Trees, Benches, Pillar Boxes, Railings, Tram Stops) ---
  // 8a. Cast-Iron Edwardian Gaslamps along main boulevards
  const lampPositions: Vec2[] = [];
  for (const coord of [-260, -218, -165, -118, -60, -20, 20, 60, 118, 165, 218, 260]) {
    const candidates: Vec2[] = [
      { x: coord, z: -187 },
      { x: coord, z: 13 },
      { x: coord, z: 187 },
      { x: -187, z: coord },
      { x: 13, z: coord },
      { x: 187, z: coord },
    ];
    for (const c of candidates) {
      if (
        !isOnRoadCorridor(c.x, c.z, 0.5) &&
        !isPointInSolidBuilding(c.x, c.z, 1.4, 0) &&
        !isNearKeyZone(layout, c.x, c.z, 5.5)
      ) {
        lampPositions.push(c);
      }
    }
  }
  let lampHaloMat: THREE.MeshBasicMaterial | null = null;
  let lampHalosMesh: THREE.InstancedMesh | null = null;
  if (lampPositions.length > 0) {
    const postGeo = trackGeo(new THREE.CylinderGeometry(0.14, 0.24, 5.2, 6));
    const headGeo = trackGeo(new THREE.CylinderGeometry(0.45, 0.28, 0.85, 6));
    const haloGeo = trackGeo(new THREE.OctahedronGeometry(1.35, 0));
    const ironMat = trackMat(new THREE.MeshLambertMaterial({ color: '#22262e' }));
    const lanternMat = trackMat(new THREE.MeshBasicMaterial({ color: '#ffdf8c' }));
    lampHaloMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: '#ffcf5e',
        transparent: true,
        opacity: 0.36,
        depthWrite: false,
      }),
    );
    const lampPosts = new THREE.InstancedMesh(postGeo, ironMat, lampPositions.length);
    const lampHeads = new THREE.InstancedMesh(headGeo, lanternMat, lampPositions.length);
    const lampHalos = new THREE.InstancedMesh(haloGeo, lampHaloMat, lampPositions.length);
    lampHalos.visible = false; // Lit prominently during twilight vigils; saves transparent overdraw in golden hour
    lampHalosMesh = lampHalos;
    lampPositions.forEach((p, i) => {
      dummy.position.set(p.x, 2.6, p.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      lampPosts.setMatrixAt(i, dummy.matrix);

      dummy.position.set(p.x, 5.45, p.z);
      dummy.updateMatrix();
      lampHeads.setMatrixAt(i, dummy.matrix);

      dummy.position.set(p.x, 5.5, p.z);
      dummy.updateMatrix();
      lampHalos.setMatrixAt(i, dummy.matrix);
    });
    lampPosts.instanceMatrix.needsUpdate = true;
    lampHeads.instanceMatrix.needsUpdate = true;
    lampHalos.instanceMatrix.needsUpdate = true;
    root.add(lampPosts, lampHeads, lampHalos);

    // Remastered 3.0: Stream sculpted Victorian cast-iron gaslamp GLB (1 instanced draw call!)
    upgradeInstancedMeshWithModel(lampPosts, 'victorian_gaslamp', {
      onApplied: () => {
        const ld = new THREE.Object3D();
        lampPositions.forEach((p, i) => {
          ld.position.set(p.x, 0, p.z);
          ld.rotation.set(0, 0, 0);
          ld.scale.set(1, 1, 1);
          ld.updateMatrix();
          lampPosts.setMatrixAt(i, ld.matrix);

          ld.position.set(p.x, 4.35, p.z);
          ld.updateMatrix();
          lampHalos.setMatrixAt(i, ld.matrix);
        });
        lampPosts.instanceMatrix.needsUpdate = true;
        lampHalos.instanceMatrix.needsUpdate = true;
        lampHeads.visible = false;
      },
    });
  }

  // 8b. Instanced Edwardian Park Trees (Princes Gardens, Parliament Square, Boulevards)
  const treePositions: Vec2[] = [];
  const rawTrees: Vec2[] = [
    // Princes Gardens perimeter grove
    { x: -176, z: -176 }, { x: -162, z: -176 }, { x: -130, z: -176 }, { x: -116, z: -176 },
    { x: -176, z: -158 }, { x: -176, z: -132 }, { x: -176, z: -118 },
    { x: -116, z: -156 }, { x: -116, z: -130 }, { x: -116, z: -118 },
    { x: -162, z: -118 }, { x: -132, z: -118 },
    // Princes Parade verge
    { x: -245, z: -216 }, { x: -165, z: -216 }, { x: -125, z: -216 }, { x: -55, z: -216 },
    // Parliament Square ceremonial oaks
    { x: 126, z: 126 }, { x: 170, z: 126 }, { x: 126, z: 170 }, { x: 170, z: 170 },
    { x: 148, z: 172 }, { x: 126, z: 148 },
    // Market Square & WSPU pocket trees
    { x: 128, z: -76 }, { x: 170, z: -76 }, { x: 170, z: -28 },
    { x: -182, z: -30 }, { x: -116, z: -78 }, { x: -72, z: 162 },
  ];
  for (const t of rawTrees) {
    if (
      !isOnRoadCorridor(t.x, t.z, 1.2) &&
      !isPointInSolidBuilding(t.x, t.z, 2.2, 0) &&
      !isNearKeyZone(layout, t.x, t.z, 6.2)
    ) {
      treePositions.push(t);
    }
  }
  if (treePositions.length > 0) {
    const trunkGeo = trackGeo(new THREE.CylinderGeometry(0.32, 0.48, 3.2, 6));
    const crownGeo = trackGeo(new THREE.DodecahedronGeometry(2.6, 0));
    const trunkMat = trackMat(new THREE.MeshLambertMaterial({ color: '#5c3c24' }));
    const crownMat = trackMat(new THREE.MeshLambertMaterial({ color: '#397843' }));
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treePositions.length);
    const crowns = new THREE.InstancedMesh(crownGeo, crownMat, treePositions.length);
    const greens = ['#336e3d', '#3f8248', '#4f8f4b', '#2e6338'];

    treePositions.forEach((p, i) => {
      const s = 0.85 + ((i * 37) % 35) / 100;
      dummy.position.set(p.x, 1.6 * s, p.z);
      dummy.rotation.set(0, i * 0.8, 0);
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);

      dummy.position.set(p.x, 4.5 * s, p.z);
      dummy.scale.set(s * 1.05, s * 1.15, s * 1.05);
      dummy.updateMatrix();
      crowns.setMatrixAt(i, dummy.matrix);
      tint.set(greens[i % greens.length]);
      crowns.setColorAt(i, tint);
    });
    trunks.instanceMatrix.needsUpdate = true;
    crowns.instanceMatrix.needsUpdate = true;
    if (crowns.instanceColor) crowns.instanceColor.needsUpdate = true;
    root.add(trunks, crowns);
  }

  // 8c. Instanced Park Benches (Princes Gardens & Market Square)
  const benchSpecs: { x: number; z: number; ry: number }[] = [
    { x: -162, z: -147, ry: Math.PI / 2 },
    { x: -132, z: -147, ry: -Math.PI / 2 },
    { x: -147, z: -164, ry: 0 },
    { x: -147, z: -126, ry: Math.PI },
    { x: 140, z: -22, ry: 0 },
    { x: 160, z: -22, ry: 0 },
    { x: 136, z: 162, ry: Math.PI },
    { x: 162, z: 162, ry: Math.PI },
  ];
  const benchGeoParts = [
    transformedBox(2.4, 0.14, 0.68, 0, 0.52, 0),
    transformedBox(2.4, 0.55, 0.12, 0, 0.86, -0.3),
    transformedBox(0.16, 0.52, 0.64, -1.0, 0.26, 0),
    transformedBox(0.16, 0.52, 0.64, 1.0, 0.26, 0),
  ];
  const benchGeo = trackGeo(mergeBufferGeometries(benchGeoParts));
  benchGeoParts.forEach((g) => g.dispose());
  const benchMat = trackMat(new THREE.MeshLambertMaterial({ color: '#6b4226' }));
  const benchInst = new THREE.InstancedMesh(benchGeo, benchMat, benchSpecs.length);
  benchSpecs.forEach((b, i) => {
    dummy.position.set(b.x, 0, b.z);
    dummy.rotation.set(0, b.ry, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    benchInst.setMatrixAt(i, dummy.matrix);
  });
  benchInst.instanceMatrix.needsUpdate = true;
  root.add(benchInst);
  attachInstancedOutline(benchInst, 0.028);
  upgradeInstancedMeshWithModel(benchInst, 'edinburgh_bench');

  // 8d. Iconic Red Royal Mail Pillar Boxes at every layout.pillarBoxes coordinate (1 Draw Call!)
  if (layout.pillarBoxes.length > 0) {
    const pbParts = [
      transformedCylinder(0.46, 0.5, 1.55, 10, 0, 0.78, 0),
      transformedCylinder(0.54, 0.54, 0.14, 10, 0, 1.58, 0),
      transformedCone(0.52, 0.28, 10, 0, 1.78, 0),
    ];
    const pbGeo = trackGeo(mergeBufferGeometries(pbParts));
    pbParts.forEach((g) => g.dispose());
    const pbMat = trackMat(new THREE.MeshLambertMaterial({ color: '#b81d24' }));
    const pbInst = new THREE.InstancedMesh(pbGeo, pbMat, layout.pillarBoxes.length);
    layout.pillarBoxes.forEach((pb, i) => {
      dummy.position.set(pb.position.x, 0, pb.position.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      pbInst.setMatrixAt(i, dummy.matrix);
    });
    pbInst.instanceMatrix.needsUpdate = true;
    root.add(pbInst);
    attachInstancedOutline(pbInst, 0.025);
    upgradeInstancedMeshWithModel(pbInst, 'edwardian_pillarbox');
  }

  // 8e. Wrought-Iron Parliament Railings near layout.railingsPos & Parliament Palace frontage
  const railingSegments: { x: number; z: number; ry: number }[] = [];
  // Iconic railing row just east of railingsPos (x=185, z=126..174) framing Parliament Square
  for (let z = 128; z <= 172; z += 4) {
    railingSegments.push({ x: 185, z, ry: Math.PI / 2 });
  }
  // Short north/south corner returns
  for (let x = 175; x <= 183; x += 4) {
    railingSegments.push({ x, z: 126, ry: 0 });
    railingSegments.push({ x, z: 174, ry: 0 });
  }
  const railParts: THREE.BufferGeometry[] = [
    transformedBox(4.0, 0.12, 0.12, 0, 1.65, 0),
    transformedBox(4.0, 0.12, 0.12, 0, 0.35, 0),
  ];
  for (let x = -1.8; x <= 1.81; x += 0.45) {
    railParts.push(transformedBox(0.08, 1.9, 0.08, x, 0.95, 0));
  }
  const railGeo = trackGeo(mergeBufferGeometries(railParts));
  railParts.forEach((g) => g.dispose());
  const railMat = trackMat(new THREE.MeshLambertMaterial({ color: '#1b1d24' }));
  const railInst = new THREE.InstancedMesh(railGeo, railMat, railingSegments.length);
  railingSegments.forEach((r, i) => {
    dummy.position.set(r.x, 0, r.z);
    dummy.rotation.set(0, r.ry, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    railInst.setMatrixAt(i, dummy.matrix);
  });
  railInst.instanceMatrix.needsUpdate = true;
  root.add(railInst);

  // 8f. Tram Stop Posts & Shelters along layout.tramStops (1 Draw Call!)
  if (layout.tramStops.length > 0) {
    const stopParts = [
      transformedCylinder(0.12, 0.16, 3.6, 6, 0, 1.8, 0),
      transformedBox(1.5, 0.75, 0.16, 0, 3.25, 0),
    ];
    const stopGeo = trackGeo(mergeBufferGeometries(stopParts));
    stopParts.forEach((g) => g.dispose());
    const stopMat = trackMat(new THREE.MeshLambertMaterial({ color: '#9c3b2b' }));
    const stopInst = new THREE.InstancedMesh(stopGeo, stopMat, layout.tramStops.length);
    layout.tramStops.forEach((stop, i) => {
      // Offset stop signpost onto pavement verge beside the track
      const ox = stop.position.x < 0 ? -5.2 : 5.2;
      const oz = stop.position.z < 0 ? -5.2 : 5.2;
      let sx = stop.position.x + ox;
      let sz = stop.position.z + oz;
      if (isPointInSolidBuilding(sx, sz, 1.5, 0)) {
        sx = stop.position.x - ox;
        sz = stop.position.z - oz;
      }
      dummy.position.set(sx, 0, sz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      stopInst.setMatrixAt(i, dummy.matrix);
    });
    stopInst.instanceMatrix.needsUpdate = true;
    root.add(stopInst);
  }

  const kioskPositions: Vec2[] = [];
  const chimneyTops: Vec3[] = [];

  // 8g. Living Edwardian Street Vignettes (Market Stalls, Princes Gardens Bandstand, Flowerbeds, Kiosks, Chimneys & Awnings — 1 merged draw call!)
  {
    const propParts: { geo: THREE.BufferGeometry; color: number }[] = [];
    const pushPropBox = (
      w: number,
      h: number,
      d: number,
      x: number,
      y: number,
      z: number,
      color: number,
      ry = 0,
    ) => {
      const g = new THREE.BoxGeometry(w, h, d);
      if (ry !== 0) g.rotateY(ry);
      g.translate(x, y, z);
      propParts.push({ geo: g, color });
    };
    const pushPropCyl = (
      rt: number,
      rb: number,
      h: number,
      seg: number,
      x: number,
      y: number,
      z: number,
      color: number,
    ) => {
      const g = new THREE.CylinderGeometry(rt, rb, h, seg);
      g.translate(x, y, z);
      propParts.push({ geo: g, color });
    };

    const CREAM = 0xf5eedb;
    const CRIMSON = 0x9c2831;
    const GREEN = 0x1b7a43;
    const PURPLE = 0x6a1b9a;
    const STONE = 0xc9b592;
    const FLOWER_A = 0xd94b64;
    const FLOWER_B = 0xe8b931;

    // 1. Market Square Edwardian Market Stalls (InstancedMesh -> sculpted market_stall.glb!)
    const stalls: { x: number; z: number; ry: number; accent: number }[] = [
      { x: 112, z: -48, ry: Math.PI / 2, accent: CRIMSON },
      { x: 112, z: -24, ry: Math.PI / 2, accent: GREEN },
      { x: 176, z: -48, ry: -Math.PI / 2, accent: PURPLE },
      { x: 176, z: -24, ry: -Math.PI / 2, accent: CRIMSON },
      { x: 132, z: -12, ry: 0, accent: GREEN },
      { x: 162, z: -12, ry: 0, accent: CRIMSON },
    ];
    {
      const stallFallbackGeo = trackGeo(transformedBox(3.6, 2.8, 2.0, 0, 1.4, 0));
      const stallFallbackMat = trackMat(new THREE.MeshLambertMaterial({ color: '#9c2831' }));
      const stallInst = new THREE.InstancedMesh(stallFallbackGeo, stallFallbackMat, stalls.length);
      stalls.forEach((s, i) => {
        dummy.position.set(s.x, 0, s.z);
        dummy.rotation.set(0, s.ry, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        stallInst.setMatrixAt(i, dummy.matrix);
      });
      stallInst.instanceMatrix.needsUpdate = true;
      root.add(stallInst);
      attachInstancedOutline(stallInst, 0.035);
      upgradeInstancedMeshWithModel(stallInst, 'market_stall');
    }

    // 2. Princes Gardens Octagonal Edwardian Bandstand Gazebo (near x=-147, z=-116)
    const bx = -147;
    const bz = -116;
    {
      const gazeboFallbackParts = [
        transformedCylinder(4.4, 4.7, 0.75, 8, 0, 0.38, 0),
        transformedCylinder(0.4, 4.9, 1.65, 8, 0, 4.65, 0),
      ];
      const gazeboFallbackGeo = trackGeo(mergeBufferGeometries(gazeboFallbackParts));
      gazeboFallbackParts.forEach((g) => g.dispose());
      const gazeboFallback = new THREE.Mesh(
        gazeboFallbackGeo,
        trackMat(new THREE.MeshLambertMaterial({ color: '#2e6f56' })),
      );
      gazeboFallback.position.set(bx, 0, bz);
      root.add(gazeboFallback);

      void loadSculptedModel('bandstand_gazebo').then((asset) => {
        if (!asset) return;
        const clone = asset.scene.clone(true);
        clone.position.set(bx, 0, bz);
        attachGroupOutlines(clone, 0.045);
        root.add(clone);
        gazeboFallback.visible = false;
      });
    }

    // 3. Ornamental Flowerbeds in Princes Gardens & Parliament Square
    const flowerbeds: { x: number; z: number }[] = [
      { x: -168, z: -135 },
      { x: -126, z: -135 },
      { x: -168, z: -168 },
      { x: -126, z: -168 },
      { x: 132, z: 142 },
      { x: 164, z: 142 },
    ];
    for (const f of flowerbeds) {
      pushPropBox(4.2, 0.34, 2.4, f.x, 0.17, f.z, STONE);
      pushPropBox(3.6, 0.28, 1.8, f.x, 0.42, f.z, GREEN);
      pushPropBox(1.2, 0.22, 0.9, f.x - 0.8, 0.62, f.z, FLOWER_A);
      pushPropBox(1.2, 0.22, 0.9, f.x + 0.8, 0.62, f.z, FLOWER_B);
    }

    // 4. Edwardian Newspaper Kiosks & Votes for Women Leaflet Stands (InstancedMesh -> newspaper_kiosk.glb!)
    const kiosks: { x: number; z: number; ry: number }[] = [
      { x: -186, z: -185, ry: 0 },
      { x: 185, z: -185, ry: Math.PI },
      { x: -184, z: -16, ry: Math.PI / 2 },
      { x: -116, z: 185, ry: 0 },
      { x: 126, z: 185, ry: Math.PI },
    ];
    {
      const kioskFallbackGeo = trackGeo(transformedBox(2.2, 2.7, 2.0, 0, 1.35, 0));
      const kioskFallbackMat = trackMat(new THREE.MeshLambertMaterial({ color: '#1b7a43' }));
      const kioskInst = new THREE.InstancedMesh(kioskFallbackGeo, kioskFallbackMat, kiosks.length);
      kiosks.forEach((k, i) => {
        kioskPositions.push({ x: k.x, z: k.z });
        dummy.position.set(k.x, 0, k.z);
        dummy.rotation.set(0, k.ry, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        kioskInst.setMatrixAt(i, dummy.matrix);
      });
      kioskInst.instanceMatrix.needsUpdate = true;
      root.add(kioskInst);
      attachInstancedOutline(kioskInst, 0.032);
      upgradeInstancedMeshWithModel(kioskInst, 'newspaper_kiosk');
    }

    // 5. Edwardian Rooftop Chimney Stacks & Terracotta Pots (merged at +0 draw calls!)
    const CHIMNEY_BRICK = 0x7b4536;
    const CHIMNEY_POT = 0xa86042;
    for (let i = 0; i < nonLandmarks.length; i += 1) {
      const b = nonLandmarks[i];
      const w = b.maxX - b.minX;
      const d = b.maxZ - b.minZ;
      const roofH = Math.min(5.5, Math.max(2.6, Math.min(w, d) * 0.14));
      const baseY = b.height + roofH * 0.45;
      const cx = (b.minX + b.maxX) / 2 + (i % 2 === 0 ? -w * 0.18 : w * 0.18);
      const cz = (b.minZ + b.maxZ) / 2;
      pushPropBox(2.4, 2.6, 1.5, cx, baseY + 1.1, cz, CHIMNEY_BRICK);
      pushPropCyl(0.24, 0.3, 0.95, 6, cx - 0.55, baseY + 2.8, cz, CHIMNEY_POT);
      pushPropCyl(0.24, 0.3, 0.95, 6, cx + 0.55, baseY + 2.8, cz, CHIMNEY_POT);
      if (i % 2 === 0) {
        chimneyTops.push({ x: cx - 0.55, y: baseY + 3.45, z: cz });
      }
    }

    // 6. Ground-Floor Striped Edwardian Shopfront Awnings (+0 extra draw calls!)
    const awningAccents = [CRIMSON, GREEN, PURPLE, 0x264b73];
    for (let i = 0; i < byStyle.shopfront.length; i += 1) {
      const b = byStyle.shopfront[i];
      const cx = (b.minX + b.maxX) / 2;
      const span = Math.min(26, b.maxX - b.minX - 6);
      const accent = awningAccents[i % awningAccents.length];
      pushPropBox(span, 0.28, 2.4, cx, 4.35, b.maxZ + 1.2, accent);
      pushPropBox(span * 0.96, 0.18, 2.46, cx, 4.16, b.maxZ + 1.25, CREAM);
    }

    // 7. Empty Government / Ministry Shopfront Window Frames & Dark Interior Recesses (+0 draw calls!)
    const DARK_INTERIOR = 0x16141f;
    const GOLD_TRIM = 0xd9a83c;
    for (const mw of MINISTRY_WINDOWS) {
      const { x, y, z } = mw.panePos;
      // Dark interior recess behind the breakable glass pane
      pushPropBox(5.2, 3.2, 0.22, x, y, z, DARK_INTERIOR, mw.rotY);
      // Heavy gold & oak Ministry cornice frame around the window
      pushPropBox(5.7, 0.35, 0.55, x, y + 1.72, z, GOLD_TRIM, mw.rotY);
      pushPropBox(5.7, 0.32, 0.55, x, y - 1.7, z, STONE, mw.rotY);
      pushPropBox(0.35, 3.55, 0.52, x - 2.7, y, z, GOLD_TRIM, mw.rotY);
      pushPropBox(0.35, 3.55, 0.52, x + 2.7, y, z, GOLD_TRIM, mw.rotY);
      // Purple-gold plaque header marking it as an empty Government Ministry Office
      pushPropBox(3.6, 0.52, 0.42, x, y + 2.18, z, PURPLE, mw.rotY);
    }

    // Merge all street vignette geometries with vertex colors into 1 single draw call
    const nonIndexed: { geo: THREE.BufferGeometry; col: THREE.Color }[] = [];
    let totalVerts = 0;
    for (let i = 0; i < propParts.length; i += 1) {
      const src = propParts[i].geo;
      const ni = src.index ? src.toNonIndexed() : src.clone();
      if (!ni.getAttribute('normal')) ni.computeVertexNormals();
      totalVerts += ni.getAttribute('position').count;
      nonIndexed.push({ geo: ni, col: new THREE.Color(propParts[i].color) });
      src.dispose();
    }
    const pArr = new Float32Array(totalVerts * 3);
    const nArr = new Float32Array(totalVerts * 3);
    const cArr = new Float32Array(totalVerts * 3);
    let off = 0;
    for (let i = 0; i < nonIndexed.length; i += 1) {
      const { geo, col } = nonIndexed[i];
      const p = geo.getAttribute('position');
      const n = geo.getAttribute('normal');
      for (let v = 0; v < p.count; v += 1) {
        const idx = (off + v) * 3;
        pArr[idx] = p.getX(v);
        pArr[idx + 1] = p.getY(v);
        pArr[idx + 2] = p.getZ(v);
        nArr[idx] = n.getX(v);
        nArr[idx + 1] = n.getY(v);
        nArr[idx + 2] = n.getZ(v);
        cArr[idx] = col.r;
        cArr[idx + 1] = col.g;
        cArr[idx + 2] = col.b;
      }
      off += p.count;
      geo.dispose();
    }
    const propMerged = trackGeo(new THREE.BufferGeometry());
    propMerged.setAttribute('position', new THREE.BufferAttribute(pArr, 3));
    propMerged.setAttribute('normal', new THREE.BufferAttribute(nArr, 3));
    propMerged.setAttribute('color', new THREE.BufferAttribute(cArr, 3));
    const propMat = trackMat(new THREE.MeshLambertMaterial({ vertexColors: true }));
    const propMesh = new THREE.Mesh(propMerged, propMat);
    propMesh.name = 'edwardian_street_vignettes';
    root.add(propMesh);
  }

  // 8h. Breakable Ministry Shopfront Glass Panes (1 InstancedMesh = +1 draw call!)
  const ministryPaneGeo = trackGeo(new THREE.BoxGeometry(5.05, 3.05, 0.14));
  const ministryPaneMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: '#ffffff',
    }),
  );
  const ministryWindowsInst = new THREE.InstancedMesh(
    ministryPaneGeo,
    ministryPaneMat,
    MINISTRY_WINDOWS.length,
  );
  ministryWindowsInst.name = 'ministry_breakable_windows';
  ministryWindowsInst.frustumCulled = false;
  const intactPaneColor = new THREE.Color('#9ce2ff');
  const brokenPaneColor = new THREE.Color('#2c3342');
  const syncBrokenWindows = (brokenIds: ReadonlySet<string>): void => {
    for (let i = 0; i < MINISTRY_WINDOWS.length; i += 1) {
      const mw = MINISTRY_WINDOWS[i];
      const isBroken = brokenIds.has(mw.id);
      const zOffset = mw.panePos.z > mw.interactPos.z ? -0.14 : 0.14;
      if (isBroken) {
        // Jagged remnant glass shard in bottom corner revealing dark shattered recess behind
        dummy.position.set(mw.panePos.x - 1.55, mw.panePos.y - 0.95, mw.panePos.z + zOffset);
        dummy.rotation.set(0, mw.rotY, -0.32);
        dummy.scale.set(0.32, 0.34, 1);
        ministryWindowsInst.setColorAt(i, brokenPaneColor);
      } else {
        dummy.position.set(mw.panePos.x, mw.panePos.y, mw.panePos.z + zOffset);
        dummy.rotation.set(0, mw.rotY, 0);
        dummy.scale.set(1, 1, 1);
        ministryWindowsInst.setColorAt(i, intactPaneColor);
      }
      dummy.updateMatrix();
      ministryWindowsInst.setMatrixAt(i, dummy.matrix);
    }
    ministryWindowsInst.instanceMatrix.needsUpdate = true;
    if (ministryWindowsInst.instanceColor) {
      ministryWindowsInst.instanceColor.needsUpdate = true;
    }
  };
  syncBrokenWindows(new Set<string>());
  root.add(ministryWindowsInst);

  // --- 9. District Street Signboards + Landmark Plaques (1 Shared Atlas = 2 Draw Calls!) ---
  const signEntries: { title: string; subtitle: string; accent: string; x: number; y: number; z: number; rotY: number }[] = [
    { title: 'PRINCES PARADE', subtitle: 'GARDENS & BOOKSHOP', accent: '#1b7a43', x: -186, y: 4.5, z: -186, rotY: Math.PI / 4 },
    { title: 'FLEET PRESS QUARTER', subtitle: 'VOTES FOR WOMEN PRESS', accent: '#9c3b2b', x: 186, y: 4.5, z: -186, rotY: -Math.PI / 4 },
    { title: 'WSPU HQ & TEA ROOMS', subtitle: 'DEEDS NOT WORDS', accent: '#6a1b9a', x: -150, y: 8.6, z: -41.7, rotY: 0 },
    { title: 'MARKET SQUARE', subtitle: 'CLOCKTOWER & SOAPBOX', accent: '#f0b429', x: 186, y: 4.5, z: -14, rotY: -Math.PI / 4 },
    { title: 'ROYAL MILE', subtitle: 'ASSEMBLY ARCH & BAIL HOUSE', accent: '#6a1b9a', x: -157, y: 8.6, z: 162.3, rotY: 0 },
    { title: 'PARLIAMENT SQUARE', subtitle: 'WESTMINSTER PALACE', accent: '#2f456e', x: 186, y: 4.5, z: 186, rotY: -Math.PI * 0.75 },
  ];
  const signAtlas = trackTex(createSignAtlasTexture(signEntries));
  const signQuads: THREE.BufferGeometry[] = [];
  const signPostGeos: THREE.BufferGeometry[] = [];
  signEntries.forEach((entry, idx) => {
    signQuads.push(makeAtlasQuad(7.6, 1.5, idx, signEntries.length, entry.x, entry.y, entry.z, entry.rotY));
    // Add matching back face so signs read from both directions on freestanding posts
    if (entry.y < 6) {
      signQuads.push(
        makeAtlasQuad(7.6, 1.5, idx, signEntries.length, entry.x, entry.y, entry.z, entry.rotY + Math.PI),
      );
      signPostGeos.push(transformedCylinder(0.14, 0.18, 4.4, 6, entry.x, 2.2, entry.z));
    }
  });
  addMerged(signQuads, trackMat(new THREE.MeshBasicMaterial({ map: signAtlas })));
  addMerged(signPostGeos, trackMat(new THREE.MeshLambertMaterial({ color: '#1c1f26' })));

  // --- 10. Overhead WSPU Purple-White-Green Bunting Strings (1 InstancedMesh, gentle sway in update(dt)) ---
  const buntingSpecs: { x: number; y: number; z: number; span: number; rotY: number }[] = [
    { x: -150, y: 9.2, z: -200, span: 24, rotY: Math.PI / 2 }, // Across Princes Parade
    { x: -55, y: 9.2, z: -200, span: 24, rotY: Math.PI / 2 },
    { x: 148, y: 9.4, z: -200, span: 24, rotY: Math.PI / 2 }, // Fleet Press Parade
    { x: -150, y: 9.2, z: 0, span: 24, rotY: Math.PI / 2 },    // Central Ave WSPU
    { x: 148, y: 9.4, z: 0, span: 24, rotY: Math.PI / 2 },     // Market Square Central
    { x: 0, y: 9.6, z: 145, span: 24, rotY: 0 },               // Meridian Ave into Parliament/Royal Mile
    // v2.2 Celebration bunting: two more strings appear for every mission slot completed
    { x: -250, y: 9.2, z: -200, span: 24, rotY: Math.PI / 2 },
    { x: 55, y: 9.2, z: -200, span: 24, rotY: Math.PI / 2 },
    { x: -55, y: 9.3, z: 0, span: 24, rotY: Math.PI / 2 },
    { x: 55, y: 9.3, z: 0, span: 24, rotY: Math.PI / 2 },
    { x: 0, y: 9.4, z: -150, span: 24, rotY: 0 },
    { x: -200, y: 9.2, z: -150, span: 24, rotY: 0 },
    { x: -200, y: 9.2, z: 55, span: 24, rotY: 0 },
    { x: 200, y: 9.4, z: 55, span: 24, rotY: 0 },
    { x: 0, y: 9.4, z: -55, span: 24, rotY: 0 },
    { x: 0, y: 9.4, z: 55, span: 24, rotY: 0 },
    { x: 245, y: 9.4, z: 0, span: 24, rotY: Math.PI / 2 },
    { x: 245, y: 9.4, z: -200, span: 24, rotY: Math.PI / 2 },
    { x: 200, y: 9.4, z: -150, span: 24, rotY: 0 },
    { x: -200, y: 9.2, z: 150, span: 24, rotY: 0 },
    { x: -150, y: 9.4, z: 200, span: 24, rotY: Math.PI / 2 },
    { x: 55, y: 9.4, z: 200, span: 24, rotY: Math.PI / 2 },
    { x: 148, y: 9.6, z: 200, span: 24, rotY: Math.PI / 2 },
    { x: 200, y: 9.6, z: 150, span: 24, rotY: 0 },
  ];
  const BASE_BUNTING_COUNT = 6;
  let visibleBunting = BASE_BUNTING_COUNT;
  const buntingGeo = trackGeo(new THREE.PlaneGeometry(24, 1.65));
  const buntingMat = trackMat(
    new THREE.MeshLambertMaterial({
      map: textures.bunting,
      transparent: true,
      alphaTest: 0.35,
      side: THREE.DoubleSide,
    }),
  );
  const buntingInst = new THREE.InstancedMesh(buntingGeo, buntingMat, buntingSpecs.length);
  buntingInst.name = 'overhead_bunting_inst';
  buntingInst.frustumCulled = false;
  root.add(buntingInst);

  const buntingDummy = new THREE.Object3D();
  buntingDummy.rotation.order = 'YXZ';
  const buntingRefs: BuntingRibbonRef[] = [];
  buntingSpecs.forEach((bs, idx) => {
    const scaleX = bs.span / 24;
    buntingRefs.push({
      x: bs.x,
      y: bs.y,
      z: bs.z,
      scaleX,
      rotY: bs.rotY,
      baseRotX: 0,
      phase: idx * 1.15,
    });
    buntingDummy.position.set(bs.x, bs.y, bs.z);
    buntingDummy.rotation.set(0, bs.rotY, 0);
    buntingDummy.scale.set(scaleX, 1, 1);
    buntingDummy.updateMatrix();
    buntingInst.setMatrixAt(idx, buntingDummy.matrix);
  });
  buntingInst.instanceMatrix.needsUpdate = true;

  // --- 11. Dynamic Police Barricades (2 InstancedMeshes total; hidden until alertStars >= 3) ---
  const barricadeMeshes = new Map<string, THREE.Object3D>();
  const barricadeTex = trackTex(createBarricadeTexture());
  const barricadeMat = trackMat(new THREE.MeshLambertMaterial({ map: barricadeTex }));
  const barricadeLegMat = trackMat(new THREE.MeshLambertMaterial({ color: '#2b2520' }));
  const barricadeBoardGeo = trackGeo(new THREE.BoxGeometry(1, 0.65, 0.22));
  const barricadeLegGeo = trackGeo(new THREE.BoxGeometry(0.18, 1.35, 0.95));

  interface BarricadeEntry {
    id: string;
    minStars: AlertStars;
    stub: THREE.Object3D;
    boardMatrix: THREE.Matrix4;
    legMatrices: THREE.Matrix4[];
  }

  const barricadeEntries: BarricadeEntry[] = [];
  let totalBarricadeLegs = 0;
  const barDummy = new THREE.Object3D();

  for (const line of layout.barricadeLines) {
    const box = line.aabb;
    const w = box.maxX - box.minX;
    const d = box.maxZ - box.minZ;
    const span = Math.max(w, d);
    const rotY = d > w ? Math.PI / 2 : 0;
    const cx = (box.minX + box.maxX) / 2;
    const cz = (box.minZ + box.maxZ) / 2;

    const stub = new THREE.Object3D();
    stub.name = `barricade_${line.id}`;
    stub.position.set(cx, 0, cz);
    stub.rotation.y = rotY;
    stub.visible = false;
    barricadeMeshes.set(line.id, stub);

    barDummy.position.set(cx, 0.95, cz);
    barDummy.rotation.set(0, rotY, 0);
    barDummy.scale.set(span, 1, 1);
    barDummy.updateMatrix();
    const boardMatrix = barDummy.matrix.clone();

    const legCount = Math.max(2, Math.round(span / 3.5));
    const cosY = Math.cos(rotY);
    const sinY = Math.sin(rotY);
    const legMatrices: THREE.Matrix4[] = [];
    for (let i = 0; i < legCount; i += 1) {
      const lx = -span / 2 + 0.8 + ((span - 1.6) * i) / Math.max(1, legCount - 1);
      barDummy.position.set(cx + lx * cosY, 0.68, cz - lx * sinY);
      barDummy.rotation.set(0, rotY, 0);
      barDummy.scale.set(1, 1, 1);
      barDummy.updateMatrix();
      legMatrices.push(barDummy.matrix.clone());
      totalBarricadeLegs += 1;
    }

    barricadeEntries.push({
      id: line.id,
      minStars: line.minAlertStars,
      stub,
      boardMatrix,
      legMatrices,
    });
  }

  const barricadeZeroMatrix = new THREE.Matrix4().makeScale(0, 0, 0);
  const barricadeBoardsInst = new THREE.InstancedMesh(
    barricadeBoardGeo,
    barricadeMat,
    Math.max(1, barricadeEntries.length),
  );
  barricadeBoardsInst.name = 'barricade_boards_inst';
  barricadeBoardsInst.frustumCulled = false;
  barricadeBoardsInst.visible = false;
  root.add(barricadeBoardsInst);

  const barricadeLegsInst = new THREE.InstancedMesh(
    barricadeLegGeo,
    barricadeLegMat,
    Math.max(1, totalBarricadeLegs),
  );
  barricadeLegsInst.name = 'barricade_legs_inst';
  barricadeLegsInst.frustumCulled = false;
  barricadeLegsInst.visible = false;
  root.add(barricadeLegsInst);

  let lastBarricadeAlert: AlertStars | -1 = -1;
  let currentAtmosphere: AtmosphereMode = 'golden_hour';
  const fogColor = new THREE.Color(SKY_PALETTES.golden_hour.fog);
  let swayTime = 0;

  return {
    root,
    barricadeMeshes,
    kioskPositions,
    chimneyTops,
    setAlertBarricades(alertStars: AlertStars) {
      if (alertStars === lastBarricadeAlert) return;
      lastBarricadeAlert = alertStars;
      let anyVisible = false;
      let legIdx = 0;
      for (let i = 0; i < barricadeEntries.length; i += 1) {
        const entry = barricadeEntries[i];
        const show = alertStars >= entry.minStars;
        entry.stub.visible = show;
        if (show) anyVisible = true;
        barricadeBoardsInst.setMatrixAt(i, show ? entry.boardMatrix : barricadeZeroMatrix);
        for (let j = 0; j < entry.legMatrices.length; j += 1) {
          barricadeLegsInst.setMatrixAt(legIdx, show ? entry.legMatrices[j] : barricadeZeroMatrix);
          legIdx += 1;
        }
      }
      barricadeBoardsInst.visible = anyVisible;
      barricadeLegsInst.visible = anyVisible;
      barricadeBoardsInst.instanceMatrix.needsUpdate = true;
      barricadeLegsInst.instanceMatrix.needsUpdate = true;
    },
    setAtmosphere(mode: AtmosphereMode, scene?: THREE.Scene) {
      const pal = SKY_PALETTES[mode];
      if (scene) {
        // Always (re)apply: fog is recreated after leaving indoor rooms
        if (scene.background instanceof THREE.Color) {
          scene.background.set(pal.fog);
        } else {
          scene.background = new THREE.Color(pal.fog);
        }
        if (scene.fog instanceof THREE.Fog) {
          scene.fog.color.set(pal.fog);
        }
      }
      fogColor.set(pal.fog);
      if (mode === currentAtmosphere) return;
      currentAtmosphere = mode;
      paintSkyDomeColors(sky.geo, mode);
      if (mode === 'twilight') {
        hemiLight.color.set('#6f7cc4');
        hemiLight.groundColor.set('#2a2335');
        hemiLight.intensity = 0.72;
        sunLight.color.set('#ff9a6e');
        sunLight.intensity = 0.62;
        cloudMat.color.set('#5e5582');
        sunMat.color.set('#ff9c7a');
        sunDisc.scale.setScalar(0.8);
        if (lampHalosMesh) lampHalosMesh.visible = true;
        if (lampHaloMat) {
          lampHaloMat.opacity = 0.36;
          lampHaloMat.color.set('#ffcf5e');
        }
      } else {
        hemiLight.color.set('#c3d0ea');
        hemiLight.groundColor.set('#6e5a47');
        hemiLight.intensity = 0.9;
        sunLight.color.set('#ffcf8c');
        sunLight.intensity = 1.45;
        cloudMat.color.set('#fff0dc');
        sunMat.color.set('#ffffff');
        sunDisc.scale.setScalar(1);
        if (lampHalosMesh) lampHalosMesh.visible = false;
      }
    },
    setCelebrationLevel(completedSlots: number) {
      const n = Math.max(0, Math.min(9, Math.floor(completedSlots)));
      visibleBunting = Math.min(buntingRefs.length, BASE_BUNTING_COUNT + n * 2);
    },
    followCamera(cameraPos: THREE.Vector3) {
      sky.mesh.position.copy(cameraPos);
      sunDisc.position.set(
        cameraPos.x + SUN_DIR.x * (SKY_RADIUS - 20),
        cameraPos.y + SUN_DIR.y * (SKY_RADIUS - 20),
        cameraPos.z + SUN_DIR.z * (SKY_RADIUS - 20),
      );
      sunDisc.lookAt(cameraPos);
    },
    getFogColor() {
      return fogColor;
    },
    syncBrokenWindows,
    update(dt: number) {
      const safeDt = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.05) : 0;
      swayTime += safeDt;
      for (let i = 0; i < buntingRefs.length; i += 1) {
        if (i >= visibleBunting) {
          buntingInst.setMatrixAt(i, barricadeZeroMatrix);
          continue;
        }
        const ref = buntingRefs[i];
        buntingDummy.position.set(ref.x, ref.y, ref.z);
        buntingDummy.rotation.set(
          ref.baseRotX + Math.sin(swayTime * 2.1 + ref.phase) * 0.14,
          ref.rotY,
          0,
        );
        buntingDummy.scale.set(ref.scaleX, 1, 1);
        buntingDummy.updateMatrix();
        buntingInst.setMatrixAt(i, buntingDummy.matrix);
      }
      buntingInst.instanceMatrix.needsUpdate = true;

      // Gently drift Edwardian clouds across the sky
      if (safeDt > 0) {
        for (let i = 0; i < cloudSpecs.length; i += 1) {
          const c = cloudSpecs[i];
          c.x += c.speed * safeDt;
          if (c.x > 360) c.x = -360;
          cloudDummy.position.set(c.x, c.y, c.z);
          cloudDummy.rotation.set(0, 0, 0);
          cloudDummy.scale.set(c.sx, c.sy, c.sz);
          cloudDummy.updateMatrix();
          cloudInst.setMatrixAt(i, cloudDummy.matrix);
        }
        cloudInst.instanceMatrix.needsUpdate = true;
      }
    },
    dispose() {
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
      for (const t of ownedTextures) t.dispose();
    },
  };
}
