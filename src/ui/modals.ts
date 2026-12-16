import type {
  AccessibilitySettings,
  CampaignProfile,
  DistrictId,
  GameState,
  MissionDef,
  MissionId,
  NewspaperIssue,
  OutfitStyle,
  PlayerCustomization,
  GraphicsQuality,
  PostcardDef,
  SashColor,
  SfxName,
} from '../types/game';
import { CITY_LAYOUT } from '../world/cityData';
import type { BranchSlot, MissionQuiz, RealOrGame } from '../data/learning';
import { UNLOCKS, isStyleAvailable, type UnlockDef } from '../data/unlocks';
import {
  buildCertificate,
  buildClassProgressPanel,
  buildPostcardPopup,
  buildQuizModal,
  buildReasonModal,
  buildReportExtras,
  buildUnlockModal,
  type LearningHooks,
} from './learningModals';

export interface ModalCallbacks {
  onStartNewOrContinue(customization: PlayerCustomization, reset: boolean): void;
  onAcceptMission(id: MissionId): void;
  onCloseModal(): void;
  onSelectBranchMission(id: MissionId): void;
  onTeacherJumpMission(id: MissionId): void;
  onTeacherOpenReport(): void;
  onTeacherResetSave(): void;
  onUpdateAccessibility(patch: Partial<AccessibilitySettings>): void;
  onReadAloud(text: string): void;
  onStopReadAloud(): void;
  // v2.2
  onPlaySfx(name: SfxName): void;
  onSetPupilName(name: string): void;
  onOpenCertificate(): void;
  onToggleFullscreen(): void;
  // v3.0 Classroom Multiplayer
  onOpenMultiplayer(customization: PlayerCustomization, pupilName: string): void;
}

/** The free teacher guide PDF, hosted with the class arcade. */
const TEACHER_GUIDE_URL = 'https://mrwilliams.co.uk/docs/deeds-not-words-teacher-guide.pdf';

const DISTRICT_NAMES: Readonly<Record<DistrictId, string>> = CITY_LAYOUT.districts.reduce(
  (acc, d) => {
    acc[d.id] = d.name;
    return acc;
  },
  {} as Record<DistrictId, string>,
);

interface TeacherJumpSpec {
  id: MissionId;
  testId: string;
  shortLabel: string;
  pathTone: 'gold' | 'green' | 'purple';
}

const TEACHER_JUMP_SPECS: readonly TeacherJumpSpec[] = [
  { id: 'm1_hot_off_press', testId: 'teacher-jump-m1', shortLabel: 'M1: Hot Off the Press', pathTone: 'gold' },
  { id: 'm2_suffragist', testId: 'teacher-jump-m2a', shortLabel: 'M2A: Suffragist Path', pathTone: 'green' },
  { id: 'm2_suffragette', testId: 'teacher-jump-m2b', shortLabel: 'M2B: Suffragette Path', pathTone: 'purple' },
  { id: 'm3_deeds_on_skyline', testId: 'teacher-jump-m3', shortLabel: 'M3: Skyline Banners', pathTone: 'gold' },
  { id: 'm4_suffragist', testId: 'teacher-jump-m4a', shortLabel: 'M4A: Guilds & Tea Rooms', pathTone: 'green' },
  { id: 'm4_suffragette', testId: 'teacher-jump-m4b', shortLabel: 'M4B: Pillar-Box Raid', pathTone: 'purple' },
  { id: 'm5_census_boycott', testId: 'teacher-jump-m5-census', shortLabel: 'M5: 1911 Census Vigil', pathTone: 'gold' },
  { id: 'm6_chalk_boycott', testId: 'teacher-jump-m6a-chalk', shortLabel: 'M6A: Chalk & Boycott', pathTone: 'green' },
  { id: 'm6_broken_pane', testId: 'teacher-jump-m6b-pane', shortLabel: 'M6B: Broken Pane (1912)', pathTone: 'purple' },
  { id: 'm7_underground_press', testId: 'teacher-jump-m7-press', shortLabel: 'M7: Underground Press', pathTone: 'gold' },
  { id: 'm5_breaking_cordon', testId: 'teacher-jump-m5', shortLabel: 'M8: Breaking Cordon', pathTone: 'gold' },
  { id: 'm6_grand_march', testId: 'teacher-jump-m6', shortLabel: 'M9: Grand March Finale', pathTone: 'gold' },
];

const PROFILE_COPY: Readonly<
  Record<CampaignProfile, { title: string; badge: string; comparison: string }>
> = {
  suffragist: {
    title: 'Peaceful Suffragist (NUWSS Style)',
    badge: 'Suffragist',
    comparison:
      'Like Dr Elsie Inglis and Millicent Fawcett, you focused on lawful persuasion, petitions, and community organising to win lasting public backing.',
  },
  suffragette: {
    title: 'Militant Suffragette (WSPU Style)',
    badge: 'Suffragette',
    comparison:
      'Like Emmeline Pankhurst and Marion Wallace Dunlop, you chose bold non-violent "Deeds, Not Words" protests to command Edwardian newspaper front pages.',
  },
  balanced: {
    title: 'Balanced United Campaigner',
    badge: 'Balanced',
    comparison:
      'Just like the real Scottish and UK movement of 1909–1911, you blended patient suffragist persuasion with daring suffragette headlines.',
  },
};

function createElement<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

function getTouchLabel(mode: AccessibilitySettings['touchControls']): string {
  switch (mode) {
    case 'on':
      return 'On';
    case 'off':
      return 'Off';
    default:
      return 'Auto';
  }
}

function nextTouchMode(
  mode: AccessibilitySettings['touchControls'],
): AccessibilitySettings['touchControls'] {
  if (mode === 'auto') return 'on';
  if (mode === 'on') return 'off';
  return 'auto';
}

/**
 * Renders all Edwardian-GTA modal overlays (Title/Character Select, Mission Briefings,
 * Spinning Front-Page Newspaper, History Postcard Scrapbook, P7 Strategy Report Card,
 * and Pause Menu + Teacher Tools).
 */
export class ModalController {
  private readonly root: HTMLElement;
  private readonly callbacks: ModalCallbacks;
  private readonly ttsSupported: boolean;

  constructor(root: HTMLElement, callbacks: ModalCallbacks, ttsSupported: boolean) {
    this.root = root;
    this.callbacks = callbacks;
    this.ttsSupported = ttsSupported;
  }

  private checkTtsAvailable(): boolean {
    if (!this.ttsSupported) return false;
    if (typeof window === 'undefined') return false;
    try {
      const synth = (window as Window & { speechSynthesis?: SpeechSynthesis }).speechSynthesis;
      return Boolean(
        synth &&
          typeof synth.speak === 'function' &&
          typeof synth.cancel === 'function' &&
          typeof SpeechSynthesisUtterance !== 'undefined',
      );
    } catch {
      return false;
    }
  }

  private syncDyslexiaClass(enabled: boolean): void {
    if (typeof document !== 'undefined') {
      document.body.classList.toggle('dyslexia-mode', enabled);
    }
  }

