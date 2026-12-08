import type { RadioStation, SfxName } from '../types/game';

import { EnvironmentAmbience, type EnvironmentSnapshot } from './environmentAmbience';
import { playInteractionSfx } from './interactionSfx';

export type { RadioStation, SfxName };
export type { EnvironmentSnapshot };

const LOOKAHEAD_MS = 50;
const SCHEDULE_AHEAD_SEC = 0.12;
const MASTER_VOLUME = 0.7;
const MUSIC_VOLUME = 0.42;
const SFX_VOLUME = 0.85;
const NOISE_DURATION_SEC = 2.0;

const VALID_STATIONS: ReadonlySet<RadioStation> = new Set([
  'march_of_women',
  'edwardian_ragtime',
  'city_ambience',
  'off',
]);

// MIDI pitch constants for readable Edwardian score tables
const D2 = 38;
const F2 = 41;
const G2 = 43;
const A2 = 45;
const B2 = 47;
const C3 = 48;
const D3 = 50;
const G3 = 55;
const B3 = 59;
const C4 = 60;
const D4 = 62;
const Ds4 = 63;
const E4 = 64;
const F4 = 65;
const Fs4 = 66;
const G4 = 67;
const Gs4 = 68;
const A4 = 69;
const B4 = 71;
const C5 = 72;
const D5 = 74;
const Ds5 = 75;
const E5 = 76;
const F5 = 77;
const Fs5 = 78;
const G5 = 79;
const A5 = 81;
const B5 = 83;
const C6 = 84;

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

interface MarchStep {
  melody?: number;
  melodyDur?: number; // in eighth-note steps
  harmony?: number;
  bass?: number;
  snare?: 'hit' | 'accent' | 'ghost';
  kick?: boolean;
}

/**
 * Station 1: "The March of the Women" (Ethel Smyth, 1911 — public domain)
 * Arranged in G major (4/4 Alla Marcia, 116 BPM -> 8th note = ~0.2586s).
 * 64 eighth-note steps = 8 full bars (two iconic anthem strains).
 */
const MARCH_EIGHTH_SEC = 60 / 116 / 2;
const MARCH_SCORE: readonly MarchStep[] = [
  // Bar 1: "Shout, shout, up with your song!" (G4 half, B4 qtr, D5 qtr)
  { melody: G4, melodyDur: 3.6, harmony: D4, bass: G2, kick: true, snare: 'accent' },
  {},
  { snare: 'hit' },
  { snare: 'ghost' },
  { melody: B4, melodyDur: 1.8, harmony: G4, bass: D3, kick: true },
  {},
  { melody: D5, melodyDur: 1.8, harmony: B4, snare: 'hit' },
  { snare: 'ghost' },

  // Bar 2: D5 dotted-qtr, C5 8th, B4 qtr, A4 qtr
  { melody: D5, melodyDur: 2.7, harmony: B4, bass: G2, kick: true },
  {},
  { snare: 'hit' },
  { melody: C5, melodyDur: 0.9, harmony: A4 },
  { melody: B4, melodyDur: 1.8, harmony: G4, bass: D3, kick: true },
  {},
  { melody: A4, melodyDur: 1.8, harmony: Fs4, snare: 'accent' },
  { snare: 'ghost' },

  // Bar 3: "Cry with the wind, for the dawn is breaking;" (B4, C5, D5, B4)
  { melody: B4, melodyDur: 1.8, harmony: G4, bass: G2, kick: true },
  {},
  { melody: C5, melodyDur: 1.8, harmony: A4, snare: 'hit' },
  {},
  { melody: D5, melodyDur: 1.8, harmony: B4, bass: B2, kick: true },
  {},
  { melody: B4, melodyDur: 1.8, harmony: G4, snare: 'hit' },
  { snare: 'ghost' },

  // Bar 4: A4 half, G4 qtr, D4 pickup
  { melody: A4, melodyDur: 3.6, harmony: Fs4, bass: D3, kick: true },
  {},
  { snare: 'hit' },
  { snare: 'ghost' },
  { melody: G4, melodyDur: 1.8, harmony: D4, bass: G2, kick: true },
  {},
  { melody: D4, melodyDur: 1.6, bass: D3, snare: 'accent' },
  { snare: 'hit' },

  // Bar 5: "March, march, swing you along," (G4 half, B4 qtr, D5 qtr)
  { melody: G4, melodyDur: 3.6, harmony: D4, bass: G2, kick: true, snare: 'accent' },
  {},
  { snare: 'hit' },
  { snare: 'ghost' },
  { melody: B4, melodyDur: 1.8, harmony: G4, bass: D3, kick: true },
  {},
  { melody: D5, melodyDur: 1.8, harmony: B4, snare: 'hit' },
  { snare: 'ghost' },

  // Bar 6: E5 dotted-qtr, D5 8th, C5 qtr, B4 qtr
  { melody: E5, melodyDur: 2.7, harmony: C5, bass: C3, kick: true },
  {},
  { snare: 'hit' },
  { melody: D5, melodyDur: 0.9, harmony: B4 },
  { melody: C5, melodyDur: 1.8, harmony: A4, bass: A2, kick: true },
  {},
  { melody: B4, melodyDur: 1.8, harmony: G4, snare: 'hit' },
  { snare: 'ghost' },

  // Bar 7: "Wide blows our banner, and hope is waking!" (A4, B4, C5, D5)
  { melody: A4, melodyDur: 1.8, harmony: Fs4, bass: D3, kick: true },
  {},
  { melody: B4, melodyDur: 1.8, harmony: G4, snare: 'hit' },
  {},
  { melody: C5, melodyDur: 1.8, harmony: A4, bass: C3, kick: true },
  {},
  { melody: D5, melodyDur: 1.8, harmony: A4, snare: 'hit' },
  { snare: 'ghost' },

  // Bar 8: B4 dotted-half + marching cadence roll
  { melody: B4, melodyDur: 5.4, harmony: G4, bass: G2, kick: true },
  {},
  { snare: 'hit' },
  {},
  { bass: D3, kick: true, snare: 'ghost' },
  { snare: 'ghost' },
  { melody: D5, melodyDur: 1.6, harmony: B4, snare: 'accent' },
  { snare: 'hit' },

  // Bar 9: "Song with its story, dreams with their glory,"
  { melody: D5, melodyDur: 1.8, harmony: B4, bass: G2, kick: true },
  {},
  { melody: E5, melodyDur: 1.8, harmony: C5, snare: 'hit' },
  {},
  { melody: D5, melodyDur: 1.8, harmony: B4, bass: D3, kick: true },
  {},
  { melody: C5, melodyDur: 1.8, harmony: A4, snare: 'hit' },
  { snare: 'ghost' },

  // Bar 10: "Lo! they call, and glad is their word!"
  { melody: B4, melodyDur: 1.8, harmony: G4, bass: G2, kick: true },
  {},
  { melody: C5, melodyDur: 1.8, harmony: A4, snare: 'hit' },
  {},
  { melody: B4, melodyDur: 1.8, harmony: G4, bass: B2, kick: true },
  {},
  { melody: A4, melodyDur: 1.8, harmony: Fs4, snare: 'accent' },
  { snare: 'ghost' },

  // Bar 11: "Loud and louder it swells," (rising brass ascent)
  { melody: G4, melodyDur: 1.8, harmony: D4, bass: G2, kick: true },
  {},
  { melody: A4, melodyDur: 1.8, harmony: Fs4, snare: 'hit' },
  {},
  { melody: B4, melodyDur: 1.8, harmony: G4, bass: B2, kick: true },
  {},
  { melody: C5, melodyDur: 1.8, harmony: A4, snare: 'hit' },
  { snare: 'ghost' },

  // Bar 12: D5 half, G5 half (triumphant peak!)
  { melody: D5, melodyDur: 3.6, harmony: B4, bass: D3, kick: true, snare: 'accent' },
  {},
  { snare: 'hit' },
  { snare: 'ghost' },
  { melody: G5, melodyDur: 3.6, harmony: D5, bass: G2, kick: true, snare: 'accent' },
  {},
  { snare: 'hit' },
  { snare: 'ghost' },

  // Bar 13: "Thunder of freedom, the voice of the Lord!"
  { melody: Fs5, melodyDur: 1.8, harmony: D5, bass: D3, kick: true },
  {},
  { melody: E5, melodyDur: 1.8, harmony: C5, snare: 'hit' },
  {},
  { melody: D5, melodyDur: 1.8, harmony: B4, bass: B2, kick: true },
  {},
  { melody: C5, melodyDur: 1.8, harmony: A4, snare: 'hit' },
  { snare: 'ghost' },

  // Bar 14: B4 qtr, A4 qtr, G4 half
  { melody: B4, melodyDur: 1.8, harmony: G4, bass: G2, kick: true },
  {},
  { melody: A4, melodyDur: 1.8, harmony: Fs4, snare: 'hit' },
  {},
  { melody: G4, melodyDur: 3.6, harmony: D4, bass: G2, kick: true, snare: 'accent' },
  {},
  { bass: D3, snare: 'hit' },
  { snare: 'ghost' },
];

