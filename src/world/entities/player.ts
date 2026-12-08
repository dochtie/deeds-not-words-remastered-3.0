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
  resolveCircleAABB,
} from '../cityData';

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
  private readonly megaphoneProp: THREE.Mesh;
  private readonly placardProp: THREE.Group;

  // Shared materials updated in applyCustomization
  private readonly torsoMat: THREE.MeshLambertMaterial;
  private readonly skirtMat: THREE.MeshLambertMaterial;
  private readonly sleeveMat: THREE.MeshLambertMaterial;
  private readonly sashMat: THREE.MeshLambertMaterial;
  private readonly sashTextures: Record<SashColor, THREE.CanvasTexture | null>;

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
    };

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

    // Head & Hair Bun (merged into 1 draw call)
    const headGeo = new THREE.SphereGeometry(0.185, 10, 8);
    headGeo.translate(0, 1.48, 0);
    const bunGeo = new THREE.SphereGeometry(0.11, 8, 6);
    bunGeo.translate(0, 1.47, -0.16);
    const headMerged = mergeColoredParts([
      { geo: headGeo, color: skinMat.color.getHex() },
      { geo: bunGeo, color: hairMat.color.getHex() },
    ]);
    this.bodyGroup.add(new THREE.Mesh(headMerged, vertexColorMat));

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

    this.applyCustomization(customization);
    this.syncMeshTransform();
  }

  applyCustomization(customization: PlayerCustomization): void {
    const style: OutfitStyle = customization.outfitStyle;
    const sash: SashColor = customization.sashColor;

    // Outfit palette & silhouette
    if (style === 'coat_hat') {
      this.torsoMat.color.setHex(0x2e354f);
      this.skirtMat.color.setHex(0x232940);
      this.sleeveMat.color.setHex(0x2e354f);
      this.coatSkirtMesh.scale.set(1.0, 1.0, 1.0);
      this.hatCoatGroup.visible = true;
      this.hatBoaterGroup.visible = false;
      this.hatCapGroup.visible = false;
    } else if (style === 'blouse_boater') {
      this.torsoMat.color.setHex(0xf2ede0);
      this.skirtMat.color.setHex(0x1d4d3a);
      this.sleeveMat.color.setHex(0xf2ede0);
      this.coatSkirtMesh.scale.set(1.06, 1.02, 1.06);
      this.hatCoatGroup.visible = false;
      this.hatBoaterGroup.visible = true;
      this.hatCapGroup.visible = false;
    } else {
      // tweed_cap
      this.torsoMat.color.setHex(0x6e5842);
      this.skirtMat.color.setHex(0x3a4a3a);
      this.sleeveMat.color.setHex(0x6e5842);
      this.coatSkirtMesh.scale.set(0.86, 0.72, 0.86);
      this.hatCoatGroup.visible = false;
      this.hatBoaterGroup.visible = false;
      this.hatCapGroup.visible = true;
    }

    // Sash texture or fallback colour
    const tex = this.sashTextures[sash];
    if (tex) {
      this.sashMat.map = tex;
      this.sashMat.color.setHex(0xffffff);
    } else {
      this.sashMat.map = null;
      this.sashMat.color.setHex(
        sash === 'wspu_tricolour' ? 0x6a1b9a : sash === 'suffragist_r_w_g' ? 0xb71c1c : 0x1b5e3c,
      );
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
        this.placardProp.visible = false;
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

      const topSpeed = input.sprint ? SPRINT_SPEED : WALK_SPEED;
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
        this.walkPhase += safeDt * (moveSpeed * 1.42);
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

    const desiredDist = followTarget
      ? CAM_VEHICLE_BASE_DIST + Math.min(3.6, Math.abs(followTarget.speed) * 0.14)
      : CAM_FOOT_DIST + (input.sprint && isMoving ? 0.9 : 0);
    this.currentCamDist += (desiredDist - this.currentCamDist) * Math.min(1, safeDt * 5.0);

    const lookY = followTarget ? 2.05 : 1.58 + this.jumpHeight * 0.45;
    const horizDist = Math.cos(this.camPitch) * this.currentCamDist;
    const vertDist = Math.sin(this.camPitch) * this.currentCamDist;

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
      const camAlpha = 1 - Math.exp(-8.5 * safeDt);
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
      this.walkPhase += safeDt * (moveSpeed * 1.45);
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

  private syncMeshTransform(): void {
    this.mesh.position.set(this.position.x, 0, this.position.z);
    this.mesh.rotation.y = this.heading;
  }
}
