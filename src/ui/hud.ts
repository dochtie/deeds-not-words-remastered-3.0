import type {
  DistrictId,
  GameState,
  MissionStep,
  RadioStation,
  VehicleKind,
} from '../types/game';
import { CITY_LAYOUT } from '../world/cityData';

export interface HudCallbacks {
  onToggleMute(): void;
  onCycleRadio(): void;
  onOpenScrapbook(): void;
  onOpenPause(): void;
  onLeaveMultiplayer?(): void;
  onTouchAxis(x: number, z: number): void;
  onTouchAction(action: 'interact' | 'vehicle' | 'chant' | 'sprint'): void;
}

export interface HudMultiplayerBannerData {
  roomCode: string;
  modeLabel: string;
  timerText: string;
  roleBadge: string;
  roleTone: 'campaigner' | 'bobby' | 'march' | 'blitz';
  scoreText: string;
  subText: string;
}

const DISTRICT_NAMES: Readonly<Record<DistrictId, string>> = CITY_LAYOUT.districts.reduce(
  (acc, d) => {
    acc[d.id] = d.name;
    return acc;
  },
  {} as Record<DistrictId, string>,
);

const RADIO_LABELS: Readonly<Record<RadioStation, string>> = {
  march_of_women: 'March of the Women (1911)',
  edwardian_ragtime: 'Edwardian Ragtime',
  city_ambience: 'City Ambience',
  off: 'Gramophone Off',
};

const VEHICLE_LABELS: Readonly<Record<VehicleKind, string>> = {
  bicycle: 'Safety Bicycle',
  motorcar: 'WSPU Motorcar',
  delivery_van: 'Press Van',
  tram: 'Double-Decker Tram',
};

function detectTouchCapable(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) {
      return true;
    }
    if (window.matchMedia && window.matchMedia('(any-pointer: coarse)').matches) {
      return true;
    }
  } catch {
    // Ignore matchMedia errors
  }
  return typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0;
}

function createStarBadgeSvg(): string {
  // Compact Victorian Bobby helmet + star silhouette (non-violent Edwardian badge)
  return (
    '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">' +
    '<path d="M12 2.5l2.6 5.4 6 .8-4.3 4.2 1 6-5.3-2.8-5.3 2.8 1-6-4.3-4.2 6-.8z" ' +
    'fill="currentColor" stroke="#141019" stroke-width="1.6" stroke-linejoin="round"/>' +
    '</svg>'
  );
}

/**
 * Main Gameplay HUD controller with zero per-frame DOM recreation.
 */
export class HudController {
  private readonly root: HTMLElement;
  private readonly callbacks: HudCallbacks;

  private readonly wrapperEl: HTMLDivElement;
  private readonly districtEl: HTMLDivElement;
  private readonly safeHouseBadgeEl: HTMLSpanElement;
  private readonly objectiveEl: HTMLDivElement;
  private readonly radioLabelEl: HTMLSpanElement;
  private readonly radioCycleBtn: HTMLButtonElement;
  private readonly speedoEl: HTMLDivElement;

  private readonly alertStarsEl: HTMLDivElement;
  private readonly starEls: HTMLSpanElement[] = [];
  private readonly alertCountLabelEl: HTMLSpanElement;
  private readonly cooldownEl: HTMLDivElement;

  private readonly supportBarEl: HTMLDivElement;
  private readonly supportValueEl: HTMLSpanElement;
  private readonly pressBarEl: HTMLDivElement;
  private readonly pressValueEl: HTMLSpanElement;

  private readonly scrapbookBtn: HTMLButtonElement;
  private readonly muteBtn: HTMLButtonElement;
  private readonly pauseBtn: HTMLButtonElement;

