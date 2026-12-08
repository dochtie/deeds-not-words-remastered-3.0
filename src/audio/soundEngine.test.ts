import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RadioStation, SfxName } from '../types/game';
import { SoundEngine } from './soundEngine';

const ALL_SFX: readonly SfxName[] = [
  'whistle',
  'tram_bell',
  'car_horn',
  'bike_bell',
  'leaflet',
  'megaphone',
  'crowd_cheer',
  'banner_unfurl',
  'newspaper_press',
  'mission_complete',
  'postcard_pickup',
  'chant',
  'glass_shatter',
  'chalk_scrape',
  'disguise_swap',
  'ui_click',
  'page_turn',
  'quiz_correct',
  'quiz_wrong',
  'stamp',
  'unlock_fanfare',
  'citizen_hooray',
  'door_open',
  'rope_pull',
  'typewriter_key',
  'pen_scratch',
  'clock_chime',
];

const ALL_STATIONS: readonly RadioStation[] = [
  'march_of_women',
  'edwardian_ragtime',
  'city_ambience',
  'off',
];

interface ParamEvent {
  op: 'setValueAtTime' | 'linearRampToValueAtTime' | 'exponentialRampToValueAtTime' | 'setTargetAtTime' | 'cancelScheduledValues';
  value?: number;
  time: number;
  timeConstant?: number;
}

class MockAudioParam {
  public value = 1;
  public readonly events: ParamEvent[] = [];

  public setValueAtTime(value: number, time: number): this {
    this.value = value;
    this.events.push({ op: 'setValueAtTime', value, time });
    return this;
  }

  public linearRampToValueAtTime(value: number, time: number): this {
    this.value = value;
    this.events.push({ op: 'linearRampToValueAtTime', value, time });
    return this;
  }

  public exponentialRampToValueAtTime(value: number, time: number): this {
    this.value = value;
    this.events.push({ op: 'exponentialRampToValueAtTime', value, time });
    return this;
  }

  public setTargetAtTime(value: number, time: number, timeConstant: number): this {
    this.value = value;
    this.events.push({ op: 'setTargetAtTime', value, time, timeConstant });
    return this;
  }

  public cancelScheduledValues(time: number): this {
    this.events.push({ op: 'cancelScheduledValues', time });
    return this;
  }
}

class MockAudioNode {
  public readonly connectedTo: unknown[] = [];
  public disconnected = false;

  public connect(dest: unknown): unknown {
    this.connectedTo.push(dest);
    return dest;
  }

  public disconnect(): void {
    this.disconnected = true;
  }
}

class MockGainNode extends MockAudioNode {
  public readonly gain = new MockAudioParam();
}

class MockBiquadFilterNode extends MockAudioNode {
  public type: BiquadFilterType = 'lowpass';
  public readonly frequency = new MockAudioParam();
  public readonly Q = new MockAudioParam();
}

class MockOscillatorNode extends MockAudioNode {
  public type: OscillatorType = 'sine';
  public readonly frequency = new MockAudioParam();
  public startedAt: number | null = null;
  public stoppedAt: number | null = null;

  public start(when = 0): void {
    this.startedAt = when;
  }

  public stop(when = 0): void {
    this.stoppedAt = when;
  }
}

class MockAudioBuffer {
  public readonly sampleRate: number;
  public readonly length: number;
  public readonly numberOfChannels: number;
  private readonly channels: Float32Array[];

  constructor(numberOfChannels: number, length: number, sampleRate: number) {
    this.numberOfChannels = numberOfChannels;
    this.length = length;
    this.sampleRate = sampleRate;
    this.channels = Array.from({ length: numberOfChannels }, () => new Float32Array(length));
  }

  public getChannelData(channel: number): Float32Array {
    return this.channels[channel];
  }
}

class MockBufferSourceNode extends MockAudioNode {
  public buffer: MockAudioBuffer | null = null;
  public loop = false;
  public startedAt: number | null = null;
  public stoppedAt: number | null = null;

  public start(when = 0): void {
    this.startedAt = when;
  }

  public stop(when = 0): void {
    this.stoppedAt = when;
  }
}

class MockAudioContext {
  public static instances: MockAudioContext[] = [];

  public state: AudioContextState = 'suspended';
  public currentTime = 0;
  public sampleRate = 44100;
  public readonly destination = new MockAudioNode();

