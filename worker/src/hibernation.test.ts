// Checks the classroom relay across WebSocket Hibernation. A fake DurableObjectState holds the
// sockets (as Cloudflare does) so a test can throw the object away and wake a fresh one on the
// same sockets, the way a hibernated Durable Object comes back.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ClassroomRoomDO } from './index';

class FakeSocket {
  sent: Array<Record<string, unknown>> = [];
  closed: { code: number; reason: string } | null = null;
  private attachment: unknown = null;
  send(data: string): void {
    if (this.closed) throw new Error('closed');
    this.sent.push(JSON.parse(data) as Record<string, unknown>);
  }
  close(code: number, reason: string): void {
    this.closed = { code, reason };
  }
  serializeAttachment(value: unknown): void {
    this.attachment = structuredClone(value);
  }
  deserializeAttachment(): unknown {
    return structuredClone(this.attachment);
  }
  last(type: string): Record<string, unknown> | undefined {
    return [...this.sent].reverse().find((m) => m.type === type);
  }
}

class FakeState {
  sockets: FakeSocket[] = [];
  alarmAt: number | null = null;
  getWebSockets(): FakeSocket[] {
    return this.sockets.filter((s) => !s.closed);
  }
  acceptWebSocket(ws: FakeSocket): void {
    this.sockets.push(ws);
  }
  storage = {
    setAlarm: async (t: number) => {
      this.alarmAt = t;
    },
    deleteAlarm: async () => {
      this.alarmAt = null;
    },
  };
}

const env = { HOST_PASSWORD: 'teach', CLASSROOM_ROOMS: {} as DurableObjectNamespace };

function wake(state: FakeState): ClassroomRoomDO {
  return new ClassroomRoomDO(state as unknown as DurableObjectState, env);
}

/** A socket Cloudflare accepted, as the object sees it after the upgrade. */
function open(state: FakeState): FakeSocket {
  const ws = new FakeSocket();
  state.acceptWebSocket(ws);
  return ws;
}

async function send(room: ClassroomRoomDO, ws: FakeSocket, msg: object): Promise<void> {
  await room.webSocketMessage(ws as unknown as WebSocket, JSON.stringify(msg));
}

const hostJoin = { type: 'join', roomCode: 'SUFF', name: 'Mr W', isHost: true, hostPassword: 'teach' };
const pupilJoin = { type: 'join', roomCode: 'SUFF', name: 'Emmeline', isHost: false };

describe('classroom relay across hibernation', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('lets a socket that waited in the lobby join after the object slept', async () => {
    const state = new FakeState();
    const teacher = open(state);
    const pupil = open(state);
    await send(wake(state), teacher, { type: 'ping', t: 1 });
    expect(teacher.last('pong')).toEqual({ type: 'pong', t: 1 });

    // Nothing running, so the object hibernates; the sockets stay open with Cloudflare.
    const room = wake(state);
    await send(room, teacher, hostJoin);
    expect(teacher.last('welcome')).toMatchObject({ isHost: true, roomCode: 'SUFF' });
    await send(room, pupil, pupilJoin);
    expect(pupil.last('welcome')).toMatchObject({ isHost: false, roomCode: 'SUFF' });

    // The game ticks: the teacher gets snapshots showing the pupil, with the teacher connected.
    teacher.sent = [];
    vi.advanceTimersByTime(250);
    const snap = teacher.last('snapshot')?.snapshot as
      | { players: Array<{ name: string }>; hostConnected: boolean }
      | undefined;
    expect(snap?.players.map((p) => p.name)).toContain('Emmeline');
    expect(snap?.hostConnected).toBe(true);
    expect(pupil.deserializeAttachment()).toMatchObject({ roomCode: 'SUFF', isHost: false });
  });

  it('ends the game by alarm a minute after the teacher leaves', async () => {
    const state = new FakeState();
    const room = wake(state);
    const teacher = open(state);
    const pupil = open(state);
    await send(room, teacher, hostJoin);
    await send(room, pupil, pupilJoin);

    await room.webSocketClose(teacher as unknown as WebSocket, 1001, 'gone');
    teacher.closed = teacher.closed ?? { code: 1001, reason: 'gone' };
    expect(state.alarmAt).toBe(Date.now() + 60_000);

    vi.advanceTimersByTime(60_000);
    await room.alarm();
    expect(pupil.last('error')?.message).toMatch(/teacher has closed/);
    expect(pupil.closed?.code).toBe(1000);
    expect(state.alarmAt).toBeNull();
  });

  it('keeps the game when the teacher comes back in time, and clears the alarm', async () => {
    const state = new FakeState();
    const room = wake(state);
    const teacher = open(state);
    const pupil = open(state);
    await send(room, teacher, hostJoin);
    await send(room, pupil, pupilJoin);
    await room.webSocketClose(teacher as unknown as WebSocket, 1001, 'gone');
    expect(state.alarmAt).not.toBeNull();

    const back = open(state);
    await send(room, back, hostJoin);
    expect(back.last('welcome')).toMatchObject({ isHost: true });
    expect(state.alarmAt).toBeNull();
    expect(pupil.closed).toBeNull();
  });

  it('tells pupils the game closed if the object restarted and lost it', async () => {
    const state = new FakeState();
    const room = wake(state);
    const teacher = open(state);
    const pupil = open(state);
    await send(room, teacher, hostJoin);
    await send(room, pupil, pupilJoin);
    vi.clearAllTimers();

    const restarted = wake(state);
    await send(restarted, pupil, { type: 'chant' });
    expect(pupil.last('error')?.message).toMatch(/class game has closed/);
    expect(pupil.closed?.code).toBe(1000);

    // A teacher can then start the same Room Code again.
    const fresh = open(state);
    await send(restarted, fresh, hostJoin);
    expect(fresh.last('welcome')).toMatchObject({ isHost: true, roomCode: 'SUFF' });
  });

  it('answers a close from the browser so the socket finishes closing', async () => {
    const state = new FakeState();
    const ws = open(state);
    await wake(state).webSocketClose(ws as unknown as WebSocket, 1006, '');
    expect(ws.closed?.code).toBe(1000);
  });
});
