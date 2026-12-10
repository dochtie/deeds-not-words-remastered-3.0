/**
 * Who may join the live classroom server (the relay Worker in worker/src/index.ts).
 *
 * The relay runs ONE class game at a time:
 * - Only the teacher, with the host password, can open (host) a game.
 *   Opening a game with a new Room Code ends any game already running.
 *   Re-opening the same code (a refreshed whiteboard) keeps the game and its pupils.
 * - Pupils can only join the Room Code that is running right now.
 *
 * Local Practice / Multi-Tab mode never reaches the relay, so it needs no password.
 */

export type HostPasswordCheck = 'ok' | 'wrong' | 'not_configured' | 'locked';

export type JoinDecision =
  | { kind: 'reject'; message: string }
  | { kind: 'host'; endRunningGame: boolean }
  | { kind: 'pupil' };

export function decideJoin(params: {
  isHost: boolean;
  roomCode: string;
  /** Only consulted when isHost is true. */
  password: HostPasswordCheck;
  /** Room Code of the game running now, or null when none is. */
  runningRoomCode: string | null;
}): JoinDecision {
  const { isHost, roomCode, password, runningRoomCode } = params;

  if (isHost) {
    switch (password) {
      case 'not_configured':
        return {
          kind: 'reject',
          message: 'Hosting is switched off: no teacher password is set on the live server.',
        };
      case 'locked':
        return {
          kind: 'reject',
          message: 'Too many wrong teacher passwords. Wait a minute, then try again.',
        };
      case 'wrong':
        return { kind: 'reject', message: 'Wrong teacher password.' };
      case 'ok':
        return {
          kind: 'host',
          endRunningGame: runningRoomCode !== null && runningRoomCode !== roomCode,
        };
    }
  }

  if (runningRoomCode === null) {
    return {
      kind: 'reject',
      message: 'No class game is running right now. Wait for your teacher to open the Host Whiteboard.',
    };
  }
  if (roomCode !== runningRoomCode) {
    return {
      kind: 'reject',
      message: `Room ${roomCode} is not running. Check the Room Code on the whiteboard.`,
    };
  }
  return { kind: 'pupil' };
}

/** Compares two passwords without leaking where they differ through timing. */
export async function passwordsMatch(given: string, expected: string): Promise<boolean> {
  const enc = new TextEncoder();
  const [a, b] = await Promise.all([
    crypto.subtle.digest('SHA-256', enc.encode(given)),
    crypto.subtle.digest('SHA-256', enc.encode(expected)),
  ]);
  const x = new Uint8Array(a);
  const y = new Uint8Array(b);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

/** Limits wrong host passwords across the whole server (sliding one-minute window). */
export class HostAttemptLimiter {
  private failures: number[] = [];

  constructor(
    private readonly maxFailures = 20,
    private readonly windowMs = 60_000,
  ) {}

  isLocked(now: number): boolean {
    this.failures = this.failures.filter((t) => now - t < this.windowMs);
    return this.failures.length >= this.maxFailures;
  }

  recordFailure(now: number): void {
    this.failures.push(now);
  }
}
