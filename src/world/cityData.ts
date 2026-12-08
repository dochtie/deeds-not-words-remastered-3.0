import type { AlertStars, DistrictId, LandmarkId, Vec2, VehicleKind } from '../types/game';

export type { LandmarkId } from '../types/game';

export const WORLD_HALF_SIZE = 300; // 600m x 600m: [-300, +300]
export const WORLD_PLAYABLE_LIMIT = 290;

export interface AABB2D {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  height: number;
  district: DistrictId;
  style: 'sandstone' | 'red_brick' | 'shopfront' | 'landmark';
  landmarkId?: LandmarkId;
  hasPosterWall?: boolean;
}

export interface DistrictRect {
  id: DistrictId;
  name: string;
  shortName: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  mapColor: string;
}

export interface RoadSegment {
  id: string;
  name: string;
  axis: 'x' | 'z';
  center: number; // fixed Z (if axis === 'x') or fixed X (if axis === 'z')
  from: number;
  to: number;
  width: number; // 22m major boulevard, 10m alley
  isAlley?: boolean;
}

export interface SafeHouseDef {
  id: 'wspu_tea_rooms' | 'inglis_bookshop';
  name: string;
  district: DistrictId;
  entryPos: Vec2;
  radius: number;
}

export interface VehicleSpawnDef {
  id: string;
  kind: Exclude<VehicleKind, 'tram'>;
  district: DistrictId;
  position: Vec2;
  heading: number;
  label: string;
}

export interface TramStopDef {
  id: string;
  name: string;
  splineT: number; // Normalized [0, 1) along closed loop
  position: Vec2;
}

