import type {
  DistrictId,
  OutfitStyle,
  SashColor,
  Vec2,
  VehicleKind,
} from '../types/game';
import {
  CITY_LAYOUT,
  WORLD_PLAYABLE_LIMIT,
  findNearestSafePoint,
  getDistrictAt,
  resolveCircleAABB,
} from '../world/cityData';
import {
  BIKE_TRICK_RULES,
  BLITZ_LOCATIONS,
  CHANT_SLOGANS,
  DEFAULT_ROOM_SETTINGS,
  GRAND_MARCH_CHECKPOINTS,
  HIDE_AND_SEEK_RULES,
  MODE_LABELS,
  SOAPBOX_STAGES,
  isBikeTrick,
  sanitizePlayerName,
  type MpBikeTrick,
  type MpBikeTricksState,
  type MpBlitzNode,
  type MpHideAndSeekState,
  type MpFeedEvent,
  type MpGameMode,
  type MpGrandMarchState,
  type MpPlayerRole,
  type MpPlayerState,
  type MpPodiumEntry,
  type MpRoomSettings,
  type MpRoomSnapshot,
  type MpRoundPhase,
  type MpRoundSummary,
  type MpSoapboxState,
  type MpStopThePressState,
  type MpTurfTeam,
  type MpTurfWarState,
  type ServerMessage,
} from './protocol';

const TAG_RADIUS_FOOT_M = 2.85;
const TAG_RADIUS_VEHICLE_M = 3.35;
const PRESS_PICKUP_RADIUS_M = 3.4;
const PRESS_STEAL_RADIUS_M = 3.0;
const PRESS_STEAL_COOLDOWN_SEC = 2.0;
const SOAPBOX_RADIUS_M = 18.0;
const SOAPBOX_STAGE_DURATION_SEC = 30.0;
const TURF_CAPTURE_THRESHOLD = 50;
const COUNTDOWN_DURATION_SEC = 4.0;
/** A little longer than the other rounds, so hiders can tuck before the search begins. */
const HIDE_COUNTDOWN_SEC = 6.0;
const CHANT_COOLDOWN_MS = 900;
const DEED_COOLDOWN_MS = 1200;
const BLITZ_ACTIVE_NODES = 4;
const BLITZ_NODE_RADIUS_M = 13.0;
const MAX_FEED_EVENTS = 14;
const BOT_PLAYER_RADIUS = 0.6;

const DISTRICT_SHORT_NAMES: Readonly<Record<DistrictId, string>> = CITY_LAYOUT.districts.reduce(
  (acc, d) => {
    acc[d.id] = d.shortName;
    return acc;
  },
  {} as Record<DistrictId, string>,
);

const BOT_NAMES: readonly string[] = [
  'Freya',
  'Callum',
  'Isla',
  'Finlay',
  'Niamh',
  'Rory',
  'Maisie',
  'Struan',
  'Eilidh',
  'Hamish',
  'Poppy',
  'Brodie',
  'Skye',
  'Lachlan',
  'Ailsa',
  'Ewan',
];

const BOT_OUTFITS: readonly OutfitStyle[] = [
  'coat_hat',
  'blouse_boater',
  'tweed_cap',
  'fishwife_shawl',
  'graduate_gown',
  'tartan_cloak',
];

const BOT_SASHES: readonly SashColor[] = [
  'wspu_tricolour',
  'suffragist_r_w_g',
  'scottish_tartan',
  'wfl_green_gold',
  'gude_cause_gold',
];

const CAMPAIGNER_SCATTER_SPAWNS: readonly Vec2[] = [
  { x: -186, z: -185 }, // Princes Parade
  { x: -146, z: -12 },  // WSPU HQ
  { x: 124, z: -32 },   // Market Square
  { x: 147, z: -184 },  // Fleet Press
  { x: -95, z: 184 },   // Royal Mile
  { x: -147, z: -120 }, // Bandstand
  { x: 98, z: -140 },   // Fleet South
  { x: -12, z: -120 },  // Central North
];

const BOBBY_START_SPAWNS: readonly Vec2[] = [
  { x: 182, z: 168 },
  { x: 148, z: 148 },
  { x: 112, z: 184 },
  { x: 196, z: 120 },
];

export type RoomEffectHandler = (targetId: string | 'all', msg: ServerMessage) => void;

interface BotMemory {
  targetX: number;
  targetZ: number;
  retargetTimer: number;
  chantTimer: number;
}