  private mountOverlay(content: HTMLElement, extraClass = ''): void {
    this.callbacks.onStopReadAloud();
    this.root.innerHTML = '';
    const backdrop = createElement('div', `dnw-modal-backdrop ${extraClass}`.trim());
    backdrop.appendChild(content);
    this.root.appendChild(backdrop);
  }

  private attachReadAloudHandler(
    btn: HTMLButtonElement,
    getText: () => string,
    noticeEl?: HTMLElement,
  ): void {
    btn.addEventListener('click', () => {
      const text = getText();
      this.callbacks.onReadAloud(text);
      if (!this.checkTtsAvailable()) {
        if (noticeEl) {
          noticeEl.textContent = 'Read-Aloud voice is not available in this browser.';
          noticeEl.hidden = false;
        }
      } else if (noticeEl) {
        noticeEl.textContent = 'Reading aloud…';
        noticeEl.hidden = false;
      }
    });
  }

  hideAll(): void {
    this.callbacks.onStopReadAloud();
    this.root.innerHTML = '';
  }

  // ==========================================================================
  // 1. GTA Multi-Panel Title & Character Select Screen
  // ==========================================================================
  showTitle(state: Readonly<GameState>, hasExistingSave: boolean): void {
    this.syncDyslexiaClass(state.accessibility.dyslexiaMode);

    let selectedOutfit: OutfitStyle = state.customization.outfitStyle;
    let selectedSash: SashColor = state.customization.sashColor;
    let dyslexiaOn = state.accessibility.dyslexiaMode;
    let mutedOn = state.accessibility.muted;

    const screen = createElement('section', 'dnw-title-screen');
    screen.dataset.testid = 'title-screen';
    screen.setAttribute('aria-label', 'Deeds Not Words: 1909 Title Screen');

    // Left panel: GTA multi-panel art & Edwardian masthead
    const artCol = createElement('div', 'dnw-title-art-col');

    const titleHeader = createElement('div', 'dnw-title-header');
    const ribbon = createElement('div', 'dnw-tricolour-bar');
    ribbon.setAttribute('aria-hidden', 'true');
    const titleH1 = createElement('h1', 'dnw-title-logo', 'DEEDS NOT WORDS: 1909');
    const titleSub = createElement(
      'p',
      'dnw-title-subtitle',
      'Votes for Women • An Edwardian Open-World Social Justice Adventure for P7',
    );
    // Teacher guide: kept big and near the top so teachers spot it straight away
    const guideLink = createElement('a', 'dnw-btn dnw-title-guide-link', '📘 Teacher Guide (free PDF)');
    guideLink.setAttribute('href', TEACHER_GUIDE_URL);
    guideLink.setAttribute('target', '_blank');
    guideLink.setAttribute('rel', 'noopener');
    guideLink.dataset.testid = 'link-teacher-guide';
    titleHeader.append(ribbon, titleH1, titleSub, guideLink);

    const splashWrap = createElement('div', 'dnw-title-splash-frame');
    const splashImg = document.createElement('img');
    splashImg.className = 'dnw-title-splash-img';
    splashImg.dataset.testid = 'title-splash-img';
    splashImg.src = './assets/art/title_splash.webp';
    splashImg.decoding = 'async';
    splashImg.alt =
      'Deeds Not Words: 1909 — Edwardian tram, Parliament clocktower, Suffragette motorcar, and campaigners';
    splashWrap.appendChild(splashImg);

    const controlsStrip = createElement(
      'div',
      'dnw-title-controls-strip',
      'WASD: Move  •  F: Vehicle / Tram  •  E: Act  •  G: Toss Flyers  •  C: Chalk Slogan  •  Space: Chant / Horn  •  R: Radio  •  M: Mute  •  Esc: Pause',
    );

    // CC-BY 3D models must credit their makers: the full list lives on credits.html
    const creditsLink = createElement('a', 'dnw-title-credits-link', '3D model credits');
    creditsLink.setAttribute('href', './credits.html');
    creditsLink.setAttribute('target', '_blank');
    creditsLink.setAttribute('rel', 'noopener');

    artCol.append(titleHeader, splashWrap, controlsStrip, creditsLink);

    // Right panel: Character customisation & Launch buttons
    const setupCol = createElement('div', 'dnw-title-setup-col');

    const setupHeading = createElement('h2', 'dnw-section-heading', 'Choose Your Campaigner');
    const setupIntro = createElement(
      'p',
      'dnw-setup-intro',
      'Explore 6 Edwardian districts inspired by Edinburgh & London. Win Public Support with peaceful Suffragist deeds or spark Press Coverage with bold non-violent Suffragette action!',
    );

    // Outfit selector
    const outfitGroup = createElement('div', 'dnw-selector-group');
    const outfitLabel = createElement('div', 'dnw-selector-label', 'Edwardian Outfit');
    const outfitGrid = createElement('div', 'dnw-choice-grid');

    const outfitOptions: ReadonlyArray<{
      value: OutfitStyle;
      testId: string;
      label: string;
    }> = [
      { value: 'coat_hat', testId: 'select-outfit-coat', label: 'Coat & Hat' },
      { value: 'blouse_boater', testId: 'select-outfit-boater', label: 'Blouse & Boater' },
      { value: 'tweed_cap', testId: 'select-outfit-tweed', label: 'Tweed & Cap' },
      { value: 'fishwife_shawl', testId: 'select-outfit-fishwife', label: 'Musselburgh Fishwife' },
      { value: 'graduate_gown', testId: 'select-outfit-graduate', label: 'University Graduate' },
      { value: 'tartan_cloak', testId: 'select-outfit-tartan', label: 'Tartan Cloak & Tam' },
    ];
    if (!isStyleAvailable(selectedOutfit, state)) selectedOutfit = 'coat_hat';
    if (!isStyleAvailable(selectedSash, state)) selectedSash = 'wspu_tricolour';
    const lockFor = (value: OutfitStyle | SashColor): UnlockDef | undefined =>
      UNLOCKS.find((u) => u.value === value && !u.isUnlocked(state));

    const outfitButtons: HTMLButtonElement[] = [];
    const syncOutfitButtons = () => {
      for (const btn of outfitButtons) {
        const active = btn.dataset.value === selectedOutfit;
        btn.classList.toggle('is-selected', active);
        btn.setAttribute('aria-pressed', String(active));
      }
    };

    for (const opt of outfitOptions) {
      const locked = lockFor(opt.value);
      const btn = createElement('button', `dnw-choice-btn ${locked ? 'is-locked' : ''}`, locked ? `🔒 ${opt.label}` : opt.label);
      btn.type = 'button';
      btn.dataset.testid = opt.testId;
      btn.dataset.value = opt.value;
      if (locked) {
        btn.disabled = true;
        btn.title = `Locked — ${locked.requirement}`;
        btn.appendChild(createElement('span', 'dnw-lock-req', locked.requirement));
      }
      btn.addEventListener('click', () => {
        selectedOutfit = opt.value;
        syncOutfitButtons();
      });
      outfitButtons.push(btn);
      outfitGrid.appendChild(btn);
    }
    syncOutfitButtons();
    outfitGroup.append(outfitLabel, outfitGrid);

    // Sash selector
    const sashGroup = createElement('div', 'dnw-selector-group');
    const sashLabel = createElement('div', 'dnw-selector-label', 'Campaign Sash');
    const sashGrid = createElement('div', 'dnw-choice-grid');

    const sashOptions: ReadonlyArray<{
      value: SashColor;
      testId: string;
      label: string;
      swatchClass: string;
    }> = [
      {
        value: 'wspu_tricolour',
        testId: 'select-sash-wspu',
        label: 'WSPU Purple-White-Green',
        swatchClass: 'dnw-swatch--wspu',
      },
      {
        value: 'suffragist_r_w_g',
        testId: 'select-sash-suffragist',
        label: 'Suffragist Red-White-Green',
        swatchClass: 'dnw-swatch--suffragist',
      },
      {
        value: 'scottish_tartan',
        testId: 'select-sash-tartan',
        label: 'Scottish Tartan',
        swatchClass: 'dnw-swatch--tartan',
      },
      {
        value: 'wfl_green_gold',
        testId: 'select-sash-wfl',
        label: "Women's Freedom League",
        swatchClass: 'dnw-swatch--wfl',
      },
      {
        value: 'gude_cause_gold',
        testId: 'select-sash-gude',
        label: 'Gude Cause Gold',
        swatchClass: 'dnw-swatch--gude',
      },
    ];

    const sashButtons: HTMLButtonElement[] = [];
    const syncSashButtons = () => {
      for (const btn of sashButtons) {
        const active = btn.dataset.value === selectedSash;
        btn.classList.toggle('is-selected', active);
        btn.setAttribute('aria-pressed', String(active));
      }
    };

    for (const opt of sashOptions) {
      const locked = lockFor(opt.value);
      const btn = createElement('button', `dnw-choice-btn dnw-choice-btn--sash ${locked ? 'is-locked' : ''}`);
      btn.type = 'button';
      btn.dataset.testid = opt.testId;
      btn.dataset.value = opt.value;
      const swatch = createElement('span', `dnw-swatch ${opt.swatchClass}`);
      swatch.setAttribute('aria-hidden', 'true');
      const lbl = createElement('span', 'dnw-choice-text', locked ? `🔒 ${opt.label}` : opt.label);
      btn.append(swatch, lbl);
      if (locked) {
        btn.disabled = true;
        btn.title = `Locked — ${locked.requirement}`;
        lbl.appendChild(createElement('span', 'dnw-lock-req', locked.requirement));
      }
      btn.addEventListener('click', () => {
        selectedSash = opt.value;
        syncSashButtons();
      });
      sashButtons.push(btn);
      sashGrid.appendChild(btn);
    }
    syncSashButtons();
    sashGroup.append(sashLabel, sashGrid);

    // v2.2 Pupil first name (used on the certificate & teacher progress code)
    const nameGroup = createElement('label', 'dnw-selector-group dnw-name-group');
    const nameLabel = createElement('span', 'dnw-selector-label', 'Your first name (for your certificate)');
    const nameInput = document.createElement('input');
    nameInput.type = 'text';
    nameInput.className = 'dnw-name-input';
    nameInput.maxLength = 20;
    nameInput.autocomplete = 'off';
    nameInput.placeholder = 'e.g. Ava';
    nameInput.value = state.pupilName ?? '';
    nameInput.dataset.testid = 'input-pupil-name';
    nameInput.addEventListener('change', () => this.callbacks.onSetPupilName(nameInput.value));
    nameGroup.append(nameLabel, nameInput);

    // Primary launch buttons
    const ctaStack = createElement('div', 'dnw-title-cta-stack');

    const playBtn = createElement(
      'button',
      'dnw-btn dnw-btn--primary dnw-btn--lg',
      hasExistingSave ? 'Continue Campaign' : 'Start Campaign',
    );
    playBtn.type = 'button';
    playBtn.dataset.testid = 'btn-play-game';
    playBtn.addEventListener('click', () => {
      this.callbacks.onStopReadAloud();
      this.callbacks.onSetPupilName(nameInput.value);
      this.callbacks.onStartNewOrContinue(
        { outfitStyle: selectedOutfit, sashColor: selectedSash },
        false,
      );
    });

    const newBtn = createElement(
      'button',
      'dnw-btn dnw-btn--secondary',
      hasExistingSave ? 'Start New Campaign (Reset Save)' : 'New Campaign',
    );
    newBtn.type = 'button';
    newBtn.dataset.testid = 'btn-new-campaign';
    newBtn.hidden = !hasExistingSave;
    newBtn.addEventListener('click', () => {
      this.callbacks.onStopReadAloud();
      this.callbacks.onSetPupilName(nameInput.value);
      this.callbacks.onStartNewOrContinue(
        { outfitStyle: selectedOutfit, sashColor: selectedSash },
        true,
      );
    });

    const mpBtn = createElement(
      'button',
      'dnw-btn dnw-btn--secondary dnw-btn--mp',
      '🏛 Classroom Multiplayer (Room Code & Host Mode)',
    );
    mpBtn.type = 'button';
    mpBtn.dataset.testid = 'btn-open-multiplayer';
    mpBtn.addEventListener('click', () => {
      this.callbacks.onStopReadAloud();
      this.callbacks.onSetPupilName(nameInput.value);
      this.callbacks.onOpenMultiplayer(
        { outfitStyle: selectedOutfit, sashColor: selectedSash },
        nameInput.value,
      );
    });

    ctaStack.append(playBtn, mpBtn, newBtn);

    // Quick Classroom Accessibility Row
    const quickBar = createElement('div', 'dnw-title-quick-bar');

    const dyslexiaBtn = createElement(
      'button',
      'dnw-btn dnw-btn--ghost dnw-btn--sm',
      `Dyslexia Font: ${dyslexiaOn ? 'ON' : 'OFF'}`,
    );
    dyslexiaBtn.type = 'button';
    dyslexiaBtn.setAttribute('aria-pressed', String(dyslexiaOn));
    dyslexiaBtn.addEventListener('click', () => {
      dyslexiaOn = !dyslexiaOn;
      dyslexiaBtn.textContent = `Dyslexia Font: ${dyslexiaOn ? 'ON' : 'OFF'}`;
      dyslexiaBtn.setAttribute('aria-pressed', String(dyslexiaOn));
      this.syncDyslexiaClass(dyslexiaOn);
      this.callbacks.onUpdateAccessibility({ dyslexiaMode: dyslexiaOn });
    });

    const muteBtn = createElement(
      'button',
      'dnw-btn dnw-btn--ghost dnw-btn--sm',
      `Classroom Mute: ${mutedOn ? 'ON' : 'OFF'}`,
    );
    muteBtn.type = 'button';
    muteBtn.setAttribute('aria-pressed', String(mutedOn));
    muteBtn.addEventListener('click', () => {
      mutedOn = !mutedOn;
      muteBtn.textContent = `Classroom Mute: ${mutedOn ? 'ON' : 'OFF'}`;
      muteBtn.setAttribute('aria-pressed', String(mutedOn));
      if (mutedOn) {
        this.callbacks.onStopReadAloud();
      }
      this.callbacks.onUpdateAccessibility({ muted: mutedOn });
    });

    const fullBtn = createElement('button', 'dnw-btn dnw-btn--ghost dnw-btn--sm', 'Full Screen ⛶');
    fullBtn.type = 'button';
    fullBtn.dataset.testid = 'btn-title-fullscreen';
    fullBtn.addEventListener('click', () => this.callbacks.onToggleFullscreen());

    quickBar.append(dyslexiaBtn, muteBtn, fullBtn);

    setupCol.append(setupHeading, setupIntro, outfitGroup, sashGroup, nameGroup, ctaStack, quickBar);
    screen.append(artCol, setupCol);

    this.mountOverlay(screen, 'dnw-modal-backdrop--title');
  }

