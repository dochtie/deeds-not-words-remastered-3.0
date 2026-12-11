import type {
  BikeTrickKind,
  DistrictId,
  OutfitStyle,
  SashColor,
  Vec2,
  VehicleKind,
} from '../types/game';

export type MpGameMode =
  | 'free_roam'
  | 'infection_tag'
  | 'grand_march'
  | 'district_blitz'
  | 'turf_war'
  | 'stop_the_press'
  | 'king_of_soapbox'
  | 'bike_tricks'
  | 'hide_and_seek';

export type MpBikeTrick = BikeTrickKind;

/**
 * Safety Bicycle Display rules.
 * A trick scores only in an active `bike_tricks` round, only while the pupil
 * is riding a bicycle, and only above that trick's minimum speed. Each kind
 * has its own cooldown so holding a key cannot flood the score.
 *
 *   Wheelie    hold Shift while riding     speed ≥ 4.2    20 pts    1.1s
 *   360        tap C                        speed ≥ 2.0    35 pts    1.5s
 *   Stoppie    tap Q                        speed ≥ 3.2    25 pts    1.1s
 *   Bunny hop  tap E                        speed ≥ 1.5    12 pts    0.7s
 */
export const BIKE_TRICK_RULES: Readonly<
  Record<MpBikeTrick, { points: number; minSpeed: number; cooldownMs: number; label: string }>
> = {
  wheelie: { points: 20, minSpeed: 4.2, cooldownMs: 1100, label: 'WHEELIE!' },
  spin: { points: 35, minSpeed: 2, cooldownMs: 1500, label: '360!' },
  stoppie: { points: 25, minSpeed: 3.2, cooldownMs: 1100, label: 'STOPPIE!' },
  hop: { points: 12, minSpeed: 1.5, cooldownMs: 700, label: 'BUNNY HOP!' },
};

export function isBikeTrick(kind: unknown): kind is MpBikeTrick {
  return kind === 'wheelie' || kind === 'spin' || kind === 'stoppie' || kind === 'hop';
}

/**
 * Hide and Seek: The Secret Meeting.
 * Hiders (campaigners) tuck away. Seekers (the search party) win by walking
 * right up to every hider before the bell. A hider who holds still while
 * tucked must be nearly bumped into. Walking in the open is much easier to find.
 * Hiders still out when time runs out win the round.
 */
export const HIDE_AND_SEEK_RULES = {
  /** How close a seeker must come when the hider is walking in the open. */
  openSpotRadiusM: 4.6,
  /** How close a seeker must come when the hider is tucked and nearly still. */
  tuckedSpotRadiusM: 1.45,
  /** At or below this speed, Shift counts as a tuck. Above it, the hider is in the open. */
  tuckMaxSpeed: 1.2,
  /** Points a hider earns for each second they stay unfound. */
  hiderPointsPerSec: 3,
  /** Points a seeker earns for each hider they find. */
  pointsPerFind: 60,
  /** Extra points for each hider still unfound when the bell rings. */
  stillHiddenBonus: 25,
} as const;

export type MpPlayerRole = 'host' | 'campaigner' | 'bobby';

export type MpTurfTeam = 'suffragist' | 'suffragette';

export type MpVehiclePolicy = 'all' | 'bicycles_only' | 'foot_only';

export type MpRoundPhase = 'lobby' | 'countdown' | 'active' | 'finished';

export interface MpRoomSettings {
  roundDurationSec: number; // 60..240
  startingBobbies: number; // 1..4 (0 = auto ~20%)
  vehiclePolicy: MpVehiclePolicy;
  extraPolice: boolean;
}

export const DEFAULT_ROOM_SETTINGS: MpRoomSettings = {
  roundDurationSec: 120,
  startingBobbies: 1,
  vehiclePolicy: 'bicycles_only',
  extraPolice: false,
};

export interface MpPlayerState {
  id: string;
  name: string;
  role: MpPlayerRole;
  team: MpTurfTeam | null;
  outfitStyle: OutfitStyle;
  sashColor: SashColor;
  x: number;
  z: number;
  heading: number;
  speed: number;
  vehicleKind: VehicleKind | null;
  /** Live bicycle pose, replicated so classmates see the trick. Not used for scoring. */
  trick: MpBikeTrick | null;
  /** 0..1 strength of `trick` (how high the wheelie, hop, or stoppie is). */
  trickAmount: number;
  /** Hide and Seek: tucked behind a hoarding (Shift held, nearly still). Not used for scoring by itself. */
  hiding: boolean;
  /** Hide and Seek: a seeker has already found this hider. They are out for the rest of the round. */
  found: boolean;
  district: DistrictId;
  isBot: boolean;
  score: number;
  tags: number;
  survivedSec: number;
  lastChantAt: number;
  chantText: string;
  connected: boolean;
}

