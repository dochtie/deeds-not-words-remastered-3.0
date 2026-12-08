import type { SfxName } from '../types/game';
import { bell, knock, noiseBurst, rand, tone } from './synthKit';

/** The interaction / UI sounds added in v2.2 (handled outside the original 15). */
export type InteractionSfxName = Extract<
  SfxName,
  | 'ui_click'
  | 'page_turn'
  | 'quiz_correct'
  | 'quiz_wrong'
  | 'stamp'
  | 'unlock_fanfare'
  | 'citizen_hooray'
  | 'door_open'
  | 'rope_pull'
  | 'typewriter_key'
  | 'pen_scratch'
  | 'clock_chime'
>;

function midi(n: number): number {
  return 440 * Math.pow(2, (n - 69) / 12);
}

/** Warm brass-like note: two detuned saws through a lowpass. */
function brassNote(ctx: AudioContext, dest: AudioNode, freq: number, t: number, dur: number, vol: number): void {
  tone(ctx, dest, 'sawtooth', freq, t, dur, vol, { attack: 0.03, filterFreq: freq * 3.2, filterQ: 0.8 });
  tone(ctx, dest, 'sawtooth', freq, t, dur, vol * 0.6, {
    attack: 0.035,
    filterFreq: freq * 2.6,
    detune: 7,
  });
}

