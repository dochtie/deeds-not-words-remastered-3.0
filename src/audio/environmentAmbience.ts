import type { DistrictId, IndoorSceneId, VehicleKind } from '../types/game';
import { bell, knock, noiseBurst, rand, tone } from './synthKit';

/**
 * What the player can currently hear around them. main.ts builds one of these every
 * frame; the engine turns it into a soft, always-on soundscape that sits underneath
 * whichever radio station is playing.
 */
export interface EnvironmentSnapshot {
  district: DistrictId | null;
  indoor: IndoorSceneId | null;
  twilight: boolean;
  /** 0..1 — how many citizens / rally members are close by. */
  crowd: number;
  vehicle: VehicleKind | null;
  /** 0..1 — vehicle speed as a fraction of its top speed. */
  vehicleSpeed: number;
  /** false while a full-screen card (briefing, newspaper, quiz…) is open: ambience ducks. */
  active: boolean;
}

export const ENV_VOLUME = 0.62;

interface DistrictProfile {
  wind: number;
  murmur: number;
  birds: number; // events per minute
  gulls: number;
  horses: number;
  bells: number;
  dogs: number;
  presses: number;
  bellPitch: number;
}

const DISTRICT_PROFILES: Record<DistrictId, DistrictProfile> = {
  princes_parade: { wind: 0.085, murmur: 0.04, birds: 7, gulls: 1.2, horses: 1.4, bells: 0.8, dogs: 0.6, presses: 0, bellPitch: 392 },
  fleet_press: { wind: 0.07, murmur: 0.055, birds: 1, gulls: 1.6, horses: 1.2, bells: 0.6, dogs: 0.4, presses: 2.2, bellPitch: 349 },
  wspu_hq: { wind: 0.07, murmur: 0.05, birds: 3, gulls: 1, horses: 1.4, bells: 0.7, dogs: 0.8, presses: 0, bellPitch: 370 },
  market_square: { wind: 0.06, murmur: 0.085, birds: 1.5, gulls: 1.4, horses: 2.6, bells: 1.4, dogs: 1, presses: 0, bellPitch: 330 },
  royal_mile: { wind: 0.095, murmur: 0.06, birds: 2, gulls: 2, horses: 2.2, bells: 1.1, dogs: 0.6, presses: 0, bellPitch: 294 },
  parliament_square: { wind: 0.08, murmur: 0.075, birds: 1.5, gulls: 1.2, horses: 1.6, bells: 1.6, dogs: 0.4, presses: 0, bellPitch: 262 },
};

interface RoomProfile {
  tone: number;
  toneFreq: number;
  murmur: number;
  murmurFreq: number;
  events: number; // per minute
}

const ROOM_PROFILES: Record<IndoorSceneId, RoomProfile> = {
  parliament: { tone: 0.05, toneFreq: 150, murmur: 0.12, murmurFreq: 420, events: 5 },
  press_cellar: { tone: 0.07, toneFreq: 110, murmur: 0.02, murmurFreq: 600, events: 9 },
  tea_rooms: { tone: 0.04, toneFreq: 190, murmur: 0.08, murmurFreq: 700, events: 10 },
};

interface BedNodes {
  windSrc: AudioBufferSourceNode;
  windFilter: BiquadFilterNode;
  windGain: GainNode;
  windLfo: OscillatorNode;
  windLfoGain: GainNode;
  murmurSrc: AudioBufferSourceNode;
  murmurFilterA: BiquadFilterNode;
  murmurFilterB: BiquadFilterNode;
  murmurGain: GainNode;
  babbleLfoA: OscillatorNode;
  babbleLfoAGain: GainNode;
  babbleLfoB: OscillatorNode;
  babbleLfoBGain: GainNode;
}

interface EngineNodes {
  kind: VehicleKind;
  oscA: OscillatorNode;
  oscB: OscillatorNode;
  filter: BiquadFilterNode;
  gain: GainNode;
  putter: OscillatorNode;
  putterGain: GainNode;
  rumbleSrc: AudioBufferSourceNode | null;
  rumbleFilter: BiquadFilterNode | null;
  rumbleGain: GainNode | null;
}

function setSmooth(param: AudioParam, value: number, now: number, tc: number): void {
  if (typeof param.cancelScheduledValues === 'function') param.cancelScheduledValues(now);
  if (typeof param.setTargetAtTime === 'function') param.setTargetAtTime(value, now, tc);
  else param.value = value;
}

