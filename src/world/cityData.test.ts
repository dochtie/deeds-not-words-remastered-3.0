import { describe, expect, it } from 'vitest';
import type { DistrictId, LandmarkId } from '../types/game';
import {
  CITY_LAYOUT,
  WORLD_HALF_SIZE,
  WORLD_PLAYABLE_LIMIT,
  findNearestSafePoint,
  getDistrictAt,
  isPointInSolidBuilding,
  resolveCircleAABB,
  resolveCircleAgainstAABBs,
  sampleClosedSpline,
  type AABB2D,
} from './cityData';

function wrapAngleDiff(a: number, b: number): number {
  let diff = a - b;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return Math.abs(diff);
}

describe('cityData — Districts, Roads, Buildings & Spatial Invariants', () => {
  it('partitions [-300, +300] x [-300, +300] into 6 non-overlapping districts totaling 360,000 m²', () => {
    expect(CITY_LAYOUT.districts).toHaveLength(6);

    let totalArea = 0;
    for (const d of CITY_LAYOUT.districts) {
      expect(d.minX).toBeGreaterThanOrEqual(-WORLD_HALF_SIZE);
      expect(d.maxX).toBeLessThanOrEqual(WORLD_HALF_SIZE);
      expect(d.minZ).toBeGreaterThanOrEqual(-WORLD_HALF_SIZE);
      expect(d.maxZ).toBeLessThanOrEqual(WORLD_HALF_SIZE);
      expect(d.maxX).toBeGreaterThan(d.minX);
      expect(d.maxZ).toBeGreaterThan(d.minZ);
      totalArea += (d.maxX - d.minX) * (d.maxZ - d.minZ);
    }
    expect(totalArea).toBe(360_000);

    // Zero pairwise overlap
    for (let i = 0; i < CITY_LAYOUT.districts.length; i += 1) {
      for (let j = i + 1; j < CITY_LAYOUT.districts.length; j += 1) {
        const a = CITY_LAYOUT.districts[i];
        const b = CITY_LAYOUT.districts[j];
        const overlapX = Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX);
        const overlapZ = Math.min(a.maxZ, b.maxZ) - Math.max(a.minZ, b.minZ);
        expect(overlapX > 0 && overlapZ > 0).toBe(false);
      }
    }
  });

  it('resolves getDistrictAt accurately across interiors, split boundaries, and perimeter corners', () => {
    const expectedInterior: Array<[number, number, DistrictId]> = [
      [-150, -200, 'princes_parade'],
      [150, -200, 'fleet_press'],
      [-150, 0, 'wspu_hq'],
      [150, 0, 'market_square'],
      [-150, 200, 'royal_mile'],
      [150, 200, 'parliament_square'],
      // Exact boundaries
      [0, -200, 'fleet_press'],
      [-0.001, -200, 'princes_parade'],
      [-10, -100, 'wspu_hq'],
      [0, -100, 'market_square'],
      [-10, 100, 'royal_mile'],
      [0, 100, 'parliament_square'],
      // Perimeter corners
      [-300, -300, 'princes_parade'],
      [300, -300, 'fleet_press'],
      [-300, 300, 'royal_mile'],
      [300, 300, 'parliament_square'],
    ];

    for (const [x, z, expected] of expectedInterior) {
      expect(getDistrictAt(x, z)).toBe(expected);
    }
  });

  it('defines 6 major 22m boulevards and 4 10m alleys at fixed grid coordinates', () => {
    expect(CITY_LAYOUT.roads).toHaveLength(10);
    const boulevards = CITY_LAYOUT.roads.filter((r) => !r.isAlley);
    const alleys = CITY_LAYOUT.roads.filter((r) => r.isAlley);
    expect(boulevards).toHaveLength(6);
    expect(alleys).toHaveLength(4);

    for (const b of boulevards) {
      expect(b.width).toBe(22);
      expect([-200, 0, 200]).toContain(b.center);
    }
    for (const a of alleys) {
      expect(a.width).toBe(10);
      expect([-100, 100]).toContain(a.center);
    }
  });

  it('includes all 8 required landmarks and validates all 39 building AABBs with >= 4m road margin and zero overlap', () => {
    const requiredLandmarks: LandmarkId[] = [
      'parliament_palace',
      'princes_monument',
      'market_clocktower',
      'fleet_press_hall',
      'wspu_hq',
      'bookshop',
      'assembly_arch',
      'calton_bail_house',
    ];

    const foundLandmarks = new Set(
      CITY_LAYOUT.buildings.map((b) => b.landmarkId).filter((id): id is LandmarkId => Boolean(id)),
    );
    for (const id of requiredLandmarks) {
      expect(foundLandmarks.has(id)).toBe(true);
    }

    for (const b of CITY_LAYOUT.buildings) {
      expect(b.maxX).toBeGreaterThan(b.minX);
      expect(b.maxZ).toBeGreaterThan(b.minZ);
      expect(b.height).toBeGreaterThan(0);
      expect(b.minX).toBeGreaterThanOrEqual(-285);
      expect(b.maxX).toBeLessThanOrEqual(285);
      expect(b.minZ).toBeGreaterThanOrEqual(-285);
      expect(b.maxZ).toBeLessThanOrEqual(285);

      const cx = (b.minX + b.maxX) / 2;
      const cz = (b.minZ + b.maxZ) / 2;
      expect(getDistrictAt(cx, cz)).toBe(b.district);

      // >= 4.0m pavement clearance from every road edge
      for (const road of CITY_LAYOUT.roads) {
        const halfW = road.width / 2;
        if (road.axis === 'x') {
          const roadMinZ = road.center - halfW;
          const roadMaxZ = road.center + halfW;
          const gapZ = Math.max(b.minZ - roadMaxZ, roadMinZ - b.maxZ);
          expect(gapZ).toBeGreaterThanOrEqual(4.0);
        } else {
          const roadMinX = road.center - halfW;
          const roadMaxX = road.center + halfW;
          const gapX = Math.max(b.minX - roadMaxX, roadMinX - b.maxX);
          expect(gapX).toBeGreaterThanOrEqual(4.0);
        }
      }
    }

    // Zero pairwise overlap between buildings
    for (let i = 0; i < CITY_LAYOUT.buildings.length; i += 1) {
      for (let j = i + 1; j < CITY_LAYOUT.buildings.length; j += 1) {
        const a = CITY_LAYOUT.buildings[i];
        const b = CITY_LAYOUT.buildings[j];
        const overlapX = Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX);
        const overlapZ = Math.min(a.maxZ, b.maxZ) - Math.max(a.minZ, b.minZ);
        expect(overlapX > 0 && overlapZ > 0).toBe(false);
      }
    }
  });

  it('keeps all key anchors, Safe Houses, vehicle spawns, pillar boxes, and tram stops >= 2.5m clear of all buildings and barricades', () => {
    const keyPoints: Array<{ label: string; x: number; z: number }> = [
      { label: 'playerStart', ...CITY_LAYOUT.playerStart },
      { label: 'bailHouseRespawn', ...CITY_LAYOUT.bailHouseRespawn },
      { label: 'mpStagePos', ...CITY_LAYOUT.mpStagePos },
      { label: 'soapboxPos', ...CITY_LAYOUT.soapboxPos },
      { label: 'railingsPos', ...CITY_LAYOUT.railingsPos },
      ...CITY_LAYOUT.safeHouses.map((sh) => ({ label: `safeHouse:${sh.id}`, ...sh.entryPos })),
      ...CITY_LAYOUT.vehicleSpawns.map((vs) => ({ label: `vehicle:${vs.id}`, ...vs.position })),
      ...CITY_LAYOUT.pillarBoxes.map((pb) => ({ label: `pillarBox:${pb.id}`, ...pb.position })),
      ...CITY_LAYOUT.tramStops.map((ts) => ({ label: `tramStop:${ts.id}`, ...ts.position })),
    ];

    expect(CITY_LAYOUT.safeHouses).toHaveLength(2);
    expect(CITY_LAYOUT.vehicleSpawns.length).toBeGreaterThanOrEqual(5);
    expect(CITY_LAYOUT.pillarBoxes.length).toBeGreaterThanOrEqual(4);
    expect(CITY_LAYOUT.tramStops).toHaveLength(4);

    for (const pt of keyPoints) {
      expect(Math.abs(pt.x), `${pt.label} x out of bounds`).toBeLessThanOrEqual(285);
      expect(Math.abs(pt.z), `${pt.label} z out of bounds`).toBeLessThanOrEqual(285);
      expect(
        isPointInSolidBuilding(pt.x, pt.z, 2.5, 5),
        `${pt.label} collided with building/barricade`,
      ).toBe(false);
    }
  });
});

