export type Vec2 = { x: number; z: number };
export type Vec3 = { x: number; y: number; z: number };

export type DistrictId =
  | 'princes_parade'
  | 'fleet_press'
  | 'wspu_hq'
  | 'market_square'
  | 'royal_mile'
  | 'parliament_square';

export type LandmarkId =
  | 'parliament_palace'
  | 'princes_monument'
  | 'market_clocktower'
  | 'fleet_press_hall'
  | 'wspu_hq'
  | 'bookshop'
  | 'assembly_arch'
  | 'calton_bail_house';

export type CharacterPortraitId = 'pankhurst' | 'inglis' | 'dunlop' | 'macleod';
export type TacticsPath = 'suffragist' | 'suffragette' | 'joint';
export type CampaignProfile = 'suffragist' | 'balanced' | 'suffragette';
export type AlertStars = 0 | 1 | 2 | 3 | 4 | 5;
export type VehicleKind = 'bicycle' | 'motorcar' | 'delivery_van' | 'tram';

/** Tricks a pupil can perform on a Safety Bicycle during the classroom parade. */
export type BikeTrickKind = 'wheelie' | 'spin' | 'stoppie' | 'hop';
export type RadioStation = 'march_of_women' | 'edwardian_ragtime' | 'city_ambience' | 'off';
export type ScreenMode =
  | 'title'
  | 'playing'
  | 'briefing'
  | 'newspaper'
  | 'scrapbook'
  | 'report'
  | 'pause'
  | 'quiz'
  | 'postcard'
  | 'reason'
  | 'certificate'
  | 'multiplayer_lobby'
  | 'host_whiteboard';

export type SashColor =
  | 'wspu_tricolour'
  | 'suffragist_r_w_g'
  | 'scottish_tartan'
  | 'wfl_green_gold' // Unlockable: Women's Freedom League (green, white & gold)
  | 'gude_cause_gold'; // Unlockable: all 12 History Postcards
export type OutfitStyle =
  | 'coat_hat'
  | 'blouse_boater'
  | 'tweed_cap'
  | 'fishwife_shawl' // Unlockable: Musselburgh fishwife (Gude Cause 1909)
  | 'graduate_gown' // Unlockable: University graduates' contingent
  | 'tartan_cloak'; // Unlockable: 6 History Postcards

/** Teacher-selectable renderer quality: Auto adapts resolution to keep play smooth. */
export type GraphicsQuality = 'auto' | 'smooth' | 'sharp';

export interface PlayerCustomization {
  sashColor: SashColor;
  outfitStyle: OutfitStyle;
}

export interface AccessibilitySettings {
  dyslexiaMode: boolean;
  readAloudEnabled: boolean;
  muted: boolean;
  touchControls: 'auto' | 'on' | 'off';
  noArrestMode: boolean; // Teacher ASN / Explorer mode
  freeRoamMode: boolean; // Teacher Free-Roam toggle
  graphicsQuality?: GraphicsQuality; // Teacher Tools: Auto / Smooth / Sharp
  vignette?: boolean; // Soft darkened screen edges (v2.2, default on)
}

export type MissionId =
  | 'm1_hot_off_press'
  | 'm2_suffragist'
  | 'm2_suffragette'
  | 'm3_deeds_on_skyline'
  | 'm4_suffragist'
  | 'm4_suffragette'
  | 'm5_census_boycott'
  | 'm6_chalk_boycott'
  | 'm6_broken_pane'
  | 'm7_underground_press'
  | 'm5_breaking_cordon'
  | 'm6_grand_march';

export type MissionSlot = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;

export type MissionStepKind =
  | 'enter_vehicle'
  | 'reach_location'
  | 'interact_point'
  | 'rally_citizens'
  | 'escape_heat'
  | 'chant_challenge'
  | 'grand_march_checkpoint';

export type IndoorSceneId = 'parliament' | 'press_cellar' | 'tea_rooms';

export interface MissionStep {
  id: string;
  kind: MissionStepKind;
  instruction: string;
  district: DistrictId;
  interactPos: Vec2;
  visualPos?: Vec3;
  radius: number;
  requiredCount?: number;
  requiredVehicle?: VehicleKind;
  alertOnComplete?: AlertStars;
  supportDelta?: number;
  pressDelta?: number;
  beaconColor: 'green' | 'purple' | 'gold';
  requiresTimingBar?: boolean;
  timingLabel?: string;
  windowTargetId?: string;
  chalkAction?: boolean;
  leafletAction?: boolean;
  indoorScene?: IndoorSceneId;
}

export interface MissionDef {
  id: MissionId;
  slot: MissionSlot;
  title: string;
  subtitle: string;
  path: TacticsPath;
  giver: CharacterPortraitId;
  giverName: string;
  briefingLines: string[];
  historicalNote: string;
  startPos: Vec2;
  steps: MissionStep[];
  rewardSupport: number;
  rewardPress: number;
  newspaperKey: string;
  atmosphere?: 'golden_hour' | 'twilight';
}

export interface PostcardDef {
  id: string;
  number: number; // 1..12
  title: string;
  year: string;
  district: DistrictId;
  position: Vec2;
  summary: string;
  quote: string;
  attribution: string;
}

