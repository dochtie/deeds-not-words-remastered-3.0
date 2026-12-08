import type {
  AccessibilitySettings,
  AlertStars,
  CampaignProfile,
  DistrictId,
  GameState,
  GraphicsQuality,
  MissionDef,
  MissionId,
  MissionSlot,
  NewspaperIssue,
  OutfitStyle,
  PersistedSaveV1,
  PlayerCustomization,
  RadioStation,
  SashColor,
  ScreenMode,
  VehicleKind,
} from '../types/game';
import { CITY_LAYOUT, getDistrictAt } from '../world/cityData';
import { M3_BANNER_STEP_IDS, MINISTRY_WINDOWS, MISSIONS } from '../data/missions';
import { POSTCARDS } from '../data/postcards';
import { createArrestNewspaper, createMissionNewspaper } from '../data/newspapers';

export const SAVE_STORAGE_KEY = 'deeds_not_words_save_v1';
export const HEAT_COOLDOWN_DURATION_SEC = 12;
export const ARREST_PRESS_BONUS = 5;

export interface StorageLike {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
  removeItem(k: string): void;
}

const RADIO_ORDER: readonly RadioStation[] = [
  'march_of_women',
  'edwardian_ragtime',
  'city_ambience',
  'off',
];

const VALID_SASH_COLORS: ReadonlySet<SashColor> = new Set([
  'wspu_tricolour',
  'suffragist_r_w_g',
  'scottish_tartan',
  'wfl_green_gold',
  'gude_cause_gold',
]);

const VALID_OUTFIT_STYLES: ReadonlySet<OutfitStyle> = new Set([
  'coat_hat',
  'blouse_boater',
  'tweed_cap',
  'fishwife_shawl',
  'graduate_gown',
  'tartan_cloak',
]);

const VALID_GRAPHICS_QUALITY: ReadonlySet<GraphicsQuality> = new Set(['auto', 'smooth', 'sharp']);

/** Keeps a pupil's typed first name short, printable and free of markup. */
export function sanitizePupilName(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[^A-Za-z\u00C0-\u024F' -]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 20);
}

const VALID_TOUCH_MODES: ReadonlySet<AccessibilitySettings['touchControls']> = new Set([
  'auto',
  'on',
  'off',
]);

const VALID_MISSION_IDS: ReadonlySet<MissionId> = new Set(MISSIONS.map((m) => m.id));
const VALID_MISSION_SLOTS: ReadonlySet<MissionSlot> = new Set([1, 2, 3, 4, 5, 6, 7, 8, 9]);
const VALID_POSTCARD_IDS: ReadonlySet<string> = new Set(POSTCARDS.map((p) => p.id));
const VALID_WINDOW_IDS: ReadonlySet<string> = new Set(MINISTRY_WINDOWS.map((w) => w.id));
const MISSION_BY_ID: ReadonlyMap<MissionId, MissionDef> = new Map(MISSIONS.map((m) => [m.id, m]));

function clampMeter(value: number, fallback = 0): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(100, Math.max(0, value));
}

function safeDelta(delta: number): number {
  return Number.isFinite(delta) ? delta : 0;
}

function clampAlertStars(stars: number): AlertStars {
  if (!Number.isFinite(stars)) return 0;
  return Math.min(5, Math.max(0, Math.round(stars))) as AlertStars;
}

function clampHeatCooldown(sec: number): number {
  if (!Number.isFinite(sec)) return 0;
  return Math.min(HEAT_COOLDOWN_DURATION_SEC, Math.max(0, sec));
}

function clampNonNegativeInt(value: number, fallback = 0): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.max(0, Math.floor(value));
}

function createDefaultPersistedSave(): PersistedSaveV1 {
  return {
    version: 1,
    customization: {
      sashColor: 'wspu_tricolour',
      outfitStyle: 'coat_hat',
    },
    publicSupport: 0,
    pressCoverage: 0,
    completedMissions: [],
    completedSlots: [],
    branchChoices: {},
    collectedPostcards: [],
    arrestCount: 0,
    marchersRecruited: 0,
    brokenWindows: [],
    windowSmashingUnlocked: false,
    accessibility: {
      dyslexiaMode: false,
      readAloudEnabled: false,
      muted: false,
      touchControls: 'auto',
      noArrestMode: false,
      freeRoamMode: false,
      graphicsQuality: 'auto',
      vignette: true,
    },
    pupilName: '',
    quizAnswers: {},
    choiceReasons: {},
    seenUnlocks: [],
  };
}

