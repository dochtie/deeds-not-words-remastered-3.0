import { ClassroomRoomEngine } from '../../src/multiplayer/roomEngine';
import {
  normalizeRoomCode,
  type ClientMessage,
  type ServerMessage,
} from '../../src/multiplayer/protocol';
import {
  decideJoin,
  HostAttemptLimiter,
  passwordsMatch,
  type HostPasswordCheck,
} from '../../src/multiplayer/hostGate';

interface Env {
  CLASSROOM_ROOMS: DurableObjectNamespace;
  /** Teacher password for hosting. A Worker secret: never in the repo. */
  HOST_PASSWORD?: string;
}

/** Every Room Code goes to this one Durable Object: one class game at a time. */
const CLASSROOM_OBJECT_NAME = 'classroom';

/** Pause before answering a wrong host password, to slow down guessing. */
const WRONG_PASSWORD_DELAY_MS = 1500;

interface AttachedClient {
  socket: WebSocket;
  playerId: string | null;
  isHost: boolean;
}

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

export class ClassroomRoomDO {
  private readonly env: Env;
  private readonly hostAttempts = new HostAttemptLimiter();
  private engine: ClassroomRoomEngine | null = null;
  private clients = new Map<WebSocket, AttachedClient>();
  private tickHandle: ReturnType<typeof setInterval> | null = null;
  private lastTickMs = Date.now();

  constructor(_state: DurableObjectState, env: Env) {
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
    serverSocket.accept();

    const meta: AttachedClient = {
      socket: serverSocket,
      playerId: null,
      isHost: false,
    };
    this.clients.set(serverSocket, meta);

    serverSocket.addEventListener('message', (event) => {
      if (typeof event.data !== 'string') return;
      let msg: ClientMessage;
      try {
        msg = JSON.parse(event.data) as ClientMessage;
      } catch {
        this.safeSend(serverSocket, { type: 'error', message: 'Invalid message format.' });
        return;
      }
      if (msg.type === 'join') {
        void this.handleJoin(meta, msg);
      } else {
        this.handleClientMessage(meta, msg);
      }
    });

    const cleanup = () => {
      // Already removed (e.g. its game was ended): its player id means nothing to the new game.
      if (!this.clients.delete(serverSocket)) return;
      if (meta.playerId && this.engine) {
        this.engine.leavePlayer(meta.playerId);
      }
      if (this.clients.size === 0) {
        this.stopTick();
        // Keep room fresh if everyone leaves
        this.engine = null;
      }
    };

    serverSocket.addEventListener('close', cleanup);
    serverSocket.addEventListener('error', cleanup);

    return new Response(null, { status: 101, webSocket: clientSocket });
  }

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
    if (client.playerId) return; // already joined on this socket
    const roomCode = normalizeRoomCode(msg.roomCode);
    const password: HostPasswordCheck = msg.isHost
      ? await this.checkHostPassword(msg.hostPassword)
      : 'wrong';
    if (!this.clients.has(client.socket)) return; // left while we checked

    const decision = decideJoin({
      isHost: msg.isHost,
      roomCode,
      password,
      runningRoomCode: this.engine?.roomCode ?? null,
    });

    if (decision.kind === 'reject') {
      this.safeSend(client.socket, { type: 'error', message: decision.message });
      this.closeSocket(client.socket, 'Join refused');
      return;
    }

    if (decision.kind === 'host' && decision.endRunningGame) {
      this.endRunningGame(client.socket);
    }
    if (!this.engine) {
      this.engine = new ClassroomRoomEngine(roomCode, (targetId, out) => {
        this.sendEffect(targetId, out);
      });
    }
    this.ensureTickRunning();