interface RagStep {
  melody?: number;
  melodyDur?: number; // in 16th-note steps
  bass?: number;
  chord?: readonly number[];
  brush?: boolean;
}

/**
 * Station 2: Original jaunty Edwardian parlour ragtime piano in C major
 * Left-hand stride ("oom-pah") + right-hand syncopated melody.
 * 16th-note grid at 100 BPM -> 16th note = 0.15s. 64 steps = 4 bars per phrase (8 bars total = 128 steps).
 */
const RAG_SIXTEENTH_SEC = 60 / 100 / 4;
const C_MAJ = [C4, E4, G4] as const;
const F_MAJ = [C4, F4, A4] as const;
const G7_CHORD = [B3, D4, F4, G4] as const;
const D7_CHORD = [C4, D4, Fs4, A4] as const;
const A7_CHORD = [C4, E4, G4, A4] as const;

const RAGTIME_SCORE: readonly RagStep[] = [
  // Bar 1 (C major stride + syncopated pickup bounce)
  { bass: C3, melody: E5, melodyDur: 1.8 },
  { melody: G5, melodyDur: 0.9 },
  { melody: E5, melodyDur: 1.8 },
  {},
  { chord: C_MAJ, brush: true, melody: C5, melodyDur: 1.6 },
  { melody: D5, melodyDur: 0.9 },
  { melody: Ds5, melodyDur: 0.9 },
  { melody: E5, melodyDur: 2.2 }, // syncopated across beat 3!
  { bass: G2 },
  { melody: G5, melodyDur: 1.4 },
  { melody: E5, melodyDur: 0.9 },
  { melody: C5, melodyDur: 1.4 },
  { chord: C_MAJ, brush: true },
  { melody: D5, melodyDur: 0.9 },
  { melody: E5, melodyDur: 1.4 },
  {},

  // Bar 2 (F major -> C major ragtime turn)
  { bass: F2, melody: F5, melodyDur: 1.6 },
  { melody: A5, melodyDur: 0.9 },
  { melody: F5, melodyDur: 1.6 },
  {},
  { chord: F_MAJ, brush: true, melody: C5, melodyDur: 1.2 },
  { melody: D5, melodyDur: 0.9 },
  { melody: E5, melodyDur: 1.6 },
  { melody: F5, melodyDur: 1.8 },
  { bass: C3 },
  { melody: E5, melodyDur: 1.4 },
  { melody: C5, melodyDur: 0.9 },
  { melody: G4, melodyDur: 1.6 },
  { chord: C_MAJ, brush: true },
  { melody: A4, melodyDur: 0.9 },
  { melody: C5, melodyDur: 1.5 },
  {},

  // Bar 3 (D7 -> G7 chromatic ragtime climb)
  { bass: D2, melody: D5, melodyDur: 1.4 },
  { melody: Fs5, melodyDur: 0.9 },
  { melody: A5, melodyDur: 1.6 },
  {},
  { chord: D7_CHORD, brush: true, melody: Fs5, melodyDur: 1.4 },
  { melody: E5, melodyDur: 0.9 },
  { melody: D5, melodyDur: 1.8 },
  { melody: C5, melodyDur: 1.4 },
  { bass: G2, melody: B4, melodyDur: 1.4 },
  { melody: D5, melodyDur: 0.9 },
  { melody: F5, melodyDur: 1.8 },
  {},
  { chord: G7_CHORD, brush: true, melody: G5, melodyDur: 1.5 },
  { melody: F5, melodyDur: 0.9 },
  { melody: D5, melodyDur: 1.4 },
  {},

  // Bar 4 (C major cadence + jaunty walk-up)
  { bass: C3, melody: E5, melodyDur: 2.2 },
  {},
  { melody: C5, melodyDur: 1.4 },
  { melody: G4, melodyDur: 0.9 },
  { chord: C_MAJ, brush: true, melody: C5, melodyDur: 2.4 },
  {},
  {},
  { melody: Ds4, melodyDur: 0.9 },
  { bass: G2, melody: E4, melodyDur: 1.4 },
  { melody: G4, melodyDur: 0.9 },
  { melody: A4, melodyDur: 1.4 },
  { melody: C5, melodyDur: 0.9 },
  { chord: G7_CHORD, brush: true, melody: D5, melodyDur: 1.6 },
  {},
  { melody: Ds5, melodyDur: 0.9 },
  {},

  // Bar 5 (C major B-strain — playful parlour syncopation)
  { bass: C3, melody: E5, melodyDur: 1.6 },
  { melody: C5, melodyDur: 0.9 },
  { melody: G5, melodyDur: 1.8 },
  {},
  { chord: C_MAJ, brush: true, melody: E5, melodyDur: 1.4 },
  { melody: C5, melodyDur: 0.9 },
  { melody: A4, melodyDur: 1.8 },
  { melody: C5, melodyDur: 1.6 },
  { bass: A2 },
  { melody: E5, melodyDur: 1.4 },
  { melody: G5, melodyDur: 0.9 },
  { melody: E5, melodyDur: 1.6 },
  { chord: A7_CHORD, brush: true, melody: D5, melodyDur: 1.4 },
  { melody: C5, melodyDur: 0.9 },
  { melody: A4, melodyDur: 1.4 },
  {},

  // Bar 6 (D minor / F -> G7 bouncy descent)
  { bass: F2, melody: A5, melodyDur: 1.4 },
  { melody: G5, melodyDur: 0.9 },
  { melody: F5, melodyDur: 1.4 },
  { melody: E5, melodyDur: 0.9 },
  { chord: F_MAJ, brush: true, melody: D5, melodyDur: 1.8 },
  {},
  { melody: C5, melodyDur: 1.4 },
  { melody: A4, melodyDur: 1.4 },
  { bass: G2, melody: B4, melodyDur: 1.4 },
  { melody: C5, melodyDur: 0.9 },
  { melody: D5, melodyDur: 1.4 },
  { melody: F5, melodyDur: 0.9 },
  { chord: G7_CHORD, brush: true, melody: G5, melodyDur: 2.2 },
  {},
  { melody: F5, melodyDur: 0.9 },
  { melody: E5, melodyDur: 0.9 },

  // Bar 7 (C -> G7 ragtime turnaround)
  { bass: C3, melody: G5, melodyDur: 1.6 },
  { melody: E5, melodyDur: 0.9 },
  { melody: C5, melodyDur: 1.4 },
  { melody: D5, melodyDur: 0.9 },
  { chord: C_MAJ, brush: true, melody: E5, melodyDur: 1.6 },
  { melody: G5, melodyDur: 0.9 },
  { melody: A5, melodyDur: 1.8 },
  { melody: G5, melodyDur: 1.4 },
  { bass: G2, melody: F5, melodyDur: 1.4 },
  { melody: E5, melodyDur: 0.9 },
  { melody: D5, melodyDur: 1.4 },
  { melody: B4, melodyDur: 0.9 },
  { chord: G7_CHORD, brush: true, melody: G4, melodyDur: 1.6 },
  { melody: B4, melodyDur: 0.9 },
  { melody: D5, melodyDur: 1.4 },
  {},

  // Bar 8 (Final C resolution + classic Edwardian tag)
  { bass: C3, melody: C5, melodyDur: 2.4 },
  {},
  { melody: G4, melodyDur: 1.4 },
  {},
  { chord: C_MAJ, brush: true, melody: C5, melodyDur: 2.6 },
  {},
  {},
  {},
  { bass: G2, melody: G4, melodyDur: 1.4 },
  { melody: Gs4, melodyDur: 0.9 },
  { melody: A4, melodyDur: 1.4 },
  { melody: B4, melodyDur: 0.9 },
  { chord: G7_CHORD, brush: true, melody: D5, melodyDur: 1.6 },
  {},
  { melody: Ds5, melodyDur: 1.2 },
  {},
];