export function playInteractionSfx(
  name: InteractionSfxName,
  ctx: AudioContext,
  dest: AudioNode,
  noise: AudioBuffer | null,
  now: number,
): void {
  switch (name) {
    case 'ui_click': {
      // Soft wooden tick: a quiet, pleasant button press
      tone(ctx, dest, 'triangle', 1650, now, 0.035, 0.07, { endFreq: 1200, attack: 0.002 });
      noiseBurst(ctx, noise, dest, now, 0.02, 4200, 'highpass', 0.04, 0.7);
      break;
    }
    case 'page_turn': {
      // Paper swish, then the page settling
      noiseBurst(ctx, noise, dest, now, 0.22, 900, 'bandpass', 0.13, 0.9, 3200, 0.04);
      noiseBurst(ctx, noise, dest, now + 0.17, 0.09, 2400, 'bandpass', 0.07, 1.2);
      break;
    }
    case 'quiz_correct': {
      // Bright rising chime: G5 - B5 - D6, then a shimmer
      const notes = [79, 83, 86];
      notes.forEach((n, i) => {
        const t = now + i * 0.085;
        tone(ctx, dest, 'sine', midi(n), t, 0.5, 0.16, { attack: 0.004 });
        tone(ctx, dest, 'triangle', midi(n + 12), t, 0.25, 0.04, { attack: 0.004 });
      });
      tone(ctx, dest, 'sine', midi(91), now + 0.26, 0.6, 0.05, { attack: 0.01 });
      break;
    }
    case 'quiz_wrong': {
      // Gentle "hmm" — two soft falling notes, never harsh
      tone(ctx, dest, 'triangle', midi(64), now, 0.22, 0.1, { attack: 0.02, filterFreq: 1400 });
      tone(ctx, dest, 'triangle', midi(60), now + 0.18, 0.34, 0.1, { attack: 0.02, filterFreq: 1200 });
      break;
    }
    case 'stamp': {
      // Rubber stamp: wooden handle knock + inked thump + paper slap
      tone(ctx, dest, 'sine', 170, now, 0.16, 0.42, { endFreq: 48, attack: 0.002 });
      noiseBurst(ctx, noise, dest, now, 0.07, 1000, 'lowpass', 0.32, 0.8);
      knock(ctx, noise, dest, now + 0.005, 0.12, 1.4);
      noiseBurst(ctx, noise, dest, now + 0.03, 0.12, 2600, 'bandpass', 0.06, 1.4);
      break;
    }
    case 'unlock_fanfare': {
      // Short heraldic fanfare: C5 E5 G5 C6 + held chord
      const seq: ReadonlyArray<readonly [number, number, number]> = [
        [72, 0.0, 0.14],
        [76, 0.12, 0.14],
        [79, 0.24, 0.14],
        [84, 0.36, 0.55],
      ];
      for (const [n, off, dur] of seq) brassNote(ctx, dest, midi(n), now + off, dur, 0.11);
      tone(ctx, dest, 'triangle', midi(76), now + 0.36, 0.55, 0.06, { attack: 0.03 });
      tone(ctx, dest, 'triangle', midi(79), now + 0.36, 0.55, 0.06, { attack: 0.03 });
      // Sparkle
      for (let i = 0; i < 4; i += 1) {
        tone(ctx, dest, 'sine', midi(91 + (i % 2) * 4), now + 0.4 + i * 0.06, 0.2, 0.03, { attack: 0.003 });
      }
      break;
    }
    case 'citizen_hooray': {
      // A few voices: "hoo-RAY!" — saw voices through vowel formants
      const voices = 3;
      for (let v = 0; v < voices; v += 1) {
        const off = v * 0.045 + rand(0, 0.03);
        const base = rand(170, 260) * (v === 1 ? 1.45 : 1);
        // "hoo"
        tone(ctx, dest, 'sawtooth', base, now + off, 0.16, 0.05, {
          endFreq: base * 1.08,
          attack: 0.03,
          filterFreq: 420,
          filterType: 'bandpass',
          filterQ: 3,
        });
        // "RAY"
        tone(ctx, dest, 'sawtooth', base * 1.32, now + off + 0.15, 0.36, 0.07, {
          endFreq: base * 1.18,
          attack: 0.02,
          filterFreq: 1750,
          filterType: 'bandpass',
          filterQ: 2.2,
        });
        tone(ctx, dest, 'sawtooth', base * 1.32, now + off + 0.15, 0.34, 0.05, {
          endFreq: base * 1.2,
          attack: 0.02,
          filterFreq: 620,
          filterType: 'bandpass',
          filterQ: 2.6,
        });
      }
      noiseBurst(ctx, noise, dest, now + 0.12, 0.42, 1500, 'bandpass', 0.05, 0.9);
      break;
    }
    case 'door_open': {
      // Latch click, creaky hinge, soft thud of the door stop
      knock(ctx, noise, dest, now, 0.08, 1.8);
      tone(ctx, dest, 'sawtooth', 95, now + 0.06, 0.55, 0.05, {
        endFreq: 140,
        attack: 0.05,
        filterFreq: 900,
        filterType: 'bandpass',
        filterQ: 7,
      });
      tone(ctx, dest, 'sawtooth', 120, now + 0.18, 0.4, 0.035, {
        endFreq: 85,
        attack: 0.05,
        filterFreq: 1250,
        filterType: 'bandpass',
        filterQ: 8,
      });
      noiseBurst(ctx, noise, dest, now + 0.05, 0.5, 400, 'lowpass', 0.05, 0.7);
      break;
    }
    case 'rope_pull': {
      // Hemp rope through a pulley: swish + block creak + flap
      noiseBurst(ctx, noise, dest, now, 0.18, 600, 'bandpass', 0.16, 1.1, 1500, 0.02);
      tone(ctx, dest, 'sawtooth', 210, now + 0.04, 0.14, 0.04, {
        endFreq: 290,
        attack: 0.01,
        filterFreq: 1100,
        filterType: 'bandpass',
        filterQ: 6,
      });
      knock(ctx, noise, dest, now + 0.16, 0.07, 0.9);
      break;
    }
    case 'typewriter_key': {
      // Crisp type-bar strike
      noiseBurst(ctx, noise, dest, now, 0.025, 3200, 'highpass', 0.16, 0.8);
      tone(ctx, dest, 'square', rand(380, 460), now, 0.03, 0.035, { endFreq: 180, attack: 0.001, filterFreq: 1800 });
      break;
    }
    case 'pen_scratch': {
      // Dip pen nib scratching across paper (three quick strokes)
      for (let i = 0; i < 3; i += 1) {
        const t = now + i * rand(0.07, 0.1);
        noiseBurst(ctx, noise, dest, t, rand(0.05, 0.08), rand(3200, 4300), 'bandpass', 0.06, 4);
      }
      break;
    }
    case 'clock_chime': {
      // Two strikes of a tower bell
      bell(ctx, dest, 392, now, 0.07, 2.2);
      bell(ctx, dest, 330, now + 0.65, 0.07, 2.6);
      break;
    }
    default: {
      const exhaustive: never = name;
      void exhaustive;
    }
  }
}