  private readonly minimapCanvas: HTMLCanvasElement;
  private readonly eventBadgeEl: HTMLDivElement;
  private readonly toastEl: HTMLDivElement;
  private readonly promptEl: HTMLDivElement;
  private readonly touchControlsEl: HTMLDivElement;
  private readonly mpBannerEl: HTMLDivElement;
  private readonly mpCodeEl: HTMLSpanElement;
  private readonly mpModeEl: HTMLSpanElement;
  private readonly mpTimerEl: HTMLSpanElement;
  private readonly mpRoleEl: HTMLSpanElement;
  private readonly mpScoreEl: HTMLSpanElement;
  private readonly mpSubEl: HTMLDivElement;
  private lastMpKey = '';

  private readonly activeDirs = new Set<'up' | 'down' | 'left' | 'right'>();
  private toastTimer: number | null = null;

  // Cached values to prevent redundant DOM mutations per frame
  private lastHidden = false;
  private lastDistrictText = '';
  private lastSafeHouse = false;
  private lastObjectiveText = '';
  private lastRadioText = '';
  private lastSpeedText = '';
  private lastAlertStars = -1;
  private lastCooldownText = '';
  private lastSupport = -1;
  private lastPress = -1;
  private lastPostcardsCount = -1;
  private lastMuted: boolean | null = null;
  private lastPromptText = '';
  private lastLiveEventText = '';
  private lastTouchVisible: boolean | null = null;
  private lastDyslexia: boolean | null = null;

