import { ClassroomRoomEngine } from '../../src/multiplayer/roomEngine';
import {
  normalizeRoomCode,
  type ClientMessage,
  type ServerMessage,
} from '../../src/multiplayer/protocol';
import {
  decideJoin,
  HOST_GRACE_MS,
  HostAttemptLimiter,
  passwordsMatch,
  type HostPasswordCheck,
} from '../../src/multiplayer/hostGate';

interface Env {
  CLASSROOM_ROOMS: DurableObjectNamespace;
  /** Teacher password for hosting. A Worker secret: never in the repo. */
  HOST_PASSWORD?: string;
  /** Optional override of how long a game waits for its teacher (local testing). */
  HOST_GRACE_SECONDS?: string;
}

/** Every Room Code goes to this one Durable Object, which runs up to MAX_CLASS_GAMES games. */
const CLASSROOM_OBJECT_NAME = 'classroom';

/** Pause before answering a wrong host password, to slow down guessing. */
const WRONG_PASSWORD_DELAY_MS = 1500;

/** What a socket remembers across hibernation (kept with the socket by Cloudflare). */
interface SocketAttachment {
  roomCode: string;
  playerId: string;
  isHost: boolean;
}

interface AttachedClient {
  socket: WebSocket;
  playerId: string | null;
  isHost: boolean;
  /** The game this socket joined, once it has. */
  game: ClassGame | null;
}

/** One running class game: its Room Code, engine, players and timers. */
interface ClassGame {
  roomCode: string;
  engine: ClassroomRoomEngine;
  clients: Set<AttachedClient>;
  tickHandle: ReturnType<typeof setInterval> | null;
  lastTickMs: number;
  /** When the game ends if its teacher has not come back (an alarm checks it). */
  hostGoneAt: number | null;
}

/** Told to a pupil whose game was lost while the relay restarted. */
const GAME_LOST_MESSAGE = 'This class game has closed. Ask your teacher for a new Room Code.';

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    if (url.pathname === '/health' || url.pathname === '/') {
      return new Response(
        JSON.stringify({
          ok: true,
          service: 'Deeds Not Words 1909 — Classroom Multiplayer Relay',
        }),
        {
          headers: {
            'Content-Type': 'application/json',
            ...CORS_HEADERS,
          },
        },
      );
    }

    if (url.pathname === '/ws') {
      const rawRoom = url.searchParams.get('room') ?? '';
      const roomCode = normalizeRoomCode(rawRoom);
      if (roomCode.length < 3) {
        return new Response('Missing or invalid room code (?room=XXXX)', {
          status: 400,
          headers: CORS_HEADERS,
        });
      }

      const id = env.CLASSROOM_ROOMS.idFromName(CLASSROOM_OBJECT_NAME);
      const stub = env.CLASSROOM_ROOMS.get(id);
      return stub.fetch(request);
    }

    return new Response('Not found', { status: 404, headers: CORS_HEADERS });
  },
};

/**
 * Runs every class game. Uses the WebSocket Hibernation API: Cloudflare holds the sockets, and
 * this object can be put to sleep (and stop being billed for duration) whenever nothing is
 * running. A live game ticks ten times a second, so it never sleeps mid-game; the object sleeps
 * when only lobby sockets are open, or when no one is connected at all.
 *
 * Each joined socket carries a SocketAttachment, so after a wake-up the object knows who is who.
 * Game engines live in memory only: if a wake-up finds a socket whose game is gone (the object
 * was restarted, not just hibernated), that pupil is told the game closed and the socket is shut.
 */
export class ClassroomRoomDO {
  private readonly ctx: DurableObjectState;
  private readonly env: Env;
  private readonly hostAttempts = new HostAttemptLimiter();
  private readonly games = new Map<string, ClassGame>();
  private readonly sockets = new Map<WebSocket, AttachedClient>();

  constructor(ctx: DurableObjectState, env: Env) {
    this.ctx = ctx;
    this.env = env;
  }

