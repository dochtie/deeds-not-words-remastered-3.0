/**
 * Small shared Web Audio building blocks used by the interaction SFX and the
 * environmental ambience layer. Every helper only uses gain, oscillator,
 * biquad-filter and buffer-source nodes so it works on every Chromebook and in
 * the unit-test mock. Every source node it creates is started and stopped.
 */

export interface ToneOptions {
  endFreq?: number;
  attack?: number;
  /** Optional lowpass/bandpass colouring of the tone. */
  filterFreq?: number;
  filterType?: BiquadFilterType;
  filterQ?: number;
  detune?: number;
}

export function tone(
  ctx: AudioContext,
  dest: AudioNode,
  type: OscillatorType,
  freq: number,
  time: number,
  dur: number,
  volume: number,
  opts: ToneOptions = {},
): void {
  const osc = ctx.createOscillator();
  osc.type = type;
  const detuneRatio = opts.detune ? Math.pow(2, opts.detune / 1200) : 1;
  osc.frequency.setValueAtTime(freq * detuneRatio, time);
  if (opts.endFreq !== undefined && opts.endFreq > 0) {
    osc.frequency.exponentialRampToValueAtTime(opts.endFreq * detuneRatio, time + dur);
  }

  const g = ctx.createGain();
  const attack = Math.max(0.002, opts.attack ?? 0.006);
  g.gain.setValueAtTime(0.0001, time);
  g.gain.linearRampToValueAtTime(volume, time + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, time + Math.max(dur, attack + 0.01));

  if (opts.filterFreq) {
    const filter = ctx.createBiquadFilter();
    filter.type = opts.filterType ?? 'lowpass';
    filter.frequency.setValueAtTime(opts.filterFreq, time);
    filter.Q.setValueAtTime(opts.filterQ ?? 0.9, time);
    osc.connect(filter);
    filter.connect(g);
  } else {
    osc.connect(g);
  }
  g.connect(dest);

  osc.start(time);
  osc.stop(time + Math.max(dur, attack + 0.01) + 0.03);
}

export function noiseBurst(
  ctx: AudioContext,
  buffer: AudioBuffer | null,
  dest: AudioNode,
  time: number,
  dur: number,
  freq: number,
  filterType: BiquadFilterType,
  volume: number,
  q = 1.1,
  endFreq?: number,
  attack = 0.005,
): void {
  if (!buffer) return;
  const src = ctx.createBufferSource();
  src.buffer = buffer;

  const filter = ctx.createBiquadFilter();
  filter.type = filterType;
  filter.frequency.setValueAtTime(freq, time);
  if (endFreq !== undefined && endFreq > 0) {
    filter.frequency.exponentialRampToValueAtTime(endFreq, time + dur);
  }
  filter.Q.setValueAtTime(q, time);

  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, time);
  g.gain.linearRampToValueAtTime(volume, time + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, time + Math.max(dur, attack + 0.01));

  src.connect(filter);
  filter.connect(g);
  g.connect(dest);

  // Start at a random offset so repeated bursts never sound identical.
  const offset = buffer.duration > dur + 0.1 ? Math.random() * (buffer.duration - dur - 0.05) : 0;
  src.start(time, offset);
  src.stop(time + Math.max(dur, attack + 0.01) + 0.03);
}

/** Struck bell built from inharmonic partials (church / clock-tower bell). */
export function bell(
  ctx: AudioContext,
  dest: AudioNode,
  freq: number,
  time: number,
  volume: number,
  dur = 2.4,
): void {
  const partials: ReadonlyArray<readonly [number, number, number]> = [
    // ratio, relative gain, relative length
    [0.5, 0.55, 1.0], // hum
    [1.0, 1.0, 0.85], // prime
    [1.19, 0.45, 0.6], // minor third (the "bell" colour)
    [1.5, 0.35, 0.5],
    [2.0, 0.4, 0.45],
    [2.74, 0.18, 0.3],
  ];
  for (const [ratio, rel, len] of partials) {
    tone(ctx, dest, 'sine', freq * ratio, time, dur * len, volume * rel, { attack: 0.004 });
  }
}

/** Short wooden knock (doors, gavels, rope blocks). */
export function knock(
  ctx: AudioContext,
  noise: AudioBuffer | null,
  dest: AudioNode,
  time: number,
  volume: number,
  pitch = 1,
): void {
  tone(ctx, dest, 'sine', 230 * pitch, time, 0.07, volume, { endFreq: 120 * pitch, attack: 0.002 });
  noiseBurst(ctx, noise, dest, time, 0.035, 1300 * pitch, 'bandpass', volume * 0.6, 2.2);
}

/** Deterministic-feeling random range helper. */
export function rand(min: number, max: number): number {
  return min + Math.random() * (max - min);
}