  constructor(root: HTMLElement, callbacks: HudCallbacks) {
    this.root = root;
    this.callbacks = callbacks;

    if (this.root.dataset.testid !== 'hud-root') {
      this.root.dataset.testid = 'hud-root';
    }
    this.root.innerHTML = '';

    this.wrapperEl = document.createElement('div');
    this.wrapperEl.className = 'dnw-hud';

    // === TOP ROW ===
    const topRow = document.createElement('div');
    topRow.className = 'dnw-hud-top';

    // --- TOP-LEFT CLUSTER ---
    const topLeft = document.createElement('div');
    topLeft.className = 'dnw-hud-top-left';

    const districtRow = document.createElement('div');
    districtRow.className = 'dnw-hud-plate dnw-district-plate';

    this.districtEl = document.createElement('div');
    this.districtEl.className = 'dnw-district-name';
    this.districtEl.dataset.testid = 'hud-district';
    this.districtEl.textContent = 'Princes Parade & Gardens';

    this.safeHouseBadgeEl = document.createElement('span');
    this.safeHouseBadgeEl.className = 'dnw-safehouse-pill';
    this.safeHouseBadgeEl.textContent = 'Safe House';
    this.safeHouseBadgeEl.hidden = true;

    districtRow.append(this.districtEl, this.safeHouseBadgeEl);

    const objectiveCard = document.createElement('div');
    objectiveCard.className = 'dnw-hud-plate dnw-objective-card';
    const objectiveTag = document.createElement('span');
    objectiveTag.className = 'dnw-plate-tag';
    objectiveTag.textContent = 'Objective';
    this.objectiveEl = document.createElement('div');
    this.objectiveEl.className = 'dnw-objective-text';
    this.objectiveEl.dataset.testid = 'hud-objective';
    this.objectiveEl.textContent = 'Follow the glowing beacon to begin your campaign.';
    objectiveCard.append(objectiveTag, this.objectiveEl);

    const radioRow = document.createElement('div');
    radioRow.className = 'dnw-hud-plate dnw-radio-bar';
    const radioPrefix = document.createElement('span');
    radioPrefix.className = 'dnw-radio-icon';
    radioPrefix.setAttribute('aria-hidden', 'true');
    radioPrefix.textContent = '♪';

    this.radioLabelEl = document.createElement('span');
    this.radioLabelEl.className = 'dnw-radio-label';
    this.radioLabelEl.dataset.testid = 'hud-radio-label';
    this.radioLabelEl.textContent = RADIO_LABELS.march_of_women;

    this.radioCycleBtn = document.createElement('button');
    this.radioCycleBtn.type = 'button';
    this.radioCycleBtn.className = 'dnw-hud-btn dnw-hud-btn--compact';
    this.radioCycleBtn.dataset.testid = 'btn-radio-cycle';
    this.radioCycleBtn.textContent = 'Tune [R]';
    this.radioCycleBtn.addEventListener('click', (e) => {
      (e.currentTarget as HTMLButtonElement).blur();
      this.callbacks.onCycleRadio();
    });

    radioRow.append(radioPrefix, this.radioLabelEl, this.radioCycleBtn);

    this.speedoEl = document.createElement('div');
    this.speedoEl.className = 'dnw-hud-plate dnw-speedo-pill';
    this.speedoEl.hidden = true;

    topLeft.append(districtRow, objectiveCard, radioRow, this.speedoEl);

    // --- TOP-RIGHT CLUSTER ---
    const topRight = document.createElement('div');
    topRight.className = 'dnw-hud-top-right';

    // Constable Alert Stars
    const alertPlate = document.createElement('div');
    alertPlate.className = 'dnw-hud-plate dnw-alert-plate';

    const alertHeader = document.createElement('div');
    alertHeader.className = 'dnw-alert-header';
    const alertTag = document.createElement('span');
    alertTag.className = 'dnw-plate-tag';
    alertTag.textContent = 'Constable Alert';
    this.alertCountLabelEl = document.createElement('span');
    this.alertCountLabelEl.className = 'dnw-alert-count';
    this.alertCountLabelEl.textContent = '0★';
    alertHeader.append(alertTag, this.alertCountLabelEl);

    this.alertStarsEl = document.createElement('div');
    this.alertStarsEl.className = 'dnw-alert-stars';
    this.alertStarsEl.dataset.testid = 'hud-alert-stars';
    this.alertStarsEl.dataset.stars = '0';
    this.alertStarsEl.setAttribute('aria-label', 'Constable Alert: 0 of 5 stars');

    for (let i = 0; i < 5; i += 1) {
      const star = document.createElement('span');
      star.className = 'dnw-alert-star';
      star.innerHTML = createStarBadgeSvg();
      this.starEls.push(star);
      this.alertStarsEl.appendChild(star);
    }

    this.cooldownEl = document.createElement('div');
    this.cooldownEl.className = 'dnw-alert-cooldown';
    this.cooldownEl.hidden = true;

    alertPlate.append(alertHeader, this.alertStarsEl, this.cooldownEl);

    // Dual-Meter Strategy Bars
    const metersPlate = document.createElement('div');
    metersPlate.className = 'dnw-hud-plate dnw-meters-plate';

    // Public Support Meter (Suffragist Green)
    const supportGroup = document.createElement('div');
    supportGroup.className = 'dnw-meter-group';
    const supportRow = document.createElement('div');
    supportRow.className = 'dnw-meter-head';
    const supportTitle = document.createElement('span');
    supportTitle.className = 'dnw-meter-title dnw-meter-title--support';
    supportTitle.textContent = 'Public Support';
    this.supportValueEl = document.createElement('span');
    this.supportValueEl.className = 'dnw-meter-value';
    this.supportValueEl.dataset.testid = 'hud-support-value';
    this.supportValueEl.textContent = '0%';
    supportRow.append(supportTitle, this.supportValueEl);

    const supportTrack = document.createElement('div');
    supportTrack.className = 'dnw-meter-track';
    supportTrack.dataset.testid = 'hud-support-bar';
    supportTrack.setAttribute('role', 'progressbar');
    supportTrack.setAttribute('aria-label', 'Public Support');
    supportTrack.setAttribute('aria-valuemin', '0');
    supportTrack.setAttribute('aria-valuemax', '100');
    supportTrack.setAttribute('aria-valuenow', '0');
    this.supportBarEl = document.createElement('div');
    this.supportBarEl.className = 'dnw-meter-fill dnw-meter-fill--support';
    this.supportBarEl.style.width = '0%';
    supportTrack.appendChild(this.supportBarEl);
    supportGroup.append(supportRow, supportTrack);

    // Press Coverage Meter (Suffragette Purple)
    const pressGroup = document.createElement('div');
    pressGroup.className = 'dnw-meter-group';
    const pressRow = document.createElement('div');
    pressRow.className = 'dnw-meter-head';
    const pressTitle = document.createElement('span');
    pressTitle.className = 'dnw-meter-title dnw-meter-title--press';
    pressTitle.textContent = 'Press Coverage';
    this.pressValueEl = document.createElement('span');
    this.pressValueEl.className = 'dnw-meter-value';
    this.pressValueEl.dataset.testid = 'hud-press-value';
    this.pressValueEl.textContent = '0%';
    pressRow.append(pressTitle, this.pressValueEl);

    const pressTrack = document.createElement('div');
    pressTrack.className = 'dnw-meter-track';
    pressTrack.dataset.testid = 'hud-press-bar';
    pressTrack.setAttribute('role', 'progressbar');
    pressTrack.setAttribute('aria-label', 'Press Coverage');
    pressTrack.setAttribute('aria-valuemin', '0');
    pressTrack.setAttribute('aria-valuemax', '100');
    pressTrack.setAttribute('aria-valuenow', '0');
    this.pressBarEl = document.createElement('div');
    this.pressBarEl.className = 'dnw-meter-fill dnw-meter-fill--press';
    this.pressBarEl.style.width = '0%';
    pressTrack.appendChild(this.pressBarEl);
    pressGroup.append(pressRow, pressTrack);

    metersPlate.append(supportGroup, pressGroup);

    // Quick Action Toolbar
    const toolbar = document.createElement('div');
    toolbar.className = 'dnw-hud-toolbar';

    this.scrapbookBtn = document.createElement('button');
    this.scrapbookBtn.type = 'button';
    this.scrapbookBtn.className = 'dnw-hud-btn';
    this.scrapbookBtn.dataset.testid = 'btn-open-scrapbook';
    this.scrapbookBtn.textContent = 'Postcards 0/12 [P]';
    this.scrapbookBtn.addEventListener('click', (e) => {
      (e.currentTarget as HTMLButtonElement).blur();
      this.callbacks.onOpenScrapbook();
    });

    this.muteBtn = document.createElement('button');
    this.muteBtn.type = 'button';
    this.muteBtn.className = 'dnw-hud-btn';
    this.muteBtn.dataset.testid = 'btn-mute-toggle';
    this.muteBtn.setAttribute('aria-pressed', 'false');
    this.muteBtn.textContent = 'Sound On [M]';
    this.muteBtn.addEventListener('click', (e) => {
      (e.currentTarget as HTMLButtonElement).blur();
      this.callbacks.onToggleMute();
    });

    this.pauseBtn = document.createElement('button');
    this.pauseBtn.type = 'button';
    this.pauseBtn.className = 'dnw-hud-btn dnw-hud-btn--accent';
    this.pauseBtn.dataset.testid = 'btn-open-pause';
    this.pauseBtn.textContent = 'Pause [Esc]';
    this.pauseBtn.addEventListener('click', (e) => {
      (e.currentTarget as HTMLButtonElement).blur();
      this.callbacks.onOpenPause();
    });

    toolbar.append(this.scrapbookBtn, this.muteBtn, this.pauseBtn);

    topRight.append(alertPlate, metersPlate, toolbar);
    topRow.append(topLeft, topRight);

    // === BOTTOM ROW ===
    const bottomRow = document.createElement('div');
    bottomRow.className = 'dnw-hud-bottom';

    // Bottom-Left: Live Street Event Badge + Rotating 2D GTA Radar
    const minimapDock = document.createElement('div');
    minimapDock.className = 'dnw-minimap-dock';

    this.eventBadgeEl = document.createElement('div');
    this.eventBadgeEl.className = 'dnw-event-badge';
    this.eventBadgeEl.dataset.testid = 'hud-live-event-badge';
    this.eventBadgeEl.setAttribute('role', 'status');
    this.eventBadgeEl.hidden = true;

    const minimapFrame = document.createElement('div');
    minimapFrame.className = 'dnw-minimap-frame';

    this.minimapCanvas = document.createElement('canvas');
    this.minimapCanvas.className = 'dnw-minimap-canvas';
    this.minimapCanvas.dataset.testid = 'minimap-canvas';
    this.minimapCanvas.width = 168;
    this.minimapCanvas.height = 168;
    this.minimapCanvas.setAttribute('aria-label', 'Edwardian city radar minimap');

    minimapFrame.appendChild(this.minimapCanvas);

    const keyHint = document.createElement('div');
    keyHint.className = 'dnw-key-hint';
    keyHint.textContent = 'WASD Move • F Vehicle • E Act • G Flyers • C Chalk • Space Chant';

    minimapDock.append(this.eventBadgeEl, minimapFrame, keyHint);

    // Bottom-Center: Toast & Contextual Action Prompt
    const centerDock = document.createElement('div');
    centerDock.className = 'dnw-hud-center-dock';

    this.toastEl = document.createElement('div');
    this.toastEl.className = 'dnw-hud-toast dnw-toast--info';
    this.toastEl.dataset.testid = 'hud-toast';
    this.toastEl.setAttribute('role', 'status');
    this.toastEl.setAttribute('aria-live', 'polite');
    this.toastEl.hidden = true;

    this.promptEl = document.createElement('div');
    this.promptEl.className = 'dnw-hud-prompt';
    this.promptEl.dataset.testid = 'hud-prompt';
    this.promptEl.hidden = true;

    centerDock.append(this.toastEl, this.promptEl);

    // Touch Controls Overlay (responsive D-pad + Action buttons)
    this.touchControlsEl = this.buildTouchControls();

    // Top-Center: Classroom Multiplayer Live Banner (hidden in single-player)
    this.mpBannerEl = document.createElement('div');
    this.mpBannerEl.className = 'dnw-mp-hud-banner';
    this.mpBannerEl.dataset.testid = 'hud-mp-banner';
    this.mpBannerEl.hidden = true;

    const mpTopLine = document.createElement('div');
    mpTopLine.className = 'dnw-mp-hud-row';
    this.mpCodeEl = document.createElement('span');
    this.mpCodeEl.className = 'dnw-mp-hud-code';
    this.mpModeEl = document.createElement('span');
    this.mpModeEl.className = 'dnw-mp-hud-mode';
    this.mpTimerEl = document.createElement('span');
    this.mpTimerEl.className = 'dnw-mp-hud-timer';
    this.mpRoleEl = document.createElement('span');
    this.mpRoleEl.className = 'dnw-mp-hud-role';
    this.mpScoreEl = document.createElement('span');
    this.mpScoreEl.className = 'dnw-mp-hud-score';
    const mpLeaveBtn = document.createElement('button');
    mpLeaveBtn.type = 'button';
    mpLeaveBtn.className = 'dnw-hud-btn dnw-hud-btn--compact dnw-mp-hud-leave';
    mpLeaveBtn.textContent = 'Leave';
    mpLeaveBtn.addEventListener('click', (e) => {
      (e.currentTarget as HTMLButtonElement).blur();
      this.callbacks.onLeaveMultiplayer?.();
    });
    mpTopLine.append(
      this.mpCodeEl,
      this.mpModeEl,
      this.mpTimerEl,
      this.mpRoleEl,
      this.mpScoreEl,
      mpLeaveBtn,
    );
    this.mpSubEl = document.createElement('div');
    this.mpSubEl.className = 'dnw-mp-hud-sub';
    this.mpBannerEl.append(mpTopLine, this.mpSubEl);

    bottomRow.append(minimapDock, centerDock);
    this.wrapperEl.append(topRow, this.mpBannerEl, bottomRow, this.touchControlsEl);
    this.root.appendChild(this.wrapperEl);

    // Reset touch axis safely if window loses focus
    if (typeof window !== 'undefined') {
      window.addEventListener('blur', () => {
        if (this.activeDirs.size > 0) {
          this.activeDirs.clear();
          this.callbacks.onTouchAxis(0, 0);
        }
      });
    }
  }