describe('cityData — Collision Resolution & Safe Point Search', () => {
  it('slides cleanly along a building wall during diagonal movement', () => {
    // ce_corn_exchange: minX = 22, maxX = 82, minZ = 24, maxZ = 82
    const r = 0.6;
    const res = resolveCircleAABB(20, 40, 26, 52, r, 0);
    expect(res.collided).toBe(true);
    expect(res.x).toBeLessThanOrEqual(22 - r + 1e-3);
    expect(res.z).toBeCloseTo(52, 2);
    expect(isPointInSolidBuilding(res.x, res.z, r, 0)).toBe(false);
  });

  it('settles cleanly in a concave L-corner without overlap or oscillation', () => {
    const lCorner: AABB2D[] = [
      { id: 'wall_east', minX: 10, maxX: 20, minZ: 0, maxZ: 20, height: 10, district: 'market_square', style: 'sandstone' },
      { id: 'wall_south', minX: 0, maxX: 20, minZ: 10, maxZ: 20, height: 10, district: 'market_square', style: 'sandstone' },
    ];
    const r = 0.8;
    const res = resolveCircleAgainstAABBs(8, 8, 12, 12, r, lCorner);
    expect(res.collided).toBe(true);
    expect(res.x).toBeLessThanOrEqual(10 - r + 1e-3);
    expect(res.z).toBeLessThanOrEqual(10 - r + 1e-3);
  });

  it('prevents high-speed (30m) tunneling through a 3m-thick 3-star barricade', () => {
    // bar_parliament_north_alley: minX=96..104, minZ=106..109
    const r = 0.6;
    const res = resolveCircleAABB(100, 95, 100, 125, r, 3);
    expect(res.collided).toBe(true);
    expect(res.z).toBeLessThanOrEqual(106 - r + 1e-3);
    expect(isPointInSolidBuilding(res.x, res.z, r, 3)).toBe(false);
  });

  it('clamps movement strictly to [-WORLD_PLAYABLE_LIMIT, +WORLD_PLAYABLE_LIMIT]', () => {
    const res = resolveCircleAABB(288, -288, 350, -350, 0.6, 0);
    expect(res.collided).toBe(true);
    expect(res.x).toBe(WORLD_PLAYABLE_LIMIT);
    expect(res.z).toBe(-WORLD_PLAYABLE_LIMIT);
  });

  it('activates Parliament barricades only at 3★+ while keeping both flank gaps passable at 5★', () => {
    // Unblocked at 0★ and 2★
    expect(isPointInSolidBuilding(100, 107.5, 0.8, 0)).toBe(false);
    expect(isPointInSolidBuilding(100, 107.5, 0.8, 2)).toBe(false);
    const passAt2 = resolveCircleAABB(100, 102, 100, 113, 0.6, 2);
    expect(passAt2.collided).toBe(false);
    expect(passAt2.z).toBeCloseTo(113, 3);

    // Blocked at 3★ and 5★
    expect(isPointInSolidBuilding(100, 107.5, 0.8, 3)).toBe(true);
    expect(isPointInSolidBuilding(100, 107.5, 0.8, 5)).toBe(true);

    // Both flank gaps (x=93 and x=107) stay clear even at 5★
    expect(isPointInSolidBuilding(93, 107.5, 0.8, 5)).toBe(false);
    expect(isPointInSolidBuilding(107, 107.5, 0.8, 5)).toBe(false);
  });

  it('findNearestSafePoint returns open points unchanged and escapes building interiors', () => {
    const open = findNearestSafePoint(0, 0, 1.0, 0);
    expect(open).toEqual({ x: 0, z: 0 });

    // Dead-center inside lm_parliament_palace (222..280, 118..180)
    expect(isPointInSolidBuilding(251, 149, 1.0, 0)).toBe(true);
    const rescued = findNearestSafePoint(251, 149, 1.0, 0);
    expect(Math.abs(rescued.x)).toBeLessThanOrEqual(WORLD_PLAYABLE_LIMIT);
    expect(Math.abs(rescued.z)).toBeLessThanOrEqual(WORLD_PLAYABLE_LIMIT);
    expect(isPointInSolidBuilding(rescued.x, rescued.z, 1.0, 0)).toBe(false);
  });

  it('sanitizes NaN and +/-Infinity inputs, clamps out-of-bounds starts, and ejects circles trapped inside buildings', () => {
    const cases: Array<[number, number, number, number, number]> = [
      [Number.NaN, 0, 0, 0, 0.5],
      [0, Number.NaN, 0, 0, 0.5],
      [Number.POSITIVE_INFINITY, 0, Number.POSITIVE_INFINITY, 0, 0.5],
      [Number.NEGATIVE_INFINITY, 0, 0, 0, 0.5],
      [0, 0, Number.NaN, 0, 0.5],
      [0, 0, 0, Number.POSITIVE_INFINITY, 0.5],
      [500, 500, Number.NaN, 0, 0.5],
      [-240, -158, Number.NaN, -158, 0.5], // starts dead-center inside lm_bookshop
    ];

    for (const [px, pz, nx, nz, r] of cases) {
      const resCity = resolveCircleAABB(px, pz, nx, nz, r, 0);
      expect(Number.isFinite(resCity.x)).toBe(true);
      expect(Number.isFinite(resCity.z)).toBe(true);
      expect(Math.abs(resCity.x)).toBeLessThanOrEqual(WORLD_PLAYABLE_LIMIT);
      expect(Math.abs(resCity.z)).toBeLessThanOrEqual(WORLD_PLAYABLE_LIMIT);
      expect(isPointInSolidBuilding(resCity.x, resCity.z, r, 0)).toBe(false);
      expect(resCity.collided).toBe(true);

      const resBoxes = resolveCircleAgainstAABBs(px, pz, nx, nz, r, CITY_LAYOUT.buildings);
      expect(Number.isFinite(resBoxes.x)).toBe(true);
      expect(Number.isFinite(resBoxes.z)).toBe(true);
      expect(Math.abs(resBoxes.x)).toBeLessThanOrEqual(WORLD_PLAYABLE_LIMIT);
      expect(Math.abs(resBoxes.z)).toBeLessThanOrEqual(WORLD_PLAYABLE_LIMIT);
      expect(isPointInSolidBuilding(resBoxes.x, resBoxes.z, r, 0)).toBe(false);
      expect(resBoxes.collided).toBe(true);
    }
  });

  it('prevents full-map and extreme-distance tunneling through 3m barricades and buildings', () => {
    // Full-map 580m shot across 3m-thick bar_parliament_north_alley (z: 106..109)
    for (const r of [0.05, 0.5]) {
      const res = resolveCircleAABB(100, -290, 100, 290, r, 3);
      expect(res.collided).toBe(true);
      expect(res.z).toBeLessThanOrEqual(106 - r + 1e-3);
      expect(isPointInSolidBuilding(res.x, res.z, r, 3)).toBe(false);
    }

    // Extreme 1e6 target shot across lm_bookshop (minX = -260, maxX = -222, z: -176..-140)
    const bookshopRes = resolveCircleAABB(-270, -158, 1e6, -158, 0.5, 0);
    expect(bookshopRes.collided).toBe(true);
    expect(bookshopRes.x).toBeLessThanOrEqual(-260 - 0.5 + 1e-3);
    expect(isPointInSolidBuilding(bookshopRes.x, bookshopRes.z, 0.5, 0)).toBe(false);
  });
});