function stopNode(node: AudioScheduledSourceNode | null | undefined): void {
  if (!node) return;
  try {
    node.stop();
  } catch {
    /* already stopped */
  }
  try {
    node.disconnect();
  } catch {
    /* ignore */
  }
}

function disconnectNode(node: AudioNode | null | undefined): void {
  if (!node) return;
  try {
    node.disconnect();
  } catch {
    /* ignore */
  }
}

/** Poisson-ish event timer: returns the seconds until the next event. */
function nextGap(perMinute: number): number {
  if (perMinute <= 0) return Number.POSITIVE_INFINITY;
  const mean = 60 / perMinute;
  return mean * rand(0.55, 1.45);
}

/**
 * Always-on environmental soundscape: wind, street murmur, crowds, birds, gulls,
 * horses, distant church bells and dogs outdoors; room tone plus "hear, hear!",
 * clanking presses or clinking china indoors; and a putter / hum for vehicles.
 */
export class EnvironmentAmbience {
  private readonly ctx: AudioContext;
  private readonly bus: GainNode;
  private readonly white: AudioBuffer | null;
  private readonly brown: AudioBuffer | null;
  private beds: BedNodes | null = null;
  private engine: EngineNodes | null = null;
  private timers = {
    bird: 2,
    gull: 8,
    horse: 6,
    bell: 14,
    dog: 20,
    press: 5,
    owl: 9,
    room: 2,
    tick: 0,
  };
  private lastKey = '';

  constructor(ctx: AudioContext, destination: AudioNode, white: AudioBuffer | null, brown: AudioBuffer | null) {
    this.ctx = ctx;
    this.white = white;
    this.brown = brown;
    this.bus = ctx.createGain();
    this.bus.gain.setValueAtTime(0.0001, ctx.currentTime);
    this.bus.connect(destination);
  }

  update(dt: number, env: EnvironmentSnapshot, allowEvents: boolean): void {
    const ctx = this.ctx;
    const now = ctx.currentTime;
    this.ensureBeds();
    const beds = this.beds;
    if (!beds) return;

    const busTarget = env.active ? ENV_VOLUME : ENV_VOLUME * 0.35;
    setSmooth(this.bus.gain, busTarget, now, 0.4);

    const key = `${env.district ?? '-'}|${env.indoor ?? '-'}|${env.twilight ? 'n' : 'd'}`;
    const changed = key !== this.lastKey;
    this.lastKey = key;

    // --- Continuous beds -----------------------------------------------------
    if (env.indoor) {
      const room = ROOM_PROFILES[env.indoor];
      if (changed) {
        setSmooth(beds.windFilter.frequency, room.toneFreq, now, 0.3);
        setSmooth(beds.murmurFilterA.frequency, room.murmurFreq, now, 0.3);
        setSmooth(beds.murmurFilterB.frequency, room.murmurFreq * 2.4, now, 0.3);
      }
      setSmooth(beds.windGain.gain, room.tone, now, 0.5);
      setSmooth(beds.murmurGain.gain, room.murmur + env.crowd * 0.04, now, 0.5);
    } else {
      const profile = env.district ? DISTRICT_PROFILES[env.district] : DISTRICT_PROFILES.princes_parade;
      if (changed) {
        setSmooth(beds.windFilter.frequency, env.twilight ? 260 : 340, now, 0.6);
        setSmooth(beds.murmurFilterA.frequency, 480, now, 0.6);
        setSmooth(beds.murmurFilterB.frequency, 1250, now, 0.6);
      }
      const twilightScale = env.twilight ? 0.55 : 1;
      setSmooth(beds.windGain.gain, profile.wind * (env.twilight ? 1.25 : 1), now, 0.8);
      setSmooth(beds.murmurGain.gain, (profile.murmur + env.crowd * 0.11) * twilightScale, now, 0.6);
    }

    this.updateEngine(env, now);

    // --- Sporadic events -------------------------------------------------------
    if (!allowEvents) return;
    const t = this.timers;
    const step = Math.min(dt, 0.25);
    t.bird -= step;
    t.gull -= step;
    t.horse -= step;
    t.bell -= step;
    t.dog -= step;
    t.press -= step;
    t.owl -= step;
    t.room -= step;

    if (env.indoor) {
      if (t.room <= 0) {
        this.playRoomEvent(env.indoor, now + 0.02);
        t.room = nextGap(ROOM_PROFILES[env.indoor].events);
      }
    } else {
      const p = env.district ? DISTRICT_PROFILES[env.district] : DISTRICT_PROFILES.princes_parade;
      if (t.bird <= 0) {
        if (!env.twilight) this.birdSong(now + 0.02, env.district === 'princes_parade' ? 1 : 0.7);
        t.bird = nextGap(p.birds);
      }
      if (t.gull <= 0) {
        this.gull(now + 0.02);
        t.gull = nextGap(p.gulls * (env.twilight ? 0.4 : 1));
      }
      if (t.horse <= 0) {
        this.horsePass(now + 0.02);
        t.horse = nextGap(p.horses * (env.twilight ? 0.5 : 1));
      }
      if (t.bell <= 0) {
        this.distantBells(now + 0.02, p.bellPitch);
        t.bell = nextGap(p.bells);
      }
      if (t.dog <= 0) {
        this.dogBark(now + 0.02);
        t.dog = nextGap(p.dogs);
      }
      if (p.presses > 0 && t.press <= 0) {
        this.pressRhythm(now + 0.02, 0.05);
        t.press = nextGap(p.presses);
      }
      if (!env.twilight) {
        t.owl = Math.max(t.owl, 6);
      } else if (t.owl <= 0) {
        this.owl(now + 0.02);
        t.owl = nextGap(3);
      }
    }

    // Bicycle freewheel ticks
    if (env.vehicle === 'bicycle' && env.vehicleSpeed > 0.08) {
      t.tick -= step;
      if (t.tick <= 0) {
        noiseBurst(ctx, this.white, this.bus, now + 0.01, 0.012, 5200, 'highpass', 0.035, 0.7);
        t.tick = 0.22 - env.vehicleSpeed * 0.15;
      }
    }
  }