export interface CityLayout {
  districts: readonly DistrictRect[];
  roads: readonly RoadSegment[];
  buildings: readonly AABB2D[];
  safeHouses: readonly SafeHouseDef[];
  vehicleSpawns: readonly VehicleSpawnDef[];
  tramLoopPoints: readonly Vec2[];
  tramStops: readonly TramStopDef[];
  pillarBoxes: readonly { id: string; position: Vec2; district: DistrictId }[];
  barricadeLines: readonly { id: string; aabb: AABB2D; minAlertStars: AlertStars }[];
  playerStart: Vec2;
  bailHouseRespawn: Vec2;
  mpStagePos: Vec2;
  soapboxPos: Vec2;
  railingsPos: Vec2;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function buildCornerArc(
  cx: number,
  cz: number,
  radius: number,
  startDeg: number,
  endDeg: number,
  segments: number,
): Vec2[] {
  const pts: Vec2[] = [];
  for (let i = 0; i <= segments; i += 1) {
    const deg = startDeg + ((endDeg - startDeg) * i) / segments;
    const rad = (deg * Math.PI) / 180;
    pts.push({
      x: Number((cx + radius * Math.cos(rad)).toFixed(4)),
      z: Number((cz + radius * Math.sin(rad)).toFixed(4)),
    });
  }
  return pts;
}

const DISTRICTS: readonly DistrictRect[] = [
  {
    id: 'princes_parade',
    name: 'Princes Parade & Gardens',
    shortName: 'Princes Parade',
    minX: -300,
    maxX: 0,
    minZ: -300,
    maxZ: -100,
    mapColor: '#4c7a4c',
  },
  {
    id: 'fleet_press',
    name: 'Fleet Press Quarter',
    shortName: 'Fleet Press',
    minX: 0,
    maxX: 300,
    minZ: -300,
    maxZ: -100,
    mapColor: '#7a5248',
  },
  {
    id: 'wspu_hq',
    name: 'WSPU HQ & Tea Rooms',
    shortName: 'WSPU HQ',
    minX: -300,
    maxX: 0,
    minZ: -100,
    maxZ: 100,
    mapColor: '#6d4b7a',
  },
  {
    id: 'market_square',
    name: 'Market Square & Clocktower',
    shortName: 'Market Square',
    minX: 0,
    maxX: 300,
    minZ: -100,
    maxZ: 100,
    mapColor: '#8c7448',
  },
  {
    id: 'royal_mile',
    name: 'Royal Mile & Bail House',
    shortName: 'Royal Mile',
    minX: -300,
    maxX: 0,
    minZ: 100,
    maxZ: 300,
    mapColor: '#665c54',
  },
  {
    id: 'parliament_square',
    name: 'Parliament Square',
    shortName: 'Parliament Sq',
    minX: 0,
    maxX: 300,
    minZ: 100,
    maxZ: 300,
    mapColor: '#546478',
  },
];

const ROADS: readonly RoadSegment[] = [
  // 6 Major Boulevards (22m carriageway)
  { id: 'princes_parade_blvd', name: 'Princes Parade', axis: 'x', center: -200, from: -290, to: 290, width: 22 },
  { id: 'central_avenue', name: 'Central Avenue', axis: 'x', center: 0, from: -290, to: 290, width: 22 },
  { id: 'parliament_way', name: 'Parliament Way', axis: 'x', center: 200, from: -290, to: 290, width: 22 },
  { id: 'west_walk', name: 'West Walk', axis: 'z', center: -200, from: -290, to: 290, width: 22 },
  { id: 'meridian_avenue', name: 'Meridian Avenue', axis: 'z', center: 0, from: -290, to: 290, width: 22 },
  { id: 'east_walk', name: 'East Walk', axis: 'z', center: 200, from: -290, to: 290, width: 22 },
  // 4 City & Royal Mile Alleys (10m carriageway)
  { id: 'north_mews', name: 'North Mews Alley', axis: 'x', center: -100, from: -290, to: 290, width: 10, isAlley: true },
  { id: 'royal_mile_lane', name: 'Royal Mile Lane', axis: 'x', center: 100, from: -290, to: 290, width: 10, isAlley: true },
  { id: 'calton_close', name: 'Calton Close', axis: 'z', center: -100, from: -290, to: 290, width: 10, isAlley: true },
  { id: 'press_wynd', name: 'Press Wynd', axis: 'z', center: 100, from: -290, to: 290, width: 10, isAlley: true },
];

const BUILDINGS: readonly AABB2D[] = [
  // NW: Princes Parade & Gardens
  { id: 'lm_bookshop', minX: -260, maxX: -222, minZ: -176, maxZ: -140, height: 14, district: 'princes_parade', style: 'landmark', landmarkId: 'bookshop', hasPosterWall: true },
  { id: 'lm_princes_monument', minX: -156, maxX: -138, minZ: -156, maxZ: -138, height: 34, district: 'princes_parade', style: 'landmark', landmarkId: 'princes_monument', hasPosterWall: false },
  { id: 'nw_terrace_1', minX: -278, maxX: -222, minZ: -278, maxZ: -224, height: 15, district: 'princes_parade', style: 'sandstone', hasPosterWall: false },
  { id: 'nw_townhouse_1', minX: -178, maxX: -148, minZ: -278, maxZ: -224, height: 16, district: 'princes_parade', style: 'sandstone', hasPosterWall: false },
  { id: 'nw_townhouse_2', minX: -140, maxX: -114, minZ: -274, maxZ: -222, height: 14, district: 'princes_parade', style: 'sandstone', hasPosterWall: false },
  { id: 'nw_shops_1', minX: -84, maxX: -22, minZ: -274, maxZ: -224, height: 14, district: 'princes_parade', style: 'shopfront', hasPosterWall: true },
  { id: 'nw_gallery', minX: -84, maxX: -54, minZ: -178, maxZ: -118, height: 17, district: 'princes_parade', style: 'sandstone', hasPosterWall: false },
  { id: 'nw_shops_2', minX: -46, maxX: -20, minZ: -176, maxZ: -120, height: 13, district: 'princes_parade', style: 'shopfront', hasPosterWall: true },

  // NE: Fleet Press Quarter
  { id: 'lm_fleet_press_hall', minX: 122, maxX: 172, minZ: -176, maxZ: -136, height: 22, district: 'fleet_press', style: 'landmark', landmarkId: 'fleet_press_hall', hasPosterWall: true },
  { id: 'ne_printworks_1', minX: 22, maxX: 82, minZ: -276, maxZ: -224, height: 18, district: 'fleet_press', style: 'red_brick', hasPosterWall: true },
  { id: 'ne_newsroom_1', minX: 118, maxX: 178, minZ: -276, maxZ: -224, height: 16, district: 'fleet_press', style: 'red_brick', hasPosterWall: false },
  { id: 'ne_foundry_1', minX: 222, maxX: 278, minZ: -276, maxZ: -224, height: 19, district: 'fleet_press', style: 'red_brick', hasPosterWall: false },
  { id: 'ne_guild_print', minX: 22, maxX: 54, minZ: -178, maxZ: -120, height: 15, district: 'fleet_press', style: 'shopfront', hasPosterWall: true },
  { id: 'ne_bookbinders', minX: 62, maxX: 86, minZ: -174, maxZ: -122, height: 14, district: 'fleet_press', style: 'red_brick', hasPosterWall: false },
  { id: 'ne_warehouse_1', minX: 224, maxX: 276, minZ: -176, maxZ: -138, height: 17, district: 'fleet_press', style: 'red_brick', hasPosterWall: true },

  // CW: WSPU HQ & Tea Rooms
  { id: 'lm_wspu_hq', minX: -176, maxX: -124, minZ: -80, maxZ: -42, height: 18, district: 'wspu_hq', style: 'landmark', landmarkId: 'wspu_hq', hasPosterWall: true },
  { id: 'cw_tenement_1', minX: -278, maxX: -222, minZ: -82, maxZ: -24, height: 16, district: 'wspu_hq', style: 'sandstone', hasPosterWall: false },
  { id: 'cw_tearoom_row', minX: -84, maxX: -22, minZ: -82, maxZ: -24, height: 14, district: 'wspu_hq', style: 'shopfront', hasPosterWall: true },
  { id: 'cw_terrace_2', minX: -278, maxX: -222, minZ: 24, maxZ: 82, height: 15, district: 'wspu_hq', style: 'sandstone', hasPosterWall: false },
  { id: 'cw_hall_1', minX: -178, maxX: -144, minZ: 24, maxZ: 82, height: 16, district: 'wspu_hq', style: 'sandstone', hasPosterWall: true },
  { id: 'cw_shops_1', minX: -136, maxX: -114, minZ: 26, maxZ: 80, height: 13, district: 'wspu_hq', style: 'shopfront', hasPosterWall: false },
  { id: 'cw_studios', minX: -84, maxX: -22, minZ: 24, maxZ: 82, height: 15, district: 'wspu_hq', style: 'red_brick', hasPosterWall: false },

  // CE: Market Square & Clocktower
  { id: 'lm_market_clocktower', minX: 140, maxX: 158, minZ: -62, maxZ: -44, height: 32, district: 'market_square', style: 'landmark', landmarkId: 'market_clocktower', hasPosterWall: false },
  { id: 'ce_guildhall', minX: 22, maxX: 82, minZ: -82, maxZ: -24, height: 17, district: 'market_square', style: 'sandstone', hasPosterWall: true },
  { id: 'ce_arcade_north', minX: 224, maxX: 278, minZ: -82, maxZ: -24, height: 15, district: 'market_square', style: 'shopfront', hasPosterWall: true },
  { id: 'ce_corn_exchange', minX: 22, maxX: 82, minZ: 24, maxZ: 82, height: 16, district: 'market_square', style: 'sandstone', hasPosterWall: false },
  { id: 'ce_market_hall', minX: 118, maxX: 178, minZ: 28, maxZ: 82, height: 14, district: 'market_square', style: 'shopfront', hasPosterWall: true },
  { id: 'ce_emporium', minX: 224, maxX: 278, minZ: 24, maxZ: 82, height: 17, district: 'market_square', style: 'red_brick', hasPosterWall: false },

  // SW: Royal Mile & Bail House
  { id: 'lm_calton_bail_house', minX: -178, maxX: -136, minZ: 120, maxZ: 162, height: 18, district: 'royal_mile', style: 'landmark', landmarkId: 'calton_bail_house', hasPosterWall: false },
  { id: 'lm_assembly_arch', minX: -66, maxX: -42, minZ: 124, maxZ: 142, height: 20, district: 'royal_mile', style: 'landmark', landmarkId: 'assembly_arch', hasPosterWall: false },
  { id: 'sw_oldtown_1', minX: -278, maxX: -222, minZ: 118, maxZ: 178, height: 18, district: 'royal_mile', style: 'sandstone', hasPosterWall: false },
  { id: 'sw_oldtown_2', minX: -278, maxX: -222, minZ: 224, maxZ: 278, height: 17, district: 'royal_mile', style: 'sandstone', hasPosterWall: false },
  { id: 'sw_wynd_houses', minX: -178, maxX: -118, minZ: 224, maxZ: 278, height: 16, district: 'royal_mile', style: 'sandstone', hasPosterWall: true },
  { id: 'sw_trades_hall', minX: -84, maxX: -22, minZ: 224, maxZ: 278, height: 15, district: 'royal_mile', style: 'red_brick', hasPosterWall: true },

  // SE: Parliament Square
  { id: 'lm_parliament_palace', minX: 222, maxX: 280, minZ: 118, maxZ: 180, height: 42, district: 'parliament_square', style: 'landmark', landmarkId: 'parliament_palace', hasPosterWall: false },
  { id: 'se_chancery_1', minX: 22, maxX: 82, minZ: 118, maxZ: 178, height: 19, district: 'parliament_square', style: 'sandstone', hasPosterWall: false },
  { id: 'se_ministry_west', minX: 22, maxX: 82, minZ: 224, maxZ: 278, height: 20, district: 'parliament_square', style: 'sandstone', hasPosterWall: false },
  { id: 'se_treasury', minX: 118, maxX: 178, minZ: 224, maxZ: 278, height: 21, district: 'parliament_square', style: 'sandstone', hasPosterWall: true },
  { id: 'se_abbey_hall', minX: 224, maxX: 278, minZ: 224, maxZ: 278, height: 22, district: 'parliament_square', style: 'sandstone', hasPosterWall: false },
];

const SAFE_HOUSES: readonly SafeHouseDef[] = [
  {
    id: 'wspu_tea_rooms',
    name: 'WSPU HQ & Tea Rooms',
    district: 'wspu_hq',
    entryPos: { x: -150, z: -34 },
    radius: 7,
  },
  {
    id: 'inglis_bookshop',
    name: "Dr Elsie Inglis's Bookshop",
    district: 'princes_parade',
    entryPos: { x: -214, z: -158 },
    radius: 7,
  },
];

const VEHICLE_SPAWNS: readonly VehicleSpawnDef[] = [
  {
    id: 'veh_bike_bookshop',
    kind: 'bicycle',
    district: 'princes_parade',
    position: { x: -212, z: -144 },
    heading: Math.PI / 2,
    label: 'Safety Bicycle (Bookshop)',
  },
  {
    id: 'veh_bike_wspu',
    kind: 'bicycle',
    district: 'wspu_hq',
    position: { x: -172, z: -24 },
    heading: Math.PI / 2,
    label: 'Safety Bicycle (WSPU Depot)',
  },
  {
    id: 'veh_bike_royal_mile',
    kind: 'bicycle',
    district: 'royal_mile',
    position: { x: -140, z: 174 },
    heading: 0,
    label: 'Safety Bicycle (Bail House)',
  },
  {
    id: 'veh_motorcar_wspu',
    kind: 'motorcar',
    district: 'wspu_hq',
    position: { x: -130, z: -24 },
    heading: Math.PI / 2,
    label: 'WSPU 1910 Campaign Motorcar',
  },
  {
    id: 'veh_van_fleet',
    kind: 'delivery_van',
    district: 'fleet_press',
    position: { x: 147, z: -124 },
    heading: Math.PI / 2,
    label: 'Votes for Women Press Van',
  },
  // Curbsides parked Edwardian motorcars ready to borrow in every district!
  {
    id: 'veh_car_princes_parked',
    kind: 'motorcar',
    district: 'princes_parade',
    position: { x: -164, z: -190 },
    heading: Math.PI / 2,
    label: 'Parked 1909 Roadster (Princes Parade)',
  },
  {
    id: 'veh_car_market_parked',
    kind: 'motorcar',
    district: 'market_square',
    position: { x: 148, z: -6 },
    heading: 0,
    label: 'Parked Edwardian Tourer (Market Square)',
  },
  {
    id: 'veh_car_parliament_parked',
    kind: 'motorcar',
    district: 'parliament_square',
    position: { x: 186, z: 132 },
    heading: -Math.PI / 2,
    label: 'Parked Westminster Motorcar (Parliament)',
  },
  {
    id: 'veh_car_fleet_parked',
    kind: 'motorcar',
    district: 'fleet_press',
    position: { x: 186, z: -188 },
    heading: -Math.PI / 2,
    label: 'Parked Press Motorcar (Fleet Press)',
  },
  {
    id: 'veh_car_royal_mile_parked',
    kind: 'motorcar',
    district: 'royal_mile',
    position: { x: -128, z: 188 },
    heading: Math.PI / 2,
    label: 'Parked Highland Tourer (Royal Mile)',
  },
  {
    id: 'veh_car_central_parked',
    kind: 'motorcar',
    district: 'wspu_hq',
    position: { x: -8, z: 42 },
    heading: 0,
    label: 'Parked Boulevard Motorcar (Meridian)',
  },
];

const PILLAR_BOXES: readonly { id: string; position: Vec2; district: DistrictId }[] = [
  { id: 'pb_market_nw', position: { x: 114, z: -86 }, district: 'market_square' },
  { id: 'pb_market_se', position: { x: 180, z: -20 }, district: 'market_square' },
  { id: 'pb_fleet_press', position: { x: 116, z: -120 }, district: 'fleet_press' },
  { id: 'pb_princes_gardens', position: { x: -116, z: -180 }, district: 'princes_parade' },
  { id: 'pb_wspu_corner', position: { x: -116, z: -22 }, district: 'wspu_hq' },
  { id: 'pb_parliament_west', position: { x: 116, z: 116 }, district: 'parliament_square' },
];

const BARRICADE_LINES: readonly { id: string; aabb: AABB2D; minAlertStars: AlertStars }[] = [
  {
    id: 'bar_parliament_north_alley',
    aabb: {
      id: 'bar_parliament_north_alley',
      minX: 96,
      maxX: 104,
      minZ: 106,
      maxZ: 109,
      height: 1.4,
      district: 'parliament_square',
      style: 'landmark',
    },
    minAlertStars: 3,
  },
  {
    id: 'bar_parliament_east_blvd',
    aabb: {
      id: 'bar_parliament_east_blvd',
      minX: 194,
      maxX: 206,
      minZ: 105,
      maxZ: 108,
      height: 1.4,
      district: 'parliament_square',
      style: 'landmark',
    },
    minAlertStars: 3,
  },
  {
    id: 'bar_parliament_south_blvd',
    aabb: {
      id: 'bar_parliament_south_blvd',
      minX: 111,
      maxX: 114,
      minZ: 194,
      maxZ: 206,
      height: 1.4,
      district: 'parliament_square',
      style: 'landmark',
    },
    minAlertStars: 3,
  },
];

// Simple 6-corner chamfered closed boulevard loop serving NW, NE, CE, SW, and CW
const TRAM_LOOP_POINTS: readonly Vec2[] = [
  // 1. NW corner (-200, -200)
  ...buildCornerArc(-184, -184, 16, 180, 270, 4),
  // 2. Straight along Princes Parade (Z = -200)
  { x: -120, z: -200 },
  { x: 0, z: -200 },
  { x: 120, z: -200 },
  // 3. NE corner (+200, -200)
  ...buildCornerArc(184, -184, 16, 270, 360, 4),
  // 4. Straight along East Walk (X = +200)
  { x: 200, z: -100 },
  // 5. CE corner (+200, 0)
  ...buildCornerArc(184, -16, 16, 0, 90, 4),
  // 6. Straight along Central Ave (Z = 0)
  { x: 100, z: 0 },
  // 7. Central concave corner (0, 0)
  ...buildCornerArc(16, 16, 16, 270, 180, 4),
  // 8. Straight along Meridian Ave (X = 0)
  { x: 0, z: 100 },
  // 9. SE/SW border corner (0, +200)
  ...buildCornerArc(-16, 184, 16, 0, 90, 4),
  // 10. Straight along Parliament Way (Z = +200)
  { x: -100, z: 200 },
  // 11. SW corner (-200, +200)
  ...buildCornerArc(-184, 184, 16, 90, 180, 4),
  // 12. Straight along West Walk (X = -200)
  { x: -200, z: 100 },
  { x: -200, z: 0 },
  { x: -200, z: -100 },
];

// --- Centripetal Catmull-Rom Uniform Arc-Length Spline Sampler ---

interface SplineTable {
  samples: Vec2[];
  cumLen: number[];
  totalLen: number;
}

const SPLINE_CACHE = new WeakMap<readonly Vec2[], SplineTable>();
const SUB_SEGMENTS_PER_SPAN = 16;

function lerpVec2(a: Vec2, b: Vec2, t: number): Vec2 {
  return {
    x: a.x + (b.x - a.x) * t,
    z: a.z + (b.z - a.z) * t,
  };
}

function evalCentripetalCatmullRom(p0: Vec2, p1: Vec2, p2: Vec2, p3: Vec2, u: number): Vec2 {
  const d01 = Math.max(1e-5, Math.hypot(p1.x - p0.x, p1.z - p0.z));
  const d12 = Math.max(1e-5, Math.hypot(p2.x - p1.x, p2.z - p1.z));
  const d23 = Math.max(1e-5, Math.hypot(p3.x - p2.x, p3.z - p2.z));

  const t0 = 0;
  const t1 = t0 + Math.sqrt(d01);
  const t2 = t1 + Math.sqrt(d12);
  const t3 = t2 + Math.sqrt(d23);

  const tu = t1 + u * (t2 - t1);

  const a1 = lerpVec2(p0, p1, (tu - t0) / (t1 - t0));
  const a2 = lerpVec2(p1, p2, (tu - t1) / (t2 - t1));
  const a3 = lerpVec2(p2, p3, (tu - t2) / (t3 - t2));

  const b1 = lerpVec2(a1, a2, (tu - t0) / (t2 - t0));
  const b2 = lerpVec2(a2, a3, (tu - t1) / (t3 - t1));

  return lerpVec2(b1, b2, (tu - t1) / (t2 - t1));
}

function getSplineTable(points: readonly Vec2[]): SplineTable {
  const cached = SPLINE_CACHE.get(points);
  if (cached) return cached;

  const n = points.length;
  const totalSamples = n * SUB_SEGMENTS_PER_SPAN;
  const samples: Vec2[] = new Array(totalSamples + 1);
  const cumLen: number[] = new Array(totalSamples + 1);

  let idx = 0;
  for (let i = 0; i < n; i += 1) {
    const p0 = points[(i - 1 + n) % n];
    const p1 = points[i];
    const p2 = points[(i + 1) % n];
    const p3 = points[(i + 2) % n];
    for (let s = 0; s < SUB_SEGMENTS_PER_SPAN; s += 1) {
      samples[idx] = evalCentripetalCatmullRom(p0, p1, p2, p3, s / SUB_SEGMENTS_PER_SPAN);
      idx += 1;
    }
  }
  samples[totalSamples] = { x: samples[0].x, z: samples[0].z };

  cumLen[0] = 0;
  for (let i = 1; i <= totalSamples; i += 1) {
    const prev = samples[i - 1];
    const curr = samples[i];
    cumLen[i] = cumLen[i - 1] + Math.hypot(curr.x - prev.x, curr.z - prev.z);
  }

  const table: SplineTable = {
    samples,
    cumLen,
    totalLen: cumLen[totalSamples],
  };
  SPLINE_CACHE.set(points, table);
  return table;
}

function sampleTableAtWrappedT(table: SplineTable, tw: number): Vec2 {
  const { samples, cumLen, totalLen } = table;
  if (totalLen <= 1e-9) {
    return { x: samples[0].x, z: samples[0].z };
  }

  const target = tw * totalLen;
  let lo = 0;
  let hi = cumLen.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >>> 1;
    if (cumLen[mid] <= target) {
      lo = mid;
    } else {
      hi = mid;
    }
  }

