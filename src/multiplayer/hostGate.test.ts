import { describe, expect, it } from 'vitest';
import { decideJoin, HostAttemptLimiter, MAX_CLASS_GAMES, passwordsMatch } from './hostGate';

describe('decideJoin', () => {
  it('allows three class games at once', () => {
    expect(MAX_CLASS_GAMES).toBe(3);
  });

  it('lets a teacher open a new game with the right password', () => {
    expect(decideJoin({ isHost: true, roomCode: 'VOTE', password: 'ok', runningRoomCodes: [] })).toEqual({
      kind: 'host',
      newGame: true,
    });
  });

  it('starts a second and third game alongside the first', () => {
    expect(decideJoin({ isHost: true, roomCode: 'MARC', password: 'ok', runningRoomCodes: ['VOTE'] })).toEqual({
      kind: 'host',
      newGame: true,
    });
    expect(
      decideJoin({ isHost: true, roomCode: 'BANR', password: 'ok', runningRoomCodes: ['VOTE', 'MARC'] }),
    ).toEqual({ kind: 'host', newGame: true });
  });

  it('refuses a fourth game and names the running codes', () => {
    const d = decideJoin({
      isHost: true,
      roomCode: 'SASH',
      password: 'ok',
      runningRoomCodes: ['VOTE', 'MARC', 'BANR'],
    });
    expect(d.kind).toBe('reject');
    expect(d.kind === 'reject' && d.message).toContain('VOTE, MARC, BANR');
  });

  it('lets a teacher rejoin a running code even when all slots are full', () => {
    expect(
      decideJoin({ isHost: true, roomCode: 'MARC', password: 'ok', runningRoomCodes: ['VOTE', 'MARC', 'BANR'] }),
    ).toEqual({ kind: 'host', newGame: false });
  });

  it.each(['wrong', 'not_configured', 'locked'] as const)('refuses a host whose password check is %s', (password) => {
    const d = decideJoin({ isHost: true, roomCode: 'VOTE', password, runningRoomCodes: ['VOTE'] });
    expect(d.kind).toBe('reject');
  });

  it('refuses pupils when no game is running', () => {
    const d = decideJoin({ isHost: false, roomCode: 'VOTE', password: 'wrong', runningRoomCodes: [] });
    expect(d.kind).toBe('reject');
  });

  it('refuses pupils with a code that is not running', () => {
    const d = decideJoin({ isHost: false, roomCode: 'ABCD', password: 'wrong', runningRoomCodes: ['VOTE', 'MARC'] });
    expect(d).toEqual({ kind: 'reject', message: 'Room ABCD is not running. Check the Room Code on the whiteboard.' });
  });

  it('lets pupils join any running code without a password', () => {
    expect(
      decideJoin({ isHost: false, roomCode: 'MARC', password: 'wrong', runningRoomCodes: ['VOTE', 'MARC'] }),
    ).toEqual({ kind: 'pupil' });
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