  /** One footstep. Indoors sounds hollow and wooden; outdoors, stone setts. */
  footstep(indoor: boolean, running: boolean): void {
    const ctx = this.ctx;
    const now = ctx.currentTime + 0.005;
    const vol = running ? 0.075 : 0.055;
    if (indoor) {
      tone(ctx, this.bus, 'sine', rand(150, 175), now, 0.07, vol * 0.9, { endFreq: 95, attack: 0.002 });
      noiseBurst(ctx, this.white, this.bus, now, 0.05, rand(700, 900), 'bandpass', vol * 0.8, 1.6);
    } else {
      tone(ctx, this.bus, 'sine', rand(95, 120), now, 0.05, vol * 0.7, { endFreq: 60, attack: 0.002 });
      noiseBurst(ctx, this.white, this.bus, now, 0.045, rand(1500, 2200), 'bandpass', vol, 0.9);
    }
  }

  stop(): void {
    this.stopBeds();
    this.stopEngine();
  }

  dispose(): void {
    this.stop();
    disconnectNode(this.bus);
  }

  // ---------------------------------------------------------------------------

  private ensureBeds(): void {
    if (this.beds || !this.brown || !this.white) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;

    const windSrc = ctx.createBufferSource();
    windSrc.buffer = this.brown;
    windSrc.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'lowpass';
    windFilter.frequency.setValueAtTime(340, now);
    windFilter.Q.setValueAtTime(0.7, now);
    const windGain = ctx.createGain();
    windGain.gain.setValueAtTime(0.0001, now);
    const windLfo = ctx.createOscillator();
    windLfo.type = 'sine';
    windLfo.frequency.setValueAtTime(0.11, now);
    const windLfoGain = ctx.createGain();
    windLfoGain.gain.setValueAtTime(110, now);
    windLfo.connect(windLfoGain);
    windLfoGain.connect(windFilter.frequency);
    windSrc.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(this.bus);

    const murmurSrc = ctx.createBufferSource();
    murmurSrc.buffer = this.white;
    murmurSrc.loop = true;
    const murmurFilterA = ctx.createBiquadFilter();
    murmurFilterA.type = 'bandpass';
    murmurFilterA.frequency.setValueAtTime(480, now);
    murmurFilterA.Q.setValueAtTime(1.4, now);
    const murmurFilterB = ctx.createBiquadFilter();
    murmurFilterB.type = 'bandpass';
    murmurFilterB.frequency.setValueAtTime(1250, now);
    murmurFilterB.Q.setValueAtTime(2.2, now);
    const murmurGain = ctx.createGain();
    murmurGain.gain.setValueAtTime(0.0001, now);
    // Two "babble" LFOs wobble the vowel formants so the noise reads as far-off voices
    const babbleLfoA = ctx.createOscillator();
    babbleLfoA.type = 'sine';
    babbleLfoA.frequency.setValueAtTime(2.7, now);
    const babbleLfoAGain = ctx.createGain();
    babbleLfoAGain.gain.setValueAtTime(140, now);
    const babbleLfoB = ctx.createOscillator();
    babbleLfoB.type = 'triangle';
    babbleLfoB.frequency.setValueAtTime(4.3, now);
    const babbleLfoBGain = ctx.createGain();
    babbleLfoBGain.gain.setValueAtTime(380, now);
    babbleLfoA.connect(babbleLfoAGain);
    babbleLfoAGain.connect(murmurFilterA.frequency);
    babbleLfoB.connect(babbleLfoBGain);
    babbleLfoBGain.connect(murmurFilterB.frequency);
    murmurSrc.connect(murmurFilterA);
    murmurSrc.connect(murmurFilterB);
    murmurFilterA.connect(murmurGain);
    murmurFilterB.connect(murmurGain);
    murmurGain.connect(this.bus);

    windSrc.start(now);
    windLfo.start(now);
    murmurSrc.start(now, 0.7);
    babbleLfoA.start(now);
    babbleLfoB.start(now);

    this.beds = {
      windSrc,
      windFilter,
      windGain,
      windLfo,
      windLfoGain,
      murmurSrc,
      murmurFilterA,
      murmurFilterB,
      murmurGain,
      babbleLfoA,
      babbleLfoAGain,
      babbleLfoB,
      babbleLfoBGain,
    };
  }