  const segLen = cumLen[hi] - cumLen[lo];
  const frac = segLen > 1e-9 ? (target - cumLen[lo]) / segLen : 0;
  const a = samples[lo];
  const b = samples[hi];
  return {
    x: a.x + (b.x - a.x) * frac,
    z: a.z + (b.z - a.z) * frac,
  };
}

export function sampleClosedSpline(
  points: readonly Vec2[],
  t: number,
): { x: number; z: number; heading: number } {
  if (points.length === 0) {
    return { x: 0, z: 0, heading: 0 };
  }
  if (points.length === 1) {
    return { x: points[0].x, z: points[0].z, heading: 0 };
  }
  const safeT = Number.isFinite(t) ? t : 0;
  const tw = ((safeT % 1) + 1) % 1;

  if (points.length === 2) {
    const [a, b] = points;
    if (tw < 0.5) {
      const f = tw * 2;
      return {
        x: a.x + (b.x - a.x) * f,
        z: a.z + (b.z - a.z) * f,
        heading: Math.atan2(b.x - a.x, b.z - a.z),
      };
    }
    const f = (tw - 0.5) * 2;
    return {
      x: b.x + (a.x - b.x) * f,
      z: b.z + (a.z - b.z) * f,
      heading: Math.atan2(a.x - b.x, a.z - b.z),
    };
  }

  const table = getSplineTable(points);
  const pos = sampleTableAtWrappedT(table, tw);
  const eps = 1e-4;
  const tPlus = (tw + eps) % 1;
  const tMinus = (tw - eps + 1) % 1;
  const pPlus = sampleTableAtWrappedT(table, tPlus);
  const pMinus = sampleTableAtWrappedT(table, tMinus);
  const heading = Math.atan2(pPlus.x - pMinus.x, pPlus.z - pMinus.z);

  return { x: pos.x, z: pos.z, heading };
}