function deriveInitialBanners(completedMissions: readonly MissionId[]): string[] {
  if (completedMissions.includes('m3_deeds_on_skyline')) {
    return [...M3_BANNER_STEP_IDS];
  }
  return [];
}

function createDefaultGameState(saved?: PersistedSaveV1): GameState {
  const base = saved ?? createDefaultPersistedSave();
  return {
    version: 1,
    customization: { ...base.customization },
    publicSupport: base.publicSupport,
    pressCoverage: base.pressCoverage,
    completedMissions: [...base.completedMissions],
    completedSlots: [...base.completedSlots],
    branchChoices: { ...base.branchChoices },
    collectedPostcards: [...base.collectedPostcards],
    arrestCount: base.arrestCount,
    marchersRecruited: base.marchersRecruited,
    brokenWindows: [...(base.brokenWindows ?? [])],
    windowSmashingUnlocked: Boolean(base.windowSmashingUnlocked),
    accessibility: { ...base.accessibility },
    pupilName: base.pupilName ?? '',
    quizAnswers: { ...(base.quizAnswers ?? {}) },
    choiceReasons: { ...(base.choiceReasons ?? {}) },
    seenUnlocks: [...(base.seenUnlocks ?? [])],
    screen: 'title',
    activeMissionId: null,
    activeStepIndex: 0,
    stepProgress: 0,
    alertStars: 0,
    heatCooldownSec: 0,
    radioStation: 'march_of_women',
    activeVehicleId: null,
    activeVehicleKind: null,
    currentDistrict: getDistrictAt(CITY_LAYOUT.playerStart.x, CITY_LAYOUT.playerStart.z),
    inSafeHouse: false,
    bannerUnfurledIds: deriveInitialBanners(base.completedMissions),
  };
}

function freezeGameState(state: GameState): Readonly<GameState> {
  Object.freeze(state.customization);
  Object.freeze(state.accessibility);
  Object.freeze(state.branchChoices);
  Object.freeze(state.completedMissions);
  Object.freeze(state.completedSlots);
  Object.freeze(state.collectedPostcards);
  Object.freeze(state.bannerUnfurledIds);
  if (state.brokenWindows) {
    Object.freeze(state.brokenWindows);
  }
  if (state.quizAnswers) Object.freeze(state.quizAnswers);
  if (state.choiceReasons) Object.freeze(state.choiceReasons);
  if (state.seenUnlocks) Object.freeze(state.seenUnlocks);
  return Object.freeze(state);
}

function resolveDefaultStorage(): StorageLike | null {
  try {
    if (
      typeof globalThis !== 'undefined' &&
      'localStorage' in globalThis &&
      globalThis.localStorage
    ) {
      return globalThis.localStorage;
    }
  } catch {
    // Blocked by browser privacy settings or managed Chromebook policy
  }
  return null;
}