  private stopBeds(): void {
    const b = this.beds;
    if (!b) return;
    this.beds = null;
    this.lastKey = '';
    stopNode(b.windSrc);
    stopNode(b.windLfo);
    stopNode(b.murmurSrc);
    stopNode(b.babbleLfoA);
    stopNode(b.babbleLfoB);
    for (const n of [
      b.windFilter,
      b.windGain,
      b.windLfoGain,
      b.murmurFilterA,
      b.murmurFilterB,
      b.murmurGain,
      b.babbleLfoAGain,
      b.babbleLfoBGain,
    ]) {
      disconnectNode(n);
    }
  }

  private updateEngine(env: EnvironmentSnapshot, now: number): void {
    const wanted = env.vehicle && env.vehicle !== 'bicycle' ? env.vehicle : null;
    if (!wanted) {
      if (this.engine) this.stopEngine();
      return;
    }
    if (this.engine && this.engine.kind !== wanted) this.stopEngine();
    if (!this.engine) this.startEngine(wanted);
    const e = this.engine;
    if (!e) return;

    const s = Math.max(0, Math.min(1, env.vehicleSpeed));
    if (e.kind === 'tram') {
      setSmooth(e.oscA.frequency, 98 + s * 46, now, 0.25);
      setSmooth(e.oscB.frequency, 196 + s * 92, now, 0.25);
      setSmooth(e.gain.gain, 0.025 + s * 0.035, now, 0.3);
      setSmooth(e.putter.frequency, 1.6 + s * 3.5, now, 0.3);
      if (e.rumbleGain) setSmooth(e.rumbleGain.gain, 0.02 + s * 0.06, now, 0.3);
    } else {
      const base = e.kind === 'delivery_van' ? 30 : 38;
      const range = e.kind === 'delivery_van' ? 38 : 52;
      const f = base + s * range;
      setSmooth(e.oscA.frequency, f, now, 0.18);
      setSmooth(e.oscB.frequency, f * 2.01, now, 0.18);
      setSmooth(e.putter.frequency, f * 0.25, now, 0.18);
      setSmooth(e.filter.frequency, 260 + s * 520, now, 0.2);
      setSmooth(e.gain.gain, 0.05 + s * 0.04, now, 0.25);
    }
  }