export interface MpGrandMarchCheckpoint {
  readonly id: string;
  readonly title: string;
  readonly instruction: string;
  readonly district: DistrictId;
  readonly pos: Vec2;
  readonly radius: number;
}

export const GRAND_MARCH_CHECKPOINTS: readonly MpGrandMarchCheckpoint[] = [
  {
    id: 'gm_1_arch',
    title: 'Assembly Arch (Royal Mile)',
    instruction: 'Gather beneath the Assembly Arch & chant [Space] to raise the Gude Cause Silk Banner!',
    district: 'royal_mile',
    pos: { x: -100, z: 200 },
    radius: 26,
  },
  {
    id: 'gm_2_wspu',
    title: 'WSPU HQ & Tea Rooms',
    instruction: 'March north to WSPU HQ & chant together to unfurl the Purple-White-Green tricolours!',
    district: 'wspu_hq',
    pos: { x: -146, z: -12 },
    radius: 26,
  },
  {
    id: 'gm_3_princes',
    title: 'Princes Parade & Gardens',
    instruction: 'Parade along Princes Parade past the Monument — press [Space] to rally onlookers!',
    district: 'princes_parade',
    pos: { x: -147, z: -164 },
    radius: 28,
  },
  {
    id: 'gm_4_market',
    title: 'Market Square Clocktower',
    instruction: 'Sweep east into Market Square! Keep chanting [Space] as crowds cheer your banners!',
    district: 'market_square',
    pos: { x: 124, z: -32 },
    radius: 28,
  },
  {
    id: 'gm_5_parliament',
    title: 'Parliament Square Steps',
    instruction: 'Final stretch! Assemble together at Parliament Steps & chant [Space] to deliver the Class Petition!',
    district: 'parliament_square',
    pos: { x: 196, z: 182 },
    radius: 30,
  },
];

export interface MpGrandMarchState {
  checkpointIndex: number;
  totalCheckpoints: number;
  checkpointTitle: string;
  checkpointInstruction: string;
  checkpointDistrict: DistrictId;
  checkpointPos: Vec2;
  checkpointRadius: number;
  chantsCollected: number;
  chantsRequired: number;
  playersInZone: number;
  playersRequired: number;
  classSupport: number;
  classPress: number;
  completed: boolean;
}

export interface MpBlitzNode {
  id: string;
  title: string;
  district: DistrictId;
  x: number;
  z: number;
  radius: number;
  action: 'interact' | 'chant';
  points: number;
}

export interface MpBlitzLocation {
  readonly id: string;
  readonly title: string;
  readonly district: DistrictId;
  readonly x: number;
  readonly z: number;
  readonly action: 'interact' | 'chant';
  readonly points: number;
}

export const BLITZ_LOCATIONS: readonly MpBlitzLocation[] = [
  {
    id: 'blitz_williams_table',
    title: "Wallyford Petition Table",
    district: 'princes_parade',
    x: -186,
    z: -185,
    action: 'interact',
    points: 60,
  },
  {
    id: 'blitz_monument_banner',
    title: 'Princes Monument Banner Drop',
    district: 'princes_parade',
    x: -147,
    z: -164,
    action: 'interact',
    points: 70,
  },
  {
    id: 'blitz_bandstand_song',
    title: 'Bandstand Sing-Along',
    district: 'princes_parade',
    x: -147,
    z: -120,
    action: 'chant',
    points: 55,
  },
  {
    id: 'blitz_fleet_extra',
    title: 'Fleet Press Extra Edition',
    district: 'fleet_press',
    x: 147,
    z: -184,
    action: 'interact',
    points: 65,
  },
  {
    id: 'blitz_fleet_chalk',
    title: 'Fleet Press Pavement Chalk',
    district: 'fleet_press',
    x: 98,
    z: -140,
    action: 'interact',
    points: 50,
  },
  {
    id: 'blitz_tearoom_drive',
    title: 'WSPU Tea Room Petitions',
    district: 'wspu_hq',
    x: -146,
    z: -12,
    action: 'interact',
    points: 55,
  },
  {
    id: 'blitz_market_soapbox',
    title: 'Market Square Soapbox',
    district: 'market_square',
    x: 124,
    z: -32,
    action: 'chant',
    points: 65,
  },
  {
    id: 'blitz_royal_mile_flyers',
    title: 'Royal Mile Commuter Flyers',
    district: 'royal_mile',
    x: -95,
    z: 184,
    action: 'interact',
    points: 60,
  },
  {
    id: 'blitz_parliament_rally',
    title: 'Parliament Square Rally',
    district: 'parliament_square',
    x: 148,
    z: 148,
    action: 'chant',
    points: 80,
  },
];