function parsePersistedSave(raw: string | null): PersistedSaveV1 | null {
  if (typeof raw !== 'string' || raw.trim().length === 0) {
    return null;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return null;
  }

  const obj = parsed as Record<string, unknown>;
  if (obj.version !== 1) {
    return null;
  }

  const defaults = createDefaultPersistedSave();

  // Customization
  const rawCustom =
    obj.customization && typeof obj.customization === 'object' && !Array.isArray(obj.customization)
      ? (obj.customization as Record<string, unknown>)
      : {};
  const sashColor = VALID_SASH_COLORS.has(rawCustom.sashColor as SashColor)
    ? (rawCustom.sashColor as SashColor)
    : defaults.customization.sashColor;
  const outfitStyle = VALID_OUTFIT_STYLES.has(rawCustom.outfitStyle as OutfitStyle)
    ? (rawCustom.outfitStyle as OutfitStyle)
    : defaults.customization.outfitStyle;

  // Meters
  const publicSupport =
    typeof obj.publicSupport === 'number' ? clampMeter(obj.publicSupport, 0) : 0;
  const pressCoverage =
    typeof obj.pressCoverage === 'number' ? clampMeter(obj.pressCoverage, 0) : 0;

  // Completed missions & slots
  const completedMissionSet = new Set<MissionId>();
  if (Array.isArray(obj.completedMissions)) {
    for (const item of obj.completedMissions) {
      if (typeof item === 'string' && VALID_MISSION_IDS.has(item as MissionId)) {
        completedMissionSet.add(item as MissionId);
      }
    }
  }
  const completedMissions = Array.from(completedMissionSet);

  const completedSlotSet = new Set<MissionSlot>();
  if (Array.isArray(obj.completedSlots)) {
    for (const item of obj.completedSlots) {
      if (typeof item === 'number' && VALID_MISSION_SLOTS.has(item as MissionSlot)) {
        completedSlotSet.add(item as MissionSlot);
      }
    }
  }
  for (const missionId of completedMissions) {
    const mission = MISSION_BY_ID.get(missionId);
    if (mission) {
      completedSlotSet.add(mission.slot);
    }
  }
  const completedSlots = Array.from(completedSlotSet).sort((a, b) => a - b);

  // Branch choices (slots 2, 4 & 6)
  const branchChoices: Partial<Record<2 | 4 | 6, 'suffragist' | 'suffragette'>> = {};
  const rawBranches =
    obj.branchChoices && typeof obj.branchChoices === 'object' && !Array.isArray(obj.branchChoices)
      ? (obj.branchChoices as Record<string, unknown>)
      : {};
  for (const slot of [2, 4, 6] as const) {
    const val = rawBranches[String(slot)];
    if (val === 'suffragist' || val === 'suffragette') {
      branchChoices[slot] = val;
    }
  }
  if (!branchChoices[2]) {
    if (completedMissionSet.has('m2_suffragist')) branchChoices[2] = 'suffragist';
    else if (completedMissionSet.has('m2_suffragette')) branchChoices[2] = 'suffragette';
  }
  if (!branchChoices[4]) {
    if (completedMissionSet.has('m4_suffragist')) branchChoices[4] = 'suffragist';
    else if (completedMissionSet.has('m4_suffragette')) branchChoices[4] = 'suffragette';
  }
  if (!branchChoices[6]) {
    if (completedMissionSet.has('m6_chalk_boycott')) branchChoices[6] = 'suffragist';
    else if (completedMissionSet.has('m6_broken_pane')) branchChoices[6] = 'suffragette';
  }

  // Collected postcards
  const collectedPostcardSet = new Set<string>();
  if (Array.isArray(obj.collectedPostcards)) {
    for (const item of obj.collectedPostcards) {
      if (typeof item === 'string' && VALID_POSTCARD_IDS.has(item)) {
        collectedPostcardSet.add(item);
      }
    }
  }
  const collectedPostcards = Array.from(collectedPostcardSet);

  // Broken Ministry windows (1912 campaign + Free-Roam)
  const brokenWindowSet = new Set<string>();
  if (Array.isArray(obj.brokenWindows)) {
    for (const item of obj.brokenWindows) {
      if (typeof item === 'string' && VALID_WINDOW_IDS.has(item)) {
        brokenWindowSet.add(item);
      }
    }
  }
  const brokenWindows = Array.from(brokenWindowSet);
  const windowSmashingUnlocked =
    Boolean(obj.windowSmashingUnlocked) ||
    brokenWindows.length > 0 ||
    completedMissionSet.has('m6_broken_pane') ||
    completedSlotSet.has(6);

  // Counters
  const arrestCount = typeof obj.arrestCount === 'number' ? clampNonNegativeInt(obj.arrestCount) : 0;
  const marchersRecruited =
    typeof obj.marchersRecruited === 'number' ? clampNonNegativeInt(obj.marchersRecruited) : 0;

  // Accessibility
  const rawAcc =
    obj.accessibility && typeof obj.accessibility === 'object' && !Array.isArray(obj.accessibility)
      ? (obj.accessibility as Record<string, unknown>)
      : {};
  const accessibility: AccessibilitySettings = {
    dyslexiaMode:
      typeof rawAcc.dyslexiaMode === 'boolean'
        ? rawAcc.dyslexiaMode
        : defaults.accessibility.dyslexiaMode,
    readAloudEnabled:
      typeof rawAcc.readAloudEnabled === 'boolean'
        ? rawAcc.readAloudEnabled
        : defaults.accessibility.readAloudEnabled,
    muted: typeof rawAcc.muted === 'boolean' ? rawAcc.muted : defaults.accessibility.muted,
    touchControls: VALID_TOUCH_MODES.has(rawAcc.touchControls as AccessibilitySettings['touchControls'])
      ? (rawAcc.touchControls as AccessibilitySettings['touchControls'])
      : defaults.accessibility.touchControls,
    noArrestMode:
      typeof rawAcc.noArrestMode === 'boolean'
        ? rawAcc.noArrestMode
        : defaults.accessibility.noArrestMode,
    freeRoamMode:
      typeof rawAcc.freeRoamMode === 'boolean'
        ? rawAcc.freeRoamMode
        : defaults.accessibility.freeRoamMode,
    graphicsQuality: VALID_GRAPHICS_QUALITY.has(rawAcc.graphicsQuality as GraphicsQuality)
      ? (rawAcc.graphicsQuality as GraphicsQuality)
      : 'auto',
    vignette: typeof rawAcc.vignette === 'boolean' ? rawAcc.vignette : true,
  };

  // v2.2 learning additions (all optional)
  const pupilName = sanitizePupilName(obj.pupilName);
  const quizAnswers: Partial<Record<MissionId, boolean>> = {};
  if (obj.quizAnswers && typeof obj.quizAnswers === 'object' && !Array.isArray(obj.quizAnswers)) {
    for (const [k, v] of Object.entries(obj.quizAnswers as Record<string, unknown>)) {
      if (VALID_MISSION_IDS.has(k as MissionId) && typeof v === 'boolean') {
        quizAnswers[k as MissionId] = v;
      }
    }
  }
  const choiceReasons: Partial<Record<2 | 4 | 6, string>> = {};
  if (obj.choiceReasons && typeof obj.choiceReasons === 'object' && !Array.isArray(obj.choiceReasons)) {
    const rawReasons = obj.choiceReasons as Record<string, unknown>;
    for (const slot of [2, 4, 6] as const) {
      const val = rawReasons[String(slot)];
      if (typeof val === 'string' && val.length > 0 && val.length <= 200) {
        choiceReasons[slot] = val;
      }
    }
  }
  const seenUnlocks: string[] = [];
  if (Array.isArray(obj.seenUnlocks)) {
    for (const item of obj.seenUnlocks) {
      if (typeof item === 'string' && item.length <= 40 && !seenUnlocks.includes(item)) {
        seenUnlocks.push(item);
      }
    }
  }

  return {
    version: 1,
    customization: { sashColor, outfitStyle },
    publicSupport,
    pressCoverage,
    completedMissions,
    completedSlots,
    branchChoices,
    collectedPostcards,
    arrestCount,
    marchersRecruited,
    brokenWindows,
    windowSmashingUnlocked,
    accessibility,
    pupilName,
    quizAnswers,
    choiceReasons,
    seenUnlocks,
  };
}

