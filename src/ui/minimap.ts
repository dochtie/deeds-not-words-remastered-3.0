import type { MinimapFrameData } from '../types/game';
import type { CityLayout } from '../world/cityData';
import { WORLD_HALF_SIZE } from '../world/cityData';

export type { MinimapFrameData, MinimapNpcBlip, VehicleSnapshot } from '../types/game';

const RADAR_VIEW_METRES = 165;
const DEFAULT_CANVAS_SIZE = 168;

const WAYPOINT_COLORS: Readonly<Record<'green' | 'purple' | 'gold', string>> = {
  green: '#1B7A43',
  purple: '#8E24AA',
  gold: '#E6A823',
};

const WAYPOINT_GLOW: Readonly<Record<'green' | 'purple' | 'gold', string>> = {
  green: 'rgba(27, 122, 67, 0.38)',
  purple: 'rgba(142, 36, 170, 0.42)',
  gold: 'rgba(230, 168, 35, 0.45)',
};

/**
 * Live rotating 2D <canvas> GTA-style Edwardian radar.
 * Heading-up projection matching cityData.ts (heading = atan2(dx, dz), +X East, -Z North).
 */
export class MinimapRenderer {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D | null;
  private readonly layout: CityLayout;
  private readonly staticMapCanvas: HTMLCanvasElement | null;
  private cssWidth = 0;
  private cssHeight = 0;
  private dpr = 1;
  private pulseTime = 0;