  async fetch(request: Request): Promise<Response> {
    const upgradeHeader = request.headers.get('Upgrade');
    if (!upgradeHeader || upgradeHeader.toLowerCase() !== 'websocket') {
      return new Response('Expected WebSocket upgrade', { status: 426 });
    }

    const pair = new WebSocketPair();
    const clientSocket = pair[0];
    const serverSocket = pair[1];
    this.ctx.acceptWebSocket(serverSocket);
    this.sockets.set(serverSocket, { socket: serverSocket, playerId: null, isHost: false, game: null });

    return new Response(null, { status: 101, webSocket: clientSocket });
  }

  // ==========================================================================
  // Hibernation handlers
  // ==========================================================================

  async webSocketMessage(ws: WebSocket, data: string | ArrayBuffer): Promise<void> {
    if (typeof data !== 'string') return;
    const client = this.clientFor(ws);
    if (!client) return;
    let msg: ClientMessage;
    try {
      msg = JSON.parse(data) as ClientMessage;
    } catch {
      this.safeSend(ws, { type: 'error', message: 'Invalid message format.' });
      return;
    }
    if (msg.type === 'join') {
      await this.handleJoin(client, msg);
    } else {
      this.handleClientMessage(client, msg);
    }
  }

  async webSocketClose(ws: WebSocket, code: number, reason: string): Promise<void> {
    this.closeFromServer(ws, code, reason);
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    this.closeFromServer(ws, 1011, 'Socket error');
  }

  /** Ends any class game whose teacher has been gone past the grace time. */
  async alarm(): Promise<void> {
    const now = Date.now();
    for (const game of [...this.games.values()]) {
      if (game.hostGoneAt !== null && game.hostGoneAt <= now && game.engine.getHostCount() === 0) {
        this.endGame(game, 'Your teacher has closed this class game. Thanks for playing!');
      }
    }
    await this.scheduleAlarm();
  }

  /** A socket closed: drop its player, and finish the close handshake on our side. */
  private closeFromServer(ws: WebSocket, code: number, reason: string): void {
    const client = this.sockets.get(ws) ?? this.restoreClient(ws, false);
    if (client) this.detach(client);
    try {
      // 1005/1006 are "no code" markers and cannot be sent back.
      ws.close(code === 1005 || code === 1006 ? 1000 : code, reason);
    } catch {
      // Already closed
    }
  }

  /**
   * The client for this socket. After a wake-up the in-memory maps are empty, so rebuild the
   * client from the socket's attachment. Returns null (and closes the socket) if its game is gone.
   */
  private clientFor(ws: WebSocket): AttachedClient | null {
    return this.sockets.get(ws) ?? this.restoreClient(ws, true);
  }

  private restoreClient(ws: WebSocket, closeIfLost: boolean): AttachedClient | null {
    const attachment = ws.deserializeAttachment() as SocketAttachment | null;
    if (!attachment) {
      // Opened but never joined: still in the lobby.
      const client: AttachedClient = { socket: ws, playerId: null, isHost: false, game: null };
      this.sockets.set(ws, client);
      return client;
    }
    const game = this.games.get(attachment.roomCode);
    if (!game || !game.engine.getPlayer(attachment.playerId)) {
      if (closeIfLost) {
        this.safeSend(ws, { type: 'error', message: GAME_LOST_MESSAGE });
        this.closeSocket(ws, 'Class game ended');
      }
      return null;
    }
    const client: AttachedClient = {
      socket: ws,
      playerId: attachment.playerId,
      isHost: attachment.isHost,
      game,
    };
    this.sockets.set(ws, client);
    game.clients.add(client);
    return client;
  }

  // ==========================================================================
  // Joining and leaving
  // ==========================================================================

  private async checkHostPassword(given: string | undefined): Promise<HostPasswordCheck> {
    const expected = this.env.HOST_PASSWORD ?? '';
    if (!expected) return 'not_configured';
    const now = Date.now();
    if (this.hostAttempts.isLocked(now)) return 'locked';
    if (await passwordsMatch(given ?? '', expected)) return 'ok';
    this.hostAttempts.recordFailure(now);
    await new Promise((resolve) => setTimeout(resolve, WRONG_PASSWORD_DELAY_MS));
    return 'wrong';
  }