export interface MpFeedEvent {
  id: number;
  at: number;
  text: string;
  tone: 'info' | 'tag' | 'march' | 'score' | 'alert';
}

export interface MpPodiumEntry {
  id: string;
  name: string;
  role: MpPlayerRole;
  score: number;
  statLabel: string;
  isBot: boolean;
}

export interface MpRoundSummary {
  mode: MpGameMode;
  headline: string;
  subtitle: string;
  podium: MpPodiumEntry[];
}

export interface MpTurfWarState {
  /** -100 (full Suffragist Red) to +100 (full Suffragette Purple); ±50 captures a district. */
  districtControl: Record<DistrictId, number>;
  suffragistDistricts: number;
  suffragetteDistricts: number;
  suffragistScore: number;
  suffragetteScore: number;
}

export interface MpStopThePressState {
  x: number;
  z: number;
  district: DistrictId;
  carrierId: string | null;
  carrierName: string | null;
  stealCooldownSec: number;
  snatches: number;
}

export interface MpSoapboxStage {
  readonly id: string;
  readonly title: string;
  readonly district: DistrictId;
  readonly x: number;
  readonly z: number;
}

export const SOAPBOX_STAGES: readonly MpSoapboxStage[] = [
  {
    id: 'sb_market',
    title: 'Market Square Clocktower',
    district: 'market_square',
    x: 124,
    z: -32,
  },
  {
    id: 'sb_princes',
    title: 'Princes Gardens Bandstand',
    district: 'princes_parade',
    x: -147,
    z: -120,
  },
  {
    id: 'sb_parliament',
    title: 'Parliament Square Plaza',
    district: 'parliament_square',
    x: 148,
    z: 148,
  },
  {
    id: 'sb_wspu',
    title: 'WSPU HQ & Tea Rooms',
    district: 'wspu_hq',
    x: -146,
    z: -12,
  },
  {
    id: 'sb_fleet',
    title: 'Fleet Press Quarter',
    district: 'fleet_press',
    x: 147,
    z: -184,
  },
  {
    id: 'sb_royal_mile',
    title: 'Royal Mile Assembly Arch',
    district: 'royal_mile',
    x: -100,
    z: 200,
  },
];

export interface MpBikeTricksState {
  wheelies: number;
  spins: number;
  stoppies: number;
  hops: number;
  leaderId: string | null;
  leaderName: string | null;
}

export interface MpHideAndSeekState {
  hidersLeft: number;
  hidersFound: number;
  seekerCount: number;
  hiderScore: number;
  seekerScore: number;
  leaderId: string | null;
  leaderName: string | null;
}

export interface MpSoapboxState {
  x: number;
  z: number;
  radius: number;
  district: DistrictId;
  stageTitle: string;
  relocateInSec: number;
  stageNumber: number;
  policeConverging: boolean;
  occupantsCount: number;
  leaderName: string | null;
}

export interface MpRoomSnapshot {
  roomCode: string;
  mode: MpGameMode;
  phase: MpRoundPhase;
  serverTime: number;
  countdownSec: number;
  remainingSec: number;
  settings: MpRoomSettings;
  hostConnected: boolean;
  players: MpPlayerState[];
  grandMarch: MpGrandMarchState | null;
  blitzNodes: MpBlitzNode[];
  turfWar: MpTurfWarState | null;
  stopThePress: MpStopThePressState | null;
  soapbox: MpSoapboxState | null;
  bikeTricks: MpBikeTricksState | null;
  hideAndSeek: MpHideAndSeekState | null;
  districtScores: Record<DistrictId, number>;
  feed: MpFeedEvent[];
  summary: MpRoundSummary | null;
}

