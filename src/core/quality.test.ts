import { describe, expect, it } from 'vitest';
import { QualityManager, type QualityState } from './quality';

function run(q: QualityManager, frameMs: number, seconds: number): void {
  const dt = frameMs / 1000;
  for (let t = 0; t < seconds; t += dt) q.sample(frameMs, dt);
}

describe('QualityManager (Chromebook adaptive resolution)', () => {
  it('starts at the device resolution (capped at 1.5x) with outlines on', () => {
    const states: QualityState[] = [];
    const q = new QualityManager('auto', 2, (s) => states.push(s));
    expect(states).toEqual([{ pixelRatio: 1.5, outlines: true, richShading: true }]);
    expect(q.getState()).toEqual({ pixelRatio: 1.5, outlines: true, richShading: true });
  });

  it('never renders above a 1x screen', () => {
    const q = new QualityManager('auto', 1, () => undefined);
    expect(q.getState().pixelRatio).toBe(1);
  });

  it('steps the resolution down when the game runs slowly, and turns outlines off last', () => {
    const states: QualityState[] = [];
    const q = new QualityManager('auto', 1, (s) => states.push(s));
    run(q, 40, 3); // 25 fps
    expect(q.getState().pixelRatio).toBeLessThan(1);
    run(q, 40, 10);
    expect(q.getState()).toEqual({ pixelRatio: 0.75, outlines: false, richShading: false });
    expect(states.length).toBeGreaterThanOrEqual(3);
  });

  it('steps back up after a long spell of smooth frames, but not straight away', () => {
    const q = new QualityManager('auto', 1, () => undefined);
    run(q, 40, 3);
    const lowered = q.getState().pixelRatio;
    run(q, 10, 10); // fast, but still inside the 30 s lock-out
    expect(q.getState().pixelRatio).toBe(lowered);
    run(q, 10, 40);
    expect(q.getState().pixelRatio).toBeGreaterThan(lowered);
  });

  it('keeps fixed settings in Smooth and Sharp modes', () => {
    const smooth = new QualityManager('smooth', 1.5, () => undefined);
    run(smooth, 60, 5);
    expect(smooth.getState()).toEqual({ pixelRatio: 0.8, outlines: false, richShading: false });

    const sharp = new QualityManager('sharp', 1.25, () => undefined);
    run(sharp, 60, 5);
    expect(sharp.getState()).toEqual({ pixelRatio: 1.25, outlines: true, richShading: true });
  });

  it('notifies when the teacher switches mode, and ignores junk frame times', () => {
    const states: QualityState[] = [];
    const q = new QualityManager('sharp', 1, (s) => states.push(s));
    q.setMode('smooth');
    expect(states.at(-1)).toEqual({ pixelRatio: 0.8, outlines: false, richShading: false });
    q.setMode('auto');
    q.sample(Number.NaN, 0.016);
    q.sample(10_000, 0.016);
    expect(q.getState().pixelRatio).toBe(1);
  });

  it('drops rich shading at the first slowdown in auto mode', () => {
    const states: QualityState[] = [];
    const q = new QualityManager('auto', 1, (st) => states.push(st));
    expect(q.getState().richShading).toBe(true);
    for (let i = 0; i < 200 && q.getState().richShading; i += 1) q.sample(60, 0.06);
    expect(q.getState()).toEqual({ pixelRatio: 0.85, outlines: true, richShading: false });
  });
});