  public readonly gains: MockGainNode[] = [];
  public readonly oscillators: MockOscillatorNode[] = [];
  public readonly filters: MockBiquadFilterNode[] = [];
  public readonly bufferSources: MockBufferSourceNode[] = [];
  public readonly buffers: MockAudioBuffer[] = [];

  public resumeCalls = 0;
  public closeCalls = 0;

  constructor() {
    MockAudioContext.instances.push(this);
  }

  public createGain(): MockGainNode {
    const node = new MockGainNode();
    this.gains.push(node);
    return node;
  }

  public createOscillator(): MockOscillatorNode {
    const node = new MockOscillatorNode();
    this.oscillators.push(node);
    return node;
  }

  public createBiquadFilter(): MockBiquadFilterNode {
    const node = new MockBiquadFilterNode();
    this.filters.push(node);
    return node;
  }

  public createBuffer(channels: number, length: number, sampleRate: number): MockAudioBuffer {
    const buf = new MockAudioBuffer(channels, length, sampleRate);
    this.buffers.push(buf);
    return buf;
  }

  public createBufferSource(): MockBufferSourceNode {
    const node = new MockBufferSourceNode();
    this.bufferSources.push(node);
    return node;
  }

  public resume(): Promise<void> {
    this.resumeCalls += 1;
    this.state = 'running';
    return Promise.resolve();
  }

  public close(): Promise<void> {
    this.closeCalls += 1;
    this.state = 'closed';
    return Promise.resolve();
  }
}

function setGlobalAudioContext(
  ctor: unknown,
  webkitCtor?: unknown,
): void {
  const g = globalThis as Record<string, unknown>;
  if (ctor === undefined) {
    delete g.AudioContext;
  } else {
    g.AudioContext = ctor;
  }
  if (webkitCtor === undefined) {
    delete g.webkitAudioContext;
  } else {
    g.webkitAudioContext = webkitCtor;
  }
}

