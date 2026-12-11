import * as THREE from 'three';
import type { AlertStars, PlayerCustomization, Vec2 } from '../../types/game';
import type { InputSnapshot } from '../../core/input';
import {
  type CityLayout,
  WORLD_PLAYABLE_LIMIT,
  findNearestSafePoint,
  isPointInSolidBuilding,
  resolveCircleAABB,
} from '../cityData';
import { CHAR_PIVOTS, CharacterCrowd } from './storybookCharacter';
import { constableLook, playerLook } from './characterLooks';

const PLAYER_RADIUS = 0.55;
const WALK_SPEED = 7.0;
const SPRINT_SPEED = 11.4;
const ACCEL_RATE = 14.0;
const DECEL_RATE = 16.0;
const JUMP_IMPULSE = 5.4;
const GRAVITY = 16.5;
/** Secret god mode: fly anywhere, through walls. */
const FLY_SPEED = 20.0;
const FLY_CLIMB_SPEED = 11.0;
const FLY_MAX_HEIGHT = 140;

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


const IDENTITY = new THREE.Matrix4();

export class PlayerController {
  readonly mesh: THREE.Group;
  position: Vec2;
  heading: number;

  // Rig: the joint pivots hold the animation angles (and the props in the right hand);
  // the storybook character mesh reads them every frame (see renderAvatar)
  private readonly bodyGroup: THREE.Group;
  private readonly leftLegPivot: THREE.Group;
  private readonly rightLegPivot: THREE.Group;
  private readonly leftArmPivot: THREE.Group;
  private readonly rightArmPivot: THREE.Group;
  private readonly avatar: CharacterCrowd;
  private readonly megaphoneProp: THREE.Mesh;
  private readonly placardProp: THREE.Group;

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
  private godMode = false;
  private flyHeight = 0;
  private walkPhase = 0;
  private waveTimer = 0;
  private waveKind: 'megaphone' | 'placard' = 'placard';

  // Classroom Multiplayer: Infection Tag disguise, speed boosts and carried placards
  private lastCustomization: PlayerCustomization;
  private bobbyDisguise = false;
  /** Hide and Seek: crouch while Shift is held. The pose only shows when standing still. */
  private tuckRequested = false;
  private speedMultiplier = 1;
  private carryPlacard = false;
  private rideHop = 0;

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

    const brassMat = new THREE.MeshLambertMaterial({ color: 0xd4a437 });
    const woodMat = new THREE.MeshLambertMaterial({ color: 0x6d4c33 });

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

    // Joint pivots (no meshes: the character shader bends the limbs about these points)
    this.leftLegPivot = new THREE.Group();
    this.leftLegPivot.position.copy(CHAR_PIVOTS.leftHip);
    this.rightLegPivot = new THREE.Group();
    this.rightLegPivot.position.copy(CHAR_PIVOTS.rightHip);
    this.leftArmPivot = new THREE.Group();
    this.leftArmPivot.position.copy(CHAR_PIVOTS.leftShoulder);
    this.rightArmPivot = new THREE.Group();
    this.rightArmPivot.position.copy(CHAR_PIVOTS.rightShoulder);
    this.bodyGroup.add(this.leftLegPivot, this.rightLegPivot, this.leftArmPivot, this.rightArmPivot);

    // The storybook avatar: one mesh + one outline, whatever the outfit
    this.avatar = new CharacterCrowd(1, { name: 'player_avatar_body', outlineThickness: 0.018 });
    this.bodyGroup.add(this.avatar.mesh);

