import type { PlayerCustomization } from '../types/game';
import {
  generateRoomCode,
  normalizeRoomCode,
  sanitizePlayerName,
} from './protocol';
import {
  getDefaultServerUrl,
  getSavedHostPassword,
  getSavedServerUrl,
  saveHostPassword,
  saveServerUrl,
  type MpConnectOptions,
  type MpTransportKind,
} from './client';

export interface LobbyModalCallbacks {
  onConnect(options: MpConnectOptions): void;
  onClose(): void;
}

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

/**
 * Classroom Multiplayer Lobby Modal:
 * - Left panel: Pupil Join via 4-letter Room Code
 * - Right panel: Teacher Host Whiteboard Mode
 * - Bottom bar: Live Server URL / Local Multi-Tab Practice switch
 */
export class MultiplayerLobbyModal {
  private readonly root: HTMLElement;
  private readonly callbacks: LobbyModalCallbacks;
  private statusEl: HTMLElement | null = null;

  constructor(root: HTMLElement, callbacks: LobbyModalCallbacks) {
    this.root = root;
    this.callbacks = callbacks;
  }

  show(params: {
    pupilName: string;
    customization: PlayerCustomization;
    prefillRoomCode?: string;
    errorMessage?: string;
  }): void {
    const savedUrl = getSavedServerUrl();
    let transport: MpTransportKind = savedUrl ? 'ws' : 'local';
    const hostSuggestedCode = generateRoomCode(4);

    const backdrop = el('div', 'dnw-modal-backdrop');
    const modal = el('section', 'dnw-modal dnw-mp-lobby');
    modal.dataset.testid = 'mp-lobby-modal';
    modal.setAttribute('aria-label', 'Classroom Multiplayer Lobby');

    // Header
    const ribbon = el('div', 'dnw-tricolour-bar');
    const header = el('div', 'dnw-mp-lobby-header');
    const titleWrap = el('div');
    titleWrap.append(
      el('h2', 'dnw-modal-title', 'Classroom Multiplayer'),
      el(
        'p',
        'dnw-mp-lobby-sub',
        'Join your class in 1909 Edinburgh & London — Infection Tag, Live Class Grand March & District Rally Blitz!',
      ),
    );
    const closeBtn = el('button', 'dnw-btn dnw-btn--ghost dnw-btn--sm', '✕ Back');
    closeBtn.type = 'button';
    closeBtn.dataset.testid = 'btn-mp-close';
    closeBtn.addEventListener('click', () => this.callbacks.onClose());
    header.append(titleWrap, closeBtn);

    // Status / Error banner
    const statusBanner = el('div', 'dnw-mp-status', params.errorMessage ?? '');
    statusBanner.hidden = !params.errorMessage;
    this.statusEl = statusBanner;

    // Two-column layout: Pupil Join | Teacher Host
    const cols = el('div', 'dnw-mp-lobby-cols');

    // --- LEFT: PUPIL JOIN CARD ---
    const joinCard = el('div', 'dnw-mp-card dnw-mp-card--join');
    joinCard.append(
      el('div', 'dnw-mp-card-tag', 'FOR PUPILS'),
      el('h3', 'dnw-section-heading', 'Join Class City'),
      el(
        'p',
        'dnw-mp-card-desc',
        'Type your first name and the 4-letter Room Code shown on the whiteboard.',
      ),
    );

    const nameField = el('label', 'dnw-mp-field');
    nameField.appendChild(el('span', undefined, 'Your First Name'));
    const nameInput = document.createElement('input');
    nameInput.type = 'text';
    nameInput.className = 'dnw-name-input';
    nameInput.maxLength = 16;
    nameInput.placeholder = 'e.g. Ava';
    nameInput.value = params.pupilName;
    nameInput.dataset.testid = 'mp-input-name';
    nameField.appendChild(nameInput);

    const codeField = el('label', 'dnw-mp-field');
    codeField.appendChild(el('span', undefined, 'Room Code'));
    const codeInput = document.createElement('input');
    codeInput.type = 'text';
    codeInput.className = 'dnw-name-input dnw-mp-code-input';
    codeInput.maxLength = 6;
    codeInput.placeholder = 'e.g. VOTE';
    codeInput.value = normalizeRoomCode(params.prefillRoomCode ?? '');
    codeInput.dataset.testid = 'mp-input-code';
    codeInput.addEventListener('input', () => {
      codeInput.value = normalizeRoomCode(codeInput.value);
    });
    codeField.appendChild(codeInput);

    const joinBtn = el('button', 'dnw-btn dnw-btn--primary dnw-btn--lg', 'Join Class Room');
    joinBtn.type = 'button';
    joinBtn.dataset.testid = 'btn-mp-join';

    joinCard.append(nameField, codeField, joinBtn);

    // --- RIGHT: TEACHER HOST WHITEBOARD CARD ---
    const hostCard = el('div', 'dnw-mp-card dnw-mp-card--host');
    hostCard.append(
      el('div', 'dnw-mp-card-tag dnw-mp-card-tag--gold', 'FOR THE WHITEBOARD'),
      el('h3', 'dnw-section-heading', 'Host Whiteboard Mode'),
      el(
        'p',
        'dnw-mp-card-desc',
        'Opens the full-city overview map, live roster, and 1-click mini-game controls (Infection Tag, Grand March & Blitz) for your classroom board.',
      ),
    );

    const hostCodeField = el('label', 'dnw-mp-field');
    hostCodeField.appendChild(el('span', undefined, 'Room Code for Your Class'));
    const hostCodeRow = el('div', 'dnw-mp-host-code-row');
    const hostCodeInput = document.createElement('input');
    hostCodeInput.type = 'text';
    hostCodeInput.className = 'dnw-name-input dnw-mp-code-input';
    hostCodeInput.maxLength = 6;
    hostCodeInput.value = normalizeRoomCode(params.prefillRoomCode || hostSuggestedCode);
    hostCodeInput.dataset.testid = 'mp-host-code-input';
    hostCodeInput.addEventListener('input', () => {
      hostCodeInput.value = normalizeRoomCode(hostCodeInput.value);
    });

    const regenBtn = el('button', 'dnw-btn dnw-btn--ghost dnw-btn--sm', '🎲 New');
    regenBtn.type = 'button';
    regenBtn.addEventListener('click', () => {
      hostCodeInput.value = generateRoomCode(4);
    });
    hostCodeRow.append(hostCodeInput, regenBtn);
    hostCodeField.appendChild(hostCodeRow);

    const hostBtn = el(
      'button',
      'dnw-btn dnw-btn--secondary dnw-btn--lg',
      '🗺 Open Host Whiteboard',
    );
    hostBtn.type = 'button';
    hostBtn.dataset.testid = 'btn-mp-host';

    // Live server only: pupils cannot open a class game without the teacher password.
    const hostPasswordField = el('label', 'dnw-mp-field');
    hostPasswordField.appendChild(el('span', undefined, 'Teacher Password'));
    const hostPasswordInput = document.createElement('input');
    hostPasswordInput.type = 'password';
    hostPasswordInput.className = 'dnw-name-input';
    hostPasswordInput.autocomplete = 'current-password';
    hostPasswordInput.placeholder = 'Only the teacher can host';
    hostPasswordInput.value = getSavedHostPassword();
    hostPasswordInput.dataset.testid = 'mp-host-password';
    hostPasswordField.appendChild(hostPasswordInput);

    hostCard.append(hostCodeField, hostPasswordField, hostBtn);
    cols.append(joinCard, hostCard);

    // --- CONNECTION FOOTER (Live WebSocket Server vs Local Multi-Tab / Practice Bots) ---
    const connBox = el('div', 'dnw-mp-conn-box');
    const connToggleRow = el('div', 'dnw-mp-conn-tabs');

    const wsTab = el('button', 'dnw-mp-conn-tab', '🌐 Live Classroom Server (All Chromebooks)');
    wsTab.type = 'button';
    wsTab.dataset.testid = 'mp-tab-ws';

    const localTab = el(
      'button',
      'dnw-mp-conn-tab',
      '💻 Local Practice & Multi-Tab (No Server Needed)',
    );
    localTab.type = 'button';
    localTab.dataset.testid = 'mp-tab-local';

    connToggleRow.append(wsTab, localTab);

    const serverRow = el('div', 'dnw-mp-server-row');
    const serverInput = document.createElement('input');
    serverInput.type = 'text';
    serverInput.className = 'dnw-name-input dnw-mp-server-input';
    serverInput.placeholder = getDefaultServerUrl() || 'wss://your-relay.example/ws';
    serverInput.value = savedUrl;
    serverInput.dataset.testid = 'mp-server-url';
    serverInput.addEventListener('change', () => saveServerUrl(serverInput.value));

    const serverHint = el(
      'p',
      'dnw-mp-server-hint',
      getDefaultServerUrl()
        ? 'Live Class Server is built in: pupils just enter the Room Code. Only change this address if you run your own relay.'
        : 'No live server is set for this copy of the game. Open it from deeds.mrwilliams.co.uk, or use Local Practice mode to try Host Whiteboard + Bots right now!',
    );
    serverRow.append(serverInput, serverHint);

    const syncTransportUi = () => {
      wsTab.classList.toggle('is-active', transport === 'ws');
      localTab.classList.toggle('is-active', transport === 'local');
      serverRow.hidden = transport !== 'ws';
      hostPasswordField.hidden = transport !== 'ws';
    };
    wsTab.addEventListener('click', () => {
      transport = 'ws';
      syncTransportUi();
    });
    localTab.addEventListener('click', () => {
      transport = 'local';
      syncTransportUi();
    });
    syncTransportUi();

    connBox.append(connToggleRow, serverRow);

    // Wire Join & Host buttons
    joinBtn.addEventListener('click', () => {
      const code = normalizeRoomCode(codeInput.value);
      if (code.length < 3) {
        this.showStatus('Enter the 4-letter Room Code shown on the whiteboard.');
        codeInput.focus();
        return;
      }
      if (transport === 'ws') {
        saveServerUrl(serverInput.value);
      }
      this.showStatus(`Connecting to room ${code}…`);
      this.callbacks.onConnect({
        transport,
        serverUrl: serverInput.value.trim(),
        roomCode: code,
        name: sanitizePlayerName(nameInput.value, 'Campaigner'),
        isHost: false,
        outfitStyle: params.customization.outfitStyle,
        sashColor: params.customization.sashColor,
      });
    });

    hostBtn.addEventListener('click', () => {
      const code = normalizeRoomCode(hostCodeInput.value) || generateRoomCode(4);
      hostCodeInput.value = code;
      const hostPassword = hostPasswordInput.value;
      if (transport === 'ws') {
        if (!hostPassword) {
          this.showStatus('Enter the teacher password to host a live class game.');
          hostPasswordInput.focus();
          return;
        }
        saveServerUrl(serverInput.value);
        saveHostPassword(hostPassword);
      }
      this.showStatus(`Opening Host Whiteboard for room ${code}…`);
      this.callbacks.onConnect({
        transport,
        serverUrl: serverInput.value.trim(),
        roomCode: code,
        name: 'Teacher Host',
        isHost: true,
        hostPassword: transport === 'ws' ? hostPassword : undefined,
        outfitStyle: params.customization.outfitStyle,
        sashColor: params.customization.sashColor,
      });
    });

    modal.append(ribbon, header, statusBanner, cols, connBox);
    backdrop.appendChild(modal);
    this.root.innerHTML = '';
    this.root.appendChild(backdrop);
  }

  showStatus(message: string): void {
    if (!this.statusEl) return;
    this.statusEl.textContent = message;
    this.statusEl.hidden = !message;
  }
}
