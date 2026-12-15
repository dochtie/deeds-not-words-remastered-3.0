import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { IndoorSceneId, Vec2 } from '../types/game';
import { PaintedTextures, paintedTileSize, type PaintedName } from './paintedTextures';
import { mountSketchfabModel } from './landmarkModels';
import { CharacterCrowd } from './entities/storybookCharacter';
import { mpLook, SPEAKER_LOOK } from './entities/characterLooks';

/** A seated or standing person in the Commons Chamber. */
interface ChamberFigure {
  x: number;
  y: number;
  z: number;
  heading: number;
  seated: boolean;
}

const _figMatrix = new THREE.Matrix4();
const _figQuat = new THREE.Quaternion();
const _figPos = new THREE.Vector3();
const _figScale = new THREE.Vector3(1, 1, 1);
const _yAxis = new THREE.Vector3(0, 1, 0);

/** One painted surface rectangle inside a room. facing is the way its front looks. */
interface PaintedQuad {
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  facing: 'up' | '+x' | '-x' | '+z' | '-z';
}

export interface IndoorHotspot {
  readonly id: 'primary_game' | 'williams_article' | 'exit_door';
  readonly pos: Vec2;
  readonly radius: number;
  readonly prompt: string;
}

export interface IndoorRoomConfig {
  readonly id: IndoorSceneId;
  readonly title: string;
  readonly subtitle: string;
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
  readonly spawnPos: Vec2;
  readonly spawnHeading: number;
  readonly backgroundColor: number;
  readonly hotspots: readonly IndoorHotspot[];
}

export const INDOOR_ROOMS: Readonly<Record<IndoorSceneId, IndoorRoomConfig>> = {
  parliament: {
    id: 'parliament',
    title: 'Houses of Parliament — Commons Chamber',
    subtitle: 'Walk to the Strangers\' Gallery railing and interrupt the MP\'s speech!',
    minX: -9.5,
    maxX: 9.5,
    minZ: -5.5,
    maxZ: 8.8,
    spawnPos: { x: 0, z: 6.0 },
    spawnHeading: Math.PI, // Facing north (-Z) toward the Speaker's Chair & Dispatch Box
    backgroundColor: 0x1e1814,
    hotspots: [
      {
        id: 'primary_game',
        pos: { x: 0, z: 2.2 },
        radius: 3.2,
        prompt: '[E] Lean Over Strangers\' Gallery — Interrupt MP\'s Speech!',
      },
      {
        id: 'exit_door',
        pos: { x: 0, z: 8.4 },
        radius: 1.8,
        prompt: '[E] Exit to Parliament Square',
      },
    ],
  },
  press_cellar: {
    id: 'press_cellar',
    title: 'Royal Mile — Secret Underground Press',
    subtitle: 'Step up to the cast-iron rotary printing press to run the underground edition!',
    minX: -6.8,
    maxX: 6.8,
    minZ: -5.2,
    maxZ: 6.2,
    spawnPos: { x: 0, z: 3.9 },
    spawnHeading: Math.PI,
    backgroundColor: 0x1a1310,
    hotspots: [
      {
        id: 'primary_game',
        pos: { x: 0, z: 0.9 },
        radius: 3.1,
        prompt: '[E] Operate the Secret Rotary Printing Press!',
      },
      {
        id: 'exit_door',
        pos: { x: 0, z: 5.9 },
        radius: 1.6,
        prompt: '[E] Climb Cellar Stairs to Royal Mile',
      },
    ],
  },
  tea_rooms: {
    id: 'tea_rooms',
    title: 'WSPU Tea Rooms & Bookshop Parlor',
    subtitle: 'Plan the 1911 Census Boycott at the chalkboard or inspect the framed newspaper!',
    minX: -7.8,
    maxX: 7.8,
    minZ: -5.2,
    maxZ: 6.6,
    spawnPos: { x: 0, z: 4.0 },
    spawnHeading: Math.PI,
    backgroundColor: 0x261c16,
    hotspots: [
      {
        id: 'primary_game',
        pos: { x: -2.2, z: -2.4 },
        radius: 3.0,
        prompt: '[E] Plan 1911 Census Boycott at the Chalkboard!',
      },
      {
        id: 'williams_article',
        pos: { x: 4.4, z: -2.4 },
        radius: 3.0,
        prompt: '[E] Read Framed Newspaper: "Local Teacher Mr Williams..."',
      },
      {
        id: 'exit_door',
        pos: { x: 0, z: 6.2 },
        radius: 1.6,
        prompt: '[E] Step Outside to Edwardian Streets',
      },
    ],
  },
};

