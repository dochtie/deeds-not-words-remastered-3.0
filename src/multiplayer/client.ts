import type {
  DistrictId,
  OutfitStyle,
  SashColor,
  VehicleKind,
} from '../types/game';
import {
  normalizeRoomCode,
  type ClientMessage,
  type MpBikeTrick,
  type MpGameMode,
  type MpRoomSettings,
  type MpRoomSnapshot,
  type ServerMessage,
} from './protocol';
import { ClassroomRoomEngine } from './roomEngine';

export type MpTransportKind = 'ws' | 'local';

export interface MpConnectOptions {
  transport: MpTransportKind;
  serverUrl?: string;
  roomCode: string;
  name: string;
  isHost: boolean;
  /** Teacher password, sent only when hosting on the live server. */
  hostPassword?: string;
  outfitStyle: OutfitStyle;
  sashColor: SashColor;
}

export interface MpClientCallbacks {
  onConnected(info: {
    playerId: string;
    isHost: boolean;
    roomCode: string;
    transport: MpTransportKind;
    snapshot: MpRoomSnapshot;
  }): void;
  onSnapshot(snapshot: MpRoomSnapshot): void;
  onTeleport(pos: { x: number; z: number; heading: number; reason: string }): void;
  onSfx(sfx: 'whistle' | 'crowd_cheer' | 'mission_complete' | 'chant' | 'banner_unfurl'): void;
  onToast(text: string, tone: 'info' | 'support' | 'press' | 'alert'): void;
  onError(message: string): void;
  onDisconnected(reason: string): void;
}

const SERVER_URL_STORAGE_KEY = 'dnw_mp_server_url';
const HOST_PASSWORD_STORAGE_KEY = 'dnw_mp_host_password';

/** The teacher password remembered on this device (the teacher's own computer). */
export function getSavedHostPassword(): string {
  try {
    return typeof localStorage !== 'undefined'
      ? (localStorage.getItem(HOST_PASSWORD_STORAGE_KEY) ?? '')
      : '';
  } catch {
    return '';
  }
}

export function saveHostPassword(password: string): void {
  try {
    if (typeof localStorage === 'undefined') return;
    if (password) localStorage.setItem(HOST_PASSWORD_STORAGE_KEY, password);
    else localStorage.removeItem(HOST_PASSWORD_STORAGE_KEY);
  } catch {
    // Ignore storage issues
  }
}

/**
 * The live server the game uses when nobody has typed one in.
 *
 * Production builds read VITE_MP_SERVER_URL from .env.production (the relay Worker in
 * worker/wrangler.jsonc, routed at deeds.mrwilliams.co.uk/ws). A production build without
 * it falls back to this page's own address (wss://<this host>/ws). In `vite dev` the
 * default is empty (Local Practice) unless VITE_MP_SERVER_URL is set.
 */
export function getDefaultServerUrl(): string {
  const env = (import.meta as ImportMeta & { env?: Record<string, string | boolean | undefined> })
    .env;
  const fromEnv = typeof env?.VITE_MP_SERVER_URL === 'string' ? env.VITE_MP_SERVER_URL.trim() : '';
  if (fromEnv) return fromEnv;
  if (
    env?.PROD === true &&
    typeof window !== 'undefined' &&
    (window.location.protocol === 'https:' || window.location.protocol === 'http:')
  ) {
    return window.location.origin;
  }
  return '';
}