  constructor(canvas: HTMLCanvasElement, layout: CityLayout) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.layout = layout;
    this.staticMapCanvas = this.buildStaticMapCache();
    this.syncDimensions();
  }

  private buildStaticMapCache(): HTMLCanvasElement | null {
    if (typeof document === 'undefined') return null;
    const size = 600; // 1 px per metre across the 600m × 600m city
    const off = document.createElement('canvas');
    off.width = size;
    off.height = size;
    const octx = off.getContext('2d');
    if (!octx) return null;

    octx.save();
    octx.translate(WORLD_HALF_SIZE, WORLD_HALF_SIZE);

    // Outer city boundary backdrop
    octx.fillStyle = '#d5c7a7';
    octx.fillRect(-WORLD_HALF_SIZE, -WORLD_HALF_SIZE, WORLD_HALF_SIZE * 2, WORLD_HALF_SIZE * 2);

    // 1. Six coloured Edwardian districts
    for (let i = 0; i < this.layout.districts.length; i += 1) {
      const d = this.layout.districts[i];
      octx.fillStyle = d.mapColor;
      octx.globalAlpha = 0.28;
      octx.fillRect(d.minX, d.minZ, d.maxX - d.minX, d.maxZ - d.minZ);
    }
    octx.globalAlpha = 1;

    // Subtle district boundary hairline
    octx.strokeStyle = 'rgba(20, 16, 25, 0.24)';
    octx.lineWidth = 3;
    octx.strokeRect(-WORLD_HALF_SIZE, -WORLD_HALF_SIZE, WORLD_HALF_SIZE * 2, WORLD_HALF_SIZE * 2);

    // 2. Road corridors & alleys
    for (let i = 0; i < this.layout.roads.length; i += 1) {
      const road = this.layout.roads[i];
      octx.fillStyle = road.isAlley ? '#78716a' : '#4a4648';
      if (road.axis === 'x') {
        octx.fillRect(road.from, road.center - road.width * 0.5, road.to - road.from, road.width);
      } else {
        octx.fillRect(road.center - road.width * 0.5, road.from, road.width, road.to - road.from);
      }
    }

    // 3. Tram loop rails
    if (this.layout.tramLoopPoints.length > 2) {
      octx.beginPath();
      const pts = this.layout.tramLoopPoints;
      octx.moveTo(pts[0].x, pts[0].z);
      for (let i = 1; i < pts.length; i += 1) {
        octx.lineTo(pts[i].x, pts[i].z);
      }
      octx.closePath();
      octx.strokeStyle = '#d99b26';
      octx.lineWidth = 2.6;
      octx.setLineDash([6, 4]);
      octx.stroke();
      octx.setLineDash([]);
    }

    // 4. Buildings & Landmarks
    for (let i = 0; i < this.layout.buildings.length; i += 1) {
      const b = this.layout.buildings[i];
      const bw = b.maxX - b.minX;
      const bz = b.maxZ - b.minZ;
      if (b.style === 'landmark') {
        octx.fillStyle = '#c89b44';
        octx.fillRect(b.minX, b.minZ, bw, bz);
        octx.strokeStyle = '#141019';
        octx.lineWidth = 2.5;
        octx.strokeRect(b.minX, b.minZ, bw, bz);
      } else if (b.style === 'red_brick') {
        octx.fillStyle = '#9c5a4c';
        octx.fillRect(b.minX, b.minZ, bw, bz);
      } else if (b.style === 'shopfront') {
        octx.fillStyle = '#8b7968';
        octx.fillRect(b.minX, b.minZ, bw, bz);
      } else {
        octx.fillStyle = '#a5957e';
        octx.fillRect(b.minX, b.minZ, bw, bz);
      }
    }

    octx.restore();
    return off;
  }

  private syncDimensions(): void {
    const targetW = Math.max(96, Math.round(this.canvas.clientWidth || DEFAULT_CANVAS_SIZE));
    const targetH = Math.max(96, Math.round(this.canvas.clientHeight || DEFAULT_CANVAS_SIZE));
    const rawDpr = typeof window !== 'undefined' && Number.isFinite(window.devicePixelRatio)
      ? window.devicePixelRatio
      : 1;
    const targetDpr = Math.min(Math.max(rawDpr, 1), 2);

    if (
      targetW === this.cssWidth &&
      targetH === this.cssHeight &&
      targetDpr === this.dpr
    ) {
      return;
    }

    this.cssWidth = targetW;
    this.cssHeight = targetH;
    this.dpr = targetDpr;

    const backingW = Math.round(targetW * targetDpr);
    const backingH = Math.round(targetH * targetDpr);
    if (this.canvas.width !== backingW) {
      this.canvas.width = backingW;
    }
    if (this.canvas.height !== backingH) {
      this.canvas.height = backingH;
    }
  }

  render(data: MinimapFrameData): void {
    const ctx = this.ctx;
    if (!ctx) return;

    this.syncDimensions();
    this.pulseTime += 0.08;

    const w = this.cssWidth;
    const h = this.cssHeight;
    const cx = w * 0.5;
    const cy = h * 0.5;
    const radius = Math.min(cx, cy) - 4;
    const scale = radius / RADAR_VIEW_METRES;

    const px = Number.isFinite(data.playerX) ? data.playerX : 0;
    const pz = Number.isFinite(data.playerZ) ? data.playerZ : 0;
    const heading = Number.isFinite(data.playerHeading) ? data.playerHeading : Math.PI;
    const rotAngle = heading + Math.PI;

    ctx.save();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    // Circular radar clip
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.clip();

    // Edwardian map parchment base
    ctx.fillStyle = '#e7ddc6';
    ctx.fillRect(0, 0, w, h);

    // World-space rotated layer (player at center, heading straight up)
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rotAngle);
    ctx.scale(scale, scale);
    ctx.translate(-px, -pz);

    // 1–4. Cached static Edwardian city layer (districts, roads, tram rails, buildings)
    if (this.staticMapCanvas) {
      ctx.drawImage(
        this.staticMapCanvas,
        -WORLD_HALF_SIZE,
        -WORLD_HALF_SIZE,
        WORLD_HALF_SIZE * 2,
        WORLD_HALF_SIZE * 2,
      );
    }

    // 5. Safe Houses (Emerald shield badges)
    const invScale = 1 / scale;
    for (let i = 0; i < this.layout.safeHouses.length; i += 1) {
      const sh = this.layout.safeHouses[i];
      ctx.save();
      ctx.translate(sh.entryPos.x, sh.entryPos.z);
      ctx.rotate(-rotAngle);
      const r = 5.5 * invScale;
      ctx.fillStyle = '#1B7A43';
      ctx.strokeStyle = '#FAF8F2';
      ctx.lineWidth = 1.5 * invScale;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Tiny house roof icon inside
      ctx.fillStyle = '#FAF8F2';
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.52);
      ctx.lineTo(r * 0.52, r * 0.05);
      ctx.lineTo(r * 0.34, r * 0.05);
      ctx.lineTo(r * 0.34, r * 0.52);
      ctx.lineTo(-r * 0.34, r * 0.52);
      ctx.lineTo(-r * 0.34, r * 0.05);
      ctx.lineTo(-r * 0.52, r * 0.05);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // 6. Uncollected golden History Postcards
    const glint = 0.78 + 0.22 * Math.sin(this.pulseTime * 2.2);
    for (let i = 0; i < data.uncollectedPostcards.length; i += 1) {
      const card = data.uncollectedPostcards[i];
      const dx = card.position.x - px;
      const dz = card.position.z - pz;
      if (dx * dx + dz * dz > (RADAR_VIEW_METRES + 16) * (RADAR_VIEW_METRES + 16)) {
        continue;
      }
      ctx.save();
      ctx.translate(card.position.x, card.position.z);
      ctx.rotate(-rotAngle);
      const s = 4.2 * glint * invScale;
      ctx.fillStyle = '#f5c23b';
      ctx.strokeStyle = '#141019';
      ctx.lineWidth = 1.2 * invScale;
      ctx.beginPath();
      ctx.moveTo(0, -s);
      ctx.lineTo(s, 0);
      ctx.lineTo(0, s);
      ctx.lineTo(-s, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // 7. Vehicles
    for (let i = 0; i < data.vehicles.length; i += 1) {
      const v = data.vehicles[i];
      if (v.occupied) continue;
      ctx.save();
      ctx.translate(v.x, v.z);
      if (v.kind === 'tram') {
        ctx.rotate(-v.heading);
        ctx.fillStyle = '#b72b2b';
        ctx.strokeStyle = '#FAF8F2';
        ctx.lineWidth = 1.1 * invScale;
        ctx.fillRect(-2.8 * invScale, -5.2 * invScale, 5.6 * invScale, 10.4 * invScale);
        ctx.strokeRect(-2.8 * invScale, -5.2 * invScale, 5.6 * invScale, 10.4 * invScale);
      } else {
        ctx.fillStyle =
          v.kind === 'motorcar'
            ? '#6A1B9A'
            : v.kind === 'delivery_van'
              ? '#c77d1a'
              : '#1e817d';
        ctx.strokeStyle = '#FAF8F2';
        ctx.lineWidth = 1.0 * invScale;
        ctx.beginPath();
        ctx.arc(0, 0, (v.kind === 'bicycle' ? 2.8 : 3.6) * invScale, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }

    // 8. NPCs (Bobbies, Inspector MacLeod, Black Maria, Marchers)
    const alertFlash = Math.sin(this.pulseTime * 4.5) > 0;
    for (let i = 0; i < data.npcs.length; i += 1) {
      const npc = data.npcs[i];
      ctx.save();
      ctx.translate(npc.x, npc.z);
      if (npc.kind === 'marcher') {
        ctx.fillStyle = '#6A1B9A';
        ctx.strokeStyle = '#FAF8F2';
        ctx.lineWidth = 0.8 * invScale;
        ctx.beginPath();
        ctx.arc(0, 0, 2.3 * invScale, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else if (npc.kind === 'black_maria') {
        ctx.fillStyle = alertFlash ? '#d32f2f' : '#1b2c4e';
        ctx.strokeStyle = '#FAF8F2';
        ctx.lineWidth = 1.2 * invScale;
        ctx.fillRect(-3.8 * invScale, -3.8 * invScale, 7.6 * invScale, 7.6 * invScale);
        ctx.strokeRect(-3.8 * invScale, -3.8 * invScale, 7.6 * invScale, 7.6 * invScale);
      } else if (npc.kind === 'macleod') {
        ctx.fillStyle = npc.alerted && alertFlash ? '#d32f2f' : '#16284c';
        ctx.strokeStyle = '#f5c23b';
        ctx.lineWidth = 1.6 * invScale;
        ctx.beginPath();
        ctx.arc(0, 0, 4.4 * invScale, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else {
        // Bobby
        ctx.fillStyle = npc.alerted ? (alertFlash ? '#d32f2f' : '#1b3564') : '#234073';
        ctx.strokeStyle = npc.alerted ? '#FAF8F2' : '#d5d9e2';
        ctx.lineWidth = 1.1 * invScale;
        ctx.beginPath();
        ctx.arc(0, 0, (npc.alerted ? 3.6 : 2.9) * invScale, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }

    // 8b. Multiplayer Objective Beacons (Grand March / District Blitz)
    if (data.mpObjectives && data.mpObjectives.length > 0) {
      const mpPulse = 1 + 0.18 * Math.sin(this.pulseTime * 3.2);
      for (let i = 0; i < data.mpObjectives.length; i += 1) {
        const obj = data.mpObjectives[i];
        ctx.save();
        ctx.translate(obj.x, obj.z);
        ctx.fillStyle = WAYPOINT_GLOW[obj.color];
        ctx.beginPath();
        ctx.arc(0, 0, 7.5 * mpPulse * invScale, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = WAYPOINT_COLORS[obj.color];
        ctx.strokeStyle = '#FAF8F2';
        ctx.lineWidth = 1.4 * invScale;
        ctx.beginPath();
        ctx.arc(0, 0, 4.2 * invScale, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }

    // 8c. Multiplayer Remote Classmates (purple/green dots or flashing Bobby dots)
    if (data.remotePlayers && data.remotePlayers.length > 0) {
      for (let i = 0; i < data.remotePlayers.length; i += 1) {
        const rp = data.remotePlayers[i];
        ctx.save();
        ctx.translate(rp.x, rp.z);
        ctx.fillStyle = rp.isBobby
          ? alertFlash
            ? '#e53935'
            : '#122954'
          : '#8E24AA';
        ctx.strokeStyle = rp.isBobby ? '#ffeb3b' : '#FAF8F2';
        ctx.lineWidth = 1.5 * invScale;
        ctx.beginPath();
        ctx.arc(0, 0, (rp.isBobby ? 4.4 : 3.8) * invScale, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }

    ctx.restore(); // End world-space transform

    // 9. GPS Waypoint (in screen-space relative to center, with edge chevron if off-radar)
    if (data.waypoint) {
      const dx = data.waypoint.x - px;
      const dz = data.waypoint.z - pz;
      const cosR = Math.cos(rotAngle);
      const sinR = Math.sin(rotAngle);
      const sx = (dx * cosR - dz * sinR) * scale;
      const sy = (dx * sinR + dz * cosR) * scale;
      const distPx = Math.hypot(sx, sy);
      const pinColor = WAYPOINT_COLORS[data.waypoint.color];
      const glowColor = WAYPOINT_GLOW[data.waypoint.color];
      const maxPinR = radius - 11;

      if (distPx <= maxPinR) {
        const pulse = 7 + 3 * Math.sin(this.pulseTime * 2.5);
        ctx.fillStyle = glowColor;
        ctx.beginPath();
        ctx.arc(cx + sx, cy + sy, pulse, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = pinColor;
        ctx.strokeStyle = '#FAF8F2';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(cx + sx, cy + sy, 5.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else if (distPx > 0.001) {
        const angle = Math.atan2(sy, sx);
        const edgeX = cx + Math.cos(angle) * (radius - 9);
        const edgeY = cy + Math.sin(angle) * (radius - 9);
        ctx.save();
        ctx.translate(edgeX, edgeY);
        ctx.rotate(angle);
        ctx.fillStyle = pinColor;
        ctx.strokeStyle = '#141019';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(7, 0);
        ctx.lineTo(-5, -5.5);
        ctx.lineTo(-2.5, 0);
        ctx.lineTo(-5, 5.5);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }

    // 9b. Live Street Event Indicator (screen-space sonar starburst on-radar OR glowing teal directional chevron on rim!)
    if (data.streetEvent) {
      const dx = data.streetEvent.x - px;
      const dz = data.streetEvent.z - pz;
      const cosR = Math.cos(rotAngle);
      const sinR = Math.sin(rotAngle);
      const sx = (dx * cosR - dz * sinR) * scale;
      const sy = (dx * sinR + dz * cosR) * scale;
      const distPx = Math.hypot(sx, sy);
      const maxPinR = radius - 12;
      const sonarPhase = (this.pulseTime * 0.55) % 1; // 0..1 expanding wave

      if (distPx <= maxPinR) {
        const ex = cx + sx;
        const ey = cy + sy;

        // Expanding teal sonar ring so eyes catch live events immediately
        ctx.strokeStyle = `rgba(20, 184, 166, ${(1 - sonarPhase) * 0.9})`;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(ex, ey, 6 + sonarPhase * 15, 0, Math.PI * 2);
        ctx.stroke();

        // Soft glowing teal halo
        ctx.fillStyle = 'rgba(20, 184, 166, 0.34)';
        ctx.beginPath();
        ctx.arc(ex, ey, 9.5, 0, Math.PI * 2);
        ctx.fill();

        // Vivid 8-point teal starburst badge
        const starScale = 1 + 0.14 * Math.sin(this.pulseTime * 3.8);
        const rOuter = 7.4 * starScale;
        const rInner = 3.8 * starScale;
        ctx.save();
        ctx.translate(ex, ey);
        ctx.fillStyle = '#14b8a6';
        ctx.strokeStyle = '#141019';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        for (let k = 0; k < 8; k += 1) {
          const a = (k * Math.PI) / 4;
          const r = k % 2 === 0 ? rOuter : rInner;
          const pxStar = Math.cos(a) * r;
          const pyStar = Math.sin(a) * r;
          if (k === 0) ctx.moveTo(pxStar, pyStar);
          else ctx.lineTo(pxStar, pyStar);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Crisp white center exclamation pip
        ctx.fillStyle = '#FAF8F2';
        ctx.beginPath();
        ctx.arc(0, 0, 2.0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else if (distPx > 0.001) {
        // Off-radar: clamp glowing teal directional arrow right onto the radar rim!
        const angle = Math.atan2(sy, sx);
        const edgeX = cx + Math.cos(angle) * (radius - 10);
        const edgeY = cy + Math.sin(angle) * (radius - 10);

        // Pulsing sonar ring at the edge pointer
        ctx.strokeStyle = `rgba(20, 184, 166, ${(1 - sonarPhase) * 0.95})`;
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.arc(edgeX, edgeY, 6 + sonarPhase * 11, 0, Math.PI * 2);
        ctx.stroke();

        ctx.save();
        ctx.translate(edgeX, edgeY);
        ctx.rotate(angle);
        ctx.fillStyle = '#14b8a6';
        ctx.strokeStyle = '#141019';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(8.5, 0);
        ctx.lineTo(-5.5, -6.2);
        ctx.lineTo(-2.5, 0);
        ctx.lineTo(-5.5, 6.2);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }

    // 10. Center Player Directional Arrow (always pointing up)
    ctx.save();
    ctx.translate(cx, cy);
    ctx.fillStyle = '#FAF8F2';
    ctx.strokeStyle = '#141019';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -8.5);
    ctx.lineTo(6.5, 6.5);
    ctx.lineTo(0, 3.2);
    ctx.lineTo(-6.5, 6.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    ctx.restore(); // End circular radar clip

    // 11. Ornate Brass & Ink Radar Bezel
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.strokeStyle = '#141019';
    ctx.lineWidth = 4;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, cy, radius - 2, 0, Math.PI * 2);
    ctx.strokeStyle = '#D99B26';
    ctx.lineWidth = 1.8;
    ctx.stroke();

    // 12. Rotating True-North ('N') Compass Pip on Rim
    // World North is (0, -1). Under rotAngle = heading + PI:
    // nx = -(-1)*sin(rotAngle) = sin(rotAngle), ny = (-1)*cos(rotAngle) = -cos(rotAngle)
    const northAngle = Math.atan2(-Math.cos(rotAngle), Math.sin(rotAngle));
    const nx = cx + Math.cos(northAngle) * (radius - 1);
    const ny = cy + Math.sin(northAngle) * (radius - 1);

    ctx.save();
    ctx.translate(nx, ny);
    ctx.fillStyle = '#141019';
    ctx.strokeStyle = '#D99B26';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(0, 0, 8.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#FAF8F2';
    ctx.font = 'bold 10px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('N', 0, 0.5);
    ctx.restore();

    ctx.restore();
  }
}
