import { describe, expect, it } from 'vitest';
import { decideJoin, HostAttemptLimiter, passwordsMatch } from './hostGate';

describe('decideJoin', () => {
  it('lets the teacher open a game with the right password', () => {
    expect(decideJoin({ isHost: true, roomCode: 'VOTE', password: 'ok', runningRoomCode: null })).toEqual({
      kind: 'host',
      endRunningGame: false,
    });
  });

  it('ends the running game when the teacher opens a different code', () => {
    expect(decideJoin({ isHost: true, roomCode: 'MARC', password: 'ok', runningRoomCode: 'VOTE' })).toEqual({
      kind: 'host',
      endRunningGame: true,
    });
  });

  it('keeps the running game when the teacher reopens the same code', () => {
    expect(decideJoin({ isHost: true, roomCode: 'VOTE', password: 'ok', runningRoomCode: 'VOTE' })).toEqual({
      kind: 'host',
      endRunningGame: false,
    });
  });

  it.each(['wrong', 'not_configured', 'locked'] as const)('refuses a host whose password check is %s', (password) => {
    const d = decideJoin({ isHost: true, roomCode: 'VOTE', password, runningRoomCode: 'VOTE' });
    expect(d.kind).toBe('reject');
  });

  it('refuses pupils when no game is running', () => {
    const d = decideJoin({ isHost: false, roomCode: 'VOTE', password: 'wrong', runningRoomCode: null });
    expect(d.kind).toBe('reject');
  });

  it('refuses pupils with a code that is not running', () => {
    const d = decideJoin({ isHost: false, roomCode: 'ABCD', password: 'wrong', runningRoomCode: 'VOTE' });
    expect(d).toEqual({ kind: 'reject', message: 'Room ABCD is not running. Check the Room Code on the whiteboard.' });
  });

  it('lets pupils join the running code without a password', () => {
    expect(decideJoin({ isHost: false, roomCode: 'VOTE', password: 'wrong', runningRoomCode: 'VOTE' })).toEqual({
      kind: 'pupil',
    });
  });
});

describe('passwordsMatch', () => {
  it('matches only identical passwords', async () => {
    expect(await passwordsMatch('Pankhurst-1909', 'Pankhurst-1909')).toBe(true);
    expect(await passwordsMatch('pankhurst-1909', 'Pankhurst-1909')).toBe(false);
    expect(await passwordsMatch('', 'Pankhurst-1909')).toBe(false);
  });
});

describe('HostAttemptLimiter', () => {
  it('locks after too many failures and unlocks after the window', () => {
    const lim = new HostAttemptLimiter(3, 60_000);
    for (let i = 0; i < 3; i++) lim.recordFailure(1000 + i);
    expect(lim.isLocked(2000)).toBe(true);
    expect(lim.isLocked(62_000)).toBe(false);
  });
});
