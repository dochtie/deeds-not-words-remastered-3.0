import { describe, expect, it } from 'vitest';
import { ClassroomRoomEngine } from './roomEngine';
import {
  GRAND_MARCH_CHECKPOINTS,
  HIDE_AND_SEEK_RULES,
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

  it('runs Turf War: splits teams and captures districts via chalk/leaflets/chants', () => {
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

    engine.startMode(hostId, 'turf_war', { roundDurationSec: 90 });
    for (let i = 0; i < 45; i += 1) {
      engine.tick(0.1, 1000 + i * 100);
    }

    const snap = engine.getSnapshot();
    const teams = new Set(snap.players.map((p) => p.team));
    expect(teams.has('suffragist')).toBe(true);
    expect(teams.has('suffragette')).toBe(true);

    // Have p1 chalk repeatedly in Princes Parade to capture it
    const p1State = snap.players.find((p) => p.id === p1.playerId)!;
    engine.updatePlayerState(p1.playerId, {
      x: -160,
      z: -160,
      heading: 0,
      speed: 0,
      vehicleKind: null,
      district: 'princes_parade',
    });
    let now = 8000;
    for (let k = 0; k < 5; k += 1) {
      now += 1500;
      engine.handleDeed(p1.playerId, 'chalk', now);
    }
    engine.tick(0.1, now + 100);

    const snap2 = engine.getSnapshot();
    const ctrl = snap2.turfWar!.districtControl.princes_parade;
    expect(Math.abs(ctrl)).toBeGreaterThanOrEqual(50);
    if (p1State.team === 'suffragist') {
      expect(snap2.turfWar!.suffragistDistricts).toBeGreaterThanOrEqual(1);
    } else {
      expect(snap2.turfWar!.suffragetteDistricts).toBeGreaterThanOrEqual(1);
    }
    expect(p2.playerId).toBeDefined();
  });

  it('runs Stop the Press!: picks up Golden Dispatch Bag and allows snatches after cooldown', () => {
    const { engine, hostId } = setupRoom();
    const p1 = engine.joinPlayer({
      name: 'Isla',
      isHost: false,
      outfitStyle: 'blouse_boater',
      sashColor: 'scottish_tartan',
    });
    const p2 = engine.joinPlayer({
      name: 'Rory',
      isHost: false,
      outfitStyle: 'tweed_cap',
      sashColor: 'wspu_tricolour',
    });

    engine.startMode(hostId, 'stop_the_press', { roundDurationSec: 90 });
    for (let i = 0; i < 45; i += 1) {
      engine.tick(0.1, 1000 + i * 100);
    }

    const bag = engine.getSnapshot().stopThePress!;
    expect(bag.carrierId).toBeNull();

    // p1 runs to the bag and grabs it
    engine.updatePlayerState(p1.playerId, {
      x: bag.x,
      z: bag.z,
      heading: 0,
      speed: 5,
      vehicleKind: null,
      district: bag.district,
    });
    engine.tick(0.1, 6000);
    expect(engine.getSnapshot().stopThePress?.carrierId).toBe(p1.playerId);

    // Wait out the 2s steal grace period, then p2 catches up and snatches it
    for (let i = 0; i < 25; i += 1) {
      engine.tick(0.1, 6100 + i * 100);
    }
    engine.updatePlayerState(p2.playerId, {
      x: bag.x + 1.0,
      z: bag.z,
      heading: 0,
      speed: 8,
      vehicleKind: null,
      district: bag.district,
    });
    engine.tick(0.1, 9000);
    const afterSnatch = engine.getSnapshot().stopThePress!;
    expect(afterSnatch.carrierId).toBe(p2.playerId);
    expect(afterSnatch.snatches).toBe(1);
  });

  it('runs King of the Soapbox: awards holding & chant points and relocates stage after 30s', () => {
    const { engine, hostId } = setupRoom();
    const p1 = engine.joinPlayer({
      name: 'Niamh',
      isHost: false,
      outfitStyle: 'fishwife_shawl',
      sashColor: 'gude_cause_gold',
    });

    engine.startMode(hostId, 'king_of_soapbox', { roundDurationSec: 120 });
    for (let i = 0; i < 45; i += 1) {
      engine.tick(0.1, 1000 + i * 100);
    }

    const stage1 = engine.getSnapshot().soapbox!;
    expect(stage1.stageNumber).toBe(1);

    // Move onto Soapbox stage and chant
    engine.updatePlayerState(p1.playerId, {
      x: stage1.x,
      z: stage1.z,
      heading: 0,
      speed: 0,
      vehicleKind: null,
      district: stage1.district,
    });
    engine.handleChant(p1.playerId, 'VOTES FOR WOMEN!', 7000);
    engine.tick(0.2, 7200);
    expect(engine.getSnapshot().players[0].score).toBeGreaterThanOrEqual(25);

    // Advance 31 seconds to trigger police convergence & stage relocation
    for (let i = 0; i < 160; i += 1) {
      engine.tick(0.2, 7400 + i * 200);
    }
    const stage2 = engine.getSnapshot().soapbox!;
    expect(stage2.stageNumber).toBe(2);
    expect(stage2.stageTitle).not.toBe(stage1.stageTitle);
  });

  it('runs the Safety Bicycle Display: scores wheelies and 360s only on a moving bicycle', () => {
    const { engine, hostId } = setupRoom();
    const pupil = engine.joinPlayer({
      name: 'Maisie',
      isHost: false,
      outfitStyle: 'blouse_boater',
      sashColor: 'wspu_tricolour',
    });

    engine.startMode(hostId, 'bike_tricks', { roundDurationSec: 90 });
    expect(engine.getSnapshot().settings.vehiclePolicy).toBe('bicycles_only');
    expect(engine.getSnapshot().bikeTricks).toMatchObject({
      wheelies: 0,
      spins: 0,
      stoppies: 0,
      hops: 0,
    });

    for (let i = 0; i < 45; i += 1) {
      engine.tick(0.1, 1000 + i * 100);
    }
    expect(engine.getSnapshot().phase).toBe('active');

    engine.updatePlayerState(pupil.playerId, {
      x: 10,
      z: 12,
      heading: 0.4,
      speed: 2,
      vehicleKind: null,
      district: 'princes_parade',
    });
    engine.handleTrick(pupil.playerId, 'wheelie', 6000, 8);
    expect(engine.getSnapshot().players.find((p) => p.id === pupil.playerId)?.score).toBe(0);

    engine.updatePlayerState(pupil.playerId, {
      x: 10,
      z: 12,
      heading: 0.4,
      speed: 3,
      vehicleKind: 'bicycle',
      district: 'princes_parade',
      trick: 'wheelie',
      trickAmount: 0.4,
    });
    engine.handleTrick(pupil.playerId, 'wheelie', 6100, 3);
    expect(engine.getSnapshot().players.find((p) => p.id === pupil.playerId)?.score).toBe(0);

    engine.handleTrick(pupil.playerId, 'wheelie', 6200, 8);
    const afterWheelie = engine.getSnapshot();
    const rider = afterWheelie.players.find((p) => p.id === pupil.playerId);
    expect(rider?.score).toBe(20);
    expect(rider?.tags).toBe(1);
    expect(rider?.chantText).toBe('WHEELIE!');
    expect(rider?.trick).toBe('wheelie');
    expect(afterWheelie.bikeTricks).toMatchObject({ wheelies: 1, leaderName: 'Maisie' });

    engine.handleTrick(pupil.playerId, 'wheelie', 6800, 8);
    expect(engine.getSnapshot().bikeTricks?.wheelies).toBe(1);

    engine.handleTrick(pupil.playerId, 'spin', 8000, 6);
    const afterSpin = engine.getSnapshot();
    expect(afterSpin.bikeTricks?.spins).toBe(1);
    expect(afterSpin.players.find((p) => p.id === pupil.playerId)?.score).toBe(55);

    engine.handleTrick(pupil.playerId, 'stoppie', 9000, 5);
    engine.handleTrick(pupil.playerId, 'hop', 9800, 4);
    expect(engine.getSnapshot().bikeTricks).toMatchObject({
      wheelies: 1,
      spins: 1,
      stoppies: 1,
      hops: 1,
    });
    expect(engine.getSnapshot().players.find((p) => p.id === pupil.playerId)?.score).toBe(55 + 25 + 12);

    for (let i = 0; i < 470; i += 1) {
      engine.tick(0.2, 10000 + i * 200);
    }
    const finished = engine.getSnapshot();
    expect(finished.phase).toBe('finished');
    expect(finished.summary?.podium[0]?.name).toBe('Maisie');
    expect(finished.summary?.podium[0]?.statLabel).toContain('4 tricks');
  });

  function activateRound(engine: ClassroomRoomEngine): void {
    for (let i = 0; i < 80; i += 1) {
      engine.tick(0.1, 1000 + i * 100);
      if (engine.getSnapshot().phase === 'active') return;
    }
    throw new Error('round did not become active');
  }

  it('runs Hide and Seek: tucked hiders are harder to find, and the side still hidden wins', () => {
    const { engine, hostId } = setupRoom();
    const hider = engine.joinPlayer({
      name: 'Maisie',
      isHost: false,
      outfitStyle: 'blouse_boater',
      sashColor: 'wspu_tricolour',
    });
    const seeker = engine.joinPlayer({
      name: 'Callum',
      isHost: false,
      outfitStyle: 'tweed_cap',
      sashColor: 'gude_cause_gold',
    });

    engine.startMode(hostId, 'hide_and_seek', { roundDurationSec: 60, startingBobbies: 1 });
    const started = engine.getSnapshot();
    expect(started.phase).toBe('countdown');
    expect(started.settings.vehiclePolicy).toBe('foot_only');
    expect(started.hideAndSeek).toMatchObject({ hidersLeft: 1, seekerCount: 1, hidersFound: 0 });
    const roles = new Map(started.players.map((p) => [p.id, p.role]));
    expect(roles.get(hider.playerId) === 'bobby' || roles.get(seeker.playerId) === 'bobby').toBe(true);
    expect(roles.get(hider.playerId) === 'campaigner' || roles.get(seeker.playerId) === 'campaigner').toBe(
      true,
    );

    const hiderId = roles.get(hider.playerId) === 'campaigner' ? hider.playerId : seeker.playerId;
    const seekerId = hiderId === hider.playerId ? seeker.playerId : hider.playerId;

    activateRound(engine);
    expect(engine.getSnapshot().phase).toBe('active');

    engine.updatePlayerState(hiderId, {
      x: 20,
      z: 20,
      heading: 0,
      speed: 4,
      vehicleKind: null,
      district: 'princes_parade',
      hiding: true,
    });
    engine.updatePlayerState(seekerId, {
      x: 24,
      z: 20,
      heading: 0,
      speed: 2,
      vehicleKind: null,
      district: 'princes_parade',
    });
    engine.tick(0.1, 9000);
    expect(engine.getPlayer(hiderId)?.found).toBe(true);
    expect(engine.getPlayer(hiderId)?.hiding).toBe(false);
    expect(engine.getPlayer(seekerId)?.score).toBe(HIDE_AND_SEEK_RULES.pointsPerFind);
    expect(engine.getPlayer(seekerId)?.tags).toBe(1);
    expect(engine.getSnapshot().phase).toBe('finished');
    expect(engine.getSnapshot().summary?.headline).toContain('SEEKERS WIN');
    expect(engine.getSnapshot().summary?.podium[0]?.statLabel).toContain('1 found');
  });

  it('keeps a tucked, still hider hidden until a seeker is right beside them', () => {
    const { engine, hostId } = setupRoom();
    engine.joinPlayer({
      name: 'Freya',
      isHost: false,
      outfitStyle: 'coat_hat',
      sashColor: 'wspu_tricolour',
    });
    engine.joinPlayer({
      name: 'Hamish',
      isHost: false,
      outfitStyle: 'tweed_cap',
      sashColor: 'gude_cause_gold',
    });
    engine.startMode(hostId, 'hide_and_seek', { roundDurationSec: 90, startingBobbies: 1 });
    activateRound(engine);

    const hider = engine.getSnapshot().players.find((p) => p.role === 'campaigner')!;
    const seekerP = engine.getSnapshot().players.find((p) => p.role === 'bobby')!;

    engine.updatePlayerState(hider.id, {
      x: 40,
      z: -10,
      heading: 0,
      speed: 0,
      vehicleKind: null,
      district: 'market_square',
      hiding: true,
    });
    expect(engine.getPlayer(hider.id)?.hiding).toBe(true);

    engine.updatePlayerState(hider.id, {
      x: 40,
      z: -10,
      heading: 0,
      speed: 4,
      vehicleKind: null,
      district: 'market_square',
      hiding: true,
    });
    expect(engine.getPlayer(hider.id)?.hiding).toBe(false);

    engine.updatePlayerState(hider.id, {
      x: 40,
      z: -10,
      heading: 0,
      speed: 0,
      vehicleKind: null,
      district: 'market_square',
      hiding: true,
    });
    engine.updatePlayerState(seekerP.id, {
      x: 43,
      z: -10,
      heading: 0,
      speed: 1,
      vehicleKind: null,
      district: 'market_square',
    });
    engine.tick(0.2, 12000);
    expect(engine.getPlayer(hider.id)?.found).toBe(false);
    expect(engine.getPlayer(hider.id)?.score).toBeGreaterThan(0);

    engine.updatePlayerState(seekerP.id, {
      x: 41.2,
      z: -10,
      heading: 0,
      speed: 1,
      vehicleKind: null,
      district: 'market_square',
    });
    engine.tick(0.2, 13000);
    expect(engine.getPlayer(hider.id)?.found).toBe(true);
    expect(engine.getSnapshot().hideAndSeek?.hidersFound).toBe(1);
  });

  it('lets hiders win when the bell rings with someone still tucked away', () => {
    const { engine, hostId } = setupRoom();
    engine.joinPlayer({
      name: 'Isla',
      isHost: false,
      outfitStyle: 'blouse_boater',
      sashColor: 'scottish_tartan',
    });
    engine.joinPlayer({
      name: 'Ewan',
      isHost: false,
      outfitStyle: 'tweed_cap',
      sashColor: 'wfl_green_gold',
    });
    engine.startMode(hostId, 'hide_and_seek', { roundDurationSec: 45, startingBobbies: 1 });
    activateRound(engine);

    const hider = engine.getSnapshot().players.find((p) => p.role === 'campaigner')!;
    const seekerP = engine.getSnapshot().players.find((p) => p.role === 'bobby')!;
    engine.updatePlayerState(hider.id, {
      x: -180,
      z: -180,
      heading: 0,
      speed: 0,
      vehicleKind: null,
      district: 'princes_parade',
      hiding: true,
    });
    engine.updatePlayerState(seekerP.id, {
      x: 180,
      z: 170,
      heading: 0,
      speed: 0,
      vehicleKind: null,
      district: 'parliament_square',
    });

    for (let i = 0; i < 240; i += 1) {
      engine.tick(0.2, 20000 + i * 200);
    }
    const finished = engine.getSnapshot();
    expect(finished.phase).toBe('finished');
    expect(finished.summary?.headline).toContain('HIDERS WIN');
    const hiderRow = finished.summary?.podium.find((entry) => entry.id === hider.id);
    expect(hiderRow?.statLabel).toContain('Still hidden');
    expect(hiderRow?.score).toBeGreaterThanOrEqual(HIDE_AND_SEEK_RULES.stillHiddenBonus);
    expect(finished.hideAndSeek?.hidersLeft).toBe(1);
  });

  it('sends a pupil who joins during the search straight onto the seeking side', () => {
    const { engine, hostId } = setupRoom();
    engine.joinPlayer({
      name: 'Ailsa',
      isHost: false,
      outfitStyle: 'graduate_gown',
      sashColor: 'wspu_tricolour',
    });
    engine.startMode(hostId, 'hide_and_seek', { roundDurationSec: 90, startingBobbies: 1 });
    activateRound(engine);
    const late = engine.joinPlayer({
      name: 'Rory',
      isHost: false,
      outfitStyle: 'coat_hat',
      sashColor: 'gude_cause_gold',
    });
    expect(engine.getPlayer(late.playerId)?.role).toBe('bobby');
    expect(engine.getPlayer(late.playerId)?.found).toBe(false);
  });

  it('tucks practice-bot hiders so a teacher can demo the round from the whiteboard', () => {
    const { engine, hostId } = setupRoom();
    engine.addBots(hostId, 4);
    engine.startMode(hostId, 'hide_and_seek', { roundDurationSec: 90, startingBobbies: 1 });
    activateRound(engine);
    engine.tick(0.2, 9000);
    const snap = engine.getSnapshot();
    expect(snap.hideAndSeek?.seekerCount).toBe(1);
    expect((snap.hideAndSeek?.hidersLeft ?? 0) + (snap.hideAndSeek?.hidersFound ?? 0)).toBe(3);
    const hiders = snap.players.filter((p) => p.role === 'campaigner' && !p.found);
    expect(hiders.some((p) => p.hiding)).toBe(true);
  });
});