  private startEngine(kind: VehicleKind): void {
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const oscA = ctx.createOscillator();
    const oscB = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    const putter = ctx.createOscillator();
    const putterGain = ctx.createGain();
    let rumbleSrc: AudioBufferSourceNode | null = null;
    let rumbleFilter: BiquadFilterNode | null = null;
    let rumbleGain: GainNode | null = null;

    gain.gain.setValueAtTime(0.0001, now);
    if (kind === 'tram') {
      oscA.type = 'sine';
      oscB.type = 'triangle';
      oscA.frequency.setValueAtTime(98, now);
      oscB.frequency.setValueAtTime(196, now);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(600, now);
      putter.type = 'sine';
      putter.frequency.setValueAtTime(2, now);
      putterGain.gain.setValueAtTime(0.012, now);
      if (this.brown) {
        rumbleSrc = ctx.createBufferSource();
        rumbleSrc.buffer = this.brown;
        rumbleSrc.loop = true;
        rumbleFilter = ctx.createBiquadFilter();
        rumbleFilter.type = 'lowpass';
        rumbleFilter.frequency.setValueAtTime(180, now);
        rumbleGain = ctx.createGain();
        rumbleGain.gain.setValueAtTime(0.0001, now);
        rumbleSrc.connect(rumbleFilter);
        rumbleFilter.connect(rumbleGain);
        rumbleGain.connect(this.bus);
      }
    } else {
      oscA.type = 'sawtooth';
      oscB.type = 'square';
      oscA.frequency.setValueAtTime(38, now);
      oscB.frequency.setValueAtTime(76, now);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(300, now);
      filter.Q.setValueAtTime(1.4, now);
      putter.type = 'square';
      putter.frequency.setValueAtTime(9, now);
      putterGain.gain.setValueAtTime(0.035, now);
    }

    const bGain = ctx.createGain();
    bGain.gain.setValueAtTime(kind === 'tram' ? 0.5 : 0.35, now);
    oscA.connect(filter);
    oscB.connect(bGain);
    bGain.connect(filter);
    filter.connect(gain);
    putter.connect(putterGain);
    putterGain.connect(gain.gain);
    gain.connect(this.bus);

    oscA.start(now);
    oscB.start(now);
    putter.start(now);
    rumbleSrc?.start(now);

    this.engine = { kind, oscA, oscB, filter, gain, putter, putterGain, rumbleSrc, rumbleFilter, rumbleGain };
  }

  private stopEngine(): void {
    const e = this.engine;
    if (!e) return;
    this.engine = null;
    const now = this.ctx.currentTime;
    setSmooth(e.gain.gain, 0.0001, now, 0.05);
    if (e.rumbleGain) setSmooth(e.rumbleGain.gain, 0.0001, now, 0.05);
    const stopAt = now + 0.25;
    for (const src of [e.oscA, e.oscB, e.putter, e.rumbleSrc]) {
      if (!src) continue;
      try {
        src.stop(stopAt);
      } catch {
        /* ignore */
      }
    }
  }

  // --- Outdoor events ------------------------------------------------------------

  private birdSong(t: number, vol: number): void {
    const ctx = this.ctx;
    const notes = Math.floor(rand(2, 6));
    const base = rand(2600, 3600);
    for (let i = 0; i < notes; i += 1) {
      const start = t + i * rand(0.08, 0.14);
      const f = base * rand(0.9, 1.25);
      tone(ctx, this.bus, 'sine', f, start, rand(0.05, 0.09), 0.022 * vol, { endFreq: f * rand(1.15, 1.45), attack: 0.004 });
    }
  }

  private gull(t: number): void {
    const ctx = this.ctx;
    const calls = Math.floor(rand(1, 4));
    for (let i = 0; i < calls; i += 1) {
      const start = t + i * rand(0.28, 0.4);
      tone(ctx, this.bus, 'sawtooth', rand(1300, 1500), start, 0.26, 0.012, {
        endFreq: rand(800, 950),
        attack: 0.03,
        filterFreq: 1700,
        filterType: 'bandpass',
        filterQ: 4,
      });
    }
  }

  private horsePass(t: number): void {
    const ctx = this.ctx;
    // Hooves approach and fade: a gallop of paired clip-clops over ~3 seconds
    const beats = 12;
    for (let i = 0; i < beats; i += 1) {
      const x = i / (beats - 1);
      const env = Math.sin(Math.PI * x);
      const start = t + i * 0.26;
      const v = 0.012 + env * 0.03;
      noiseBurst(ctx, this.white, this.bus, start, 0.03, rand(700, 860), 'bandpass', v, 3);
      noiseBurst(ctx, this.white, this.bus, start + 0.1, 0.03, rand(620, 780), 'bandpass', v * 0.8, 3);
    }
    // Cart wheels rumbling on the setts
    noiseBurst(ctx, this.brown, this.bus, t, 3.1, 220, 'lowpass', 0.05, 0.8, undefined, 1.2);
  }