  private buildTouchControls(): HTMLDivElement {
    const container = document.createElement('div');
    container.className = 'dnw-touch-controls';
    container.dataset.testid = 'touch-controls';
    container.hidden = true;

    const dpad = document.createElement('div');
    dpad.className = 'dnw-touch-dpad';

    const makeDirBtn = (dir: 'up' | 'down' | 'left' | 'right', label: string, gridArea: string) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `dnw-touch-btn dnw-touch-dir dnw-touch-dir--${gridArea}`;
      btn.textContent = label;
      btn.setAttribute('aria-label', `Move ${dir}`);

      const press = (e: Event) => {
        e.preventDefault();
        this.activeDirs.add(dir);
        this.emitTouchAxis();
      };
      const release = (e: Event) => {
        e.preventDefault();
        this.activeDirs.delete(dir);
        this.emitTouchAxis();
      };

      btn.addEventListener('pointerdown', press);
      btn.addEventListener('pointerup', release);
      btn.addEventListener('pointercancel', release);
      btn.addEventListener('pointerleave', release);
      return btn;
    };

    dpad.append(
      makeDirBtn('up', '▲', 'up'),
      makeDirBtn('left', '◀', 'left'),
      makeDirBtn('right', '▶', 'right'),
      makeDirBtn('down', '▼', 'down'),
    );

