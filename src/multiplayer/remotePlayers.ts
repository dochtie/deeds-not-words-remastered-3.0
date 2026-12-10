import * as THREE from 'three';
import type { OutfitStyle, SashColor, VehicleKind } from '../types/game';
import type { MpPlayerRole, MpPlayerState, MpRoomSnapshot, MpTurfTeam } from './protocol';

function wrapAngleDiff(target: number, current: number): number {
  let diff = (target - current) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

const OUTFIT_COLORS: Readonly<Record<OutfitStyle, { coat: number; hat: number }>> = {
  coat_hat: { coat: 0x3b2c4a, hat: 0x2f1f3e },
  blouse_boater: { coat: 0xeadfce, hat: 0xdcc692 },
  tweed_cap: { coat: 0x5c4f3d, hat: 0x45392a },
  fishwife_shawl: { coat: 0xc0392b, hat: 0xd6a83a },
  graduate_gown: { coat: 0x1a1922, hat: 0x141317 },
  tartan_cloak: { coat: 0xa61e22, hat: 0x1f2a4a },
};

const SASH_COLORS: Readonly<Record<SashColor, number>> = {
  wspu_tricolour: 0x6a1b9a,
  suffragist_r_w_g: 0xb71c1c,
  scottish_tartan: 0x1b5e3c,
  wfl_green_gold: 0xd9a520,
  gude_cause_gold: 0xe2b33c,
};

function makeLabelTexture(
  text: string,
  role: MpPlayerRole,
  team: MpTurfTeam | null = null,
  hasPressBag = false,
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.clearRect(0, 0, 256, 64);
  let bg = 'rgba(20, 16, 25, 0.86)';
  let border = '#d99b26';
  let prefix = '';

  if (role === 'bobby') {
    bg = 'rgba(18, 35, 74, 0.94)';
    border = '#e53935';
    prefix = '★ ';
  } else if (hasPressBag) {
    bg = 'rgba(130, 88, 12, 0.95)';
    border = '#ffeb3b';
    prefix = '📰 ';
  } else if (team === 'suffragist') {
    bg = 'rgba(148, 28, 28, 0.92)';
    border = '#ff8a80';
    prefix = '🔴 ';
  } else if (team === 'suffragette') {
    bg = 'rgba(92, 24, 134, 0.92)';
    border = '#ce93d8';
    prefix = '🟣 ';
  }

  ctx.fillStyle = bg;
  ctx.strokeStyle = border;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(10, 10, 236, 44, 18);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#faf8f2';
  ctx.font = 'bold 22px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`${prefix}${text}`.slice(0, 19), 128, 33);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function makeChantTexture(text: string): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 320;
  canvas.height = 68;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.clearRect(0, 0, 320, 68);
  ctx.fillStyle = '#faf8f2';
  ctx.strokeStyle = '#6a1b9a';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.roundRect(8, 8, 304, 52, 16);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#141019';
  ctx.font = 'bold 21px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text.slice(0, 24), 160, 35);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createSharedPlacardTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#faf8f2';
  ctx.fillRect(0, 0, 128, 64);
  ctx.fillStyle = '#6a1b9a';
  ctx.fillRect(0, 0, 128, 12);
  ctx.fillStyle = '#1b7a43';
  ctx.fillRect(0, 52, 128, 12);
  ctx.fillStyle = '#141019';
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

interface RemoteAvatar {
  id: string;
  root: THREE.Group;
  bodyGroup: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  coatMat: THREE.MeshLambertMaterial;
  sashMat: THREE.MeshLambertMaterial;
  hatMesh: THREE.Mesh;
  hatMat: THREE.MeshLambertMaterial;
  bobbyHelmet: THREE.Group;
  sashMesh: THREE.Mesh;
  placardGroup: THREE.Group;
  bikeProp: THREE.Group;
  carProp: THREE.Group;
  nameSprite: THREE.Sprite;
  chantSprite: THREE.Sprite;
  x: number;
  z: number;
  targetX: number;
  targetZ: number;
  heading: number;
  targetHeading: number;
  speed: number;
  walkPhase: number;
  role: MpPlayerRole;
  team: MpTurfTeam | null;
  hasPressBag: boolean;
  name: string;
  outfitStyle: OutfitStyle;
  sashColor: SashColor;
  vehicleKind: VehicleKind | null;
  chantText: string;
}

interface ObjectiveBeaconMesh {
  group: THREE.Group;
  ring: THREE.Mesh;
  beam: THREE.Mesh;
  ringMat: THREE.MeshBasicMaterial;
  beamMat: THREE.MeshBasicMaterial;
}

/**
 * Renders live remote classmates, practice bots, and multiplayer objective beacons in the 3D Three.js world.
 */
export class RemotePlayerRenderer {
  private readonly parentGroup: THREE.Group;
  private readonly avatars = new Map<string, RemoteAvatar>();
  private readonly beacons: ObjectiveBeaconMesh[] = [];
  private readonly placardTex: THREE.CanvasTexture | null;

  // Shared geometries for minimal memory footprint on Chromebooks
  private readonly legGeo = new THREE.BoxGeometry(0.14, 0.48, 0.14);
  private readonly armGeo = new THREE.BoxGeometry(0.12, 0.42, 0.12);
  private readonly torsoGeo = new THREE.CylinderGeometry(0.2, 0.25, 0.56, 8);
  private readonly skirtGeo = new THREE.CylinderGeometry(0.24, 0.34, 0.44, 8);
  private readonly headGeo = new THREE.SphereGeometry(0.18, 10, 8);
  private readonly sashGeo = new THREE.BoxGeometry(0.46, 0.08, 0.28);
  private readonly hatGeo = new THREE.CylinderGeometry(0.28, 0.3, 0.06, 10);
  private readonly helmetDomeGeo = new THREE.CylinderGeometry(0.14, 0.21, 0.28, 10);
  private readonly helmetBrimGeo = new THREE.CylinderGeometry(0.24, 0.25, 0.04, 10);
  private readonly shadowGeo = new THREE.CircleGeometry(0.46, 12);

  private pulseTime = 0;

  constructor(scene: THREE.Scene) {
    this.parentGroup = new THREE.Group();
    this.parentGroup.name = 'multiplayer_world_layer';
    scene.add(this.parentGroup);
    this.placardTex = createSharedPlacardTexture();

    // Pool 5 objective beacons (Grand March, District Blitz, Stop the Press, or King of Soapbox)
    for (let i = 0; i < 5; i += 1) {
      const b = this.createBeaconMesh();
      b.group.visible = false;
      this.parentGroup.add(b.group);
      this.beacons.push(b);
    }
  }

  clear(): void {
    for (const av of this.avatars.values()) {
      this.disposeAvatar(av);
    }
    this.avatars.clear();
    for (const b of this.beacons) {
      b.group.visible = false;
    }
  }

  syncSnapshot(snapshot: MpRoomSnapshot | null, localPlayerId: string): void {
    if (!snapshot) {
      this.clear();
      return;
    }

    const seen = new Set<string>();
    const isGrandMarch = snapshot.mode === 'grand_march';
    const pressCarrierId =
      snapshot.mode === 'stop_the_press' ? snapshot.stopThePress?.carrierId ?? null : null;

    for (const p of snapshot.players) {
      if (p.id === localPlayerId) continue;
      seen.add(p.id);

      let av = this.avatars.get(p.id);
      if (!av) {
        av = this.createAvatar(p);
        this.avatars.set(p.id, av);
        this.parentGroup.add(av.root);
      }

      av.targetX = p.x;
      av.targetZ = p.z;
      av.targetHeading = p.heading;
      av.speed = p.speed;
      av.vehicleKind = p.vehicleKind;

      const carriesBag = pressCarrierId !== null && p.id === pressCarrierId;
      // Update appearance if role, team, carrier status, name, or outfit changed
      if (
        av.role !== p.role ||
        av.team !== p.team ||
        av.hasPressBag !== carriesBag ||
        av.outfitStyle !== p.outfitStyle ||
        av.sashColor !== p.sashColor ||
        av.name !== p.name
      ) {
        av.role = p.role;
        av.team = p.team;
        av.hasPressBag = carriesBag;
        av.outfitStyle = p.outfitStyle;
        av.sashColor = p.sashColor;
        av.name = p.name;
        this.applyAvatarStyle(av);
      }

      // Show Votes for Women placard during Grand March OR while carrying the Extra Edition
      av.placardGroup.visible =
        (isGrandMarch || carriesBag) && p.role !== 'bobby' && !p.vehicleKind;

      // Update vehicle props
      av.bikeProp.visible = p.vehicleKind === 'bicycle';
      av.carProp.visible = p.vehicleKind === 'motorcar' || p.vehicleKind === 'delivery_van';

      // Update floating chant speech bubble
      if (av.chantText !== p.chantText) {
        av.chantText = p.chantText;
        const mat = av.chantSprite.material as THREE.SpriteMaterial;
        if (mat.map) mat.map.dispose();
        if (p.chantText) {
          mat.map = makeChantTexture(p.chantText);
          mat.needsUpdate = true;
          av.chantSprite.visible = true;
        } else {
          mat.map = null;
          av.chantSprite.visible = false;
        }
      }
    }

    // Remove departed players
    for (const [id, av] of this.avatars.entries()) {
      if (!seen.has(id)) {
        this.disposeAvatar(av);
        this.avatars.delete(id);
      }
    }

    // Sync 3D Objective Beacons
    for (const b of this.beacons) {
      b.group.visible = false;
    }

    if (snapshot.mode === 'grand_march' && snapshot.grandMarch && !snapshot.grandMarch.completed) {
      const gm = snapshot.grandMarch;
      const b = this.beacons[0];
      b.group.visible = true;
      b.group.position.set(gm.checkpointPos.x, 0.14, gm.checkpointPos.z);
      const scale = Math.max(4, gm.checkpointRadius * 0.45);
      b.ring.scale.set(scale, scale, 1);
      b.ringMat.color.setHex(0xe6a823);
      b.beamMat.color.setHex(0xe6a823);
    } else if (snapshot.mode === 'district_blitz' && snapshot.phase === 'active') {
      snapshot.blitzNodes.slice(0, this.beacons.length).forEach((node, idx) => {
        const b = this.beacons[idx];
        b.group.visible = true;
        b.group.position.set(node.x, 0.14, node.z);
        b.ring.scale.set(5.5, 5.5, 1);
        const hex = node.action === 'chant' ? 0x8e24aa : 0x1b7a43;
        b.ringMat.color.setHex(hex);
        b.beamMat.color.setHex(hex);
      });
    } else if (snapshot.mode === 'stop_the_press' && snapshot.stopThePress) {
      const stp = snapshot.stopThePress;
      const b = this.beacons[0];
      b.group.visible = true;
      b.group.position.set(stp.x, 0.14, stp.z);
      b.ring.scale.set(3.8, 3.8, 1);
      b.ringMat.color.setHex(0xffd54f);
      b.beamMat.color.setHex(0xffc107);
    } else if (snapshot.mode === 'king_of_soapbox' && snapshot.soapbox) {
      const sb = snapshot.soapbox;
      const b = this.beacons[0];
      b.group.visible = true;
      b.group.position.set(sb.x, 0.14, sb.z);
      b.ring.scale.set(sb.radius, sb.radius, 1);
      const hex = sb.policeConverging ? 0xe53935 : 0xe6a823;
      b.ringMat.color.setHex(hex);
      b.beamMat.color.setHex(hex);
    }
  }

  update(dt: number): void {
    const safeDt = Math.min(dt, 0.05);
    this.pulseTime += safeDt;

    const lerpRate = Math.min(1, safeDt * 12);

    for (const av of this.avatars.values()) {
      const dx = av.targetX - av.x;
      const dz = av.targetZ - av.z;
      const dist = Math.hypot(dx, dz);

      if (dist > 35) {
        // Large teleport — snap cleanly
        av.x = av.targetX;
        av.z = av.targetZ;
      } else {
        av.x += dx * lerpRate;
        av.z += dz * lerpRate;
      }

      const hDiff = wrapAngleDiff(av.targetHeading, av.heading);
      av.heading += hDiff * lerpRate;

      av.root.position.set(av.x, 0, av.z);
      av.bodyGroup.rotation.y = av.heading;

      const effectiveSpeed = Math.max(av.speed, dist * 5);
      const isRiding = av.vehicleKind !== null;

      if (isRiding) {
        av.bodyGroup.position.y = av.vehicleKind === 'bicycle' ? 0.35 : 0.45;
        av.leftLeg.rotation.x = -0.35;
        av.rightLeg.rotation.x = 0.25;
        av.leftArm.rotation.x = -0.5;
        av.rightArm.rotation.x = -0.5;
      } else if (effectiveSpeed > 0.35) {
        av.walkPhase += safeDt * Math.min(effectiveSpeed, 14) * 1.9;
        const swing = Math.sin(av.walkPhase) * 0.6;
        av.bodyGroup.position.y = Math.abs(Math.sin(av.walkPhase)) * 0.07;
        av.leftLeg.rotation.x = swing;
        av.rightLeg.rotation.x = -swing;
        av.leftArm.rotation.x = -swing * 0.7;
        av.rightArm.rotation.x = av.placardGroup.visible ? -1.1 : swing * 0.7;
      } else {
        av.bodyGroup.position.y = 0;
        av.leftLeg.rotation.x *= 0.85;
        av.rightLeg.rotation.x *= 0.85;
        av.leftArm.rotation.x *= 0.85;
        av.rightArm.rotation.x = av.placardGroup.visible ? -1.1 : av.rightArm.rotation.x * 0.85;
      }
    }

    // Pulse active multiplayer objective beacons
    const pulse = 0.88 + 0.14 * Math.sin(this.pulseTime * 3.8);
    for (const b of this.beacons) {
      if (!b.group.visible) continue;
      b.beam.scale.set(pulse, 1, pulse);
      b.beamMat.opacity = 0.22 + 0.08 * Math.sin(this.pulseTime * 3.2);
    }
  }

  getAvatarPosition(playerId: string): { x: number; z: number; heading: number } | null {
    const av = this.avatars.get(playerId);
    if (!av) return null;
    return { x: av.x, z: av.z, heading: av.heading };
  }

  private createAvatar(p: MpPlayerState): RemoteAvatar {
    const root = new THREE.Group();
    const bodyGroup = new THREE.Group();
    root.add(bodyGroup);

    // Soft ground shadow
    const shadow = new THREE.Mesh(
      this.shadowGeo,
      new THREE.MeshBasicMaterial({
        color: 0x141019,
        transparent: true,
        opacity: 0.26,
        depthWrite: false,
      }),
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.04;
    root.add(shadow);

    const coatMat = new THREE.MeshLambertMaterial({ color: 0x3b2c4a });
    const skinMat = new THREE.MeshLambertMaterial({ color: 0xe8bfa0 });
    const bootMat = new THREE.MeshLambertMaterial({ color: 0x1c1816 });
    const sashMat = new THREE.MeshLambertMaterial({ color: 0x6a1b9a });
    const hatMat = new THREE.MeshLambertMaterial({ color: 0x2f1f3e });

    // Legs
    const leftLeg = new THREE.Group();
    leftLeg.position.set(-0.11, 0.48, 0);
    const lLegMesh = new THREE.Mesh(this.legGeo, bootMat);
    lLegMesh.position.y = -0.24;
    leftLeg.add(lLegMesh);

    const rightLeg = new THREE.Group();
    rightLeg.position.set(0.11, 0.48, 0);
    const rLegMesh = new THREE.Mesh(this.legGeo, bootMat);
    rLegMesh.position.y = -0.24;
    rightLeg.add(rLegMesh);

    // Skirt / Coat lower + Torso
    const skirt = new THREE.Mesh(this.skirtGeo, coatMat);
    skirt.position.y = 0.62;

    const torso = new THREE.Mesh(this.torsoGeo, coatMat);
    torso.position.y = 1.06;

    // Campaign Sash
    const sashMesh = new THREE.Mesh(this.sashGeo, sashMat);
    sashMesh.position.set(0, 1.08, 0.03);
    sashMesh.rotation.z = -0.55;

    // Arms
    const leftArm = new THREE.Group();
    leftArm.position.set(-0.27, 1.24, 0);
    const lArmMesh = new THREE.Mesh(this.armGeo, coatMat);
    lArmMesh.position.y = -0.2;
    leftArm.add(lArmMesh);

    const rightArm = new THREE.Group();
    rightArm.position.set(0.27, 1.24, 0);
    const rArmMesh = new THREE.Mesh(this.armGeo, coatMat);
    rArmMesh.position.y = -0.2;
    rightArm.add(rArmMesh);

    // Head
    const head = new THREE.Mesh(this.headGeo, skinMat);
    head.position.y = 1.5;

    // Edwardian Campaigner Hat
    const hatMesh = new THREE.Mesh(this.hatGeo, hatMat);
    hatMesh.position.y = 1.66;

    // Victorian Bobby Helmet (shown when role === 'bobby')
    const bobbyHelmet = new THREE.Group();
    bobbyHelmet.position.y = 1.64;
    const bobbyMat = new THREE.MeshLambertMaterial({ color: 0x102042 });
    const brassMat = new THREE.MeshLambertMaterial({ color: 0xe0b23a });
    const dome = new THREE.Mesh(this.helmetDomeGeo, bobbyMat);
    dome.position.y = 0.14;
    const brim = new THREE.Mesh(this.helmetBrimGeo, bobbyMat);
    const badge = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.09, 0.04), brassMat);
    badge.position.set(0, 0.12, 0.18);
    bobbyHelmet.add(dome, brim, badge);
    bobbyHelmet.visible = false;

    // Carried Votes for Women Placard (Grand March)
    const placardGroup = new THREE.Group();
    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.025, 0.025, 1.45, 6),
      new THREE.MeshLambertMaterial({ color: 0x6b4b2a }),
    );
    pole.position.set(0, 0.45, 0.12);
    const board = new THREE.Mesh(
      new THREE.BoxGeometry(0.95, 0.48, 0.04),
      new THREE.MeshLambertMaterial({
        map: this.placardTex,
        color: 0xffffff,
      }),
    );
    board.position.set(0, 1.15, 0.12);
    placardGroup.add(pole, board);
    placardGroup.visible = false;
    rightArm.add(placardGroup);

    // Lightweight Bike Prop (shown when remote player rides a bicycle)
    const bikeProp = new THREE.Group();
    const frameMat = new THREE.MeshLambertMaterial({ color: 0x1b7a43 });
    const wheelMat = new THREE.MeshLambertMaterial({ color: 0x222024 });
    const bikeWheelGeo = new THREE.TorusGeometry(0.32, 0.04, 6, 12);
    const frontWheel = new THREE.Mesh(bikeWheelGeo, wheelMat);
    frontWheel.rotation.y = Math.PI / 2;
    frontWheel.position.set(0, 0.34, 0.6);
    const backWheel = new THREE.Mesh(bikeWheelGeo, wheelMat);
    backWheel.rotation.y = Math.PI / 2;
    backWheel.position.set(0, 0.34, -0.55);
    const bikeBar = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 1.15), frameMat);
    bikeBar.position.set(0, 0.56, 0.02);
    bikeProp.add(frontWheel, backWheel, bikeBar);
    bikeProp.visible = false;
    bodyGroup.add(bikeProp);

    // Lightweight Edwardian Motorcar Prop
    const carProp = new THREE.Group();
    const carBody = new THREE.Mesh(
      new THREE.BoxGeometry(1.45, 0.72, 2.7),
      new THREE.MeshLambertMaterial({ color: 0x6a1b9a }),
    );
    carBody.position.set(0, 0.52, 0);
    const carHood = new THREE.Mesh(
      new THREE.BoxGeometry(1.15, 0.42, 0.95),
      new THREE.MeshLambertMaterial({ color: 0xd99b26 }),
    );
    carHood.position.set(0, 0.72, 0.92);
    carProp.add(carBody, carHood);
    carProp.visible = false;
    bodyGroup.add(carProp);

    bodyGroup.add(leftLeg, rightLeg, skirt, torso, sashMesh, leftArm, rightArm, head, hatMesh, bobbyHelmet);

    // Floating Name Tag Sprite
    const nameTex = makeLabelTexture(p.name, p.role);
    const nameSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: nameTex, transparent: true, depthTest: false }),
    );
    nameSprite.position.set(0, 2.35, 0);
    nameSprite.scale.set(2.3, 0.58, 1);
    nameSprite.renderOrder = 20;
    root.add(nameSprite);

    // Floating Chant Speech Bubble Sprite
    const chantSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({ transparent: true, depthTest: false }),
    );
    chantSprite.position.set(0, 3.05, 0);
    chantSprite.scale.set(3.2, 0.68, 1);
    chantSprite.visible = false;
    chantSprite.renderOrder = 21;
    root.add(chantSprite);

    root.position.set(p.x, 0, p.z);

    const av: RemoteAvatar = {
      id: p.id,
      root,
      bodyGroup,
      leftLeg,
      rightLeg,
      leftArm,
      rightArm,
      coatMat,
      sashMat,
      hatMesh,
      hatMat,
      bobbyHelmet,
      sashMesh,
      placardGroup,
      bikeProp,
      carProp,
      nameSprite,
      chantSprite,
      x: p.x,
      z: p.z,
      targetX: p.x,
      targetZ: p.z,
      heading: p.heading,
      targetHeading: p.heading,
      speed: p.speed,
      walkPhase: 0,
      role: p.role,
      team: p.team,
      hasPressBag: false,
      name: p.name,
      outfitStyle: p.outfitStyle,
      sashColor: p.sashColor,
      vehicleKind: p.vehicleKind,
      chantText: '',
    };

    this.applyAvatarStyle(av);
    return av;
  }

  private applyAvatarStyle(av: RemoteAvatar): void {
    const isBobby = av.role === 'bobby';
    if (isBobby) {
      av.coatMat.color.setHex(0x132448);
      av.hatMesh.visible = false;
      av.bobbyHelmet.visible = true;
      av.sashMesh.visible = false;
    } else if (av.team === 'suffragist') {
      av.coatMat.color.setHex(0xb71c1c);
      av.hatMat.color.setHex(0x7f1313);
      av.sashMat.color.setHex(0x1b7a43);
      av.hatMesh.visible = true;
      av.bobbyHelmet.visible = false;
      av.sashMesh.visible = true;
    } else if (av.team === 'suffragette') {
      av.coatMat.color.setHex(0x6a1b9a);
      av.hatMat.color.setHex(0x4a126e);
      av.sashMat.color.setHex(0x1b7a43);
      av.hatMesh.visible = true;
      av.bobbyHelmet.visible = false;
      av.sashMesh.visible = true;
    } else {
      const palette = OUTFIT_COLORS[av.outfitStyle] ?? OUTFIT_COLORS.coat_hat;
      av.coatMat.color.setHex(palette.coat);
      av.hatMat.color.setHex(palette.hat);
      av.sashMat.color.setHex(SASH_COLORS[av.sashColor] ?? 0x6a1b9a);
      av.hatMesh.visible = true;
      av.bobbyHelmet.visible = false;
      av.sashMesh.visible = true;
    }

    const nameMat = av.nameSprite.material as THREE.SpriteMaterial;
    if (nameMat.map) nameMat.map.dispose();
    nameMat.map = makeLabelTexture(av.name, av.role, av.team, av.hasPressBag);
    nameMat.needsUpdate = true;
  }

  private createBeaconMesh(): ObjectiveBeaconMesh {
    const group = new THREE.Group();
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xe6a823,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.72,
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.85, 1.0, 32), ringMat);
    ring.rotation.x = -Math.PI / 2;

    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xe6a823,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 2.2, 34, 16, 1, true), beamMat);
    beam.position.y = 17;

    group.add(ring, beam);
    return { group, ring, beam, ringMat, beamMat };
  }

  private disposeAvatar(av: RemoteAvatar): void {
    this.parentGroup.remove(av.root);
    const nMat = av.nameSprite.material as THREE.SpriteMaterial;
    if (nMat.map) nMat.map.dispose();
    nMat.dispose();
    const cMat = av.chantSprite.material as THREE.SpriteMaterial;
    if (cMat.map) cMat.map.dispose();
    cMat.dispose();
    av.coatMat.dispose();
    av.sashMat.dispose();
    av.hatMat.dispose();
  }
}
