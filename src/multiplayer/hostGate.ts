/**
 * Who may join the live classroom server (the relay Worker in worker/src/index.ts).
 *
 * The relay runs up to MAX_CLASS_GAMES class games at once, each with its own Room Code:
 * - Only a teacher, with the host password, can open (host) a game.
 *   Reopening a code that is running (a refreshed whiteboard) rejoins that game.
 *   A new code starts a new game while there is a free slot.
 * - A game ends when its teacher has been gone for HOST_GRACE_MS, which frees its slot.
 * - Pupils can only join a Room Code that is running.
 *
 * Local Practice / Multi-Tab mode never reaches the relay, so it needs no password.
 */

export const MAX_CLASS_GAMES = 3;

/** How long a game waits for its teacher to come back before it ends. */
export const HOST_GRACE_MS = 60_000;

export type HostPasswordCheck = 'ok' | 'wrong' | 'not_configured' | 'locked';

export type JoinDecision =
  | { kind: 'reject'; message: string }
  | { kind: 'host'; newGame: boolean }
  | { kind: 'pupil' };

export function decideJoin(params: {
  isHost: boolean;
  roomCode: string;
  /** Only consulted when isHost is true. */
  password: HostPasswordCheck;
  /** Room Codes of the games running now. */
  runningRoomCodes: readonly string[];
  maxGames?: number;
}): JoinDecision {
  const { isHost, roomCode, password, runningRoomCodes } = params;
  const maxGames = params.maxGames ?? MAX_CLASS_GAMES;
  const running = runningRoomCodes.includes(roomCode);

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
        if (running) return { kind: 'host', newGame: false };
        if (runningRoomCodes.length >= maxGames) {
          return {
            kind: 'reject',
            message: `All ${maxGames} class games are in use (${runningRoomCodes.join(', ')}). Rejoin one of those codes, or wait for a teacher to exit: a game closes a minute after its teacher leaves.`,
          };
        }
        return { kind: 'host', newGame: true };
    }
  }

  if (runningRoomCodes.length === 0) {
    return {
      kind: 'reject',
      message: 'No class game is running right now. Wait for your teacher to open the Host Whiteboard.',
    };
  }
  if (!running) {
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
