import { describe, expect, it } from 'vitest';
import { ClassroomRoomEngine } from './roomEngine';
import {
  GRAND_MARCH_CHECKPOINTS,
  generateRoomCode,
  normalizeRoomCode,
  sanitizePlayerName,
  type ServerMessage,
} from './protocol';

describe('Multiplayer Protocol Helpers', () => {
  it('generates readable 4-character room codes without ambiguous chars', () => {
    for (let i = 0; i < 40; i += 1) {
      const code = generateRoomCode(4);
      expect(code).toHaveLength(4);
      expect(code).toMatch(/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{4}$/);
    }
  });

  it('normalizes room codes and sanitizes pupil names safely', () => {
    expect(normalizeRoomCode('  vote-1909! ')).toBe('VOTE19');
    expect(sanitizePlayerName('  Ava <script> ')).toBe('Ava script');
    expect(sanitizePlayerName('   ', 'Fallback')).toBe('Fallback');
  });
});

describe('ClassroomRoomEngine', () => {
  function setupRoom() {
    const effects: Array<{ target: string | 'all'; msg: ServerMessage }> = [];
    const engine = new ClassroomRoomEngine('VOTE', (target, msg) => {
      effects.push({ target, msg });
    });
    const host = engine.joinPlayer({
      name: 'Mr Williams',
      isHost: true,
      outfitStyle: 'coat_hat',
      sashColor: 'wspu_tricolour',
    });
    return { engine, hostId: host.playerId, effects };
  }

  it('supports host + pupil joins and classroom practice bots', () => {
    const { engine, hostId } = setupRoom();
    const p1 = engine.joinPlayer({
      name: 'Ava',
      isHost: false,
      outfitStyle: 'blouse_boater',
      sashColor: 'scottish_tartan',
    });
    expect(p1.isHost).toBe(false);
    expect(engine.getHumanCount()).toBe(1);

    engine.addBots(hostId, 4);
    expect(engine.getPlayerCount()).toBe(5);
    expect(engine.getHumanCount()).toBe(1);

    engine.clearBots(hostId);
    expect(engine.getPlayerCount()).toBe(1);
  });

  it('runs Infection Tag: converts tagged campaigners into Bobbies and crowns Constabulary when all caught', () => {
    const { engine, hostId } = setupRoom();
    const p1 = engine.joinPlayer({
      name: 'Ava',
      isHost: false,
      outfitStyle: 'coat_hat',
      sashColor: 'wspu_tricolour',
    });
    const p2 = engine.joinPlayer({
      name: 'Leo',
      isHost: false,
      outfitStyle: 'tweed_cap',
      sashColor: 'suffragist_r_w_g',
    });

    engine.startMode(hostId, 'infection_tag', {
      roundDurationSec: 90,
      startingBobbies: 1,
    });

    // Advance past 4s countdown
    for (let i = 0; i < 45; i += 1) {
      engine.tick(0.1, 1000 + i * 100);
    }

    const snapAfterStart = engine.getSnapshot();
    expect(snapAfterStart.phase).toBe('active');
    const bobby = snapAfterStart.players.find((p) => p.role === 'bobby');
    const campaigner = snapAfterStart.players.find((p) => p.role === 'campaigner');
    expect(bobby).toBeDefined();
    expect(campaigner).toBeDefined();

    // Move Bobby directly onto Campaigner
    engine.updatePlayerState(bobby!.id, {
      x: campaigner!.x + 0.5,
      z: campaigner!.z,
      heading: 0,
      speed: 8,
      vehicleKind: null,
      district: campaigner!.district,
    });

    engine.tick(0.1, 6000);
    const snapDone = engine.getSnapshot();
    expect(snapDone.phase).toBe('finished');
    expect(snapDone.summary?.headline).toContain('CONSTABULARY WINS');
    expect(snapDone.players.every((p) => p.role === 'bobby')).toBe(true);
    expect(p1.playerId).not.toBe(p2.playerId);
  });

  it('runs Live Class Grand March through all 5 checkpoints to Parliament Steps', () => {
    const { engine, hostId } = setupRoom();
    const p1 = engine.joinPlayer({
      name: 'Isla',
      isHost: false,
      outfitStyle: 'fishwife_shawl',
      sashColor: 'gude_cause_gold',
    });

    engine.startMode(hostId, 'grand_march', { roundDurationSec: 180 });
    for (let i = 0; i < 45; i += 1) {
      engine.tick(0.1, 1000 + i * 100);
    }

    let now = 6000;
    for (let cpIdx = 0; cpIdx < GRAND_MARCH_CHECKPOINTS.length; cpIdx += 1) {
      const cp = GRAND_MARCH_CHECKPOINTS[cpIdx];
      engine.updatePlayerState(p1.playerId, {
        x: cp.pos.x,
        z: cp.pos.z,
        heading: 0,
        speed: 4,
        vehicleKind: null,
        district: cp.district,
      });
      engine.tick(0.1, now);
      // Chant enough times inside the checkpoint
      const req = engine.getSnapshot().grandMarch?.chantsRequired ?? 3;
      for (let c = 0; c < req; c += 1) {
        now += 1000;
        engine.handleChant(p1.playerId, 'VOTES FOR WOMEN!', now);
      }
      engine.tick(0.1, now + 100);
    }

    const finalSnap = engine.getSnapshot();
    expect(finalSnap.phase).toBe('finished');
    expect(finalSnap.grandMarch?.completed).toBe(true);
    expect(finalSnap.summary?.headline).toContain('PETITION DELIVERED');
  });

  it('runs District Rally Blitz and awards points + spawns replacement nodes', () => {
    const { engine, hostId } = setupRoom();
    const p1 = engine.joinPlayer({
      name: 'Callum',
      isHost: false,
      outfitStyle: 'graduate_gown',
      sashColor: 'wfl_green_gold',
    });

    engine.startMode(hostId, 'district_blitz', { roundDurationSec: 90 });
    for (let i = 0; i < 45; i += 1) {
      engine.tick(0.1, 1000 + i * 100);
    }

    const snap1 = engine.getSnapshot();
    expect(snap1.blitzNodes.length).toBe(4);
    const targetNode = snap1.blitzNodes[0];

    engine.updatePlayerState(p1.playerId, {
      x: targetNode.x,
      z: targetNode.z,
      heading: 0,
      speed: 0,
      vehicleKind: null,
      district: targetNode.district,
    });
    engine.handleInteract(p1.playerId, targetNode.id);

    const snap2 = engine.getSnapshot();
    const updatedPlayer = snap2.players.find((p) => p.id === p1.playerId);
    expect(updatedPlayer?.score).toBe(targetNode.points);
    expect(snap2.blitzNodes.length).toBe(4);
    expect(snap2.blitzNodes.find((n) => n.id === targetNode.id)).toBeUndefined();
  });
});
