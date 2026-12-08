import * as THREE from 'three';
import type { Vec2, Vec3 } from '../types/game';

const PARTICLE_CAPACITY = 120;
const MAX_CHALK_DECALS = 24;

type ParticleKind = 'shard' | 'leaflet' | 'sparkle' | 'smoke';

interface ParticleSlot {
  active: boolean;
  kind: ParticleKind;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  vrx: number;
  vry: number;
  vrz: number;
  sx: number;
  sy: number;
  sz: number;
  age: number;
  maxAge: number;
}

const LEAFLET_COLORS = [0x6a1b9a, 0xfaf8f2, 0x1b7a43] as const;
const SHARD_COLORS = [0xbfe9ff, 0xe8f7ff, 0x8bc9e8, 0xffffff] as const;
const SPARKLE_COLORS = [0xf4c44e, 0xa855f7, 0x22c55e, 0xfef3c7] as const;
const SMOKE_COLOR = 0xd8d2c8;

export class ParticleSystem {
  readonly root: THREE.Group;

  private readonly particleMesh: THREE.InstancedMesh;
  private readonly chalkMesh: THREE.InstancedMesh;
  private readonly particles: ParticleSlot[] = [];
  private cursor = 0;
  private chalkCount = 0;
  private chalkCursor = 0;
  private smokeTimer = 0;
  private chimneyCursor = 0;

  // Reusable scratch objects (zero per-frame allocations)
  private readonly dummy = new THREE.Object3D();
  private readonly zeroMatrix = new THREE.Matrix4().makeScale(0, 0, 0);
  private readonly scratchColor = new THREE.Color();