  // ==========================================================================
  // 2. Mission Briefing Card (with Portrait, Branch Switcher & Read-Aloud)
  // ==========================================================================
  showBriefing(mission: MissionDef, alternateBranch: MissionDef | null = null): void {
    const modal = createElement('section', 'dnw-modal dnw-modal--briefing');
    modal.dataset.testid = 'modal-briefing';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-labelledby', 'dnw-briefing-title');

    // Header bar with alignment badge
    const header = createElement('div', 'dnw-modal-header');
    const badgeTone =
      mission.path === 'suffragist'
        ? 'green'
        : mission.path === 'suffragette'
          ? 'purple'
          : 'gold';
    const badgeLabel =
      mission.path === 'suffragist'
        ? 'Suffragist Path • Peaceful Persuasion'
        : mission.path === 'suffragette'
          ? 'Suffragette Path • Deeds Not Words'
          : 'Joint Campaign • United Movement';

    const badge = createElement('span', `dnw-badge dnw-badge--${badgeTone}`, badgeLabel);
    badge.dataset.testid = 'briefing-badge';

    const slotLabel = createElement('span', 'dnw-slot-pill', `Mission ${mission.slot} of 9`);
    header.append(badge, slotLabel);

    // Optional Branch Switcher for Missions 2 & 4
    let branchBar: HTMLDivElement | null = null;
    if (alternateBranch) {
      branchBar = createElement('div', 'dnw-branch-switcher');
      const suffragistMission =
        mission.path === 'suffragist'
          ? mission
          : alternateBranch.path === 'suffragist'
            ? alternateBranch
            : mission;
      const suffragetteMission =
        mission.path === 'suffragette'
          ? mission
          : alternateBranch.path === 'suffragette'
            ? alternateBranch
            : alternateBranch;

      const btnSuffragist = createElement(
        'button',
        `dnw-branch-btn dnw-branch-btn--green ${mission.id === suffragistMission.id ? 'is-active' : ''}`,
        'Choose Suffragist Path (Peaceful)',
      );
      btnSuffragist.type = 'button';
      btnSuffragist.dataset.testid = 'btn-branch-suffragist';
      btnSuffragist.setAttribute('aria-pressed', String(mission.id === suffragistMission.id));
      btnSuffragist.addEventListener('click', () => {
        this.callbacks.onStopReadAloud();
        this.callbacks.onSelectBranchMission(suffragistMission.id);
      });

      const btnSuffragette = createElement(
        'button',
        `dnw-branch-btn dnw-branch-btn--purple ${mission.id === suffragetteMission.id ? 'is-active' : ''}`,
        'Choose Suffragette Path (Deeds Not Words)',
      );
      btnSuffragette.type = 'button';
      btnSuffragette.dataset.testid = 'btn-branch-suffragette';
      btnSuffragette.setAttribute('aria-pressed', String(mission.id === suffragetteMission.id));
      btnSuffragette.addEventListener('click', () => {
        this.callbacks.onStopReadAloud();
        this.callbacks.onSelectBranchMission(suffragetteMission.id);
      });

      branchBar.append(btnSuffragist, btnSuffragette);
    }

    // Main body: Portrait + Briefing copy
    const body = createElement('div', 'dnw-briefing-body');

    const portraitCol = createElement('div', 'dnw-portrait-col');
    const portraitImg = document.createElement('img');
    portraitImg.className = 'dnw-portrait-img';
    portraitImg.dataset.testid = 'briefing-portrait';
    portraitImg.src = `./assets/art/portrait_${mission.giver}.webp`;
    portraitImg.alt = mission.giverName;

    const giverName = createElement('div', 'dnw-portrait-caption', mission.giverName);
    portraitCol.append(portraitImg, giverName);

    const textCol = createElement('div', 'dnw-briefing-text-col');
    const titleEl = createElement('h2', 'dnw-modal-title', mission.title);
    titleEl.id = 'dnw-briefing-title';
    titleEl.dataset.testid = 'briefing-title';

    const subtitleEl = createElement('p', 'dnw-modal-subtitle', mission.subtitle);

    const linesWrap = createElement('div', 'dnw-briefing-lines');
    for (const line of mission.briefingLines) {
      linesWrap.appendChild(createElement('p', 'dnw-briefing-line', line));
    }

    const histBox = createElement('div', 'dnw-historical-note');
    const histTag = createElement('strong', 'dnw-historical-tag', 'Real History: ');
    const histText = createElement('span', undefined, mission.historicalNote);
    histBox.append(histTag, histText);

    const rewardsRow = createElement('div', 'dnw-reward-pills');
    rewardsRow.append(
      createElement('span', 'dnw-pill dnw-pill--green', `Public Support +${mission.rewardSupport}%`),
      createElement('span', 'dnw-pill dnw-pill--purple', `Press Coverage +${mission.rewardPress}%`),
    );

    const ttsNotice = createElement('p', 'dnw-tts-notice');
    ttsNotice.hidden = true;

    textCol.append(titleEl, subtitleEl, linesWrap, histBox, rewardsRow, ttsNotice);
    body.append(portraitCol, textCol);

    // Footer actions
    const footer = createElement('div', 'dnw-modal-footer');

    const readBtn = createElement('button', 'dnw-btn dnw-btn--secondary', 'Read Aloud');
    readBtn.type = 'button';
    readBtn.dataset.testid = 'btn-briefing-read-aloud';
    this.attachReadAloudHandler(
      readBtn,
      () =>
        `${mission.title}. ${mission.subtitle}. Spoken by ${mission.giverName}. ${mission.briefingLines.join(' ')} Real history: ${mission.historicalNote}`,
      ttsNotice,
    );

    const backBtn = createElement('button', 'dnw-btn dnw-btn--ghost', 'Not Now');
    backBtn.type = 'button';
    backBtn.addEventListener('click', () => {
      this.callbacks.onStopReadAloud();
      this.callbacks.onCloseModal();
    });

    const acceptBtn = createElement('button', 'dnw-btn dnw-btn--primary', 'Accept Mission');
    acceptBtn.type = 'button';
    acceptBtn.dataset.testid = 'btn-briefing-accept';
    acceptBtn.addEventListener('click', () => {
      this.callbacks.onStopReadAloud();
      this.callbacks.onAcceptMission(mission.id);
    });

    footer.append(readBtn, backBtn, acceptBtn);

    modal.appendChild(header);
    if (branchBar) modal.appendChild(branchBar);
    modal.append(body, footer);

    this.mountOverlay(modal);
  }