function sameServer(a: string, b: string): boolean {
  const norm = (u: string) =>
    u
      .trim()
      .replace(/\/+$/, '')
      .replace(/\/ws$/, '')
      .replace(/^wss:\/\//, 'https://')
      .replace(/^ws:\/\//, 'http://')
      .toLowerCase();
  return norm(a) === norm(b);
}

/** True when `url` is the built-in relay, so it need not be saved or shared in links. */
export function isDefaultServerUrl(url: string): boolean {
  const def = getDefaultServerUrl();
  return !!def && sameServer(url, def);
}

export function getSavedServerUrl(): string {
  const fromQuery =
    typeof window !== 'undefined'
      ? new URLSearchParams(window.location.search).get('server') ?? ''
      : '';
  if (fromQuery.trim()) return fromQuery.trim();

  try {
    if (typeof localStorage !== 'undefined') {
      const saved = localStorage.getItem(SERVER_URL_STORAGE_KEY);
      if (saved && saved.trim()) return saved.trim();
    }
  } catch {
    // Ignore storage issues
  }

  return getDefaultServerUrl();
}

export function saveServerUrl(url: string): void {
  try {
    if (typeof localStorage !== 'undefined') {
      const cleaned = url.trim();
      // Only remember a server someone chose; the built-in one is always the fallback.
      if (cleaned && !isDefaultServerUrl(cleaned)) {
        localStorage.setItem(SERVER_URL_STORAGE_KEY, cleaned);
      } else {
        localStorage.removeItem(SERVER_URL_STORAGE_KEY);
      }
    }
  } catch {
    // Ignore storage issues
  }
}

export function buildWebSocketEndpoint(baseUrl: string, roomCode: string): string {
  const trimmed = baseUrl.trim().replace(/\/+$/, '');
  let wsBase = trimmed;
  if (wsBase.startsWith('https://')) {
    wsBase = 'wss://' + wsBase.slice('https://'.length);
  } else if (wsBase.startsWith('http://')) {
    wsBase = 'ws://' + wsBase.slice('http://'.length);
  } else if (!wsBase.startsWith('ws://') && !wsBase.startsWith('wss://')) {
    wsBase = 'wss://' + wsBase;
  }
  const hasWsPath = wsBase.endsWith('/ws');
  const pathUrl = hasWsPath ? wsBase : `${wsBase}/ws`;
  const sep = pathUrl.includes('?') ? '&' : '?';
  return `${pathUrl}${sep}room=${encodeURIComponent(roomCode)}`;
}

interface LocalEnvelope {
  from: string;
  target: string | 'all' | 'host';
  clientMsg?: ClientMessage;
  serverMsg?: ServerMessage;
}

/**
 * Unified Classroom Multiplayer Client.
 * Supports live WebSocket rooms (Cloudflare Durable Objects / Node server)
 * AND zero-server Local Practice / Multi-Tab rooms via BroadcastChannel.
 */
export class MultiplayerClient {
  private readonly callbacks: MpClientCallbacks;

  private transport: MpTransportKind = 'local';
  private roomCode = '';
  private playerId = '';
  private isHostFlag = false;
  private connected = false;
  private latestSnapshot: MpRoomSnapshot | null = null;

  // WebSocket transport state
  private ws: WebSocket | null = null;
  private pingTimer: number | null = null;

  // Local / BroadcastChannel transport state
  private channel: BroadcastChannel | null = null;
  private localEngine: ClassroomRoomEngine | null = null;
  private localTickTimer: number | null = null;
  private localLastTickMs = 0;
  private localPeerId = '';
  private localJoinTimeout: number | null = null;

  private lastStateSendMs = 0;

  constructor(callbacks: MpClientCallbacks) {
    this.callbacks = callbacks;
  }

  isConnected(): boolean {
    return this.connected;
  }

  getPlayerId(): string {
    return this.playerId;
  }

  isHost(): boolean {
    return this.isHostFlag;
  }

  getRoomCode(): string {
    return this.roomCode;
  }

  getTransport(): MpTransportKind {
    return this.transport;
  }

  getSnapshot(): MpRoomSnapshot | null {
    return this.latestSnapshot;
  }

  connect(opts: MpConnectOptions): void {
    this.disconnect(true);

    const code = normalizeRoomCode(opts.roomCode);
    if (code.length < 3) {
      this.callbacks.onError('Please enter a 4-letter Room Code (at least 3 characters).');
      return;
    }

    this.transport = opts.transport;
    this.roomCode = code;
    this.isHostFlag = opts.isHost;

    if (opts.transport === 'ws') {
      this.connectWebSocket(opts, code);
    } else {
      this.connectLocal(opts, code);
    }
  }

  disconnect(silent = false): void {
    const wasConnected = this.connected;
    this.connected = false;

    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    if (this.ws) {
      try {
        this.ws.onopen = null;
        this.ws.onmessage = null;
        this.ws.onerror = null;
        this.ws.onclose = null;
        this.ws.close();
      } catch {
        // Ignore close errors
      }
      this.ws = null;
    }

    if (this.localJoinTimeout !== null) {
      window.clearTimeout(this.localJoinTimeout);
      this.localJoinTimeout = null;
    }
    if (this.localTickTimer !== null) {
      window.clearInterval(this.localTickTimer);
      this.localTickTimer = null;
    }
    if (this.channel) {
      if (!this.localEngine && this.localPeerId) {
        try {
          this.channel.postMessage({
            from: this.localPeerId,
            target: 'host',
            clientMsg: { type: 'ping', t: -1 }, // Leave sentinel handled below
          } satisfies LocalEnvelope);
        } catch {
          // Ignore
        }
      }
      try {
        this.channel.close();
      } catch {
        // Ignore
      }
      this.channel = null;
    }
    this.localEngine = null;
    this.latestSnapshot = null;
    this.playerId = '';
    this.roomCode = '';
    this.isHostFlag = false;

    if (wasConnected && !silent) {
      this.callbacks.onDisconnected('Left classroom room.');
    }
  }

  // ==========================================================================
  // Outgoing Actions
  // ==========================================================================

  sendPlayerState(
    x: number,
    z: number,
    heading: number,
    speed: number,
    vehicleKind: VehicleKind | null,
    district: DistrictId,
    nowMs = performance.now(),
    trick: MpBikeTrick | null = null,
    trickAmount = 0,
    force = false,
    hiding = false,
  ): void {
    if (!this.connected || this.isHostFlag) return;
    if (!force && nowMs - this.lastStateSendMs < 80) return; // ~12.5 Hz
    this.lastStateSendMs = nowMs;
    this.send({
      type: 'state',
      x,
      z,
      heading,
      speed,
      vehicleKind,
      district,
      trick,
      trickAmount,
      hiding,
    });
  }

  sendTrick(kind: MpBikeTrick, speed: number): void {
    if (!this.connected || this.isHostFlag) return;
    this.send({ type: 'trick', kind, speed });
  }

  sendChant(text?: string): void {
    if (!this.connected || this.isHostFlag) return;
    this.send({ type: 'chant', text });
  }

  sendInteract(nodeId?: string): void {
    if (!this.connected || this.isHostFlag) return;
    this.send({ type: 'interact', nodeId });
  }

  sendDeed(kind: 'chalk' | 'leaflet'): void {
    if (!this.connected || this.isHostFlag) return;
    this.send({ type: 'deed', kind });
  }

  sendCustomize(outfitStyle: OutfitStyle, sashColor: SashColor, name?: string): void {
    if (!this.connected || this.isHostFlag) return;
    this.send({ type: 'customize', outfitStyle, sashColor, name });
  }

  hostStartMode(mode: MpGameMode, settings?: Partial<MpRoomSettings>): void {
    if (!this.connected || !this.isHostFlag) return;
    this.send({ type: 'host_start_mode', mode, settings });
  }

  hostUpdateSettings(settings: Partial<MpRoomSettings>): void {
    if (!this.connected || !this.isHostFlag) return;
    this.send({ type: 'host_update_settings', settings });
  }

  hostEndRound(): void {
    if (!this.connected || !this.isHostFlag) return;
    this.send({ type: 'host_end_round' });
  }

  hostAddBots(count: number): void {
    if (!this.connected || !this.isHostFlag) return;
    this.send({ type: 'host_add_bots', count });
  }

  hostClearBots(): void {
    if (!this.connected || !this.isHostFlag) return;
    this.send({ type: 'host_clear_bots' });
  }

  hostKick(playerId: string): void {
    if (!this.connected || !this.isHostFlag) return;
    this.send({ type: 'host_kick', playerId });
  }

  // ==========================================================================
  // WebSocket Transport
  // ==========================================================================

  private connectWebSocket(opts: MpConnectOptions, code: string): void {
    const baseUrl = (opts.serverUrl ?? '').trim() || getDefaultServerUrl();
    if (!baseUrl) {
      this.callbacks.onError(
        'No live server here. Open the game from deeds.mrwilliams.co.uk, or switch to Local Practice / Multi-Tab mode!',
      );
      return;
    }

    const endpoint = buildWebSocketEndpoint(baseUrl, code);
    let socket: WebSocket;
    try {
      socket = new WebSocket(endpoint);
    } catch {
      this.callbacks.onError(`Invalid server address: ${baseUrl}`);
      return;
    }
    this.ws = socket;

    socket.onopen = () => {
      const joinMsg: ClientMessage = {
        type: 'join',
        roomCode: code,
        name: opts.name,
        isHost: opts.isHost,
        ...(opts.isHost && opts.hostPassword ? { hostPassword: opts.hostPassword } : {}),
        outfitStyle: opts.outfitStyle,
        sashColor: opts.sashColor,
      };
      socket.send(JSON.stringify(joinMsg));
      this.pingTimer = window.setInterval(() => {
        if (socket.readyState === WebSocket.OPEN) {
          socket.send(JSON.stringify({ type: 'ping', t: Date.now() } satisfies ClientMessage));
        }
      }, 20000);
    };

    socket.onmessage = (evt) => {
      if (typeof evt.data !== 'string') return;
      try {
        const msg = JSON.parse(evt.data) as ServerMessage;
        this.handleServerMessage(msg);
      } catch {
        // Ignore malformed packet
      }
    };

    socket.onerror = () => {
      if (!this.connected) {
        this.callbacks.onError(
          `Could not connect to ${baseUrl}. Check the server URL or try Local Practice / Multi-Tab mode.`,
        );
      }
    };

    socket.onclose = () => {
      const wasConnected = this.connected;
      this.disconnect(true);
      if (wasConnected) {
        this.callbacks.onDisconnected('Disconnected from classroom server.');
      }
    };
  }

  // ==========================================================================
  // Local Practice / Multi-Tab Transport (BroadcastChannel + Local Engine)
  // ==========================================================================

  private connectLocal(opts: MpConnectOptions, code: string): void {
    const hasBC = typeof BroadcastChannel !== 'undefined';
    this.localPeerId = `peer_${Math.random().toString(36).slice(2, 9)}`;

    if (opts.isHost) {
      // Host owns the authoritative room engine right in this tab!
      const engine = new ClassroomRoomEngine(code, (target, msg) => {
        if (target === 'all' || target === this.playerId) {
          this.handleServerMessage(msg);
        }
        if (this.channel) {
          this.channel.postMessage({
            from: this.localPeerId,
            target,
            serverMsg: msg,
          } satisfies LocalEnvelope);
        }
      });
      this.localEngine = engine;

      const joined = engine.joinPlayer({
        id: this.localPeerId,
        name: opts.name,
        isHost: true,
        outfitStyle: opts.outfitStyle,
        sashColor: opts.sashColor,
      });

      this.playerId = joined.playerId;
      this.connected = true;
      this.latestSnapshot = joined.snapshot;

      if (hasBC) {
        const ch = new BroadcastChannel(`dnw-mp-room-${code}`);
        this.channel = ch;
        ch.onmessage = (ev: MessageEvent<LocalEnvelope>) => {
          const env = ev.data;
          if (!env || env.from === this.localPeerId || !env.clientMsg) return;
          this.handleLocalEngineClientMessage(env.from, env.clientMsg);
        };
      }

      this.localLastTickMs = performance.now();
      this.localTickTimer = window.setInterval(() => {
        if (!this.localEngine) return;
        const now = performance.now();
        const dt = Math.min(0.15, (now - this.localLastTickMs) / 1000);
        this.localLastTickMs = now;
        this.localEngine.tick(dt, Date.now());
        const snap = this.localEngine.getSnapshot();
        this.handleServerMessage({ type: 'snapshot', snapshot: snap });
        if (this.channel) {
          this.channel.postMessage({
            from: this.localPeerId,
            target: 'all',
            serverMsg: { type: 'snapshot', snapshot: snap },
          } satisfies LocalEnvelope);
        }
      }, 90);

      this.callbacks.onConnected({
        playerId: joined.playerId,
        isHost: true,
        roomCode: code,
        transport: 'local',
        snapshot: joined.snapshot,
      });
      return;
    }

    // Pupil joining a Local Multi-Tab Host room via BroadcastChannel
    if (!hasBC) {
      this.callbacks.onError('This browser does not support Local Multi-Tab rooms.');
      return;
    }

    const ch = new BroadcastChannel(`dnw-mp-room-${code}`);
    this.channel = ch;
    ch.onmessage = (ev: MessageEvent<LocalEnvelope>) => {
      const env = ev.data;
      if (!env || !env.serverMsg) return;
      if (env.target !== 'all' && env.target !== this.localPeerId) return;
      this.handleServerMessage(env.serverMsg);
    };

    const joinMsg: ClientMessage = {
      type: 'join',
      roomCode: code,
      name: opts.name,
      isHost: false,
      outfitStyle: opts.outfitStyle,
      sashColor: opts.sashColor,
    };
    ch.postMessage({
      from: this.localPeerId,
      target: 'host',
      clientMsg: joinMsg,
    } satisfies LocalEnvelope);

    // Wait briefly for host tab response
    this.localJoinTimeout = window.setTimeout(() => {
      if (!this.connected) {
        this.disconnect(true);
        this.callbacks.onError(
          `No local host found for room "${code}" in another tab. Open Host Whiteboard Mode in another tab first, or connect to a Live Server URL!`,
        );
      }
    }, 1800);
  }

  private handleLocalEngineClientMessage(peerId: string, msg: ClientMessage): void {
    const engine = this.localEngine;
    if (!engine) return;

    switch (msg.type) {
      case 'join': {
        const res = engine.joinPlayer({
          id: peerId,
          name: msg.name,
          isHost: msg.isHost,
          outfitStyle: msg.outfitStyle,
          sashColor: msg.sashColor,
        });
        const welcome: ServerMessage = {
          type: 'welcome',
          playerId: res.playerId,
          isHost: res.isHost,
          roomCode: engine.roomCode,
          snapshot: res.snapshot,
        };
        if (this.channel) {
          this.channel.postMessage({
            from: this.localPeerId,
            target: peerId,
            serverMsg: welcome,
          } satisfies LocalEnvelope);
        }
        break;
      }
      case 'state':
        engine.updatePlayerState(peerId, msg);
        break;
      case 'trick':
        engine.handleTrick(peerId, msg.kind, Date.now(), msg.speed);
        break;
      case 'customize':
        engine.customizePlayer(peerId, msg);
        break;
      case 'chant':
        engine.handleChant(peerId, msg.text, Date.now());
        break;
      case 'interact':
        engine.handleInteract(peerId, msg.nodeId);
        break;
      case 'deed':
        engine.handleDeed(peerId, msg.kind, Date.now());
        break;
      case 'host_start_mode':
        engine.startMode(peerId, msg.mode, msg.settings);
        break;
      case 'host_update_settings':
        engine.updateSettings(peerId, msg.settings);
        break;
      case 'host_end_round':
        engine.endRound(peerId);
        break;
      case 'host_add_bots':
        engine.addBots(peerId, msg.count);
        break;
      case 'host_clear_bots':
        engine.clearBots(peerId);
        break;
      case 'host_kick':
        engine.kickPlayer(peerId, msg.playerId);
        break;
      case 'ping':
        if (msg.t === -1) {
          engine.leavePlayer(peerId);
        }
        break;
    }
  }

  private send(msg: ClientMessage): void {
    if (this.transport === 'ws') {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify(msg));
      }
      return;
    }

    if (this.localEngine) {
      this.handleLocalEngineClientMessage(this.playerId, msg);
      const snap = this.localEngine.getSnapshot();
      this.handleServerMessage({ type: 'snapshot', snapshot: snap });
      if (this.channel) {
        this.channel.postMessage({
          from: this.localPeerId,
          target: 'all',
          serverMsg: { type: 'snapshot', snapshot: snap },
        } satisfies LocalEnvelope);
      }
      return;
    }

    if (this.channel) {
      this.channel.postMessage({
        from: this.localPeerId,
        target: 'host',
        clientMsg: msg,
      } satisfies LocalEnvelope);
    }
  }

  private handleServerMessage(msg: ServerMessage): void {
    switch (msg.type) {
      case 'welcome':
        if (this.localJoinTimeout !== null) {
          window.clearTimeout(this.localJoinTimeout);
          this.localJoinTimeout = null;
        }
        this.playerId = msg.playerId;
        this.isHostFlag = msg.isHost;
        this.roomCode = msg.roomCode;
        this.connected = true;
        this.latestSnapshot = msg.snapshot;
        this.callbacks.onConnected({
          playerId: msg.playerId,
          isHost: msg.isHost,
          roomCode: msg.roomCode,
          transport: this.transport,
          snapshot: msg.snapshot,
        });
        break;
      case 'snapshot':
        this.latestSnapshot = msg.snapshot;
        this.callbacks.onSnapshot(msg.snapshot);
        break;
      case 'teleport':
        this.callbacks.onTeleport({
          x: msg.x,
          z: msg.z,
          heading: msg.heading,
          reason: msg.reason,
        });
        break;
      case 'sfx':
        this.callbacks.onSfx(msg.sfx);
        break;
      case 'toast':
        this.callbacks.onToast(msg.text, msg.tone);
        break;
      case 'error':
        this.callbacks.onError(msg.message);
        break;
      case 'pong':
        break;
    }
  }
}