function createTramStop(id: string, name: string, splineT: number): TramStopDef {
  const sample = sampleClosedSpline(TRAM_LOOP_POINTS, splineT);
  return {
    id,
    name,
    splineT,
    position: {
      x: Number(sample.x.toFixed(3)),
      z: Number(sample.z.toFixed(3)),
    },
  };
}

const TRAM_STOPS: readonly TramStopDef[] = [
  createTramStop('stop_princes_parade', 'Princes Parade Stop', 0.05715),
  createTramStop('stop_market_square', 'Market Square Stop', 0.4461),
  createTramStop('stop_royal_mile', 'Royal Mile & Arch Stop', 0.6939),
  createTramStop('stop_wspu_hq', 'WSPU HQ & Tea Rooms Stop', 0.88195),
];

export const CITY_LAYOUT: CityLayout = {
  districts: DISTRICTS,
  roads: ROADS,
  buildings: BUILDINGS,
  safeHouses: SAFE_HOUSES,
  vehicleSpawns: VEHICLE_SPAWNS,
  tramLoopPoints: TRAM_LOOP_POINTS,
  tramStops: TRAM_STOPS,
  pillarBoxes: PILLAR_BOXES,
  barricadeLines: BARRICADE_LINES,
  playerStart: { x: -212, z: -158 },
  bailHouseRespawn: { x: -157, z: 174 },
  mpStagePos: { x: 148, z: 132 },
  soapboxPos: { x: 124, z: -32 },
  railingsPos: { x: 178, z: 152 },
};