  // ==========================================================================
  // 3. Spinning Front-Page Edwardian Newspaper Overlay
  // ==========================================================================
  showNewspaper(issue: NewspaperIssue): void {
    const modal = createElement(
      'article',
      `dnw-modal dnw-modal--newspaper dnw-newspaper--${issue.variant}`,
    );
    modal.dataset.testid = 'modal-newspaper';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-labelledby', 'dnw-newspaper-headline');

    // Broadsheet Masthead
    const masthead = createElement('header', 'dnw-paper-masthead');
    const editionBadge = createElement(
      'div',
      'dnw-paper-edition',
      issue.variant === 'arrest'
        ? 'SPECIAL BAIL EDITION • NON-VIOLENT RELEASE'
        : issue.variant === 'finale'
          ? 'HISTORIC GRAND MARCH EXTRA'
          : 'SPECIAL CAMPAIGN EDITION • ONE PENNY',
    );
    const mastTitle = createElement('div', 'dnw-paper-title', issue.masthead);
    const dateLine = createElement('div', 'dnw-paper-dateline', issue.dateLine);
    masthead.append(editionBadge, mastTitle, dateLine);

    // Main Headline & Subheadline
    const headlineEl = createElement('h2', 'dnw-paper-headline', issue.headline);
    headlineEl.id = 'dnw-newspaper-headline';
    headlineEl.dataset.testid = 'newspaper-headline';

    const subEl = createElement('p', 'dnw-paper-subheadline', issue.subheadline);
    subEl.dataset.testid = 'newspaper-subheadline';

    // Two-column front-page content
    const columns = createElement('div', 'dnw-paper-columns');

    const artCol = createElement('div', 'dnw-paper-art-col');
    const img = document.createElement('img');
    img.className = 'dnw-paper-img';
    img.src = issue.posterAsset;
    img.alt = issue.headline;

    const deltas = createElement('div', 'dnw-paper-deltas');
    if (issue.supportDelta > 0) {
      deltas.appendChild(
        createElement('span', 'dnw-pill dnw-pill--green', `Public Support +${issue.supportDelta}%`),
      );
    }
    if (issue.pressDelta > 0) {
      deltas.appendChild(
        createElement('span', 'dnw-pill dnw-pill--purple', `Press Coverage +${issue.pressDelta}%`),
      );
    }
    artCol.append(img, deltas);

    const storyCol = createElement('div', 'dnw-paper-story-col');
    const bodyEl = createElement('p', 'dnw-paper-body', issue.body);
    bodyEl.dataset.testid = 'newspaper-body';

    const noteEl = createElement('div', 'dnw-paper-note', issue.editionNote);
    const ttsNotice = createElement('p', 'dnw-tts-notice');
    ttsNotice.hidden = true;

    storyCol.append(bodyEl, noteEl, ttsNotice);
    columns.append(artCol, storyCol);

    // Footer actions
    const footer = createElement('div', 'dnw-modal-footer');

    const readBtn = createElement('button', 'dnw-btn dnw-btn--secondary', 'Read Aloud');
    readBtn.type = 'button';
    readBtn.dataset.testid = 'btn-newspaper-read-aloud';
    this.attachReadAloudHandler(
      readBtn,
      () => `${issue.masthead}. ${issue.headline}. ${issue.subheadline}. ${issue.body}`,
      ttsNotice,
    );

    const continueBtn = createElement('button', 'dnw-btn dnw-btn--primary', 'Continue');
    continueBtn.type = 'button';
    continueBtn.dataset.testid = 'btn-newspaper-continue';
    continueBtn.addEventListener('click', () => {
      this.callbacks.onStopReadAloud();
      this.callbacks.onCloseModal();
    });

    footer.append(readBtn, continueBtn);

    modal.append(masthead, headlineEl, subEl, columns, footer);
    this.mountOverlay(modal);
  }