  constructor(chalkTexture: THREE.Texture) {
    this.root = new THREE.Group();
    this.root.name = 'edwardian_particles_root';

    const geo = new THREE.BoxGeometry(1, 1, 1);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
    });
    this.particleMesh = new THREE.InstancedMesh(geo, mat, PARTICLE_CAPACITY);
    this.particleMesh.name = 'edwardian_particles_inst';
    this.particleMesh.frustumCulled = false;

    for (let i = 0; i < PARTICLE_CAPACITY; i += 1) {
      this.particles.push({
        active: false,
        kind: 'sparkle',
        x: 0,
        y: -10,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        rx: 0,
        ry: 0,
        rz: 0,
        vrx: 0,
        vry: 0,
        vrz: 0,
        sx: 0,
        sy: 0,
        sz: 0,
        age: 0,
        maxAge: 1,
      });
      this.particleMesh.setMatrixAt(i, this.zeroMatrix);
      this.scratchColor.setHex(0xffffff);
      this.particleMesh.setColorAt(i, this.scratchColor);
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;
    if (this.particleMesh.instanceColor) {
      this.particleMesh.instanceColor.needsUpdate = true;
    }
    this.root.add(this.particleMesh);

    // Persistent pavement chalk slogan decals ("VOTES FOR WOMEN!")
    const chalkGeo = new THREE.PlaneGeometry(3.4, 1.25);
    chalkGeo.rotateX(-Math.PI / 2);
    const chalkMat = new THREE.MeshBasicMaterial({
      map: chalkTexture,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    this.chalkMesh = new THREE.InstancedMesh(chalkGeo, chalkMat, MAX_CHALK_DECALS);
    this.chalkMesh.name = 'pavement_chalk_decals';
    this.chalkMesh.frustumCulled = false;
    this.chalkMesh.visible = false;
    for (let i = 0; i < MAX_CHALK_DECALS; i += 1) {
      this.chalkMesh.setMatrixAt(i, this.zeroMatrix);
    }
    this.chalkMesh.instanceMatrix.needsUpdate = true;
    this.root.add(this.chalkMesh);
  }

  private allocSlot(): { slot: ParticleSlot; idx: number } {
    const idx = this.cursor;
    this.cursor = (this.cursor + 1) % PARTICLE_CAPACITY;
    return { slot: this.particles[idx], idx };
  }

  spawnGlassShatter(origin: Vec3): void {
    const count = 42;
    for (let i = 0; i < count; i += 1) {
      const { slot, idx } = this.allocSlot();
      const angle = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.5;
      const horiz = 1.6 + Math.random() * 5.2;
      slot.active = true;
      slot.kind = 'shard';
      slot.x = origin.x + (Math.random() - 0.5) * 1.4;
      slot.y = origin.y + (Math.random() - 0.5) * 1.1;
      slot.z = origin.z + (Math.random() - 0.5) * 0.6;
      slot.vx = Math.cos(angle) * horiz;
      slot.vy = 1.5 + Math.random() * 4.5;
      slot.vz = Math.sin(angle) * horiz;
      slot.rx = Math.random() * Math.PI;
      slot.ry = Math.random() * Math.PI;
      slot.rz = Math.random() * Math.PI;
      slot.vrx = (Math.random() - 0.5) * 14;
      slot.vry = (Math.random() - 0.5) * 14;
      slot.vrz = (Math.random() - 0.5) * 14;
      slot.sx = 0.14 + Math.random() * 0.24;
      slot.sy = 0.16 + Math.random() * 0.26;
      slot.sz = 0.04;
      slot.age = 0;
      slot.maxAge = 1.6 + Math.random() * 0.8;

      this.scratchColor.setHex(SHARD_COLORS[i % SHARD_COLORS.length]);
      this.particleMesh.setColorAt(idx, this.scratchColor);
    }
    if (this.particleMesh.instanceColor) {
      this.particleMesh.instanceColor.needsUpdate = true;
    }
  }

  spawnLeafletBurst(origin: Vec3, forwardHeading = 0): void {
    const count = 20;
    const fx = Math.sin(forwardHeading);
    const fz = Math.cos(forwardHeading);
    for (let i = 0; i < count; i += 1) {
      const { slot, idx } = this.allocSlot();
      const spreadAngle = Math.random() * Math.PI * 2;
      const spreadSpeed = 1.0 + Math.random() * 2.8;
      slot.active = true;
      slot.kind = 'leaflet';
      slot.x = origin.x + (Math.random() - 0.5) * 0.6;
      slot.y = origin.y + Math.random() * 0.4;
      slot.z = origin.z + (Math.random() - 0.5) * 0.6;
      slot.vx = fx * 2.2 + Math.cos(spreadAngle) * spreadSpeed;
      slot.vy = 1.8 + Math.random() * 2.2;
      slot.vz = fz * 2.2 + Math.sin(spreadAngle) * spreadSpeed;
      slot.rx = Math.random() * Math.PI;
      slot.ry = Math.random() * Math.PI;
      slot.rz = Math.random() * Math.PI;
      slot.vrx = (Math.random() - 0.5) * 7;
      slot.vry = (Math.random() - 0.5) * 6;
      slot.vrz = (Math.random() - 0.5) * 7;
      slot.sx = 0.34;
      slot.sy = 0.025;
      slot.sz = 0.24;
      slot.age = 0;
      slot.maxAge = 2.6 + Math.random() * 1.1;

      this.scratchColor.setHex(LEAFLET_COLORS[i % LEAFLET_COLORS.length]);
      this.particleMesh.setColorAt(idx, this.scratchColor);
    }
    if (this.particleMesh.instanceColor) {
      this.particleMesh.instanceColor.needsUpdate = true;
    }
  }

  spawnCheerSparkles(origin: Vec3): void {
    const count = 14;
    for (let i = 0; i < count; i += 1) {
      const { slot, idx } = this.allocSlot();
      const angle = (i / count) * Math.PI * 2;
      slot.active = true;
      slot.kind = 'sparkle';
      slot.x = origin.x + Math.cos(angle) * 0.4;
      slot.y = origin.y + 0.5;
      slot.z = origin.z + Math.sin(angle) * 0.4;
      slot.vx = Math.cos(angle) * (1.2 + Math.random() * 1.8);
      slot.vy = 2.5 + Math.random() * 2.4;
      slot.vz = Math.sin(angle) * (1.2 + Math.random() * 1.8);
      slot.rx = 0;
      slot.ry = 0;
      slot.rz = 0;
      slot.vrx = 4;
      slot.vry = 5;
      slot.vrz = 4;
      slot.sx = 0.16;
      slot.sy = 0.16;
      slot.sz = 0.16;
      slot.age = 0;
      slot.maxAge = 0.9 + Math.random() * 0.45;

      this.scratchColor.setHex(SPARKLE_COLORS[i % SPARKLE_COLORS.length]);
      this.particleMesh.setColorAt(idx, this.scratchColor);
    }
    if (this.particleMesh.instanceColor) {
      this.particleMesh.instanceColor.needsUpdate = true;
    }
  }

  addChalkSlogan(pos: Vec2, heading: number): number {
    const idx = this.chalkCursor;
    this.chalkCursor = (this.chalkCursor + 1) % MAX_CHALK_DECALS;
    this.chalkCount = Math.min(MAX_CHALK_DECALS, this.chalkCount + 1);

    this.dummy.position.set(pos.x, 0.115, pos.z);
    this.dummy.rotation.set(0, heading, 0);
    this.dummy.scale.set(1, 1, 1);
    this.dummy.updateMatrix();
    this.chalkMesh.setMatrixAt(idx, this.dummy.matrix);
    this.chalkMesh.instanceMatrix.needsUpdate = true;
    this.chalkMesh.visible = true;
    return this.chalkCount;
  }

  clearChalk(): void {
    this.chalkCount = 0;
    this.chalkCursor = 0;
    this.chalkMesh.visible = false;
    for (let i = 0; i < MAX_CHALK_DECALS; i += 1) {
      this.chalkMesh.setMatrixAt(i, this.zeroMatrix);
    }
    this.chalkMesh.instanceMatrix.needsUpdate = true;
  }

  update(dt: number, chimneyTops: readonly Vec3[]): void {
    const safeDt = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.05) : 0;
    if (safeDt <= 0) return;

    // Gentle rooftop Edwardian chimney smoke wisps
    if (chimneyTops.length > 0) {
      this.smokeTimer += safeDt;
      if (this.smokeTimer >= 0.55) {
        this.smokeTimer = 0;
        const c = chimneyTops[this.chimneyCursor % chimneyTops.length];
        this.chimneyCursor += 1;
        const { slot, idx } = this.allocSlot();
        slot.active = true;
        slot.kind = 'smoke';
        slot.x = c.x + (Math.random() - 0.5) * 0.25;
        slot.y = c.y;
        slot.z = c.z + (Math.random() - 0.5) * 0.25;
        slot.vx = 0.65 + Math.random() * 0.35;
        slot.vy = 1.25 + Math.random() * 0.45;
        slot.vz = 0.25 + (Math.random() - 0.5) * 0.25;
        slot.rx = Math.random() * Math.PI;
        slot.ry = Math.random() * Math.PI;
        slot.rz = 0;
        slot.vrx = 0.3;
        slot.vry = 0.4;
        slot.vrz = 0;
        slot.sx = 0.55;
        slot.sy = 0.55;
        slot.sz = 0.55;
        slot.age = 0;
        slot.maxAge = 3.6;

        this.scratchColor.setHex(SMOKE_COLOR);
        this.particleMesh.setColorAt(idx, this.scratchColor);
        if (this.particleMesh.instanceColor) {
          this.particleMesh.instanceColor.needsUpdate = true;
        }
      }
    }

    let anyDirty = false;
    const dummy = this.dummy;

    for (let i = 0; i < PARTICLE_CAPACITY; i += 1) {
      const p = this.particles[i];
      if (!p.active) continue;

      p.age += safeDt;
      if (p.age >= p.maxAge) {
        p.active = false;
        this.particleMesh.setMatrixAt(i, this.zeroMatrix);
        anyDirty = true;
        continue;
      }

      const lifeT = p.age / p.maxAge;
      if (p.kind === 'shard') {
        p.vy -= 14.5 * safeDt;
        p.x += p.vx * safeDt;
        p.y += p.vy * safeDt;
        p.z += p.vz * safeDt;
        if (p.y < 0.08) {
          p.y = 0.08;
          p.vy = Math.abs(p.vy) * 0.28;
          p.vx *= 0.62;
          p.vz *= 0.62;
        }
      } else if (p.kind === 'leaflet') {
        // Gentle fluttering paper descent
        p.vy = Math.max(-1.45, p.vy - 3.6 * safeDt);
        p.vx *= Math.max(0, 1 - 1.4 * safeDt);
        p.vz *= Math.max(0, 1 - 1.4 * safeDt);
        const flutter = Math.sin(p.age * 7.5 + i) * 0.9;
        p.x += (p.vx + flutter) * safeDt;
        p.y += p.vy * safeDt;
        p.z += (p.vz + Math.cos(p.age * 6.2 + i) * 0.65) * safeDt;
        if (p.y < 0.12) {
          p.y = 0.12;
          p.vy = 0;
          p.vx *= 0.5;
          p.vz *= 0.5;
          p.vrx *= 0.2;
          p.vry *= 0.2;
          p.vrz *= 0.2;
        }
      } else if (p.kind === 'sparkle') {
        p.vy -= 5.8 * safeDt;
        p.x += p.vx * safeDt;
        p.y += p.vy * safeDt;
        p.z += p.vz * safeDt;
      } else {
        // Chimney smoke rising & expanding gently before fading down
        p.x += p.vx * safeDt;
        p.y += p.vy * safeDt;
        p.z += p.vz * safeDt;
      }

      p.rx += p.vrx * safeDt;
      p.ry += p.vry * safeDt;
      p.rz += p.vrz * safeDt;

      let scaleMult = 1;
      if (p.kind === 'smoke') {
        scaleMult = lifeT < 0.65 ? 0.65 + lifeT * 1.45 : Math.max(0.01, (1 - lifeT) / 0.35 * 1.6);
      } else if (lifeT > 0.72) {
        scaleMult = Math.max(0.01, (1 - lifeT) / 0.28);
      }

      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(p.rx, p.ry, p.rz);
      dummy.scale.set(p.sx * scaleMult, p.sy * scaleMult, p.sz * scaleMult);
      dummy.updateMatrix();
      this.particleMesh.setMatrixAt(i, dummy.matrix);
      anyDirty = true;
    }

    if (anyDirty) {
      this.particleMesh.instanceMatrix.needsUpdate = true;
    }
  }

  dispose(): void {
    this.particleMesh.geometry.dispose();
    (this.particleMesh.material as THREE.Material).dispose();
    this.chalkMesh.geometry.dispose();
    (this.chalkMesh.material as THREE.Material).dispose();
  }
}