// --- Spatial Queries & Collision Resolution ---

export function getDistrictAt(x: number, z: number): DistrictId {
  const isEast = x >= 0;
  if (z < -100) return isEast ? 'fleet_press' : 'princes_parade';
  if (z < 100) return isEast ? 'market_square' : 'wspu_hq';
  return isEast ? 'parliament_square' : 'royal_mile';
}

function circleIntersectsAABB(x: number, z: number, radius: number, box: AABB2D): boolean {
  if (radius <= 0) {
    return x >= box.minX && x <= box.maxX && z >= box.minZ && z <= box.maxZ;
  }
  const cx = clamp(x, box.minX, box.maxX);
  const cz = clamp(z, box.minZ, box.maxZ);
  const dx = x - cx;
  const dz = z - cz;
  return dx * dx + dz * dz < radius * radius - 1e-9;
}

export function isPointInSolidBuilding(
  x: number,
  z: number,
  radius: number,
  activeAlert: AlertStars = 0,
): boolean {
  const buildings = CITY_LAYOUT.buildings;
  for (let i = 0; i < buildings.length; i += 1) {
    if (circleIntersectsAABB(x, z, radius, buildings[i])) {
      return true;
    }
  }
  if (activeAlert >= 3) {
    const barricades = CITY_LAYOUT.barricadeLines;
    for (let i = 0; i < barricades.length; i += 1) {
      const bar = barricades[i];
      if (activeAlert >= bar.minAlertStars && circleIntersectsAABB(x, z, radius, bar.aabb)) {
        return true;
      }
    }
  }
  return false;
}

