import { ClassroomRoomEngine } from '../../src/multiplayer/roomEngine';
import {
  normalizeRoomCode,
  type ClientMessage,
  type ServerMessage,
} from '../../src/multiplayer/protocol';

interface Env {
  CLASSROOM_ROOMS: DurableObjectNamespace;
  /** The built game (./dist), served by Workers Static Assets. */
  ASSETS: Fetcher;
}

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

    if (url.pathname === '/health') {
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

      const id = env.CLASSROOM_ROOMS.idFromName(roomCode);
      const stub = env.CLASSROOM_ROOMS.get(id);
      return stub.fetch(request);
    }

    // Everything else is the game itself.
    return env.ASSETS.fetch(request);
  },
};

export class ClassroomRoomDO {
  private engine: ClassroomRoomEngine | null = null;
  private clients = new Map<WebSocket, AttachedClient>();
  private tickHandle: ReturnType<typeof setInterval> | null = null;
  private lastTickMs = Date.now();

  async fetch(request: Request): Promise<Response> {
    const upgradeHeader = request.headers.get('Upgrade');
    if (!upgradeHeader || upgradeHeader.toLowerCase() !== 'websocket') {
      return new Response('Expected WebSocket upgrade', { status: 426 });
    }

    const url = new URL(request.url);
    const roomCode = normalizeRoomCode(url.searchParams.get('room') ?? 'VOTE') || 'VOTE';

    if (!this.engine) {
      this.engine = new ClassroomRoomEngine(roomCode, (targetId, msg) => {
        this.sendEffect(targetId, msg);
      });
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
    this.ensureTickRunning();

    serverSocket.addEventListener('message', (event) => {
      if (typeof event.data !== 'string') return;
      try {
        const msg = JSON.parse(event.data) as ClientMessage;
        this.handleClientMessage(meta, msg);
      } catch {
        this.safeSend(serverSocket, { type: 'error', message: 'Invalid message format.' });
      }
    });

    const cleanup = () => {
      this.clients.delete(serverSocket);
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

  private handleClientMessage(client: AttachedClient, msg: ClientMessage): void {
    const engine = this.engine;
    if (!engine) return;

    if (msg.type === 'ping') {
      this.safeSend(client.socket, { type: 'pong', t: msg.t });
      return;
    }

    if (msg.type === 'join') {
      const joined = engine.joinPlayer({
        name: msg.name,
        isHost: msg.isHost,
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
      return;
    }

    if (!client.playerId) return;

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