describe('SoundEngine — Graceful Fallback Without AudioContext (Node/Headless)', () => {
  beforeEach(() => {
    setGlobalAudioContext(undefined, undefined);
  });

  afterEach(() => {
    setGlobalAudioContext(undefined, undefined);
    vi.restoreAllMocks();
  });

  it('operates safely with zero throws and zero console errors when AudioContext is absent', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const engine = new SoundEngine();
    expect(engine.getStation()).toBe('march_of_women');
    expect(engine.isMuted()).toBe(false);

    expect(() => engine.unlock()).not.toThrow();
    expect(() => engine.unlock()).not.toThrow();

    for (const station of ALL_STATIONS) {
      expect(() => engine.setStation(station)).not.toThrow();
      expect(engine.getStation()).toBe(station);
    }

    expect(() => engine.setMuted(true)).not.toThrow();
    expect(engine.isMuted()).toBe(true);
    expect(() => engine.setMuted(false)).not.toThrow();
    expect(engine.isMuted()).toBe(false);

    expect(() => engine.setPaused(true)).not.toThrow();
    expect(() => engine.setPaused(false)).not.toThrow();

    for (const sfx of ALL_SFX) {
      expect(() => engine.playSfx(sfx)).not.toThrow();
    }

    expect(() => engine.dispose()).not.toThrow();
    expect(() => engine.dispose()).not.toThrow();

    expect(errorSpy).not.toHaveBeenCalled();
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it('degrades gracefully when AudioContext constructor throws in restricted environments', () => {
    class ThrowingAudioContext {
      constructor() {
        throw new Error('NotAllowedError');
      }
    }
    setGlobalAudioContext(ThrowingAudioContext, undefined);

    const engine = new SoundEngine();
    expect(() => engine.unlock()).not.toThrow();
    expect(() => engine.playSfx('whistle')).not.toThrow();
    expect(() => engine.setStation('edwardian_ragtime')).not.toThrow();
    expect(() => engine.dispose()).not.toThrow();
  });
});

describe('SoundEngine — Lazy Unlock, Radio Stations, Classroom Mute, SFX & Lifecycle', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    MockAudioContext.instances = [];
    setGlobalAudioContext(MockAudioContext, undefined);
  });

  afterEach(() => {
    setGlobalAudioContext(undefined, undefined);
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('lazily constructs AudioContext only on unlock() and supports webkitAudioContext fallback', () => {
    const engine = new SoundEngine();
    expect(MockAudioContext.instances).toHaveLength(0);

    // Pre-unlock operations must track state without touching AudioContext
    engine.setStation('edwardian_ragtime');
    engine.setMuted(true);
    engine.playSfx('car_horn');
    expect(MockAudioContext.instances).toHaveLength(0);
    expect(engine.getStation()).toBe('edwardian_ragtime');
    expect(engine.isMuted()).toBe(true);

    // First unlock creates exactly one context, resumes it, and honors pre-unlock muted=true
    engine.unlock();
    expect(MockAudioContext.instances).toHaveLength(1);
    const ctx = MockAudioContext.instances[0];
    expect(ctx.resumeCalls).toBe(1);
    expect(ctx.state).toBe('running');
    // gains[0] is masterGain -> initialized at 0 because muted was set before unlock
    expect(ctx.gains[0].gain.value).toBe(0);

    // Repeated unlock() does not create duplicate contexts
    engine.unlock();
    expect(MockAudioContext.instances).toHaveLength(1);

    engine.dispose();

    // Verify webkitAudioContext fallback when standard AudioContext is absent
    MockAudioContext.instances = [];
    setGlobalAudioContext(undefined, MockAudioContext);
    const webkitEngine = new SoundEngine();
    webkitEngine.unlock();
    expect(MockAudioContext.instances).toHaveLength(1);
    webkitEngine.dispose();
  });

  it('transitions cleanly across all 4 RadioStation values and synthesizes distinct music/ambience', () => {
    const engine = new SoundEngine();
    engine.setStation('off');
    engine.unlock();
    const ctx = MockAudioContext.instances[0];

    // Station 'off' schedules no music timer
    expect(vi.getTimerCount()).toBe(0);
    expect(ctx.oscillators).toHaveLength(0);

    // Station 1: March of the Women (brass + woodwind + tuba + kick/snare)
    engine.setStation('march_of_women');
    expect(engine.getStation()).toBe('march_of_women');
    expect(vi.getTimerCount()).toBe(1);

    ctx.currentTime = 0.25;
    vi.advanceTimersByTime(100);
    const marchOscCount = ctx.oscillators.length;
    const marchNoiseCount = ctx.bufferSources.length;
    expect(marchOscCount).toBeGreaterThan(2);
    expect(marchNoiseCount).toBeGreaterThan(0);

    // Station 2: Edwardian Ragtime (detuned stride piano + syncopated melody)
    engine.setStation('edwardian_ragtime');
    expect(engine.getStation()).toBe('edwardian_ragtime');
    ctx.currentTime = 0.55;
    vi.advanceTimersByTime(100);
    expect(ctx.oscillators.length).toBeGreaterThan(marchOscCount);

    // Station 3: City Ambience (looping brown-noise breeze + LFO + distant clip-clop)
    const sourcesBeforeAmbience = ctx.bufferSources.length;
    engine.setStation('city_ambience');
    expect(engine.getStation()).toBe('city_ambience');
    const windLoopSource = ctx.bufferSources.slice(sourcesBeforeAmbience).find((s) => s.loop);
    expect(windLoopSource).toBeDefined();
    expect(windLoopSource?.startedAt).not.toBeNull();

    // Switching to 'off' stops wind loop and clears scheduler while keeping SFX active
    engine.setStation('off');
    expect(engine.getStation()).toBe('off');
    expect(windLoopSource?.stoppedAt).not.toBeNull();
    expect(vi.getTimerCount()).toBe(0);

    // SFX still work when radio is 'off'
    const oscBeforeSfx = ctx.oscillators.length;
    engine.playSfx('tram_bell');
    expect(ctx.oscillators.length).toBeGreaterThan(oscBeforeSfx);

    // Invalid station is safely ignored
    engine.setStation('invalid_station' as RadioStation);
    expect(engine.getStation()).toBe('off');

    engine.dispose();
  });

  it('zeros masterGain immediately on setMuted(true) and restores on setMuted(false)', () => {
    const engine = new SoundEngine();
    engine.setStation('off');
    engine.unlock();
    const ctx = MockAudioContext.instances[0];
    const masterGain = ctx.gains[0];

    expect(engine.isMuted()).toBe(false);
    expect(masterGain.gain.value).toBeGreaterThan(0);

    // Classroom Mute immediately ramps masterGain to 0
    engine.setMuted(true);
    expect(engine.isMuted()).toBe(true);
    expect(masterGain.gain.value).toBe(0);
    const muteTargetEvent = masterGain.gain.events.find(
      (e) => e.op === 'setTargetAtTime' && e.value === 0,
    );
    expect(muteTargetEvent).toBeDefined();
    expect(muteTargetEvent?.timeConstant).toBeLessThanOrEqual(0.01);

    // While muted, playSfx allocates zero new oscillators
    const oscCountWhileMuted = ctx.oscillators.length;
    engine.playSfx('whistle');
    expect(ctx.oscillators.length).toBe(oscCountWhileMuted);

    // Unmuting restores masterGain and enables SFX again
    engine.setMuted(false);
    expect(engine.isMuted()).toBe(false);
    expect(masterGain.gain.value).toBeGreaterThan(0);

    engine.playSfx('whistle');
    expect(ctx.oscillators.length).toBeGreaterThan(oscCountWhileMuted);

    engine.dispose();
  });

  it('suspends and resumes the lookahead scheduler cleanly on setPaused(true/false) without catch-up burst', () => {
    const engine = new SoundEngine();
    engine.setStation('march_of_women');
    engine.unlock();
    const ctx = MockAudioContext.instances[0];
    const musicGain = ctx.gains[1];

    expect(vi.getTimerCount()).toBe(1);
    const oscBeforePause = ctx.oscillators.length;

    // Pause suspends interval timer and silences musicGain
    engine.setPaused(true);
    expect(vi.getTimerCount()).toBe(0);
    expect(musicGain.gain.value).toBe(0);

    // Simulate tab hidden for 60 seconds — zero new music notes scheduled while paused
    ctx.currentTime += 60;
    vi.advanceTimersByTime(500);
    expect(ctx.oscillators.length).toBe(oscBeforePause);

    // Resume restarts scheduler and restores musicGain without flooding 60s of missed notes
    engine.setPaused(false);
    expect(vi.getTimerCount()).toBe(1);
    expect(musicGain.gain.value).toBeGreaterThan(0);

    // Advance clock smoothly over 1.2s (6 x 0.2s steps) to verify steady resumed lookahead scheduling
    for (let i = 0; i < 6; i += 1) {
      ctx.currentTime += 0.2;
      vi.advanceTimersByTime(50);
    }

    const oscAfterResume = ctx.oscillators.length;
    expect(oscAfterResume).toBeGreaterThan(oscBeforePause);
    // Sanity bound: must NOT have queued 60s worth of notes (> 200 oscillators)
    expect(oscAfterResume - oscBeforePause).toBeLessThan(25);

    // Also verify city_ambience continuous wind bed suspends on pause and restarts on resume
    engine.setStation('city_ambience');
    const firstWind = ctx.bufferSources.find((s) => s.loop);
    expect(firstWind).toBeDefined();
    expect(firstWind?.stoppedAt).toBeNull();

    engine.setPaused(true);
    expect(firstWind?.stoppedAt).not.toBeNull();

    const sourcesBeforeResume = ctx.bufferSources.length;
    engine.setPaused(false);
    const restartedWind = ctx.bufferSources.slice(sourcesBeforeResume).find((s) => s.loop);
    expect(restartedWind).toBeDefined();
    expect(restartedWind?.startedAt).not.toBeNull();

    engine.dispose();
  });

  it('synthesizes audio nodes cleanly for every procedural SFX', () => {
    const engine = new SoundEngine();
    engine.setStation('off');
    engine.unlock();
    const ctx = MockAudioContext.instances[0];

    for (const sfx of ALL_SFX) {
      const oscBefore = ctx.oscillators.length;
      const srcBefore = ctx.bufferSources.length;

      engine.playSfx(sfx);

      const newOscs = ctx.oscillators.slice(oscBefore);
      const newSrcs = ctx.bufferSources.slice(srcBefore);
      const totalSources = newOscs.length + newSrcs.length;

      expect(totalSources, `SFX "${sfx}" should synthesize at least one source node`).toBeGreaterThan(0);

      for (const osc of newOscs) {
        expect(osc.startedAt, `SFX "${sfx}" oscillator must start`).not.toBeNull();
        expect(osc.stoppedAt, `SFX "${sfx}" oscillator must stop`).not.toBeNull();
        expect(osc.stoppedAt!).toBeGreaterThan(osc.startedAt!);
      }
      for (const src of newSrcs) {
        expect(src.startedAt, `SFX "${sfx}" noise source must start`).not.toBeNull();
        expect(src.stoppedAt, `SFX "${sfx}" noise source must stop`).not.toBeNull();
        expect(src.stoppedAt!).toBeGreaterThan(src.startedAt!);
      }
    }

    // Verify specific signature SFX contours
    const oscBeforeHorn = ctx.oscillators.length;
    engine.playSfx('car_horn');
    const hornOsc = ctx.oscillators[oscBeforeHorn];
    const freqOps = hornOsc.frequency.events.filter((e) => e.op === 'exponentialRampToValueAtTime');
    expect(freqOps.length).toBeGreaterThanOrEqual(2);
    expect(freqOps[0].value!).toBeGreaterThan(400); // AHOOGA pitch rise
    expect(freqOps[1].value!).toBeLessThan(250); // AHOOGA pitch drop

    engine.dispose();
  });

  it('drives the environmental soundscape from the frame loop without adding timers', () => {
    const engine = new SoundEngine();
    engine.setStation('off');
    engine.unlock();
    const ctx = MockAudioContext.instances[0];
    expect(vi.getTimerCount()).toBe(0);

    const outdoor = {
      district: 'princes_parade' as const,
      indoor: null,
      twilight: false,
      crowd: 0.5,
      vehicle: null,
      vehicleSpeed: 0,
      active: true,
    };
    const srcBefore = ctx.bufferSources.length;
    for (let i = 0; i < 400; i += 1) {
      ctx.currentTime += 0.1;
      engine.updateEnvironment(0.1, outdoor);
    }
    // Wind + murmur beds loop, and sporadic events (birds, horses, bells…) were scheduled
    const loops = ctx.bufferSources.slice(srcBefore).filter((src) => src.loop);
    expect(loops.length).toBe(2);
    expect(ctx.oscillators.length).toBeGreaterThan(10);
    expect(vi.getTimerCount()).toBe(0);

    // Vehicle engine loop starts for a motorcar and stops when the player gets out
    const oscBeforeCar = ctx.oscillators.length;
    engine.updateEnvironment(0.016, { ...outdoor, vehicle: 'motorcar', vehicleSpeed: 0.6 });
    const engineOscs = ctx.oscillators.slice(oscBeforeCar);
    expect(engineOscs.length).toBeGreaterThanOrEqual(3);
    engine.updateEnvironment(0.016, outdoor);
    expect(engineOscs.every((o) => o.stoppedAt !== null)).toBe(true);

    // Indoor room tones and footsteps
    engine.updateEnvironment(0.016, { ...outdoor, indoor: 'tea_rooms' });
    const oscBeforeStep = ctx.oscillators.length;
    engine.footstep(true, false);
    expect(ctx.oscillators.length).toBeGreaterThan(oscBeforeStep);

    // Pausing stops the looping beds
    engine.setPaused(true);
    expect(loops.every((src) => src.stoppedAt !== null)).toBe(true);

    engine.dispose();
  });

  it('cleans up timers, ambience loops, gain nodes, and AudioContext safely on dispose()', () => {
    const engine = new SoundEngine();
    engine.setStation('city_ambience');
    engine.unlock();
    const ctx = MockAudioContext.instances[0];

    expect(vi.getTimerCount()).toBe(1);
    const windLoop = ctx.bufferSources.find((s) => s.loop);
    expect(windLoop).toBeDefined();

    engine.dispose();

    expect(vi.getTimerCount()).toBe(0);
    expect(windLoop?.stoppedAt).not.toBeNull();
    expect(ctx.gains[0].disconnected).toBe(true);
    expect(ctx.gains[1].disconnected).toBe(true);
    expect(ctx.gains[2].disconnected).toBe(true);
    expect(ctx.closeCalls).toBe(1);
    expect(ctx.state).toBe('closed');

    // Calling dispose() again and invoking methods after dispose is safe and creates zero timers/contexts
    expect(() => engine.dispose()).not.toThrow();
    expect(ctx.closeCalls).toBe(1);

    engine.unlock();
    engine.setStation('march_of_women');
    engine.setMuted(false);
    engine.setPaused(false);
    engine.playSfx('mission_complete');

    expect(MockAudioContext.instances).toHaveLength(1);
    expect(vi.getTimerCount()).toBe(0);
  });
});