export const MODE_LABELS: Readonly<Record<MpGameMode, { title: string; short: string; desc: string }>> = {
  free_roam: {
    title: 'Class City Free-Roam',
    short: 'Free-Roam',
    desc: 'Explore all 6 Edwardian districts together, ride trams & bicycles, and chant with classmates.',
  },
  infection_tag: {
    title: 'Infection Tag: Cops & Campaigners',
    short: 'Infection Tag',
    desc: 'Bobbies hunt Campaigners across the city! Get tagged and you put on a Bobby helmet to join the chase.',
  },
  grand_march: {
    title: 'Live Class Grand March',
    short: 'Grand March',
    desc: 'Assemble at Assembly Arch and march together across 5 landmarks to deliver the Class Petition at Parliament!',
  },
  district_blitz: {
    title: 'District Rally Blitz',
    short: 'Rally Blitz',
    desc: 'Race across all 6 districts completing live petition tables, banner drops, and soapbox chants before time runs out!',
  },
  turf_war: {
    title: 'Turf War: Suffragists vs. Suffragettes',
    short: 'Turf War',
    desc: 'Two teams battle for all 6 districts! Chalk [C], toss leaflets [G], and chant [Space] to paint the city Red or Purple!',
  },
  stop_the_press: {
    title: 'Stop the Press! Golden Dispatch',
    short: 'Stop the Press',
    desc: 'Grab the glowing Extra Edition Dispatch Bag to score points every second — classmates can snatch it right off you!',
  },
  king_of_soapbox: {
    title: 'King of the Soapbox',
    short: 'Soapbox King',
    desc: 'Hold the moving Soapbox Stage and chant [Space] for bonus points before the stage leaps to a new district!',
  },
  bike_tricks: {
    title: 'Safety Bicycle Display',
    short: 'Bike Tricks',
    desc: 'Borrow a Safety Bicycle. Hold [Shift] to wheelie, [C] for a 360, [Q] for a stoppie, and [E] to hop. Highest score when time runs out wins!',
  },
  hide_and_seek: {
    title: 'Hide and Seek: The Secret Meeting',
    short: 'Hide & Seek',
    desc: 'Hiders hold [Shift] and stand still to tuck away. Seekers walk right up to find them. Seekers win if everyone is found; hiders win if anyone is still tucked when the bell rings!',
  },
};

export const CHANT_SLOGANS: readonly string[] = [
  'VOTES FOR WOMEN!',
  'DEEDS NOT WORDS!',
  'A GUDE CAUSE!',
  'EQUAL VOTES NOW!',
  'HEAR, HEAR!',
  'MARCH TOGETHER!',
];

// ============================================================================
// Wire Messages (Client <-> Server / Durable Object / Local BroadcastChannel)
// ============================================================================

export type ClientMessage =
  | {
      type: 'join';
      roomCode: string;
      name: string;
      isHost: boolean;
      /** Teacher password; the live server only lets a host in with it. */
      hostPassword?: string;
      outfitStyle: OutfitStyle;
      sashColor: SashColor;
    }
  | {
      type: 'state';
      x: number;
      z: number;
      heading: number;
      speed: number;
      vehicleKind: VehicleKind | null;
      district: DistrictId;
      trick?: MpBikeTrick | null;
      trickAmount?: number;
      /** Hide and Seek: pupil is holding Shift and standing nearly still. */
      hiding?: boolean;
    }
  | {
      type: 'trick';
      kind: MpBikeTrick;
      speed: number;
    }
  | {
      type: 'customize';
      name?: string;
      outfitStyle: OutfitStyle;
      sashColor: SashColor;
    }
  | {
      type: 'chant';
      text?: string;
    }
  | {
      type: 'interact';
      nodeId?: string;
    }
  | {
      type: 'deed';
      kind: 'chalk' | 'leaflet';
    }
  | {
      type: 'host_start_mode';
      mode: MpGameMode;
      settings?: Partial<MpRoomSettings>;
    }
  | {
      type: 'host_update_settings';
      settings: Partial<MpRoomSettings>;
    }
  | {
      type: 'host_end_round';
    }
  | {
      type: 'host_add_bots';
      count: number;
    }
  | {
      type: 'host_clear_bots';
    }
  | {
      type: 'host_kick';
      playerId: string;
    }
  | {
      type: 'ping';
      t: number;
    };

export type ServerMessage =
  | {
      type: 'welcome';
      playerId: string;
      isHost: boolean;
      roomCode: string;
      snapshot: MpRoomSnapshot;
    }
  | {
      type: 'snapshot';
      snapshot: MpRoomSnapshot;
    }
  | {
      type: 'teleport';
      x: number;
      z: number;
      heading: number;
      reason: string;
    }
  | {
      type: 'sfx';
      sfx: 'whistle' | 'crowd_cheer' | 'mission_complete' | 'chant' | 'banner_unfurl';
    }
  | {
      type: 'toast';
      text: string;
      tone: 'info' | 'support' | 'press' | 'alert';
    }
  | {
      type: 'error';
      message: string;
    }
  | {
      type: 'pong';
      t: number;
    };

const ROOM_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export function generateRoomCode(length = 4): string {
  let code = '';
  for (let i = 0; i < length; i += 1) {
    const idx = Math.floor(Math.random() * ROOM_ALPHABET.length);
    code += ROOM_ALPHABET[idx];
  }
  return code;
}

export function normalizeRoomCode(raw: string): string {
  return raw
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 6);
}

export function sanitizePlayerName(raw: string, fallback = 'Campaigner'): string {
  const cleaned = raw
    .replace(/[\r\n\t]/g, ' ')
    .replace(/[^a-zA-Z0-9 '\-]/g, '')
    .trim()
    .slice(0, 16);
  return cleaned.length > 0 ? cleaned : fallback;
}