function resolveCirclePassAgainstBox(
  pos: { x: number; z: number },
  radius: number,
  box: AABB2D,
): boolean {
  const cx = clamp(pos.x, box.minX, box.maxX);
  const cz = clamp(pos.z, box.minZ, box.maxZ);
  const ox = pos.x - cx;
  const oz = pos.z - cz;
  const dSq = ox * ox + oz * oz;

  if (dSq === 0) {
    // Center lies inside or on AABB face; push out along minimum penetration axis
    const penLeft = pos.x - box.minX + radius;
    const penRight = box.maxX - pos.x + radius;
    const penTop = pos.z - box.minZ + radius;
    const penBottom = box.maxZ - pos.z + radius;
    const minPen = Math.min(penLeft, penRight, penTop, penBottom);

    if (minPen === penLeft) {
      pos.x = box.minX - radius - 1e-5;
    } else if (minPen === penRight) {
      pos.x = box.maxX + radius + 1e-5;
    } else if (minPen === penTop) {
      pos.z = box.minZ - radius - 1e-5;
    } else {
      pos.z = box.maxZ + radius + 1e-5;
    }
    return true;
  }

  const rSq = radius * radius;
  if (dSq < rSq) {
    const d = Math.sqrt(dSq);
    const push = radius - d + 1e-5;
    pos.x += (ox / d) * push;
    pos.z += (oz / d) * push;
    return true;
  }
  return false;
}