export interface NewspaperIssue {
  id: string;
  variant: 'mission' | 'arrest' | 'finale';
  masthead: string;
  dateLine: string;
  headline: string;
  subheadline: string;
  body: string;
  editionNote: string;
  posterAsset: string;
  supportDelta: number;
  pressDelta: number;
}

export interface PersistedSaveV1 {
  version: 1;
  customization: PlayerCustomization;
  publicSupport: number; // 0..100
  pressCoverage: number; // 0..100
  completedMissions: MissionId[];
  completedSlots: MissionSlot[];
  branchChoices: Partial<Record<2 | 4 | 6, 'suffragist' | 'suffragette'>>;
  collectedPostcards: string[];
  arrestCount: number;
  marchersRecruited: number;
  brokenWindows?: string[];
  windowSmashingUnlocked?: boolean;
  accessibility: AccessibilitySettings;
  // v2.2 learning additions (optional so older saves and older game versions stay compatible)
  pupilName?: string; // First name typed by the pupil (stays on this Chromebook only)
  quizAnswers?: Partial<Record<MissionId, boolean>>; // First answer to each post-mission question
  choiceReasons?: Partial<Record<2 | 4 | 6, string>>; // Why the pupil chose a path
  seenUnlocks?: string[]; // Outfit/sash unlocks already announced
}

export interface GameState extends PersistedSaveV1 {
  screen: ScreenMode;
  activeMissionId: MissionId | null;
  activeStepIndex: number;
  stepProgress: number;
  alertStars: AlertStars;
  heatCooldownSec: number; // 0..12s break-LOS timer
  radioStation: RadioStation;
  activeVehicleId: string | null;
  activeVehicleKind: VehicleKind | null;
  currentDistrict: DistrictId;
  inSafeHouse: boolean;
  bannerUnfurledIds: string[];
}

export type SfxName =
  | 'whistle'
  | 'tram_bell'
  | 'car_horn'
  | 'bike_bell'
  | 'leaflet'
  | 'megaphone'
  | 'crowd_cheer'
  | 'banner_unfurl'
  | 'newspaper_press'
  | 'mission_complete'
  | 'postcard_pickup'
  | 'chant'
  | 'glass_shatter'
  | 'chalk_scrape'
  | 'disguise_swap'
  // v2.2 interaction sounds
  | 'ui_click'
  | 'page_turn'
  | 'quiz_correct'
  | 'quiz_wrong'
  | 'stamp'
  | 'unlock_fanfare'
  | 'citizen_hooray'
  | 'door_open'
  | 'rope_pull'
  | 'typewriter_key'
  | 'pen_scratch'
  | 'clock_chime';

export interface DirectorContext {
  playerPos: Vec2;
  activeVehicleKind: VehicleKind | null;
  interactPressed: boolean;
  chantPressed: boolean;
  nearbyCitizenCount: number;
  bobbyHasLOS: boolean;
  dt: number;
}

export interface DirectorEvent {
  type:
    | 'step_progress'
    | 'step_complete'
    | 'mission_complete'
    | 'alert_escalated'
    | 'alert_cleared'
    | 'banner_unfurled'
    | 'citizen_rallied'
    | 'chant_pulse'
    | 'sfx';
  sfx?: SfxName;
  bannerId?: string;
  missionId?: MissionId;
  newspaper?: NewspaperIssue;
  toast?: string;
}

export interface VehicleSnapshot {
  id: string;
  kind: VehicleKind;
  x: number;
  z: number;
  heading: number;
  speed: number;
  occupied: boolean;
}

export interface MinimapNpcBlip {
  x: number;
  z: number;
  kind: 'bobby' | 'macleod' | 'marcher' | 'black_maria';
  alerted: boolean;
}

export interface MinimapRemotePlayerBlip {
  x: number;
  z: number;
  name: string;
  isBobby: boolean;
}

export interface MinimapFrameData {
  playerX: number;
  playerZ: number;
  playerHeading: number;
  waypoint: { x: number; z: number; color: 'green' | 'purple' | 'gold' } | null;
  streetEvent?: { x: number; z: number } | null;
  vehicles: readonly VehicleSnapshot[];
  npcs: readonly MinimapNpcBlip[];
  uncollectedPostcards: readonly PostcardDef[];
  remotePlayers?: readonly MinimapRemotePlayerBlip[];
  mpObjectives?: readonly { x: number; z: number; color: 'green' | 'purple' | 'gold' }[];
}

export interface TelemetrySnapshot {
  readonly screen: ScreenMode;
  readonly paused: boolean;
  readonly playerPos: Readonly<Vec2>;
  readonly currentDistrict: DistrictId;
  readonly activeVehicleKind: VehicleKind | null;
  readonly publicSupport: number;
  readonly pressCoverage: number;
  readonly alertStars: AlertStars;
  readonly arrestCount: number;
  readonly activeMissionId: MissionId | null;
  readonly activeStepIndex: number;
  readonly stepProgress: number;
  readonly completedSlots: readonly MissionSlot[];
  readonly collectedPostcardsCount: number;
  readonly marchersRecruited: number;
  readonly radioStation: RadioStation;
  readonly muted: boolean;
  readonly dyslexiaMode: boolean;
  readonly noArrestMode: boolean;
  readonly freeRoamMode: boolean;
  readonly fps: number;
  readonly drawCalls: number;
  readonly webglOk: boolean;
}
