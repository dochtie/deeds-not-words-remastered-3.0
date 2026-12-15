import * as THREE from 'three';
import type { AlertStars, Vec2, Vec3 } from '../types/game';
import {
  WORLD_HALF_SIZE,
  isPointInSolidBuilding,
  sampleClosedSpline,
  type AABB2D,
  type CityLayout,
} from './cityData';
import { MINISTRY_WINDOWS, MISSIONS } from '../data/missions';
import { POSTCARDS } from '../data/postcards';
import { createStreetFurniture, planStreetFurniture, type FurniturePlacement } from './streetFurniture';
import {
  createHipRoofGeometry,
  createMansardRoofGeometry,
  planBlock,
  roofMatrix,
  type HouseUnit,
  type KitStyle,
} from './buildingKit';
import type { ProceduralTextureSet } from './textures';
import { PaintedTextures, paintedTileSize } from './paintedTextures';
import {
  loadSculptedLandmarks,
  mountInstancedSketchfabModels,
  mountSketchfabModel,
  updateInstancedPropCulling,
} from './landmarkModels';
import {
  FACADE_CYCLE,
  FACADE_NONE,
  createFacadeMaterial,
  createWorldPlanarMaterial,
  setGroundUVs,
  type FacadeStyle,
} from './facadeMaterial';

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

/**
 * A canvas shop awning on a south-facing wall (at z = wallZ, opening towards +z): a sloping
 * canopy and a hanging valance, mapped so the striped texture's top three quarters run down
 * the slope and its bottom quarter (with the scalloped edge in alpha) is the valance.
 */