const MAX_COLLISION_SUBSTEPS = 4096;
const AABB_RELAXATION_PASSES = 4;

function sanitizeMoveEndpoints(
  prevX: number,
  prevZ: number,
  nextX: number,
  nextZ: number,
): { sx: number; sz: number; tx: number; tz: number; hadInvalidOrClamped: boolean } {
  let hadInvalidOrClamped = false;

  let rawPrevX = prevX;
  if (!Number.isFinite(rawPrevX)) {
    rawPrevX = CITY_LAYOUT.playerStart.x;
    hadInvalidOrClamped = true;
  }
  let rawPrevZ = prevZ;
  if (!Number.isFinite(rawPrevZ)) {
    rawPrevZ = CITY_LAYOUT.playerStart.z;
    hadInvalidOrClamped = true;
  }

  const sx = clamp(rawPrevX, -WORLD_PLAYABLE_LIMIT, WORLD_PLAYABLE_LIMIT);
  const sz = clamp(rawPrevZ, -WORLD_PLAYABLE_LIMIT, WORLD_PLAYABLE_LIMIT);
  if (sx !== rawPrevX || sz !== rawPrevZ) {
    hadInvalidOrClamped = true;
  }

  let rawNextX = nextX;
  if (Number.isNaN(rawNextX)) {
    rawNextX = sx;
    hadInvalidOrClamped = true;
  }
  let rawNextZ = nextZ;
  if (Number.isNaN(rawNextZ)) {
    rawNextZ = sz;
    hadInvalidOrClamped = true;
  }

  const tx = clamp(rawNextX, -WORLD_PLAYABLE_LIMIT, WORLD_PLAYABLE_LIMIT);
  const tz = clamp(rawNextZ, -WORLD_PLAYABLE_LIMIT, WORLD_PLAYABLE_LIMIT);
  if (tx !== rawNextX || tz !== rawNextZ) {
    hadInvalidOrClamped = true;
  }

  return { sx, sz, tx, tz, hadInvalidOrClamped };
}

export function resolveCircleAgainstAABBs(
  prevX: number,
  prevZ: number,
  nextX: number,
  nextZ: number,
  radius: number,
  boxes: readonly AABB2D[],
): { x: number; z: number; collided: boolean } {
  const r = Math.max(0.05, Number.isFinite(radius) ? radius : 0.5);
  const { sx, sz, tx, tz, hadInvalidOrClamped } = sanitizeMoveEndpoints(prevX, prevZ, nextX, nextZ);
  const dx = tx - sx;
  const dz = tz - sz;
  const dist = Math.hypot(dx, dz);
  const maxStep = Math.max(0.25, r * 0.5);
  const steps = Math.max(1, Math.min(MAX_COLLISION_SUBSTEPS, Math.ceil(dist / maxStep)));

  const pos = { x: sx, z: sz };
  let collided = hadInvalidOrClamped;
  let hitBox = false;
  let prevStepX = sx;
  let prevStepZ = sz;

  for (let s = 0; s < steps; s += 1) {
    const targetStepX = s === steps - 1 ? tx : sx + (dx * (s + 1)) / steps;
    const targetStepZ = s === steps - 1 ? tz : sz + (dz * (s + 1)) / steps;
    if (hitBox) {
      pos.x += targetStepX - prevStepX;
      pos.z += targetStepZ - prevStepZ;
    } else {
      pos.x = targetStepX;
      pos.z = targetStepZ;
    }
    prevStepX = targetStepX;
    prevStepZ = targetStepZ;

    for (let pass = 0; pass < AABB_RELAXATION_PASSES; pass += 1) {
      let anyHit = false;
      for (let i = 0; i < boxes.length; i += 1) {
        if (resolveCirclePassAgainstBox(pos, r, boxes[i])) {
          collided = true;
          hitBox = true;
          anyHit = true;
        }
      }
      if (!anyHit) break;
    }

    const clampedX = clamp(pos.x, -WORLD_PLAYABLE_LIMIT, WORLD_PLAYABLE_LIMIT);
    const clampedZ = clamp(pos.z, -WORLD_PLAYABLE_LIMIT, WORLD_PLAYABLE_LIMIT);
    if (clampedX !== pos.x || clampedZ !== pos.z) {
      pos.x = clampedX;
      pos.z = clampedZ;
      collided = true;
      hitBox = true;
    }
  }

  return { x: pos.x, z: pos.z, collided };
}