    const engine = this.engine;
    {
      const joined = engine.joinPlayer({
        name: msg.name,
        isHost: decision.kind === 'host',
        outfitStyle: msg.outfitStyle,
        sashColor: msg.sashColor,
      });
      client.playerId = joined.playerId;
      client.isHost = joined.isHost;
      this.safeSend(client.socket, {
        type: 'welcome',
        playerId: joined.playerId,
        isHost: joined.isHost,
        roomCode: engine.roomCode,
        snapshot: joined.snapshot,
      });
      this.broadcastSnapshot();
    }
  }

  /** The teacher opened a new Room Code: send everyone else in the old game back to the lobby. */
  private endRunningGame(keep: WebSocket): void {
    for (const sock of [...this.clients.keys()]) {
      if (sock === keep) continue;
      this.safeSend(sock, {
        type: 'error',
        message: 'Your teacher has started a new class game. Ask for the new Room Code.',
      });
      this.closeSocket(sock, 'New class game');
      this.clients.delete(sock);
    }
    this.engine = null;
  }

  private closeSocket(sock: WebSocket, reason: string): void {
    try {
      sock.close(1000, reason);
    } catch {
      // Ignore
    }
  }

  private handleClientMessage(client: AttachedClient, msg: ClientMessage): void {
    if (msg.type === 'ping') {
      this.safeSend(client.socket, { type: 'pong', t: msg.t });
      return;
    }

    const engine = this.engine;
    if (!engine || !client.playerId) return;

    switch (msg.type) {
      case 'state':
        engine.updatePlayerState(client.playerId, msg);
        break;
      case 'customize':
        engine.customizePlayer(client.playerId, msg);
        break;
      case 'chant':
        engine.handleChant(client.playerId, msg.text, Date.now());
        this.broadcastSnapshot();
        break;
      case 'interact':
        engine.handleInteract(client.playerId, msg.nodeId);
        this.broadcastSnapshot();
        break;
      case 'host_start_mode':
        engine.startMode(client.playerId, msg.mode, msg.settings);
        this.broadcastSnapshot();
        break;
      case 'host_update_settings':
        engine.updateSettings(client.playerId, msg.settings);
        this.broadcastSnapshot();
        break;
      case 'host_end_round':
        engine.endRound(client.playerId);
        this.broadcastSnapshot();
        break;
      case 'host_add_bots':
        engine.addBots(client.playerId, msg.count);
        this.broadcastSnapshot();
        break;
      case 'host_clear_bots':
        engine.clearBots(client.playerId);
        this.broadcastSnapshot();
        break;
      case 'host_kick': {
        const kicked = engine.kickPlayer(client.playerId, msg.playerId);
        if (kicked) {
          for (const [sock, c] of this.clients.entries()) {
            if (c.playerId === msg.playerId) {
              this.safeSend(sock, { type: 'error', message: 'Removed from room by Teacher Host.' });
              try {
                sock.close(1000, 'Kicked by host');
              } catch {
                // Ignore
              }
            }
          }
          this.broadcastSnapshot();
        }
        break;
      }
    }
  }

  private ensureTickRunning(): void {
    if (this.tickHandle !== null) return;
    this.lastTickMs = Date.now();
    this.tickHandle = setInterval(() => {
      if (!this.engine || this.clients.size === 0) {
        this.stopTick();
        return;
      }
      const now = Date.now();
      const dt = Math.min(0.2, (now - this.lastTickMs) / 1000);
      this.lastTickMs = now;
      this.engine.tick(dt, now);
      this.broadcastSnapshot();
    }, 100);
  }

  private stopTick(): void {
    if (this.tickHandle !== null) {
      clearInterval(this.tickHandle);
      this.tickHandle = null;
    }
  }

  private broadcastSnapshot(): void {
    if (!this.engine) return;
    const payload = JSON.stringify({
      type: 'snapshot',
      snapshot: this.engine.getSnapshot(),
    } satisfies ServerMessage);

    for (const sock of this.clients.keys()) {
      try {
        sock.send(payload);
      } catch {
        // Closed socket will be cleaned up on close event
      }
    }
  }

  private sendEffect(targetId: string | 'all', msg: ServerMessage): void {
    const payload = JSON.stringify(msg);
    for (const [sock, c] of this.clients.entries()) {
      if (targetId === 'all' || c.playerId === targetId) {
        try {
          sock.send(payload);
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