  // ==========================================================================
  // 4. History Postcard Scrapbook (12 Primary-Source Cards)
  // ==========================================================================
  showScrapbook(postcards: readonly PostcardDef[], collectedIds: readonly string[]): void {
    const collected = new Set(collectedIds);
    const sorted = [...postcards].sort((a, b) => a.number - b.number);

    const modal = createElement('section', 'dnw-modal dnw-modal--scrapbook');
    modal.dataset.testid = 'modal-scrapbook';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-label', 'History Postcard Scrapbook');

    const header = createElement('div', 'dnw-scrapbook-header');
    const headerLeft = createElement('div', 'dnw-scrapbook-heading-wrap');
    const title = createElement('h2', 'dnw-modal-title', 'History Postcard Scrapbook');
    const countEl = createElement(
      'span',
      'dnw-badge dnw-badge--gold',
      `${collected.size} / ${sorted.length} Collected`,
    );
    countEl.dataset.testid = 'scrapbook-count';
    headerLeft.append(title, countEl);

    const closeBtn = createElement('button', 'dnw-btn dnw-btn--primary', 'Close [P]');
    closeBtn.type = 'button';
    closeBtn.dataset.testid = 'btn-scrapbook-close';
    closeBtn.addEventListener('click', () => {
      this.callbacks.onStopReadAloud();
      this.callbacks.onCloseModal();
    });

    header.append(headerLeft, closeBtn);

    const ttsNotice = createElement('p', 'dnw-tts-notice');
    ttsNotice.hidden = true;

    const grid = createElement('div', 'dnw-scrapbook-grid');

    for (const card of sorted) {
      const unlocked = collected.has(card.id);
      const districtName = DISTRICT_NAMES[card.district] ?? card.district;

      const cardEl = createElement(
        'article',
        `dnw-postcard ${unlocked ? 'dnw-postcard--unlocked' : 'dnw-postcard--locked'}`,
      );
      cardEl.dataset.testid = `scrapbook-card-${card.id}`;
      cardEl.dataset.unlocked = String(unlocked);

      const metaRow = createElement('div', 'dnw-postcard-meta');
      metaRow.append(
        createElement('span', 'dnw-postcard-num', `#${card.number}`),
        createElement('span', 'dnw-postcard-district', districtName),
      );

      if (unlocked) {
        const yearEl = createElement('div', 'dnw-postcard-year', card.year);
        const cardTitle = createElement('h3', 'dnw-postcard-title', card.title);
        const summary = createElement('p', 'dnw-postcard-summary', card.summary);

        const quoteBox = createElement('blockquote', 'dnw-postcard-quote');
        quoteBox.append(
          createElement('p', 'dnw-postcard-quote-text', `"${card.quote}"`),
          createElement('cite', 'dnw-postcard-attribution', `— ${card.attribution}`),
        );

        const readCardBtn = createElement('button', 'dnw-btn dnw-btn--ghost dnw-btn--xs', 'Read Aloud');
        readCardBtn.type = 'button';
        this.attachReadAloudHandler(
          readCardBtn,
          () => `${card.title}, ${card.year}. ${card.summary} Primary source quote: ${card.quote}. ${card.attribution}`,
          ttsNotice,
        );

        cardEl.append(metaRow, yearEl, cardTitle, summary, quoteBox, readCardBtn);
      } else {
        const stamp = createElement('div', 'dnw-postcard-locked-stamp', 'UNDISCOVERED POSTCARD');
        const hintTitle = createElement('h3', 'dnw-postcard-title', 'Hidden Primary Source');
        const hintText = createElement(
          'p',
          'dnw-postcard-hint',
          `Explore ${districtName} and look for spinning golden envelopes on your radar to unlock this historical postcard.`,
        );
        cardEl.append(metaRow, stamp, hintTitle, hintText);
      }

      grid.appendChild(cardEl);
    }

    modal.append(header, ttsNotice, grid);
    this.mountOverlay(modal);
  }