    const actions = document.createElement('div');
    actions.className = 'dnw-touch-actions';

    const makeActionBtn = (
      action: 'interact' | 'vehicle' | 'chant' | 'sprint',
      label: string,
      variant: string,
    ) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `dnw-touch-btn dnw-touch-action dnw-touch-action--${variant}`;
      btn.textContent = label;
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        this.callbacks.onTouchAction(action);
      });
      return btn;
    };

    actions.append(
      makeActionBtn('interact', 'Act [E]', 'primary'),
      makeActionBtn('vehicle', 'Ride [F]', 'secondary'),
      makeActionBtn('chant', 'Chant', 'purple'),
      makeActionBtn('sprint', 'Sprint', 'gold'),
    );

    container.append(dpad, actions);
    return container;
  }

  private emitTouchAxis(): void {
    let x = 0;
    let z = 0;
    if (this.activeDirs.has('left')) x -= 1;
    if (this.activeDirs.has('right')) x += 1;
    if (this.activeDirs.has('up')) z -= 1;
    if (this.activeDirs.has('down')) z += 1;
    this.callbacks.onTouchAxis(x, z);
  }

  getMinimapCanvas(): HTMLCanvasElement {
    return this.minimapCanvas;
  }

  showToast(message: string, tone: 'info' | 'support' | 'press' | 'alert' = 'info'): void {
    const clean = message.trim();
    if (!clean) return;

    if (this.toastTimer !== null) {
      window.clearTimeout(this.toastTimer);
      this.toastTimer = null;
    }

    this.toastEl.className = `dnw-hud-toast dnw-toast--${tone}`;
    this.toastEl.textContent = clean;
    this.toastEl.hidden = false;

    this.toastTimer = window.setTimeout(() => {
      this.toastEl.hidden = true;
      this.toastTimer = null;
    }, 3800);
  }

  update(
    state: Readonly<GameState>,
    activeStep: MissionStep | null,
    interactionPrompt: string | null,
    speedKmh: number,
    liveEventLabel?: string | null,
  ): void {
    // Sync dyslexia class globally on document.body
    const dyslexiaOn = state.accessibility.dyslexiaMode;
    if (dyslexiaOn !== this.lastDyslexia && typeof document !== 'undefined') {
      this.lastDyslexia = dyslexiaOn;
      document.body.classList.toggle('dyslexia-mode', dyslexiaOn);
    }

    // Hide gameplay HUD cleanly on Title screen, Multiplayer Lobby, and Host Whiteboard Mode
    const shouldHideHud =
      state.screen === 'title' ||
      state.screen === 'host_whiteboard' ||
      state.screen === 'multiplayer_lobby';
    if (shouldHideHud !== this.lastHidden) {
      this.lastHidden = shouldHideHud;
      this.wrapperEl.classList.toggle('dnw-hud--hidden', shouldHideHud);
    }

    // District nameplate & Safe House indicator
    const districtName = DISTRICT_NAMES[state.currentDistrict] ?? state.currentDistrict;
    if (districtName !== this.lastDistrictText) {
      this.lastDistrictText = districtName;
      this.districtEl.textContent = districtName;
    }
    if (state.inSafeHouse !== this.lastSafeHouse) {
      this.lastSafeHouse = state.inSafeHouse;
      this.safeHouseBadgeEl.hidden = !state.inSafeHouse;
    }

    // Active Objective text
    let objectiveText: string;
    if (activeStep) {
      if (typeof activeStep.requiredCount === 'number' && activeStep.requiredCount > 0) {
        const shown = Math.min(state.stepProgress, activeStep.requiredCount);
        objectiveText = `${activeStep.instruction} (${shown}/${activeStep.requiredCount})`;
      } else {
        objectiveText = activeStep.instruction;
      }
    } else if (state.accessibility.freeRoamMode) {
      objectiveText =
        'Free-Roam Mode — Explore Edwardian streets, ride Trams, and collect History Postcards!';
    } else if (state.completedMissions.includes('m6_grand_march') || state.completedSlots.includes(9)) {
      objectiveText =
        'Grand March Complete! Explore freely, collect all 12 Postcards, or open Pause → Report Card.';
    } else {
      objectiveText =
        'Follow a glowing Mission Beacon on your radar and press E to begin your next mission!';
    }

    if (objectiveText !== this.lastObjectiveText) {
      this.lastObjectiveText = objectiveText;
      this.objectiveEl.textContent = objectiveText;
    }

    // Street Gramophone Radio label
    const radioText = RADIO_LABELS[state.radioStation] ?? state.radioStation;
    if (radioText !== this.lastRadioText) {
      this.lastRadioText = radioText;
      this.radioLabelEl.textContent = radioText;
    }

    // Vehicle Speedometer (only when riding/driving)
    let speedText = '';
    if (state.activeVehicleKind) {
      const label = VEHICLE_LABELS[state.activeVehicleKind];
      const rounded = Math.max(0, Math.round(Number.isFinite(speedKmh) ? speedKmh : 0));
      speedText = `${label} • ${rounded} km/h`;
    }
    if (speedText !== this.lastSpeedText) {
      this.lastSpeedText = speedText;
      if (speedText) {
        this.speedoEl.textContent = speedText;
        this.speedoEl.hidden = false;
      } else {
        this.speedoEl.hidden = true;
      }
    }

    // Constable Alert Stars (0★–5★)
    if (state.alertStars !== this.lastAlertStars) {
      this.lastAlertStars = state.alertStars;
      this.alertStarsEl.dataset.stars = String(state.alertStars);
      this.alertStarsEl.setAttribute(
        'aria-label',
        `Constable Alert: ${state.alertStars} of 5 stars`,
      );
      this.alertCountLabelEl.textContent = `${state.alertStars}★`;
      for (let i = 0; i < this.starEls.length; i += 1) {
        this.starEls[i].classList.toggle('is-active', i < state.alertStars);
      }
    }

    // Alert escape cooldown indicator
    let cooldownText = '';
    if (state.alertStars > 0 && state.heatCooldownSec > 0) {
      const rem = Math.max(1, Math.ceil(12 - state.heatCooldownSec));
      cooldownText = `Out of sight — clearing in ${rem}s`;
    } else if (state.alertStars > 0 && state.accessibility.noArrestMode) {
      cooldownText = 'Explorer Mode Active (No Arrests)';
    }
    if (cooldownText !== this.lastCooldownText) {
      this.lastCooldownText = cooldownText;
      if (cooldownText) {
        this.cooldownEl.textContent = cooldownText;
        this.cooldownEl.hidden = false;
      } else {
        this.cooldownEl.hidden = true;
      }
    }

    // Dual-Meter Strategy Bars
    const support = Math.max(0, Math.min(100, Math.round(state.publicSupport)));
    if (support !== this.lastSupport) {
      this.lastSupport = support;
      this.supportBarEl.style.width = `${support}%`;
      this.supportBarEl.parentElement?.setAttribute('aria-valuenow', String(support));
      this.supportValueEl.textContent = `${support}%`;
    }

    const press = Math.max(0, Math.min(100, Math.round(state.pressCoverage)));
    if (press !== this.lastPress) {
      this.lastPress = press;
      this.pressBarEl.style.width = `${press}%`;
      this.pressBarEl.parentElement?.setAttribute('aria-valuenow', String(press));
      this.pressValueEl.textContent = `${press}%`;
    }

    // Postcard Scrapbook count
    const postcardsCount = state.collectedPostcards.length;
    if (postcardsCount !== this.lastPostcardsCount) {
      this.lastPostcardsCount = postcardsCount;
      this.scrapbookBtn.textContent = `Postcards ${postcardsCount}/12 [P]`;
    }

    // Classroom Mute state
    const muted = state.accessibility.muted;
    if (muted !== this.lastMuted) {
      this.lastMuted = muted;
      this.muteBtn.setAttribute('aria-pressed', String(muted));
      this.muteBtn.classList.toggle('is-muted', muted);
      this.muteBtn.textContent = muted ? 'Muted [M]' : 'Sound On [M]';
    }

    // Live Street Event Minimap Badge
    const liveEventText = liveEventLabel?.trim() ?? '';
    if (liveEventText !== this.lastLiveEventText) {
      this.lastLiveEventText = liveEventText;
      if (liveEventText) {
        this.eventBadgeEl.textContent = liveEventText;
        this.eventBadgeEl.hidden = false;
      } else {
        this.eventBadgeEl.hidden = true;
      }
    }

    // Contextual Action Prompt
    const prompt = interactionPrompt?.trim() ?? '';
    if (prompt !== this.lastPromptText) {
      this.lastPromptText = prompt;
      if (prompt) {
        this.promptEl.textContent = prompt;
        this.promptEl.hidden = false;
      } else {
        this.promptEl.hidden = true;
      }
    }

    // Touch Controls visibility
    const showTouch =
      state.screen === 'playing' &&
      (state.accessibility.touchControls === 'on' ||
        (state.accessibility.touchControls === 'auto' && detectTouchCapable()));
    if (showTouch !== this.lastTouchVisible) {
      this.lastTouchVisible = showTouch;
      this.touchControlsEl.hidden = !showTouch;
    }
  }

  updateMultiplayerBanner(data: HudMultiplayerBannerData | null): void {
    if (!data) {
      if (this.lastMpKey !== '') {
        this.lastMpKey = '';
        this.mpBannerEl.hidden = true;
      }
      return;
    }
    const key = `${data.roomCode}|${data.modeLabel}|${data.timerText}|${data.roleBadge}|${data.roleTone}|${data.scoreText}|${data.subText}`;
    if (key === this.lastMpKey) return;
    this.lastMpKey = key;

    this.mpBannerEl.hidden = false;
    this.mpBannerEl.dataset.tone = data.roleTone;
    this.mpCodeEl.textContent = `ROOM ${data.roomCode}`;
    this.mpModeEl.textContent = data.modeLabel;
    this.mpTimerEl.textContent = data.timerText;
    this.mpTimerEl.hidden = !data.timerText;
    this.mpRoleEl.textContent = data.roleBadge;
    this.mpScoreEl.textContent = data.scoreText;
    this.mpSubEl.textContent = data.subText;
    this.mpSubEl.hidden = !data.subText;
  }
}
