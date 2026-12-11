import type { CityLayout } from '../world/cityData';
import { WORLD_HALF_SIZE } from '../world/cityData';
import {
  GRAND_MARCH_CHECKPOINTS,
  MODE_LABELS,
  type MpGameMode,
  type MpPlayerState,
  type MpRoomSettings,
  type MpRoomSnapshot,
  type MpVehiclePolicy,
} from './protocol';

export interface HostWhiteboardCallbacks {
  onStartMode(mode: MpGameMode, settings?: Partial<MpRoomSettings>): void;
  onUpdateSettings(settings: Partial<MpRoomSettings>): void;
  onEndRound(): void;
  onAddBots(count: number): void;
  onClearBots(): void;
  onKickPlayer(playerId: string): void;
  onToggleView3D(enabled: boolean): void;
  onFollowPlayer(playerId: string | null): void;
  onCopyJoinLink(): void;
  onToggleMute(): void;
  onLeaveHost(): void;
}

const SASH_HEX: Record<string, string> = {
  wspu_tricolour: '#7e22b8',
  suffragist_r_w_g: '#c62828',
  scottish_tartan: '#1b7a43',
  wfl_green_gold: '#d99b26',
  gude_cause_gold: '#e6a823',
};

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function formatTimer(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${rem < 10 ? '0' : ''}${rem}`;
}

interface SmoothMarker {
  x: number;
  z: number;
  heading: number;
}

/**
 * Full-Screen Teacher Host Whiteboard Console & Live 600m×600m City Overview Map.
 */
export class HostWhiteboardController {
  private readonly root: HTMLElement;
  private readonly layout: CityLayout;
  private readonly callbacks: HostWhiteboardCallbacks;

  private container: HTMLElement | null = null;
  private mapCanvas: HTMLCanvasElement | null = null;
  private mapCtx: CanvasRenderingContext2D | null = null;
  private staticMapCache: HTMLCanvasElement | null = null;
  private mapPaneEl: HTMLDivElement | null = null;
  private spectatorBarEl: HTMLDivElement | null = null;
  private spectatorLabelEl: HTMLSpanElement | null = null;

  // Dynamic UI refs
  private roomCodeEl: HTMLElement | null = null;
  private transportBadgeEl: HTMLElement | null = null;
  private modeBannerEl: HTMLElement | null = null;
  private timerEl: HTMLElement | null = null;
  private countsPillEl: HTMLElement | null = null;
  private view3DBtn: HTMLButtonElement | null = null;
  private endRoundBtn: HTMLButtonElement | null = null;
  private modeButtons = new Map<MpGameMode, HTMLButtonElement>();
  private rosterListEl: HTMLElement | null = null;
  private feedListEl: HTMLElement | null = null;
  private marchPanelEl: HTMLElement | null = null;
  private podiumOverlayEl: HTMLElement | null = null;
  private extraPoliceBtn: HTMLButtonElement | null = null;
  private durationSelect: HTMLSelectElement | null = null;
  private bobbiesSelect: HTMLSelectElement | null = null;
  private vehicleSelect: HTMLSelectElement | null = null;

  private latestSnapshot: MpRoomSnapshot | null = null;
  private smoothMarkers = new Map<string, SmoothMarker>();
  private spotlightId: string | null = null;
  private view3D = false;
  private pulseTime = 0;
  private visible = false;
  private lastUiSyncMs = 0;

  constructor(root: HTMLElement, layout: CityLayout, callbacks: HostWhiteboardCallbacks) {
    this.root = root;
    this.layout = layout;
    this.callbacks = callbacks;
    this.staticMapCache = this.buildStaticMapCache();
  }

  isVisible(): boolean {
    return this.visible;
  }

  isView3D(): boolean {
    return this.view3D;
  }

  getSpotlightPlayerId(): string | null {
    return this.spotlightId;
  }

  show(roomCode: string, transportLabel: string, initialSnapshot: MpRoomSnapshot): void {
    this.hide();
    this.visible = true;
    this.view3D = false;
    this.spotlightId = null;
    this.latestSnapshot = initialSnapshot;

    const wrap = el('section', 'dnw-host-shell');
    wrap.dataset.testid = 'host-whiteboard';
    wrap.setAttribute('aria-label', 'Classroom Multiplayer Host Whiteboard');
    this.container = wrap;

    // === TOP WHITEBOARD HEADER ===
    const header = el('header', 'dnw-host-header');

    const brandCol = el('div', 'dnw-host-brand');
    const codeCard = el('div', 'dnw-host-code-card');
    codeCard.appendChild(el('span', 'dnw-host-code-label', 'JOIN CODE'));
    this.roomCodeEl = el('strong', 'dnw-host-code-value', roomCode);
    this.roomCodeEl.dataset.testid = 'host-room-code';
    codeCard.appendChild(this.roomCodeEl);

    const copyBtn = el('button', 'dnw-btn dnw-btn--secondary dnw-btn--sm', 'Copy Join Link');
    copyBtn.type = 'button';
    copyBtn.addEventListener('click', () => {
      this.callbacks.onCopyJoinLink();
      copyBtn.textContent = 'Link Copied ✓';
      window.setTimeout(() => {
        copyBtn.textContent = 'Copy Join Link';
      }, 1800);
    });

    this.transportBadgeEl = el('span', 'dnw-host-transport-badge', transportLabel);
    brandCol.append(codeCard, copyBtn, this.transportBadgeEl);

    const statusCol = el('div', 'dnw-host-status-center');
    this.modeBannerEl = el('div', 'dnw-host-mode-title', MODE_LABELS[initialSnapshot.mode].title);
    const metaRow = el('div', 'dnw-host-meta-row');
    this.timerEl = el('span', 'dnw-host-timer-pill', 'FREE-ROAM');
    this.countsPillEl = el('span', 'dnw-host-counts-pill', '0 Pupils in City');
    metaRow.append(this.timerEl, this.countsPillEl);
    statusCol.append(this.modeBannerEl, metaRow);

    const actionCol = el('div', 'dnw-host-header-actions');
    this.view3DBtn = el('button', 'dnw-btn dnw-btn--primary dnw-btn--sm', '3D City View');
    this.view3DBtn.type = 'button';
    this.view3DBtn.dataset.testid = 'btn-host-toggle-3d';
    this.view3DBtn.addEventListener('click', () => {
      this.view3D = !this.view3D;
      this.syncViewMode();
      this.callbacks.onToggleView3D(this.view3D);
    });

    const muteBtn = el('button', 'dnw-btn dnw-btn--ghost dnw-btn--sm', 'Sound [M]');
    muteBtn.type = 'button';
    muteBtn.addEventListener('click', () => this.callbacks.onToggleMute());

    const leaveBtn = el('button', 'dnw-btn dnw-btn--danger dnw-btn--sm', 'Exit Host');
    leaveBtn.type = 'button';
    leaveBtn.dataset.testid = 'btn-host-leave';
    leaveBtn.addEventListener('click', () => this.callbacks.onLeaveHost());

    actionCol.append(this.view3DBtn, muteBtn, leaveBtn);
    header.append(brandCol, statusCol, actionCol);

    // === MAIN SPLIT: OVERVIEW MAP (LEFT) + CONTROL DECK (RIGHT) ===
    const body = el('div', 'dnw-host-body');

    // Map Viewport
    const mapPane = el('div', 'dnw-host-map-pane');
    this.mapPaneEl = mapPane;

    const canvas = document.createElement('canvas');
    canvas.className = 'dnw-host-map-canvas';
    canvas.dataset.testid = 'host-overview-map';
    canvas.addEventListener('click', (evt) => this.handleMapClick(evt));
    this.mapCanvas = canvas;
    this.mapCtx = canvas.getContext('2d');

    const mapLegend = el('div', 'dnw-host-map-legend');
    mapLegend.innerHTML =
      '<span><i class="dot dot--camp"></i> Campaigner</span>' +
      '<span><i class="dot dot--bobby"></i> Bobby (Tag)</span>' +
      '<span><i class="dot dot--march"></i> Grand March</span>' +
      '<span><i class="dot dot--blitz"></i> Rally Blitz</span>' +
      '<span class="dnw-host-legend-hint">Click any pupil to spotlight</span>';

    // 3D Spectator floating bottom bar (shown only when 3D view is active)
    const specBar = el('div', 'dnw-host-spectator-bar');
    specBar.hidden = true;
    const prevBtn = el('button', 'dnw-btn dnw-btn--secondary dnw-btn--sm', '◀ Prev Pupil');
    prevBtn.type = 'button';
    prevBtn.addEventListener('click', () => this.cycleSpotlight(-1));

    this.spectatorLabelEl = el('span', 'dnw-host-spectator-label', '🎯 Action Cam');

    const nextBtn = el('button', 'dnw-btn dnw-btn--secondary dnw-btn--sm', 'Next Pupil ▶');
    nextBtn.type = 'button';
    nextBtn.addEventListener('click', () => this.cycleSpotlight(1));

    const actionCamBtn = el('button', 'dnw-btn dnw-btn--primary dnw-btn--sm', '🎯 Action Cam');
    actionCamBtn.type = 'button';
    actionCamBtn.dataset.testid = 'btn-host-action-cam';
    actionCamBtn.addEventListener('click', () => {
      this.spotlightId = '__action__';
      this.callbacks.onFollowPlayer('__action__');
      this.syncSpectatorLabel();
    });

    const overviewBtn = el('button', 'dnw-btn dnw-btn--ghost dnw-btn--sm', '🏙 Overview');
    overviewBtn.type = 'button';
    overviewBtn.addEventListener('click', () => {
      this.spotlightId = null;
      this.callbacks.onFollowPlayer(null);
      this.syncSpectatorLabel();
    });

    specBar.append(prevBtn, this.spectatorLabelEl, nextBtn, actionCamBtn, overviewBtn);
    this.spectatorBarEl = specBar;

    // End-of-Round Podium Overlay
    const podium = el('div', 'dnw-host-podium');
    podium.hidden = true;
    this.podiumOverlayEl = podium;

    mapPane.append(canvas, mapLegend, specBar, podium);

    // Control Sidebar
    const sidebar = el('aside', 'dnw-host-sidebar');

    // 1. Mini-Game Launcher
    const modeSection = el('div', 'dnw-host-card');
    modeSection.appendChild(el('h3', 'dnw-host-card-title', 'Classroom Mini-Games'));
    const modeGrid = el('div', 'dnw-host-mode-grid');
    this.modeButtons.clear();

    const modes: readonly { id: MpGameMode; icon: string; tone: string }[] = [
      { id: 'free_roam', icon: '🏛', tone: 'gold' },
      { id: 'infection_tag', icon: '👮', tone: 'purple' },
      { id: 'grand_march', icon: '🚩', tone: 'green' },
      { id: 'district_blitz', icon: '⚡', tone: 'gold' },
      { id: 'turf_war', icon: '🔴', tone: 'purple' },
      { id: 'stop_the_press', icon: '📰', tone: 'gold' },
      { id: 'king_of_soapbox', icon: '📣', tone: 'green' },
      { id: 'bike_tricks', icon: '🚲', tone: 'gold' },
      { id: 'hide_and_seek', icon: '🙈', tone: 'purple' },
    ];
    for (const m of modes) {
      const btn = el(
        'button',
        `dnw-host-mode-btn dnw-host-mode-btn--${m.tone}`,
        `${m.icon} ${MODE_LABELS[m.id].short}`,
      );
      btn.type = 'button';
      btn.dataset.testid = `btn-host-mode-${m.id}`;
      btn.title = MODE_LABELS[m.id].desc;
      btn.addEventListener('click', () => {
        this.callbacks.onStartMode(m.id);
      });
      this.modeButtons.set(m.id, btn);
      modeGrid.appendChild(btn);
    }

    this.endRoundBtn = el('button', 'dnw-btn dnw-btn--ghost dnw-btn--sm dnw-host-end-btn', 'End Current Round');
    this.endRoundBtn.type = 'button';
    this.endRoundBtn.hidden = true;
    this.endRoundBtn.addEventListener('click', () => this.callbacks.onEndRound());

    modeSection.append(modeGrid, this.endRoundBtn);

    // 2. Quick Room Settings & Demo Bots
    const settingsCard = el('div', 'dnw-host-card');
    settingsCard.appendChild(el('h3', 'dnw-host-card-title', 'Round Rules & Practice Bots'));

    const settingsGrid = el('div', 'dnw-host-settings-grid');

    // Duration
    const durLabel = el('label', 'dnw-host-field');
    durLabel.appendChild(el('span', undefined, 'Round Time'));
    const durSel = document.createElement('select');
    for (const sec of [60, 90, 120, 180, 240]) {
      const opt = document.createElement('option');
      opt.value = String(sec);
      opt.textContent = `${sec / 60} min${sec === 60 ? '' : 's'}`;
      if (sec === 90) opt.textContent = '1m 30s';
      durSel.appendChild(opt);
    }
    durSel.value = String(initialSnapshot.settings.roundDurationSec);
    durSel.addEventListener('change', () => {
      this.callbacks.onUpdateSettings({ roundDurationSec: Number(durSel.value) });
    });
    this.durationSelect = durSel;
    durLabel.appendChild(durSel);

    // Starting Bobbies
    const bobLabel = el('label', 'dnw-host-field');
    bobLabel.appendChild(el('span', undefined, 'Start Bobbies'));
    const bobSel = document.createElement('select');
    const bobOpts: Array<[number, string]> = [
      [1, '1 Bobby'],
      [2, '2 Bobbies'],
      [3, '3 Bobbies'],
      [0, 'Auto (20%)'],
    ];
    for (const [val, lbl] of bobOpts) {
      const opt = document.createElement('option');
      opt.value = String(val);
      opt.textContent = lbl;
      bobSel.appendChild(opt);
    }
    bobSel.value = String(initialSnapshot.settings.startingBobbies);
    bobSel.addEventListener('change', () => {
      this.callbacks.onUpdateSettings({ startingBobbies: Number(bobSel.value) });
    });
    this.bobbiesSelect = bobSel;
    bobLabel.appendChild(bobSel);

    // Vehicles
    const vehLabel = el('label', 'dnw-host-field');
    vehLabel.appendChild(el('span', undefined, 'Vehicles'));
    const vehSel = document.createElement('select');
    const vehOpts: Array<[MpVehiclePolicy, string]> = [
      ['bicycles_only', 'Bikes Only'],
      ['all', 'All Rides'],
      ['foot_only', 'On Foot'],
    ];
    for (const [val, lbl] of vehOpts) {
      const opt = document.createElement('option');
      opt.value = val;
      opt.textContent = lbl;
      vehSel.appendChild(opt);
    }
    vehSel.value = initialSnapshot.settings.vehiclePolicy;
    vehSel.addEventListener('change', () => {
      this.callbacks.onUpdateSettings({
        vehiclePolicy: vehSel.value as MpVehiclePolicy,
      });
    });
    this.vehicleSelect = vehSel;
    vehLabel.appendChild(vehSel);

    settingsGrid.append(durLabel, bobLabel, vehLabel);

    // Extra Police + Bots row
    const toolsRow = el('div', 'dnw-host-tools-row');
    this.extraPoliceBtn = el('button', 'dnw-btn dnw-btn--ghost dnw-btn--sm', 'Extra Police: OFF');
    this.extraPoliceBtn.type = 'button';
    this.extraPoliceBtn.addEventListener('click', () => {
      const curr = this.latestSnapshot?.settings.extraPolice ?? false;
      this.callbacks.onUpdateSettings({ extraPolice: !curr });
    });

    const addBotsBtn = el('button', 'dnw-btn dnw-btn--secondary dnw-btn--sm', '+5 Class Bots');
    addBotsBtn.type = 'button';
    addBotsBtn.dataset.testid = 'btn-host-add-bots';
    addBotsBtn.addEventListener('click', () => this.callbacks.onAddBots(5));

    const clearBotsBtn = el('button', 'dnw-btn dnw-btn--ghost dnw-btn--sm', 'Clear Bots');
    clearBotsBtn.type = 'button';
    clearBotsBtn.addEventListener('click', () => this.callbacks.onClearBots());

    toolsRow.append(this.extraPoliceBtn, addBotsBtn, clearBotsBtn);
    settingsCard.append(settingsGrid, toolsRow);

    // 3. Grand March Live Unity Progress (shown during Grand March)
    this.marchPanelEl = el('div', 'dnw-host-card dnw-host-march-card');
    this.marchPanelEl.hidden = true;

    // 4. Connected Class Roster & Scoreboard
    const rosterCard = el('div', 'dnw-host-card dnw-host-roster-card');
    rosterCard.appendChild(el('h3', 'dnw-host-card-title', 'Class Roster & Scores'));
    this.rosterListEl = el('div', 'dnw-host-roster-list');
    rosterCard.appendChild(this.rosterListEl);

    // 5. Live Event Feed
    const feedCard = el('div', 'dnw-host-card dnw-host-feed-card');
    feedCard.appendChild(el('h3', 'dnw-host-card-title', 'Live City Dispatch'));
    this.feedListEl = el('div', 'dnw-host-feed-list');
    feedCard.appendChild(this.feedListEl);

    sidebar.append(modeSection, settingsCard, this.marchPanelEl, rosterCard, feedCard);
    body.append(mapPane, sidebar);
    wrap.append(header, body);

    this.root.innerHTML = '';
    this.root.appendChild(wrap);
    this.updateSnapshot(initialSnapshot);
    this.renderMapFrame(0.016);
  }

  hide(): void {
    this.visible = false;
    this.view3D = false;
    this.spotlightId = null;
    this.smoothMarkers.clear();
    if (this.container && this.container.parentNode) {
      this.container.parentNode.removeChild(this.container);
    }
    this.container = null;
    this.mapCanvas = null;
    this.mapCtx = null;
  }

  updateSnapshot(snapshot: MpRoomSnapshot): void {
    this.latestSnapshot = snapshot;
    if (!this.visible) return;

    const now = performance.now();
    // Throttle heavy DOM sidebar sync to ~5Hz while map renders at 60fps
    if (now - this.lastUiSyncMs < 180 && snapshot.phase === 'active') {
      return;
    }
    this.lastUiSyncMs = now;

    if (this.roomCodeEl) this.roomCodeEl.textContent = snapshot.roomCode;
    if (this.modeBannerEl) this.modeBannerEl.textContent = MODE_LABELS[snapshot.mode].title;

    if (this.timerEl) {
      if (snapshot.phase === 'countdown') {
        this.timerEl.textContent = `STARTING IN ${Math.ceil(snapshot.countdownSec)}…`;
        this.timerEl.className = 'dnw-host-timer-pill is-countdown';
      } else if (snapshot.phase === 'active' && snapshot.mode !== 'free_roam') {
        this.timerEl.textContent = formatTimer(snapshot.remainingSec);
        this.timerEl.className =
          snapshot.remainingSec <= 15
            ? 'dnw-host-timer-pill is-urgent'
            : 'dnw-host-timer-pill is-active';
      } else if (snapshot.phase === 'finished') {
        this.timerEl.textContent = 'ROUND COMPLETE';
        this.timerEl.className = 'dnw-host-timer-pill is-finished';
      } else {
        this.timerEl.textContent = 'FREE-ROAM';
        this.timerEl.className = 'dnw-host-timer-pill';
      }
    }

    if (this.countsPillEl) {
      const total = snapshot.players.length;
      if (snapshot.mode === 'infection_tag') {
        const bobbies = snapshot.players.filter((p) => p.role === 'bobby').length;
        const camps = total - bobbies;
        this.countsPillEl.textContent = `🟣 ${camps} Campaigner${camps === 1 ? '' : 's'}  •  👮 ${bobbies} Bobb${bobbies === 1 ? 'y' : 'ies'}`;
      } else if (snapshot.mode === 'turf_war' && snapshot.turfWar) {
        const tw = snapshot.turfWar;
        this.countsPillEl.textContent = `🔴 Suffragists ${tw.suffragistDistricts}  vs  🟣 Suffragettes ${tw.suffragetteDistricts}`;
      } else if (snapshot.mode === 'stop_the_press' && snapshot.stopThePress) {
        const carrier = snapshot.stopThePress.carrierName;
        this.countsPillEl.textContent = carrier
          ? `📰 Carrier: ${carrier}  •  ${snapshot.stopThePress.snatches} Snatches`
          : `📰 Bag Unclaimed in Market Square!`;
      } else if (snapshot.mode === 'king_of_soapbox' && snapshot.soapbox) {
        const sb = snapshot.soapbox;
        this.countsPillEl.textContent = `📣 ${sb.stageTitle}  •  Moves in ${Math.ceil(sb.relocateInSec)}s`;
      } else if (snapshot.mode === 'bike_tricks' && snapshot.bikeTricks) {
        const bt = snapshot.bikeTricks;
        this.countsPillEl.textContent = bt.leaderName
          ? `🚲 Leader: ${bt.leaderName}`
          : '🚲 Safety Bicycle Display';
      } else if (snapshot.mode === 'hide_and_seek' && snapshot.hideAndSeek) {
        const hs = snapshot.hideAndSeek;
        this.countsPillEl.textContent = `🙈 ${hs.hidersLeft} hiding  •  ✓ ${hs.hidersFound} found  •  🔍 ${hs.seekerCount} seeking`;
      } else {
        this.countsPillEl.textContent = `${total} Pupil${total === 1 ? '' : 's'} in City`;
      }
    }

    for (const [mode, btn] of this.modeButtons.entries()) {
      btn.classList.toggle('is-active', snapshot.mode === mode);
    }

    if (this.endRoundBtn) {
      this.endRoundBtn.hidden = snapshot.mode === 'free_roam' || snapshot.phase === 'finished';
    }

    if (this.extraPoliceBtn) {
      const on = snapshot.settings.extraPolice;
      this.extraPoliceBtn.textContent = on ? 'Extra Police: ON 👮' : 'Extra Police: OFF';
      this.extraPoliceBtn.classList.toggle('dnw-btn--primary', on);
      this.extraPoliceBtn.classList.toggle('dnw-btn--ghost', !on);
    }

    if (this.durationSelect && document.activeElement !== this.durationSelect) {
      this.durationSelect.value = String(snapshot.settings.roundDurationSec);
    }
    if (this.bobbiesSelect && document.activeElement !== this.bobbiesSelect) {
      this.bobbiesSelect.value = String(snapshot.settings.startingBobbies);
    }
    if (this.vehicleSelect && document.activeElement !== this.vehicleSelect) {
      this.vehicleSelect.value = snapshot.settings.vehiclePolicy;
    }

    // Live Mode Status Card (Grand March / Turf War / Stop the Press / King of Soapbox)
    if (this.marchPanelEl) {
      if (snapshot.mode === 'grand_march' && snapshot.grandMarch) {
        const gm = snapshot.grandMarch;
        this.marchPanelEl.hidden = false;
        const pctChant = Math.round((gm.chantsCollected / Math.max(1, gm.chantsRequired)) * 100);
        this.marchPanelEl.innerHTML =
          `<h3 class="dnw-host-card-title">🚩 Checkpoint ${gm.checkpointIndex + 1}/${gm.totalCheckpoints}: ${gm.checkpointTitle}</h3>` +
          `<div class="dnw-host-march-stats">` +
          `<span>In Zone: <strong>${gm.playersInZone}/${gm.playersRequired}</strong></span>` +
          `<span>Class Chants: <strong>${gm.chantsCollected}/${gm.chantsRequired}</strong></span>` +
          `</div>` +
          `<div class="dnw-host-bar"><div class="dnw-host-bar-fill" style="width:${pctChant}%"></div></div>` +
          `<div class="dnw-host-march-meters">Support ${gm.classSupport}% • Press ${gm.classPress}%</div>`;
      } else if (snapshot.mode === 'turf_war' && snapshot.turfWar) {
        const tw = snapshot.turfWar;
        this.marchPanelEl.hidden = false;
        const totalScore = Math.max(1, tw.suffragistScore + tw.suffragetteScore);
        const redPct = Math.round((tw.suffragistScore / totalScore) * 100);
        this.marchPanelEl.innerHTML =
          `<h3 class="dnw-host-card-title">🔴 Suffragists vs. 🟣 Suffragettes</h3>` +
          `<div class="dnw-host-march-stats">` +
          `<span>🔴 <strong>${tw.suffragistDistricts} dist</strong> (${tw.suffragistScore})</span>` +
          `<span>🟣 <strong>${tw.suffragetteDistricts} dist</strong> (${tw.suffragetteScore})</span>` +
          `</div>` +
          `<div class="dnw-host-bar dnw-host-bar--turf"><div class="dnw-host-bar-fill--red" style="width:${redPct}%"></div></div>` +
          `<div class="dnw-host-march-meters">Chalk [C], Toss Flyers [G] & Chant [Space] to capture districts!</div>`;
      } else if (snapshot.mode === 'stop_the_press' && snapshot.stopThePress) {
        const stp = snapshot.stopThePress;
        this.marchPanelEl.hidden = false;
        this.marchPanelEl.innerHTML =
          `<h3 class="dnw-host-card-title">📰 Golden Extra Edition Bag</h3>` +
          `<div class="dnw-host-march-stats">` +
          `<span>Carrier: <strong>${stp.carrierName ?? 'Unclaimed!'}</strong></span>` +
          `<span>Snatches: <strong>${stp.snatches}</strong></span>` +
          `</div>` +
          `<div class="dnw-host-march-meters">Catch the glowing carrier to snatch the Extra Edition!</div>`;
      } else if (snapshot.mode === 'king_of_soapbox' && snapshot.soapbox) {
        const sb = snapshot.soapbox;
        this.marchPanelEl.hidden = false;
        const pctTime = Math.round((sb.relocateInSec / 30) * 100);
        this.marchPanelEl.innerHTML =
          `<h3 class="dnw-host-card-title">📣 Stage #${sb.stageNumber}: ${sb.stageTitle}</h3>` +
          `<div class="dnw-host-march-stats">` +
          `<span>On Stage: <strong>${sb.occupantsCount}</strong></span>` +
          `<span>Moves in: <strong>${Math.ceil(sb.relocateInSec)}s</strong></span>` +
          `</div>` +
          `<div class="dnw-host-bar"><div class="dnw-host-bar-fill" style="width:${pctTime}%"></div></div>` +
          `<div class="dnw-host-march-meters">${sb.policeConverging ? '👮 Constables converging on the Soapbox!' : `Leader: ${sb.leaderName ?? 'Nobody yet — rally inside!'}`}</div>`;
      } else if (snapshot.mode === 'bike_tricks' && snapshot.bikeTricks) {
        const bt = snapshot.bikeTricks;
        this.marchPanelEl.hidden = false;
        this.marchPanelEl.innerHTML =
          `<h3 class="dnw-host-card-title">🚲 Safety Bicycle Display</h3>` +
          `<div class="dnw-host-march-stats">` +
          `<span>Wheelies: <strong>${bt.wheelies}</strong></span>` +
          `<span>360s: <strong>${bt.spins}</strong></span>` +
          `<span>Stoppies: <strong>${bt.stoppies}</strong></span>` +
          `<span>Hops: <strong>${bt.hops}</strong></span>` +
          `</div>` +
          `<div class="dnw-host-march-meters">${bt.leaderName ? `Leader: ${bt.leaderName}` : 'Nobody has scored yet — ride and trick!'} • Shift wheelie, C 360, Q stoppie, E hop</div>`;
      } else if (snapshot.mode === 'hide_and_seek' && snapshot.hideAndSeek) {
        const hs = snapshot.hideAndSeek;
        const total = Math.max(1, hs.hiderScore + hs.seekerScore);
        const hiderPct = Math.round((hs.hiderScore / total) * 100);
        this.marchPanelEl.hidden = false;
        this.marchPanelEl.innerHTML =
          `<h3 class="dnw-host-card-title">🙈 Hide and Seek: The Secret Meeting</h3>` +
          `<div class="dnw-host-march-stats">` +
          `<span>Hiders: <strong>${hs.hiderScore} pts</strong></span>` +
          `<span>Seekers: <strong>${hs.seekerScore} pts</strong></span>` +
          `<span>Still hiding: <strong>${hs.hidersLeft}</strong></span>` +
          `</div>` +
          `<div class="dnw-host-bar"><div class="dnw-host-bar-fill" style="width:${hiderPct}%"></div></div>` +
          `<div class="dnw-host-march-meters">${hs.leaderName ? `Leader: ${hs.leaderName}` : 'Nobody has scored yet.'} • Hiders hold Shift still. Seekers win if everyone is found.</div>`;
      } else {
        this.marchPanelEl.hidden = true;
      }
    }

    // Roster
    if (this.rosterListEl) {
      this.rosterListEl.innerHTML = '';
      if (snapshot.players.length === 0) {
        this.rosterListEl.appendChild(
          el(
            'div',
            'dnw-host-empty',
            `Waiting for pupils to enter code ${snapshot.roomCode}… or click "+5 Class Bots" to try a demo!`,
          ),
        );
      } else {
        const sorted = [...snapshot.players].sort((a, b) => b.score - a.score);
        const carrierId = snapshot.mode === 'stop_the_press' ? snapshot.stopThePress?.carrierId : null;
        for (const p of sorted) {
          const isCarrier = carrierId === p.id;
          const row = el(
            'button',
            `dnw-host-roster-row ${this.spotlightId === p.id ? 'is-selected' : ''} ${p.role === 'bobby' ? 'is-bobby' : ''}`,
          );
          row.type = 'button';
          const icon =
            snapshot.mode === 'hide_and_seek' && p.role === 'bobby'
              ? '🔍'
              : snapshot.mode === 'hide_and_seek' && p.found
                ? '✓'
                : snapshot.mode === 'hide_and_seek' && p.hiding
                  ? '🙈'
                  : p.role === 'bobby'
                    ? '👮'
                    : isCarrier
                      ? '📰'
                      : p.team === 'suffragist'
                        ? '🔴'
                        : p.team === 'suffragette'
                          ? '🟣'
                          : '🟣';
          const badge = el('span', 'dnw-host-role-icon', icon);
          const nameSpan = el('span', 'dnw-host-roster-name', p.name);
          const statText =
            snapshot.mode === 'hide_and_seek' && p.role === 'bobby'
              ? `${p.tags} found • ${p.score}`
              : snapshot.mode === 'hide_and_seek' && p.found
                ? `Out • ${p.score}`
                : snapshot.mode === 'infection_tag' && p.role === 'bobby'
                  ? `${p.tags} tag${p.tags === 1 ? '' : 's'} • ${p.score}`
                  : `${p.score} pts`;
          const scoreSpan = el('span', 'dnw-host-roster-score', statText);
          row.append(badge, nameSpan, scoreSpan);
          row.addEventListener('click', () => {
            this.spotlightId = this.spotlightId === p.id ? null : p.id;
            this.callbacks.onFollowPlayer(this.spotlightId);
            this.syncSpectatorLabel();
          });
          this.rosterListEl.appendChild(row);
        }
      }
    }

    // Live Event Feed
    if (this.feedListEl) {
      this.feedListEl.innerHTML = '';
      for (const item of snapshot.feed.slice(0, 7)) {
        this.feedListEl.appendChild(
          el('div', `dnw-host-feed-item dnw-host-feed-item--${item.tone}`, item.text),
        );
      }
    }

    // End-of-Round Podium
    if (this.podiumOverlayEl) {
      if (snapshot.phase === 'finished' && snapshot.summary) {
        const sum = snapshot.summary;
        this.podiumOverlayEl.hidden = false;
        this.podiumOverlayEl.innerHTML = '';

        const ribbon = el('div', 'dnw-tricolour-bar');
        const tag = el('div', 'dnw-host-podium-tag', 'VOTES FOR WOMEN — SPECIAL CLASS EDITION');
        const h2 = el('h2', 'dnw-host-podium-headline', sum.headline);
        const sub = el('p', 'dnw-host-podium-sub', sum.subtitle);
        const list = el('ol', 'dnw-host-podium-list');
        sum.podium.forEach((entry, idx) => {
          const medal = idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : `${idx + 1}.`;
          const li = el('li', 'dnw-host-podium-item');
          li.append(
            el('span', 'dnw-host-podium-rank', medal),
            el('strong', 'dnw-host-podium-name', entry.name),
            el('span', 'dnw-host-podium-stat', entry.statLabel),
          );
          list.appendChild(li);
        });

        const btnRow = el('div', 'dnw-host-podium-actions');
        const replayBtn = el('button', 'dnw-btn dnw-btn--primary', 'Play Again');
        replayBtn.type = 'button';
        replayBtn.addEventListener('click', () => this.callbacks.onStartMode(sum.mode));
        const roamBtn = el('button', 'dnw-btn dnw-btn--secondary', 'Back to Free-Roam');
        roamBtn.type = 'button';
        roamBtn.addEventListener('click', () => this.callbacks.onStartMode('free_roam'));
        btnRow.append(replayBtn, roamBtn);

        this.podiumOverlayEl.append(ribbon, tag, h2, sub, list, btnRow);
      } else {
        this.podiumOverlayEl.hidden = true;
      }
    }

    this.syncSpectatorLabel();
  }

  /**
   * Renders the full-city 2D whiteboard map smoothly every animation frame.
   */
  renderMapFrame(dt: number): void {
    if (!this.visible || this.view3D || !this.mapCanvas || !this.mapCtx || !this.latestSnapshot) {
      return;
    }

    this.pulseTime += Math.min(dt, 0.05);
    const snap = this.latestSnapshot;
    const canvas = this.mapCanvas;
    const ctx = this.mapCtx;

    // Fit crisp square inside map pane
    const rect = canvas.getBoundingClientRect();
    const cssW = Math.max(240, Math.round(rect.width));
    const cssH = Math.max(240, Math.round(rect.height));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const backW = Math.round(cssW * dpr);
    const backH = Math.round(cssH * dpr);
    if (canvas.width !== backW || canvas.height !== backH) {
      canvas.width = backW;
      canvas.height = backH;
    }

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);

    // Subtle Edwardian table frame background
    ctx.fillStyle = '#241e29';
    ctx.fillRect(0, 0, cssW, cssH);

    const pad = 16;
    const mapSize = Math.max(180, Math.min(cssW - pad * 2, cssH - pad * 2));
    const ox = Math.round((cssW - mapSize) * 0.5);
    const oy = Math.round((cssH - mapSize) * 0.5);
    const worldToScreenX = (wx: number) => ox + ((wx + WORLD_HALF_SIZE) / (WORLD_HALF_SIZE * 2)) * mapSize;
    const worldToScreenY = (wz: number) => oy + ((wz + WORLD_HALF_SIZE) / (WORLD_HALF_SIZE * 2)) * mapSize;
    const meterScale = mapSize / (WORLD_HALF_SIZE * 2);

    // 1. Draw cached 6-district Edwardian city base
    if (this.staticMapCache) {
      ctx.drawImage(this.staticMapCache, ox, oy, mapSize, mapSize);
    }

    // Crisp ink border around map
    ctx.strokeStyle = '#d99b26';
    ctx.lineWidth = 3;
    ctx.strokeRect(ox, oy, mapSize, mapSize);

    // 1b. Turf War live district territory tint (Red = Suffragists, Purple = Suffragettes)
    if (snap.mode === 'turf_war' && snap.turfWar) {
      for (const d of this.layout.districts) {
        const val = snap.turfWar.districtControl[d.id] ?? 0;
        if (Math.abs(val) < 3) continue;
        const alpha = Math.min(0.46, (Math.abs(val) / 100) * 0.46);
        ctx.fillStyle =
          val < 0 ? `rgba(198, 40, 40, ${alpha.toFixed(3)})` : `rgba(126, 34, 184, ${alpha.toFixed(3)})`;
        const rx = worldToScreenX(d.minX);
        const ry = worldToScreenY(d.minZ);
        const rw = worldToScreenX(d.maxX) - rx;
        const rh = worldToScreenY(d.maxZ) - ry;
        ctx.fillRect(rx, ry, rw, rh);
        if (Math.abs(val) >= 50) {
          ctx.strokeStyle = val < 0 ? '#ef5350' : '#ba68c8';
          ctx.lineWidth = 3;
          ctx.strokeRect(rx + 2, ry + 2, rw - 4, rh - 4);
        }
      }
    }

    // 2. District Labels (tucked neatly near top-left of each district so central landmarks stay clear)
    ctx.font = `bold ${Math.max(10, Math.round(mapSize * 0.017))}px Georgia, serif`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    for (const d of this.layout.districts) {
      const lx = worldToScreenX(d.minX) + 8;
      const ly = worldToScreenY(d.minZ) + 14;
      const distScore = snap.districtScores[d.id] ?? 0;
      let title = d.shortName;
      if (snap.mode === 'district_blitz' && distScore > 0) {
        title = `${d.shortName} (${distScore})`;
      } else if (snap.mode === 'turf_war' && snap.turfWar) {
        const val = Math.round(snap.turfWar.districtControl[d.id] ?? 0);
        if (val <= -50) title = `🔴 ${d.shortName} (${Math.abs(val)}%)`;
        else if (val >= 50) title = `🟣 ${d.shortName} (${val}%)`;
        else if (val !== 0) title = `${d.shortName} (${val < 0 ? '🔴' : '🟣'}${Math.abs(val)}%)`;
      }
      ctx.fillStyle = 'rgba(20, 16, 25, 0.62)';
      const tw = ctx.measureText(title).width + 12;
      ctx.beginPath();
      ctx.roundRect(lx, ly - 10, tw, 20, 5);
      ctx.fill();
      ctx.fillStyle = '#faf8f2';
      ctx.fillText(title, lx + 6, ly);
    }
    ctx.textAlign = 'center';

    // 3. Mode-specific overlays: Grand March route & checkpoint
    if (snap.mode === 'grand_march') {
      ctx.save();
      ctx.beginPath();
      GRAND_MARCH_CHECKPOINTS.forEach((cp, idx) => {
        const sx = worldToScreenX(cp.pos.x);
        const sy = worldToScreenY(cp.pos.z);
        if (idx === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      });
      ctx.strokeStyle = 'rgba(230, 168, 35, 0.85)';
      ctx.lineWidth = 4;
      ctx.setLineDash([10, 7]);
      ctx.stroke();
      ctx.setLineDash([]);

      // Draw all 5 numbered nodes
      const activeIdx = snap.grandMarch?.checkpointIndex ?? 0;
      GRAND_MARCH_CHECKPOINTS.forEach((cp, idx) => {
        const sx = worldToScreenX(cp.pos.x);
        const sy = worldToScreenY(cp.pos.z);
        const isCurrent = idx === activeIdx && !snap.grandMarch?.completed;
        const isDone = idx < activeIdx || Boolean(snap.grandMarch?.completed);

        if (isCurrent) {
          const r = cp.radius * meterScale;
          const pulse = 1 + 0.14 * Math.sin(this.pulseTime * 4.5);
          ctx.fillStyle = 'rgba(230, 168, 35, 0.24)';
          ctx.strokeStyle = '#e6a823';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(sx, sy, r * pulse, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }

        ctx.fillStyle = isDone ? '#1b7a43' : isCurrent ? '#e6a823' : '#453c4d';
        ctx.strokeStyle = '#faf8f2';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(sx, sy, 11, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#faf8f2';
        ctx.font = 'bold 12px "Segoe UI", Arial, sans-serif';
        ctx.fillText(isDone ? '✓' : String(idx + 1), sx, sy + 0.5);
      });
      ctx.restore();
    }

    // 4. District Rally Blitz glowing beacons
    if (snap.mode === 'district_blitz') {
      const pulse = 0.85 + 0.25 * Math.sin(this.pulseTime * 5);
      for (const node of snap.blitzNodes) {
        const sx = worldToScreenX(node.x);
        const sy = worldToScreenY(node.z);
        const color = node.action === 'chant' ? '#8e24aa' : '#1b7a43';
        ctx.fillStyle = node.action === 'chant' ? 'rgba(142, 36, 170, 0.25)' : 'rgba(27, 122, 67, 0.25)';
        ctx.strokeStyle = color;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(sx, sy, 16 * pulse, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(sx, sy, 6, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 4b. Stop the Press! Golden Dispatch Bag starburst
    if (snap.mode === 'stop_the_press' && snap.stopThePress) {
      const stp = snap.stopThePress;
      const sx = worldToScreenX(stp.x);
      const sy = worldToScreenY(stp.z);
      const pulse = 1 + 0.22 * Math.sin(this.pulseTime * 6);
      ctx.fillStyle = 'rgba(255, 213, 79, 0.34)';
      ctx.strokeStyle = '#ffca28';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(sx, sy, 22 * pulse, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      if (!stp.carrierId) {
        ctx.fillStyle = '#141019';
        ctx.font = 'bold 12px "Segoe UI", Arial, sans-serif';
        ctx.fillText('📰 PRESS BAG', sx, sy - 24);
      }
    }

    // 4c. King of the Soapbox moving stage circle
    if (snap.mode === 'king_of_soapbox' && snap.soapbox) {
      const sb = snap.soapbox;
      const sx = worldToScreenX(sb.x);
      const sy = worldToScreenY(sb.z);
      const r = sb.radius * meterScale;
      const pulse = 1 + 0.1 * Math.sin(this.pulseTime * (sb.policeConverging ? 8 : 4));
      ctx.fillStyle = sb.policeConverging
        ? 'rgba(229, 57, 53, 0.26)'
        : 'rgba(230, 168, 35, 0.28)';
      ctx.strokeStyle = sb.policeConverging ? '#ef5350' : '#e6a823';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(sx, sy, r * pulse, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      const tagText = sb.policeConverging
        ? `👮 SOAPBOX (${Math.ceil(sb.relocateInSec)}s)`
        : `📣 SOAPBOX (${Math.ceil(sb.relocateInSec)}s)`;
      ctx.font = 'bold 11px "Segoe UI", Arial, sans-serif';
      const tw = ctx.measureText(tagText).width + 12;
      ctx.fillStyle = sb.policeConverging ? 'rgba(183, 28, 28, 0.9)' : 'rgba(20, 16, 25, 0.85)';
      ctx.beginPath();
      ctx.roundRect(sx - tw * 0.5, sy - r - 20, tw, 18, 5);
      ctx.fill();
      ctx.fillStyle = '#faf8f2';
      ctx.fillText(tagText, sx, sy - r - 11);
    }

    // 5. Smoothly interpolate and draw every pupil on the board
    const activeIds = new Set<string>();
    const lerp = Math.min(1, Math.max(0.05, dt * 10));
    const placedLabels: Array<{ x: number; y: number; w: number }> = [];
    const pressCarrierId = snap.mode === 'stop_the_press' ? snap.stopThePress?.carrierId : null;

    for (const p of snap.players) {
      activeIds.add(p.id);
      let sm = this.smoothMarkers.get(p.id);
      if (!sm) {
        sm = { x: p.x, z: p.z, heading: p.heading };
        this.smoothMarkers.set(p.id, sm);
      } else {
        if (Math.hypot(p.x - sm.x, p.z - sm.z) > 45) {
          sm.x = p.x;
          sm.z = p.z;
        } else {
          sm.x += (p.x - sm.x) * lerp;
          sm.z += (p.z - sm.z) * lerp;
        }
        sm.heading = p.heading;
      }

      const sx = worldToScreenX(sm.x);
      const sy = worldToScreenY(sm.z);
      const hideMode = snap.mode === 'hide_and_seek';
      const isBobby = p.role === 'bobby' && !hideMode;
      const isSeeker = hideMode && p.role === 'bobby';
      const isTucked = hideMode && p.hiding && !p.found;
      const isFound = hideMode && Boolean(p.found);
      const isCarrier = pressCarrierId === p.id;
      const isSpotlight = this.spotlightId === p.id;

      // Chant shockwave pulse
      if (p.chantText) {
        const ringR = 14 + ((this.pulseTime * 36) % 24);
        ctx.strokeStyle = isBobby ? 'rgba(229, 57, 53, 0.7)' : 'rgba(230, 168, 35, 0.85)';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(sx, sy, ringR, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Spotlight halo
      if (isSpotlight) {
        ctx.strokeStyle = '#ffeb3b';
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.arc(sx, sy, 15, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Flashing Bobby alert halo (Infection Tag). Seekers get a steady gold ring instead.
      if (isBobby) {
        const flash = Math.sin(this.pulseTime * 9) > 0;
        ctx.fillStyle = flash ? 'rgba(229, 57, 53, 0.32)' : 'rgba(25, 118, 210, 0.32)';
        ctx.beginPath();
        ctx.arc(sx, sy, 13, 0, Math.PI * 2);
        ctx.fill();
      } else if (isSeeker) {
        ctx.strokeStyle = '#e6a823';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(sx, sy, 13, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Main dot
      const dotColor = isBobby
        ? '#10244a'
        : isSeeker
          ? '#1b7a43'
          : isFound
            ? '#9e9e9e'
            : isTucked
              ? '#6a1b9a'
              : isCarrier
                ? '#ffb300'
                : p.team === 'suffragist'
                  ? '#c62828'
                  : p.team === 'suffragette'
                    ? '#7e22b8'
                    : (SASH_HEX[p.sashColor] ?? '#7e22b8');
      ctx.fillStyle = dotColor;
      ctx.strokeStyle = isBobby ? '#ff5252' : isSeeker ? '#e6a823' : isCarrier ? '#fff59d' : '#faf8f2';
      ctx.lineWidth = isCarrier ? 3.2 : 2.5;
      ctx.beginPath();
      ctx.arc(sx, sy, isBobby || isCarrier || isSeeker ? 9.5 : isTucked ? 6.5 : 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Heading nose tick
      const nx = sx + Math.sin(sm.heading) * 11;
      const ny = sy + Math.cos(sm.heading) * 11;
      ctx.strokeStyle = '#faf8f2';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(nx, ny);
      ctx.stroke();

      // High-contrast name tag pill (nudged cleanly if overlapping another clustered pupil)
      const displayName = isBobby
        ? `👮 ${p.name}`
        : isSeeker
          ? `🔍 ${p.name}`
          : isFound
            ? `✓ ${p.name}`
            : isTucked
              ? `🙈 ${p.name}`
              : isCarrier
                ? `📰 ${p.name}`
                : p.team === 'suffragist'
                  ? `🔴 ${p.name}`
                  : p.team === 'suffragette'
                    ? `🟣 ${p.name}`
                    : p.name;
      ctx.font = 'bold 11px "Segoe UI", Arial, sans-serif';
      const labelW = ctx.measureText(displayName).width + 10;
      let ly = sy + 16;
      for (let attempt = 0; attempt < 6; attempt += 1) {
        const collides = placedLabels.some(
          (pl) => Math.abs(pl.x - sx) < (pl.w + labelW) * 0.48 && Math.abs(pl.y - ly) < 17,
        );
        if (!collides) break;
        ly = attempt % 2 === 0 ? ly + 17 : sy - 17 - Math.floor(attempt / 2) * 17;
      }
      placedLabels.push({ x: sx, y: ly, w: labelW });

      ctx.fillStyle = isBobby
        ? 'rgba(16, 36, 74, 0.92)'
        : isSeeker
          ? 'rgba(14, 74, 42, 0.92)'
          : isFound
            ? 'rgba(70, 64, 72, 0.9)'
            : isCarrier
              ? 'rgba(148, 92, 6, 0.95)'
              : 'rgba(20, 16, 25, 0.86)';
      ctx.beginPath();
      ctx.roundRect(sx - labelW * 0.5, ly - 7, labelW, 16, 5);
      ctx.fill();
      ctx.fillStyle = '#faf8f2';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(displayName, sx, ly + 1);
    }

    for (const id of this.smoothMarkers.keys()) {
      if (!activeIds.has(id)) this.smoothMarkers.delete(id);
    }

    ctx.restore();
  }

  private syncViewMode(): void {
    if (!this.container || !this.mapPaneEl || !this.mapCanvas || !this.view3DBtn) return;
    this.container.classList.toggle('is-3d-spectator', this.view3D);
    this.mapCanvas.hidden = this.view3D;
    if (this.spectatorBarEl) this.spectatorBarEl.hidden = !this.view3D;
    this.view3DBtn.textContent = this.view3D ? '2D Overview Map' : '3D City View';
    // Default into Action Cam when entering 3D View if nothing specific is selected
    if (this.view3D && this.spotlightId === null) {
      this.spotlightId = '__action__';
      this.callbacks.onFollowPlayer('__action__');
    }
    this.syncSpectatorLabel();
  }

  private syncSpectatorLabel(): void {
    if (!this.spectatorLabelEl) return;
    if (this.spotlightId === '__action__') {
      this.spectatorLabelEl.textContent = '🎯 3D Action Cam (Auto)';
      return;
    }
    if (!this.spotlightId || !this.latestSnapshot) {
      this.spectatorLabelEl.textContent = '🏙 3D City Overview';
      return;
    }
    const target = this.latestSnapshot.players.find((p) => p.id === this.spotlightId);
    const seekerLabel =
      this.latestSnapshot?.mode === 'hide_and_seek' && target?.role === 'bobby';
    this.spectatorLabelEl.textContent = target
      ? `Following: ${seekerLabel ? '🔍 ' : target.role === 'bobby' ? '👮 ' : ''}${target.name}`
      : '🏙 3D City Overview';
  }

  private cycleSpotlight(dir: -1 | 1): void {
    const players = this.latestSnapshot?.players ?? [];
    if (players.length === 0) {
      this.spotlightId = null;
      this.callbacks.onFollowPlayer(null);
      this.syncSpectatorLabel();
      return;
    }
    const currIdx = this.spotlightId
      ? players.findIndex((p) => p.id === this.spotlightId)
      : -1;
    const nextIdx =
      currIdx < 0
        ? 0
        : (currIdx + dir + players.length) % players.length;
    this.spotlightId = players[nextIdx].id;
    this.callbacks.onFollowPlayer(this.spotlightId);
    this.syncSpectatorLabel();
  }

  private handleMapClick(evt: MouseEvent): void {
    if (!this.mapCanvas || !this.latestSnapshot) return;
    const rect = this.mapCanvas.getBoundingClientRect();
    const mx = evt.clientX - rect.left;
    const my = evt.clientY - rect.top;
    const pad = 16;
    const mapSize = Math.max(180, Math.min(rect.width - pad * 2, rect.height - pad * 2));
    const ox = (rect.width - mapSize) * 0.5;
    const oy = (rect.height - mapSize) * 0.5;

    let closest: MpPlayerState | null = null;
    let bestDist = 26;

    for (const p of this.latestSnapshot.players) {
      const sm = this.smoothMarkers.get(p.id) ?? p;
      const sx = ox + ((sm.x + WORLD_HALF_SIZE) / (WORLD_HALF_SIZE * 2)) * mapSize;
      const sy = oy + ((sm.z + WORLD_HALF_SIZE) / (WORLD_HALF_SIZE * 2)) * mapSize;
      const d = Math.hypot(mx - sx, my - sy);
      if (d < bestDist) {
        bestDist = d;
        closest = p;
      }
    }

    this.spotlightId = closest ? closest.id : null;
    this.callbacks.onFollowPlayer(this.spotlightId);
    this.syncSpectatorLabel();
  }

  private buildStaticMapCache(): HTMLCanvasElement | null {
    if (typeof document === 'undefined') return null;
    const size = 900;
    const off = document.createElement('canvas');
    off.width = size;
    off.height = size;
    const ctx = off.getContext('2d');
    if (!ctx) return null;

    const scale = size / (WORLD_HALF_SIZE * 2);
    ctx.save();
    ctx.scale(scale, scale);
    ctx.translate(WORLD_HALF_SIZE, WORLD_HALF_SIZE);

    // Parchment base
    ctx.fillStyle = '#ddd0b3';
    ctx.fillRect(-WORLD_HALF_SIZE, -WORLD_HALF_SIZE, WORLD_HALF_SIZE * 2, WORLD_HALF_SIZE * 2);

    // 6 Districts
    for (const d of this.layout.districts) {
      ctx.fillStyle = d.mapColor;
      ctx.globalAlpha = 0.28;
      ctx.fillRect(d.minX, d.minZ, d.maxX - d.minX, d.maxZ - d.minZ);
    }
    ctx.globalAlpha = 1;

    // District dividers
    ctx.strokeStyle = 'rgba(20, 16, 25, 0.25)';
    ctx.lineWidth = 2;
    for (const d of this.layout.districts) {
      ctx.strokeRect(d.minX, d.minZ, d.maxX - d.minX, d.maxZ - d.minZ);
    }

    // Roads & Alleys
    for (const road of this.layout.roads) {
      ctx.fillStyle = road.isAlley ? '#7b746d' : '#4a4648';
      if (road.axis === 'x') {
        ctx.fillRect(road.from, road.center - road.width * 0.5, road.to - road.from, road.width);
      } else {
        ctx.fillRect(road.center - road.width * 0.5, road.from, road.width, road.to - road.from);
      }
    }

    // Tram Loop
    if (this.layout.tramLoopPoints.length > 2) {
      ctx.beginPath();
      const pts = this.layout.tramLoopPoints;
      ctx.moveTo(pts[0].x, pts[0].z);
      for (let i = 1; i < pts.length; i += 1) {
        ctx.lineTo(pts[i].x, pts[i].z);
      }
      ctx.closePath();
      ctx.strokeStyle = '#d99b26';
      ctx.lineWidth = 2.5;
      ctx.setLineDash([7, 5]);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Buildings & Landmarks
    for (const b of this.layout.buildings) {
      const bw = b.maxX - b.minX;
      const bz = b.maxZ - b.minZ;
      if (b.style === 'landmark') {
        ctx.fillStyle = '#c89b44';
        ctx.fillRect(b.minX, b.minZ, bw, bz);
        ctx.strokeStyle = '#141019';
        ctx.lineWidth = 2;
        ctx.strokeRect(b.minX, b.minZ, bw, bz);
      } else if (b.style === 'red_brick') {
        ctx.fillStyle = '#9c5a4c';
        ctx.fillRect(b.minX, b.minZ, bw, bz);
      } else if (b.style === 'shopfront') {
        ctx.fillStyle = '#8b7968';
        ctx.fillRect(b.minX, b.minZ, bw, bz);
      } else {
        ctx.fillStyle = '#a5957e';
        ctx.fillRect(b.minX, b.minZ, bw, bz);
      }
    }

    // Safe Houses
    for (const sh of this.layout.safeHouses) {
      ctx.fillStyle = '#1b7a43';
      ctx.strokeStyle = '#faf8f2';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(sh.entryPos.x, sh.entryPos.z, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    ctx.restore();
    return off;
  }
}