  // ==========================================================================
  // 5. End-of-Game P7 Strategy Report Card (Single 1280x720 Screen + Print)
  // ==========================================================================
  showReportCard(state: Readonly<GameState>, profile: CampaignProfile): void {
    this.syncDyslexiaClass(state.accessibility.dyslexiaMode);

    const profileInfo = PROFILE_COPY[profile];
    const modal = createElement('section', 'dnw-modal dnw-modal--report');
    modal.dataset.testid = 'modal-report';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-label', 'P7 Strategy Report Card');

    // Compact Header
    const header = createElement('div', 'dnw-report-header');
    const titleBlock = createElement('div', 'dnw-report-title-block');
    const kkr = createElement('div', 'dnw-report-kicker', 'DEEDS NOT WORDS: 1909 • P7 STRATEGY REPORT CARD');
    const profileEl = createElement('h2', 'dnw-report-profile', profileInfo.title);
    profileEl.dataset.testid = 'report-profile';
    titleBlock.append(kkr, profileEl);

    const profileTone =
      profile === 'suffragist' ? 'green' : profile === 'suffragette' ? 'purple' : 'gold';
    const profileBadge = createElement(
      'span',
      `dnw-badge dnw-badge--${profileTone}`,
      `${profileInfo.badge} Campaign`,
    );
    header.append(titleBlock, profileBadge);

    const comparisonEl = createElement('p', 'dnw-report-comparison', profileInfo.comparison);

    // 5-Stat Metrics Row
    const statsRow = createElement('div', 'dnw-report-stats');

    const makeStat = (label: string, value: string, testId: string, accentClass: string) => {
      const box = createElement('div', `dnw-stat-card ${accentClass}`);
      const lbl = createElement('div', 'dnw-stat-label', label);
      const val = createElement('div', 'dnw-stat-value', value);
      val.dataset.testid = testId;
      box.append(lbl, val);
      return box;
    };

    statsRow.append(
      makeStat('Public Support', `${state.publicSupport}%`, 'report-support', 'dnw-stat--green'),
      makeStat('Press Coverage', `${state.pressCoverage}%`, 'report-press', 'dnw-stat--purple'),
      makeStat('Marchers Recruited', String(state.marchersRecruited), 'report-marchers', 'dnw-stat--gold'),
      makeStat('Bail Headlines (Arrests)', String(state.arrestCount), 'report-arrests', 'dnw-stat--brick'),
      makeStat(
        'History Postcards',
        `${state.collectedPostcards.length}/12`,
        'report-postcards',
        'dnw-stat--ink',
      ),
    );

    // 3 Scottish CfE Second Level Reflection Prompts
    const cfeSection = createElement('div', 'dnw-cfe-section');
    cfeSection.dataset.testid = 'report-cfe-prompts';

    const cfeHeading = createElement(
      'h3',
      'dnw-cfe-heading',
      'Curriculum for Excellence (Second Level) — Class Reflection Prompts',
    );

    const prompts = [
      {
        title: '1. Comparing Real Tactics (SOC 2-04a)',
        text: 'Why did peaceful Suffragists (like Dr Elsie Inglis) and militant Suffragettes (like Emmeline Pankhurst) disagree on the best way to win Votes for Women?',
      },
      {
        title: '2. Evaluating Your Strategy',
        text: `With ${state.publicSupport}% Public Support and ${state.pressCoverage}% Press Coverage, which mission or decision helped your movement the most — and what would you try differently?`,
      },
      {
        title: '3. Active Citizenship Today (SOC 2-17a)',
        text: 'How can people in Scotland today use peaceful campaigning, writing, or petitions to speak up when they see an unfair rule in their school or community?',
      },
    ];

    const promptGrid = createElement('ol', 'dnw-cfe-grid');
    for (const p of prompts) {
      const li = createElement('li', 'dnw-cfe-card');
      li.append(
        createElement('strong', 'dnw-cfe-card-title', p.title),
        createElement('p', 'dnw-cfe-card-body', p.text),
      );
      promptGrid.appendChild(li);
    }

    cfeSection.append(cfeHeading, promptGrid);

    const ttsNotice = createElement('p', 'dnw-tts-notice');
    ttsNotice.hidden = true;

    // Footer actions
    const footer = createElement('div', 'dnw-modal-footer dnw-report-footer');

    const readBtn = createElement('button', 'dnw-btn dnw-btn--secondary', 'Read Aloud');
    readBtn.type = 'button';
    readBtn.dataset.testid = 'btn-report-read-aloud';
    this.attachReadAloudHandler(
      readBtn,
      () =>
        `P7 Strategy Report Card. Your campaign profile is ${profileInfo.title}. ${profileInfo.comparison} Public Support: ${state.publicSupport} percent. Press Coverage: ${state.pressCoverage} percent. Marchers Recruited: ${state.marchersRecruited}. Bail Headlines: ${state.arrestCount}. History Postcards collected: ${state.collectedPostcards.length} out of 12. Reflection prompts: ${prompts.map((p) => `${p.title}. ${p.text}`).join(' ')}`,
      ttsNotice,
    );

    const printBtn = createElement('button', 'dnw-btn dnw-btn--ghost', 'Print / Save PDF');
    printBtn.type = 'button';
    printBtn.dataset.testid = 'btn-report-print';
    printBtn.addEventListener('click', () => {
      try {
        if (typeof window !== 'undefined' && typeof window.print === 'function') {
          window.print();
        }
      } catch {
        // Ignore restricted print dialogs
      }
    });

    const continueBtn = createElement('button', 'dnw-btn dnw-btn--primary', 'Continue Playing');
    continueBtn.type = 'button';
    continueBtn.dataset.testid = 'btn-report-continue';
    continueBtn.addEventListener('click', () => {
      this.callbacks.onStopReadAloud();
      this.callbacks.onCloseModal();
    });

    footer.append(readBtn, printBtn, continueBtn);

    const extras = buildReportExtras(state, this.learningHooks());
    const certBtn = createElement('button', 'dnw-btn dnw-btn--secondary', 'My Certificate');
    certBtn.type = 'button';
    certBtn.dataset.testid = 'btn-report-certificate';
    certBtn.addEventListener('click', () => {
      this.callbacks.onStopReadAloud();
      this.callbacks.onOpenCertificate();
    });
    footer.insertBefore(certBtn, printBtn);

    modal.append(header, comparisonEl, statsRow, extras, cfeSection, ttsNotice, footer);
    this.mountOverlay(modal, 'dnw-modal-backdrop--report');
  }

