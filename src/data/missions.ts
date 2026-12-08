import type {
  DistrictId,
  LandmarkId,
  MissionDef,
  MissionId,
  MissionSlot,
  Vec2,
  Vec3,
} from '../types/game';
import {
  CITY_LAYOUT,
  WORLD_PLAYABLE_LIMIT,
  findNearestSafePoint,
  getDistrictAt,
  isPointInSolidBuilding,
} from '../world/cityData';

const SAFE_CLEARANCE = 2.0; // Exceeds required >= 1.5m test threshold
const SAFE_LIMIT = WORLD_PLAYABLE_LIMIT - 5; // 285m (5m inside [-290, +290])

function isValidSpot(
  x: number,
  z: number,
  expectedDistrict: DistrictId,
  clearance = SAFE_CLEARANCE,
): boolean {
  return (
    Math.abs(x) <= SAFE_LIMIT &&
    Math.abs(z) <= SAFE_LIMIT &&
    getDistrictAt(x, z) === expectedDistrict &&
    !isPointInSolidBuilding(x, z, clearance, 0)
  );
}

function ensureClearPos(
  x: number,
  z: number,
  expectedDistrict: DistrictId,
  clearance = SAFE_CLEARANCE,
): Vec2 {
  if (isValidSpot(x, z, expectedDistrict, clearance)) {
    return { x, z };
  }
  const dirs: readonly Vec2[] = [
    { x: 0, z: 1 },
    { x: 0, z: -1 },
    { x: 1, z: 0 },
    { x: -1, z: 0 },
    { x: 1, z: 1 },
    { x: -1, z: 1 },
    { x: 1, z: -1 },
    { x: -1, z: -1 },
  ];
  for (let dist = 4; dist <= 40; dist += 4) {
    for (const d of dirs) {
      const cx = Math.round(x + d.x * dist);
      const cz = Math.round(z + d.z * dist);
      if (isValidSpot(cx, cz, expectedDistrict, clearance)) {
        return { x: cx, z: cz };
      }
    }
  }
  return findNearestSafePoint(x, z, clearance, 0);
}

function safeHousePos(id: 'inglis_bookshop' | 'wspu_tea_rooms'): Vec2 {
  const sh = CITY_LAYOUT.safeHouses.find((s) => s.id === id);
  if (!sh) {
    throw new Error(`Missing SafeHouse in CITY_LAYOUT: ${id}`);
  }
  return ensureClearPos(sh.entryPos.x, sh.entryPos.z, sh.district);
}

function vehicleSpawnPos(
  kind: 'bicycle' | 'motorcar' | 'delivery_van',
  district: DistrictId,
  fallback: Vec2,
): Vec2 {
  const sp =
    CITY_LAYOUT.vehicleSpawns.find((v) => v.kind === kind && v.district === district) ??
    CITY_LAYOUT.vehicleSpawns.find((v) => v.kind === kind);
  return sp
    ? ensureClearPos(sp.position.x, sp.position.z, sp.district)
    : ensureClearPos(fallback.x, fallback.z, district);
}

function landmarkFrontPos(
  landmarkId: LandmarkId,
  expectedDistrict: DistrictId,
  fallback: Vec2,
  preferWest = false,
): Vec2 {
  const b = CITY_LAYOUT.buildings.find((item) => item.landmarkId === landmarkId);
  if (b) {
    const midX = (b.minX + b.maxX) / 2;
    const midZ = (b.minZ + b.maxZ) / 2;
    const candidates: Vec2[] = preferWest
      ? [
          { x: b.minX - 6, z: midZ },
          { x: midX, z: b.maxZ + 6 },
          { x: midX, z: b.minZ - 6 },
          { x: b.maxX + 6, z: midZ },
        ]
      : [
          { x: midX, z: b.maxZ + 6 },
          { x: midX, z: b.minZ - 6 },
          { x: b.minX - 6, z: midZ },
          { x: b.maxX + 6, z: midZ },
        ];
    for (const c of candidates) {
      if (isValidSpot(c.x, c.z, expectedDistrict, SAFE_CLEARANCE)) {
        return { x: Number(c.x.toFixed(1)), z: Number(c.z.toFixed(1)) };
      }
    }
  }
  return ensureClearPos(fallback.x, fallback.z, expectedDistrict);
}

function landmarkVisualPos(landmarkId: LandmarkId, fallback: Vec3): Vec3 {
  const b = CITY_LAYOUT.buildings.find((item) => item.landmarkId === landmarkId);
  if (!b) return fallback;
  return {
    x: Number(((b.minX + b.maxX) / 2).toFixed(1)),
    y: Number(Math.max(10, b.height * 0.72).toFixed(1)),
    z: Number((b.maxZ + 0.35).toFixed(2)),
  };
}

function pillarBoxAt(index: number, fallbackDistrict: DistrictId, fallbackPos: Vec2): {
  district: DistrictId;
  pos: Vec2;
} {
  const pb = CITY_LAYOUT.pillarBoxes[index];
  if (pb) {
    return {
      district: pb.district,
      pos: ensureClearPos(pb.position.x, pb.position.z, pb.district),
    };
  }
  return {
    district: fallbackDistrict,
    pos: ensureClearPos(fallbackPos.x, fallbackPos.z, fallbackDistrict),
  };
}

export const M3_BANNER_STEP_IDS = [
  'm3_s1_banner_clocktower',
  'm3_s2_banner_fleet_press',
  'm3_s3_banner_monument',
] as const;

export interface MinistryWindowDef {
  id: string;
  label: string;
  district: DistrictId;
  /** Exact 3D position of the glass pane on the building facade */
  panePos: Vec3;
  /** Y rotation of the pane (0 = faces north/south along Z, PI/2 = faces east/west along X) */
  rotY: number;
  /** Clear pavement position directly in front of the window */
  interactPos: Vec2;
}