  private async handleJoin(
    client: AttachedClient,
    msg: Extract<ClientMessage, { type: 'join' }>,
  ): Promise<void> {
    if (client.game) return; // already joined on this socket
    const roomCode = normalizeRoomCode(msg.roomCode);
    const password: HostPasswordCheck = msg.isHost
      ? await this.checkHostPassword(msg.hostPassword)
      : 'wrong';
    if (!this.sockets.has(client.socket)) return; // left while we checked

    const decision = decideJoin({
      isHost: msg.isHost,
      roomCode,
      password,
      runningRoomCodes: [...this.games.keys()],
    });

    if (decision.kind === 'reject') {
      this.safeSend(client.socket, { type: 'error', message: decision.message });
      this.sockets.delete(client.socket);
      this.closeSocket(client.socket, 'Join refused');
      return;
    }

    let game = this.games.get(roomCode);
    if (!game) {
      const created: ClassGame = {
        roomCode,
        engine: new ClassroomRoomEngine(roomCode, (targetId, out) => {
          this.sendEffect(created, targetId, out);
        }),
        clients: new Set(),
        tickHandle: null,
        lastTickMs: Date.now(),
        hostGoneAt: null,
      };
      game = created;
      this.games.set(roomCode, game);
    }

    const joined = game.engine.joinPlayer({
      name: msg.name,
      isHost: decision.kind === 'host',
      outfitStyle: msg.outfitStyle,
      sashColor: msg.sashColor,
    });
    client.playerId = joined.playerId;
    client.isHost = joined.isHost;
    client.game = game;
    game.clients.add(client);
    client.socket.serializeAttachment({
      roomCode: game.roomCode,
      playerId: joined.playerId,
      isHost: joined.isHost,
    } satisfies SocketAttachment);
    if (client.isHost && game.hostGoneAt !== null) {
      game.hostGoneAt = null;
      await this.scheduleAlarm();
    }
    this.ensureTickRunning(game);

    this.safeSend(client.socket, {
      type: 'welcome',
      playerId: joined.playerId,
      isHost: joined.isHost,
      roomCode: game.roomCode,
      snapshot: joined.snapshot,
    });
    this.broadcastSnapshot(game);
  }

  /** A socket closed: take its player out of its game. */
  private detach(client: AttachedClient): void {
    if (!this.sockets.delete(client.socket)) return;
    const game = client.game;
    client.game = null;
    if (!game || !game.clients.delete(client)) return;
    if (client.playerId) game.engine.leavePlayer(client.playerId);

    if (game.clients.size === 0) {
      this.endGame(game, null);
      return;
    }
    if (client.isHost && game.engine.getHostCount() === 0) {
      this.startHostGoneTimer(game);
    }
    this.broadcastSnapshot(game);
  }

  /** The teacher left: end the game (and free its slot) unless they come back soon. */
  private startHostGoneTimer(game: ClassGame): void {
    if (game.hostGoneAt !== null) return;
    game.hostGoneAt = Date.now() + this.hostGraceMs();
    void this.scheduleAlarm();
  }

  private hostGraceMs(): number {
    const seconds = Number(this.env.HOST_GRACE_SECONDS);
    return Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : HOST_GRACE_MS;
  }

  /** Books one alarm for the earliest teacher deadline, or clears it if there is none. */
  private async scheduleAlarm(): Promise<void> {
    let earliest: number | null = null;
    for (const game of this.games.values()) {
      if (game.hostGoneAt !== null && (earliest === null || game.hostGoneAt < earliest)) {
        earliest = game.hostGoneAt;
      }
    }
    if (earliest === null) await this.ctx.storage.deleteAlarm();
    else await this.ctx.storage.setAlarm(earliest);
  }

  /** Ends a game, telling anyone still in it why, and frees its slot. */
  private endGame(game: ClassGame, message: string | null): void {
    if (this.games.get(game.roomCode) === game) this.games.delete(game.roomCode);
    const hadDeadline = game.hostGoneAt !== null;
    game.hostGoneAt = null;
    if (hadDeadline) void this.scheduleAlarm();
    this.stopTick(game);
    for (const c of [...game.clients]) {
      c.game = null;
      this.sockets.delete(c.socket);
      if (message) this.safeSend(c.socket, { type: 'error', message });
      this.closeSocket(c.socket, 'Class game ended');
    }
    game.clients.clear();
  }