export function resolveCircleAABB(
  prevX: number,
  prevZ: number,
  nextX: number,
  nextZ: number,
  radius: number,
  activeAlert: AlertStars = 0,
): { x: number; z: number; collided: boolean } {
  const r = Math.max(0.05, Number.isFinite(radius) ? radius : 0.5);
  const { sx, sz, tx, tz, hadInvalidOrClamped } = sanitizeMoveEndpoints(prevX, prevZ, nextX, nextZ);
  const dx = tx - sx;
  const dz = tz - sz;
  const dist = Math.hypot(dx, dz);
  const maxStep = Math.max(0.25, r * 0.5);
  const steps = Math.max(1, Math.min(MAX_COLLISION_SUBSTEPS, Math.ceil(dist / maxStep)));

  const buildings = CITY_LAYOUT.buildings;
  const barricades = CITY_LAYOUT.barricadeLines;
  const checkBarricades = activeAlert >= 3;

  const pos = { x: sx, z: sz };
  let collided = hadInvalidOrClamped;
  let hitBox = false;
  let prevStepX = sx;
  let prevStepZ = sz;

  for (let s = 0; s < steps; s += 1) {
    const targetStepX = s === steps - 1 ? tx : sx + (dx * (s + 1)) / steps;
    const targetStepZ = s === steps - 1 ? tz : sz + (dz * (s + 1)) / steps;
    if (hitBox) {
      pos.x += targetStepX - prevStepX;
      pos.z += targetStepZ - prevStepZ;
    } else {
      pos.x = targetStepX;
      pos.z = targetStepZ;
    }
    prevStepX = targetStepX;
    prevStepZ = targetStepZ;

    for (let pass = 0; pass < AABB_RELAXATION_PASSES; pass += 1) {
      let anyHit = false;
      for (let i = 0; i < buildings.length; i += 1) {
        if (resolveCirclePassAgainstBox(pos, r, buildings[i])) {
          collided = true;
          hitBox = true;
          anyHit = true;
        }
      }
      if (checkBarricades) {
        for (let i = 0; i < barricades.length; i += 1) {
          const bar = barricades[i];
          if (activeAlert >= bar.minAlertStars && resolveCirclePassAgainstBox(pos, r, bar.aabb)) {
            collided = true;
            hitBox = true;
            anyHit = true;
          }
        }
      }
      if (!anyHit) break;
    }

    const clampedX = clamp(pos.x, -WORLD_PLAYABLE_LIMIT, WORLD_PLAYABLE_LIMIT);
    const clampedZ = clamp(pos.z, -WORLD_PLAYABLE_LIMIT, WORLD_PLAYABLE_LIMIT);
    if (clampedX !== pos.x || clampedZ !== pos.z) {
      pos.x = clampedX;
      pos.z = clampedZ;
      collided = true;
      hitBox = true;
    }
  }

  return { x: pos.x, z: pos.z, collided };
}

export function findNearestSafePoint(
  x: number,
  z: number,
  radius: number,
  activeAlert: AlertStars = 0,
): Vec2 {
  const r = Math.max(0.25, Number.isFinite(radius) ? radius : 0.5);
  const sx = clamp(Number.isFinite(x) ? x : CITY_LAYOUT.playerStart.x, -WORLD_PLAYABLE_LIMIT, WORLD_PLAYABLE_LIMIT);
  const sz = clamp(Number.isFinite(z) ? z : CITY_LAYOUT.playerStart.z, -WORLD_PLAYABLE_LIMIT, WORLD_PLAYABLE_LIMIT);

  if (!isPointInSolidBuilding(sx, sz, r, activeAlert)) {
    return { x: sx, z: sz };
  }

  const checkRadius = r + 0.25;
  for (let ring = 1; ring <= 60; ring += 1) {
    const dist = ring * 1.5;
    for (let i = 0; i < 16; i += 1) {
      const angle = (i * Math.PI) / 8;
      const cx = clamp(sx + Math.cos(angle) * dist, -WORLD_PLAYABLE_LIMIT, WORLD_PLAYABLE_LIMIT);
      const cz = clamp(sz + Math.sin(angle) * dist, -WORLD_PLAYABLE_LIMIT, WORLD_PLAYABLE_LIMIT);
      if (!isPointInSolidBuilding(cx, cz, checkRadius, activeAlert)) {
        return { x: cx, z: cz };
      }
    }
  }

  return { x: CITY_LAYOUT.playerStart.x, z: CITY_LAYOUT.playerStart.z };
}