  // ==========================================================================
  // 6. Pause Menu & Teacher Tools Drawer
  // ==========================================================================
  showPauseMenu(state: Readonly<GameState>, missions: readonly MissionDef[]): void {
    this.syncDyslexiaClass(state.accessibility.dyslexiaMode);

    let acc: AccessibilitySettings = { ...state.accessibility };
    const missionMap = new Map<MissionId, MissionDef>(missions.map((m) => [m.id, m]));

    const modal = createElement('section', 'dnw-modal dnw-modal--pause');
    modal.dataset.testid = 'modal-pause';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-label', 'Pause Menu and Teacher Tools');

    const header = createElement('div', 'dnw-pause-header');
    const title = createElement('h2', 'dnw-modal-title', 'Campaign Paused');
    const resumeBtn = createElement('button', 'dnw-btn dnw-btn--primary', 'Resume Game [Esc]');
    resumeBtn.type = 'button';
    resumeBtn.dataset.testid = 'btn-resume-game';
    resumeBtn.addEventListener('click', () => {
      this.callbacks.onStopReadAloud();
      this.callbacks.onCloseModal();
    });
    header.append(title, resumeBtn);

    const columns = createElement('div', 'dnw-pause-columns');

    // LEFT COLUMN: Accessibility & Classroom Settings
    const leftCol = createElement('div', 'dnw-pause-col');
    leftCol.appendChild(createElement('h3', 'dnw-section-heading', 'Classroom & Accessibility'));

    const makeSwitchRow = (
      label: string,
      description: string,
      testId: string,
      initial: boolean,
      onChange: (next: boolean) => void,
    ) => {
      let value = initial;
      const btn = createElement('button', 'dnw-toggle-row');
      btn.type = 'button';
      btn.dataset.testid = testId;
      btn.setAttribute('role', 'switch');
      btn.setAttribute('aria-checked', String(value));
      btn.classList.toggle('is-on', value);

      const textWrap = createElement('span', 'dnw-toggle-copy');
      textWrap.append(
        createElement('strong', 'dnw-toggle-title', label),
        createElement('span', 'dnw-toggle-desc', description),
      );

      const pill = createElement('span', 'dnw-toggle-pill', value ? 'ON' : 'OFF');
      btn.append(textWrap, pill);

      btn.addEventListener('click', () => {
        value = !value;
        btn.setAttribute('aria-checked', String(value));
        btn.classList.toggle('is-on', value);
        pill.textContent = value ? 'ON' : 'OFF';
        onChange(value);
      });

      return btn;
    };

    const toggleDyslexia = makeSwitchRow(
      'Dyslexia-Friendly Font',
      'Open sans-serif typography with generous spacing and low-glare parchment.',
      'toggle-dyslexia',
      acc.dyslexiaMode,
      (next) => {
        acc = { ...acc, dyslexiaMode: next };
        this.syncDyslexiaClass(next);
        this.callbacks.onUpdateAccessibility({ dyslexiaMode: next });
      },
    );

    const toggleMute = makeSwitchRow(
      'Classroom Mute',
      'Silence Street Gramophone music, sound effects, and Read-Aloud instantly.',
      'toggle-mute',
      acc.muted,
      (next) => {
        acc = { ...acc, muted: next };
        if (next) {
          this.callbacks.onStopReadAloud();
        }
        this.callbacks.onUpdateAccessibility({ muted: next });
      },
    );

    // Touch Controls 3-way selector (Auto / On / Off)
    const touchBtn = createElement('button', 'dnw-toggle-row');
    touchBtn.type = 'button';
    touchBtn.classList.toggle('is-on', acc.touchControls === 'on');
    const touchCopy = createElement('span', 'dnw-toggle-copy');
    touchCopy.append(
      createElement('strong', 'dnw-toggle-title', 'On-Screen Touch Controls'),
      createElement('span', 'dnw-toggle-desc', 'Virtual D-pad & action buttons for touch Chromebooks.'),
    );
    const touchPill = createElement('span', 'dnw-toggle-pill', getTouchLabel(acc.touchControls));
    touchBtn.append(touchCopy, touchPill);
    touchBtn.addEventListener('click', () => {
      const next = nextTouchMode(acc.touchControls);
      acc = { ...acc, touchControls: next };
      touchPill.textContent = getTouchLabel(next);
      touchBtn.classList.toggle('is-on', next === 'on');
      this.callbacks.onUpdateAccessibility({ touchControls: next });
    });

    const progressSummary = createElement(
      'div',
      'dnw-pause-summary',
      `Progress: ${state.completedSlots.length}/9 Mission Slots • Postcards: ${state.collectedPostcards.length}/12 • Support: ${state.publicSupport}% • Press: ${state.pressCoverage}%`,
    );

    // v2.2 Graphics quality (Auto / Smooth / Sharp)
    const gfxLabels: Record<GraphicsQuality, { title: string; desc: string }> = {
      auto: { title: 'Auto', desc: 'Adjusts sharpness to keep the game smooth on this Chromebook.' },
      smooth: { title: 'Smooth', desc: 'Lower resolution, no outlines — best for slower Chromebooks.' },
      sharp: { title: 'Sharp', desc: 'Full resolution and ink outlines — for faster computers.' },
    };
    const gfxOrder: GraphicsQuality[] = ['auto', 'smooth', 'sharp'];
    let gfx: GraphicsQuality = acc.graphicsQuality ?? 'auto';
    const gfxBtn = createElement('button', 'dnw-toggle-row is-on');
    gfxBtn.type = 'button';
    gfxBtn.dataset.testid = 'toggle-graphics';
    const gfxCopy = createElement('span', 'dnw-toggle-copy');
    const gfxTitle = createElement('strong', 'dnw-toggle-title', 'Graphics');
    const gfxDesc = createElement('span', 'dnw-toggle-desc', gfxLabels[gfx].desc);
    gfxCopy.append(gfxTitle, gfxDesc);
    const gfxPill = createElement('span', 'dnw-toggle-pill', gfxLabels[gfx].title);
    gfxBtn.append(gfxCopy, gfxPill);
    gfxBtn.addEventListener('click', () => {
      gfx = gfxOrder[(gfxOrder.indexOf(gfx) + 1) % gfxOrder.length];
      gfxPill.textContent = gfxLabels[gfx].title;
      gfxDesc.textContent = gfxLabels[gfx].desc;
      acc = { ...acc, graphicsQuality: gfx };
      this.callbacks.onUpdateAccessibility({ graphicsQuality: gfx });
    });

    const toggleVignette = makeSwitchRow(
      'Cinema Vignette',
      'Softly darkened screen edges for a film-like look.',
      'toggle-vignette',
      acc.vignette ?? true,
      (next) => {
        acc = { ...acc, vignette: next };
        this.callbacks.onUpdateAccessibility({ vignette: next });
      },
    );

    const fullscreenBtn = createElement('button', 'dnw-btn dnw-btn--secondary dnw-btn--sm', 'Full Screen ⛶');
    fullscreenBtn.type = 'button';
    fullscreenBtn.dataset.testid = 'btn-fullscreen';
    fullscreenBtn.addEventListener('click', () => this.callbacks.onToggleFullscreen());

    leftCol.append(toggleDyslexia, toggleMute, touchBtn, gfxBtn, toggleVignette, fullscreenBtn, progressSummary);

    // RIGHT COLUMN: Teacher Tools Drawer (Always expanded & ready for classroom use)
    const rightCol = createElement('div', 'dnw-pause-col dnw-teacher-col');
    rightCol.appendChild(createElement('h3', 'dnw-section-heading', 'Teacher Tools'));

    const teacherModes = createElement('div', 'dnw-teacher-modes');

    const toggleNoArrest = makeSwitchRow(
      'No-Arrest Explorer Mode',
      'ASN-friendly mode: Bobbies patrol peacefully and never arrest pupils.',
      'toggle-no-arrest',
      acc.noArrestMode,
      (next) => {
        acc = { ...acc, noArrestMode: next };
        this.callbacks.onUpdateAccessibility({ noArrestMode: next });
      },
    );

    const toggleFreeRoam = makeSwitchRow(
      'Free-Roam Mode',
      'Explore all 6 Edwardian districts, ride Trams, and find Postcards freely.',
      'toggle-free-roam',
      acc.freeRoamMode,
      (next) => {
        acc = { ...acc, freeRoamMode: next };
        this.callbacks.onUpdateAccessibility({ freeRoamMode: next });
      },
    );

    teacherModes.append(toggleNoArrest, toggleFreeRoam);

    // 8 Mission Jump Buttons (M1..M6 incl. M2A/M2B & M4A/M4B)
    const jumpHeading = createElement('div', 'dnw-selector-label', 'Jump Directly to Mission');
    const jumpGrid = createElement('div', 'dnw-jump-grid');

    for (const spec of TEACHER_JUMP_SPECS) {
      const def = missionMap.get(spec.id);
      const isActive = state.activeMissionId === spec.id;
      const isDone = state.completedMissions.includes(spec.id);

      const btn = createElement(
        'button',
        `dnw-jump-btn dnw-jump-btn--${spec.pathTone} ${isActive ? 'is-active' : ''}`,
        spec.shortLabel + (isDone ? ' ✓' : ''),
      );
      btn.type = 'button';
      btn.dataset.testid = spec.testId;
      if (def) {
        btn.title = `${def.title} — ${def.subtitle}`;
      }
      btn.addEventListener('click', () => {
        this.callbacks.onStopReadAloud();
        this.callbacks.onTeacherJumpMission(spec.id);
      });
      jumpGrid.appendChild(btn);
    }

    // Teacher Bottom Actions (Open Report Card & Reset Save with inline confirmation)
    const teacherActions = createElement('div', 'dnw-teacher-actions');

    const openReportBtn = createElement(
      'button',
      'dnw-btn dnw-btn--secondary',
      'View Strategy Report Card',
    );
    openReportBtn.type = 'button';
    openReportBtn.dataset.testid = 'btn-teacher-open-report';
    openReportBtn.addEventListener('click', () => {
      this.callbacks.onStopReadAloud();
      this.callbacks.onTeacherOpenReport();
    });

    const resetBtn = createElement('button', 'dnw-btn dnw-btn--danger', 'Reset Class Save');
    resetBtn.type = 'button';
    resetBtn.dataset.testid = 'btn-teacher-reset-save';

    const confirmWrap = createElement('div', 'dnw-reset-confirm');
    confirmWrap.hidden = true;
    const confirmLabel = createElement(
      'span',
      'dnw-reset-confirm-label',
      'Wipe local save for next class?',
    );
    const confirmYes = createElement('button', 'dnw-btn dnw-btn--danger dnw-btn--sm', 'Confirm Reset');
    confirmYes.type = 'button';
    confirmYes.addEventListener('click', () => {
      this.callbacks.onStopReadAloud();
      this.callbacks.onTeacherResetSave();
    });

    const confirmCancel = createElement('button', 'dnw-btn dnw-btn--ghost dnw-btn--sm', 'Cancel');
    confirmCancel.type = 'button';
    confirmCancel.addEventListener('click', () => {
      confirmWrap.hidden = true;
    });

    confirmWrap.append(confirmLabel, confirmYes, confirmCancel);

    resetBtn.addEventListener('click', () => {
      if (confirmWrap.hidden) {
        confirmWrap.hidden = false;
      } else {
        this.callbacks.onStopReadAloud();
        this.callbacks.onTeacherResetSave();
      }
    });

    const openMpBtn = createElement(
      'button',
      'dnw-btn dnw-btn--primary',
      '🏛 Classroom Multiplayer / Host Mode',
    );
    openMpBtn.type = 'button';
    openMpBtn.dataset.testid = 'btn-teacher-open-multiplayer';
    openMpBtn.addEventListener('click', () => {
      this.callbacks.onStopReadAloud();
      this.callbacks.onOpenMultiplayer(state.customization, state.pupilName ?? '');
    });

    teacherActions.append(openMpBtn, openReportBtn, resetBtn);

    rightCol.append(teacherModes, jumpHeading, jumpGrid, teacherActions, confirmWrap, buildClassProgressPanel());
    columns.append(leftCol, rightCol);
    modal.append(header, columns);

    this.mountOverlay(modal);
  }