function buildStripedAwning(
  cx: number,
  wallZ: number,
  width: number,
  reach: number,
  yWall: number,
  yFront: number,
  drop: number,
  repeatM: number,
): THREE.BufferGeometry {
  const x0 = cx - width / 2;
  const x1 = cx + width / 2;
  const z0 = wallZ + 0.04;
  const z1 = wallZ + reach;
  const u1 = width / repeatM;
  // prettier-ignore
  const pos = [
    x0, yWall, z0,  x1, yWall, z0,  x0, yFront, z1,  x1, yFront, z1,
    x0, yFront, z1,  x1, yFront, z1,  x0, yFront - drop, z1,  x1, yFront - drop, z1,
  ];
  // prettier-ignore
  const uv = [0, 1, u1, 1, 0, 0.25, u1, 0.25,  0, 0.25, u1, 0.25, 0, 0, u1, 0];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex([0, 2, 1, 1, 2, 3, 4, 6, 5, 5, 6, 7]);
  g.computeVertexNormals();
  return g;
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
const WHITE = new THREE.Color('#ffffff');
/** Direction the low evening sun is seen in (also drives the warm key light). */
const SUN_DIR = new THREE.Vector3(-0.72, 0.2, -0.5).normalize();

function paintSkyDomeColors(geo: THREE.BufferGeometry, mode: AtmosphereMode): void {
  const pos = geo.getAttribute('position');
  const painted = geo.userData.painted === true;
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
    if (painted && mode === 'golden_hour') {
      // The painted sky carries the colours; vertex colours only add the sun's glow
      tmp.setRGB(1, 1, 1);
    } else if (y < 0) {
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

/** Elevation (radians) the top of the painted sky panorama reaches; above it its top row continues. */
const SKY_PAINT_TOP = THREE.MathUtils.degToRad(62);

function createSkyDome(skyMap?: THREE.Texture): { mesh: THREE.Mesh; geo: THREE.BufferGeometry; mat: THREE.Material } {
  const geo = new THREE.SphereGeometry(SKY_RADIUS, 48, 24);
  if (skyMap) {
    // Panorama twice round the horizon, from the horizon up to SKY_PAINT_TOP
    geo.userData.painted = true;
    const pos = geo.getAttribute('position');
    const uv = geo.getAttribute('uv');
    for (let i = 0; i < uv.count; i += 1) {
      const elev = Math.asin(THREE.MathUtils.clamp(pos.getY(i) / SKY_RADIUS, -1, 1));
      uv.setXY(i, uv.getX(i) * 2, THREE.MathUtils.clamp(elev / SKY_PAINT_TOP, 0, 1));
    }
  }
  paintSkyDomeColors(geo, 'golden_hour');

  const mat = new THREE.MeshBasicMaterial({
    map: skyMap ?? null,
    vertexColors: true,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    // The painted sky is already final colour: filmic tone mapping would wash its blue out to haze
    toneMapped: false,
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
  // alphaMap reads the green channel, so the fade is drawn in opaque greys
  // (white with falling alpha kept green at 255: a solid dark band)
  const g = ctx.createLinearGradient(0, 64, 0, 0);
  g.addColorStop(0, 'rgb(115,115,115)');
  g.addColorStop(0.35, 'rgb(40,40,40)');
  g.addColorStop(1, 'rgb(0,0,0)');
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
  painted: PaintedTextures = new PaintedTextures(),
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

  // --- 1. Golden-Hour Sky Dome, Dynamic Sun Shadows & Warm/Cool Lighting Rig ---
  const sky = createSkyDome(painted.get('sky'));
  trackGeo(sky.geo);
  trackMat(sky.mat);
  root.add(sky.mesh);

  // Warm key light from the low sun + cool sky hemisphere + subtle cool rim fill
  const hemiLight = new THREE.HemisphereLight('#c8d9f4', '#6d5742', 0.95);
  hemiLight.position.set(0, 120, 0);
  root.add(hemiLight);

  const sunLight = new THREE.DirectionalLight('#ffd394', 1.85);
  sunLight.position.set(-140, 115, -95);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  const SHADOW_EXTENT = 72;
  sunLight.shadow.camera.left = -SHADOW_EXTENT;
  sunLight.shadow.camera.right = SHADOW_EXTENT;
  sunLight.shadow.camera.top = SHADOW_EXTENT;
  sunLight.shadow.camera.bottom = -SHADOW_EXTENT;
  sunLight.shadow.camera.near = 15;
  sunLight.shadow.camera.far = 320;
  sunLight.shadow.bias = -0.00045;
  sunLight.shadow.normalBias = 0.045;
  root.add(sunLight);
  root.add(sunLight.target);

  // Cool sky bounce light opposite the sun so shadowed facades stay rich & legible
  const rimLight = new THREE.DirectionalLight('#9ab9e8', 0.42);
  rimLight.position.set(130, 75, 110);
  root.add(rimLight);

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
  const sunDisc = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(105, 105)), sunMat);
  sunDisc.name = 'low_evening_sun';
  sunDisc.renderOrder = -9;
  sunDisc.frustumCulled = false;
  root.add(sunDisc);

  // Soft Volumetric-Style Edwardian Sky Clouds (sculpted multi-puff cluster, 1 draw call)
  const makePuff = (rx: number, ry: number, rz: number, x: number, y: number, z: number) => {
    const g = new THREE.IcosahedronGeometry(1, 1);
    g.scale(rx, ry, rz);
    g.translate(x, y, z);
    return g;
  };
  const cloudParts = [
    makePuff(10.5, 3.4, 6.5, 0, 0, 0),
    makePuff(7.2, 4.2, 5.4, -6.5, 1.4, 1.0),
    makePuff(6.8, 3.6, 5.2, 6.8, 1.0, -0.8),
    makePuff(5.0, 2.8, 4.4, -1.5, 2.6, -1.2),
    makePuff(5.4, 2.4, 4.2, 3.2, -0.6, 2.2),
  ];
  const cloudGeo = trackGeo(mergeBufferGeometries(cloudParts));
  cloudParts.forEach((g) => g.dispose());
  const cloudMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#fff2df',
      emissive: '#f5cfa0',
      emissiveIntensity: 0.25,
      roughness: 0.96,
      metalness: 0.0,
      fog: false,
      transparent: true,
      opacity: 0.88,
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

  // --- 2. Ground Base & PBR Normal-Mapped Edinburgh Flagstone Pavements ---
  const groundGeo = trackGeo(new THREE.PlaneGeometry(WORLD_HALF_SIZE * 2 + 120, WORLD_HALF_SIZE * 2 + 120));
  groundGeo.rotateX(-Math.PI / 2);
  setGroundUVs(groundGeo, 'flagstones');
  const groundMat = trackMat(
    painted.createPbrMaterial('flagstones', { color: '#efe7d9', normalScale: 0.85, envMapIntensity: 0.75 }),
  );
  const groundMesh = new THREE.Mesh(groundGeo, groundMat);
  groundMesh.position.y = 0;
  groundMesh.receiveShadow = true;
  root.add(groundMesh);

  // Princes Gardens & Market Square Civic Aprons (merged PBR grass lawns)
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
    p.rotateX(-Math.PI / 2);
    p.translate(r.x, 0.04, r.z);
    grassParts.push(p);
  }
  const grassGeo = trackGeo(mergeBufferGeometries(grassParts));
  grassParts.forEach((g) => g.dispose());
  setGroundUVs(grassGeo, 'grass');
  const grassMat = trackMat(painted.createPbrMaterial('grass', { normalScale: 0.65, envMapIntensity: 0.55 }));
  const grassMesh = new THREE.Mesh(grassGeo, grassMat);
  grassMesh.receiveShadow = true;
  root.add(grassMesh);

  // --- 3. Cobblestone Boulevards & Alleys (Merged PBR Single Draw Call!) ---
  const roadParts: THREE.BufferGeometry[] = [];
  for (const seg of layout.roads) {
    const length = Math.abs(seg.to - seg.from);
    const mid = (seg.from + seg.to) / 2;
    const isX = seg.axis === 'x';
    const w = isX ? length : seg.width;
    const d = isX ? seg.width : length;
    const plane = new THREE.PlaneGeometry(w, d);
    plane.rotateX(-Math.PI / 2);
    plane.translate(isX ? mid : seg.center, seg.isAlley ? 0.07 : 0.09, isX ? seg.center : mid);
    roadParts.push(plane);
  }
  const roadGeo = trackGeo(mergeBufferGeometries(roadParts));
  roadParts.forEach((g) => g.dispose());
  setGroundUVs(roadGeo, 'cobbles');
  const roadMat = trackMat(painted.createPbrMaterial('cobbles', { normalScale: 1.15, envMapIntensity: 0.95 }));
  const roadMesh = new THREE.Mesh(roadGeo, roadMat);
  roadMesh.receiveShadow = true;
  root.add(roadMesh);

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
          // Top at 0.115: just under the tram-rail strip (0.13), so the rails run over the
          // crossing instead of flickering where the two would otherwise share a height
          curbParts.push(transformedBox(2.4, 0.05, 2.2, ix + offset, 0.09, iz + s));
          curbParts.push(transformedBox(2.2, 0.05, 2.4, ix + s, 0.09, iz + offset));
        }
      }
    }
  }
  const curbGeo = trackGeo(mergeBufferGeometries(curbParts));
  curbParts.forEach((g) => g.dispose());
  const curbMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#dcd0ba',
      roughness: 0.82,
      metalness: 0.04,
      envMapIntensity: 0.75,
    }),
  );
  const curbMesh = new THREE.Mesh(curbGeo, curbMat);
  curbMesh.receiveShadow = true;
  curbMesh.castShadow = true;
  root.add(curbMesh);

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
    tramPositions.push(a.lx, y, a.lz, b.lx, y, b.lz, a.rx, y, a.rz);
    tramNormals.push(0, 1, 0, 0, 1, 0, 0, 1, 0);
    tramUvs.push(0, a.v, 0, b.v, 1, a.v);
    tramPositions.push(b.lx, y, b.lz, b.rx, y, b.rz, a.rx, y, a.rz);
    tramNormals.push(0, 1, 0, 0, 1, 0, 0, 1, 0);
    tramUvs.push(0, b.v, 1, b.v, 1, a.v);
  }
  const tramRibbonGeo = trackGeo(new THREE.BufferGeometry());
  tramRibbonGeo.setAttribute('position', new THREE.Float32BufferAttribute(tramPositions, 3));
  tramRibbonGeo.setAttribute('normal', new THREE.Float32BufferAttribute(tramNormals, 3));
  tramRibbonGeo.setAttribute('uv', new THREE.Float32BufferAttribute(tramUvs, 2));
  // Depth bias keeps the metallic rails gleaming cleanly over crossing stones and cobbles
  const tramRibbonMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.tramRail,
      normalMap: textures.tramRailNormal,
      normalScale: new THREE.Vector2(1.1, 1.1),
      roughnessMap: textures.tramRailRoughness,
      roughness: 1.0,
      metalness: 0.24,
      envMapIntensity: 1.15,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -4,
    }),
  );
  const tramRibbonMesh = new THREE.Mesh(tramRibbonGeo, tramRibbonMat);
  tramRibbonMesh.receiveShadow = true;
  root.add(tramRibbonMesh);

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
  const unitShadow = trackGeo(new THREE.PlaneGeometry(1, 1));
  unitShadow.rotateX(-Math.PI / 2);

  // Painted fronts: ground-floor bays under storeys of window bays (facadeMaterial.ts)
  const facadeMat = (style: FacadeStyle) => trackMat(createFacadeMaterial(painted, style));
  const sandstoneMat = facadeMat({
    facades: ['sandstone_upper', 'sandstone_upper_b'],
    bands: ['sandstone_ground'],
    plain: 'ashlar_plain',
    storeyH: 3.6,
    bandH: 4.2,
  });
  const redBrickMat = facadeMat({
    facades: ['brick_upper'],
    bands: ['brick_ground'],
    plain: 'brick_plain',
    storeyH: 3.5,
    bandH: 4.0,
  });
  const shopfrontMat = facadeMat({
    facades: ['sandstone_upper_b', 'sandstone_upper'],
    bands: ['shopfront_green', 'shopfront_maroon', 'shopfront_navy'],
    plain: 'ashlar_plain',
    storeyH: 3.6,
    bandH: 4.4,
  });
  const landmarkBaseMat = facadeMat({
    facades: ['landmark_ashlar'],
    bands: [],
    plain: 'ashlar_plain',
    storeyH: 4.6,
    bandH: 0,
  });
  const slateRoofMat = trackMat(createWorldPlanarMaterial(painted, 'slate_roof'));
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
    facadeFn: (b: AABB2D, i: number) => [number, number] = () => [0, 0],
  ): void {
    if (list.length === 0) return;
    // Own copy of the box: it carries this group's per-building facade choice
    const geo = trackGeo(unitBox.clone());
    const choice = new Float32Array(list.length * 2);
    list.forEach((b, i) => choice.set(facadeFn(b, i), i * 2));
    geo.setAttribute('aFacade', new THREE.InstancedBufferAttribute(choice, 2));
    const inst = new THREE.InstancedMesh(geo, mat, list.length);
    inst.castShadow = true;
    inst.receiveShadow = true;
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
      districtTint.set(DISTRICT_STONE_TINT[b.district] ?? '#ffffff').lerp(WHITE, 0.55);
      tint.lerp(WHITE, 0.6).multiply(districtTint);
      inst.setColorAt(i, tint);
    });
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    root.add(inst);
  }

  // --- 5b. The building kit: each ordinary block becomes a terrace of separate houses ---
  // (buildingKit.ts). Collision still uses the block boxes in layout.buildings.
  const kitRand = (() => {
    let a = 0x1909;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  })();
  const KIT_STYLES: Record<'sandstone' | 'red_brick' | 'shopfront', KitStyle> = {
    // Honey sandstone with its door band, or pale sandstone with windows to the ground
    sandstone: {
      storeyH: 3.6,
      facade: (r1, r2) => [r1 < 0.5 ? 0 : 1, r2 < 0.3 ? FACADE_NONE : 0],
      tints: ['#fff8ec', '#f2e6cf', '#e9d8bc', '#f7e1cf', '#efeadb', '#f5dcc0'],
      flat: true,
      minW: 8,
      maxW: 14,
    },
    red_brick: {
      storeyH: 3.5,
      facade: () => [0, 0],
      tints: ['#ffffff', '#f2d9d4', '#e8cfc8', '#f6e2cf', '#dcc0b8', '#f0d0c0'],
      flat: false,
      minW: 9,
      maxW: 15,
    },
    // One shop per house; the widest run a row of different shops
    shopfront: {
      storeyH: 3.6,
      facade: (r1, r2, w) => [r1 < 0.5 ? 0 : 1, w > 12.5 ? FACADE_CYCLE : Math.floor(r2 * 3)],
      tints: ['#fffaf0', '#f4ebd9', '#ebe3d5', '#f8e4da', '#eef1e2', '#f6e8c8'],
      flat: true,
      minW: 7,
      maxW: 12,
    },
  };
  const kitHouses: { house: HouseUnit; b: AABB2D }[] = [];
  const kitRooftops: FurniturePlacement[] = [];
  const kitChimneyTops: Vec3[] = [];
  for (const style of ['sandstone', 'red_brick', 'shopfront'] as const) {
    const mat = style === 'sandstone' ? sandstoneMat : style === 'red_brick' ? redBrickMat : shopfrontMat;
    const items: { b: AABB2D; cx: number; cz: number; sx: number; sz: number; h: number; facade: [number, number]; tint: string }[] = [];
    for (const b of byStyle[style]) {
      const plan = planBlock(b, KIT_STYLES[style], kitRand);
      kitRooftops.push(...plan.rooftops);
      kitChimneyTops.push(...plan.chimneyTops);
      if (plan.coreH > 0) {
        items.push({
          b,
          cx: (b.minX + b.maxX) / 2,
          cz: (b.minZ + b.maxZ) / 2,
          sx: b.maxX - b.minX - 0.2,
          sz: b.maxZ - b.minZ - 0.2,
          h: plan.coreH,
          facade: [0, FACADE_NONE],
          tint: KIT_STYLES[style].tints[0],
        });
      }
      for (const house of plan.houses) {
        kitHouses.push({ house, b });
        items.push({ b, cx: house.cx, cz: house.cz, sx: house.sx, sz: house.sz, h: house.h, facade: house.facade, tint: house.tint });
      }
    }
    if (items.length === 0) continue;
    // Own copy of the box: it carries this group's per-house facade choice
    const geo = trackGeo(unitBox.clone());
    const choice = new Float32Array(items.length * 2);
    items.forEach((it, i) => choice.set(it.facade, i * 2));
    geo.setAttribute('aFacade', new THREE.InstancedBufferAttribute(choice, 2));
    const inst = new THREE.InstancedMesh(geo, mat, items.length);
    inst.name = `houses_${style}`;
    inst.castShadow = true;
    inst.receiveShadow = true;
    items.forEach((it, i) => {
      dummy.position.set(it.cx, it.h / 2, it.cz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(it.sx, it.h, it.sz);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
      districtTint.set(DISTRICT_STONE_TINT[it.b.district] ?? '#ffffff').lerp(WHITE, 0.55);
      tint.set(it.tint).lerp(WHITE, 0.35).multiply(districtTint);
      inst.setColorAt(i, tint);
    });
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    root.add(inst);
  }

  // For landmarks, bespoke Sketchfab GLB landmarks replace market_clocktower, assembly_arch, and princes_monument
  const landmarkBases = byStyle.landmark.filter(
    (b) =>
      b.landmarkId !== 'assembly_arch' &&
      b.landmarkId !== 'princes_monument' &&
      b.landmarkId !== 'market_clocktower',
  );
  addBuildingInstances(
    landmarkBases,
    landmarkBaseMat,
    ['#fff3da', '#f0dec0', '#e8d4b4'],
    (b) => {
      if (b.landmarkId === 'parliament_palace') return 18;
      return b.height;
    },
    () => [0, FACADE_NONE],
  );

  // Slate roofs (hipped and mansard), cornices and parapets for every house
  const roofTints = ['#ffffff', '#e6edf6', '#f1e8e2', '#dfe9e0', '#ffffff', '#f3b89a', '#e9eef0'];
  const roofMatrix4 = new THREE.Matrix4();
  for (const kind of ['hip', 'mansard'] as const) {
    const list = kitHouses.filter((k) => k.house.roof === kind);
    if (list.length === 0) continue;
    const geo = trackGeo(kind === 'hip' ? createHipRoofGeometry() : createMansardRoofGeometry());
    const inst = new THREE.InstancedMesh(geo, slateRoofMat, list.length);
    inst.name = `roofs_${kind}`;
    inst.castShadow = true;
    inst.receiveShadow = true;
    list.forEach(({ house }, i) => {
      inst.setMatrixAt(i, roofMatrix(house, roofMatrix4));
      inst.setColorAt(i, tint.set(roofTints[Math.floor(kitRand() * roofTints.length) % roofTints.length]));
    });
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    root.add(inst);
  }
  {
    const corniceMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: '#ffffff',
        roughness: 0.82,
        metalness: 0.03,
        envMapIntensity: 0.8,
      }),
    );
    const inst = new THREE.InstancedMesh(unitBox, corniceMat, Math.max(1, kitHouses.length));
    inst.name = 'cornices';
    inst.castShadow = true;
    inst.receiveShadow = true;
    kitHouses.forEach(({ house, b }, i) => {
      const flat = house.roof === 'flat';
      const ch = flat ? 1.35 : 0.5;
      const grow = flat ? 0.3 : 0.5;
      dummy.position.set(house.cx, flat ? house.h + 0.5 : house.h - 0.05, house.cz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(house.sx + grow, ch, house.sz + grow);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
      inst.setColorAt(i, tint.set(b.style === 'red_brick' ? '#dccaa6' : '#efe2c4'));
    });
    inst.count = kitHouses.length;
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    root.add(inst);
  }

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
    const bandH = 1.8;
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
  const copperRoofGeos: THREE.BufferGeometry[] = [];
  let wspuAwningGeo: THREE.BufferGeometry | null = null;
  const goldAccentGeos: THREE.BufferGeometry[] = [];
  const purpleAccentGeos: THREE.BufferGeometry[] = [];
  const greenAccentGeos: THREE.BufferGeometry[] = [];
  const woodAccentGeos: THREE.BufferGeometry[] = [];
  const clockFaceGeos: THREE.BufferGeometry[] = [];
  const glowLampGeos: THREE.BufferGeometry[] = [];

  const findLandmark = (id: string) => layout.buildings.find((b) => b.landmarkId === id);

  // 6a. Parliament Palace (Neo-Gothic wings + Sketchfab Big Ben Clocktower!)
  const parl = findLandmark('parliament_palace');
  if (parl) {
    const cx = (parl.minX + parl.maxX) / 2;
    const cz = (parl.minZ + parl.maxZ) / 2;
    // Steep palace roof & central lantern
    darkSlateGeos.push(transformedBox(parl.maxX - parl.minX - 2, 3.2, parl.maxZ - parl.minZ - 2, cx, 19.6, cz));
    // Mount high-detail Sketchfab Big Ben (Elizabeth Tower) at the NW corner facing Parliament Square
    const tx = parl.minX + 8;
    const tz = parl.minZ + 8;
    mountSketchfabModel(root, 'big_ben', {
      x: tx,
      y: 0,
      z: tz,
      targetHeight: 52,
      minRoughness: 0.45,
      envMapIntensity: 1.0,
    });
    // Corner Gothic Turrets
    for (const [ox, oz] of [
      [parl.maxX - 4, parl.minZ + 4],
      [parl.minX + 4, parl.maxZ - 4],
      [parl.maxX - 4, parl.maxZ - 4],
    ]) {
      stoneTrimGeos.push(transformedBox(5.5, 26, 5.5, ox, 13, oz));
      copperRoofGeos.push(transformedCone(4.2, 7.5, 4, ox, 29.7, oz, Math.PI / 4));
      goldAccentGeos.push(transformedCylinder(0.15, 0.35, 2.2, 5, ox, 34.2, oz));
    }
    // Ceremonial West Portico Columns facing Parliament Square
    for (let z = parl.minZ + 16; z <= parl.maxZ - 14; z += 8) {
      stoneTrimGeos.push(transformedCylinder(0.8, 0.9, 12, 8, parl.minX - 0.8, 6, z));
    }
  }

  // 6b. Princes Gothic Monument: a stepped stone plinth here; the sculpted spire itself
  // (public/assets/models/scott_monument.glb) stands on it, loaded with the other models below.
  const mon = findLandmark('princes_monument');
  if (mon) {
    const cx = (mon.minX + mon.maxX) / 2;
    const cz = (mon.minZ + mon.maxZ) / 2;
    stoneTrimGeos.push(transformedBox(18, 2.4, 18, cx, 1.2, cz));
  }

  // 6c. Market Clocktower (Sketchfab 1912 Historic Market Hall & Clocktower) + Soapbox Podium
  const mct = findLandmark('market_clocktower');
  if (mct) {
    const cx = (mct.minX + mct.maxX) / 2;
    const cz = (mct.minZ + mct.maxZ) / 2;
    const mw = mct.maxX - mct.minX;
    const md = mct.maxZ - mct.minZ;
    stoneTrimGeos.push(transformedBox(mw + 0.8, 0.6, md + 0.8, cx, 0.3, cz));
    mountSketchfabModel(root, 'market_clocktower', {
      x: cx,
      y: 0.6,
      z: cz,
      targetHeight: 34,
      maxBox: { x: mw + 4, z: md + 4 },
      rotY: Math.PI / 2,
      forceOpaque: true,
      minRoughness: 0.55,
      envMapIntensity: 0.95,
    });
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
    // Purple, white and green canvas awning over the Tea Rooms entrance (south face)
    wspuAwningGeo = buildStripedAwning(cx, wspu.maxZ, 26, 3.5, 5.9, 4.75, 0.55, paintedTileSize('awning_wspu')[0]);
    goldAccentGeos.push(transformedBox(26.2, 0.12, 0.12, cx, 5.92, wspu.maxZ + 0.08));
    // Roof Flagpoles
    goldAccentGeos.push(transformedCylinder(0.14, 0.18, 9, 6, cx - 12, wspu.height + 4.5, wspu.maxZ - 2));
    goldAccentGeos.push(transformedCylinder(0.14, 0.18, 9, 6, cx + 12, wspu.height + 4.5, wspu.maxZ - 2));
    purpleAccentGeos.push(transformedBox(4.8, 2.2, 0.2, cx - 9.6, wspu.height + 7.4, wspu.maxZ - 2));
    greenAccentGeos.push(transformedBox(4.8, 2.2, 0.2, cx + 14.4, wspu.height + 7.4, wspu.maxZ - 2));
    // Warm Safe House Entrance Lantern
    // hangs under the awning by the door, on a short brass drop
    goldAccentGeos.push(transformedCylinder(0.05, 0.05, 0.55, 5, cx, 5.35, wspu.maxZ + 0.9));
    goldAccentGeos.push(transformedBox(0.95, 0.14, 0.95, cx, 5.02, wspu.maxZ + 0.9));
    glowLampGeos.push(transformedBox(0.8, 0.95, 0.8, cx, 4.5, wspu.maxZ + 0.9));
    goldAccentGeos.push(transformedBox(0.95, 0.12, 0.95, cx, 3.98, wspu.maxZ + 0.9));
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

  // 6g. Royal Mile Assembly Arch (Sculpted Sketchfab Classical Triumphal Stone Arch!)
  const arch = findLandmark('assembly_arch');
  if (arch) {
    const cx = (arch.minX + arch.maxX) / 2;
    const cz = (arch.minZ + arch.maxZ) / 2;
    const w = arch.maxX - arch.minX;
    const d = arch.maxZ - arch.minZ;
    mountSketchfabModel(root, 'triumphal_arch', {
      x: cx,
      y: 0,
      z: cz,
      targetHeight: 20,
      maxBox: { x: w + 3, z: d + 4 },
      minRoughness: 0.62,
      envMapIntensity: 0.9,
    });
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
    const blueLampGeo = trackGeo(new THREE.SphereGeometry(0.95, 12, 10));
    const blueLampMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: '#4f94ff',
        emissive: '#2563eb',
        emissiveIntensity: 1.4,
        roughness: 0.18,
        metalness: 0.1,
      }),
    );
    const blueLamp = new THREE.Mesh(blueLampGeo, blueLampMat);
    blueLamp.position.set(cx, 6.8, bail.maxZ + 2.2);
    root.add(blueLamp);
  }

  const STONE_TRIM_TINT = new THREE.Color(0.88, 1.07, 2.2);

  // Flush merged landmark meshes (PBR materials + shadow casting)
  const addMerged = (list: THREE.BufferGeometry[], mat: THREE.Material, cast = true) => {
    if (list.length === 0) return;
    const geo = trackGeo(mergeBufferGeometries(list));
    list.forEach((g) => g.dispose());
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = cast;
    m.receiveShadow = true;
    root.add(m);
  };

  addMerged(stoneTrimGeos, trackMat(createWorldPlanarMaterial(painted, 'ashlar_plain', STONE_TRIM_TINT)));
  addMerged(darkSlateGeos, trackMat(createWorldPlanarMaterial(painted, 'slate_roof', '#9aa3b8')));
  if (wspuAwningGeo) {
    const awningMesh = new THREE.Mesh(
      trackGeo(wspuAwningGeo),
      trackMat(
        painted.createPbrMaterial('awning_wspu', { alphaTest: 0.5, side: THREE.DoubleSide, normalScale: 0.55 }),
      ),
    );
    awningMesh.castShadow = true;
    awningMesh.receiveShadow = true;
    root.add(awningMesh);
  }
  addMerged(copperRoofGeos, trackMat(createWorldPlanarMaterial(painted, 'copper_roof')));
  addMerged(
    goldAccentGeos,
    trackMat(new THREE.MeshStandardMaterial({ color: '#f0b429', roughness: 0.28, metalness: 0.78, envMapIntensity: 1.3 })),
  );
  addMerged(
    purpleAccentGeos,
    trackMat(new THREE.MeshStandardMaterial({ color: '#6a1b9a', roughness: 0.72, metalness: 0.05 })),
  );
  addMerged(
    greenAccentGeos,
    trackMat(new THREE.MeshStandardMaterial({ color: '#1b7a43', roughness: 0.72, metalness: 0.05 })),
  );
  addMerged(
    woodAccentGeos,
    trackMat(new THREE.MeshStandardMaterial({ color: '#7a4f2b', roughness: 0.65, metalness: 0.04 })),
  );
  const clockTex = trackTex(createClockFaceTexture());
  addMerged(clockFaceGeos, trackMat(new THREE.MeshBasicMaterial({ map: clockTex })), false);
  addMerged(
    glowLampGeos,
    trackMat(
      new THREE.MeshStandardMaterial({
        color: '#ffe599',
        emissive: '#ffcf66',
        emissiveIntensity: 1.5,
        roughness: 0.22,
      }),
    ),
    false,
  );

  // --- 7. Wall Poster Decals (textures.posterVotes) on hasPosterWall Buildings (1 Draw Call!) ---
  const posterBuildings = layout.buildings.filter((b) => b.hasPosterWall);
  const posterTransforms: { x: number; y: number; z: number; rotY: number }[] = [];
  for (const b of posterBuildings) {
    const cx = (b.minX + b.maxX) / 2;
    const cz = (b.minZ + b.maxZ) / 2;
    posterTransforms.push({ x: cx, y: 4.4, z: b.maxZ + 0.16, rotY: 0 });
    if (b.maxX - b.minX > 36) {
      posterTransforms.push({ x: b.maxX + 0.16, y: 4.4, z: cz, rotY: Math.PI / 2 });
    }
  }
  if (posterTransforms.length > 0) {
    const posterQuadGeo = trackGeo(new THREE.PlaneGeometry(3.4, 5.1));
    const posterMat = trackMat(
      new THREE.MeshStandardMaterial({ map: textures.posterVotes, roughness: 0.76, metalness: 0.02 }),
    );
    const posterInst = new THREE.InstancedMesh(posterQuadGeo, posterMat, posterTransforms.length);
    posterInst.receiveShadow = true;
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

  // --- 8. Storybook Street Furniture + Sculpted Sketchfab Hero Props ---
  const fixedFurniture: FurniturePlacement[] = [];
  // Iconic Edwardian British Postboxes (Sketchfab british_postbox.glb at all mission posting locations!)
  // (one InstancedMesh per model part: all postboxes together cost a single draw call)
  mountInstancedSketchfabModels(
    root,
    'british_postbox',
    layout.pillarBoxes.map((pb) => ({ x: pb.position.x, y: 0, z: pb.position.z })),
    { targetHeight: 1.62, minRoughness: 0.32, envMapIntensity: 1.05 },
  );

  // Sculpted Sketchfab Victorian Stone Fountains in Princes Gardens & Parliament Square
  const sketchfabFountains = [
    { x: -147, z: -135, height: 4.4 },
    { x: 150, z: 146, height: 4.8 },
  ];
  mountInstancedSketchfabModels(
    root,
    'victorian_fountain',
    sketchfabFountains.map((f) => ({ x: f.x, y: 0.04, z: f.z, targetHeight: f.height })),
    { minRoughness: 0.45, envMapIntensity: 1.0 },
    150,
  );

  // Hero Sketchfab Old English Street Lamps framing iconic plazas & boulevards
  const heroLamps = [
    { x: -186, z: -168 },
    { x: -186, z: -148 },
    { x: -166, z: -186 },
    { x: -128, z: -186 },
    { x: -164, z: -40 },
    { x: -136, z: -40 },
    { x: 136, z: -36 },
    { x: 164, z: -36 },
    { x: 130, z: 134 },
    { x: 170, z: 134 },
    { x: 130, z: 164 },
    { x: 170, z: 164 },
  ];
  mountInstancedSketchfabModels(
    root,
    'victorian_lamp',
    heroLamps.map((hl) => ({ x: hl.x, y: 0, z: hl.z })),
    { targetHeight: 5.1, minRoughness: 0.28, envMapIntensity: 1.15 },
    120,
  );

  // The five newspaper kiosks (where a suffragette can swap her hat to lose the police)
  for (const k of [
    { x: -186, z: -185, ry: 0 },
    { x: 185, z: -185, ry: Math.PI },
    { x: -184, z: -16, ry: Math.PI / 2 },
    { x: -116, z: 185, ry: 0 },
    { x: 126, z: 185, ry: Math.PI },
  ]) {
    fixedFurniture.push({ kind: 'kiosk', ...k, tint: 0x2f6b4a });
  }
  // Wrought-iron railings framing Parliament Square (x = 185) with short returns
  for (let z = 128; z <= 172; z += 4) fixedFurniture.push({ kind: 'railing', x: 185, z, ry: Math.PI / 2 });
  for (let x = 175; x <= 183; x += 4) {
    fixedFurniture.push({ kind: 'railing', x, z: 126, ry: 0 });
    fixedFurniture.push({ kind: 'railing', x, z: 174, ry: 0 });
  }
  // Tram stop flags on the pavement beside each stop
  for (const stop of layout.tramStops) {
    const ox = stop.position.x < 0 ? -5.2 : 5.2;
    const oz = stop.position.z < 0 ? -5.2 : 5.2;
    let sx = stop.position.x + ox;
    let sz = stop.position.z + oz;
    if (isPointInSolidBuilding(sx, sz, 1.5, 0)) {
      sx = stop.position.x - ox;
      sz = stop.position.z - oz;
    }
    fixedFurniture.push({ kind: 'tramStop', x: sx, z: sz, ry: 0 });
  }
  // Hero Garden Benches (Sketchfab park_bench.glb) in Princes Gardens, Market Square & Parliament Square
  const heroBenches = [
    { x: -162, z: -147, ry: Math.PI / 2 },
    { x: -132, z: -147, ry: -Math.PI / 2 },
    { x: -147, z: -164, ry: 0 },
    { x: -147, z: -126, ry: Math.PI },
    { x: 140, z: -22, ry: 0 },
    { x: 160, z: -22, ry: 0 },
    { x: 136, z: 162, ry: Math.PI },
    { x: 162, z: 162, ry: Math.PI },
  ];
  mountInstancedSketchfabModels(
    root,
    'park_bench',
    heroBenches.map((b) => ({ x: b.x, y: 0.04, z: b.z, rotY: b.ry })),
    { targetHeight: 0.96, minRoughness: 0.45, envMapIntensity: 0.9 },
  );
  for (const f of [
    { x: -168, z: -135 },
    { x: -126, z: -135 },
    { x: -168, z: -168 },
    { x: -126, z: -168 },
    { x: 132, z: 142 },
    { x: 164, z: 142 },
  ]) {
    fixedFurniture.push({ kind: 'flowerBed', ...f, ry: 0 });
  }
  // The old city's park and verge trees, kept where they still fit
  const keptTrees: Vec2[] = [
    { x: -176, z: -176 }, { x: -162, z: -176 }, { x: -130, z: -176 }, { x: -116, z: -176 },
    { x: -176, z: -158 }, { x: -176, z: -132 }, { x: -176, z: -118 },
    { x: -116, z: -156 }, { x: -116, z: -130 }, { x: -116, z: -118 },
    { x: -162, z: -118 }, { x: -132, z: -118 },
    { x: 126, z: 126 }, { x: 170, z: 126 }, { x: 126, z: 170 }, { x: 170, z: 170 },
    { x: 148, z: 172 }, { x: 126, z: 148 },
    { x: 128, z: -76 }, { x: 170, z: -76 }, { x: 170, z: -28 },
    { x: -182, z: -30 }, { x: -116, z: -78 }, { x: -72, z: 162 },
  ];
  const oakGreens = [0x5d9b4f, 0x6fae55, 0x4f8a45, 0x7fb45a];
  keptTrees.forEach((t, i) => {
    if (
      !isOnRoadCorridor(t.x, t.z, 1.2) &&
      !isPointInSolidBuilding(t.x, t.z, 2.2, 0) &&
      !isNearKeyZone(layout, t.x, t.z, 6.2)
    ) {
      fixedFurniture.push({
        kind: 'treeOak',
        x: t.x,
        z: t.z,
        ry: i * 0.8,
        scale: 0.95 + ((i * 37) % 30) / 100,
        tint: oakGreens[i % oakGreens.length],
      });
    }
  });

  // Spots that must stay clear: mission steps, postcards, doors, spawns, the market stalls
  const furnitureExclusions: { x: number; z: number; r: number }[] = [
    { ...layout.playerStart, r: 5 },
    { ...layout.bailHouseRespawn, r: 5 },
    { ...layout.mpStagePos, r: 6 },
    { ...layout.soapboxPos, r: 5 },
    { ...layout.railingsPos, r: 3 },
    ...layout.safeHouses.map((h) => ({ ...h.entryPos, r: 5 })),
    ...layout.vehicleSpawns.map((v) => ({ ...v.position, r: 5 })),
    ...layout.pillarBoxes.map((p) => ({ ...p.position, r: 2.2 })),
    ...layout.tramStops.map((t) => ({ ...t.position, r: 4 })),
    ...MINISTRY_WINDOWS.map((w) => ({ ...w.interactPos, r: 4 })),
    ...POSTCARDS.map((c) => ({ x: c.position.x, z: c.position.z, r: 3 })),
    ...MISSIONS.flatMap((m) => [
      { ...m.startPos, r: 4.5 },
      ...m.steps.map((st) => ({ ...st.interactPos, r: Math.min(6, Math.max(3, st.radius)) })),
    ]),
    // Market stalls and the Princes Gardens bandstand (drawn with the vignettes below)
    { x: 112, z: -48, r: 3.4 },
    { x: 112, z: -24, r: 3.4 },
    { x: 176, z: -48, r: 3.4 },
    { x: 176, z: -24, r: 3.4 },
    { x: 132, z: -12, r: 3.4 },
    { x: 162, z: -12, r: 3.4 },
    { x: -147, z: -116, r: 6 },
    // Keep procedural street furniture clear of Sketchfab fountains, hero lamps, and hero benches
    ...sketchfabFountains.map((f) => ({ x: f.x, z: f.z, r: 4.5 })),
    ...heroLamps.map((l) => ({ x: l.x, z: l.z, r: 3.2 })),
    ...heroBenches.map((b) => ({ x: b.x, z: b.z, r: 2.6 })),
  ];
  const furniture = createStreetFurniture(
    [...planStreetFurniture({ layout, exclusions: furnitureExclusions, fixed: fixedFurniture }), ...kitRooftops],
  );
  root.add(furniture.mesh);

  // Sculpted landmark models (one draw call each), loaded in the background
  const monumentSite = findLandmark('princes_monument');
  const sculpted = loadSculptedLandmarks([
    ...(monumentSite
      ? [{
          file: 'scott_monument' as const,
          x: (monumentSite.minX + monumentSite.maxX) / 2,
          y: 2.4, // on the stone plinth
          z: (monumentSite.minZ + monumentSite.maxZ) / 2,
          scale: 1.2,
          rotY: 0,
          brightness: 1.45, // soot-dark sandstone, lifted so it reads at golden hour
        }]
      : []),
    // Princes Gardens bandstand, steps facing the monument
    { file: 'bandstand_gazebo' as const, x: -147, y: 0, z: -116, scale: 1.3, rotY: Math.PI },
  ], painted.base.replace(/textures\/$/, 'models/'));
  root.add(sculpted.group);

  // Twilight glow around every gas lantern (hidden in golden hour: no transparent overdraw)
  let lampHaloMat: THREE.MeshBasicMaterial | null = null;
  let lampHalosMesh: THREE.InstancedMesh | null = null;
  if (furniture.lamps.length > 0) {
    const haloGeo = trackGeo(new THREE.OctahedronGeometry(0.95, 0));
    lampHaloMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: '#ffcf5e',
        transparent: true,
        opacity: 0.36,
        depthWrite: false,
      }),
    );
    const lampHalos = new THREE.InstancedMesh(haloGeo, lampHaloMat, furniture.lamps.length);
    lampHalos.name = 'lamp_halos';
    lampHalos.visible = false;
    lampHalosMesh = lampHalos;
    furniture.lamps.forEach((p, i) => {
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      lampHalos.setMatrixAt(i, dummy.matrix);
    });
    lampHalos.instanceMatrix.needsUpdate = true;
    root.add(lampHalos);
  }

  const kioskPositions = furniture.kioskPositions;
  const chimneyTops: Vec3[] = kitChimneyTops;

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

    const WOOD = 0x7a4e2d;
    const CRATE = 0xa67647;
    const CREAM = 0xf5eedb;
    const CRIMSON = 0x9c2831;
    const GREEN = 0x1b7a43;
    const PURPLE = 0x6a1b9a;
    const STONE = 0xc9b592;
    const FLOWER_A = 0xd94b64;
    const FLOWER_B = 0xe8b931;

    // 1. Market Square Edwardian Market Stalls (striped canopies + wooden tables + produce crates)
    const stalls: { x: number; z: number; ry: number; accent: number }[] = [
      { x: 112, z: -48, ry: Math.PI / 2, accent: CRIMSON },
      { x: 112, z: -24, ry: Math.PI / 2, accent: GREEN },
      { x: 176, z: -48, ry: -Math.PI / 2, accent: PURPLE },
      { x: 176, z: -24, ry: -Math.PI / 2, accent: CRIMSON },
      { x: 132, z: -12, ry: 0, accent: GREEN },
      { x: 162, z: -12, ry: 0, accent: CRIMSON },
    ];
    for (const s of stalls) {
      const cosR = Math.cos(s.ry);
      const sinR = Math.sin(s.ry);
      const local = (lx: number, ly: number, lz: number, w: number, h: number, d: number, col: number) => {
        pushPropBox(w, h, d, s.x + lx * cosR + lz * sinR, ly, s.z - lx * sinR + lz * cosR, col, s.ry);
      };
      // Counter table & corner posts
      local(0, 0.55, 0, 4.2, 0.95, 1.5, WOOD);
      local(-1.95, 1.55, -0.62, 0.14, 2.5, 0.14, WOOD);
      local(1.95, 1.55, -0.62, 0.14, 2.5, 0.14, WOOD);
      local(-1.95, 1.48, 0.62, 0.14, 2.35, 0.14, WOOD);
      local(1.95, 1.48, 0.62, 0.14, 2.35, 0.14, WOOD);
      // Striped canopy awning
      local(-1.4, 2.78, 0, 1.4, 0.16, 2.1, s.accent);
      local(0, 2.78, 0, 1.4, 0.16, 2.1, CREAM);
      local(1.4, 2.78, 0, 1.4, 0.16, 2.1, s.accent);
      // Goods & flower crates on counter
      local(-1.1, 1.18, 0, 0.9, 0.35, 0.7, CRATE);
      local(0.2, 1.18, 0, 0.85, 0.32, 0.7, FLOWER_A);
      local(1.2, 1.18, 0, 0.85, 0.32, 0.7, FLOWER_B);
    }

    // 2. The Princes Gardens bandstand is a sculpted model (bandstand_gazebo.glb), loaded below

    // 6. A striped awning over each shop (on the fronts that face north, as before)
    const awningAccents = [CRIMSON, GREEN, PURPLE, 0x264b73, 0xc47a1e, 0x2f7a72];
    kitHouses.forEach(({ house, b }, i) => {
      if (b.style !== 'shopfront' || house.fz !== 1 || house.facade[1] === FACADE_NONE) return;
      const frontZ = house.cz + house.sz / 2;
      if (MINISTRY_WINDOWS.some((w) => Math.abs(w.panePos.z - frontZ) < 2 && Math.abs(w.panePos.x - house.cx) < house.sx / 2 + 3)) return;
      const span = house.sx - 1.4;
      if (span < 3) return;
      const accent = awningAccents[i % awningAccents.length];
      pushPropBox(span, 0.28, 2.4, house.cx, 4.35, frontZ + 1.2, accent);
      pushPropBox(span * 0.96, 0.18, 2.46, house.cx, 4.16, frontZ + 1.25, CREAM);
    });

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
    const propMat = trackMat(
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0.06, envMapIntensity: 0.85 }),
    );
    const propMesh = new THREE.Mesh(propMerged, propMat);
    propMesh.name = 'edwardian_street_vignettes';
    propMesh.castShadow = true;
    propMesh.receiveShadow = true;
    root.add(propMesh);
  }

  // 8h. Breakable Ministry Shopfront Glass Panes (PBR reflective glass!)
  const ministryPaneGeo = trackGeo(new THREE.BoxGeometry(5.05, 3.05, 0.14));
  const ministryPaneMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.08,
      metalness: 0.35,
      envMapIntensity: 1.45,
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
  addMerged(signQuads, trackMat(new THREE.MeshStandardMaterial({ map: signAtlas, roughness: 0.42, metalness: 0.12 })), false);
  addMerged(signPostGeos, trackMat(new THREE.MeshStandardMaterial({ color: '#1c1f26', roughness: 0.36, metalness: 0.72 })));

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
    new THREE.MeshStandardMaterial({
      map: textures.bunting,
      transparent: true,
      alphaTest: 0.35,
      roughness: 0.78,
      metalness: 0.02,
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
  const barricadeMat = trackMat(new THREE.MeshStandardMaterial({ map: barricadeTex, roughness: 0.68, metalness: 0.05 }));
  const barricadeLegMat = trackMat(new THREE.MeshStandardMaterial({ color: '#2b2520', roughness: 0.78, metalness: 0.1 }));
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
  // Where the camera is, for the furniture's distance fade (set by followCamera)
  const furnitureCam = new THREE.Vector3(layout.playerStart.x, 20, layout.playerStart.z);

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
        hemiLight.intensity = 0.78;
        sunLight.color.set('#ff9a6e');
        sunLight.intensity = 0.78;
        rimLight.color.set('#5c6ba8');
        rimLight.intensity = 0.35;
        cloudMat.color.set('#5e5582');
        cloudMat.emissive.set('#44345c');
        sunMat.color.set('#ff9c7a');
        sunDisc.scale.setScalar(0.8);
        if (lampHalosMesh) lampHalosMesh.visible = true;
        if (lampHaloMat) {
          lampHaloMat.opacity = 0.36;
          lampHaloMat.color.set('#ffcf5e');
        }
      } else {
        hemiLight.color.set('#c8d9f4');
        hemiLight.groundColor.set('#6d5742');
        hemiLight.intensity = 0.95;
        sunLight.color.set('#ffd394');
        sunLight.intensity = 1.85;
        rimLight.color.set('#9ab9e8');
        rimLight.intensity = 0.42;
        cloudMat.color.set('#fff2df');
        cloudMat.emissive.set('#f5cfa0');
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
      furnitureCam.copy(cameraPos);
      updateInstancedPropCulling(cameraPos);
      sky.mesh.position.copy(cameraPos);
      sunDisc.position.set(
        cameraPos.x + SUN_DIR.x * (SKY_RADIUS - 20),
        cameraPos.y + SUN_DIR.y * (SKY_RADIUS - 20),
        cameraPos.z + SUN_DIR.z * (SKY_RADIUS - 20),
      );
      sunDisc.lookAt(cameraPos);

      // Quantize sun shadow frustum around camera target to eliminate shadow shimmer
      const snap = 2.0;
      const sx = Math.round(cameraPos.x / snap) * snap;
      const sz = Math.round(cameraPos.z / snap) * snap;
      sunLight.target.position.set(sx, 0, sz);
      sunLight.position.set(sx - 115, 96, sz - 78);
      sunLight.target.updateMatrixWorld();
    },
    getFogColor() {
      return fogColor;
    },
    syncBrokenWindows,
    update(dt: number) {
      const safeDt = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.05) : 0;
      swayTime += safeDt;
      furniture.update(safeDt, furnitureCam);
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
      furniture.dispose();
      sculpted.dispose();
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
      for (const t of ownedTextures) t.dispose();
    },
  };
}