  private distantBells(t: number, pitch: number): void {
    const strikes = Math.floor(rand(2, 5));
    for (let i = 0; i < strikes; i += 1) {
      bell(this.ctx, this.bus, pitch, t + i * 1.5, 0.018, 3.2);
    }
  }

  private dogBark(t: number): void {
    const ctx = this.ctx;
    const barks = Math.floor(rand(1, 3));
    for (let i = 0; i < barks; i += 1) {
      const s = t + i * 0.22;
      tone(ctx, this.bus, 'sawtooth', rand(420, 520), s, 0.12, 0.016, {
        endFreq: 300,
        attack: 0.01,
        filterFreq: 900,
        filterType: 'bandpass',
        filterQ: 2,
      });
    }
  }

  private pressRhythm(t: number, vol: number): void {
    const ctx = this.ctx;
    for (let i = 0; i < 6; i += 1) {
      const s = t + i * 0.42;
      tone(ctx, this.bus, 'sine', 120, s, 0.12, vol * 0.6, { endFreq: 45, attack: 0.002 });
      noiseBurst(ctx, this.white, this.bus, s + 0.01, 0.04, 2000, 'bandpass', vol * 0.35, 2);
    }
  }

  private owl(t: number): void {
    const ctx = this.ctx;
    tone(ctx, this.bus, 'sine', 390, t, 0.35, 0.03, { endFreq: 350, attack: 0.08 });
    tone(ctx, this.bus, 'sine', 380, t + 0.55, 0.2, 0.022, { endFreq: 360, attack: 0.05 });
    tone(ctx, this.bus, 'sine', 395, t + 0.8, 0.5, 0.028, { endFreq: 340, attack: 0.08 });
  }

  // --- Indoor events -------------------------------------------------------------

  private playRoomEvent(room: IndoorSceneId, t: number): void {
    const ctx = this.ctx;
    if (room === 'parliament') {
      if (Math.random() < 0.35) {
        // Speaker's gavel / a desk thump
        knock(ctx, this.white, this.bus, t, 0.06, 0.8);
        knock(ctx, this.white, this.bus, t + 0.22, 0.05, 0.8);
      } else {
        // "Hear, hear!" — a swell of low male voices
        for (let v = 0; v < 4; v += 1) {
          const s = t + v * rand(0.02, 0.07);
          const f = rand(105, 150);
          tone(ctx, this.bus, 'sawtooth', f, s, 0.32, 0.016, {
            endFreq: f * 0.92,
            attack: 0.05,
            filterFreq: 600,
            filterType: 'bandpass',
            filterQ: 2.5,
          });
          tone(ctx, this.bus, 'sawtooth', f * 1.05, s + 0.38, 0.4, 0.018, {
            endFreq: f * 0.9,
            attack: 0.05,
            filterFreq: 520,
            filterType: 'bandpass',
            filterQ: 2.5,
          });
        }
        noiseBurst(ctx, this.white, this.bus, t, 0.9, 520, 'bandpass', 0.03, 1.2, undefined, 0.2);
      }
    } else if (room === 'press_cellar') {
      if (Math.random() < 0.5) {
        this.pressRhythm(t, 0.08);
      } else {
        // Metal type tray clank
        for (const [f, g] of [
          [620, 0.04],
          [1460, 0.03],
          [2330, 0.02],
        ] as const) {
          tone(ctx, this.bus, 'triangle', f * rand(0.95, 1.05), t, 0.35, g, { attack: 0.002 });
        }
        noiseBurst(ctx, this.white, this.bus, t, 0.05, 2600, 'bandpass', 0.04, 1.5);
      }
    } else {
      // Tea rooms: china clinks, a spoon stirring, cups on saucers
      const r = Math.random();
      if (r < 0.45) {
        tone(ctx, this.bus, 'sine', rand(2900, 3400), t, 0.25, 0.03, { attack: 0.002 });
        tone(ctx, this.bus, 'sine', rand(4300, 4800), t, 0.18, 0.015, { attack: 0.002 });
      } else if (r < 0.8) {
        for (let i = 0; i < 5; i += 1) {
          tone(ctx, this.bus, 'sine', rand(3800, 4600), t + i * 0.12, 0.08, 0.012, { attack: 0.002 });
        }
      } else {
        tone(ctx, this.bus, 'sine', 1900, t, 0.2, 0.025, { endFreq: 1700, attack: 0.002 });
        noiseBurst(ctx, this.white, this.bus, t, 0.04, 1800, 'bandpass', 0.03, 2);
      }
    }
  }
}
