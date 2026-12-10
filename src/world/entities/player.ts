import * as THREE from 'three';
import type {
  AlertStars,
  OutfitStyle,
  PlayerCustomization,
  SashColor,
  Vec2,
} from '../../types/game';
import type { InputSnapshot } from '../../core/input';
import {
  type CityLayout,
  WORLD_PLAYABLE_LIMIT,
  isPointInSolidBuilding,
  resolveCircleAABB,
} from '../cityData';
import { createFaceTexture } from '../faceTexture';
import { attachGroupOutlines } from '../outline';

const PLAYER_RADIUS = 0.55;
const WALK_SPEED = 7.0;
const SPRINT_SPEED = 11.4;
const ACCEL_RATE = 14.0;
const DECEL_RATE = 16.0;
const JUMP_IMPULSE = 5.4;
const GRAVITY = 16.5;

const CAM_FOOT_DIST = 9.0;
const CAM_FOOT_PITCH = 0.34;
const CAM_VEHICLE_BASE_DIST = 12.6;
const CAM_VEHICLE_PITCH = 0.3;
const CAM_MIN_PITCH = 0.14;
const CAM_MAX_PITCH = 0.85;
const CAM_MIN_GROUND_Y = 1.6;
const CAM_WORLD_LIMIT = WORLD_PLAYABLE_LIMIT + 6;
const ORBIT_HOLD_SEC = 2.0;
/** Camera wall-collision: samples along the player→camera line and the camera's own radius. */
const CAM_COLLISION_SAMPLES = 12;
const CAM_COLLISION_RADIUS = 0.45;
const CAM_MIN_COLLIDED_DIST = 2.4;

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function wrapAngleDiff(target: number, current: number): number {
  let diff = (target - current) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

function createSashTexture(sashColor: SashColor): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  if (sashColor === 'wspu_tricolour') {
    // Purple, White, Green (WSPU)
    ctx.fillStyle = '#6A1B9A';
    ctx.fillRect(0, 0, 64, 22);
    ctx.fillStyle = '#FAF8F2';
    ctx.fillRect(0, 22, 64, 20);
    ctx.fillStyle = '#1B7A43';
    ctx.fillRect(0, 42, 64, 22);
  } else if (sashColor === 'suffragist_r_w_g') {
    // Red, White, Green (NUWSS Suffragist)
    ctx.fillStyle = '#B71C1C';
    ctx.fillRect(0, 0, 64, 22);
    ctx.fillStyle = '#FAF8F2';
    ctx.fillRect(0, 22, 64, 20);
    ctx.fillStyle = '#1B7A43';
    ctx.fillRect(0, 42, 64, 22);
  } else if (sashColor === 'wfl_green_gold') {
    // Women's Freedom League: Green, White, Gold
    ctx.fillStyle = '#1B7A43';
    ctx.fillRect(0, 0, 64, 22);
    ctx.fillStyle = '#FAF8F2';
    ctx.fillRect(0, 22, 64, 20);
    ctx.fillStyle = '#D9A520';
    ctx.fillRect(0, 42, 64, 22);
  } else if (sashColor === 'gude_cause_gold') {
    // Embroidered gold banner sash with purple borders and little thistles
    ctx.fillStyle = '#E2B33C';
    ctx.fillRect(0, 0, 64, 64);
    ctx.fillStyle = '#5B1E7A';
    ctx.fillRect(0, 0, 64, 10);
    ctx.fillRect(0, 54, 64, 10);
    ctx.fillStyle = '#FFF4C8';
    ctx.fillRect(0, 10, 64, 2);
    ctx.fillRect(0, 52, 64, 2);
    for (let x = 8; x < 64; x += 16) {
      ctx.fillStyle = '#7A3E9A';
      ctx.beginPath();
      ctx.arc(x, 28, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#2E7D46';
      ctx.fillRect(x - 1, 31, 2, 8);
    }
  } else {
    // Scottish Tartan (Forest Green, Navy, Gold & Crimson checks)
    ctx.fillStyle = '#1B5E3C';
    ctx.fillRect(0, 0, 64, 64);
    ctx.fillStyle = '#1B2F52';
    ctx.fillRect(0, 0, 64, 18);
    ctx.fillRect(0, 42, 64, 14);
    ctx.fillRect(10, 0, 14, 64);
    ctx.fillRect(42, 0, 14, 64);
    ctx.fillStyle = '#C62828';
    ctx.fillRect(0, 26, 64, 6);
    ctx.fillRect(28, 0, 6, 64);
    ctx.fillStyle = '#E0B23A';
    ctx.fillRect(0, 28, 64, 2);
    ctx.fillRect(30, 0, 2, 64);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createPlacardTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#FAF8F2';
  ctx.fillRect(0, 0, 128, 64);
  ctx.fillStyle = '#6A1B9A';
  ctx.fillRect(0, 0, 128, 12);
  ctx.fillStyle = '#1B7A43';
  ctx.fillRect(0, 52, 128, 12);

  ctx.fillStyle = '#1E1B18';
  ctx.font = 'bold 14px serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('VOTES FOR', 64, 26);
  ctx.fillText('WOMEN!', 64, 42);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

type PatternKind = 'fishwife_skirt' | 'fishwife_shawl' | 'red_tartan';

function createPatternTexture(kind: PatternKind): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  if (kind === 'fishwife_skirt') {
    // Bold striped petticoat of the Newhaven / Musselburgh fishwives
    for (let y = 0; y < 64; y += 8) {
      ctx.fillStyle = (y / 8) % 2 === 0 ? '#F3E7C4' : '#C0392B';
      ctx.fillRect(0, y, 64, 8);
    }
    ctx.fillStyle = 'rgba(30,40,90,0.55)';
    for (let y = 3; y < 64; y += 16) ctx.fillRect(0, y, 64, 2);
  } else if (kind === 'fishwife_shawl') {
    // Blue-and-white checked shawl
    ctx.fillStyle = '#F4F1E6';
    ctx.fillRect(0, 0, 64, 64);
    ctx.fillStyle = 'rgba(31, 58, 122, 0.75)';
    for (let i = 0; i < 64; i += 16) {
      ctx.fillRect(i, 0, 8, 64);
      ctx.fillRect(0, i, 64, 8);
    }
  } else {
    // Red tartan cloak (crimson ground, green & navy bands, yellow overstripe)
    ctx.fillStyle = '#A61E22';
    ctx.fillRect(0, 0, 64, 64);
    ctx.fillStyle = 'rgba(20, 60, 40, 0.75)';
    ctx.fillRect(0, 10, 64, 12);
    ctx.fillRect(10, 0, 12, 64);
    ctx.fillStyle = 'rgba(20, 28, 70, 0.7)';
    ctx.fillRect(0, 40, 64, 8);
    ctx.fillRect(40, 0, 8, 64);
    ctx.fillStyle = '#E8C547';
    ctx.fillRect(0, 31, 64, 2);
    ctx.fillRect(31, 0, 2, 64);
    ctx.fillStyle = '#F5F0E0';
    ctx.fillRect(0, 54, 64, 1);
    ctx.fillRect(54, 0, 1, 64);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

export class PlayerController {
  readonly mesh: THREE.Group;
  position: Vec2;
  heading: number;

  // Articulated rig nodes
  private readonly bodyGroup: THREE.Group;
  private readonly leftLegPivot: THREE.Group;
  private readonly rightLegPivot: THREE.Group;
  private readonly leftArmPivot: THREE.Group;
  private readonly rightArmPivot: THREE.Group;
  private readonly coatSkirtMesh: THREE.Mesh;
  private readonly hatCoatGroup: THREE.Group;
  private readonly hatBoaterGroup: THREE.Group;
  private readonly hatCapGroup: THREE.Group;
  private readonly hatScarfGroup: THREE.Group;
  private readonly hatMortarGroup: THREE.Group;
  private readonly hatTamGroup: THREE.Group;
  private readonly hatBobbyGroup: THREE.Group;
  private readonly capeMesh: THREE.Mesh;
  private readonly creelProp: THREE.Group;
  private readonly capeMat: THREE.MeshLambertMaterial;
  private readonly patternTextures: Record<PatternKind, THREE.CanvasTexture | null>;
  private readonly megaphoneProp: THREE.Mesh;
  private readonly placardProp: THREE.Group;

  // Shared materials updated in applyCustomization
  private readonly torsoMat: THREE.MeshLambertMaterial;
  private readonly skirtMat: THREE.MeshLambertMaterial;
  private readonly sleeveMat: THREE.MeshLambertMaterial;
  private readonly sashMat: THREE.MeshLambertMaterial;
  private readonly sashTextures: Record<SashColor, THREE.CanvasTexture | null>;

  // Classroom Multiplayer cosmetics & speed overrides
  private lastCustomization: PlayerCustomization;
  private bobbyDisguise = false;
  private speedMultiplier = 1;
  private carryPlacard = false;

  /** Set when a foot lands; read & cleared by consumeFootstep() for the sound engine. */
  private footstepPending = false;
  private footstepRunning = false;
  private camCollisionScale = 1;
  private camZoomScale = 1;
  private camZoomTarget = 1;

  // Physics & animation state
  private velX = 0;
  private velZ = 0;
  private jumpHeight = 0;
  private jumpVel = 0;
  private walkPhase = 0;
  private waveTimer = 0;
  private waveKind: 'megaphone' | 'placard' = 'placard';

  // Chase camera state (zero per-frame allocations)
  private camYaw: number;
  private camPitch = CAM_FOOT_PITCH;
  private currentCamDist = CAM_FOOT_DIST;
  private orbitHoldTimer = 0;
  private camInitialized = false;
  private readonly currentCamPos = new THREE.Vector3();
  private readonly desiredCamPos = new THREE.Vector3();
  private readonly lookTarget = new THREE.Vector3();

  constructor(layout: CityLayout, customization: PlayerCustomization) {
    this.position = { x: layout.playerStart.x, z: layout.playerStart.z };
    this.heading = Math.PI / 2; // Facing East along Princes Parade
    this.camYaw = this.heading;

    this.mesh = new THREE.Group();
    this.mesh.name = 'player_avatar';

    // Shared materials (low draw calls, MeshLambertMaterial for Chromebook 60fps)
    this.torsoMat = new THREE.MeshLambertMaterial({ color: 0x2e354f });
    this.skirtMat = new THREE.MeshLambertMaterial({ color: 0x252b40 });
    this.sleeveMat = new THREE.MeshLambertMaterial({ color: 0x2e354f });
    this.sashMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
    const skinMat = new THREE.MeshLambertMaterial({ color: 0xe8bfa0 });
    const bootMat = new THREE.MeshLambertMaterial({ color: 0x241d19 });
    const hairMat = new THREE.MeshLambertMaterial({ color: 0x3b281c });
    const brassMat = new THREE.MeshLambertMaterial({ color: 0xd4a437 });
    const woodMat = new THREE.MeshLambertMaterial({ color: 0x6d4c33 });
    const plumHatMat = new THREE.MeshLambertMaterial({ color: 0x4b1d66 });
    const strawHatMat = new THREE.MeshLambertMaterial({ color: 0xe6cb88 });
    const tweedCapMat = new THREE.MeshLambertMaterial({ color: 0x5d4a37 });
    const ribbonMat = new THREE.MeshLambertMaterial({ color: 0x1b7a43 });

    this.sashTextures = {
      wspu_tricolour: createSashTexture('wspu_tricolour'),
      suffragist_r_w_g: createSashTexture('suffragist_r_w_g'),
      scottish_tartan: createSashTexture('scottish_tartan'),
      wfl_green_gold: createSashTexture('wfl_green_gold'),
      gude_cause_gold: createSashTexture('gude_cause_gold'),
    };
    this.patternTextures = {
      fishwife_skirt: createPatternTexture('fishwife_skirt'),
      fishwife_shawl: createPatternTexture('fishwife_shawl'),
      red_tartan: createPatternTexture('red_tartan'),
    };
    this.capeMat = new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide });

    // Ground contact shadow (no realtime shadow map needed)
    const shadowMat = new THREE.MeshBasicMaterial({
      color: 0x1a1612,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    });
    const shadowMesh = new THREE.Mesh(new THREE.CircleGeometry(0.44, 12), shadowMat);
    shadowMesh.rotation.x = -Math.PI / 2;
    shadowMesh.position.y = 0.03;
    this.mesh.add(shadowMesh);

    // Body root (moves vertically with jump & walk bob)
    this.bodyGroup = new THREE.Group();
    this.mesh.add(this.bodyGroup);

    // Articulated Legs
    const legGeo = new THREE.BoxGeometry(0.15, 0.66, 0.17);
    this.leftLegPivot = new THREE.Group();
    this.leftLegPivot.position.set(0.11, 0.66, 0);
    const leftLegMesh = new THREE.Mesh(legGeo, bootMat);
    leftLegMesh.position.y = -0.33;
    this.leftLegPivot.add(leftLegMesh);
    this.bodyGroup.add(this.leftLegPivot);

    this.rightLegPivot = new THREE.Group();
    this.rightLegPivot.position.set(-0.11, 0.66, 0);
    const rightLegMesh = new THREE.Mesh(legGeo, bootMat);
    rightLegMesh.position.y = -0.33;
    this.rightLegPivot.add(rightLegMesh);
    this.bodyGroup.add(this.rightLegPivot);

    // Edwardian Coat / Walking Skirt
    this.coatSkirtMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.35, 0.64, 8),
      this.skirtMat,
    );
    this.coatSkirtMesh.position.y = 0.56;
    this.bodyGroup.add(this.coatSkirtMesh);

    // Upper Torso
    const torsoMesh = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.52, 0.25), this.torsoMat);
    torsoMesh.position.y = 1.04;
    this.bodyGroup.add(torsoMesh);

    // Diagonal Suffrage Sash
    const sashMesh = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.11, 0.28), this.sashMat);
    sashMesh.position.set(0, 1.05, 0.005);
    sashMesh.rotation.z = -0.62;
    this.bodyGroup.add(sashMesh);

    // Articulated Arms
    const armGeo = new THREE.BoxGeometry(0.13, 0.52, 0.14);
    this.leftArmPivot = new THREE.Group();
    this.leftArmPivot.position.set(0.29, 1.24, 0);
    const leftArmMesh = new THREE.Mesh(armGeo, this.sleeveMat);
    leftArmMesh.position.y = -0.22;
    this.leftArmPivot.add(leftArmMesh);
    this.bodyGroup.add(this.leftArmPivot);

    this.rightArmPivot = new THREE.Group();
    this.rightArmPivot.position.set(-0.29, 1.24, 0);
    const rightArmMesh = new THREE.Mesh(armGeo, this.sleeveMat);
    rightArmMesh.position.y = -0.22;
    this.rightArmPivot.add(rightArmMesh);
    this.bodyGroup.add(this.rightArmPivot);

    // Wave Props attached to Right Arm (hidden until triggerWave)
    this.megaphoneProp = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.38, 8), brassMat);
    this.megaphoneProp.rotation.x = -Math.PI / 2;
    this.megaphoneProp.position.set(0, -0.44, 0.22);
    this.megaphoneProp.visible = false;
    this.rightArmPivot.add(this.megaphoneProp);

    this.placardProp = new THREE.Group();
    this.placardProp.position.set(0, -0.42, 0.08);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.85, 6), woodMat);
    pole.position.y = 0.25;
    this.placardProp.add(pole);
    const placardTex = createPlacardTexture();
    const placardMat = new THREE.MeshLambertMaterial({
      color: 0xffffff,
      map: placardTex,
    });
    const board = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.34, 0.04), placardMat);
    board.position.y = 0.68;
    this.placardProp.add(board);
    this.placardProp.visible = false;
    this.rightArmPivot.add(this.placardProp);

    // Helper to merge rigid sub-meshes with vertex colors (saves 3 draw calls on player avatar)
    const mergeColoredParts = (
      parts: readonly { geo: THREE.BufferGeometry; color: number }[],
    ): THREE.BufferGeometry => {
      const items: { geo: THREE.BufferGeometry; color: THREE.Color }[] = [];
      let total = 0;
      for (let i = 0; i < parts.length; i += 1) {
        const src = parts[i].geo;
        const ni = src.index ? src.toNonIndexed() : src.clone();
        if (!ni.getAttribute('normal')) ni.computeVertexNormals();
        total += ni.getAttribute('position').count;
        items.push({ geo: ni, color: new THREE.Color(parts[i].color) });
        src.dispose();
      }
      const posArr = new Float32Array(total * 3);
      const normArr = new Float32Array(total * 3);
      const colArr = new Float32Array(total * 3);
      let off = 0;
      for (let p = 0; p < items.length; p += 1) {
        const { geo, color } = items[p];
        const pos = geo.getAttribute('position');
        const norm = geo.getAttribute('normal');
        for (let i = 0; i < pos.count; i += 1) {
          const idx = (off + i) * 3;
          posArr[idx] = pos.getX(i);
          posArr[idx + 1] = pos.getY(i);
          posArr[idx + 2] = pos.getZ(i);
          normArr[idx] = norm.getX(i);
          normArr[idx + 1] = norm.getY(i);
          normArr[idx + 2] = norm.getZ(i);
          colArr[idx] = color.r;
          colArr[idx + 1] = color.g;
          colArr[idx + 2] = color.b;
        }
        off += pos.count;
        geo.dispose();
      }
      const merged = new THREE.BufferGeometry();
      merged.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
      merged.setAttribute('normal', new THREE.BufferAttribute(normArr, 3));
      merged.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
      return merged;
    };

    const vertexColorMat = new THREE.MeshLambertMaterial({ vertexColors: true });

    // Head with a painted face (eyes, brows, smile, rosy cheeks, swept hair) + hair bun
    const faceTex = createFaceTexture({ skin: '#e8bfa0', hair: '#3b281c', size: 256 });
    const headMat = new THREE.MeshLambertMaterial({
      color: faceTex ? 0xffffff : skinMat.color.getHex(),
      map: faceTex,
    });
    const headMesh = new THREE.Mesh(new THREE.SphereGeometry(0.185, 18, 12), headMat);
    headMesh.position.y = 1.48;
    headMesh.name = 'player_head';
    this.bodyGroup.add(headMesh);
    const bunMesh = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), hairMat);
    bunMesh.position.set(0, 1.47, -0.16);
    this.bodyGroup.add(bunMesh);

    // Shoulder cape / shawl (tartan cloak & fishwife outfits)
    this.capeMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.2, 0.42, 0.6, 12, 1, true),
      this.capeMat,
    );
    this.capeMesh.position.y = 1.02;
    this.capeMesh.visible = false;
    this.bodyGroup.add(this.capeMesh);

    // Fishwife's wicker creel (basket) carried on the back
    this.creelProp = new THREE.Group();
    const creelMat = new THREE.MeshLambertMaterial({ color: 0x9a7444 });
    const creel = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.17, 0.42, 8, 1, true), creelMat);
    creelMat.side = THREE.DoubleSide;
    creel.position.set(0, 1.0, -0.3);
    this.creelProp.add(creel);
    const creelBand = new THREE.Mesh(
      new THREE.TorusGeometry(0.2, 0.025, 4, 10),
      new THREE.MeshLambertMaterial({ color: 0x5e4426 }),
    );
    creelBand.rotation.x = Math.PI / 2;
    creelBand.position.set(0, 1.18, -0.3);
    this.creelProp.add(creelBand);
    this.creelProp.visible = false;
    this.bodyGroup.add(this.creelProp);

    // 3 Edwardian Hat Variants (1 merged draw call each; only one visible at a time)
    this.hatCoatGroup = new THREE.Group();
    this.hatCoatGroup.position.y = 1.63;
    const wideBrimGeo = new THREE.CylinderGeometry(0.36, 0.38, 0.04, 10);
    const hatCrownGeo = new THREE.CylinderGeometry(0.18, 0.2, 0.16, 8);
    hatCrownGeo.translate(0, 0.09, 0);
    const hatFeatherGeo = new THREE.BoxGeometry(0.05, 0.18, 0.14);
    hatFeatherGeo.rotateZ(-0.35);
    hatFeatherGeo.translate(0.17, 0.15, -0.02);
    this.hatCoatGroup.add(
      new THREE.Mesh(
        mergeColoredParts([
          { geo: wideBrimGeo, color: plumHatMat.color.getHex() },
          { geo: hatCrownGeo, color: plumHatMat.color.getHex() },
          { geo: hatFeatherGeo, color: ribbonMat.color.getHex() },
        ]),
        vertexColorMat,
      ),
    );
    this.bodyGroup.add(this.hatCoatGroup);

    this.hatBoaterGroup = new THREE.Group();
    this.hatBoaterGroup.position.y = 1.64;
    const boaterBrimGeo = new THREE.CylinderGeometry(0.3, 0.3, 0.03, 10);
    const boaterCrownGeo = new THREE.CylinderGeometry(0.19, 0.19, 0.11, 10);
    boaterCrownGeo.translate(0, 0.065, 0);
    const boaterBandGeo = new THREE.CylinderGeometry(0.198, 0.198, 0.035, 10);
    boaterBandGeo.translate(0, 0.04, 0);
    this.hatBoaterGroup.add(
      new THREE.Mesh(
        mergeColoredParts([
          { geo: boaterBrimGeo, color: strawHatMat.color.getHex() },
          { geo: boaterCrownGeo, color: strawHatMat.color.getHex() },
          { geo: boaterBandGeo, color: ribbonMat.color.getHex() },
        ]),
        vertexColorMat,
      ),
    );
    this.bodyGroup.add(this.hatBoaterGroup);

    this.hatCapGroup = new THREE.Group();
    this.hatCapGroup.position.y = 1.63;
    const capTopGeo = new THREE.CylinderGeometry(0.22, 0.19, 0.1, 8);
    capTopGeo.translate(0, 0.04, 0);
    const capPeakGeo = new THREE.BoxGeometry(0.24, 0.03, 0.16);
    capPeakGeo.translate(0, 0.01, 0.18);
    this.hatCapGroup.add(
      new THREE.Mesh(
        mergeColoredParts([
          { geo: capTopGeo, color: tweedCapMat.color.getHex() },
          { geo: capPeakGeo, color: tweedCapMat.color.getHex() },
        ]),
        vertexColorMat,
      ),
    );
    this.bodyGroup.add(this.hatCapGroup);

    // Fishwife's knotted headscarf
    this.hatScarfGroup = new THREE.Group();
    this.hatScarfGroup.position.y = 1.5;
    const scarfGeo = new THREE.SphereGeometry(0.205, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55);
    scarfGeo.rotateX(-0.35);
    const knotGeo = new THREE.SphereGeometry(0.06, 6, 4);
    knotGeo.translate(0, -0.06, -0.2);
    this.hatScarfGroup.add(
      new THREE.Mesh(
        mergeColoredParts([
          { geo: scarfGeo, color: 0xd6a83a },
          { geo: knotGeo, color: 0xb8892a },
        ]),
        vertexColorMat,
      ),
    );
    this.bodyGroup.add(this.hatScarfGroup);

    // Graduate's mortarboard with gold tassel
    this.hatMortarGroup = new THREE.Group();
    this.hatMortarGroup.position.y = 1.62;
    const mortarCapGeo = new THREE.CylinderGeometry(0.19, 0.2, 0.1, 10);
    mortarCapGeo.translate(0, 0.02, 0);
    const mortarBoardGeo = new THREE.BoxGeometry(0.46, 0.03, 0.46);
    mortarBoardGeo.rotateY(Math.PI / 4);
    mortarBoardGeo.translate(0, 0.085, 0);
    const tasselGeo = new THREE.BoxGeometry(0.025, 0.16, 0.025);
    tasselGeo.translate(0.2, 0.02, 0.04);
    this.hatMortarGroup.add(
      new THREE.Mesh(
        mergeColoredParts([
          { geo: mortarCapGeo, color: 0x141317 },
          { geo: mortarBoardGeo, color: 0x1b1a20 },
          { geo: tasselGeo, color: 0xd9a520 },
        ]),
        vertexColorMat,
      ),
    );
    this.bodyGroup.add(this.hatMortarGroup);

    // Tam o' shanter with red toorie
    this.hatTamGroup = new THREE.Group();
    this.hatTamGroup.position.y = 1.62;
    const tamGeo = new THREE.SphereGeometry(0.25, 12, 6);
    tamGeo.scale(1, 0.32, 1);
    tamGeo.translate(0.03, 0.05, -0.02);
    const tamBandGeo = new THREE.CylinderGeometry(0.19, 0.19, 0.05, 10);
    const tooryGeo = new THREE.SphereGeometry(0.05, 6, 4);
    tooryGeo.translate(0.03, 0.14, -0.02);
    this.hatTamGroup.add(
      new THREE.Mesh(
        mergeColoredParts([
          { geo: tamGeo, color: 0x1f2a4a },
          { geo: tamBandGeo, color: 0xa61e22 },
          { geo: tooryGeo, color: 0xc0392b },
        ]),
        vertexColorMat,
      ),
    );
    this.bodyGroup.add(this.hatTamGroup);

    // Victorian Bobby Helmet (for Infection Tag multiplayer mode)
    this.hatBobbyGroup = new THREE.Group();
    this.hatBobbyGroup.position.y = 1.62;
    const bobbyDomeGeo = new THREE.CylinderGeometry(0.14, 0.21, 0.28, 10);
    bobbyDomeGeo.translate(0, 0.14, 0);
    const bobbyBrimGeo = new THREE.CylinderGeometry(0.24, 0.26, 0.04, 10);
    const bobbyBadgeGeo = new THREE.BoxGeometry(0.08, 0.09, 0.04);
    bobbyBadgeGeo.translate(0, 0.12, 0.18);
    this.hatBobbyGroup.add(
      new THREE.Mesh(
        mergeColoredParts([
          { geo: bobbyDomeGeo, color: 0x102042 },
          { geo: bobbyBrimGeo, color: 0x102042 },
          { geo: bobbyBadgeGeo, color: 0xe0b23a },
        ]),
        vertexColorMat,
      ),
    );
    this.hatBobbyGroup.visible = false;
    this.bodyGroup.add(this.hatBobbyGroup);

    // v2.2 ink outlines on the avatar's body parts (not the floor shadow or props)
    attachGroupOutlines(
      this.bodyGroup,
      0.018,
      (m) =>
        m !== this.megaphoneProp &&
        !this.placardProp.children.includes(m) &&
        (m.material as THREE.Material).side !== THREE.DoubleSide,
    );

    this.lastCustomization = { ...customization };
    this.applyCustomization(customization);
    this.syncMeshTransform();
  }

  getHorizontalSpeed(): number {
    return Math.hypot(this.velX, this.velZ);
  }

  setSpeedMultiplier(mult: number): void {
    this.speedMultiplier = clamp(mult, 0.5, 1.8);
  }

  setCarryPlacard(active: boolean): void {
    this.carryPlacard = active;
    if (active) {
      this.placardProp.visible = true;
    } else if (this.waveTimer <= 0) {
      this.placardProp.visible = false;
    }
  }

  setBobbyDisguise(active: boolean): void {
    if (this.bobbyDisguise === active) return;
    this.bobbyDisguise = active;
    if (active) {
      this.hatCoatGroup.visible = false;
      this.hatBoaterGroup.visible = false;
      this.hatCapGroup.visible = false;
      this.hatScarfGroup.visible = false;
      this.hatMortarGroup.visible = false;
      this.hatTamGroup.visible = false;
      this.hatBobbyGroup.visible = true;
      this.capeMesh.visible = false;
      this.creelProp.visible = false;
      this.torsoMat.map = null;
      this.torsoMat.color.setHex(0x132448);
      this.torsoMat.needsUpdate = true;
      this.skirtMat.map = null;
      this.skirtMat.color.setHex(0x0f1c38);
      this.skirtMat.needsUpdate = true;
      this.sleeveMat.map = null;
      this.sleeveMat.color.setHex(0x132448);
      this.sleeveMat.needsUpdate = true;
      this.sashMat.map = null;
      this.sashMat.color.setHex(0x132448);
      this.sashMat.needsUpdate = true;
      this.coatSkirtMesh.scale.set(0.88, 0.78, 0.88);
    } else {
      this.hatBobbyGroup.visible = false;
      this.applyCustomization(this.lastCustomization);
    }
  }

  applyCustomization(customization: PlayerCustomization): void {
    this.lastCustomization = { ...customization };
    if (this.bobbyDisguise) return;
    this.hatBobbyGroup.visible = false;
    const style: OutfitStyle = customization.outfitStyle;
    const sash: SashColor = customization.sashColor;

    // Outfit palette & silhouette
    const hats: Record<'coat' | 'boater' | 'cap' | 'scarf' | 'mortar' | 'tam', THREE.Group> = {
      coat: this.hatCoatGroup,
      boater: this.hatBoaterGroup,
      cap: this.hatCapGroup,
      scarf: this.hatScarfGroup,
      mortar: this.hatMortarGroup,
      tam: this.hatTamGroup,
    };
    const showHat = (which: keyof typeof hats): void => {
      for (const key of Object.keys(hats) as (keyof typeof hats)[]) {
        hats[key].visible = key === which;
      }
    };
    const setMap = (mat: THREE.MeshLambertMaterial, tex: THREE.CanvasTexture | null, color: number): void => {
      mat.map = tex;
      mat.color.setHex(tex ? 0xffffff : color);
      mat.needsUpdate = true;
    };

    this.capeMesh.visible = false;
    this.creelProp.visible = false;
    setMap(this.torsoMat, null, 0x2e354f);
    setMap(this.skirtMat, null, 0x232940);
    setMap(this.sleeveMat, null, 0x2e354f);

    if (style === 'coat_hat') {
      this.coatSkirtMesh.scale.set(1.0, 1.0, 1.0);
      showHat('coat');
    } else if (style === 'blouse_boater') {
      setMap(this.torsoMat, null, 0xf2ede0);
      setMap(this.skirtMat, null, 0x1d4d3a);
      setMap(this.sleeveMat, null, 0xf2ede0);
      this.coatSkirtMesh.scale.set(1.06, 1.02, 1.06);
      showHat('boater');
    } else if (style === 'tweed_cap') {
      setMap(this.torsoMat, null, 0x6e5842);
      setMap(this.skirtMat, null, 0x3a4a3a);
      setMap(this.sleeveMat, null, 0x6e5842);
      this.coatSkirtMesh.scale.set(0.86, 0.72, 0.86);
      showHat('cap');
    } else if (style === 'fishwife_shawl') {
      setMap(this.torsoMat, null, 0x263a63);
      setMap(this.skirtMat, this.patternTextures.fishwife_skirt, 0xc0392b);
      setMap(this.sleeveMat, null, 0x263a63);
      setMap(this.capeMat, this.patternTextures.fishwife_shawl, 0x1f3a7a);
      this.capeMesh.visible = true;
      this.capeMesh.scale.set(1, 0.75, 1);
      this.capeMesh.position.y = 1.1;
      this.creelProp.visible = true;
      this.coatSkirtMesh.scale.set(1.12, 1.0, 1.12);
      showHat('scarf');
    } else if (style === 'graduate_gown') {
      setMap(this.torsoMat, null, 0x17161c);
      setMap(this.skirtMat, null, 0x141318);
      setMap(this.sleeveMat, null, 0x1c1b22);
      setMap(this.capeMat, null, 0x6a1b9a);
      // A short coloured academic hood over the shoulders
      this.capeMesh.visible = true;
      this.capeMesh.scale.set(0.92, 0.42, 0.92);
      this.capeMesh.position.y = 1.2;
      this.coatSkirtMesh.scale.set(1.08, 1.12, 1.08);
      showHat('mortar');
    } else {
      // tartan_cloak
      setMap(this.torsoMat, null, 0x24324a);
      setMap(this.skirtMat, null, 0x1d3b2c);
      setMap(this.sleeveMat, this.patternTextures.red_tartan, 0xa61e22);
      setMap(this.capeMat, this.patternTextures.red_tartan, 0xa61e22);
      this.capeMesh.visible = true;
      this.capeMesh.scale.set(1, 1, 1);
      this.capeMesh.position.y = 1.02;
      this.coatSkirtMesh.scale.set(1.0, 1.0, 1.0);
      showHat('tam');
    }

    // Sash texture or fallback colour
    const tex = this.sashTextures[sash];
    if (tex) {
      this.sashMat.map = tex;
      this.sashMat.color.setHex(0xffffff);
    } else {
      this.sashMat.map = null;
      const fallback: Record<SashColor, number> = {
        wspu_tricolour: 0x6a1b9a,
        suffragist_r_w_g: 0xb71c1c,
        scottish_tartan: 0x1b5e3c,
        wfl_green_gold: 0x1b7a43,
        gude_cause_gold: 0xe2b33c,
      };
      this.sashMat.color.setHex(fallback[sash] ?? 0x6a1b9a);
    }
    this.sashMat.needsUpdate = true;
  }

  teleport(pos: Vec2, heading?: number): void {
    const safeX = Number.isFinite(pos.x)
      ? clamp(pos.x, -WORLD_PLAYABLE_LIMIT, WORLD_PLAYABLE_LIMIT)
      : 0;
    const safeZ = Number.isFinite(pos.z)
      ? clamp(pos.z, -WORLD_PLAYABLE_LIMIT, WORLD_PLAYABLE_LIMIT)
      : 0;

    this.position.x = safeX;
    this.position.z = safeZ;
    if (heading !== undefined && Number.isFinite(heading)) {
      this.heading = heading;
      this.camYaw = heading;
    }

    this.velX = 0;
    this.velZ = 0;
    this.jumpHeight = 0;
    this.jumpVel = 0;
    this.camInitialized = false;
    this.syncMeshTransform();
  }

  setVisible(visible: boolean): void {
    this.mesh.visible = visible;
  }

  triggerWave(kind: 'megaphone' | 'placard'): void {
    this.waveKind = kind;
    this.waveTimer = 1.65;
    this.megaphoneProp.visible = kind === 'megaphone';
    this.placardProp.visible = kind === 'placard';
  }

  update(
    dt: number,
    input: InputSnapshot,
    camera: THREE.PerspectiveCamera,
    activeAlert: AlertStars,
    followTarget?: { pos: Vec2; heading: number; speed: number; kind?: 'bicycle' | 'motorcar' | 'delivery_van' | 'tram' },
  ): void {
    const safeDt = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.05) : 0;

    // 1. Update wave prop timer
    if (this.waveTimer > 0) {
      this.waveTimer = Math.max(0, this.waveTimer - safeDt);
      if (this.waveTimer === 0) {
        this.megaphoneProp.visible = false;
        this.placardProp.visible = this.carryPlacard;
      }
    }

    // 2. Movement & Animation
    let camTargetHeading = this.heading;
    let isMoving = false;
    let moveSpeed = 0;

    if (followTarget) {
      // Riding a vehicle/tram: keep character visibly mounted!
      this.position.x = clamp(followTarget.pos.x, -WORLD_PLAYABLE_LIMIT, WORLD_PLAYABLE_LIMIT);
      this.position.z = clamp(followTarget.pos.z, -WORLD_PLAYABLE_LIMIT, WORLD_PLAYABLE_LIMIT);
      this.heading = followTarget.heading;
      this.velX = 0;
      this.velZ = 0;
      this.jumpHeight = 0;
      this.jumpVel = 0;
      camTargetHeading = followTarget.heading;
      moveSpeed = Math.abs(followTarget.speed);
      isMoving = moveSpeed > 0.4;

      if (followTarget.kind === 'bicycle') {
        // Seated upright on the bicycle saddle, hands reaching onto the brass handlebars, legs pedaling!
        this.bodyGroup.position.set(0, 0.36, -0.18);
        this.bodyGroup.rotation.x = 0.22;
        if (isMoving) {
          this.walkPhase += safeDt * Math.max(3.5, moveSpeed * 1.65);
        }
        const pedal = Math.sin(this.walkPhase) * (isMoving ? 0.52 : 0.12);
        this.leftLegPivot.rotation.x = -0.58 + pedal;
        this.rightLegPivot.rotation.x = -0.58 - pedal;
        this.leftArmPivot.rotation.x = -1.12;
        if (this.waveTimer <= 0) {
          this.rightArmPivot.rotation.x = -1.12;
          this.rightArmPivot.rotation.z = 0;
        }
      } else if (followTarget.kind === 'motorcar') {
        // Seated in the open-top WSPU campaign motorcar driver's bench!
        this.bodyGroup.position.set(0, 0.48, -0.45);
        this.bodyGroup.rotation.x = 0.06;
        this.leftLegPivot.rotation.x = -1.25;
        this.rightLegPivot.rotation.x = -1.25;
        this.leftArmPivot.rotation.x = -0.88;
        if (this.waveTimer <= 0) {
          this.rightArmPivot.rotation.x = -0.88;
          this.rightArmPivot.rotation.z = 0;
        }
      } else if (followTarget.kind === 'tram') {
        // Riding proudly on the open-air upper deck of the Edwardian Double-Decker Tram!
        this.bodyGroup.position.set(0, 2.66, 1.35);
        this.bodyGroup.rotation.x = 0;
        this.leftLegPivot.rotation.x = 0;
        this.rightLegPivot.rotation.x = 0;
        this.leftArmPivot.rotation.x = -0.18;
        if (this.waveTimer <= 0) {
          this.rightArmPivot.rotation.x = -0.18;
          this.rightArmPivot.rotation.z = 0;
        }
      } else {
        this.bodyGroup.position.set(0, 0, 0);
        this.bodyGroup.rotation.x = 0;
        this.leftLegPivot.rotation.x = 0;
        this.rightLegPivot.rotation.x = 0;
        this.leftArmPivot.rotation.x = 0;
        if (this.waveTimer <= 0) {
          this.rightArmPivot.rotation.x = 0;
          this.rightArmPivot.rotation.z = 0;
        }
      }
    } else {
      // On-foot camera-relative movement (restore standing posture)
      this.bodyGroup.position.x = 0;
      this.bodyGroup.position.z = 0;
      this.bodyGroup.rotation.x = 0;
      // Camera forward = (sin(camYaw), cos(camYaw)), screen-right = (-cos(camYaw), sin(camYaw))
      const fwdX = Math.sin(this.camYaw);
      const fwdZ = Math.cos(this.camYaw);
      const rightX = -Math.cos(this.camYaw);
      const rightZ = Math.sin(this.camYaw);

      let wishX = fwdX * input.moveZ + rightX * input.moveX;
      let wishZ = fwdZ * input.moveZ + rightZ * input.moveX;
      const wishMag = Math.hypot(wishX, wishZ);
      if (wishMag > 1) {
        wishX /= wishMag;
        wishZ /= wishMag;
      }

      const topSpeed = (input.sprint ? SPRINT_SPEED : WALK_SPEED) * this.speedMultiplier;
      const targetVx = wishX * topSpeed;
      const targetVz = wishZ * topSpeed;
      const blendRate = wishMag > 0.05 ? ACCEL_RATE : DECEL_RATE;
      const alpha = 1 - Math.exp(-blendRate * safeDt);
      this.velX += (targetVx - this.velX) * alpha;
      this.velZ += (targetVz - this.velZ) * alpha;

      if (Math.hypot(this.velX, this.velZ) < 0.04 && wishMag <= 0.05) {
        this.velX = 0;
        this.velZ = 0;
      }

      const prevX = this.position.x;
      const prevZ = this.position.z;
      const nextX = prevX + this.velX * safeDt;
      const nextZ = prevZ + this.velZ * safeDt;

      const resolved = resolveCircleAABB(
        prevX,
        prevZ,
        nextX,
        nextZ,
        PLAYER_RADIUS,
        activeAlert,
      );
      this.position.x = resolved.x;
      this.position.z = resolved.z;

      moveSpeed = Math.hypot(this.velX, this.velZ);
      isMoving = moveSpeed > 0.35;

      if (isMoving) {
        const desiredHeading = Math.atan2(this.velX, this.velZ);
        const diff = wrapAngleDiff(desiredHeading, this.heading);
        this.heading += diff * Math.min(1, safeDt * 12.0);
        camTargetHeading = this.heading;
      }

      // Hop / Jump arc
      if (input.jumpOrAction && this.jumpHeight <= 0.001) {
        this.jumpVel = JUMP_IMPULSE;
      }
      if (this.jumpHeight > 0 || this.jumpVel > 0) {
        this.jumpHeight += this.jumpVel * safeDt;
        this.jumpVel -= GRAVITY * safeDt;
        if (this.jumpHeight <= 0) {
          this.jumpHeight = 0;
          this.jumpVel = 0;
        }
      }

      // Limb swing & stride bob
      if (isMoving) {
        const prevStride = Math.floor(this.walkPhase / Math.PI);
        this.walkPhase += safeDt * (moveSpeed * 1.42);
        if (Math.floor(this.walkPhase / Math.PI) !== prevStride && this.jumpHeight <= 0.02) {
          this.footstepPending = true;
          this.footstepRunning = moveSpeed > WALK_SPEED + 1;
        }
        const swing = Math.sin(this.walkPhase) * Math.min(0.72, moveSpeed * 0.075);
        this.leftLegPivot.rotation.x = swing;
        this.rightLegPivot.rotation.x = -swing;
        this.leftArmPivot.rotation.x = -swing * 0.85;
        if (this.waveTimer <= 0) {
          this.rightArmPivot.rotation.x = swing * 0.85;
          this.rightArmPivot.rotation.z = 0;
        }
        const bob = Math.abs(Math.cos(this.walkPhase)) * 0.06;
        this.bodyGroup.position.y = this.jumpHeight + bob;
      } else {
        const decay = 1 - Math.exp(-12 * safeDt);
        this.leftLegPivot.rotation.x *= 1 - decay;
        this.rightLegPivot.rotation.x *= 1 - decay;
        this.leftArmPivot.rotation.x *= 1 - decay;
        if (this.waveTimer <= 0) {
          this.rightArmPivot.rotation.x *= 1 - decay;
          this.rightArmPivot.rotation.z *= 1 - decay;
        }
        this.bodyGroup.position.y = this.jumpHeight;
      }
    }

    // Active megaphone/placard waving animation on right arm
    if (this.waveTimer > 0) {
      const waveSwing = Math.sin(this.waveTimer * 12.0) * 0.25;
      if (this.waveKind === 'megaphone') {
        this.rightArmPivot.rotation.x = -1.65 + waveSwing * 0.35;
        this.rightArmPivot.rotation.z = -0.15;
      } else {
        this.rightArmPivot.rotation.x = -2.45 + waveSwing;
        this.rightArmPivot.rotation.z = -0.25 + waveSwing * 0.5;
      }
    } else if (this.carryPlacard && !followTarget) {
      this.placardProp.visible = true;
      this.rightArmPivot.rotation.x = -2.25;
      this.rightArmPivot.rotation.z = -0.16;
    }

    this.syncMeshTransform();

    // 3. GTA III 3rd-Person Chase Camera with Optional Mouse-Drag Orbit
    const hasOrbitInput =
      Math.abs(input.orbitDeltaX) > 1e-6 || Math.abs(input.orbitDeltaY) > 1e-6;

    if (hasOrbitInput) {
      this.camYaw -= input.orbitDeltaX;
      this.camPitch = clamp(this.camPitch + input.orbitDeltaY, CAM_MIN_PITCH, CAM_MAX_PITCH);
      this.orbitHoldTimer = ORBIT_HOLD_SEC;
    } else if (this.orbitHoldTimer > 0) {
      this.orbitHoldTimer = Math.max(0, this.orbitHoldTimer - safeDt);
    } else {
      // Gentle auto-recenter behind movement / vehicle direction
      if (followTarget && isMoving) {
        const yawDiff = wrapAngleDiff(camTargetHeading, this.camYaw);
        this.camYaw += yawDiff * Math.min(1, safeDt * 3.2);
      } else if (!followTarget && isMoving && input.moveZ >= -0.15) {
        const yawDiff = wrapAngleDiff(camTargetHeading, this.camYaw);
        this.camYaw += yawDiff * Math.min(1, safeDt * 1.15);
      }
      const targetPitch = followTarget ? CAM_VEHICLE_PITCH : CAM_FOOT_PITCH;
      this.camPitch += (targetPitch - this.camPitch) * Math.min(1, safeDt * 2.5);
    }

    this.camZoomScale += (this.camZoomTarget - this.camZoomScale) * Math.min(1, safeDt * 1.6);
    const desiredDist =
      (followTarget
        ? CAM_VEHICLE_BASE_DIST + Math.min(3.6, Math.abs(followTarget.speed) * 0.14)
        : CAM_FOOT_DIST + (input.sprint && isMoving ? 0.9 : 0)) * this.camZoomScale;
    this.currentCamDist += (desiredDist - this.currentCamDist) * Math.min(1, safeDt * 5.0);

    const lookY = followTarget ? 2.05 : 1.58 + this.jumpHeight * 0.45;
    // Grand-march zoom also lifts the camera a little so the whole procession is visible
    const pitch = this.camPitch + (this.camZoomScale - 1) * 0.6;

    // Wall collision: march from the player towards the camera and stop short of buildings
    const fullHoriz = Math.cos(pitch) * this.currentCamDist;
    const dirX = -Math.sin(this.camYaw);
    const dirZ = -Math.cos(this.camYaw);
    let freeFrac = 1;
    for (let i = 1; i <= CAM_COLLISION_SAMPLES; i += 1) {
      const f = i / CAM_COLLISION_SAMPLES;
      const sx = this.position.x + dirX * fullHoriz * f;
      const sz = this.position.z + dirZ * fullHoriz * f;
      if (isPointInSolidBuilding(sx, sz, CAM_COLLISION_RADIUS, 0)) {
        freeFrac = (i - 1) / CAM_COLLISION_SAMPLES;
        break;
      }
    }
    const minFrac = Math.min(1, CAM_MIN_COLLIDED_DIST / Math.max(0.01, this.currentCamDist));
    const collidedScale = Math.max(minFrac, freeFrac);
    if (collidedScale < this.camCollisionScale) {
      this.camCollisionScale = collidedScale; // snap in so walls never hide the player
    } else {
      this.camCollisionScale += (collidedScale - this.camCollisionScale) * Math.min(1, safeDt * 2.2);
    }
    const effDist = this.currentCamDist * this.camCollisionScale;
    const horizDist = Math.cos(pitch) * effDist;
    const vertDist = Math.sin(pitch) * effDist + (1 - this.camCollisionScale) * 1.2;

    const targetCamX = clamp(
      this.position.x - Math.sin(this.camYaw) * horizDist,
      -CAM_WORLD_LIMIT,
      CAM_WORLD_LIMIT,
    );
    const targetCamZ = clamp(
      this.position.z - Math.cos(this.camYaw) * horizDist,
      -CAM_WORLD_LIMIT,
      CAM_WORLD_LIMIT,
    );
    const targetCamY = Math.max(CAM_MIN_GROUND_Y, lookY + vertDist);

    this.desiredCamPos.set(targetCamX, targetCamY, targetCamZ);
    if (!this.camInitialized || safeDt === 0) {
      this.currentCamPos.copy(this.desiredCamPos);
      this.camInitialized = true;
    } else {
      const camAlpha = 1 - Math.exp(-(this.camCollisionScale < 0.98 ? 16 : 8.5) * safeDt);
      this.currentCamPos.lerp(this.desiredCamPos, camAlpha);
      if (this.currentCamPos.y < CAM_MIN_GROUND_Y) {
        this.currentCamPos.y = CAM_MIN_GROUND_Y;
      }
    }

    this.lookTarget.set(this.position.x, lookY, this.position.z);
    camera.position.copy(this.currentCamPos);
    camera.lookAt(this.lookTarget);
  }

  /**
   * Indoor room movement & close 3rd-person camera (bypasses outdoor building AABBs
   * and clamps both avatar and camera safely inside the room walls & ceiling).
   */
  updateIndoor(
    dt: number,
    input: InputSnapshot,
    camera: THREE.PerspectiveCamera,
    bounds: { minX: number; maxX: number; minZ: number; maxZ: number },
  ): void {
    const safeDt = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.05) : 0;

    if (this.waveTimer > 0) {
      this.waveTimer = Math.max(0, this.waveTimer - safeDt);
      if (this.waveTimer === 0) {
        this.megaphoneProp.visible = false;
        this.placardProp.visible = false;
      }
    }

    // Restore standing posture
    this.bodyGroup.position.x = 0;
    this.bodyGroup.position.z = 0;
    this.bodyGroup.rotation.x = 0;

    const fwdX = Math.sin(this.camYaw);
    const fwdZ = Math.cos(this.camYaw);
    const rightX = -Math.cos(this.camYaw);
    const rightZ = Math.sin(this.camYaw);

    let wishX = fwdX * input.moveZ + rightX * input.moveX;
    let wishZ = fwdZ * input.moveZ + rightZ * input.moveX;
    const wishMag = Math.hypot(wishX, wishZ);
    if (wishMag > 1) {
      wishX /= wishMag;
      wishZ /= wishMag;
    }

    const indoorTopSpeed = input.sprint ? WALK_SPEED * 1.15 : WALK_SPEED * 0.82;
    const targetVx = wishX * indoorTopSpeed;
    const targetVz = wishZ * indoorTopSpeed;
    const blendRate = wishMag > 0.05 ? ACCEL_RATE : DECEL_RATE;
    const alpha = 1 - Math.exp(-blendRate * safeDt);
    this.velX += (targetVx - this.velX) * alpha;
    this.velZ += (targetVz - this.velZ) * alpha;

    if (Math.hypot(this.velX, this.velZ) < 0.04 && wishMag <= 0.05) {
      this.velX = 0;
      this.velZ = 0;
    }

    this.position.x = clamp(this.position.x + this.velX * safeDt, bounds.minX, bounds.maxX);
    this.position.z = clamp(this.position.z + this.velZ * safeDt, bounds.minZ, bounds.maxZ);

    const moveSpeed = Math.hypot(this.velX, this.velZ);
    const isMoving = moveSpeed > 0.25;
    if (isMoving) {
      const desiredHeading = Math.atan2(this.velX, this.velZ);
      const diff = wrapAngleDiff(desiredHeading, this.heading);
      this.heading += diff * Math.min(1, safeDt * 12.0);
    }

    if (isMoving) {
      const prevStride = Math.floor(this.walkPhase / Math.PI);
      this.walkPhase += safeDt * (moveSpeed * 1.45);
      if (Math.floor(this.walkPhase / Math.PI) !== prevStride) {
        this.footstepPending = true;
        this.footstepRunning = moveSpeed > WALK_SPEED;
      }
      const swing = Math.sin(this.walkPhase) * Math.min(0.65, moveSpeed * 0.08);
      this.leftLegPivot.rotation.x = swing;
      this.rightLegPivot.rotation.x = -swing;
      this.leftArmPivot.rotation.x = -swing * 0.8;
      if (this.waveTimer <= 0) {
        this.rightArmPivot.rotation.x = swing * 0.8;
        this.rightArmPivot.rotation.z = 0;
      }
      this.bodyGroup.position.y = Math.abs(Math.cos(this.walkPhase)) * 0.05;
    } else {
      const decay = 1 - Math.exp(-12 * safeDt);
      this.leftLegPivot.rotation.x *= 1 - decay;
      this.rightLegPivot.rotation.x *= 1 - decay;
      this.leftArmPivot.rotation.x *= 1 - decay;
      if (this.waveTimer <= 0) {
        this.rightArmPivot.rotation.x *= 1 - decay;
        this.rightArmPivot.rotation.z *= 1 - decay;
      }
      this.bodyGroup.position.y = 0;
    }

    if (this.waveTimer > 0) {
      const waveSwing = Math.sin(this.waveTimer * 12.0) * 0.25;
      if (this.waveKind === 'megaphone') {
        this.rightArmPivot.rotation.x = -1.65 + waveSwing * 0.35;
        this.rightArmPivot.rotation.z = -0.15;
      } else {
        this.rightArmPivot.rotation.x = -2.45 + waveSwing;
        this.rightArmPivot.rotation.z = -0.25 + waveSwing * 0.5;
      }
    }

    this.syncMeshTransform();

    // Indoor close camera (mouse-orbitable, clamped safely inside room walls & ceiling)
    const hasOrbitInput =
      Math.abs(input.orbitDeltaX) > 1e-6 || Math.abs(input.orbitDeltaY) > 1e-6;
    if (hasOrbitInput) {
      this.camYaw -= input.orbitDeltaX;
      this.camPitch = clamp(this.camPitch + input.orbitDeltaY, 0.14, 0.58);
      this.orbitHoldTimer = ORBIT_HOLD_SEC;
    } else if (this.orbitHoldTimer > 0) {
      this.orbitHoldTimer = Math.max(0, this.orbitHoldTimer - safeDt);
    } else {
      this.camPitch += (0.26 - this.camPitch) * Math.min(1, safeDt * 3.0);
    }

    const indoorDist = 4.9;
    this.currentCamDist += (indoorDist - this.currentCamDist) * Math.min(1, safeDt * 6.0);
    const horizDist = Math.cos(this.camPitch) * this.currentCamDist;
    const vertDist = Math.sin(this.camPitch) * this.currentCamDist;
    const lookY = 1.95;

    const targetCamX = clamp(
      this.position.x - Math.sin(this.camYaw) * horizDist,
      bounds.minX,
      bounds.maxX,
    );
    const targetCamZ = clamp(
      this.position.z - Math.cos(this.camYaw) * horizDist,
      bounds.minZ,
      bounds.maxZ + 0.35,
    );
    const targetCamY = clamp(lookY + vertDist, 1.85, 4.75);

    this.desiredCamPos.set(targetCamX, targetCamY, targetCamZ);
    if (!this.camInitialized || safeDt === 0) {
      this.currentCamPos.copy(this.desiredCamPos);
      this.camInitialized = true;
    } else {
      const camAlpha = 1 - Math.exp(-9.0 * safeDt);
      this.currentCamPos.lerp(this.desiredCamPos, camAlpha);
    }

    this.lookTarget.set(
      this.position.x + Math.sin(this.camYaw) * 1.4,
      lookY,
      this.position.z + Math.cos(this.camYaw) * 1.4,
    );
    camera.position.copy(this.currentCamPos);
    camera.lookAt(this.lookTarget);
  }

  /** True once per stride when a foot lands (on foot only). */
  consumeFootstep(): { step: boolean; running: boolean } {
    const step = this.footstepPending;
    this.footstepPending = false;
    return { step, running: this.footstepRunning };
  }

  /** Pull the chase camera back (e.g. 1.6 for the Grand March procession). */
  setCameraZoom(scale: number): void {
    this.camZoomTarget = Number.isFinite(scale) ? clamp(scale, 0.8, 2.2) : 1;
  }

  private syncMeshTransform(): void {
    this.mesh.position.set(this.position.x, 0, this.position.z);
    this.mesh.rotation.y = this.heading;
  }
}