describe('cityData — Tram Closed Spline Continuity & Clearance', () => {
  it('wraps continuously at t = 0, 1, and -1 and handles degenerate point arrays safely', () => {
    const p0 = sampleClosedSpline(CITY_LAYOUT.tramLoopPoints, 0);
    const p1 = sampleClosedSpline(CITY_LAYOUT.tramLoopPoints, 1);
    const pNeg1 = sampleClosedSpline(CITY_LAYOUT.tramLoopPoints, -1);

    expect(Math.hypot(p0.x - p1.x, p0.z - p1.z)).toBeLessThan(1e-5);
    expect(Math.hypot(p0.x - pNeg1.x, p0.z - pNeg1.z)).toBeLessThan(1e-5);
    expect(wrapAngleDiff(p0.heading, p1.heading)).toBeLessThan(1e-4);

    expect(sampleClosedSpline([], 0.5)).toEqual({ x: 0, z: 0, heading: 0 });
    expect(sampleClosedSpline([{ x: 10, z: -5 }], 0.3)).toEqual({ x: 10, z: -5, heading: 0 });
    const twoPt = sampleClosedSpline([{ x: 0, z: 0 }, { x: 0, z: 10 }], 0.25);
    expect(twoPt.x).toBeCloseTo(0, 5);
    expect(twoPt.z).toBeCloseTo(5, 5);
  });

  it('maintains uniform arc-length speed and smooth heading across the full loop', () => {
    const n = 200;
    const stepLengths: number[] = [];
    for (let i = 0; i < n; i += 1) {
      const a = sampleClosedSpline(CITY_LAYOUT.tramLoopPoints, i / n);
      const b = sampleClosedSpline(CITY_LAYOUT.tramLoopPoints, (i + 1) / n);
      stepLengths.push(Math.hypot(b.x - a.x, b.z - a.z));
    }
    const minStep = Math.min(...stepLengths);
    const maxStep = Math.max(...stepLengths);
    expect(maxStep / minStep).toBeLessThan(1.15);

    const fineN = 1000;
    let maxHeadingJump = 0;
    for (let i = 0; i < fineN; i += 1) {
      const a = sampleClosedSpline(CITY_LAYOUT.tramLoopPoints, i / fineN);
      const b = sampleClosedSpline(CITY_LAYOUT.tramLoopPoints, (i + 1) / fineN);
      maxHeadingJump = Math.max(maxHeadingJump, wrapAngleDiff(a.heading, b.heading));
    }
    expect(maxHeadingJump).toBeLessThan(0.18);
  });

  it('keeps all 500 spline samples >= 2.5m clear of every building and 5★ barricade, and aligns all 4 tramStops', () => {
    for (let i = 0; i < 500; i += 1) {
      const s = sampleClosedSpline(CITY_LAYOUT.tramLoopPoints, i / 500);
      expect(Math.abs(s.x)).toBeLessThanOrEqual(WORLD_PLAYABLE_LIMIT);
      expect(Math.abs(s.z)).toBeLessThanOrEqual(WORLD_PLAYABLE_LIMIT);
      expect(isPointInSolidBuilding(s.x, s.z, 2.5, 5)).toBe(false);
    }

    for (const stop of CITY_LAYOUT.tramStops) {
      const sampled = sampleClosedSpline(CITY_LAYOUT.tramLoopPoints, stop.splineT);
      expect(Math.hypot(sampled.x - stop.position.x, sampled.z - stop.position.z)).toBeLessThan(0.1);
    }
  });
});