export const MINISTRY_WINDOWS: readonly MinistryWindowDef[] = [
  {
    id: 'win_treasury',
    label: 'Empty Treasury Office Window',
    district: 'parliament_square',
    panePos: { x: 148, y: 2.8, z: 223.7 },
    rotY: 0,
    interactPos: ensureClearPos(148, 217, 'parliament_square'),
  },
  {
    id: 'win_ministry_west',
    label: 'Empty West Ministry Shopfront',
    district: 'parliament_square',
    panePos: { x: 52, y: 2.8, z: 223.7 },
    rotY: 0,
    interactPos: ensureClearPos(52, 217, 'parliament_square'),
  },
  {
    id: 'win_chancery',
    label: 'Empty Chancery Office Window',
    district: 'parliament_square',
    panePos: { x: 52, y: 2.8, z: 178.3 },
    rotY: 0,
    interactPos: ensureClearPos(52, 185, 'parliament_square'),
  },
  {
    id: 'win_market_tax',
    label: 'Empty Market Tax Office Window',
    district: 'market_square',
    panePos: { x: 148, y: 2.8, z: 27.7 },
    rotY: 0,
    interactPos: ensureClearPos(148, 21, 'market_square'),
  },
  {
    id: 'win_fleet_censor',
    label: 'Empty Press Censor Window',
    district: 'fleet_press',
    panePos: { x: 38, y: 2.8, z: -178.3 },
    rotY: 0,
    interactPos: ensureClearPos(38, -185, 'fleet_press'),
  },
  {
    id: 'win_princes_office',
    label: 'Empty Government Rates Window',
    district: 'princes_parade',
    panePos: { x: -53, y: 2.8, z: -223.7 },
    rotY: 0,
    interactPos: ensureClearPos(-53, -217, 'princes_parade'),
  },
];

function ministryWindowPos(windowId: string): Vec2 {
  const found = MINISTRY_WINDOWS.find((w) => w.id === windowId);
  if (!found) {
    throw new Error(`Missing MinistryWindowDef: ${windowId}`);
  }
  return found.interactPos;
}

const pb0 = pillarBoxAt(0, 'market_square', { x: 114, z: -86 });
const pb1 = pillarBoxAt(1, 'market_square', { x: 180, z: -20 });
const pb2 = pillarBoxAt(2, 'fleet_press', { x: 116, z: -120 });
const pb3 = pillarBoxAt(3, 'princes_parade', { x: -116, z: -180 });