export class GameStore {
  private readonly storage: StorageLike | null;
  private state: Readonly<GameState>;
  private readonly listeners = new Set<(state: Readonly<GameState>) => void>();
  private existingSave: boolean;
  private resetGeneration = 0;

  constructor(storage?: StorageLike | null) {
    this.storage = storage === undefined ? resolveDefaultStorage() : storage;
    let raw: string | null = null;
    try {
      raw = this.storage?.getItem(SAVE_STORAGE_KEY) ?? null;
    } catch {
      raw = null;
    }
    const loaded = parsePersistedSave(raw);
    this.existingSave = loaded !== null;
    this.state = freezeGameState(createDefaultGameState(loaded ?? undefined));
  }

  private setState(next: GameState): void {
    this.state = freezeGameState(next);
  }

  getState(): Readonly<GameState> {
    return this.state;
  }

  hasExistingSave(): boolean {
    return this.existingSave;
  }

  getResetGeneration(): number {
    return this.resetGeneration;
  }

  subscribe(listener: (state: Readonly<GameState>) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify(): void {
    const snapshot = this.state;
    for (const listener of Array.from(this.listeners)) {
      listener(snapshot);
    }
  }

  private persist(): void {
    if (!this.storage) return;
    const payload: PersistedSaveV1 = {
      version: 1,
      customization: { ...this.state.customization },
      publicSupport: this.state.publicSupport,
      pressCoverage: this.state.pressCoverage,
      completedMissions: [...this.state.completedMissions],
      completedSlots: [...this.state.completedSlots],
      branchChoices: { ...this.state.branchChoices },
      collectedPostcards: [...this.state.collectedPostcards],
      arrestCount: this.state.arrestCount,
      marchersRecruited: this.state.marchersRecruited,
      brokenWindows: [...(this.state.brokenWindows ?? [])],
      windowSmashingUnlocked: Boolean(this.state.windowSmashingUnlocked),
      accessibility: { ...this.state.accessibility },
      pupilName: this.state.pupilName ?? '',
      quizAnswers: { ...(this.state.quizAnswers ?? {}) },
      choiceReasons: { ...(this.state.choiceReasons ?? {}) },
      seenUnlocks: [...(this.state.seenUnlocks ?? [])],
    };
    try {
      this.storage.setItem(SAVE_STORAGE_KEY, JSON.stringify(payload));
      this.existingSave = true;
    } catch {
      // Ignore QuotaExceededError / SecurityError so gameplay never crashes
    }
  }

  setScreen(screen: ScreenMode): void {
    if (this.state.screen === screen) return;
    this.setState({ ...this.state, screen });
    this.notify();
  }

  setCustomization(custom: Partial<PlayerCustomization>): void {
    const nextSash =
      custom.sashColor !== undefined && VALID_SASH_COLORS.has(custom.sashColor)
        ? custom.sashColor
        : this.state.customization.sashColor;
    const nextOutfit =
      custom.outfitStyle !== undefined && VALID_OUTFIT_STYLES.has(custom.outfitStyle)
        ? custom.outfitStyle
        : this.state.customization.outfitStyle;

    if (
      nextSash === this.state.customization.sashColor &&
      nextOutfit === this.state.customization.outfitStyle
    ) {
      return;
    }

    this.setState({
      ...this.state,
      customization: { sashColor: nextSash, outfitStyle: nextOutfit },
    });
    this.persist();
    this.notify();
  }

  adjustMeters(supportDelta: number, pressDelta: number): void {
    const nextSupport = clampMeter(
      this.state.publicSupport + safeDelta(supportDelta),
      this.state.publicSupport,
    );
    const nextPress = clampMeter(
      this.state.pressCoverage + safeDelta(pressDelta),
      this.state.pressCoverage,
    );

    if (nextSupport === this.state.publicSupport && nextPress === this.state.pressCoverage) {
      return;
    }

    this.setState({
      ...this.state,
      publicSupport: nextSupport,
      pressCoverage: nextPress,
    });
    this.persist();
    this.notify();
  }

  setAlertStars(stars: AlertStars): void {
    const clamped = clampAlertStars(stars);
    const nextCooldown = clamped === 0 ? 0 : this.state.heatCooldownSec;
    if (clamped === this.state.alertStars && nextCooldown === this.state.heatCooldownSec) {
      return;
    }
    this.setState({
      ...this.state,
      alertStars: clamped,
      heatCooldownSec: nextCooldown,
    });
    this.notify();
  }

  setHeatCooldown(sec: number): void {
    const clamped = clampHeatCooldown(sec);
    if (clamped === this.state.heatCooldownSec) return;
    this.setState({
      ...this.state,
      heatCooldownSec: clamped,
    });
    this.notify();
  }

  recordArrest(): NewspaperIssue {
    const nextArrestCount = this.state.arrestCount + 1;
    const nextPress = clampMeter(this.state.pressCoverage + ARREST_PRESS_BONUS, this.state.pressCoverage);

    let nextStepIndex = this.state.activeStepIndex;
    const activeMission = this.state.activeMissionId
      ? MISSION_BY_ID.get(this.state.activeMissionId)
      : undefined;
    if (activeMission) {
      const activeStep = activeMission.steps[this.state.activeStepIndex];
      if (activeMission.id === 'm5_breaking_cordon') {
        // Prevent Bail House respawn teleporting Silk Banner next to Assembly Arch
        nextStepIndex = 0;
      } else if (activeStep?.kind === 'escape_heat') {
        // Rewind to preceding step across all missions so arrest never auto-completes escape_heat
        nextStepIndex = Math.max(0, this.state.activeStepIndex - 1);
      }
    }

    this.setState({
      ...this.state,
      arrestCount: nextArrestCount,
      pressCoverage: nextPress,
      alertStars: 0,
      heatCooldownSec: 0,
      activeStepIndex: nextStepIndex,
      stepProgress: 0,
    });
    this.persist();
    this.notify();

    return createArrestNewspaper(this.state, this.getCampaignProfile());
  }

  collectPostcard(id: string): boolean {
    if (!VALID_POSTCARD_IDS.has(id) || this.state.collectedPostcards.includes(id)) {
      return false;
    }
    this.setState({
      ...this.state,
      collectedPostcards: [...this.state.collectedPostcards, id],
    });
    this.persist();
    this.notify();
    return true;
  }

  startMission(id: MissionId): void {
    const mission = MISSION_BY_ID.get(id);
    if (!mission) return;
    const shouldUnlockWindows =
      Boolean(this.state.windowSmashingUnlocked) ||
      id === 'm6_broken_pane' ||
      mission.slot > 6;
    this.setState({
      ...this.state,
      activeMissionId: id,
      activeStepIndex: 0,
      stepProgress: 0,
      alertStars: 0,
      heatCooldownSec: 0,
      windowSmashingUnlocked: shouldUnlockWindows,
    });
    if (shouldUnlockWindows && !this.state.windowSmashingUnlocked) {
      this.persist();
    }
    this.notify();
  }

  recordBrokenWindow(id: string): boolean {
    const existing = this.state.brokenWindows ?? [];
    if (!VALID_WINDOW_IDS.has(id) || existing.includes(id)) {
      return false;
    }
    this.setState({
      ...this.state,
      brokenWindows: [...existing, id],
      windowSmashingUnlocked: true,
    });
    this.persist();
    this.notify();
    return true;
  }

  unlockWindowSmashing(): void {
    if (this.state.windowSmashingUnlocked) return;
    this.setState({
      ...this.state,
      windowSmashingUnlocked: true,
    });
    this.persist();
    this.notify();
  }

  advanceStep(progress?: number): void {
    if (!this.state.activeMissionId) return;
    if (progress !== undefined) {
      this.setStepProgress(progress);
      return;
    }
    const mission = MISSION_BY_ID.get(this.state.activeMissionId);
    if (!mission) return;
    const nextIndex = Math.min(mission.steps.length, this.state.activeStepIndex + 1);
    this.setState({
      ...this.state,
      activeStepIndex: nextIndex,
      stepProgress: 0,
    });
    this.notify();
  }

  setStepProgress(progress: number): void {
    if (!this.state.activeMissionId) return;
    const clamped = clampNonNegativeInt(progress, this.state.stepProgress);
    if (clamped === this.state.stepProgress) return;
    this.setState({
      ...this.state,
      stepProgress: clamped,
    });
    this.notify();
  }

  resetActiveStepProgress(): void {
    this.setStepProgress(0);
  }

  cancelActiveMission(): void {
    if (
      this.state.activeMissionId === null &&
      this.state.activeStepIndex === 0 &&
      this.state.stepProgress === 0
    ) {
      return;
    }
    this.setState({
      ...this.state,
      activeMissionId: null,
      activeStepIndex: 0,
      stepProgress: 0,
    });
    this.notify();
  }

  completeActiveMission(): NewspaperIssue {
    const mission = this.state.activeMissionId
      ? MISSION_BY_ID.get(this.state.activeMissionId)
      : undefined;
    if (!mission) {
      throw new Error('No active mission to complete');
    }

    const isFirstCompletion = !this.state.completedMissions.includes(mission.id);
    const completedMissions = isFirstCompletion
      ? [...this.state.completedMissions, mission.id]
      : [...this.state.completedMissions];

    const slotSet = new Set<MissionSlot>(this.state.completedSlots);
    slotSet.add(mission.slot);
    const completedSlots = Array.from(slotSet).sort((a, b) => a - b);

    const branchChoices = { ...this.state.branchChoices };
    if (
      (mission.slot === 2 || mission.slot === 4 || mission.slot === 6) &&
      (mission.path === 'suffragist' || mission.path === 'suffragette')
    ) {
      branchChoices[mission.slot] = mission.path;
    }

    const windowSmashingUnlocked =
      Boolean(this.state.windowSmashingUnlocked) || mission.slot >= 6;

    const publicSupport = isFirstCompletion
      ? clampMeter(this.state.publicSupport + mission.rewardSupport, this.state.publicSupport)
      : this.state.publicSupport;
    const pressCoverage = isFirstCompletion
      ? clampMeter(this.state.pressCoverage + mission.rewardPress, this.state.pressCoverage)
      : this.state.pressCoverage;

    this.setState({
      ...this.state,
      publicSupport,
      pressCoverage,
      completedMissions,
      completedSlots,
      branchChoices,
      windowSmashingUnlocked,
      activeMissionId: null,
      activeStepIndex: 0,
      stepProgress: 0,
      alertStars: 0,
      heatCooldownSec: 0,
    });
    this.persist();
    this.notify();

    const profile = this.getCampaignProfile();
    return createMissionNewspaper(mission.id, this.state, profile);
  }

  setAccessibility(patch: Partial<AccessibilitySettings>): void {
    const prev = this.state.accessibility;
    const next: AccessibilitySettings = {
      dyslexiaMode:
        typeof patch.dyslexiaMode === 'boolean' ? patch.dyslexiaMode : prev.dyslexiaMode,
      readAloudEnabled:
        typeof patch.readAloudEnabled === 'boolean'
          ? patch.readAloudEnabled
          : prev.readAloudEnabled,
      muted: typeof patch.muted === 'boolean' ? patch.muted : prev.muted,
      touchControls:
        patch.touchControls !== undefined && VALID_TOUCH_MODES.has(patch.touchControls)
          ? patch.touchControls
          : prev.touchControls,
      noArrestMode:
        typeof patch.noArrestMode === 'boolean' ? patch.noArrestMode : prev.noArrestMode,
      freeRoamMode:
        typeof patch.freeRoamMode === 'boolean' ? patch.freeRoamMode : prev.freeRoamMode,
      graphicsQuality:
        patch.graphicsQuality !== undefined && VALID_GRAPHICS_QUALITY.has(patch.graphicsQuality)
          ? patch.graphicsQuality
          : (prev.graphicsQuality ?? 'auto'),
      vignette: typeof patch.vignette === 'boolean' ? patch.vignette : (prev.vignette ?? true),
    };

    if (
      next.dyslexiaMode === prev.dyslexiaMode &&
      next.readAloudEnabled === prev.readAloudEnabled &&
      next.muted === prev.muted &&
      next.touchControls === prev.touchControls &&
      next.noArrestMode === prev.noArrestMode &&
      next.freeRoamMode === prev.freeRoamMode &&
      next.graphicsQuality === (prev.graphicsQuality ?? 'auto') &&
      next.vignette === (prev.vignette ?? true)
    ) {
      return;
    }

    this.setState({
      ...this.state,
      accessibility: next,
    });
    this.persist();
    this.notify();
  }

  cycleRadio(): RadioStation {
    const idx = RADIO_ORDER.indexOf(this.state.radioStation);
    const next = RADIO_ORDER[(idx + 1) % RADIO_ORDER.length];
    this.setState({
      ...this.state,
      radioStation: next,
    });
    this.notify();
    return next;
  }

  setRadio(station: RadioStation): void {
    if (!RADIO_ORDER.includes(station) || this.state.radioStation === station) return;
    this.setState({
      ...this.state,
      radioStation: station,
    });
    this.notify();
  }

  setActiveVehicle(id: string | null, kind: VehicleKind | null): void {
    const nextId = id === null || kind === null ? null : id;
    const nextKind = id === null || kind === null ? null : kind;
    if (this.state.activeVehicleId === nextId && this.state.activeVehicleKind === nextKind) {
      return;
    }
    this.setState({
      ...this.state,
      activeVehicleId: nextId,
      activeVehicleKind: nextKind,
    });
    this.notify();
  }

  addMarchersRecruited(delta: number): void {
    if (!Number.isFinite(delta)) return;
    const next = Math.max(0, this.state.marchersRecruited + Math.trunc(delta));
    if (next === this.state.marchersRecruited) return;
    this.setState({
      ...this.state,
      marchersRecruited: next,
    });
    this.persist();
    this.notify();
  }

  markBannerUnfurled(bannerId: string): boolean {
    if (!bannerId || this.state.bannerUnfurledIds.includes(bannerId)) {
      return false;
    }
    this.setState({
      ...this.state,
      bannerUnfurledIds: [...this.state.bannerUnfurledIds, bannerId],
    });
    this.notify();
    return true;
  }

  setLocationContext(district: DistrictId, inSafeHouse: boolean): void {
    if (this.state.currentDistrict === district && this.state.inSafeHouse === inSafeHouse) {
      return;
    }
    this.setState({
      ...this.state,
      currentDistrict: district,
      inSafeHouse,
    });
    this.notify();
  }

  getCampaignProfile(): CampaignProfile {
    const diff = this.state.publicSupport - this.state.pressCoverage;
    const choices = [
      this.state.branchChoices[2],
      this.state.branchChoices[4],
      this.state.branchChoices[6],
    ];
    const suffragistCount = choices.filter((c) => c === 'suffragist').length;
    const suffragetteCount = choices.filter((c) => c === 'suffragette').length;

    if (diff >= 15 || (suffragistCount >= 2 && suffragetteCount === 0 && diff > 0)) {
      return 'suffragist';
    }
    if (diff <= -15 || (suffragetteCount >= 2 && suffragistCount === 0 && diff < 0)) {
      return 'suffragette';
    }
    return 'balanced';
  }

  /** Pupil's first name for the certificate and progress code (kept on this device only). */
  setPupilName(name: string): void {
    const clean = sanitizePupilName(name);
    if (clean === (this.state.pupilName ?? '')) return;
    this.setState({ ...this.state, pupilName: clean });
    this.persist();
    this.notify();
  }

  /** Records only the FIRST answer to each post-mission question, so retries never change the score. */
  recordQuizAnswer(missionId: MissionId, correct: boolean): boolean {
    if (!VALID_MISSION_IDS.has(missionId)) return false;
    const prev = this.state.quizAnswers ?? {};
    if (typeof prev[missionId] === 'boolean') return false;
    this.setState({ ...this.state, quizAnswers: { ...prev, [missionId]: Boolean(correct) } });
    this.persist();
    this.notify();
    return true;
  }

  setChoiceReason(slot: 2 | 4 | 6, reason: string): void {
    if (slot !== 2 && slot !== 4 && slot !== 6) return;
    const text = typeof reason === 'string' ? reason.slice(0, 200) : '';
    if (!text) return;
    this.setState({
      ...this.state,
      choiceReasons: { ...(this.state.choiceReasons ?? {}), [slot]: text },
    });
    this.persist();
    this.notify();
  }

  /** Returns true the first time an unlock id is marked as announced. */
  markUnlockSeen(id: string): boolean {
    const seen = this.state.seenUnlocks ?? [];
    if (seen.includes(id)) return false;
    this.setState({ ...this.state, seenUnlocks: [...seen, id] });
    this.persist();
    this.notify();
    return true;
  }

  resetSave(): void {
    try {
      this.storage?.removeItem(SAVE_STORAGE_KEY);
    } catch {
      // Ignore storage removal errors
    }
    this.existingSave = false;
    this.resetGeneration += 1;
    this.setState(createDefaultGameState());
    this.notify();
  }
}