function mergeColoredParts(
  parts: readonly { geo: THREE.BufferGeometry; color: number }[],
): THREE.BufferGeometry {
  const nonIndexed: { geo: THREE.BufferGeometry; col: THREE.Color }[] = [];
  let totalVerts = 0;

  for (let i = 0; i < parts.length; i += 1) {
    const src = parts[i].geo;
    const ni = src.index ? src.toNonIndexed() : src.clone();
    if (!ni.getAttribute('normal')) ni.computeVertexNormals();
    totalVerts += ni.getAttribute('position').count;
    nonIndexed.push({ geo: ni, col: new THREE.Color(parts[i].color) });
    src.dispose();
  }

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const colors = new Float32Array(totalVerts * 3);

  let offset = 0;
  for (let p = 0; p < nonIndexed.length; p += 1) {
    const { geo, col } = nonIndexed[p];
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
      colors[idx] = col.r;
      colors[idx + 1] = col.g;
      colors[idx + 2] = col.b;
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

function boxPart(
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  color: number,
  ry = 0,
): { geo: THREE.BufferGeometry; color: number } {
  const g = new THREE.BoxGeometry(w, h, d);
  if (ry !== 0) g.rotateY(ry);
  g.translate(x, y, z);
  return { geo: g, color };
}

function cylPart(
  rt: number,
  rb: number,
  h: number,
  seg: number,
  x: number,
  y: number,
  z: number,
  color: number,
): { geo: THREE.BufferGeometry; color: number } {
  const g = new THREE.CylinderGeometry(rt, rb, h, seg);
  g.translate(x, y, z);
  return { geo: g, color };
}

function createChalkboardTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#1b2b24';
  ctx.fillRect(0, 0, 512, 256);
  ctx.strokeStyle = '#6e4526';
  ctx.lineWidth = 14;
  ctx.strokeRect(7, 7, 498, 242);

  ctx.fillStyle = '#f8f5e8';
  ctx.font = 'bold 34px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('VOTES FOR WOMEN!', 256, 62);

  ctx.fillStyle = '#f4c44e';
  ctx.font = 'bold 22px Georgia, serif';
  ctx.fillText('1911 CENSUS BOYCOTT MEETING', 256, 108);

  ctx.fillStyle = '#d8f3dc';
  ctx.font = '19px Georgia, serif';
  ctx.fillText('• "If women don\'t count, neither shall they be counted!"', 256, 154);
  ctx.fillText('• Wallyford P7 Study Group — Mr Williams', 256, 192);
  ctx.fillStyle = '#c084fc';
  ctx.font = 'bold 18px Georgia, serif';
  ctx.fillText('DEEDS, NOT WORDS! ★ EDINBURGH', 256, 228);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createWilliamsWallFrameTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 384;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  const drawFrame = (img?: HTMLImageElement) => {
    ctx.fillStyle = '#f2e8cf';
    ctx.fillRect(0, 0, 384, 512);
    ctx.strokeStyle = '#141019';
    ctx.lineWidth = 10;
    ctx.strokeRect(10, 10, 364, 492);
    ctx.strokeStyle = '#d99b26';
    ctx.lineWidth = 4;
    ctx.strokeRect(20, 20, 344, 472);

    ctx.fillStyle = '#141019';
    ctx.font = 'bold 20px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText('WALLYFORD CHRONICLE', 192, 54);
    ctx.fillStyle = '#6a1b9a';
    ctx.fillRect(36, 66, 312, 4);

    ctx.fillStyle = '#141019';
    ctx.font = 'bold 24px Georgia, serif';
    ctx.fillText('LOCAL TEACHER', 192, 104);
    ctx.fillText('MR WILLIAMS BACKS', 192, 134);
    ctx.fillStyle = '#1b7a43';
    ctx.fillText('VOTES FOR WOMEN!', 192, 164);

    if (img) {
      ctx.drawImage(img, 72, 182, 240, 240);
      ctx.strokeStyle = '#141019';
      ctx.lineWidth = 4;
      ctx.strokeRect(72, 182, 240, 240);
    } else {
      ctx.fillStyle = '#cbb997';
      ctx.fillRect(72, 182, 240, 240);
    }

    ctx.fillStyle = '#141019';
    ctx.font = 'bold 16px Georgia, serif';
    ctx.fillText('Wallyford Primary P7 Special!', 192, 456);
  };

  drawFrame();
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;

  if (typeof Image !== 'undefined') {
    const img = new Image();
    img.onload = () => {
      drawFrame(img);
      tex.needsUpdate = true;
    };
    img.src = './assets/art/portrait_mr_williams.webp';
  }
  return tex;
}

export class IndoorSceneManager {
  readonly root: THREE.Group;

  private activeId: IndoorSceneId | null = null;
  private readonly rooms = new Map<IndoorSceneId, THREE.Group>();
  private readonly sharedMat: THREE.MeshStandardMaterial;
  private readonly ringMat: THREE.MeshBasicMaterial;
  private readonly exitRingMat: THREE.MeshBasicMaterial;
  private readonly animatedParts: { obj: THREE.Object3D; kind: 'roller' | 'ring' }[] = [];
  /** The Members, Mr Speaker and the Member at the Dispatch Box (one draw call + outline). */
  private chamberCrowd: CharacterCrowd | null = null;
  private readonly chamberFigures: ChamberFigure[] = [];
  private animTime = 0;
  private readonly paintedMats = new Map<PaintedName, THREE.MeshStandardMaterial>();

  /**
   * painted: the remaster's painted texture set. Rooms are built on first entry, so their
   * floor, wall and carpet pictures only load when a player first goes inside.
   */
  constructor(private readonly painted: PaintedTextures | null = null) {
    this.root = new THREE.Group();
    this.root.name = 'edwardian_interiors_root';
    this.root.visible = false;

    // Warm indoor Edwardian chandelier / gaslight illumination (balanced without wall glare hotspots)
    const hemi = new THREE.HemisphereLight('#ffebd0', '#4f3828', 0.95);
    const key = new THREE.DirectionalLight('#ffd798', 1.15);
    key.position.set(5, 10, 9);
    const frontGaslight = new THREE.PointLight('#ffcc80', 11, 24, 1.8);
    frontGaslight.position.set(0, 4.4, 2.0);
    const sideAccent = new THREE.PointLight('#ffdfaa', 6.5, 20, 1.8);
    sideAccent.position.set(-4.2, 3.8, -0.5);
    this.root.add(hemi, key, frontGaslight, sideAccent);

    this.sharedMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.62,
      metalness: 0.08,
      envMapIntensity: 0.85,
    });
    this.ringMat = new THREE.MeshBasicMaterial({
      color: 0xf4c44e,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
    });
    this.exitRingMat = new THREE.MeshBasicMaterial({
      color: 0x1b7a43,
      transparent: true,
      opacity: 0.82,
      side: THREE.DoubleSide,
    });
  }

  getActiveId(): IndoorSceneId | null {
    return this.activeId;
  }

  getActiveConfig(): IndoorRoomConfig | null {
    return this.activeId ? INDOOR_ROOMS[this.activeId] : null;
  }

  enter(id: IndoorSceneId): IndoorRoomConfig {
    if (!this.rooms.has(id)) {
      const built =
        id === 'parliament'
          ? this.buildParliamentChamber()
          : id === 'press_cellar'
            ? this.buildPrintingCellar()
            : this.buildTeaRoomsParlor();
      this.rooms.set(id, built);
      this.root.add(built);
    }

    for (const [roomId, group] of this.rooms.entries()) {
      group.visible = roomId === id;
    }
    this.activeId = id;
    this.root.visible = true;
    return INDOOR_ROOMS[id];
  }

  exit(): void {
    this.activeId = null;
    this.root.visible = false;
  }

  findNearbyHotspot(playerPos: Vec2): IndoorHotspot | null {
    const cfg = this.getActiveConfig();
    if (!cfg) return null;
    let best: IndoorHotspot | null = null;
    let bestDist = Infinity;
    for (let i = 0; i < cfg.hotspots.length; i += 1) {
      const h = cfg.hotspots[i];
      const d = Math.hypot(playerPos.x - h.pos.x, playerPos.z - h.pos.z);
      if (d <= h.radius && d < bestDist) {
        bestDist = d;
        best = h;
      }
    }
    return best;
  }

  clampPosition(pos: Vec2): void {
    const cfg = this.getActiveConfig();
    if (!cfg) return;
    if (pos.x < cfg.minX) pos.x = cfg.minX;
    if (pos.x > cfg.maxX) pos.x = cfg.maxX;
    if (pos.z < cfg.minZ) pos.z = cfg.minZ;
    if (pos.z > cfg.maxZ) pos.z = cfg.maxZ;
  }

  update(dt: number): void {
    if (!this.activeId) return;
    const safeDt = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.05) : 0;
    this.animTime += safeDt;

    if (this.activeId === 'parliament') this.poseChamber();

    for (let i = 0; i < this.animatedParts.length; i += 1) {
      const item = this.animatedParts[i];
      if (!item.obj.parent?.visible) continue;
      if (item.kind === 'roller') {
        item.obj.rotation.x += safeDt * 3.2;
      } else if (item.kind === 'ring') {
        const s = 1 + 0.08 * Math.sin(this.animTime * 3.8);
        item.obj.scale.set(s, s, 1);
      }
    }
  }

  /** Poses the Chamber's people: seated Members listen, the Member at the Dispatch Box orates. */
  private poseChamber(): void {
    const crowd = this.chamberCrowd;
    if (!crowd) return;
    const t = this.animTime;
    crowd.begin();
    this.chamberFigures.forEach((f, i) => {
      const orator = i === this.chamberFigures.length - 1;
      const sway = orator ? Math.sin(t * 2.4) * 0.25 : 0;
      const bob = orator ? Math.abs(Math.sin(t * 4.2)) * 0.05 : 0;
      _figQuat.setFromAxisAngle(_yAxis, f.heading + sway);
      _figMatrix.compose(_figPos.set(f.x, f.y + bob, f.z), _figQuat, _figScale);
      if (f.seated) {
        // Thighs forward, arms resting on the lap; a few nod along
        const nod = Math.sin(t * 1.3 + i * 1.7) > 0.85 ? 0.25 : 0;
        crowd.push(i, _figMatrix, -1.2, -1.15, -0.75, -0.7, 0.05, -0.05, nod * Math.sin(t * 6));
      } else {
        // Waving a paper at the House
        const wave = Math.sin(t * 3.1);
        crowd.push(i, _figMatrix, 0.05, -0.05, -0.35, -1.9 + wave * 0.45, 0.08, -0.25 - wave * 0.15, Math.sin(t * 1.7) * 0.4);
      }
    });
    crowd.end();
  }

  /**
   * Lays painted textures over a room's floor and walls at true size (one mesh per texture).
   * Quads sit a few millimetres in front of the coloured shell, which stays as the fallback
   * colour and gives the walls their thickness.
   */
  private addPaintedSurfaces(parent: THREE.Group, surfaces: Partial<Record<PaintedName, PaintedQuad[]>>): void {
    if (!this.painted) return;
    for (const [name, quads] of Object.entries(surfaces) as [PaintedName, PaintedQuad[]][]) {
      if (!quads?.length) continue;
      const [tw, th] = paintedTileSize(name);
      const geos = quads.map((q) => {
        const geo = new THREE.PlaneGeometry(q.w, q.h);
        const uv = geo.getAttribute('uv');
        // Walls start their pattern at the floor; floors line up across the room
        const u0 = q.facing === 'up' ? (q.x - q.w / 2) / tw : 0;
        const v0 = q.facing === 'up' ? (-q.z - q.h / 2) / th : (q.y - q.h / 2) / th;
        for (let i = 0; i < uv.count; i += 1) {
          uv.setXY(i, u0 + (uv.getX(i) * q.w) / tw, v0 + (uv.getY(i) * q.h) / th);
        }
        if (q.facing === 'up') geo.rotateX(-Math.PI / 2);
        else if (q.facing === '-z') geo.rotateY(Math.PI);
        else if (q.facing === '+x') geo.rotateY(Math.PI / 2);
        else if (q.facing === '-x') geo.rotateY(-Math.PI / 2);
        geo.translate(q.x, q.y, q.z);
        return geo;
      });
      let mat = this.paintedMats.get(name);
      if (!mat) {
        mat = this.painted.createPbrMaterial(name, { normalScale: 0.9, envMapIntensity: 0.85 });
        if (name === 'ashlar_plain') mat.color.setRGB(0.8, 0.92, 1.75);
        this.paintedMats.set(name, mat);
      }
      const mesh = new THREE.Mesh(mergeGeometries(geos), mat);
      mesh.name = `interior_${name}`;
      mesh.receiveShadow = true;
      geos.forEach((g) => g.dispose());
      parent.add(mesh);
    }
  }

  private addFloorRing(parent: THREE.Group, pos: Vec2, isExit: boolean): void {
    const geo = new THREE.RingGeometry(0.95, 1.35, 24);
    geo.rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(geo, isExit ? this.exitRingMat : this.ringMat);
    mesh.position.set(pos.x, 0.06, pos.z);
    parent.add(mesh);
    this.animatedParts.push({ obj: mesh, kind: 'ring' });
  }

  // ---------------------------------------------------------------------------
  // 1. Houses of Parliament — House of Commons Debating Chamber
  // ---------------------------------------------------------------------------
  private buildParliamentChamber(): THREE.Group {
    const g = new THREE.Group();
    g.name = 'interior_parliament_chamber';

    const OAK = 0x5c381f;
    const DARK_OAK = 0x3b2313;
    const COMMONS_GREEN = 0x166534;
    const CARPET = 0x7c1d26;
    const GOLD = 0xe0b243;
    const GLASS = 0xf4cf76;
    const STONE = 0xbda886;

    const parts: { geo: THREE.BufferGeometry; color: number }[] = [
      // Polished oak floor + central crimson carpet aisle + stone border
      boxPart(24, 0.2, 22, 0, -0.1, 0, OAK),
      boxPart(5.4, 0.05, 17, 0, 0.02, -0.5, CARPET),
      boxPart(5.8, 0.04, 17.4, 0, 0.01, -0.5, GOLD),

      // Carved oak walls & Gothic stone upper gallery
      boxPart(24, 5.5, 0.6, 0, 2.75, -10.5, OAK),
      boxPart(24, 5.5, 0.6, 0, 2.75, 10.2, OAK),
      boxPart(0.6, 5.5, 21, -11.5, 2.75, 0, OAK),
      boxPart(0.6, 5.5, 21, 11.5, 2.75, 0, OAK),
      // Upper Gothic stone arches & coffered oak ceiling
      boxPart(24, 5.5, 0.6, 0, 8.25, -10.5, STONE),
      boxPart(0.6, 5.5, 21, -11.5, 8.25, 0, STONE),
      boxPart(0.6, 5.5, 21, 11.5, 8.25, 0, STONE),
      boxPart(24, 0.4, 21.5, 0, 11.1, 0, DARK_OAK),

      // Tall golden stained-glass Parliament windows along left & right walls
      boxPart(0.18, 4.4, 2.6, -11.15, 7.6, -5.5, GLASS),
      boxPart(0.18, 4.4, 2.6, -11.15, 7.6, 0, GLASS),
      boxPart(0.18, 4.4, 2.6, -11.15, 7.6, 5.5, GLASS),
      boxPart(0.18, 4.4, 2.6, 11.15, 7.6, -5.5, GLASS),
      boxPart(0.18, 4.4, 2.6, 11.15, 7.6, 0, GLASS),
      boxPart(0.18, 4.4, 2.6, 11.15, 7.6, 5.5, GLASS),

      // Ornate Gilded Speaker's Chair & Gothic Canopy at north end (z = -8.5)
      boxPart(4.2, 0.55, 3.2, 0, 0.28, -8.3, DARK_OAK),
      boxPart(2.2, 5.2, 1.5, 0, 2.8, -8.7, DARK_OAK),
      boxPart(2.5, 0.55, 2.1, 0, 5.6, -8.5, GOLD),
      boxPart(1.6, 1.8, 0.9, 0, 1.5, -8.2, COMMONS_GREEN),

      // Table of the House, Twin Brass Dispatch Boxes & Golden Mace (z = -4.8)
      boxPart(3.8, 1.05, 4.6, 0, 0.52, -4.8, DARK_OAK),
      boxPart(0.65, 0.32, 0.48, -1.25, 1.2, -4.6, GOLD),
      boxPart(0.65, 0.32, 0.48, 1.25, 1.2, -4.6, GOLD),
      cylPart(0.08, 0.08, 1.9, 6, 0, 1.15, -2.9, GOLD), // Ceremonial Mace!

      // Strangers' Gallery Oak Railing where player speaks (z = 0.8)
      boxPart(9.0, 1.05, 0.28, 0, 0.52, 0.8, DARK_OAK),
      boxPart(9.2, 0.14, 0.38, 0, 1.1, 0.8, GOLD),

      // South Oak Exit Double Doors (z = 9.85)
      boxPart(3.6, 4.2, 0.35, 0, 2.1, 9.85, DARK_OAK),
      boxPart(3.9, 0.3, 0.45, 0, 4.3, 9.85, GOLD),
      boxPart(0.22, 0.5, 0.25, -0.35, 1.8, 9.65, GOLD),
      boxPart(0.22, 0.5, 0.25, 0.35, 1.8, 9.65, GOLD),
    ];

    // Iconic Tiered Emerald-Green Commons Leather Benches (Left & Right) + Seated MPs!
    for (const side of [-1, 1]) {
      for (let tier = 0; tier < 3; tier += 1) {
        const bx = side * (4.4 + tier * 2.1);
        const by = 0.38 + tier * 0.62;
        parts.push(boxPart(1.5, 0.52, 12.0, bx, by, -3.5, DARK_OAK));
        parts.push(boxPart(1.1, 0.26, 11.6, bx - side * 0.12, by + 0.32, -3.5, COMMONS_GREEN));
        parts.push(boxPart(0.28, 0.85, 11.6, bx + side * 0.52, by + 0.65, -3.5, COMMONS_GREEN));
      }
      // Seated Members along the front two benches, facing across the floor
      for (let tier = 0; tier < 2; tier += 1) {
        for (let m = 0; m < 4; m += 1) {
          this.chamberFigures.push({
            x: side * (4.45 + tier * 2.1),
            y: 0.0 + tier * 0.62,
            z: -7.9 + m * 2.7 + tier * 1.3,
            heading: side < 0 ? Math.PI / 2 : -Math.PI / 2,
            seated: true,
          });
        }
      }
    }

    // Two Hanging Brass Chandeliers
    for (const cz of [-5.2, 2.2]) {
      parts.push(cylPart(0.08, 0.08, 3.6, 6, 0, 9.2, cz, GOLD));
      parts.push(cylPart(1.6, 1.6, 0.22, 10, 0, 7.4, cz, GOLD));
      parts.push(cylPart(0.4, 0.4, 0.4, 6, -1.2, 7.7, cz, GLASS));
      parts.push(cylPart(0.4, 0.4, 0.4, 6, 1.2, 7.7, cz, GLASS));
      parts.push(cylPart(0.4, 0.4, 0.4, 6, 0, 7.7, cz - 1.2, GLASS));
      parts.push(cylPart(0.4, 0.4, 0.4, 6, 0, 7.7, cz + 1.2, GLASS));
    }

    g.add(new THREE.Mesh(mergeColoredParts(parts), this.sharedMat));

    // Painted oak boards, the red aisle carpet, oak panelling below and stone above
    this.addPaintedSurfaces(g, {
      floorboards: [{ x: 0, y: 0.004, z: 0, w: 22.4, h: 20.2, facing: 'up' }],
      carpet_red: [{ x: 0, y: 0.048, z: -0.5, w: 5.4, h: 17, facing: 'up' }],
      wood_panelling: [
        { x: 0, y: 2.75, z: -10.19, w: 22.4, h: 5.5, facing: '+z' },
        { x: 0, y: 2.75, z: 9.89, w: 22.4, h: 5.5, facing: '-z' },
        { x: -11.19, y: 2.75, z: 0, w: 20.4, h: 5.5, facing: '+x' },
        { x: 11.19, y: 2.75, z: 0, w: 20.4, h: 5.5, facing: '-x' },
      ],
      ashlar_plain: [
        { x: 0, y: 8.25, z: -10.19, w: 22.4, h: 5.5, facing: '+z' },
        { x: -11.19, y: 8.25, z: 0, w: 20.4, h: 5.5, facing: '+x' },
        { x: 11.19, y: 8.25, z: 0, w: 20.4, h: 5.5, facing: '-x' },
      ],
    });

    // Mr Speaker in his chair, and the Member at the Dispatch Box (always last: he orates)
    this.chamberFigures.push({ x: 0, y: 0.42, z: -7.7, heading: 0, seated: true });
    this.chamberFigures.push({ x: -2.35, y: 0, z: -4.6, heading: 0.9, seated: false });
    let seed = 1909;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const crowd = new CharacterCrowd(this.chamberFigures.length, { name: 'interior_chamber_people', outlineThickness: 0.02 });
    this.chamberFigures.forEach((_, i) => crowd.setLook(i, i === this.chamberFigures.length - 2 ? SPEAKER_LOOK : mpLook(rand)));
    g.add(crowd.mesh);
    this.chamberCrowd = crowd;
    this.poseChamber();

    this.addFloorRing(g, INDOOR_ROOMS.parliament.hotspots[0].pos, false);
    this.addFloorRing(g, INDOOR_ROOMS.parliament.hotspots[1].pos, true);
    return g;
  }

  // ---------------------------------------------------------------------------
  // 2. Royal Mile Secret Underground Printing Cellar
  // ---------------------------------------------------------------------------
  private buildPrintingCellar(): THREE.Group {
    const g = new THREE.Group();
    g.name = 'interior_printing_cellar';

    const STONE = 0x575049;
    const BRICK = 0x7c3d30;
    const IRON = 0x22252c;
    const BRASS = 0xd9a83c;
    const WOOD = 0x6b4426;
    const PAPER = 0xf5ecd6;
    const PURPLE = 0x6a1b9a;
    const GREEN = 0x1b7a43;
    const LAMP = 0xffe082;

    const parts: { geo: THREE.BufferGeometry; color: number }[] = [
      // Cellar stone floor & vaulted brick walls
      boxPart(16, 0.2, 15, 0, -0.1, 0, STONE),
      boxPart(16, 6.2, 0.5, 0, 3.1, -6.5, BRICK),
      boxPart(16, 6.2, 0.5, 0, 3.1, 7.2, BRICK),
      boxPart(0.5, 6.2, 14, -7.8, 3.1, 0.3, BRICK),
      boxPart(0.5, 6.2, 14, 7.8, 3.1, 0.3, BRICK),
      boxPart(16, 0.4, 14.5, 0, 6.3, 0.3, 0x3b2c26),

      // Typesetting Copper-Plate Workbench (left wall)
      boxPart(2.2, 1.05, 5.4, -5.8, 0.52, -1.5, WOOD),
      boxPart(1.1, 0.1, 1.4, -5.6, 1.1, -2.5, BRASS),
      boxPart(1.1, 0.1, 1.4, -5.6, 1.1, -0.5, BRASS),

      // Towering Stacks of Votes for Women Newspapers (right wall)
      boxPart(1.4, 1.4, 1.4, 5.2, 0.7, -3.5, PAPER),
      boxPart(1.45, 0.14, 1.45, 5.2, 0.7, -3.5, PURPLE),
      boxPart(1.4, 1.8, 1.4, 5.4, 0.9, -1.6, PAPER),
      boxPart(1.45, 0.14, 1.45, 5.4, 0.9, -1.6, GREEN),
      boxPart(1.3, 1.1, 1.3, 5.1, 0.55, 0.3, PAPER),
      boxPart(1.35, 0.14, 1.35, 5.1, 0.55, 0.3, PURPLE),

      // Hanging WSPU Underground Press Banner on North Brick Wall
      boxPart(6.4, 0.7, 0.12, 0, 4.6, -6.15, PURPLE),
      boxPart(6.4, 0.7, 0.12, 0, 3.9, -6.15, PAPER),
      boxPart(6.4, 0.7, 0.12, 0, 3.2, -6.15, GREEN),

      // Warm Amber Cellar Gas Sconces
      boxPart(0.4, 0.65, 0.4, -7.35, 3.6, -2.5, LAMP),
      boxPart(0.4, 0.65, 0.4, 7.35, 3.6, -2.5, LAMP),
      boxPart(0.4, 0.65, 0.4, -7.35, 3.6, 2.5, LAMP),
      boxPart(0.4, 0.65, 0.4, 7.35, 3.6, 2.5, LAMP),

      // Cellar Exit Door & Timber Steps (south)
      boxPart(2.8, 3.6, 0.35, 0, 1.8, 6.9, WOOD),
      boxPart(3.1, 0.25, 0.42, 0, 3.7, 6.9, BRASS),
    ];

    g.add(new THREE.Mesh(mergeColoredParts(parts), this.sharedMat));

    // Procedural fallback press (hidden cleanly once Sketchfab printing_press.glb mounts)
    const fallbackPress = new THREE.Group();
    const fallbackParts = [
      boxPart(4.2, 0.45, 2.6, 0, 0.22, -2.2, IRON),
      boxPart(0.45, 2.6, 2.2, -1.7, 1.5, -2.2, IRON),
      boxPart(0.45, 2.6, 2.2, 1.7, 1.5, -2.2, IRON),
      boxPart(3.8, 0.35, 1.8, 0, 2.75, -2.2, IRON),
      boxPart(3.4, 0.14, 1.4, 0, 1.1, -0.6, WOOD),
      boxPart(2.8, 0.12, 1.1, 0, 1.22, -0.6, PAPER),
    ];
    fallbackPress.add(new THREE.Mesh(mergeColoredParts(fallbackParts), this.sharedMat));
    const rollerGeo = new THREE.CylinderGeometry(0.42, 0.42, 3.1, 12);
    rollerGeo.rotateZ(Math.PI / 2);
    const rollerMat = new THREE.MeshStandardMaterial({ color: BRASS, roughness: 0.28, metalness: 0.78 });
    const rollerMesh = new THREE.Mesh(rollerGeo, rollerMat);
    rollerMesh.position.set(0, 1.75, -2.2);
    fallbackPress.add(rollerMesh);
    this.animatedParts.push({ obj: rollerMesh, kind: 'roller' });
    g.add(fallbackPress);

    // Mount authentic Sketchfab Antique Printing Press as the cellar centerpiece!
    mountSketchfabModel(g, 'printing_press', {
      x: 0,
      y: 0.02,
      z: -2.2,
      targetHeight: 2.75,
      maxBox: { x: 4.5, z: 3.4 },
      stripPattern: /Backdrop|FloorA1|FloorA2|Sphere_2|Cube_1/i,
      tint: new THREE.Color(1.38, 1.32, 1.24),
      minRoughness: 0.28,
      envMapIntensity: 1.35,
      fallback: fallbackPress,
    });

    // Painted flagstones and old cellar brick (PBR normal + roughness maps)
    this.addPaintedSurfaces(g, {
      flagstones: [{ x: 0, y: 0.004, z: 0.3, w: 15.1, h: 13.2, facing: 'up' }],
      cellar_brick: [
        { x: 0, y: 3.1, z: -6.24, w: 15.1, h: 6.2, facing: '+z' },
        { x: 0, y: 3.1, z: 6.94, w: 15.1, h: 6.2, facing: '-z' },
        { x: -7.54, y: 3.1, z: 0.3, w: 13.2, h: 6.2, facing: '+x' },
        { x: 7.54, y: 3.1, z: 0.3, w: 13.2, h: 6.2, facing: '-x' },
      ],
    });

    this.addFloorRing(g, INDOOR_ROOMS.press_cellar.hotspots[0].pos, false);
    this.addFloorRing(g, INDOOR_ROOMS.press_cellar.hotspots[1].pos, true);
    return g;
  }

  // ---------------------------------------------------------------------------
  // 3. WSPU Tea Rooms & Bookshop Parlor (with Mr Williams's Framed Newspaper!)
  // ---------------------------------------------------------------------------
  private buildTeaRoomsParlor(): THREE.Group {
    const g = new THREE.Group();
    g.name = 'interior_tea_rooms_parlor';

    const FLOOR = 0x7d5333;
    const CREAM = 0xe9dec3;
    const OAK = 0x59361e;
    const PURPLE = 0x6a1b9a;
    const GREEN = 0x1b7a43;
    const GOLD = 0xd9a83c;
    const CLOTH = 0xfaf6ea;
    const BOOK_RED = 0x9c2831;
    const BOOK_BLUE = 0x2a4d78;
    const LAMP = 0xffe494;

    const parts: { geo: THREE.BufferGeometry; color: number }[] = [
      // Timber floor + warm cream Edwardian parlor walls + oak wainscoting
      boxPart(18, 0.2, 16, 0, -0.1, 0.3, FLOOR),
      boxPart(18, 6.5, 0.5, 0, 3.25, -6.2, CREAM),
      boxPart(18, 6.5, 0.5, 0, 3.25, 7.6, CREAM),
      boxPart(0.5, 6.5, 14.2, -8.8, 3.25, 0.7, CREAM),
      boxPart(0.5, 6.5, 14.2, 8.8, 3.25, 0.7, CREAM),
      boxPart(18, 0.4, 14.5, 0, 6.7, 0.7, OAK),

      // Oak dado rail above the painted panelling
      boxPart(17.1, 0.1, 0.1, 0, 1.38, -5.9, OAK),
      boxPart(17.1, 0.1, 0.1, 0, 1.38, 7.3, OAK),
      boxPart(0.1, 0.1, 13.3, -8.5, 1.38, 0.7, OAK),
      boxPart(0.1, 0.1, 13.3, 8.5, 1.38, 0.7, OAK),

      // Floor-to-ceiling Scottish Bookshop Bookshelves along West Wall
      boxPart(1.1, 4.8, 9.2, -7.9, 2.4, 0.2, OAK),
      boxPart(0.7, 0.55, 8.4, -7.5, 1.5, 0.2, BOOK_RED),
      boxPart(0.7, 0.55, 8.4, -7.5, 2.4, 0.2, GREEN),
      boxPart(0.7, 0.55, 8.4, -7.5, 3.3, 0.2, PURPLE),
      boxPart(0.7, 0.55, 8.4, -7.5, 4.2, 0.2, BOOK_BLUE),

      // Tea Counter & Samovar along East Wall
      boxPart(1.5, 1.05, 6.8, 7.5, 0.52, 1.5, OAK),
      boxPart(1.6, 0.12, 7.0, 7.5, 1.1, 1.5, CLOTH),
      cylPart(0.32, 0.38, 0.85, 8, 7.5, 1.55, 0.6, GOLD), // Brass tea urn!

      // 3 Round Tea Tables with Cream Cloths & Purple-Green Centerpieces
      ...[
        { x: -4.2, z: 2.2 },
        { x: 3.8, z: 2.4 },
        { x: 0.4, z: 0.6 },
      ].flatMap((t) => [
        cylPart(0.14, 0.28, 0.88, 8, t.x, 0.44, t.z, OAK),
        cylPart(1.15, 1.15, 0.14, 12, t.x, 0.92, t.z, CLOTH),
        cylPart(0.24, 0.2, 0.28, 8, t.x, 1.12, t.z, PURPLE),
      ]),

      // Ceiling Warm Lanterns & Tricolour Bunting Banner
      boxPart(12.0, 0.26, 0.14, 0, 5.4, -5.85, PURPLE),
      boxPart(12.0, 0.26, 0.14, 0, 5.14, -5.85, CLOTH),
      boxPart(12.0, 0.26, 0.14, 0, 4.88, -5.85, GREEN),
      cylPart(0.45, 0.55, 0.55, 8, -3.0, 5.6, 0.5, LAMP),
      cylPart(0.45, 0.55, 0.55, 8, 3.0, 5.6, 0.5, LAMP),

      // Ornate Gilded Backing Frame for Mr Williams's Chronicle Front Page (north-east wall)
      boxPart(2.8, 3.6, 0.16, 4.4, 2.7, -5.85, GOLD),

      // South Exit Door
      boxPart(2.8, 3.8, 0.35, 0, 1.9, 7.25, OAK),
      boxPart(3.1, 0.25, 0.42, 0, 3.9, 7.25, GOLD),
    ];

    g.add(new THREE.Mesh(mergeColoredParts(parts), this.sharedMat));

    // Painted parquet, oak panelling to the dado rail, rose wallpaper above it, and
    // encaustic tiles in the doorway
    const wallH = 6.5 - 1.35;
    const wallY = 1.35 + wallH / 2;
    this.addPaintedSurfaces(g, {
      parquet_floor: [{ x: 0, y: 0.004, z: -0.1, w: 17.1, h: 11.7, facing: 'up' }],
      encaustic_tiles: [{ x: 0, y: 0.004, z: 6.6, w: 17.1, h: 1.5, facing: 'up' }],
      wood_panelling: [
        { x: 0, y: 0.675, z: -5.94, w: 17.1, h: 1.35, facing: '+z' },
        { x: 0, y: 0.675, z: 7.34, w: 17.1, h: 1.35, facing: '-z' },
        { x: -8.54, y: 0.675, z: 0.7, w: 13.3, h: 1.35, facing: '+x' },
        { x: 8.54, y: 0.675, z: 0.7, w: 13.3, h: 1.35, facing: '-x' },
      ],
      wallpaper_rose: [
        { x: 0, y: wallY, z: -5.94, w: 17.1, h: wallH, facing: '+z' },
        { x: 0, y: wallY, z: 7.34, w: 17.1, h: wallH, facing: '-z' },
        { x: -8.54, y: wallY, z: 0.7, w: 13.3, h: wallH, facing: '+x' },
        { x: 8.54, y: wallY, z: 0.7, w: 13.3, h: wallH, facing: '-x' },
      ],
    });

    // Chalkboard on North-West Wall ("VOTES FOR WOMEN — Wallyford P7 Study Group — Mr Williams")
    const chalkMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(4.6, 2.3),
      new THREE.MeshBasicMaterial({ map: createChalkboardTexture() }),
    );
    chalkMesh.position.set(-2.2, 2.65, -5.8);
    g.add(chalkMesh);

    // Framed Wallyford Chronicle Front Page featuring Mr Williams's real portrait!
    const frameMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(2.45, 3.25),
      new THREE.MeshBasicMaterial({ map: createWilliamsWallFrameTexture() }),
    );
    frameMesh.position.set(4.4, 2.7, -5.74);
    g.add(frameMesh);

    this.addFloorRing(g, INDOOR_ROOMS.tea_rooms.hotspots[0].pos, false);
    this.addFloorRing(g, INDOOR_ROOMS.tea_rooms.hotspots[1].pos, false);
    this.addFloorRing(g, INDOOR_ROOMS.tea_rooms.hotspots[2].pos, true);
    return g;
  }
}