export const MISSIONS: readonly MissionDef[] = [
  // Slot 1 — Main Intro
  {
    id: 'm1_hot_off_press',
    slot: 1,
    title: 'Hot Off the Press',
    subtitle: 'Deliver Votes for Women Across the City',
    path: 'joint',
    giver: 'inglis',
    giverName: 'Dr Elsie Inglis',
    briefingLines: [
      'Welcome to 1909! Thousands of Scottish and UK women are campaigning for the right to vote.',
      'Borrow a Safety Bicycle outside my Bookshop, collect fresh Votes for Women leaflets at Fleet Press Hall, and share them with 8 citizens in Market Square.',
      'Then cycle back here to Princes Parade so we can plan our next move together!',
    ],
    historicalNote:
      'In 1909, volunteers sold and handed out thousands of copies of Votes for Women and The Common Cause on busy street corners to explain why women deserved equal voting rights.',
    startPos: safeHousePos('inglis_bookshop'),
    steps: [
      {
        id: 'm1_s1_borrow_bike',
        kind: 'enter_vehicle',
        instruction: "Borrow a Safety Bicycle outside Dr Elsie Inglis's Bookshop (press F).",
        district: 'princes_parade',
        interactPos: vehicleSpawnPos('bicycle', 'princes_parade', { x: -200, z: -155 }),
        radius: 9,
        requiredVehicle: 'bicycle',
        supportDelta: 0,
        pressDelta: 0,
        beaconColor: 'gold',
      },
      {
        id: 'm1_s2_collect_bundles',
        kind: 'interact_point',
        instruction: 'Ride to Fleet Press Hall in the north-east and pick up the leaflet bundles (press E).',
        district: 'fleet_press',
        interactPos: landmarkFrontPos('fleet_press_hall', 'fleet_press', { x: 200, z: -180 }),
        radius: 9,
        supportDelta: 2,
        pressDelta: 2,
        beaconColor: 'gold',
      },
      {
        id: 'm1_s3_hand_leaflets',
        kind: 'rally_citizens',
        instruction: 'Cycle to Market Square and hand leaflets to 8 Edwardian citizens (press E near passers-by).',
        district: 'market_square',
        interactPos: ensureClearPos(CITY_LAYOUT.soapboxPos.x, CITY_LAYOUT.soapboxPos.z, 'market_square'),
        radius: 48,
        requiredCount: 8,
        supportDelta: 4,
        pressDelta: 0,
        beaconColor: 'gold',
      },
      {
        id: 'm1_s4_return_bookshop',
        kind: 'reach_location',
        instruction: "Return to Dr Elsie Inglis's Bookshop in Princes Parade to report your progress.",
        district: 'princes_parade',
        interactPos: safeHousePos('inglis_bookshop'),
        radius: 9,
        supportDelta: 2,
        pressDelta: 0,
        beaconColor: 'gold',
      },
    ],
    rewardSupport: 8,
    rewardPress: 4,
    newspaperKey: 'm1_hot_off_press',
  },

  // Slot 2A — Suffragist Branch
  {
    id: 'm2_suffragist',
    slot: 2,
    title: 'Voice of the People',
    subtitle: 'Suffragist Path — Petitions & Soapbox Speech',
    path: 'suffragist',
    giver: 'inglis',
    giverName: 'Dr Elsie Inglis',
    briefingLines: [
      'We suffragists believe patient, lawful persuasion wins lasting hearts and minds across Scotland and Britain.',
      'Stroll through Princes Gardens to gather 10 petition signatures from citizens, then head to the Soapbox Podium in Market Square.',
      'Give a clear, inspiring speech in rhythm to rally the crowd peacefully — with zero trouble from the Bobbies!',
    ],
    historicalNote:
      "Dr Elsie Inglis and Millicent Fawcett's NUWSS suffragists organised huge petitions, town-hall debates, and open-air soapbox speeches to prove ordinary citizens supported votes for women.",
    startPos: ensureClearPos(-185, -200, 'princes_parade'),
    steps: [
      {
        id: 'm2a_s1_petitions',
        kind: 'rally_citizens',
        instruction: 'Gather 10 petition signatures from citizens in Princes Gardens (press E near passers-by).',
        district: 'princes_parade',
        interactPos: ensureClearPos(-145, -200, 'princes_parade'),
        radius: 52,
        requiredCount: 10,
        supportDelta: 6,
        pressDelta: 1,
        beaconColor: 'green',
      },
      {
        id: 'm2a_s2_reach_soapbox',
        kind: 'reach_location',
        instruction: 'Travel to the Soapbox Podium in Market Square.',
        district: 'market_square',
        interactPos: ensureClearPos(CITY_LAYOUT.soapboxPos.x, CITY_LAYOUT.soapboxPos.z, 'market_square'),
        radius: 9,
        supportDelta: 0,
        pressDelta: 0,
        beaconColor: 'green',
      },
      {
        id: 'm2a_s3_soapbox_speech',
        kind: 'chant_challenge',
        instruction: 'Deliver your soapbox speech! Press Space 4 times in rhythm to win over Market Square.',
        district: 'market_square',
        interactPos: ensureClearPos(CITY_LAYOUT.soapboxPos.x, CITY_LAYOUT.soapboxPos.z, 'market_square'),
        radius: 11,
        requiredCount: 4,
        supportDelta: 6,
        pressDelta: 1,
        beaconColor: 'green',
      },
    ],
    rewardSupport: 10,
    rewardPress: 2,
    newspaperKey: 'm2_suffragist',
  },

  // Slot 2B — Suffragette Branch
  {
    id: 'm2_suffragette',
    slot: 2,
    title: 'Voice of the People',
    subtitle: 'Suffragette Path — Megaphone at Parliament',
    path: 'suffragette',
    giver: 'pankhurst',
    giverName: 'Emmeline Pankhurst',
    briefingLines: [
      'Polite letters have been ignored for forty years! Our motto is Deeds, Not Words — and today we put votes for women on every front page.',
      "Borrow our WSPU 1910 Open-Top Motorcar, drive to Parliament Square, and interrupt the MP's speech with a bold megaphone question.",
      "Inspector MacLeod's Bobbies will blow their whistles — make a clean, peaceful getaway to a Safe House, tram, or quiet side street!",
    ],
    historicalNote:
      "WSPU suffragettes famously asked 'Will the Liberal Government give votes to women?' at political meetings, keeping suffrage in the daily newspapers without harming anyone.",
    startPos: safeHousePos('wspu_tea_rooms'),
    steps: [
      {
        id: 'm2b_s1_board_motorcar',
        kind: 'enter_vehicle',
        instruction: 'Board the WSPU 1910 Open-Top Motorcar at WSPU HQ depot (press F).',
        district: 'wspu_hq',
        interactPos: vehicleSpawnPos('motorcar', 'wspu_hq', { x: -200, z: 25 }),
        radius: 9,
        requiredVehicle: 'motorcar',
        supportDelta: 0,
        pressDelta: 0,
        beaconColor: 'purple',
      },
      {
        id: 'm2b_s2_drive_parliament',
        kind: 'reach_location',
        instruction: 'Drive the WSPU Motorcar to the MP Speech Stage in Parliament Square.',
        district: 'parliament_square',
        interactPos: ensureClearPos(CITY_LAYOUT.mpStagePos.x, CITY_LAYOUT.mpStagePos.z, 'parliament_square'),
        radius: 15,
        supportDelta: 0,
        pressDelta: 2,
        beaconColor: 'purple',
      },
      {
        id: 'm2b_s3_megaphone',
        kind: 'interact_point',
        instruction: "Enter the Houses of Parliament Debating Chamber (press E) to interrupt the MP's speech!",
        district: 'parliament_square',
        interactPos: ensureClearPos(CITY_LAYOUT.mpStagePos.x, CITY_LAYOUT.mpStagePos.z, 'parliament_square'),
        radius: 10,
        alertOnComplete: 2,
        supportDelta: 2,
        pressDelta: 8,
        beaconColor: 'purple',
        indoorScene: 'parliament',
      },
      {
        id: 'm2b_s4_escape_chase',
        kind: 'escape_heat',
        instruction: 'Escape the 2-star Constable chase! Break sight for 12s, hop a tram, or duck into a Safe House.',
        district: 'wspu_hq',
        interactPos: safeHousePos('wspu_tea_rooms'),
        radius: 12,
        supportDelta: 0,
        pressDelta: 2,
        beaconColor: 'purple',
      },
    ],
    rewardSupport: 2,
    rewardPress: 10,
    newspaperKey: 'm2_suffragette',
  },

  // Slot 3 — Main / Joint Campaign
  {
    id: 'm3_deeds_on_skyline',
    slot: 3,
    title: 'Deeds on the Skyline',
    subtitle: 'Unfurl Three Giant Banners Above the City',
    path: 'joint',
    giver: 'dunlop',
    giverName: 'Marion Wallace Dunlop',
    briefingLines: [
      'As an artist, I know a bold purple, white, and green banner speaks louder than a hundred speeches!',
      "Help me unfurl three giant 'VOTES FOR WOMEN' banners across the skyline: at Market Clocktower, Fleet Press Hall, and Princes Gothic Monument.",
      'Bobbies will spot our skyline colours and give chase, so keep an eye on the radar and slip safely away once all three fly high!',
    ],
    historicalNote:
      'Scottish artist Marion Wallace Dunlop designed famous suffrage banners and campaigned with creative, peaceful spectacle to make the movement impossible to ignore.',
    startPos: landmarkFrontPos('fleet_press_hall', 'fleet_press', { x: 200, z: -180 }),
    steps: [
      {
        id: M3_BANNER_STEP_IDS[0],
        kind: 'interact_point',
        instruction: "Unfurl the giant 'VOTES FOR WOMEN' banner on Market Clocktower (press E).",
        district: 'market_square',
        interactPos: landmarkFrontPos('market_clocktower', 'market_square', { x: 200, z: 25 }),
        visualPos: landmarkVisualPos('market_clocktower', { x: 149, y: 23, z: -43.65 }),
        radius: 9,
        alertOnComplete: 1,
        supportDelta: 1,
        pressDelta: 4,
        beaconColor: 'gold',
        requiresTimingBar: true,
        timingLabel: 'Hoist Clocktower Banner!',
      },
      {
        id: M3_BANNER_STEP_IDS[1],
        kind: 'interact_point',
        instruction: 'Unfurl the second giant banner on Fleet Press Hall (press E).',
        district: 'fleet_press',
        interactPos: landmarkFrontPos('fleet_press_hall', 'fleet_press', { x: 200, z: -180 }),
        visualPos: landmarkVisualPos('fleet_press_hall', { x: 147, y: 15.8, z: -135.65 }),
        radius: 9,
        alertOnComplete: 2,
        supportDelta: 1,
        pressDelta: 4,
        beaconColor: 'gold',
        requiresTimingBar: true,
        timingLabel: 'Hoist Fleet Press Banner!',
      },
      {
        id: M3_BANNER_STEP_IDS[2],
        kind: 'interact_point',
        instruction: 'Unfurl the third giant banner on Princes Gothic Monument (press E).',
        district: 'princes_parade',
        interactPos: landmarkFrontPos('princes_monument', 'princes_parade', { x: -200, z: -180 }),
        visualPos: landmarkVisualPos('princes_monument', { x: -147, y: 24.5, z: -137.65 }),
        radius: 9,
        alertOnComplete: 2,
        supportDelta: 2,
        pressDelta: 4,
        beaconColor: 'gold',
        requiresTimingBar: true,
        timingLabel: 'Hoist Princes Monument Banner!',
      },
      {
        id: 'm3_s4_evade_bobbies',
        kind: 'escape_heat',
        instruction: 'Evade the patrolling Bobbies! Break sight for 12s, hop a tram, or duck into the Bookshop Safe House.',
        district: 'princes_parade',
        interactPos: safeHousePos('inglis_bookshop'),
        radius: 12,
        supportDelta: 0,
        pressDelta: 0,
        beaconColor: 'gold',
      },
    ],
    rewardSupport: 4,
    rewardPress: 6,
    newspaperKey: 'm3_deeds_on_skyline',
  },

  // Slot 4A — Suffragist Branch
  {
    id: 'm4_suffragist',
    slot: 4,
    title: 'The Pillar-Box & The Petition',
    subtitle: 'Suffragist Path — Unite the Guilds & Tea Rooms',
    path: 'suffragist',
    giver: 'inglis',
    giverName: 'Dr Elsie Inglis',
    briefingLines: [
      'Our Grand March needs every community in the city — teachers, printers, fishwives, and university graduates standing side by side.',
      'Borrow the Campaign Motorcar and drive to four trade guilds and tea rooms across the city to recruit their contingents.',
      'Every group you invite adds dozens of peaceful marchers to our historic procession!',
    ],
    historicalNote:
      'The 1909 Edinburgh Gude Cause Procession and 1911 Coronation Procession succeeded because guilds, working women, teachers, and doctors marched together in organised sections.',
    startPos: ensureClearPos(-200, -140, 'princes_parade'),
    steps: [
      {
        id: 'm4a_s1_board_motorcar',
        kind: 'enter_vehicle',
        instruction: 'Board the WSPU Campaign Motorcar at WSPU HQ depot (press F).',
        district: 'wspu_hq',
        interactPos: vehicleSpawnPos('motorcar', 'wspu_hq', { x: -200, z: 25 }),
        radius: 9,
        requiredVehicle: 'motorcar',
        supportDelta: 0,
        pressDelta: 0,
        beaconColor: 'green',
      },
      {
        id: 'm4a_s2_guild_printers',
        kind: 'interact_point',
        instruction: "Drive to the Printers' Guild in Fleet Press Quarter and recruit their march contingent (press E).",
        district: 'fleet_press',
        interactPos: ensureClearPos(100, -200, 'fleet_press'),
        radius: 10,
        supportDelta: 3,
        pressDelta: 1,
        beaconColor: 'green',
      },
      {
        id: 'm4a_s3_guild_tea_rooms',
        kind: 'interact_point',
        instruction: "Visit the WSPU Tea Rooms to recruit the Scottish Teachers' contingent (press E).",
        district: 'wspu_hq',
        interactPos: safeHousePos('wspu_tea_rooms'),
        radius: 10,
        supportDelta: 3,
        pressDelta: 0,
        beaconColor: 'green',
      },
      {
        id: 'm4a_s4_guild_market',
        kind: 'interact_point',
        instruction: 'Drive to Market Guildhall in Market Square to recruit the Fishwives & Traders (press E).',
        district: 'market_square',
        interactPos: ensureClearPos(200, -45, 'market_square'),
        radius: 10,
        supportDelta: 3,
        pressDelta: 1,
        beaconColor: 'green',
      },
      {
        id: 'm4a_s5_guild_royal_mile',
        kind: 'interact_point',
        instruction: 'Drive to Royal Mile Hall to recruit the Edinburgh University Graduates (press E).',
        district: 'royal_mile',
        interactPos: ensureClearPos(-100, 200, 'royal_mile'),
        radius: 10,
        supportDelta: 3,
        pressDelta: 0,
        beaconColor: 'green',
      },
    ],
    rewardSupport: 10,
    rewardPress: 2,
    newspaperKey: 'm4_suffragist',
  },

  // Slot 4B — Suffragette Branch
  {
    id: 'm4_suffragette',
    slot: 4,
    title: 'The Pillar-Box & The Petition',
    subtitle: 'Suffragette Path — Pillar-Box Pamphlet Raid & Railings',
    path: 'suffragette',
    giver: 'pankhurst',
    giverName: 'Emmeline Pankhurst',
    briefingLines: [
      'The newspapers have gone quiet again — it is time for bold, non-violent civil disobedience they cannot possibly overlook!',
      "Carry out a peaceful Pillar-Box Pamphlet Raid by stuffing 'Votes for Women' leaflets into four red pillar boxes across town.",
      'Then march to Parliament Railings, chain yourself to the iron gates, and lead 6 rhythmic chants under 4-star Constable Alert!',
    ],
    historicalNote:
      "Suffragettes chained themselves to the railings of Downing Street and Parliament so they could keep speaking and chanting 'Votes for Women!' in front of reporters before constables unlocked the chains.",
    startPos: safeHousePos('wspu_tea_rooms'),
    steps: [
      {
        id: 'm4b_s1_pillar_1',
        kind: 'interact_point',
        instruction: "Stuff non-violent 'Votes for Women' pamphlets into Red Pillar Box #1 (press E).",
        district: pb0.district,
        interactPos: pb0.pos,
        radius: 8,
        alertOnComplete: 1,
        supportDelta: 0,
        pressDelta: 2,
        beaconColor: 'purple',
      },
      {
        id: 'm4b_s2_pillar_2',
        kind: 'interact_point',
        instruction: "Stuff 'Votes for Women' pamphlets into Red Pillar Box #2 (press E).",
        district: pb1.district,
        interactPos: pb1.pos,
        radius: 8,
        alertOnComplete: 2,
        supportDelta: 0,
        pressDelta: 2,
        beaconColor: 'purple',
      },
      {
        id: 'm4b_s3_pillar_3',
        kind: 'interact_point',
        instruction: "Stuff 'Votes for Women' pamphlets into Red Pillar Box #3 (press E).",
        district: pb2.district,
        interactPos: pb2.pos,
        radius: 8,
        alertOnComplete: 2,
        supportDelta: 0,
        pressDelta: 2,
        beaconColor: 'purple',
      },
      {
        id: 'm4b_s4_pillar_4',
        kind: 'interact_point',
        instruction: "Stuff 'Votes for Women' pamphlets into Red Pillar Box #4 (press E) — 3-star Alert!",
        district: pb3.district,
        interactPos: pb3.pos,
        radius: 8,
        alertOnComplete: 3,
        supportDelta: 0,
        pressDelta: 2,
        beaconColor: 'purple',
      },
      {
        id: 'm4b_s5_parliament_railings',
        kind: 'chant_challenge',
        instruction: 'Chain to Parliament Railings and lead 6 rhythmic chants (press Space) under 4-star Alert!',
        district: 'parliament_square',
        interactPos: ensureClearPos(CITY_LAYOUT.railingsPos.x, CITY_LAYOUT.railingsPos.z, 'parliament_square'),
        radius: 11,
        requiredCount: 6,
        alertOnComplete: 4,
        supportDelta: 2,
        pressDelta: 4,
        beaconColor: 'purple',
      },
    ],
    rewardSupport: 2,
    rewardPress: 10,
    newspaperKey: 'm4_suffragette',
  },

  // Slot 5 — 1911 Twilight Census Boycott
  {
    id: 'm5_census_boycott',
    slot: 5,
    title: 'No Vote, No Census! (1911)',
    subtitle: 'Gather Boycotters Under Twilight Gaslamps for the All-Night Vigil',
    path: 'joint',
    giver: 'inglis',
    giverName: 'Dr Elsie Inglis & Marion Wallace Dunlop',
    atmosphere: 'twilight',
    briefingLines: [
      'It is the night of 2 April 1911! Tonight the Government is counting every household in the official Census — yet still refuses women the vote.',
      'Our motto tonight is "If women do not count, neither shall they be counted!" Visit four tea rooms and boarding houses across the twilight city to invite women to stay out all night.',
      'Slip past the evening patrols and gather at Princes Gardens Bandstand for a peaceful lantern-lit Vigil!',
    ],
    historicalNote:
      'In April 1911, thousands of suffragists and suffragettes across Edinburgh, Glasgow, and London boycotted the UK Census by holding all-night parties, concerts, and vigils away from home.',
    startPos: safeHousePos('wspu_tea_rooms'),
    steps: [
      {
        id: 'm5c_s1_tearooms',
        kind: 'interact_point',
        instruction: 'Enter the WSPU Tea Rooms Parlor (press E) to plan the 1911 Census Boycott!',
        district: 'wspu_hq',
        interactPos: safeHousePos('wspu_tea_rooms'),
        radius: 9,
        supportDelta: 2,
        pressDelta: 1,
        beaconColor: 'gold',
        indoorScene: 'tea_rooms',
      },
      {
        id: 'm5c_s2_bookshop',
        kind: 'interact_point',
        instruction: "Visit Dr Elsie Inglis's Bookshop to gather Scottish writers for the Vigil (press E).",
        district: 'princes_parade',
        interactPos: safeHousePos('inglis_bookshop'),
        radius: 9,
        supportDelta: 2,
        pressDelta: 1,
        beaconColor: 'gold',
      },
      {
        id: 'm5c_s3_royal_mile',
        kind: 'interact_point',
        instruction: 'Invite the Royal Mile boarding-house weavers under the gaslamps (press E).',
        district: 'royal_mile',
        interactPos: ensureClearPos(-110, 200, 'royal_mile'),
        radius: 10,
        alertOnComplete: 1,
        supportDelta: 2,
        pressDelta: 2,
        beaconColor: 'gold',
      },
      {
        id: 'm5c_s4_market_house',
        kind: 'interact_point',
        instruction: 'Gather the Market Square boarding-house residents before midnight (press E).',
        district: 'market_square',
        interactPos: ensureClearPos(105, 0, 'market_square'),
        radius: 10,
        alertOnComplete: 2,
        supportDelta: 2,
        pressDelta: 2,
        beaconColor: 'gold',
      },
      {
        id: 'm5c_s5_twilight_vigil',
        kind: 'chant_challenge',
        instruction: 'Reach Princes Gardens Bandstand and lead 4 chants ("No Vote, No Census!" — press Space)!',
        district: 'princes_parade',
        interactPos: ensureClearPos(-145, -198, 'princes_parade'),
        radius: 14,
        requiredCount: 4,
        alertOnComplete: 0,
        supportDelta: 4,
        pressDelta: 2,
        beaconColor: 'gold',
      },
    ],
    rewardSupport: 6,
    rewardPress: 4,
    newspaperKey: 'm5_census_boycott',
  },

  // Slot 6A — Suffragist Branch (1912)
  {
    id: 'm6_chalk_boycott',
    slot: 6,
    title: 'The Great Chalk & Boycott Campaign',
    subtitle: 'Suffragist Path (1912) — Pavement Chalking & Open-Air Rally',
    path: 'suffragist',
    giver: 'inglis',
    giverName: 'Dr Elsie Inglis',
    briefingLines: [
      'In 1912, parliament delayed the Conciliation Bill once again. Some campaigners are turning to broken windows — but I believe creative, peaceful persuasion wins lasting public sympathy.',
      'Take white and purple chalk across four busy squares and write "VOTES FOR WOMEN!" on the flagstones (press C or E) to announce our public boycott and town-hall rally.',
      'Then speak at the Market Square Soapbox to turn curiosity into steady, unshakeable Public Support!',
    ],
    historicalNote:
      'Scottish suffragists famously chalked meeting times and slogans onto Edinburgh and Glasgow pavements so workers and shoppers saw the cause under their feet every morning.',
    startPos: safeHousePos('inglis_bookshop'),
    steps: [
      {
        id: 'm6a_s1_chalk_princes',
        kind: 'interact_point',
        instruction: 'Chalk "VOTES FOR WOMEN!" on the flagstones along Princes Parade (press C or E).',
        district: 'princes_parade',
        interactPos: ensureClearPos(-185, -200, 'princes_parade'),
        radius: 10,
        supportDelta: 3,
        pressDelta: 1,
        beaconColor: 'green',
        chalkAction: true,
      },
      {
        id: 'm6a_s2_chalk_market',
        kind: 'interact_point',
        instruction: 'Chalk slogans and paste posters across Market Square flagstones (press C or E).',
        district: 'market_square',
        interactPos: ensureClearPos(148, -10, 'market_square'),
        radius: 10,
        supportDelta: 3,
        pressDelta: 1,
        beaconColor: 'green',
        chalkAction: true,
      },
      {
        id: 'm6a_s3_chalk_fleet',
        kind: 'interact_point',
        instruction: 'Chalk meeting notices outside Fleet Press Hall (press C or E).',
        district: 'fleet_press',
        interactPos: landmarkFrontPos('fleet_press_hall', 'fleet_press', { x: 147, z: -130 }),
        radius: 10,
        supportDelta: 3,
        pressDelta: 1,
        beaconColor: 'green',
        chalkAction: true,
      },
      {
        id: 'm6a_s4_chalk_mile',
        kind: 'interact_point',
        instruction: 'Chalk rally invitations along the Royal Mile cobbles (press C or E).',
        district: 'royal_mile',
        interactPos: ensureClearPos(-100, 195, 'royal_mile'),
        radius: 10,
        supportDelta: 3,
        pressDelta: 1,
        beaconColor: 'green',
        chalkAction: true,
      },
      {
        id: 'm6a_s5_rally_soapbox',
        kind: 'chant_challenge',
        instruction: 'Lead 4 peaceful chants at the Market Square Soapbox Podium (press Space)!',
        district: 'market_square',
        interactPos: ensureClearPos(CITY_LAYOUT.soapboxPos.x, CITY_LAYOUT.soapboxPos.z, 'market_square'),
        radius: 12,
        requiredCount: 4,
        supportDelta: 4,
        pressDelta: 1,
        beaconColor: 'green',
      },
    ],
    rewardSupport: 10,
    rewardPress: 3,
    newspaperKey: 'm6_chalk_boycott',
  },

  // Slot 6B — Suffragette Branch (1912)
  {
    id: 'm6_broken_pane',
    slot: 6,
    title: 'Argument of the Broken Pane',
    subtitle: 'Suffragette Path (1912) — Empty Ministry Windows & Kiosk Disguise',
    path: 'suffragette',
    giver: 'pankhurst',
    giverName: 'Emmeline Pankhurst',
    briefingLines: [
      'In March 1912, after Parliament blocked women\'s suffrage yet again, the WSPU made a dramatic, hotly debated decision: breaking empty government shopfront windows with paper-wrapped stones.',
      'Remember our strict rule: NEVER harm any person — target only the four marked EMPTY Ministry windows (press Q or E). Every pane boosts Press Coverage, though Public Support dips as citizens debate our tactics.',
      'Inspector MacLeod will sound a 3-star Alert! Duck into a Newspaper Kiosk (press E) to swap hats and shed a star, or race to a Safe House!',
    ],
    historicalNote:
      'Emmeline Pankhurst called the 1912 window campaign "the argument of the broken pane", arguing glass could be replaced while denied rights could not — yet many suffragists disagreed, creating a real historical debate.',
    startPos: ensureClearPos(100, 200, 'parliament_square'),
    steps: [
      {
        id: 'm6b_s1_win_treasury',
        kind: 'interact_point',
        instruction: 'Toss a paper-wrapped "Votes for Women" stone at the empty Treasury Office window (press Q or E).',
        district: 'parliament_square',
        interactPos: ministryWindowPos('win_treasury'),
        radius: 9,
        alertOnComplete: 2,
        supportDelta: -2,
        pressDelta: 4,
        beaconColor: 'purple',
        windowTargetId: 'win_treasury',
      },
      {
        id: 'm6b_s2_win_ministry',
        kind: 'interact_point',
        instruction: 'Break the empty West Ministry shopfront pane with a paper-wrapped stone (press Q or E).',
        district: 'parliament_square',
        interactPos: ministryWindowPos('win_ministry_west'),
        radius: 9,
        alertOnComplete: 2,
        supportDelta: -2,
        pressDelta: 4,
        beaconColor: 'purple',
        windowTargetId: 'win_ministry_west',
      },
      {
        id: 'm6b_s3_win_chancery',
        kind: 'interact_point',
        instruction: 'Break the empty Chancery Office pane (press Q or E) — triggers 3-star Alert!',
        district: 'parliament_square',
        interactPos: ministryWindowPos('win_chancery'),
        radius: 9,
        alertOnComplete: 3,
        supportDelta: -2,
        pressDelta: 4,
        beaconColor: 'purple',
        windowTargetId: 'win_chancery',
      },
      {
        id: 'm6b_s4_win_market',
        kind: 'interact_point',
        instruction: 'Break the empty Market Tax Office pane in Market Square (press Q or E).',
        district: 'market_square',
        interactPos: ministryWindowPos('win_market_tax'),
        radius: 9,
        alertOnComplete: 3,
        supportDelta: -2,
        pressDelta: 4,
        beaconColor: 'purple',
        windowTargetId: 'win_market_tax',
      },
      {
        id: 'm6b_s5_escape_kiosk',
        kind: 'escape_heat',
        instruction: 'Escape the 3-star chase! Swap hats at a Newspaper Kiosk (E), hop a tram, or reach WSPU Tea Rooms.',
        district: 'wspu_hq',
        interactPos: safeHousePos('wspu_tea_rooms'),
        radius: 12,
        supportDelta: 0,
        pressDelta: 2,
        beaconColor: 'purple',
      },
    ],
    rewardSupport: 0,
    rewardPress: 12,
    newspaperKey: 'm6_broken_pane',
  },

  // Slot 7 — 1913 Underground Press
  {
    id: 'm7_underground_press',
    slot: 7,
    title: 'The Underground Press (1913)',
    subtitle: 'Smuggle Printing Plates & Shower Leaflets From the Open-Top Tram',
    path: 'joint',
    giver: 'dunlop',
    giverName: 'Marion Wallace Dunlop',
    briefingLines: [
      'Authorities have raided Fleet Press to stop our newspaper from going to print — so tonight we are taking our press underground!',
      'Borrow the Press Delivery Van, rescue the copper printing plates from Fleet Press Hall, and slip past patrolling Bobbies to our secret Royal Mile cellar.',
      'Time the printing press cleanly, then hop aboard an open-top Double-Decker Tram and toss fluttering leaflets (press G or E) across Princes Parade!',
    ],
    historicalNote:
      'When police raided WSPU offices in 1913, printers and volunteers secretly moved presses from cellar to cellar so The Suffragette never missed a single weekly edition.',
    startPos: vehicleSpawnPos('delivery_van', 'fleet_press', { x: 112, z: -150 }),
    steps: [
      {
        id: 'm7_s1_board_van',
        kind: 'enter_vehicle',
        instruction: 'Board the Fleet Press Delivery Van in Fleet Press Quarter (press F).',
        district: 'fleet_press',
        interactPos: vehicleSpawnPos('delivery_van', 'fleet_press', { x: 112, z: -150 }),
        radius: 10,
        requiredVehicle: 'delivery_van',
        supportDelta: 0,
        pressDelta: 0,
        beaconColor: 'gold',
      },
      {
        id: 'm7_s2_fetch_plates',
        kind: 'interact_point',
        instruction: 'Collect the copper printing plates outside Fleet Press Hall (press E in the van).',
        district: 'fleet_press',
        interactPos: landmarkFrontPos('fleet_press_hall', 'fleet_press', { x: 147, z: -130 }),
        radius: 11,
        requiredVehicle: 'delivery_van',
        alertOnComplete: 2,
        supportDelta: 0,
        pressDelta: 3,
        beaconColor: 'gold',
      },
      {
        id: 'm7_s3_run_press',
        kind: 'interact_point',
        instruction: 'Enter the secret Royal Mile Printing Cellar (press E) to run the underground press!',
        district: 'royal_mile',
        interactPos: ensureClearPos(-110, 198, 'royal_mile'),
        radius: 11,
        supportDelta: 2,
        pressDelta: 4,
        beaconColor: 'gold',
        requiresTimingBar: true,
        timingLabel: 'Run the Secret Printing Press!',
        indoorScene: 'press_cellar',
      },
      {
        id: 'm7_s4_board_tram',
        kind: 'enter_vehicle',
        instruction: 'Hop aboard an open-top Double-Decker Tram on the main boulevard loop (press F).',
        district: 'princes_parade',
        interactPos: ensureClearPos(-200, -145, 'princes_parade'),
        radius: 15,
        requiredVehicle: 'tram',
        supportDelta: 0,
        pressDelta: 0,
        beaconColor: 'gold',
      },
      {
        id: 'm7_s5_tram_leaflets',
        kind: 'interact_point',
        instruction: 'Shower fluttering leaflets from the open-top tram along Princes Parade (press G or E)!',
        district: 'princes_parade',
        interactPos: ensureClearPos(-140, -200, 'princes_parade'),
        radius: 75,
        requiredVehicle: 'tram',
        alertOnComplete: 0,
        supportDelta: 4,
        pressDelta: 4,
        beaconColor: 'gold',
        leafletAction: true,
      },
    ],
    rewardSupport: 6,
    rewardPress: 6,
    newspaperKey: 'm7_underground_press',
  },

  // Slot 8 — Joint Prep (original ID preserved for compatibility)
  {
    id: 'm5_breaking_cordon',
    slot: 8,
    title: 'Breaking the Cordon',
    subtitle: 'Smuggle the Gude Cause Silk Banner to the Assembly Arch',
    path: 'joint',
    giver: 'inglis',
    giverName: 'Dr Elsie Inglis & Emmeline Pankhurst',
    briefingLines: [
      'Suffragists and Suffragettes are uniting for the Grand March — but Inspector MacLeod has cordoned off the main central boulevard!',
      'Collect the embroidered Gude Cause Silk Banner from WSPU HQ right away.',
      'Outsmart the cordon by hopping aboard a live Double-Decker Tram or weaving through the narrow Royal Mile alleys to reach the Assembly Arch!',
    ],
    historicalNote:
      "Scottish and British societies often joined together for major marches, carrying hand-stitched silk banners embroidered with mottos like 'A Gude Cause Maks a Strong Arm'.",
    startPos: safeHousePos('wspu_tea_rooms'),
    steps: [
      {
        id: 'm5_s1_collect_banner',
        kind: 'interact_point',
        instruction: 'Collect the embroidered Gude Cause Silk Banner at the west boulevard gate of WSPU HQ (press E).',
        district: 'wspu_hq',
        interactPos: landmarkFrontPos('wspu_hq', 'wspu_hq', { x: -200, z: 0 }, true),
        radius: 9,
        alertOnComplete: 2,
        supportDelta: 2,
        pressDelta: 2,
        beaconColor: 'gold',
      },
      {
        id: 'm5_s2_smuggle_arch',
        kind: 'reach_location',
        instruction: "Smuggle the Silk Banner past Inspector MacLeod's cordon to the Assembly Arch via Tram or Royal Mile alleys.",
        district: 'royal_mile',
        interactPos: landmarkFrontPos('assembly_arch', 'royal_mile', { x: -100, z: 200 }),
        radius: 11,
        alertOnComplete: 0,
        supportDelta: 3,
        pressDelta: 3,
        beaconColor: 'gold',
      },
    ],
    rewardSupport: 5,
    rewardPress: 5,
    newspaperKey: 'm5_breaking_cordon',
  },

  // Slot 9 — Grand March Finale (original ID preserved for compatibility)
  {
    id: 'm6_grand_march',
    slot: 9,
    title: 'The Grand March',
    subtitle: 'Lead the Suffrage Procession to Parliament',
    path: 'joint',
    giver: 'pankhurst',
    giverName: 'Emmeline Pankhurst & Dr Elsie Inglis',
    briefingLines: [
      'Today is the day history remembers! Campaigners from Edinburgh, Dundee, Glasgow, and London have gathered beneath the Assembly Arch.',
      'Raise the Gude Cause Silk Banner to launch the procession, then lead our marchers through Princes Parade and Market Square to Parliament.',
      "Press Space to chant along the route so onlookers join our rows, pass Inspector MacLeod's final cordon calmly, and deliver the Petition!",
    ],
    historicalNote:
      "Inspired by Edinburgh's 1909 Gude Cause Procession and London's 1911 Coronation Procession of 40,000 women marching to Ethel Smyth's The March of the Women.",
    startPos: landmarkFrontPos('assembly_arch', 'royal_mile', { x: -100, z: 200 }),
    steps: [
      {
        id: 'm6_s1_assemble_arch',
        kind: 'interact_point',
        instruction: 'Raise the Gude Cause Silk Banner at Assembly Arch to launch the Grand March (press E)!',
        district: 'royal_mile',
        interactPos: landmarkFrontPos('assembly_arch', 'royal_mile', { x: -100, z: 200 }),
        radius: 11,
        supportDelta: 2,
        pressDelta: 2,
        beaconColor: 'gold',
      },
      {
        id: 'm6_s2_princes_parade',
        kind: 'grand_march_checkpoint',
        instruction: 'Lead the procession north along Princes Parade! Press Space to chant and recruit onlookers.',
        district: 'princes_parade',
        interactPos: ensureClearPos(-200, -200, 'princes_parade'),
        radius: 15,
        supportDelta: 1,
        pressDelta: 1,
        beaconColor: 'gold',
      },
      {
        id: 'm6_s3_market_square',
        kind: 'grand_march_checkpoint',
        instruction: 'March proudly through Market Square! Keep chanting (Space) as crowds join your banners.',
        district: 'market_square',
        interactPos: ensureClearPos(200, 0, 'market_square'),
        radius: 15,
        supportDelta: 1,
        pressDelta: 1,
        beaconColor: 'gold',
      },
      {
        id: 'm6_s4_parliament_cordon',
        kind: 'grand_march_checkpoint',
        instruction: "Advance calmly to Inspector MacLeod's final cordon at Parliament Square and chant together (Space)!",
        district: 'parliament_square',
        interactPos: ensureClearPos(200, 135, 'parliament_square'),
        radius: 15,
        supportDelta: 2,
        pressDelta: 2,
        beaconColor: 'gold',
      },
      {
        id: 'm6_s5_deliver_petition',
        kind: 'interact_point',
        instruction: "Deliver the Women's Suffrage Petition on the steps of Parliament (press E)!",
        district: 'parliament_square',
        interactPos: landmarkFrontPos('parliament_palace', 'parliament_square', { x: 200, z: 200 }, true),
        radius: 11,
        supportDelta: 2,
        pressDelta: 2,
        beaconColor: 'gold',
      },
    ],
    rewardSupport: 6,
    rewardPress: 6,
    newspaperKey: 'm6_grand_march',
  },
];

export const MISSION_MAP: Readonly<Record<MissionId, MissionDef>> = MISSIONS.reduce(
  (acc, mission) => {
    acc[mission.id] = mission;
    return acc;
  },
  {} as Record<MissionId, MissionDef>,
);

export function getMissionById(id: MissionId): MissionDef {
  return MISSION_MAP[id];
}

export function getMissionsForSlot(slot: MissionSlot): readonly MissionDef[] {
  return MISSIONS.filter((m) => m.slot === slot);
}

export function getAlternateBranch(id: MissionId): MissionDef | null {
  switch (id) {
    case 'm2_suffragist':
      return MISSION_MAP.m2_suffragette;
    case 'm2_suffragette':
      return MISSION_MAP.m2_suffragist;
    case 'm4_suffragist':
      return MISSION_MAP.m4_suffragette;
    case 'm4_suffragette':
      return MISSION_MAP.m4_suffragist;
    case 'm6_chalk_boycott':
      return MISSION_MAP.m6_broken_pane;
    case 'm6_broken_pane':
      return MISSION_MAP.m6_chalk_boycott;
    default:
      return null;
  }
}