const AMBIENCE_STEP_SEC = 0.45;

interface AmbienceNodes {
  windSource: AudioBufferSourceNode;
  windFilter: BiquadFilterNode;
  windGain: GainNode;
  lfoOsc: OscillatorNode;
  lfoGain: GainNode;
}

type AudioContextCtor = new () => AudioContext;

function getAudioContextConstructor(): AudioContextCtor | null {
  try {
    const g = globalThis as unknown as {
      AudioContext?: AudioContextCtor;
      webkitAudioContext?: AudioContextCtor;
    };
    return g.AudioContext ?? g.webkitAudioContext ?? null;
  } catch {
    return null;
  }
}

function setParamSmooth(param: AudioParam, value: number, now: number, timeConstant: number): void {
  if (typeof param.cancelScheduledValues === 'function') {
    param.cancelScheduledValues(now);
  }
  if (typeof param.setTargetAtTime === 'function') {
    param.setTargetAtTime(value, now, timeConstant);
  } else {
    param.value = value;
  }
}

function safeDisconnect(node: AudioNode | null | undefined): void {
  if (!node) return;
  try {
    node.disconnect();
  } catch {
    // Ignore disconnect errors during teardown
  }
}

function safeStop(node: AudioScheduledSourceNode | null | undefined): void {
  if (!node) return;
  try {
    node.stop();
  } catch {
    // Node may have already stopped
  }
}