  private closeSocket(sock: WebSocket, reason: string): void {
    try {
      sock.close(1000, reason);
    } catch {
      // Ignore
    }
  }

  // ==========================================================================
  // Game messages
  // ==========================================================================

  private handleClientMessage(client: AttachedClient, msg: ClientMessage): void {
    if (msg.type === 'ping') {
      this.safeSend(client.socket, { type: 'pong', t: msg.t });
      return;
    }

    const game = client.game;
    if (!game || !client.playerId) return;
    const engine = game.engine;

    switch (msg.type) {
      case 'state':
        engine.updatePlayerState(client.playerId, msg);
        break;
      case 'trick':
        engine.handleTrick(client.playerId, msg.kind, Date.now(), msg.speed);
        this.broadcastSnapshot(game);
        break;
      case 'customize':
        engine.customizePlayer(client.playerId, msg);
        break;
      case 'chant':
        engine.handleChant(client.playerId, msg.text, Date.now());
        this.broadcastSnapshot(game);
        break;
      case 'interact':
        engine.handleInteract(client.playerId, msg.nodeId);
        this.broadcastSnapshot(game);
        break;
      case 'deed':
        engine.handleDeed(client.playerId, msg.kind, Date.now());
        this.broadcastSnapshot(game);
        break;
      case 'host_start_mode':
        engine.startMode(client.playerId, msg.mode, msg.settings);
        this.broadcastSnapshot(game);
        break;
      case 'host_update_settings':
        engine.updateSettings(client.playerId, msg.settings);
        this.broadcastSnapshot(game);
        break;
      case 'host_end_round':
        engine.endRound(client.playerId);
        this.broadcastSnapshot(game);
        break;
      case 'host_add_bots':
        engine.addBots(client.playerId, msg.count);
        this.broadcastSnapshot(game);
        break;
      case 'host_clear_bots':
        engine.clearBots(client.playerId);
        this.broadcastSnapshot(game);
        break;
      case 'host_kick': {
        const kicked = engine.kickPlayer(client.playerId, msg.playerId);
        if (kicked) {
          for (const c of game.clients) {
            if (c.playerId === msg.playerId) {
              this.safeSend(c.socket, { type: 'error', message: 'Removed from room by Teacher Host.' });
              this.closeSocket(c.socket, 'Kicked by host');
            }
          }
          this.broadcastSnapshot(game);
        }
        break;
      }
    }
  }

  private ensureTickRunning(game: ClassGame): void {
    if (game.tickHandle !== null) return;
    game.lastTickMs = Date.now();
    game.tickHandle = setInterval(() => {
      if (this.games.get(game.roomCode) !== game || game.clients.size === 0) {
        this.stopTick(game);
        return;
      }
      const now = Date.now();
      const dt = Math.min(0.2, (now - game.lastTickMs) / 1000);
      game.lastTickMs = now;
      game.engine.tick(dt, now);
      this.broadcastSnapshot(game);
    }, 100);
  }

  private stopTick(game: ClassGame): void {
    if (game.tickHandle !== null) {
      clearInterval(game.tickHandle);
      game.tickHandle = null;
    }
  }

  private broadcastSnapshot(game: ClassGame): void {
    const payload = JSON.stringify({
      type: 'snapshot',
      snapshot: game.engine.getSnapshot(),
    } satisfies ServerMessage);
    for (const c of game.clients) {
      try {
        c.socket.send(payload);
      } catch {
        // Closed socket will be cleaned up on close event
      }
    }
  }

  private sendEffect(game: ClassGame, targetId: string | 'all', msg: ServerMessage): void {
    const payload = JSON.stringify(msg);
    for (const c of game.clients) {
      if (targetId === 'all' || c.playerId === targetId) {
        try {
          c.socket.send(payload);
        } catch {
          // Ignore
        }
      }
    }
  }

  private safeSend(sock: WebSocket, msg: ServerMessage): void {
    try {
      sock.send(JSON.stringify(msg));
    } catch {
      // Ignore
    }
  }
}