  // ==========================================================================
  // 7. v2.2 Learning screens
  // ==========================================================================
  private learningHooks(): LearningHooks {
    return {
      sfx: (name) => this.callbacks.onPlaySfx(name),
      readAloud: (text) => this.callbacks.onReadAloud(text),
      close: () => {
        this.callbacks.onStopReadAloud();
        this.callbacks.onCloseModal();
      },
    };
  }

  showQuiz(
    mission: MissionDef,
    quiz: MissionQuiz,
    rog: RealOrGame | undefined,
    previouslyAnswered: boolean,
    onAnswer: (correct: boolean) => void,
  ): void {
    this.mountOverlay(buildQuizModal(mission, quiz, rog, previouslyAnswered, this.learningHooks(), onAnswer));
  }

  showPostcardPopup(card: PostcardDef, didYouKnow: string | undefined, count: number, unlockHint: string | null): void {
    this.mountOverlay(buildPostcardPopup(card, didYouKnow, count, unlockHint, this.learningHooks()));
  }

  showUnlock(unlock: UnlockDef, onWear: () => void): void {
    this.mountOverlay(buildUnlockModal(unlock, this.learningHooks(), onWear));
  }

  showReasonPrompt(slot: BranchSlot, path: 'suffragist' | 'suffragette', onSubmit: (reason: string) => void): void {
    this.mountOverlay(buildReasonModal(slot, path, this.learningHooks(), onSubmit));
  }

  showCertificate(state: Readonly<GameState>, profile: CampaignProfile, onBack: () => void): void {
    this.mountOverlay(
      buildCertificate(
        state,
        PROFILE_COPY[profile].title,
        this.learningHooks(),
        (name) => this.callbacks.onSetPupilName(name),
        onBack,
      ),
      'dnw-modal-backdrop--report',
    );
  }

  syncMuteState(muted: boolean): void {
    const toggleBtn = this.root.querySelector<HTMLButtonElement>(
      '[data-testid="toggle-mute"]',
    );
    if (!toggleBtn) return;
    toggleBtn.setAttribute('aria-checked', String(muted));
    toggleBtn.classList.toggle('is-on', muted);
    const pill = toggleBtn.querySelector<HTMLElement>('.dnw-toggle-pill');
    if (pill) {
      pill.textContent = muted ? 'ON' : 'OFF';
    }
  }
}