    // Wave Props attached to Right Arm (hidden until triggerWave)
    this.megaphoneProp = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.38, 8), brassMat);
    this.megaphoneProp.rotation.x = -Math.PI / 2;
    this.megaphoneProp.position.set(0, -0.5, 0.22);
    this.megaphoneProp.visible = false;
    this.rightArmPivot.add(this.megaphoneProp);

    this.placardProp = new THREE.Group();
    this.placardProp.position.set(0, -0.5, 0.08);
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

    this.lastCustomization = { ...customization };
    this.applyCustomization(customization);
    this.syncMeshTransform();
  }

  applyCustomization(customization: PlayerCustomization): void {
    this.lastCustomization = { ...customization };
    if (this.bobbyDisguise) return;
    this.avatar.setLook(0, playerLook(customization));
    this.renderAvatar();
  }

  getHorizontalSpeed(): number {
    return Math.hypot(this.velX, this.velZ);
  }

  /** Multiplayer speed boosts and slows (clamped to 0.5x–1.8x). */
  setSpeedMultiplier(mult: number): void {
    this.speedMultiplier = clamp(mult, 0.5, 1.8);
  }

  /** Holds the placard up while carrying it (multiplayer mini-games). */
  setCarryPlacard(active: boolean): void {
    this.carryPlacard = active;
    if (active) {
      this.placardProp.visible = true;
    } else if (this.waveTimer <= 0) {
      this.placardProp.visible = false;
    }
  }

  /** Hide and Seek: ask for the tucked pose. Movement still decides whether it shows. */
  setTuckPose(active: boolean): void {
    this.tuckRequested = active;
  }

  /** Infection Tag: dresses the player as a storybook constable (a Bobby). */
  setBobbyDisguise(active: boolean): void {
    if (this.bobbyDisguise === active) return;
    this.bobbyDisguise = active;
    if (active) {
      this.avatar.setLook(0, constableLook(() => 0.5));
      this.renderAvatar();
    } else {
      this.applyCustomization(this.lastCustomization);
    }
  }

  /** Feeds the pivot angles to the character mesh. */
  private renderAvatar(): void {
    const a = this.avatar;
    a.begin();
    a.push(
      0,
      IDENTITY,
      this.leftLegPivot.rotation.x,
      this.rightLegPivot.rotation.x,
      this.leftArmPivot.rotation.x,
      this.rightArmPivot.rotation.x,
      this.leftArmPivot.rotation.z + 0.05,
      this.rightArmPivot.rotation.z - 0.05,
    );
    a.end();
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
    this.flyHeight = 0;
    this.camInitialized = false;
    this.syncMeshTransform();
  }

  /**
   * Secret god mode: WASD flies at speed straight through buildings, Space climbs and
   * Shift descends. Turning it off drops the player out of any building they are in and
   * lets them fall back to the street.
   */
  setGodMode(on: boolean, activeAlert: AlertStars = 0): void {
    if (this.godMode === on) return;
    this.godMode = on;
    if (on) {
      this.flyHeight = this.jumpHeight;
      this.jumpHeight = 0;
      this.jumpVel = 0;
    } else {
      const safe = findNearestSafePoint(this.position.x, this.position.z, PLAYER_RADIUS, activeAlert);
      this.position.x = safe.x;
      this.position.z = safe.z;
      this.jumpHeight = this.flyHeight;
      this.jumpVel = 0;
      this.flyHeight = 0;
    }
  }

  isGodMode(): boolean {
    return this.godMode;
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
    followTarget?: {
      pos: Vec2;
      heading: number;
      speed: number;
      kind?: 'bicycle' | 'motorcar' | 'delivery_van' | 'tram';
      trickPitch?: number;
      trickHop?: number;
    },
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
      this.rideHop = 0;
      this.position.x = clamp(followTarget.pos.x, -WORLD_PLAYABLE_LIMIT, WORLD_PLAYABLE_LIMIT);
      this.position.z = clamp(followTarget.pos.z, -WORLD_PLAYABLE_LIMIT, WORLD_PLAYABLE_LIMIT);
      this.heading = followTarget.heading;
      this.velX = 0;
      this.velZ = 0;
      this.jumpHeight = 0;
      this.jumpVel = 0;
      this.flyHeight = 0;
      camTargetHeading = followTarget.heading;
      moveSpeed = Math.abs(followTarget.speed);
      isMoving = moveSpeed > 0.4;

      if (followTarget.kind === 'bicycle') {
        // Seated on the saddle. A wheelie leans back, a stoppie leans forward, a hop lifts the rider.
        const trickPitch = followTarget.trickPitch ?? 0;
        const trickHop = followTarget.trickHop ?? 0;
        this.rideHop = trickHop;
        this.bodyGroup.position.set(0, 0.36 + trickHop, -0.18);
        this.bodyGroup.rotation.x = 0.22 - trickPitch * 0.9;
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
        this.rideHop = 0;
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
      this.rideHop = 0;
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

      // In god mode Shift means "descend", so flying has one fast speed
      const topSpeed = this.godMode
        ? FLY_SPEED
        : (input.sprint ? SPRINT_SPEED : WALK_SPEED) * this.speedMultiplier;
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

      if (this.godMode) {
        // Straight through walls, but still inside the city
        this.position.x = clamp(nextX, -WORLD_PLAYABLE_LIMIT, WORLD_PLAYABLE_LIMIT);
        this.position.z = clamp(nextZ, -WORLD_PLAYABLE_LIMIT, WORLD_PLAYABLE_LIMIT);
      } else {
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
      }

      moveSpeed = Math.hypot(this.velX, this.velZ);
      isMoving = moveSpeed > 0.35;

      if (isMoving) {
        const desiredHeading = Math.atan2(this.velX, this.velZ);
        const diff = wrapAngleDiff(desiredHeading, this.heading);
        this.heading += diff * Math.min(1, safeDt * 12.0);
        camTargetHeading = this.heading;
      }

      // God mode: Space climbs, Shift descends
      if (this.godMode) {
        const climb = (input.jumpHeld ? 1 : 0) - (input.sprint ? 1 : 0);
        this.flyHeight = clamp(this.flyHeight + climb * FLY_CLIMB_SPEED * safeDt, 0, FLY_MAX_HEIGHT);
      }
      const airborne = this.flyHeight > 0.3;

      // Hop / Jump arc
      if (!this.godMode && input.jumpOrAction && this.jumpHeight <= 0.001) {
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
      if (airborne) {
        // Flying pose: legs trailing, arms reaching ahead when moving, held out when hovering
        const k = 1 - Math.exp(-8 * safeDt);
        const legs = isMoving ? 0.38 : 0.12;
        const arms = isMoving ? -2.75 : -0.35;
        this.leftLegPivot.rotation.x += (legs - this.leftLegPivot.rotation.x) * k;
        this.rightLegPivot.rotation.x += (legs + 0.12 - this.rightLegPivot.rotation.x) * k;
        this.leftArmPivot.rotation.x += (arms - this.leftArmPivot.rotation.x) * k;
        if (this.waveTimer <= 0) {
          this.rightArmPivot.rotation.x += (arms - this.rightArmPivot.rotation.x) * k;
          this.rightArmPivot.rotation.z *= 1 - k;
        }
        this.walkPhase += safeDt * 2.2;
        this.bodyGroup.position.y = this.flyHeight + Math.sin(this.walkPhase) * 0.08;
      } else if (isMoving) {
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
        this.bodyGroup.position.y = this.jumpHeight + this.flyHeight + bob;
      } else {
        const decay = 1 - Math.exp(-12 * safeDt);
        this.leftLegPivot.rotation.x *= 1 - decay;
        this.rightLegPivot.rotation.x *= 1 - decay;
        this.leftArmPivot.rotation.x *= 1 - decay;
        if (this.waveTimer <= 0) {
          this.rightArmPivot.rotation.x *= 1 - decay;
          this.rightArmPivot.rotation.z *= 1 - decay;
        }
        this.bodyGroup.position.y = this.jumpHeight + this.flyHeight;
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

    if (
      !followTarget &&
      this.tuckRequested &&
      !this.godMode &&
      !isMoving &&
      this.flyHeight <= 0.3 &&
      this.jumpHeight <= 0.05
    ) {
      this.bodyGroup.position.y = -0.38;
      this.bodyGroup.rotation.x = 0.62;
      this.leftLegPivot.rotation.x = 1.15;
      this.rightLegPivot.rotation.x = 1.2;
      this.leftArmPivot.rotation.x = 0.4;
      if (this.waveTimer <= 0 && !this.carryPlacard) {
        this.rightArmPivot.rotation.x = 0.4;
        this.rightArmPivot.rotation.z = 0.15;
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

    this.camZoomScale += (this.camZoomTarget - this.camZoomScale) * Math.min(1, safeDt * 1.6);
    const desiredDist =
      (followTarget
        ? CAM_VEHICLE_BASE_DIST + Math.min(3.6, Math.abs(followTarget.speed) * 0.14)
        : CAM_FOOT_DIST + (input.sprint && isMoving ? 0.9 : 0)) * this.camZoomScale;
    this.currentCamDist += (desiredDist - this.currentCamDist) * Math.min(1, safeDt * 5.0);

    const lookY = followTarget ? 2.05 : 1.58 + this.jumpHeight * 0.45 + this.flyHeight;
    // Grand-march zoom also lifts the camera a little so the whole procession is visible
    const pitch = this.camPitch + (this.camZoomScale - 1) * 0.6;

    // Wall collision: march from the player towards the camera and stop short of buildings
    const fullHoriz = Math.cos(pitch) * this.currentCamDist;
    const dirX = -Math.sin(this.camYaw);
    const dirZ = -Math.cos(this.camYaw);
    let freeFrac = 1;
    // In god mode the camera follows straight through walls, like the player
    for (let i = 1; i <= (this.godMode ? 0 : CAM_COLLISION_SAMPLES); i += 1) {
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
        this.placardProp.visible = this.carryPlacard;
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
    this.mesh.position.set(this.position.x, this.rideHop, this.position.z);
    this.mesh.rotation.y = this.heading;
    this.renderAvatar();
  }
}