function emptyDistrictScores(): Record<DistrictId, number> {
  return {
    princes_parade: 0,
    fleet_press: 0,
    wspu_hq: 0,
    market_square: 0,
    royal_mile: 0,
    parliament_square: 0,
  };
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function dist2D(ax: number, az: number, bx: number, bz: number): number {
  return Math.hypot(ax - bx, az - bz);
}

/**
 * Pure TypeScript authoritative Classroom Multiplayer Room Engine.
 * Runs identically in Cloudflare Durable Objects, local Node WS servers, and in-browser Local Practice mode.
 */
export class ClassroomRoomEngine {
  readonly roomCode: string;
  private readonly onEffect: RoomEffectHandler;

  private mode: MpGameMode = 'free_roam';
  private phase: MpRoundPhase = 'lobby';
  private settings: MpRoomSettings = { ...DEFAULT_ROOM_SETTINGS };

  private countdownSec = 0;
  private remainingSec = 0;
  private nowMs = Date.now();

  private readonly players = new Map<string, MpPlayerState>();
  private readonly botMemory = new Map<string, BotMemory>();
  private hostIds = new Set<string>();
  private nextPlayerSeq = 1;
  private nextBotSeq = 1;
  private nextFeedId = 1;
  private nextBlitzSeq = 1;

  private grandMarch: MpGrandMarchState | null = null;
  private blitzNodes: MpBlitzNode[] = [];
  private turfWar: MpTurfWarState | null = null;
  private turfOwners: Partial<Record<DistrictId, MpTurfTeam>> = {};
  private stopThePress: MpStopThePressState | null = null;
  private soapbox: MpSoapboxState | null = null;
  private bikeTricks: MpBikeTricksState | null = null;
  private hideAndSeek: MpHideAndSeekState | null = null;
  private readonly lastTrickAt = new Map<string, number>();
  private readonly trickPoseUntil = new Map<string, number>();
  private soapboxStageIdx = 0;
  private soapboxPoliceAnnounced = false;
  private readonly lastDeedAt = new Map<string, number>();
  private districtScores: Record<DistrictId, number> = emptyDistrictScores();
  private feed: MpFeedEvent[] = [];
  private summary: MpRoundSummary | null = null;

  constructor(roomCode: string, onEffect: RoomEffectHandler) {
    this.roomCode = roomCode;
    this.onEffect = onEffect;
    this.pushFeed(`Classroom room ${roomCode} opened! Share the code to join.`, 'info');
  }

  getPlayerCount(): number {
    return this.players.size;
  }

  getHumanCount(): number {
    let n = 0;
    for (const p of this.players.values()) {
      if (!p.isBot) n += 1;
    }
    return n;
  }

  getHostCount(): number {
    return this.hostIds.size;
  }

  getPlayer(id: string): MpPlayerState | undefined {
    return this.players.get(id);
  }

  isHost(id: string): boolean {
    return this.hostIds.has(id);
  }

  // ==========================================================================
  // Joining, Leaving & Customization
  // ==========================================================================

  joinPlayer(params: {
    id?: string;
    name: string;
    isHost: boolean;
    outfitStyle: OutfitStyle;
    sashColor: SashColor;
  }): { playerId: string; isHost: boolean; snapshot: MpRoomSnapshot } {
    const id = params.id ?? `p_${this.nextPlayerSeq++}`;
    const safeName = sanitizePlayerName(
      params.name,
      params.isHost ? 'Teacher Host' : `Campaigner ${this.nextPlayerSeq - 1}`,
    );

    if (params.isHost) {
      this.hostIds.add(id);
      this.pushFeed(`${safeName} opened the Whiteboard Host Console.`, 'info');
      return {
        playerId: id,
        isHost: true,
        snapshot: this.getSnapshot(),
      };
    }

    const spawn = this.pickSpawnForNewPlayer();
    const role: MpPlayerRole =
      (this.mode === 'infection_tag' && this.phase === 'active') ||
      (this.mode === 'hide_and_seek' && (this.phase === 'countdown' || this.phase === 'active'))
        ? 'bobby'
        : 'campaigner';
    const team: MpTurfTeam | null =
      this.mode === 'turf_war' ? this.pickBalancedTeam() : null;

    const player: MpPlayerState = {
      id,
      name: safeName,
      role,
      team,
      outfitStyle: params.outfitStyle,
      sashColor: params.sashColor,
      x: spawn.x,
      z: spawn.z,
      heading: Math.PI,
      speed: 0,
      vehicleKind: null,
      trick: null,
      trickAmount: 0,
      hiding: false,
      found: false,
      district: getDistrictAt(spawn.x, spawn.z),
      isBot: false,
      score: 0,
      tags: 0,
      survivedSec: 0,
      lastChantAt: 0,
      chantText: '',
      connected: true,
    };

    this.players.set(id, player);
    const joiningSearch = role === 'bobby' && this.mode === 'hide_and_seek';
    this.pushFeed(
      joiningSearch
        ? `${safeName} joined the search party!`
        : role === 'bobby'
          ? `${safeName} joined mid-round as a patrolling Bobby!`
          : team
            ? `${safeName} joined Team ${team === 'suffragist' ? 'Suffragist 🔴' : 'Suffragette 🟣'}!`
            : `${safeName} joined the classroom city!`,
      role === 'bobby' ? 'tag' : 'info',
    );

    // Send initial spawn position to the joining player
    this.onEffect(id, {
      type: 'teleport',
      x: spawn.x,
      z: spawn.z,
      heading: Math.PI,
      reason: joiningSearch
        ? 'You are a SEEKER! Walk right up to a tucked classmate to find them.'
        : `Welcome to room ${this.roomCode}!`,
    });

    return {
      playerId: id,
      isHost: false,
      snapshot: this.getSnapshot(),
    };
  }

  leavePlayer(id: string): void {
    if (this.hostIds.has(id)) {
      this.hostIds.delete(id);
      return;
    }
    const p = this.players.get(id);
    if (!p) return;
    if (this.stopThePress && this.stopThePress.carrierId === id) {
      this.stopThePress.carrierId = null;
      this.stopThePress.carrierName = null;
      this.stopThePress.stealCooldownSec = 0;
      this.pushFeed(`📰 ${p.name} dropped the Extra Edition Dispatch Bag!`, 'score');
    }
    this.players.delete(id);
    this.botMemory.delete(id);
    this.lastDeedAt.delete(id);
    this.pushFeed(`${p.name} left the room.`, 'info');
  }

  kickPlayer(requesterId: string, targetId: string): boolean {
    if (!this.isHost(requesterId)) return false;
    const p = this.players.get(targetId);
    if (!p) return false;
    this.players.delete(targetId);
    this.botMemory.delete(targetId);
    this.pushFeed(`${p.name} was removed by the host.`, 'info');
    return true;
  }

  updatePlayerState(
    id: string,
    patch: {
      x: number;
      z: number;
      heading: number;
      speed: number;
      vehicleKind: VehicleKind | null;
      district: DistrictId;
      trick?: MpBikeTrick | null;
      trickAmount?: number;
      hiding?: boolean;
    },
  ): void {
    const p = this.players.get(id);
    if (!p || p.isBot) return;
    if (!Number.isFinite(patch.x) || !Number.isFinite(patch.z)) return;
    p.x = clamp(patch.x, -WORLD_PLAYABLE_LIMIT, WORLD_PLAYABLE_LIMIT);
    p.z = clamp(patch.z, -WORLD_PLAYABLE_LIMIT, WORLD_PLAYABLE_LIMIT);
    if (Number.isFinite(patch.heading)) p.heading = patch.heading;
    if (Number.isFinite(patch.speed)) p.speed = clamp(patch.speed, 0, 35);
    p.vehicleKind = patch.vehicleKind;
    p.district = getDistrictAt(p.x, p.z);
    if (
      this.mode === 'bike_tricks' &&
      p.vehicleKind === 'bicycle' &&
      isBikeTrick(patch.trick)
    ) {
      p.trick = patch.trick;
      p.trickAmount = clamp(
        typeof patch.trickAmount === 'number' && Number.isFinite(patch.trickAmount)
          ? patch.trickAmount
          : 1,
        0,
        1,
      );
    } else if (!p.isBot) {
      p.trick = null;
      p.trickAmount = 0;
    }
    const mayTuck =
      this.mode === 'hide_and_seek' &&
      (this.phase === 'countdown' || this.phase === 'active') &&
      p.role === 'campaigner' &&
      !p.found &&
      patch.hiding === true &&
      p.speed <= HIDE_AND_SEEK_RULES.tuckMaxSpeed;
    p.hiding = mayTuck;
  }

  customizePlayer(
    id: string,
    patch: { name?: string; outfitStyle: OutfitStyle; sashColor: SashColor },
  ): void {
    const p = this.players.get(id);
    if (!p) return;
    if (patch.name) p.name = sanitizePlayerName(patch.name, p.name);
    p.outfitStyle = patch.outfitStyle;
    p.sashColor = patch.sashColor;
  }

  // ==========================================================================
  // Classroom Practice Bots (Great for Teacher Demos & Testing!)
  // ==========================================================================

  addBots(requesterId: string, count: number): void {
    if (!this.isHost(requesterId)) return;
    const toAdd = clamp(Math.round(count), 1, 12);
    const existingBotCount = Array.from(this.players.values()).filter((p) => p.isBot).length;
    const allowed = Math.max(0, 16 - existingBotCount);
    const actual = Math.min(toAdd, allowed);
    if (actual <= 0) return;

    for (let i = 0; i < actual; i += 1) {
      const seq = this.nextBotSeq++;
      const id = `bot_${seq}`;
      const baseName = BOT_NAMES[(seq - 1) % BOT_NAMES.length];
      const spawn = this.pickSpawnForNewPlayer(seq);
      const role: MpPlayerRole =
        this.mode === 'infection_tag' && this.phase === 'active' ? 'campaigner' : 'campaigner';

      const bot: MpPlayerState = {
        id,
        name: `${baseName} (Bot)`,
        role,
        team: this.mode === 'turf_war' ? this.pickBalancedTeam() : null,
        outfitStyle: BOT_OUTFITS[seq % BOT_OUTFITS.length],
        sashColor: BOT_SASHES[seq % BOT_SASHES.length],
        x: spawn.x,
        z: spawn.z,
        heading: Math.random() * Math.PI * 2,
        speed: 0,
        vehicleKind: null,
        trick: null,
        trickAmount: 0,
        hiding: false,
        found: false,
        district: getDistrictAt(spawn.x, spawn.z),
        isBot: true,
        score: 0,
        tags: 0,
        survivedSec: 0,
        lastChantAt: 0,
        chantText: '',
        connected: true,
      };
      this.players.set(id, bot);
      this.botMemory.set(id, {
        targetX: spawn.x,
        targetZ: spawn.z,
        retargetTimer: 0.4 + Math.random() * 1.5,
        chantTimer: 2 + Math.random() * 4,
      });
    }
    this.pushFeed(`Added ${actual} classroom practice bot${actual === 1 ? '' : 's'}!`, 'info');
  }

  clearBots(requesterId: string): void {
    if (!this.isHost(requesterId)) return;
    let removed = 0;
    for (const [id, p] of this.players.entries()) {
      if (p.isBot) {
        if (this.stopThePress && this.stopThePress.carrierId === id) {
          this.stopThePress.carrierId = null;
          this.stopThePress.carrierName = null;
        }
        this.players.delete(id);
        this.botMemory.delete(id);
        removed += 1;
      }
    }
    if (removed > 0) {
      this.pushFeed(`Cleared ${removed} practice bot${removed === 1 ? '' : 's'}.`, 'info');
    }
  }

  // ==========================================================================
  // Host Mode Controls
  // ==========================================================================

  updateSettings(requesterId: string, patch: Partial<MpRoomSettings>): void {
    if (!this.isHost(requesterId)) return;
    if (typeof patch.roundDurationSec === 'number' && Number.isFinite(patch.roundDurationSec)) {
      this.settings.roundDurationSec = clamp(Math.round(patch.roundDurationSec), 45, 300);
    }
    if (typeof patch.startingBobbies === 'number' && Number.isFinite(patch.startingBobbies)) {
      this.settings.startingBobbies = clamp(Math.round(patch.startingBobbies), 0, 5);
    }
    if (
      patch.vehiclePolicy === 'all' ||
      patch.vehiclePolicy === 'bicycles_only' ||
      patch.vehiclePolicy === 'foot_only'
    ) {
      this.settings.vehiclePolicy = patch.vehiclePolicy;
    }
    if (typeof patch.extraPolice === 'boolean') {
      this.settings.extraPolice = patch.extraPolice;
    }
  }

  startMode(
    requesterId: string,
    mode: MpGameMode,
    settingsPatch?: Partial<MpRoomSettings>,
  ): void {
    if (!this.isHost(requesterId)) return;
    if (settingsPatch) {
      this.updateSettings(requesterId, settingsPatch);
    }

    this.mode = mode;
    this.summary = null;
    this.grandMarch = null;
    this.blitzNodes = [];
    this.turfWar = null;
    this.turfOwners = {};
    this.stopThePress = null;
    this.soapbox = null;
    this.soapboxPoliceAnnounced = false;
    this.bikeTricks = null;
    this.hideAndSeek = null;
    this.lastTrickAt.clear();
    this.trickPoseUntil.clear();
    this.districtScores = emptyDistrictScores();

    // Reset per-round player stats
    const runners = this.getRunners();
    for (const p of runners) {
      p.role = 'campaigner';
      p.team = null;
      p.score = 0;
      p.tags = 0;
      p.survivedSec = 0;
      p.chantText = '';
      p.trick = null;
      p.trickAmount = 0;
      p.hiding = false;
      p.found = false;
    }

    if (mode === 'free_roam') {
      this.phase = 'active';
      this.countdownSec = 0;
      this.remainingSec = 0;
      this.pushFeed('Switched to Class City Free-Roam! Explore Edinburgh & London together.', 'info');
      this.onEffect('all', {
        type: 'toast',
        text: 'Free-Roam Class City! Explore, ride trams, and chant [Space] with classmates.',
        tone: 'info',
      });
      return;
    }

    if (mode === 'infection_tag') {
      this.setupInfectionTag(runners);
      return;
    }

    if (mode === 'grand_march') {
      this.setupGrandMarch(runners);
      return;
    }

    if (mode === 'district_blitz') {
      this.setupDistrictBlitz(runners);
      return;
    }

    if (mode === 'turf_war') {
      this.setupTurfWar(runners);
      return;
    }

    if (mode === 'stop_the_press') {
      this.setupStopThePress(runners);
      return;
    }

    if (mode === 'king_of_soapbox') {
      this.setupKingOfSoapbox(runners);
      return;
    }

    if (mode === 'bike_tricks') {
      this.setupBikeTricks(runners);
      return;
    }

    if (mode === 'hide_and_seek') {
      this.setupHideAndSeek(runners);
    }
  }

  endRound(requesterId: string): void {
    if (!this.isHost(requesterId)) return;
    if (this.mode === 'free_roam') return;
    this.finishCurrentRound('Round ended by Teacher Host!');
  }

  // ==========================================================================
  // Player Actions: Chant, Interact & Campaign Deeds (Chalk / Leaflets)
  // ==========================================================================

  handleChant(id: string, customText?: string, nowMs = this.nowMs): void {
    const p = this.players.get(id);
    if (!p) return;
    if (nowMs - p.lastChantAt < CHANT_COOLDOWN_MS) return;

    p.lastChantAt = nowMs;
    if (this.mode === 'infection_tag' && p.role === 'bobby') {
      p.chantText = 'STOP IN THE NAME OF THE LAW!';
      this.onEffect('all', { type: 'sfx', sfx: 'whistle' });
      return;
    }

    const slogan =
      customText && customText.trim().length > 0
        ? customText.trim().slice(0, 28)
        : CHANT_SLOGANS[Math.floor(Math.random() * CHANT_SLOGANS.length)];
    p.chantText = slogan;

    // Live Class Grand March checkpoint chant progress
    if (this.mode === 'grand_march' && this.phase === 'active' && this.grandMarch) {
      const gm = this.grandMarch;
      const d = dist2D(p.x, p.z, gm.checkpointPos.x, gm.checkpointPos.z);
      if (d <= gm.checkpointRadius + 4) {
        gm.chantsCollected = Math.min(gm.chantsRequired, gm.chantsCollected + 1);
        gm.classSupport = Math.min(100, gm.classSupport + 2);
        gm.classPress = Math.min(100, gm.classPress + 2);
        p.score += 15;
        this.checkGrandMarchAdvance();
      }
    }

    // District Rally Blitz: allow Space to complete 'chant' blitz nodes
    if (this.mode === 'district_blitz' && this.phase === 'active') {
      this.tryClaimNearbyBlitzNode(p, 'chant');
    }

    // Turf War: chanting rallies your district toward your team!
    if (this.mode === 'turf_war' && this.phase === 'active' && p.team) {
      this.applyTurfPush(p, 10, 15);
    }

    // King of the Soapbox: chanting inside the Soapbox ring scores a crowd cheer bonus!
    if (this.mode === 'king_of_soapbox' && this.phase === 'active' && this.soapbox) {
      const d = dist2D(p.x, p.z, this.soapbox.x, this.soapbox.z);
      if (d <= this.soapbox.radius) {
        p.score += 25;
        this.onEffect('all', { type: 'sfx', sfx: 'crowd_cheer' });
      }
    }
  }

  handleInteract(id: string, nodeId?: string): void {
    const p = this.players.get(id);
    if (!p) return;

    if (this.mode === 'district_blitz' && this.phase === 'active') {
      this.tryClaimNearbyBlitzNode(p, 'interact', nodeId);
      return;
    }

    if (this.mode === 'grand_march' && this.phase === 'active') {
      this.handleChant(id, 'VOTES FOR WOMEN!');
      return;
    }

    if (this.mode === 'turf_war' && this.phase === 'active' && p.team) {
      this.handleDeed(id, 'chalk', this.nowMs);
      return;
    }

    if (this.mode === 'king_of_soapbox' && this.phase === 'active') {
      this.handleChant(id, 'HEAR, HEAR!');
    }
  }

  /**
   * Score one completed bicycle trick.
   * The pose itself arrives on `state`; this message is the scored landing.
   */
  handleTrick(id: string, kind: unknown, nowMs = this.nowMs, reportedSpeed?: number): void {
    const p = this.players.get(id);
    if (!p || !isBikeTrick(kind)) return;
    if (this.mode !== 'bike_tricks' || this.phase !== 'active') return;
    if (p.vehicleKind !== 'bicycle') return;

    if (typeof reportedSpeed === 'number' && Number.isFinite(reportedSpeed)) {
      p.speed = clamp(reportedSpeed, 0, 35);
    }

    const rule = BIKE_TRICK_RULES[kind];
    if (p.speed < rule.minSpeed) return;

    const stampKey = `${id}:${kind}`;
    const prev = this.lastTrickAt.get(stampKey) ?? 0;
    if (nowMs - prev < rule.cooldownMs) return;
    this.lastTrickAt.set(stampKey, nowMs);

    p.score += rule.points;
    p.tags += 1;
    p.chantText = rule.label;
    p.lastChantAt = nowMs;
    if (p.isBot) {
      p.trick = kind;
      p.trickAmount = 1;
      this.trickPoseUntil.set(id, nowMs + 1000);
    }

    if (this.bikeTricks) {
      if (kind === 'wheelie') this.bikeTricks.wheelies += 1;
      else if (kind === 'spin') this.bikeTricks.spins += 1;
      else if (kind === 'stoppie') this.bikeTricks.stoppies += 1;
      else this.bikeTricks.hops += 1;
      this.refreshBikeTrickLeader();
    }

    this.pushFeed(`🚲 ${p.name} lands a ${rule.label.replace('!', '')} (+${rule.points})`, 'score');
    this.onEffect(id, { type: 'sfx', sfx: 'crowd_cheer' });
    this.onEffect(id, {
      type: 'toast',
      text: `${rule.label} +${rule.points}`,
      tone: 'support',
    });
  }

  handleDeed(id: string, kind: 'chalk' | 'leaflet', nowMs = this.nowMs): void {
    const p = this.players.get(id);
    if (!p) return;
    const prev = this.lastDeedAt.get(id) ?? 0;
    if (nowMs - prev < DEED_COOLDOWN_MS) return;
    this.lastDeedAt.set(id, nowMs);

    if (this.mode === 'turf_war' && this.phase === 'active' && p.team) {
      const push = kind === 'chalk' ? 15 : 12;
      const pts = kind === 'chalk' ? 25 : 20;
      p.chantText = kind === 'chalk' ? 'CHALKED SLOGAN!' : 'VOTES LEAFLETS!';
      p.lastChantAt = nowMs;
      this.applyTurfPush(p, push, pts);
    }
  }

  // ==========================================================================
  // Authoritative Tick Loop (called ~10–20Hz)
  // ==========================================================================

  tick(dt: number, nowMs = Date.now()): void {
    const safeDt = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.2) : 0;
    this.nowMs = nowMs;
    if (safeDt <= 0) return;

    // Expire old chant text after 2.6s, and bot trick poses after their hold
    for (const p of this.players.values()) {
      if (p.chantText && nowMs - p.lastChantAt > 2600) {
        p.chantText = '';
      }
    }
    for (const [id, until] of this.trickPoseUntil) {
      if (nowMs < until) continue;
      const posed = this.players.get(id);
      if (posed?.isBot) {
        posed.trick = null;
        posed.trickAmount = 0;
      }
      this.trickPoseUntil.delete(id);
    }

    // Simulate Classroom Bots
    this.updateBots(safeDt, nowMs);

    // Phase timers
    if (this.phase === 'countdown') {
      this.countdownSec = Math.max(0, this.countdownSec - safeDt);
      if (this.countdownSec <= 0) {
        this.phase = 'active';
        this.pushFeed(`${MODE_LABELS[this.mode].title} — GO!`, 'march');
        this.onEffect('all', { type: 'sfx', sfx: 'crowd_cheer' });
        const startToast =
          this.mode === 'infection_tag'
            ? 'GO! Bobbies are on the loose — evade them or join the constabulary!'
            : this.mode === 'grand_march'
              ? 'FORWARD MARCH! Gather at Assembly Arch and chant [Space] together!'
              : this.mode === 'turf_war'
                ? 'TURF WAR BEGINS! Chalk [C], toss leaflets [G], and chant [Space] to capture districts!'
                : this.mode === 'stop_the_press'
                  ? 'STOP THE PRESS! Race to Market Square and grab the Golden Dispatch Bag!'
                  : this.mode === 'king_of_soapbox'
                    ? 'KING OF THE SOAPBOX! Hold the glowing stage and chant [Space] for bonus points!'
                    : this.mode === 'bike_tricks'
                      ? 'BIKE TRICKS! Hold [Shift] to wheelie, [C] for a 360, [Q] stoppie, [E] hop!'
                      : this.mode === 'hide_and_seek'
                        ? 'SEEK! Walk right up to a classmate. Tucked hiders are much harder to find!'
                        : 'BLITZ STARTED! Race to the glowing rally beacons across all 6 districts!';
        this.onEffect('all', {
          type: 'toast',
          text: startToast,
          tone: this.mode === 'infection_tag' ? 'alert' : 'support',
        });
      }
      return;
    }

    if (this.phase !== 'active') return;

    if (this.mode === 'infection_tag') {
      this.tickInfectionTag(safeDt);
    } else if (this.mode === 'grand_march') {
      this.tickGrandMarch(safeDt);
    } else if (this.mode === 'district_blitz') {
      this.tickDistrictBlitz(safeDt);
    } else if (this.mode === 'turf_war') {
      this.tickTurfWar(safeDt);
    } else if (this.mode === 'stop_the_press') {
      this.tickStopThePress(safeDt);
    } else if (this.mode === 'king_of_soapbox') {
      this.tickKingOfSoapbox(safeDt);
    } else if (this.mode === 'bike_tricks') {
      this.tickBikeTricks(safeDt);
    } else if (this.mode === 'hide_and_seek') {
      this.tickHideAndSeek(safeDt);
    }
  }

  getSnapshot(): MpRoomSnapshot {
    const playersList = Array.from(this.players.values()).map((p) => ({ ...p }));
    return {
      roomCode: this.roomCode,
      mode: this.mode,
      phase: this.phase,
      serverTime: this.nowMs,
      countdownSec: Number(this.countdownSec.toFixed(1)),
      remainingSec: Number(this.remainingSec.toFixed(1)),
      settings: { ...this.settings },
      hostConnected: this.hostIds.size > 0,
      players: playersList,
      grandMarch: this.grandMarch ? { ...this.grandMarch, checkpointPos: { ...this.grandMarch.checkpointPos } } : null,
      blitzNodes: this.blitzNodes.map((n) => ({ ...n })),
      turfWar: this.turfWar
        ? {
            ...this.turfWar,
            districtControl: { ...this.turfWar.districtControl },
          }
        : null,
      stopThePress: this.stopThePress ? { ...this.stopThePress } : null,
      soapbox: this.soapbox ? { ...this.soapbox } : null,
      bikeTricks: this.bikeTricks ? { ...this.bikeTricks } : null,
      hideAndSeek: this.hideAndSeek ? { ...this.hideAndSeek } : null,
      districtScores: { ...this.districtScores },
      feed: this.feed.map((f) => ({ ...f })),
      summary: this.summary
        ? {
            ...this.summary,
            podium: this.summary.podium.map((entry) => ({ ...entry })),
          }
        : null,
    };
  }

  // ==========================================================================
  // Mode Setup & Tick Helpers
  // ==========================================================================

  private getRunners(): MpPlayerState[] {
    return Array.from(this.players.values());
  }

  private setupInfectionTag(runners: MpPlayerState[]): void {
    this.phase = 'countdown';
    this.countdownSec = COUNTDOWN_DURATION_SEC;
    this.remainingSec = this.settings.roundDurationSec;

    // Pick starting Bobbies
    const desired =
      this.settings.startingBobbies <= 0
        ? Math.max(1, Math.round(runners.length * 0.2))
        : this.settings.startingBobbies;
    const bobbyCount = runners.length <= 1 ? runners.length : Math.min(desired, runners.length - 1);

    const shuffled = [...runners].sort(() => Math.random() - 0.5);
    const chosenBobbies = new Set<string>();
    for (let i = 0; i < bobbyCount; i += 1) {
      chosenBobbies.add(shuffled[i].id);
    }

    let bobbyIdx = 0;
    let campIdx = 0;
    for (const p of runners) {
      if (chosenBobbies.has(p.id)) {
        p.role = 'bobby';
        const sp = BOBBY_START_SPAWNS[bobbyIdx % BOBBY_START_SPAWNS.length];
        bobbyIdx += 1;
        const safe = findNearestSafePoint(sp.x + (bobbyIdx * 2 - 2), sp.z, 0.8, 0);
        p.x = safe.x;
        p.z = safe.z;
        p.district = getDistrictAt(p.x, p.z);
        p.vehicleKind = null;
        if (!p.isBot) {
          this.onEffect(p.id, {
            type: 'teleport',
            x: p.x,
            z: p.z,
            heading: Math.PI,
            reason: 'You are a BOBBY! Tag all Campaigners before time runs out!',
          });
        }
      } else {
        p.role = 'campaigner';
        const sp = CAMPAIGNER_SCATTER_SPAWNS[campIdx % CAMPAIGNER_SCATTER_SPAWNS.length];
        campIdx += 1;
        const angle = (campIdx * 1.1) % (Math.PI * 2);
        const safe = findNearestSafePoint(sp.x + Math.cos(angle) * 3, sp.z + Math.sin(angle) * 3, 0.8, 0);
        p.x = safe.x;
        p.z = safe.z;
        p.district = getDistrictAt(p.x, p.z);
        p.vehicleKind = null;
        if (!p.isBot) {
          this.onEffect(p.id, {
            type: 'teleport',
            x: p.x,
            z: p.z,
            heading: 0,
            reason: 'You are a CAMPAIGNER! Evade the Bobbies until the bell rings!',
          });
        }
      }
    }

    const bobbyNames = runners
      .filter((r) => r.role === 'bobby')
      .map((r) => r.name)
      .join(', ');
    this.pushFeed(
      bobbyNames
        ? `Infection Tag starting! First Bobbies: ${bobbyNames}`
        : 'Infection Tag starting! Waiting for pupils to join.',
      'tag',
    );
    this.onEffect('all', { type: 'sfx', sfx: 'whistle' });
  }

  private tickInfectionTag(dt: number): void {
    this.remainingSec = Math.max(0, this.remainingSec - dt);
    const runners = this.getRunners();
    const bobbies = runners.filter((p) => p.role === 'bobby');
    const campaigners = runners.filter((p) => p.role === 'campaigner');

    // Award survival progress to remaining campaigners
    for (const c of campaigners) {
      c.survivedSec += dt;
      c.score = Math.round(c.survivedSec * 2);
    }

    // Authoritative distance tag check
    for (const b of bobbies) {
      for (const c of campaigners) {
        if (c.role !== 'campaigner') continue;
        const radius =
          b.vehicleKind || c.vehicleKind ? TAG_RADIUS_VEHICLE_M : TAG_RADIUS_FOOT_M;
        if (dist2D(b.x, b.z, c.x, c.z) <= radius) {
          c.role = 'bobby';
          b.tags += 1;
          b.score += 100;
          const distName = DISTRICT_SHORT_NAMES[c.district] ?? 'the city';
          this.pushFeed(
            `👮 ${b.name} tagged ${c.name} in ${distName}! ${c.name} joined the Constabulary!`,
            'tag',
          );
          this.onEffect('all', { type: 'sfx', sfx: 'whistle' });
          if (!c.isBot) {
            this.onEffect(c.id, {
              type: 'toast',
              text: `Tagged by ${b.name}! Put on your Bobby helmet and help catch the remaining Campaigners!`,
              tone: 'alert',
            });
          }
          if (!b.isBot) {
            this.onEffect(b.id, {
              type: 'toast',
              text: `Nice tag on ${c.name}! (+100 pts)`,
              tone: 'press',
            });
          }
        }
      }
    }

    const remainingCampaigners = runners.filter((p) => p.role === 'campaigner');
    if (runners.length >= 2 && remainingCampaigners.length === 0) {
      this.finishCurrentRound('THE CONSTABULARY WINS! Every Campaigner was tagged!');
      return;
    }

    if (this.remainingSec <= 0) {
      const names = remainingCampaigners.slice(0, 3).map((p) => p.name).join(', ');
      const suffix =
        remainingCampaigners.length > 3 ? ` + ${remainingCampaigners.length - 3} more` : '';
      this.finishCurrentRound(
        remainingCampaigners.length > 0
          ? `CAMPAIGNERS WIN! Survivors: ${names}${suffix}`
          : 'TIME UP! Great chase across Edwardian Edinburgh!',
      );
    }
  }

  private setupGrandMarch(runners: MpPlayerState[]): void {
    this.phase = 'countdown';
    this.countdownSec = COUNTDOWN_DURATION_SEC;
    this.remainingSec = Math.max(150, this.settings.roundDurationSec);

    const cp0 = GRAND_MARCH_CHECKPOINTS[0];
    this.grandMarch = this.buildGrandMarchState(0, runners.length, 25, 25);

    // Assemble everyone neatly beneath the Assembly Arch
    runners.forEach((p, idx) => {
      const col = idx % 4;
      const row = Math.floor(idx / 4);
      const targetX = cp0.pos.x + (col - 1.5) * 2.4;
      const targetZ = cp0.pos.z + 5 + row * 2.4;
      const safe = findNearestSafePoint(targetX, targetZ, 0.7, 0);
      p.x = safe.x;
      p.z = safe.z;
      p.heading = Math.PI;
      p.vehicleKind = null;
      p.district = getDistrictAt(p.x, p.z);
      if (!p.isBot) {
        this.onEffect(p.id, {
          type: 'teleport',
          x: p.x,
          z: p.z,
          heading: Math.PI,
          reason: 'Live Class Grand March! Gather at Assembly Arch & chant [Space] together!',
        });
      }
    });

    this.pushFeed(
      '🚩 LIVE CLASS GRAND MARCH assembling at Assembly Arch! March together to Parliament!',
      'march',
    );
    this.onEffect('all', { type: 'sfx', sfx: 'banner_unfurl' });
  }

  private buildGrandMarchState(
    idx: number,
    runnerCount: number,
    classSupport: number,
    classPress: number,
  ): MpGrandMarchState {
    const cp = GRAND_MARCH_CHECKPOINTS[Math.min(idx, GRAND_MARCH_CHECKPOINTS.length - 1)];
    const playersRequired = Math.max(1, Math.ceil(Math.max(1, runnerCount) * 0.5));
    const chantsRequired = Math.max(3, Math.min(24, Math.max(1, runnerCount) * 2));
    return {
      checkpointIndex: idx,
      totalCheckpoints: GRAND_MARCH_CHECKPOINTS.length,
      checkpointTitle: cp.title,
      checkpointInstruction: cp.instruction,
      checkpointDistrict: cp.district,
      checkpointPos: { ...cp.pos },
      checkpointRadius: cp.radius,
      chantsCollected: 0,
      chantsRequired,
      playersInZone: 0,
      playersRequired,
      classSupport,
      classPress,
      completed: false,
    };
  }

  private tickGrandMarch(dt: number): void {
    if (!this.grandMarch) return;
    this.remainingSec = Math.max(0, this.remainingSec - dt);

    const runners = this.getRunners();
    const gm = this.grandMarch;
    let inZone = 0;
    for (const p of runners) {
      if (dist2D(p.x, p.z, gm.checkpointPos.x, gm.checkpointPos.z) <= gm.checkpointRadius) {
        inZone += 1;
      }
    }
    gm.playersInZone = inZone;
    gm.playersRequired = Math.max(1, Math.ceil(Math.max(1, runners.length) * 0.5));

    this.checkGrandMarchAdvance();

    if (this.remainingSec <= 0 && !gm.completed) {
      this.finishCurrentRound(
        `GRAND MARCH COMPLETE! Reached Checkpoint ${gm.checkpointIndex + 1}/${gm.totalCheckpoints}!`,
      );
    }
  }

  private checkGrandMarchAdvance(): void {
    const gm = this.grandMarch;
    if (!gm || gm.completed) return;

    const runners = this.getRunners();
    let inZone = 0;
    for (const p of runners) {
      if (dist2D(p.x, p.z, gm.checkpointPos.x, gm.checkpointPos.z) <= gm.checkpointRadius) {
        inZone += 1;
      }
    }
    gm.playersInZone = inZone;
    gm.playersRequired = Math.max(1, Math.ceil(Math.max(1, runners.length) * 0.5));

    if (gm.playersInZone < gm.playersRequired || gm.chantsCollected < gm.chantsRequired) {
      return;
    }

    // Reward everyone in the marching zone
    for (const p of runners) {
      if (dist2D(p.x, p.z, gm.checkpointPos.x, gm.checkpointPos.z) <= gm.checkpointRadius + 12) {
        p.score += 80;
      }
    }

    const nextIdx = gm.checkpointIndex + 1;
    if (nextIdx >= GRAND_MARCH_CHECKPOINTS.length) {
      gm.completed = true;
      gm.classSupport = 100;
      gm.classPress = 100;
      this.pushFeed(
        '🎉 PETITION DELIVERED AT PARLIAMENT STEPS! The whole class completed the 1909 Grand March!',
        'march',
      );
      this.onEffect('all', { type: 'sfx', sfx: 'mission_complete' });
      this.finishCurrentRound('PETITION DELIVERED! Historic Class Grand March Victory!');
      return;
    }

    const nextSupport = Math.min(95, gm.classSupport + 14);
    const nextPress = Math.min(95, gm.classPress + 14);
    this.grandMarch = this.buildGrandMarchState(nextIdx, runners.length, nextSupport, nextPress);
    const nextCp = GRAND_MARCH_CHECKPOINTS[nextIdx];
    this.pushFeed(
      `🚩 Checkpoint ${nextIdx}/${GRAND_MARCH_CHECKPOINTS.length} cleared! March onward to ${nextCp.title}!`,
      'march',
    );
    this.onEffect('all', { type: 'sfx', sfx: 'banner_unfurl' });
    this.onEffect('all', {
      type: 'toast',
      text: `Checkpoint cleared! Next stop: ${nextCp.title}!`,
      tone: 'support',
    });
  }

  private setupDistrictBlitz(runners: MpPlayerState[]): void {
    this.phase = 'countdown';
    this.countdownSec = COUNTDOWN_DURATION_SEC;
    this.remainingSec = this.settings.roundDurationSec;
    this.districtScores = emptyDistrictScores();
    this.blitzNodes = [];
    this.refillBlitzNodes();

    // Scatter pupils across central districts so everyone has nearby objectives
    runners.forEach((p, idx) => {
      const sp = CAMPAIGNER_SCATTER_SPAWNS[idx % CAMPAIGNER_SCATTER_SPAWNS.length];
      const safe = findNearestSafePoint(sp.x, sp.z, 0.8, 0);
      p.x = safe.x;
      p.z = safe.z;
      p.district = getDistrictAt(p.x, p.z);
      if (!p.isBot) {
        this.onEffect(p.id, {
          type: 'teleport',
          x: p.x,
          z: p.z,
          heading: 0,
          reason: 'District Rally Blitz! Race to the glowing beacons and press [E] or [Space]!',
        });
      }
    });

    this.pushFeed(
      '⚡ DISTRICT RALLY BLITZ starting! Claim street events across all 6 districts!',
      'score',
    );
    this.onEffect('all', { type: 'sfx', sfx: 'crowd_cheer' });
  }

  private refillBlitzNodes(): void {
    const activeLocIds = new Set(this.blitzNodes.map((n) => n.title));
    const candidates = BLITZ_LOCATIONS.filter((loc) => !activeLocIds.has(loc.title)).sort(
      () => Math.random() - 0.5,
    );

    let idx = 0;
    while (this.blitzNodes.length < BLITZ_ACTIVE_NODES && idx < candidates.length) {
      const loc = candidates[idx++];
      this.blitzNodes.push({
        id: `bn_${this.nextBlitzSeq++}`,
        title: loc.title,
        district: loc.district,
        x: loc.x,
        z: loc.z,
        radius: BLITZ_NODE_RADIUS_M,
        action: loc.action,
        points: loc.points,
      });
    }
  }

  private tryClaimNearbyBlitzNode(
    player: MpPlayerState,
    action: 'interact' | 'chant',
    preferredNodeId?: string,
  ): boolean {
    const nodeIdx = this.blitzNodes.findIndex((n) => {
      if (preferredNodeId && n.id !== preferredNodeId) return false;
      const d = dist2D(player.x, player.z, n.x, n.z);
      if (d > n.radius) return false;
      return action === 'interact' || n.action === 'chant';
    });

    if (nodeIdx < 0) return false;
    const node = this.blitzNodes[nodeIdx];
    this.blitzNodes.splice(nodeIdx, 1);

    player.score += node.points;
    this.districtScores[node.district] = (this.districtScores[node.district] ?? 0) + node.points;

    this.pushFeed(
      `⚡ ${player.name} completed "${node.title}" (+${node.points} pts)!`,
      'score',
    );
    this.onEffect('all', { type: 'sfx', sfx: 'crowd_cheer' });
    if (!player.isBot) {
      this.onEffect(player.id, {
        type: 'toast',
        text: `${node.title} complete! (+${node.points} pts)`,
        tone: 'support',
      });
    }
    this.refillBlitzNodes();
    return true;
  }

  private tickDistrictBlitz(dt: number): void {
    this.remainingSec = Math.max(0, this.remainingSec - dt);
    if (this.blitzNodes.length < BLITZ_ACTIVE_NODES) {
      this.refillBlitzNodes();
    }
    if (this.remainingSec <= 0) {
      const top = [...this.getRunners()].sort((a, b) => b.score - a.score)[0];
      this.finishCurrentRound(
        top
          ? `BLITZ CHAMPION: ${top.name} (${top.score} pts)!`
          : 'DISTRICT RALLY BLITZ COMPLETE!',
      );
    }
  }

  // --- Mode 5: Turf War (Suffragists Red vs. Suffragettes Purple) ---

  private pickBalancedTeam(): MpTurfTeam {
    let red = 0;
    let purple = 0;
    for (const p of this.players.values()) {
      if (p.team === 'suffragist') red += 1;
      else if (p.team === 'suffragette') purple += 1;
    }
    return red <= purple ? 'suffragist' : 'suffragette';
  }

  private setupTurfWar(runners: MpPlayerState[]): void {
    this.phase = 'countdown';
    this.countdownSec = COUNTDOWN_DURATION_SEC;
    this.remainingSec = this.settings.roundDurationSec;
    this.turfOwners = {};
    this.turfWar = {
      districtControl: emptyDistrictScores(),
      suffragistDistricts: 0,
      suffragetteDistricts: 0,
      suffragistScore: 0,
      suffragetteScore: 0,
    };

    const shuffled = [...runners].sort(() => Math.random() - 0.5);
    shuffled.forEach((p, idx) => {
      const team: MpTurfTeam = idx % 2 === 0 ? 'suffragist' : 'suffragette';
      p.team = team;
      // Suffragists start west (Princes Parade / WSPU HQ); Suffragettes start east (Fleet Press / Market Square)
      const base =
        team === 'suffragist'
          ? { x: -165 + (idx % 3) * 14, z: -150 + Math.floor(idx / 3) * 18 }
          : { x: 140 - (idx % 3) * 14, z: -150 + Math.floor(idx / 3) * 18 };
      const safe = findNearestSafePoint(base.x, base.z, 0.8, 0);
      p.x = safe.x;
      p.z = safe.z;
      p.vehicleKind = null;
      p.district = getDistrictAt(p.x, p.z);
      if (!p.isBot) {
        this.onEffect(p.id, {
          type: 'teleport',
          x: p.x,
          z: p.z,
          heading: team === 'suffragist' ? Math.PI / 2 : -Math.PI / 2,
          reason:
            team === 'suffragist'
              ? '🔴 Team SUFFRAGIST! Chalk [C], toss leaflets [G] & chant [Space] to turn districts RED!'
              : '🟣 Team SUFFRAGETTE! Chalk [C], toss leaflets [G] & chant [Space] to turn districts PURPLE!',
        });
      }
    });

    this.pushFeed(
      '🚩 TURF WAR: Team Suffragist 🔴 vs. Team Suffragette 🟣 — Capture all 6 districts!',
      'march',
    );
    this.onEffect('all', { type: 'sfx', sfx: 'banner_unfurl' });
  }

  private applyTurfPush(player: MpPlayerState, magnitude: number, bonusPts: number): void {
    if (!this.turfWar || !player.team) return;
    const d = player.district;
    const sign = player.team === 'suffragist' ? -1 : 1;
    const prev = this.turfWar.districtControl[d] ?? 0;
    const next = clamp(prev + sign * magnitude, -100, 100);
    this.turfWar.districtControl[d] = next;
    player.score += bonusPts;

    if (player.team === 'suffragist') {
      this.turfWar.suffragistScore += bonusPts;
    } else {
      this.turfWar.suffragetteScore += bonusPts;
    }

    this.checkTurfDistrictFlip(d, next, player.name);
  }

  private checkTurfDistrictFlip(district: DistrictId, value: number, actorName?: string): void {
    const prevOwner = this.turfOwners[district];
    let nextOwner: MpTurfTeam | undefined = prevOwner;
    if (value <= -TURF_CAPTURE_THRESHOLD) {
      nextOwner = 'suffragist';
    } else if (value >= TURF_CAPTURE_THRESHOLD) {
      nextOwner = 'suffragette';
    } else if (Math.abs(value) < 15) {
      nextOwner = undefined;
    }

    if (nextOwner && nextOwner !== prevOwner) {
      this.turfOwners[district] = nextOwner;
      const distName = DISTRICT_SHORT_NAMES[district] ?? district;
      const label = nextOwner === 'suffragist' ? '🔴 Suffragists' : '🟣 Suffragettes';
      const by = actorName ? ` (led by ${actorName})` : '';
      this.pushFeed(`${label} captured ${distName}${by}!`, nextOwner === 'suffragist' ? 'tag' : 'march');
      this.onEffect('all', { type: 'sfx', sfx: 'banner_unfurl' });
    } else if (!nextOwner && prevOwner) {
      delete this.turfOwners[district];
    }
  }

  private tickTurfWar(dt: number): void {
    if (!this.turfWar) return;
    this.remainingSec = Math.max(0, this.remainingSec - dt);

    const runners = this.getRunners();
    for (const p of runners) {
      if (!p.team) continue;
      const d = p.district;
      const sign = p.team === 'suffragist' ? -1 : 1;
      const next = clamp((this.turfWar.districtControl[d] ?? 0) + sign * 2.4 * dt, -100, 100);
      this.turfWar.districtControl[d] = next;
      this.checkTurfDistrictFlip(d, next);
    }

    // Tally district ownership and award steady team points
    let redCount = 0;
    let purpleCount = 0;
    for (const dist of CITY_LAYOUT.districts) {
      const val = this.turfWar.districtControl[dist.id] ?? 0;
      if (val <= -TURF_CAPTURE_THRESHOLD) redCount += 1;
      else if (val >= TURF_CAPTURE_THRESHOLD) purpleCount += 1;
    }
    this.turfWar.suffragistDistricts = redCount;
    this.turfWar.suffragetteDistricts = purpleCount;
    this.turfWar.suffragistScore = Math.round(this.turfWar.suffragistScore + redCount * 6 * dt);
    this.turfWar.suffragetteScore = Math.round(this.turfWar.suffragetteScore + purpleCount * 6 * dt);

    if (this.remainingSec <= 0) {
      const tw = this.turfWar;
      let headline = 'TURF WAR DRAW! Both teams shared Edinburgh!';
      if (
        tw.suffragistDistricts > tw.suffragetteDistricts ||
        (tw.suffragistDistricts === tw.suffragetteDistricts && tw.suffragistScore > tw.suffragetteScore)
      ) {
        headline = `🔴 TEAM SUFFRAGIST WINS! (${tw.suffragistDistricts}–${tw.suffragetteDistricts} districts)`;
      } else if (
        tw.suffragetteDistricts > tw.suffragistDistricts ||
        (tw.suffragetteDistricts === tw.suffragistDistricts && tw.suffragetteScore > tw.suffragistScore)
      ) {
        headline = `🟣 TEAM SUFFRAGETTE WINS! (${tw.suffragetteDistricts}–${tw.suffragistDistricts} districts)`;
      }
      this.finishCurrentRound(headline);
    }
  }

  // --- Mode 6: Stop the Press! (Golden Extra Edition Dispatch Bag Chase) ---

  private setupStopThePress(runners: MpPlayerState[]): void {
    this.phase = 'countdown';
    this.countdownSec = COUNTDOWN_DURATION_SEC;
    this.remainingSec = this.settings.roundDurationSec;

    const bagStart = { x: 124, z: -32 }; // Market Square Clocktower
    this.stopThePress = {
      x: bagStart.x,
      z: bagStart.z,
      district: getDistrictAt(bagStart.x, bagStart.z),
      carrierId: null,
      carrierName: null,
      stealCooldownSec: 0,
      snatches: 0,
    };

    // Place everyone in an even ring around Market Square so the opening dash is fair!
    runners.forEach((p, idx) => {
      const angle = (idx / Math.max(1, runners.length)) * Math.PI * 2;
      const dist = 36 + (idx % 2) * 8;
      const safe = findNearestSafePoint(
        bagStart.x + Math.cos(angle) * dist,
        bagStart.z + Math.sin(angle) * dist,
        0.8,
        0,
      );
      p.x = safe.x;
      p.z = safe.z;
      p.heading = Math.atan2(bagStart.x - p.x, bagStart.z - p.z);
      p.vehicleKind = null;
      p.district = getDistrictAt(p.x, p.z);
      if (!p.isBot) {
        this.onEffect(p.id, {
          type: 'teleport',
          x: p.x,
          z: p.z,
          heading: p.heading,
          reason: '📰 STOP THE PRESS! Sprint to Market Square to grab the Golden Dispatch Bag!',
        });
      }
    });

    this.pushFeed(
      '📰 STOP THE PRESS! Golden Extra Edition Dispatch Bag dropped in Market Square!',
      'score',
    );
    this.onEffect('all', { type: 'sfx', sfx: 'crowd_cheer' });
  }

  private tickStopThePress(dt: number): void {
    const stp = this.stopThePress;
    if (!stp) return;

    this.remainingSec = Math.max(0, this.remainingSec - dt);
    if (stp.stealCooldownSec > 0) {
      stp.stealCooldownSec = Math.max(0, stp.stealCooldownSec - dt);
    }

    const runners = this.getRunners();

    if (stp.carrierId) {
      const carrier = this.players.get(stp.carrierId);
      if (!carrier) {
        stp.carrierId = null;
        stp.carrierName = null;
      } else {
        stp.x = carrier.x;
        stp.z = carrier.z;
        stp.district = carrier.district;
        carrier.survivedSec += dt;
        carrier.score = Math.round(carrier.score + 16 * dt);

        // Check if another classmate snatches the Dispatch Bag!
        if (stp.stealCooldownSec <= 0) {
          for (const challenger of runners) {
            if (challenger.id === carrier.id) continue;
            const r = challenger.vehicleKind || carrier.vehicleKind ? PRESS_STEAL_RADIUS_M + 0.5 : PRESS_STEAL_RADIUS_M;
            if (dist2D(challenger.x, challenger.z, carrier.x, carrier.z) <= r) {
              const prevName = carrier.name;
              stp.carrierId = challenger.id;
              stp.carrierName = challenger.name;
              stp.stealCooldownSec = PRESS_STEAL_COOLDOWN_SEC;
              stp.snatches += 1;
              challenger.score += 50;
              challenger.tags += 1;
              const distName = DISTRICT_SHORT_NAMES[challenger.district] ?? 'the city';
              this.pushFeed(
                `📰 ${challenger.name} snatched the Extra Edition from ${prevName} in ${distName}!`,
                'score',
              );
              this.onEffect('all', { type: 'sfx', sfx: 'whistle' });
              if (!challenger.isBot) {
                this.onEffect(challenger.id, {
                  type: 'toast',
                  text: `You snatched the Extra Edition! (+50 pts) RUN!`,
                  tone: 'press',
                });
              }
              if (!carrier.isBot) {
                this.onEffect(carrier.id, {
                  type: 'toast',
                  text: `${challenger.name} snatched the Extra Edition! Chase them down!`,
                  tone: 'alert',
                });
              }
              break;
            }
          }
        }
      }
    } else {
      // Unclaimed bag on the ground — first player within pickup radius grabs it
      for (const p of runners) {
        if (dist2D(p.x, p.z, stp.x, stp.z) <= PRESS_PICKUP_RADIUS_M) {
          stp.carrierId = p.id;
          stp.carrierName = p.name;
          stp.stealCooldownSec = PRESS_STEAL_COOLDOWN_SEC;
          p.score += 40;
          this.pushFeed(`📰 ${p.name} grabbed the Golden Extra Edition Dispatch Bag!`, 'score');
          this.onEffect('all', { type: 'sfx', sfx: 'crowd_cheer' });
          if (!p.isBot) {
            this.onEffect(p.id, {
              type: 'toast',
              text: 'You have the Extra Edition! Keep moving to rack up points!',
              tone: 'press',
            });
          }
          break;
        }
      }
    }

    if (this.remainingSec <= 0) {
      const top = [...runners].sort((a, b) => b.score - a.score)[0];
      this.finishCurrentRound(
        top
          ? `📰 STOP THE PRESS CHAMPION: ${top.name} (${top.score} pts)!`
          : 'STOP THE PRESS COMPLETE!',
      );
    }
  }

  // --- Mode 7: King of the Soapbox (Moving Crowd Rally Hill) ---

  private setupKingOfSoapbox(runners: MpPlayerState[]): void {
    this.phase = 'countdown';
    this.countdownSec = COUNTDOWN_DURATION_SEC;
    this.remainingSec = this.settings.roundDurationSec;
    this.soapboxStageIdx = 0;
    this.soapboxPoliceAnnounced = false;

    const first = SOAPBOX_STAGES[0];
    this.soapbox = {
      x: first.x,
      z: first.z,
      radius: SOAPBOX_RADIUS_M,
      district: first.district,
      stageTitle: first.title,
      relocateInSec: SOAPBOX_STAGE_DURATION_SEC,
      stageNumber: 1,
      policeConverging: false,
      occupantsCount: 0,
      leaderName: null,
    };

    runners.forEach((p, idx) => {
      const sp = CAMPAIGNER_SCATTER_SPAWNS[idx % CAMPAIGNER_SCATTER_SPAWNS.length];
      const safe = findNearestSafePoint(sp.x, sp.z, 0.8, 0);
      p.x = safe.x;
      p.z = safe.z;
      p.vehicleKind = null;
      p.district = getDistrictAt(p.x, p.z);
      if (!p.isBot) {
        this.onEffect(p.id, {
          type: 'teleport',
          x: p.x,
          z: p.z,
          heading: 0,
          reason: `📣 KING OF THE SOAPBOX! Race to ${first.title} & chant [Space] inside the ring!`,
        });
      }
    });

    this.pushFeed(
      `📣 KING OF THE SOAPBOX opens at ${first.title}! Hold the ring & chant [Space]!`,
      'march',
    );
    this.onEffect('all', { type: 'sfx', sfx: 'crowd_cheer' });
  }

  private tickKingOfSoapbox(dt: number): void {
    const sb = this.soapbox;
    if (!sb) return;

    this.remainingSec = Math.max(0, this.remainingSec - dt);
    sb.relocateInSec = Math.max(0, sb.relocateInSec - dt);

    const runners = this.getRunners();
    let occupants = 0;
    for (const p of runners) {
      if (dist2D(p.x, p.z, sb.x, sb.z) <= sb.radius) {
        occupants += 1;
        p.survivedSec += dt;
        p.score = Math.round(p.score + 12 * dt);
      }
    }
    sb.occupantsCount = occupants;

    const leader = [...runners].sort((a, b) => b.score - a.score)[0];
    sb.leaderName = leader && leader.score > 0 ? leader.name : null;

    // Police convergence warning in final 12s of each 30s stage
    if (sb.relocateInSec <= 12 && !this.soapboxPoliceAnnounced) {
      this.soapboxPoliceAnnounced = true;
      sb.policeConverging = true;
      this.pushFeed(`👮 Constables heading toward ${sb.stageTitle}! Stage moves in 12s!`, 'alert');
      this.onEffect('all', { type: 'sfx', sfx: 'whistle' });
    }

    // Relocate Soapbox stage to next district every 30s
    if (sb.relocateInSec <= 0 && this.remainingSec > 2) {
      this.soapboxStageIdx = (this.soapboxStageIdx + 1) % SOAPBOX_STAGES.length;
      const next = SOAPBOX_STAGES[this.soapboxStageIdx];
      sb.x = next.x;
      sb.z = next.z;
      sb.district = next.district;
      sb.stageTitle = next.title;
      sb.relocateInSec = SOAPBOX_STAGE_DURATION_SEC;
      sb.stageNumber += 1;
      sb.policeConverging = false;
      this.soapboxPoliceAnnounced = false;
      this.pushFeed(`📣 NEW SOAPBOX STAGE! Race to ${next.title}!`, 'march');
      this.onEffect('all', { type: 'sfx', sfx: 'banner_unfurl' });
      this.onEffect('all', {
        type: 'toast',
        text: `Soapbox moved! Race to ${next.title}!`,
        tone: 'support',
      });
    }

    if (this.remainingSec <= 0) {
      const top = [...runners].sort((a, b) => b.score - a.score)[0];
      this.finishCurrentRound(
        top
          ? `📣 KING OF THE SOAPBOX: ${top.name} (${top.score} pts)!`
          : 'KING OF THE SOAPBOX COMPLETE!',
      );
    }
  }

  private setupBikeTricks(runners: MpPlayerState[]): void {
    this.phase = 'countdown';
    this.countdownSec = COUNTDOWN_DURATION_SEC;
    this.remainingSec = this.settings.roundDurationSec;
    this.settings.vehiclePolicy = 'bicycles_only';
    this.bikeTricks = {
      wheelies: 0,
      spins: 0,
      stoppies: 0,
      hops: 0,
      leaderId: null,
      leaderName: null,
    };
    for (const p of runners) {
      if (p.isBot) p.vehicleKind = 'bicycle';
    }
    this.pushFeed('Safety Bicycle Display! Wheelies, 360s, stoppies and hops.', 'march');
    this.onEffect('all', {
      type: 'toast',
      text: 'BIKE TRICKS! A Safety Bicycle is waiting. Shift wheelie, C for a 360, Q stoppie, E hop.',
      tone: 'support',
    });
  }

  private tickBikeTricks(dt: number): void {
    this.remainingSec = Math.max(0, this.remainingSec - dt);
    this.refreshBikeTrickLeader();
    if (this.remainingSec <= 0) {
      const top = [...this.getRunners()].sort((a, b) => b.score - a.score)[0];
      this.finishCurrentRound(
        top
          ? `🚲 BICYCLE DISPLAY: ${top.name} (${top.score} pts)!`
          : 'BICYCLE DISPLAY COMPLETE!',
      );
    }
  }

  private refreshBikeTrickLeader(): void {
    const board = this.bikeTricks;
    if (!board) return;
    let leader: MpPlayerState | null = null;
    for (const p of this.players.values()) {
      if (!leader || p.score > leader.score) leader = p;
    }
    if (leader && leader.score > 0) {
      board.leaderId = leader.id;
      board.leaderName = leader.name;
    } else {
      board.leaderId = null;
      board.leaderName = null;
    }
  }

  private setupHideAndSeek(runners: MpPlayerState[]): void {
    this.phase = 'countdown';
    this.countdownSec = HIDE_COUNTDOWN_SEC;
    this.remainingSec = this.settings.roundDurationSec;
    this.settings.vehiclePolicy = 'foot_only';
    this.hideAndSeek = {
      hidersLeft: 0,
      hidersFound: 0,
      seekerCount: 0,
      hiderScore: 0,
      seekerScore: 0,
      leaderId: null,
      leaderName: null,
    };

    const desired =
      this.settings.startingBobbies <= 0
        ? Math.max(1, Math.round(runners.length * 0.2))
        : this.settings.startingBobbies;
    // A lone pupil hides. With a class, keep at least one hider.
    const seekerCount = runners.length <= 1 ? 0 : Math.min(desired, runners.length - 1);
    const shuffled = [...runners].sort(() => Math.random() - 0.5);
    const chosenSeekers = new Set<string>();
    for (let i = 0; i < seekerCount; i += 1) {
      chosenSeekers.add(shuffled[i].id);
    }

    let seekerIdx = 0;
    let hiderIdx = 0;
    for (const p of runners) {
      p.vehicleKind = null;
      p.hiding = false;
      p.found = false;
      if (chosenSeekers.has(p.id)) {
        p.role = 'bobby';
        const sp = BOBBY_START_SPAWNS[seekerIdx % BOBBY_START_SPAWNS.length];
        seekerIdx += 1;
        const safe = findNearestSafePoint(sp.x + (seekerIdx * 2 - 2), sp.z, 0.8, 0);
        p.x = safe.x;
        p.z = safe.z;
        p.district = getDistrictAt(p.x, p.z);
        if (!p.isBot) {
          this.onEffect(p.id, {
            type: 'teleport',
            x: p.x,
            z: p.z,
            heading: Math.PI,
            reason: 'You are a SEEKER! Wait for the countdown, then walk right up to find the hiders.',
          });
        }
      } else {
        p.role = 'campaigner';
        const sp = CAMPAIGNER_SCATTER_SPAWNS[hiderIdx % CAMPAIGNER_SCATTER_SPAWNS.length];
        hiderIdx += 1;
        const angle = (hiderIdx * 1.1) % (Math.PI * 2);
        const safe = findNearestSafePoint(sp.x + Math.cos(angle) * 4, sp.z + Math.sin(angle) * 4, 0.8, 0);
        p.x = safe.x;
        p.z = safe.z;
        p.district = getDistrictAt(p.x, p.z);
        if (!p.isBot) {
          this.onEffect(p.id, {
            type: 'teleport',
            x: p.x,
            z: p.z,
            heading: 0,
            reason: 'You are a HIDER! Hold Shift and stand still to tuck away before the search begins.',
          });
        }
      }
      const mem = this.botMemory.get(p.id);
      if (mem) {
        mem.targetX = p.x;
        mem.targetZ = p.z;
        mem.retargetTimer = p.role === 'bobby' ? 0.4 : 8;
      }
    }

    this.refreshHideAndSeekBoard();
    const seekerNames = runners
      .filter((r) => r.role === 'bobby')
      .map((r) => r.name)
      .join(', ');
    this.pushFeed(
      seekerNames
        ? `Hide and Seek! Search party: ${seekerNames}. Hiders, tuck in!`
        : 'Hide and Seek! Tuck in and stay still until the bell.',
      'march',
    );
    this.onEffect('all', {
      type: 'toast',
      text: 'HIDE AND SEEK! Hiders, hold Shift and stand still. Seekers, the search begins when the countdown ends.',
      tone: 'support',
    });
  }

  private tickHideAndSeek(dt: number): void {
    this.remainingSec = Math.max(0, this.remainingSec - dt);
    const runners = this.getRunners();
    const seekers = runners.filter((p) => p.role === 'bobby');
    const rules = HIDE_AND_SEEK_RULES;

    for (const hider of runners) {
      if (hider.role !== 'campaigner' || hider.found) continue;
      hider.survivedSec += dt;
      hider.score = Math.round(hider.survivedSec * rules.hiderPointsPerSec);
    }

    for (const seeker of seekers) {
      for (const hider of runners) {
        if (hider.role !== 'campaigner' || hider.found) continue;
        const tucked = hider.hiding && hider.speed <= rules.tuckMaxSpeed;
        const radius = tucked ? rules.tuckedSpotRadiusM : rules.openSpotRadiusM;
        if (dist2D(seeker.x, seeker.z, hider.x, hider.z) > radius) continue;

        hider.found = true;
        hider.hiding = false;
        hider.chantText = 'FOUND!';
        hider.lastChantAt = this.nowMs;
        seeker.tags += 1;
        seeker.score += rules.pointsPerFind;
        const distName = DISTRICT_SHORT_NAMES[hider.district] ?? 'the city';
        this.pushFeed(`🔍 ${seeker.name} found ${hider.name} in ${distName}!`, 'score');
        this.onEffect('all', { type: 'sfx', sfx: 'crowd_cheer' });
        if (!hider.isBot) {
          this.onEffect(hider.id, {
            type: 'toast',
            text: `Found by ${seeker.name}! You are out — well tucked for ${Math.round(hider.survivedSec)}s.`,
            tone: 'info',
          });
        }
        if (!seeker.isBot) {
          this.onEffect(seeker.id, {
            type: 'toast',
            text: `Found ${hider.name}! (+${rules.pointsPerFind} pts)`,
            tone: 'support',
          });
        }
      }
    }

    this.refreshHideAndSeekBoard();

    const hidersLeft = runners.filter((p) => p.role === 'campaigner' && !p.found);
    if (runners.length >= 2 && seekers.length > 0 && hidersLeft.length === 0 && runners.some((p) => p.found)) {
      this.finishCurrentRound('SEEKERS WIN! Every hider was found!');
      return;
    }

    if (this.remainingSec <= 0) {
      const names = hidersLeft
        .slice(0, 3)
        .map((p) => p.name)
        .join(', ');
      const suffix = hidersLeft.length > 3 ? ` + ${hidersLeft.length - 3} more` : '';
      this.finishCurrentRound(
        hidersLeft.length > 0
          ? `HIDERS WIN! Still tucked away: ${names}${suffix}`
          : 'TIME UP! A fine secret meeting across Edwardian Edinburgh.',
      );
    }
  }

  private refreshHideAndSeekBoard(): void {
    const board = this.hideAndSeek;
    if (!board) return;
    let hiderScore = 0;
    let seekerScore = 0;
    let hidersLeft = 0;
    let hidersFound = 0;
    let seekerCount = 0;
    let leader: MpPlayerState | null = null;
    for (const p of this.players.values()) {
      if (!leader || p.score > leader.score) leader = p;
      if (p.role === 'bobby') {
        seekerCount += 1;
        seekerScore += p.score;
      } else {
        hiderScore += p.score;
        if (p.found) hidersFound += 1;
        else hidersLeft += 1;
      }
    }
    board.hiderScore = hiderScore;
    board.seekerScore = seekerScore;
    board.hidersLeft = hidersLeft;
    board.hidersFound = hidersFound;
    board.seekerCount = seekerCount;
    if (leader && leader.score > 0) {
      board.leaderId = leader.id;
      board.leaderName = leader.name;
    } else {
      board.leaderId = null;
      board.leaderName = null;
    }
  }

  private finishCurrentRound(headline: string): void {
    this.phase = 'finished';
    this.remainingSec = 0;

    const runners = this.getRunners();
    if (this.mode === 'hide_and_seek') {
      for (const p of runners) {
        if (p.role === 'campaigner' && !p.found) {
          p.score += HIDE_AND_SEEK_RULES.stillHiddenBonus;
        }
        p.hiding = false;
      }
      this.refreshHideAndSeekBoard();
    }

    const sorted = [...runners].sort((a, b) => {
      if (this.mode === 'infection_tag') {
        // Surviving campaigners first, then by score
        const aSurv = a.role === 'campaigner' ? 1 : 0;
        const bSurv = b.role === 'campaigner' ? 1 : 0;
        if (aSurv !== bSurv) return bSurv - aSurv;
      }
      if (this.mode === 'hide_and_seek') {
        const aHid = a.role === 'campaigner' && !a.found ? 1 : 0;
        const bHid = b.role === 'campaigner' && !b.found ? 1 : 0;
        if (aHid !== bHid) return bHid - aHid;
      }
      return b.score - a.score;
    });

    const podium: MpPodiumEntry[] = sorted.slice(0, 5).map((p) => {
      let statLabel = `${p.score} pts`;
      if (this.mode === 'infection_tag') {
        statLabel =
          p.role === 'campaigner'
            ? `Survived ${Math.round(p.survivedSec)}s • ${p.score} pts`
            : `${p.tags} tag${p.tags === 1 ? '' : 's'} • ${p.score} pts`;
      } else if (this.mode === 'grand_march') {
        statLabel = `Marcher • ${p.score} pts`;
      } else if (this.mode === 'turf_war') {
        statLabel = `${p.team === 'suffragist' ? '🔴 Suffragist' : '🟣 Suffragette'} • ${p.score} pts`;
      } else if (this.mode === 'stop_the_press') {
        statLabel = `Held ${Math.round(p.survivedSec)}s • ${p.tags} snatch${p.tags === 1 ? '' : 'es'} • ${p.score} pts`;
      } else if (this.mode === 'king_of_soapbox') {
        statLabel = `On Stage ${Math.round(p.survivedSec)}s • ${p.score} pts`;
      } else if (this.mode === 'bike_tricks') {
        statLabel = `${p.tags} trick${p.tags === 1 ? '' : 's'} • ${p.score} pts`;
      } else if (this.mode === 'hide_and_seek') {
        statLabel =
          p.role === 'bobby'
            ? `${p.tags} found • ${p.score} pts`
            : p.found
              ? `Found after ${Math.round(p.survivedSec)}s • ${p.score} pts`
              : `Still hidden ${Math.round(p.survivedSec)}s • ${p.score} pts`;
      }
      return {
        id: p.id,
        name: p.name,
        role: p.role,
        score: p.score,
        statLabel,
        isBot: p.isBot,
      };
    });

    const subtitle =
      this.mode === 'infection_tag'
        ? 'Cops & Campaigners — Votes for Women Special Edition'
        : this.mode === 'grand_march'
          ? 'Edinburgh 1909 & London 1911 Class Procession'
          : this.mode === 'turf_war'
            ? 'Suffragists (NUWSS) vs. Suffragettes (WSPU) Territory Battle'
            : this.mode === 'stop_the_press'
              ? 'Fleet Press Extra Edition Dispatch Chase'
              : this.mode === 'king_of_soapbox'
                ? 'Moving Crowd Rally Championship'
                : this.mode === 'bike_tricks'
                  ? 'Safety Bicycle Wheelies, 360s, Stoppies and Hops'
                  : this.mode === 'hide_and_seek'
                    ? '1909 Secret Meeting — tuck away before the search party arrives'
                    : 'Six-District Suffrage Campaign Blitz';

    this.summary = {
      mode: this.mode,
      headline,
      subtitle,
      podium,
    };

    this.pushFeed(`🏆 ${headline}`, 'march');
    this.onEffect('all', { type: 'sfx', sfx: 'mission_complete' });
    this.onEffect('all', {
      type: 'toast',
      text: headline,
      tone: 'support',
    });
  }

  // ==========================================================================
  // Classroom Practice Bot AI
  // ==========================================================================

  private updateBots(dt: number, nowMs: number): void {
    const runners = this.getRunners();
    for (const bot of runners) {
      if (!bot.isBot) continue;
      let mem = this.botMemory.get(bot.id);
      if (!mem) {
        mem = { targetX: bot.x, targetZ: bot.z, retargetTimer: 0.5, chantTimer: 3 };
        this.botMemory.set(bot.id, mem);
      }

      mem.retargetTimer -= dt;
      mem.chantTimer -= dt;

      let speed = 7.4;

      if (this.mode === 'infection_tag' && this.phase === 'active') {
        if (bot.role === 'bobby') {
          speed = 9.4;
          // Chase nearest campaigner
          let best: MpPlayerState | null = null;
          let bestD = Infinity;
          for (const other of runners) {
            if (other.role !== 'campaigner') continue;
            const d = dist2D(bot.x, bot.z, other.x, other.z);
            if (d < bestD) {
              bestD = d;
              best = other;
            }
          }
          if (best) {
            mem.targetX = best.x;
            mem.targetZ = best.z;
          }
        } else {
          speed = 8.4;
          // Flee nearest Bobby
          let nearestBobby: MpPlayerState | null = null;
          let bestD = Infinity;
          for (const other of runners) {
            if (other.role !== 'bobby') continue;
            const d = dist2D(bot.x, bot.z, other.x, other.z);
            if (d < bestD) {
              bestD = d;
              nearestBobby = other;
            }
          }
          if (nearestBobby && bestD < 85) {
            const dx = bot.x - nearestBobby.x;
            const dz = bot.z - nearestBobby.z;
            const len = Math.hypot(dx, dz) || 1;
            mem.targetX = clamp(bot.x + (dx / len) * 45, -240, 240);
            mem.targetZ = clamp(bot.z + (dz / len) * 45, -240, 240);
          } else if (mem.retargetTimer <= 0) {
            const pick =
              CAMPAIGNER_SCATTER_SPAWNS[Math.floor(Math.random() * CAMPAIGNER_SCATTER_SPAWNS.length)];
            mem.targetX = pick.x + (Math.random() - 0.5) * 28;
            mem.targetZ = pick.z + (Math.random() - 0.5) * 28;
            mem.retargetTimer = 4 + Math.random() * 4;
          }
        }
      } else if (this.mode === 'grand_march' && this.grandMarch && this.phase === 'active') {
        speed = 8.2;
        const cp = this.grandMarch.checkpointPos;
        const dToCp = dist2D(bot.x, bot.z, cp.x, cp.z);
        if (dToCp > this.grandMarch.checkpointRadius * 0.55) {
          mem.targetX = cp.x + (Math.random() - 0.5) * 10;
          mem.targetZ = cp.z + (Math.random() - 0.5) * 10;
        } else if (mem.chantTimer <= 0) {
          this.handleChant(bot.id, undefined, nowMs);
          mem.chantTimer = 1.6 + Math.random() * 2.2;
          speed = 2.0;
        }
      } else if (this.mode === 'district_blitz' && this.phase === 'active' && this.blitzNodes.length > 0) {
        speed = 9.0;
        let nearestNode = this.blitzNodes[0];
        let bestD = Infinity;
        for (const n of this.blitzNodes) {
          const d = dist2D(bot.x, bot.z, n.x, n.z);
          if (d < bestD) {
            bestD = d;
            nearestNode = n;
          }
        }
        mem.targetX = nearestNode.x;
        mem.targetZ = nearestNode.z;
        if (bestD <= nearestNode.radius * 0.85) {
          this.tryClaimNearbyBlitzNode(bot, 'interact', nearestNode.id);
        }
      } else if (this.mode === 'turf_war' && this.turfWar && this.phase === 'active') {
        speed = 8.5;
        if (mem.retargetTimer <= 0 || dist2D(bot.x, bot.z, mem.targetX, mem.targetZ) < 10) {
          // Pick a district that isn't already solidly owned by this bot's team
          const desiredSign = bot.team === 'suffragist' ? -1 : 1;
          const contested = SOAPBOX_STAGES.filter((st) => {
            const val = this.turfWar?.districtControl[st.district] ?? 0;
            return val * desiredSign < 70;
          });
          const pool = contested.length > 0 ? contested : SOAPBOX_STAGES;
          const pick = pool[Math.floor(Math.random() * pool.length)];
          mem.targetX = pick.x + (Math.random() - 0.5) * 32;
          mem.targetZ = pick.z + (Math.random() - 0.5) * 32;
          mem.retargetTimer = 5 + Math.random() * 5;
        }
        if (mem.chantTimer <= 0) {
          this.handleDeed(bot.id, Math.random() < 0.5 ? 'chalk' : 'leaflet', nowMs);
          mem.chantTimer = 2.4 + Math.random() * 2.6;
        }
      } else if (this.mode === 'stop_the_press' && this.stopThePress && this.phase === 'active') {
        const stp = this.stopThePress;
        if (stp.carrierId === bot.id) {
          // Carrier flees the nearest pursuer!
          speed = 8.9;
          let nearestChaser: MpPlayerState | null = null;
          let bestD = Infinity;
          for (const other of runners) {
            if (other.id === bot.id) continue;
            const d = dist2D(bot.x, bot.z, other.x, other.z);
            if (d < bestD) {
              bestD = d;
              nearestChaser = other;
            }
          }
          if (nearestChaser && bestD < 95) {
            const dx = bot.x - nearestChaser.x;
            const dz = bot.z - nearestChaser.z;
            const len = Math.hypot(dx, dz) || 1;
            mem.targetX = clamp(bot.x + (dx / len) * 55, -240, 240);
            mem.targetZ = clamp(bot.z + (dz / len) * 55, -240, 240);
          } else if (mem.retargetTimer <= 0) {
            const pick =
              CAMPAIGNER_SCATTER_SPAWNS[Math.floor(Math.random() * CAMPAIGNER_SCATTER_SPAWNS.length)];
            mem.targetX = pick.x;
            mem.targetZ = pick.z;
            mem.retargetTimer = 4 + Math.random() * 3;
          }
        } else {
          // Everyone else chases the Golden Dispatch Bag / carrier!
          speed = 9.4;
          mem.targetX = stp.x;
          mem.targetZ = stp.z;
        }
      } else if (this.mode === 'hide_and_seek' && (this.phase === 'active' || this.phase === 'countdown')) {
        if (bot.found) {
          speed = 4.2;
          bot.hiding = false;
          if (mem.retargetTimer <= 0) {
            const pick =
              CAMPAIGNER_SCATTER_SPAWNS[Math.floor(Math.random() * CAMPAIGNER_SCATTER_SPAWNS.length)];
            mem.targetX = pick.x;
            mem.targetZ = pick.z;
            mem.retargetTimer = 6 + Math.random() * 4;
          }
        } else if (bot.role === 'bobby') {
          speed = 8.6;
          bot.hiding = false;
          let best: MpPlayerState | null = null;
          let bestD = Infinity;
          for (const other of runners) {
            if (other.role !== 'campaigner' || other.found) continue;
            const d = dist2D(bot.x, bot.z, other.x, other.z);
            const notice =
              other.hiding && other.speed <= HIDE_AND_SEEK_RULES.tuckMaxSpeed ? 14 : 40;
            if (d <= notice && d < bestD) {
              bestD = d;
              best = other;
            }
          }
          if (best) {
            mem.targetX = best.x;
            mem.targetZ = best.z;
          } else if (mem.retargetTimer <= 0 || dist2D(bot.x, bot.z, mem.targetX, mem.targetZ) < 8) {
            const pick =
              CAMPAIGNER_SCATTER_SPAWNS[Math.floor(Math.random() * CAMPAIGNER_SCATTER_SPAWNS.length)];
            mem.targetX = pick.x + (Math.random() - 0.5) * 18;
            mem.targetZ = pick.z + (Math.random() - 0.5) * 18;
            mem.retargetTimer = 4 + Math.random() * 3;
          }
        } else {
          let nearestSeeker: MpPlayerState | null = null;
          let threatD = Infinity;
          for (const other of runners) {
            if (other.role !== 'bobby') continue;
            const d = dist2D(bot.x, bot.z, other.x, other.z);
            if (d < threatD) {
              threatD = d;
              nearestSeeker = other;
            }
          }
          if (nearestSeeker && threatD < 12) {
            speed = 8.0;
            bot.hiding = false;
            const dx = bot.x - nearestSeeker.x;
            const dz = bot.z - nearestSeeker.z;
            const len = Math.hypot(dx, dz) || 1;
            mem.targetX = clamp(bot.x + (dx / len) * 36, -240, 240);
            mem.targetZ = clamp(bot.z + (dz / len) * 36, -240, 240);
            mem.retargetTimer = 1.4;
          } else if (dist2D(bot.x, bot.z, mem.targetX, mem.targetZ) < 2.4) {
            speed = 0;
            mem.targetX = bot.x;
            mem.targetZ = bot.z;
          } else {
            speed = 7.2;
            bot.hiding = false;
          }
        }
      } else if (this.mode === 'bike_tricks' && this.phase === 'active') {
        speed = 8.6;
        bot.vehicleKind = 'bicycle';
        if (mem.retargetTimer <= 0 || dist2D(bot.x, bot.z, mem.targetX, mem.targetZ) < 8) {
          const pick = BLITZ_LOCATIONS[Math.floor(Math.random() * BLITZ_LOCATIONS.length)];
          mem.targetX = pick.x + (Math.random() - 0.5) * 24;
          mem.targetZ = pick.z + (Math.random() - 0.5) * 24;
          mem.retargetTimer = 4 + Math.random() * 4;
        }
      } else if (this.mode === 'king_of_soapbox' && this.soapbox && this.phase === 'active') {
        const sb = this.soapbox;
        const dToSb = dist2D(bot.x, bot.z, sb.x, sb.z);
        if (dToSb > sb.radius * 0.65) {
          speed = 9.2;
          mem.targetX = sb.x + (Math.random() - 0.5) * 10;
          mem.targetZ = sb.z + (Math.random() - 0.5) * 10;
        } else {
          speed = 2.6;
          if (mem.chantTimer <= 0) {
            this.handleChant(bot.id, undefined, nowMs);
            mem.chantTimer = 1.8 + Math.random() * 2.2;
          }
        }
      } else {
        // Free-roam stroll between landmarks
        speed = 6.2;
        if (mem.retargetTimer <= 0 || dist2D(bot.x, bot.z, mem.targetX, mem.targetZ) < 6) {
          const pick =
            BLITZ_LOCATIONS[Math.floor(Math.random() * BLITZ_LOCATIONS.length)];
          mem.targetX = pick.x + (Math.random() - 0.5) * 20;
          mem.targetZ = pick.z + (Math.random() - 0.5) * 20;
          mem.retargetTimer = 5 + Math.random() * 5;
        }
        if (mem.chantTimer <= 0) {
          this.handleChant(bot.id, undefined, nowMs);
          mem.chantTimer = 6 + Math.random() * 8;
        }
      }

      if (this.phase === 'countdown') {
        bot.speed = 0;
        if (this.mode === 'hide_and_seek' && bot.role === 'campaigner' && !bot.found) {
          bot.hiding = true;
        }
        continue;
      }

      const dx = mem.targetX - bot.x;
      const dz = mem.targetZ - bot.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 1.2) {
        const vx = (dx / dist) * speed;
        const vz = (dz / dist) * speed;
        let nextX = clamp(bot.x + vx * dt, -WORLD_PLAYABLE_LIMIT, WORLD_PLAYABLE_LIMIT);
        let nextZ = clamp(bot.z + vz * dt, -WORLD_PLAYABLE_LIMIT, WORLD_PLAYABLE_LIMIT);

        // Slide smoothly around buildings
        const res = resolveCircleAABB(bot.x, bot.z, nextX, nextZ, BOT_PLAYER_RADIUS, 0);
        nextX = res.x;
        nextZ = res.z;

        const moved = Math.hypot(nextX - bot.x, nextZ - bot.z);
        if (moved < 0.05 && mem.retargetTimer < 2) {
          // Nudged into a corner — pick a fresh street waypoint
          const fallback =
            CAMPAIGNER_SCATTER_SPAWNS[Math.floor(Math.random() * CAMPAIGNER_SCATTER_SPAWNS.length)];
          mem.targetX = fallback.x;
          mem.targetZ = fallback.z;
          mem.retargetTimer = 2.5;
        }

        bot.heading = Math.atan2(nextX - bot.x, nextZ - bot.z);
        bot.x = nextX;
        bot.z = nextZ;
        bot.speed = moved / Math.max(dt, 0.001);
        bot.district = getDistrictAt(bot.x, bot.z);
      } else {
        bot.speed = 0;
      }

      if (this.mode === 'hide_and_seek' && this.phase === 'active') {
        const tuckedStill =
          bot.role === 'campaigner' &&
          !bot.found &&
          bot.speed <= HIDE_AND_SEEK_RULES.tuckMaxSpeed &&
          dist2D(bot.x, bot.z, mem.targetX, mem.targetZ) < 2.6;
        bot.hiding = tuckedStill;
      }

      if (this.mode === 'bike_tricks' && this.phase === 'active' && bot.vehicleKind === 'bicycle') {
        if (bot.speed >= 4 && mem.chantTimer <= 0) {
          const kinds: readonly MpBikeTrick[] = ['wheelie', 'spin', 'stoppie', 'hop'];
          const kind = kinds[Math.abs(Math.floor(nowMs / 700 + bot.x)) % kinds.length];
          this.handleTrick(bot.id, kind, nowMs, Math.max(bot.speed, 6));
          mem.chantTimer = 2.4 + Math.random() * 2.2;
        }
      }
    }
  }

  private pickSpawnForNewPlayer(seedOffset = 0): Vec2 {
    const idx = (this.players.size + seedOffset) % CAMPAIGNER_SCATTER_SPAWNS.length;
    const base = CAMPAIGNER_SCATTER_SPAWNS[idx];
    const angle = ((this.players.size + seedOffset) * 1.35) % (Math.PI * 2);
    return findNearestSafePoint(
      base.x + Math.cos(angle) * 3.5,
      base.z + Math.sin(angle) * 3.5,
      0.8,
      0,
    );
  }

  private pushFeed(text: string, tone: MpFeedEvent['tone']): void {
    this.feed.unshift({
      id: this.nextFeedId++,
      at: this.nowMs,
      text,
      tone,
    });
    if (this.feed.length > MAX_FEED_EVENTS) {
      this.feed.length = MAX_FEED_EVENTS;
    }
  }
}