/**
 * Self-contained Web Audio API engine for DEEDS NOT WORDS: 1909.
 * Zero external audio files — 100% procedural Web Audio synthesis.
 * Lazy autoplay-safe initialization on first user gesture via unlock().
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private whiteNoiseBuffer: AudioBuffer | null = null;
  private brownNoiseBuffer: AudioBuffer | null = null;

  private station: RadioStation = 'march_of_women';
  private muted = false;
  private paused = false;
  private disposed = false;

  private schedulerTimer: ReturnType<typeof setInterval> | null = null;
  private nextNoteTime = 0;
  private stepIndex = 0;
  private ambienceNodes: AmbienceNodes | null = null;
  private environment: EnvironmentAmbience | null = null;

  /**
   * Lazily initializes or resumes the Web Audio API context.
   * Safe to call repeatedly on user gestures and safe in Node/headless environments without AudioContext.
   */
  public unlock(): void {
    if (this.disposed) return;

    if (!this.ctx) {
      const Ctor = getAudioContextConstructor();
      if (!Ctor) return;

      try {
        const ctx = new Ctor();
        const masterGain = ctx.createGain();
        const musicGain = ctx.createGain();
        const sfxGain = ctx.createGain();

        const now = ctx.currentTime;
        masterGain.gain.setValueAtTime(this.muted ? 0 : MASTER_VOLUME, now);
        musicGain.gain.setValueAtTime(this.paused ? 0 : MUSIC_VOLUME, now);
        sfxGain.gain.setValueAtTime(SFX_VOLUME, now);

        musicGain.connect(masterGain);
        sfxGain.connect(masterGain);
        masterGain.connect(ctx.destination);

        this.ctx = ctx;
        this.masterGain = masterGain;
        this.musicGain = musicGain;
        this.sfxGain = sfxGain;
        this.whiteNoiseBuffer = this.createNoiseBuffer(ctx, false);
        this.brownNoiseBuffer = this.createNoiseBuffer(ctx, true);
      } catch {
        // Gracefully degrade if AudioContext creation fails in restricted environment
        this.ctx = null;
        this.masterGain = null;
        this.musicGain = null;
        this.sfxGain = null;
        return;
      }
    }

    if (this.ctx.state === 'suspended' && typeof this.ctx.resume === 'function') {
      try {
        const res = this.ctx.resume();
        if (res && typeof res.catch === 'function') {
          res.catch(() => {});
        }
      } catch {
        // Ignore resume rejection prior to real user gesture
      }
    }

    if (!this.paused && this.station !== 'off') {
      this.startStationPlayback();
    }
  }

  public setStation(station: RadioStation): void {
    if (!VALID_STATIONS.has(station)) return;
    const changed = this.station !== station;
    this.station = station;

    if (this.disposed || !this.ctx) return;

    if (station === 'off') {
      this.stopScheduler();
      this.stopAmbienceBed();
      return;
    }

    if (changed) {
      this.stopScheduler();
      this.stopAmbienceBed();
      this.stepIndex = 0;
    }

    if (!this.paused) {
      this.startStationPlayback();
    }
  }

  public getStation(): RadioStation {
    return this.station;
  }

  public setMuted(muted: boolean): void {
    this.muted = Boolean(muted);
    if (this.disposed || !this.ctx || !this.masterGain) return;

    const now = this.ctx.currentTime;
    if (this.muted) {
      setParamSmooth(this.masterGain.gain, 0, now, 0.005);
    } else {
      setParamSmooth(this.masterGain.gain, MASTER_VOLUME, now, 0.015);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  /**
   * Pauses or resumes the background music lookahead scheduler and street ambience
   * (e.g., when browser tab is hidden or gameplay is paused).
   */
  public setPaused(paused: boolean): void {
    this.paused = Boolean(paused);
    if (this.disposed || !this.ctx || !this.musicGain) return;

    const now = this.ctx.currentTime;
    if (this.paused) {
      this.stopScheduler();
      this.stopAmbienceBed();
      this.environment?.stop();
      setParamSmooth(this.musicGain.gain, 0, now, 0.01);
    } else {
      setParamSmooth(this.musicGain.gain, MUSIC_VOLUME, now, 0.02);
      if (this.station !== 'off') {
        this.startStationPlayback();
      }
    }
  }

  /**
   * Plays one of the procedural Edwardian Web Audio sound effects.
   */
  public playSfx(name: SfxName): void {
    if (this.disposed || this.muted || !this.ctx || !this.sfxGain) return;

    const ctx = this.ctx;
    const dest = this.sfxGain;
    const now = ctx.currentTime;

    switch (name) {
      case 'whistle':
        this.synthWhistle(ctx, dest, now);
        break;
      case 'tram_bell':
        this.synthTramBell(ctx, dest, now);
        break;
      case 'car_horn':
        this.synthCarHorn(ctx, dest, now);
        break;
      case 'bike_bell':
        this.synthBikeBell(ctx, dest, now);
        break;
      case 'leaflet':
        this.synthLeaflet(ctx, dest, now);
        break;
      case 'megaphone':
        this.synthMegaphone(ctx, dest, now);
        break;
      case 'crowd_cheer':
        this.synthCrowdCheer(ctx, dest, now);
        break;
      case 'banner_unfurl':
        this.synthBannerUnfurl(ctx, dest, now);
        break;
      case 'newspaper_press':
        this.synthNewspaperPress(ctx, dest, now);
        break;
      case 'mission_complete':
        this.synthMissionComplete(ctx, dest, now);
        break;
      case 'postcard_pickup':
        this.synthPostcardPickup(ctx, dest, now);
        break;
      case 'chant':
        this.synthChant(ctx, dest, now);
        break;
      case 'glass_shatter':
        this.synthGlassShatter(ctx, dest, now);
        break;
      case 'chalk_scrape':
        this.synthChalkScrape(ctx, dest, now);
        break;
      case 'disguise_swap':
        this.synthDisguiseSwap(ctx, dest, now);
        break;
      case 'ui_click':
      case 'page_turn':
      case 'quiz_correct':
      case 'quiz_wrong':
      case 'stamp':
      case 'unlock_fanfare':
      case 'citizen_hooray':
      case 'door_open':
      case 'rope_pull':
      case 'typewriter_key':
      case 'pen_scratch':
      case 'clock_chime':
        playInteractionSfx(name, ctx, dest, this.whiteNoiseBuffer, now);
        break;
      default: {
        const _exhaustive: never = name;
        void _exhaustive;
      }
    }
  }

  /**
   * Drives the always-on environmental soundscape (wind, street murmur, crowds, birds,
   * gulls, horses, bells, indoor room tones and vehicle engines). Called once per frame
   * from the game loop; it runs on the frame clock, so it never adds a timer of its own.
   */
  public updateEnvironment(dt: number, snapshot: EnvironmentSnapshot): void {
    if (this.disposed || this.paused || !this.ctx || !this.masterGain) return;
    if (!this.environment) {
      try {
        this.environment = new EnvironmentAmbience(
          this.ctx,
          this.masterGain,
          this.whiteNoiseBuffer,
          this.brownNoiseBuffer,
        );
      } catch {
        this.environment = null;
        return;
      }
    }
    // Skip one-shot events while muted (saves CPU); the beds stay silent via masterGain.
    this.environment.update(dt, snapshot, !this.muted && this.ctx.state === 'running');
  }

  /** A single footstep (called by the game loop at each stride). */
  public footstep(indoor: boolean, running: boolean): void {
    if (this.disposed || this.paused || this.muted || !this.environment) return;
    this.environment.footstep(indoor, running);
  }

  /**
   * Releases all timers, audio nodes, and closes the AudioContext cleanly.
   */
  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    this.stopScheduler();
    this.stopAmbienceBed();
    this.environment?.dispose();
    this.environment = null;

    safeDisconnect(this.musicGain);
    safeDisconnect(this.sfxGain);
    safeDisconnect(this.masterGain);

    const ctx = this.ctx;
    this.ctx = null;
    this.masterGain = null;
    this.musicGain = null;
    this.sfxGain = null;
    this.whiteNoiseBuffer = null;
    this.brownNoiseBuffer = null;

    if (ctx && typeof ctx.close === 'function' && ctx.state !== 'closed') {
      try {
        const res = ctx.close();
        if (res && typeof res.catch === 'function') {
          res.catch(() => {});
        }
      } catch {
        // Ignore close errors during cleanup
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Radio Lookahead Scheduler & Street Ambience
  // ---------------------------------------------------------------------------

  private startStationPlayback(): void {
    if (this.disposed || this.paused || !this.ctx || this.station === 'off') return;

    if (this.station === 'city_ambience') {
      this.startAmbienceBed();
    } else {
      this.stopAmbienceBed();
    }

    if (this.schedulerTimer === null) {
      this.nextNoteTime = this.ctx.currentTime + 0.04;
      this.tickScheduler();
      this.schedulerTimer = setInterval(() => {
        this.tickScheduler();
      }, LOOKAHEAD_MS);
    }
  }

  private stopScheduler(): void {
    if (this.schedulerTimer !== null) {
      clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
  }

  private tickScheduler(): void {
    if (this.disposed || this.paused || !this.ctx || !this.musicGain || this.station === 'off') {
      return;
    }

    const ctx = this.ctx;
    const now = ctx.currentTime;

    // Prevent burst catch-up if timer drifted or tab resumed after a delay
    if (this.nextNoteTime < now - 0.25) {
      this.nextNoteTime = now + 0.02;
    }

    const horizon = now + SCHEDULE_AHEAD_SEC;
    let safetyLimit = 0;

    while (this.nextNoteTime < horizon && safetyLimit < 16) {
      safetyLimit += 1;
      if (this.station === 'march_of_women') {
        this.scheduleMarchStep(ctx, this.musicGain, this.stepIndex, this.nextNoteTime);
        this.stepIndex = (this.stepIndex + 1) % MARCH_SCORE.length;
        this.nextNoteTime += MARCH_EIGHTH_SEC;
      } else if (this.station === 'edwardian_ragtime') {
        this.scheduleRagtimeStep(ctx, this.musicGain, this.stepIndex, this.nextNoteTime);
        this.stepIndex = (this.stepIndex + 1) % RAGTIME_SCORE.length;
        this.nextNoteTime += RAG_SIXTEENTH_SEC;
      } else if (this.station === 'city_ambience') {
        this.scheduleAmbienceDetail(ctx, this.musicGain, this.stepIndex, this.nextNoteTime);
        this.stepIndex = (this.stepIndex + 1) % 32;
        this.nextNoteTime += AMBIENCE_STEP_SEC;
      } else {
        break;
      }
    }
  }

  private startAmbienceBed(): void {
    if (this.ambienceNodes || !this.ctx || !this.musicGain || !this.brownNoiseBuffer) return;

    const ctx = this.ctx;
    const now = ctx.currentTime;

    const windSource = ctx.createBufferSource();
    windSource.buffer = this.brownNoiseBuffer;
    windSource.loop = true;

    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'lowpass';
    windFilter.frequency.setValueAtTime(280, now);
    windFilter.Q.setValueAtTime(0.9, now);

    // Subtle wind-breeze breathing modulation
    const lfoOsc = ctx.createOscillator();
    lfoOsc.type = 'sine';
    lfoOsc.frequency.setValueAtTime(0.16, now);

    const lfoGain = ctx.createGain();
    lfoGain.gain.setValueAtTime(85, now);

    lfoOsc.connect(lfoGain);
    lfoGain.connect(windFilter.frequency);

    const windGain = ctx.createGain();
    windGain.gain.setValueAtTime(0.001, now);
    windGain.gain.linearRampToValueAtTime(0.24, now + 0.35);

    windSource.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(this.musicGain);

    windSource.start(now);
    lfoOsc.start(now);

    this.ambienceNodes = { windSource, windFilter, windGain, lfoOsc, lfoGain };
  }

  private stopAmbienceBed(): void {
    const nodes = this.ambienceNodes;
    if (!nodes) return;
    this.ambienceNodes = null;

    safeStop(nodes.windSource);
    safeStop(nodes.lfoOsc);
    safeDisconnect(nodes.lfoGain);
    safeDisconnect(nodes.lfoOsc);
    safeDisconnect(nodes.windSource);
    safeDisconnect(nodes.windFilter);
    safeDisconnect(nodes.windGain);
  }

  private scheduleMarchStep(
    ctx: AudioContext,
    dest: AudioNode,
    stepIdx: number,
    time: number,
  ): void {
    const step = MARCH_SCORE[stepIdx];
    if (!step) return;

    if (step.melody !== undefined) {
      const dur = (step.melodyDur ?? 1.8) * MARCH_EIGHTH_SEC;
      this.playBrassVoice(ctx, dest, midiToFreq(step.melody), time, dur, 0.22);
    }

    if (step.harmony !== undefined) {
      const dur = (step.melodyDur ?? 1.8) * MARCH_EIGHTH_SEC;
      this.playWoodwindHarmony(ctx, dest, midiToFreq(step.harmony), time, dur, 0.11);
    }

    if (step.bass !== undefined) {
      this.playTubaBass(ctx, dest, midiToFreq(step.bass), time, MARCH_EIGHTH_SEC * 1.75, 0.24);
    }

    if (step.kick) {
      this.playMarchKick(ctx, dest, time, 0.24);
    }

    if (step.snare) {
      const vol = step.snare === 'accent' ? 0.17 : step.snare === 'hit' ? 0.12 : 0.06;
      this.playMarchSnare(ctx, dest, time, vol);
    }
  }

  private scheduleRagtimeStep(
    ctx: AudioContext,
    dest: AudioNode,
    stepIdx: number,
    time: number,
  ): void {
    const step = RAGTIME_SCORE[stepIdx];
    if (!step) return;

    if (step.bass !== undefined) {
      this.playRagPianoNote(ctx, dest, midiToFreq(step.bass), time, RAG_SIXTEENTH_SEC * 2.4, 0.22, 950);
    }

    if (step.chord) {
      const perNote = 0.095;
      for (const note of step.chord) {
        this.playRagPianoNote(ctx, dest, midiToFreq(note), time, RAG_SIXTEENTH_SEC * 1.4, perNote, 1500);
      }
    }

    if (step.melody !== undefined) {
      const dur = (step.melodyDur ?? 1.4) * RAG_SIXTEENTH_SEC;
      this.playRagPianoNote(ctx, dest, midiToFreq(step.melody), time, dur, 0.19, 2400);
    }

    if (step.brush) {
      this.playNoiseBurst(ctx, dest, time, 0.035, 3800, 'highpass', 0.03);
    }
  }

  private scheduleAmbienceDetail(
    ctx: AudioContext,
    dest: AudioNode,
    stepIdx: number,
    time: number,
  ): void {
    // Distant horse-carriage clip-clop cadence on cobblestones
    if (stepIdx === 2 || stepIdx === 6 || stepIdx === 18 || stepIdx === 22) {
      this.playClipClop(ctx, dest, time, 0.075);
      this.playClipClop(ctx, dest, time + 0.14, 0.055);
    }

    // Subtle distant Edwardian tram clatter / rail hum
    if (stepIdx === 12) {
      this.playNoiseBurst(ctx, dest, time, 0.36, 420, 'bandpass', 0.055);
    }

    // Faint distant brass tram chime
    if (stepIdx === 26) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1180, time);
      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.linearRampToValueAtTime(0.035, time + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.42);
      osc.connect(gain);
      gain.connect(dest);
      osc.start(time);
      osc.stop(time + 0.44);
    }
  }

  // ---------------------------------------------------------------------------
  // Music Instrument Voices
  // ---------------------------------------------------------------------------

  private playBrassVoice(
    ctx: AudioContext,
    dest: AudioNode,
    freq: number,
    time: number,
    dur: number,
    volume: number,
  ): void {
    const osc = ctx.createOscillator();
    const fife = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, time);

    fife.type = 'triangle';
    fife.frequency.setValueAtTime(freq * 2, time);

    const fifeGain = ctx.createGain();
    fifeGain.gain.setValueAtTime(0.18, time);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(950, time);
    filter.frequency.linearRampToValueAtTime(1950, time + Math.min(0.06, dur * 0.35));
    filter.frequency.exponentialRampToValueAtTime(1100, time + dur);
    filter.Q.setValueAtTime(1.2, time);

    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(volume, time + 0.025);
    gain.gain.setValueAtTime(volume * 0.85, time + Math.max(0.03, dur * 0.72));
    gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    osc.connect(filter);
    fife.connect(fifeGain);
    fifeGain.connect(filter);
    filter.connect(gain);
    gain.connect(dest);

    osc.start(time);
    fife.start(time);
    osc.stop(time + dur + 0.02);
    fife.stop(time + dur + 0.02);
  }

  private playWoodwindHarmony(
    ctx: AudioContext,
    dest: AudioNode,
    freq: number,
    time: number,
    dur: number,
    volume: number,
  ): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, time);

    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(volume, time + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    osc.connect(gain);
    gain.connect(dest);

    osc.start(time);
    osc.stop(time + dur + 0.02);
  }

  private playTubaBass(
    ctx: AudioContext,
    dest: AudioNode,
    freq: number,
    time: number,
    dur: number,
    volume: number,
  ): void {
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, time);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(420, time);

    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(volume, time + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(dest);

    osc.start(time);
    osc.stop(time + dur + 0.02);
  }

  private playMarchKick(ctx: AudioContext, dest: AudioNode, time: number, volume: number): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(118, time);
    osc.frequency.exponentialRampToValueAtTime(46, time + 0.12);

    gain.gain.setValueAtTime(volume, time);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.14);

    osc.connect(gain);
    gain.connect(dest);

    osc.start(time);
    osc.stop(time + 0.15);
  }

  private playMarchSnare(ctx: AudioContext, dest: AudioNode, time: number, volume: number): void {
    this.playNoiseBurst(ctx, dest, time, 0.085, 1950, 'bandpass', volume);
  }

  private playRagPianoNote(
    ctx: AudioContext,
    dest: AudioNode,
    freq: number,
    time: number,
    dur: number,
    volume: number,
    cutoffHz: number,
  ): void {
    const main = ctx.createOscillator();
    const detuned = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    // Slightly detuned upright parlour piano warmth
    main.type = 'triangle';
    main.frequency.setValueAtTime(freq, time);

    detuned.type = 'sawtooth';
    detuned.frequency.setValueAtTime(freq * 1.0022, time);

    const detuneGain = ctx.createGain();
    detuneGain.gain.setValueAtTime(0.28, time);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoffHz, time);
    filter.frequency.exponentialRampToValueAtTime(Math.max(360, cutoffHz * 0.35), time + dur);

    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(volume, time + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    main.connect(filter);
    detuned.connect(detuneGain);
    detuneGain.connect(filter);
    filter.connect(gain);
    gain.connect(dest);

    main.start(time);
    detuned.start(time);
    main.stop(time + dur + 0.02);
    detuned.stop(time + dur + 0.02);
  }

  private playClipClop(ctx: AudioContext, dest: AudioNode, time: number, volume: number): void {
    this.playNoiseBurst(ctx, dest, time, 0.032, 780, 'bandpass', volume);
  }

  // ---------------------------------------------------------------------------
  // 12 Procedural Edwardian SFX Synthesizers
  // ---------------------------------------------------------------------------

  /** 1. British Bobby twin-tone pea whistle trill */
  private synthWhistle(ctx: AudioContext, dest: AudioNode, now: number): void {
    const dur = 0.42;
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    const amp = ctx.createGain();

    osc1.type = 'sine';
    osc2.type = 'triangle';
    osc1.frequency.setValueAtTime(2680, now);
    osc1.frequency.linearRampToValueAtTime(2760, now + 0.06);
    osc1.frequency.linearRampToValueAtTime(2580, now + dur);

    osc2.frequency.setValueAtTime(2950, now);
    osc2.frequency.linearRampToValueAtTime(2840, now + dur);

    // Classic pea-ball rattle (~28 Hz pitch/amplitude trill)
    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(28, now);
    lfoGain.gain.setValueAtTime(95, now);
    lfo.connect(lfoGain);
    lfoGain.connect(osc1.frequency);
    lfoGain.connect(osc2.frequency);

    amp.gain.setValueAtTime(0.0001, now);
    amp.gain.linearRampToValueAtTime(0.24, now + 0.02);
    amp.gain.setValueAtTime(0.22, now + dur - 0.08);
    amp.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    osc1.connect(amp);
    osc2.connect(amp);
    amp.connect(dest);

    osc1.start(now);
    osc2.start(now);
    lfo.start(now);
    osc1.stop(now + dur + 0.02);
    osc2.stop(now + dur + 0.02);
    lfo.stop(now + dur + 0.02);

    // Breathy air hiss
    this.playNoiseBurst(ctx, dest, now, dur * 0.85, 3400, 'bandpass', 0.08);
  }

  /** 2. Bright metallic Edwardian tram clang */
  private synthTramBell(ctx: AudioContext, dest: AudioNode, now: number): void {
    const strikeTimes = [now, now + 0.16];
    const partials = [
      { freq: 880, gain: 0.22, dur: 0.52 },
      { freq: 1765, gain: 0.14, dur: 0.42 },
      { freq: 2490, gain: 0.1, dur: 0.3 },
      { freq: 3640, gain: 0.06, dur: 0.2 },
    ];

    for (const t of strikeTimes) {
      for (const p of partials) {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(p.freq, t);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(p.gain, t + 0.004);
        g.gain.exponentialRampToValueAtTime(0.0001, t + p.dur);
        osc.connect(g);
        g.connect(dest);
        osc.start(t);
        osc.stop(t + p.dur + 0.02);
      }
    }
  }

  /** 3. Classic 1910 "AHOOGA!" klaxon pitch sweep */
  private synthCarHorn(ctx: AudioContext, dest: AudioNode, now: number): void {
    const dur = 0.46;
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc1.type = 'sawtooth';
    osc2.type = 'square';

    // Signature AHOOGA upward-then-downward klaxon contour
    osc1.frequency.setValueAtTime(220, now);
    osc1.frequency.exponentialRampToValueAtTime(535, now + 0.14);
    osc1.frequency.setValueAtTime(520, now + 0.21);
    osc1.frequency.exponentialRampToValueAtTime(205, now + dur);

    osc2.frequency.setValueAtTime(330, now);
    osc2.frequency.exponentialRampToValueAtTime(795, now + 0.14);
    osc2.frequency.setValueAtTime(775, now + 0.21);
    osc2.frequency.exponentialRampToValueAtTime(305, now + dur);

    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(980, now);
    filter.Q.setValueAtTime(2.6, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.32, now + 0.025);
    gain.gain.setValueAtTime(0.28, now + 0.34);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(gain);
    gain.connect(dest);

    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + dur + 0.02);
    osc2.stop(now + dur + 0.02);
  }

  /** 4. Crisp twin ring-ring bicycle bell */
  private synthBikeBell(ctx: AudioContext, dest: AudioNode, now: number): void {
    const rings = [now, now + 0.11];
    const partials = [
      { freq: 2220, gain: 0.2, dur: 0.28 },
      { freq: 4480, gain: 0.12, dur: 0.2 },
      { freq: 6150, gain: 0.06, dur: 0.14 },
    ];

    for (const t of rings) {
      for (const p of partials) {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(p.freq, t);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(p.gain, t + 0.003);
        g.gain.exponentialRampToValueAtTime(0.0001, t + p.dur);
        osc.connect(g);
        g.connect(dest);
        osc.start(t);
        osc.stop(t + p.dur + 0.02);
      }
    }
  }

  /** 5. Crisp paper rustle/swoosh */
  private synthLeaflet(ctx: AudioContext, dest: AudioNode, now: number): void {
    this.playNoiseBurst(ctx, dest, now, 0.08, 2600, 'bandpass', 0.22);
    this.playNoiseBurst(ctx, dest, now + 0.055, 0.1, 3400, 'highpass', 0.16);
  }

  /** 6. Filtered brassy rallying megaphone burst */
  private synthMegaphone(ctx: AudioContext, dest: AudioNode, now: number): void {
    const notes = [
      { midi: G4, offset: 0, dur: 0.11 },
      { midi: B4, offset: 0.09, dur: 0.11 },
      { midi: D5, offset: 0.18, dur: 0.2 },
    ];

    for (const n of notes) {
      const t = now + n.offset;
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const g = ctx.createGain();

      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(midiToFreq(n.midi), t);

      // Nasal horn-cone megaphone bandpass resonance
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1250, t);
      filter.Q.setValueAtTime(4.0, t);

      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.32, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t + n.dur);

      osc.connect(filter);
      filter.connect(g);
      g.connect(dest);

      osc.start(t);
      osc.stop(t + n.dur + 0.02);
    }
  }

  /** 7. Warm chordal crowd swell */
  private synthCrowdCheer(ctx: AudioContext, dest: AudioNode, now: number): void {
    const dur = 0.72;
    // Cheering crowd formant noise swell
    if (this.whiteNoiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.whiteNoiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(750, now);
      filter.frequency.linearRampToValueAtTime(1350, now + 0.3);
      filter.frequency.linearRampToValueAtTime(900, now + dur);
      filter.Q.setValueAtTime(1.5, now);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.18, now + 0.18);
      g.gain.exponentialRampToValueAtTime(0.0001, now + dur);

      src.connect(filter);
      filter.connect(g);
      g.connect(dest);
      src.start(now);
      src.stop(now + dur + 0.02);
    }

    // Warm celebratory G major chord swell
    for (const midi of [G4, B4, D5]) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(midiToFreq(midi), now);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.11, now + 0.16);
      g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      osc.connect(g);
      g.connect(dest);
      osc.start(now);
      osc.stop(now + dur + 0.02);
    }
  }

  /** 8. Dramatic cloth snap + rising brass triad */
  private synthBannerUnfurl(ctx: AudioContext, dest: AudioNode, now: number): void {
    // Cloth unfurl snap
    this.playNoiseBurst(ctx, dest, now, 0.14, 900, 'lowpass', 0.34);

    // Heroic rising brass triad
    const triad = [
      { midi: G4, offset: 0.06, dur: 0.18 },
      { midi: B4, offset: 0.16, dur: 0.18 },
      { midi: D5, offset: 0.26, dur: 0.22 },
      { midi: G5, offset: 0.36, dur: 0.34 },
    ];
    for (const n of triad) {
      this.playBrassVoice(ctx, dest, midiToFreq(n.midi), now + n.offset, n.dur, 0.24);
    }
  }

  /** 9. Vintage mechanical printing press clack-whir */
  private synthNewspaperPress(ctx: AudioContext, dest: AudioNode, now: number): void {
    // Two heavy press cylinder impacts + roller whir
    for (const offset of [0, 0.24]) {
      const t = now + offset;
      const thump = ctx.createOscillator();
      const thumpGain = ctx.createGain();
      thump.type = 'sine';
      thump.frequency.setValueAtTime(140, t);
      thump.frequency.exponentialRampToValueAtTime(44, t + 0.11);
      thumpGain.gain.setValueAtTime(0.36, t);
      thumpGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.13);
      thump.connect(thumpGain);
      thumpGain.connect(dest);
      thump.start(t);
      thump.stop(t + 0.14);

      // Metallic press clack
      this.playNoiseBurst(ctx, dest, t + 0.01, 0.055, 2100, 'bandpass', 0.24);
    }

    // Spinning paper roller whir
    this.playNoiseBurst(ctx, dest, now + 0.09, 0.2, 1300, 'bandpass', 0.12);
  }

  /** 10. Triumphant Edwardian fanfare */
  private synthMissionComplete(ctx: AudioContext, dest: AudioNode, now: number): void {
    const melody = [
      { midi: G4, offset: 0.0, dur: 0.16 },
      { midi: B4, offset: 0.14, dur: 0.16 },
      { midi: D5, offset: 0.28, dur: 0.16 },
      { midi: E5, offset: 0.42, dur: 0.16 },
      { midi: G5, offset: 0.56, dur: 0.48 },
    ];

    for (const n of melody) {
      this.playBrassVoice(ctx, dest, midiToFreq(n.midi), now + n.offset, n.dur, 0.24);
    }

    // Harmonising chord on final held note
    for (const harmonyMidi of [B4, D5]) {
      this.playWoodwindHarmony(ctx, dest, midiToFreq(harmonyMidi), now + 0.56, 0.48, 0.14);
    }
  }

  /** 11. Sparkling Edwardian chime arpeggio */
  private synthPostcardPickup(ctx: AudioContext, dest: AudioNode, now: number): void {
    const notes = [C5, E5, G5, B5, C6];
    notes.forEach((midi, idx) => {
      const t = now + idx * 0.065;
      const dur = idx === notes.length - 1 ? 0.34 : 0.2;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(midiToFreq(midi), t);

      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.2, t + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      osc.connect(g);
      g.connect(dest);
      osc.start(t);
      osc.stop(t + dur + 0.02);
    });
  }

  /** 12. Rhythmic rallying drum + unison chord pulse */
  private synthChant(ctx: AudioContext, dest: AudioNode, now: number): void {
    this.playMarchKick(ctx, dest, now, 0.34);
    this.playMarchSnare(ctx, dest, now + 0.04, 0.18);

    for (const midi of [G3, D4, G4, B4]) {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const g = ctx.createGain();

      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(midiToFreq(midi), now);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1400, now);

      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.1, now + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);

      osc.connect(filter);
      filter.connect(g);
      g.connect(dest);

      osc.start(now);
      osc.stop(now + 0.3);
    }
  }

  private synthGlassShatter(ctx: AudioContext, dest: AudioNode, now: number): void {
    // Crisp stone-on-pane crack + sparkling cascading glass tinkles
    this.playNoiseBurst(ctx, dest, now, 0.14, 3400, 'highpass', 0.24);
    this.playNoiseBurst(ctx, dest, now + 0.04, 0.22, 4800, 'bandpass', 0.15);

    const shardFreqs = [2480, 3190, 2860, 3920, 4460];
    for (let i = 0; i < shardFreqs.length; i += 1) {
      const t = now + 0.025 + i * 0.042;
      const osc = ctx.createOscillator();
      osc.type = i % 2 === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(shardFreqs[i], t);
      osc.frequency.exponentialRampToValueAtTime(shardFreqs[i] * 0.78, t + 0.14);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.09, t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);

      osc.connect(g);
      g.connect(dest);
      osc.start(t);
      osc.stop(t + 0.18);
    }
  }

  private synthChalkScrape(ctx: AudioContext, dest: AudioNode, now: number): void {
    // Dry gritty chalk strokes across Edinburgh flagstones
    const strokes = [
      { delay: 0.0, dur: 0.11, freq: 1950 },
      { delay: 0.12, dur: 0.12, freq: 2350 },
      { delay: 0.25, dur: 0.10, freq: 1800 },
    ];
    for (const s of strokes) {
      this.playNoiseBurst(ctx, dest, now + s.delay, s.dur, s.freq, 'bandpass', 0.14);
    }
  }

  private synthDisguiseSwap(ctx: AudioContext, dest: AudioNode, now: number): void {
    // Quick cloth hat-swap rustle followed by a reassuring 2-note stealth chime
    this.playNoiseBurst(ctx, dest, now, 0.14, 1400, 'bandpass', 0.13);
    const notes = [523.25, 659.25]; // C5 -> E5
    for (let i = 0; i < notes.length; i += 1) {
      const t = now + 0.09 + i * 0.085;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(notes[i], t);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.11, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);

      osc.connect(g);
      g.connect(dest);
      osc.start(t);
      osc.stop(t + 0.22);
    }
  }

  // ---------------------------------------------------------------------------
  // Shared Noise Buffer Helpers
  // ---------------------------------------------------------------------------

  private createNoiseBuffer(ctx: AudioContext, brown: boolean): AudioBuffer | null {
    if (typeof ctx.createBuffer !== 'function') return null;

    const sampleRate = ctx.sampleRate || 44100;
    const length = Math.max(1, Math.floor(sampleRate * NOISE_DURATION_SEC));
    const buffer = ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);

    if (!brown) {
      for (let i = 0; i < length; i += 1) {
        data[i] = Math.random() * 2 - 1;
      }
      return buffer;
    }

    // Filtered brown noise for gentle Edwardian street breeze
    let lastOut = 0;
    for (let i = 0; i < length; i += 1) {
      const white = Math.random() * 2 - 1;
      lastOut = (lastOut + 0.02 * white) / 1.02;
      data[i] = Math.max(-1, Math.min(1, lastOut * 3.5));
    }
    return buffer;
  }

  private playNoiseBurst(
    ctx: AudioContext,
    dest: AudioNode,
    time: number,
    dur: number,
    freq: number,
    filterType: BiquadFilterType,
    volume: number,
  ): void {
    if (!this.whiteNoiseBuffer) return;

    const src = ctx.createBufferSource();
    src.buffer = this.whiteNoiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(freq, time);
    filter.Q.setValueAtTime(1.1, time);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(volume, time + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    src.connect(filter);
    filter.connect(g);
    g.connect(dest);

    src.start(time);
    src.stop(time + dur + 0.02);
  }
}
