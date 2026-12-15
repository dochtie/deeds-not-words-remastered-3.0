import { describe, expect, it } from 'vitest';
import { computeModelFit } from './modelNormalization';

describe('computeModelFit', () => {
  it('scales by targetHeight and grounds bottom at y = 0 while centering X and Z', () => {
    const res = computeModelFit(
      { x: 10, y: 2, z: -4 },
      { x: 14, y: 10, z: 0 },
      { targetHeight: 24 },
    );
    expect(res.scale).toBeCloseTo(3, 5);
    expect(res.fittedSize.x).toBeCloseTo(12, 5);
    expect(res.fittedSize.y).toBeCloseTo(24, 5);
    expect(res.fittedSize.z).toBeCloseTo(12, 5);
    // Center X = 12 -> -12 * 3 = -36; bottom Y = 2 -> -2 * 3 = -6; center Z = -2 -> +6
    expect(res.offset.x).toBeCloseTo(-36, 5);
    expect(res.offset.y).toBeCloseTo(-6, 5);
    expect(res.offset.z).toBeCloseTo(6, 5);
  });

  it('respects maxBox ceiling without distorting aspect ratio', () => {
    const res = computeModelFit(
      { x: -10, y: 0, z: -20 },
      { x: 10, y: 10, z: 20 },
      { targetHeight: 20, maxBox: { z: 24 } },
    );
    // Unclamped scale would be 2.0 (giving Z=80), maxBox.z=24 clamps scale to 24/40 = 0.6
    expect(res.scale).toBeCloseTo(0.6, 5);
    expect(res.fittedSize.z).toBeCloseTo(24, 5);
    expect(res.fittedSize.y).toBeCloseTo(6, 5);
  });

  it('scales vehicles cleanly by targetLength and supports yOffset', () => {
    const res = computeModelFit(
      { x: -0.85, y: -0.1, z: -1.7 },
      { x: 0.85, y: 1.87, z: 1.73 },
      { targetLength: 3.9, yOffset: 0.04 },
    );
    expect(res.fittedSize.z).toBeCloseTo(3.9, 4);
    expect(res.offset.y).toBeCloseTo(0.1 * res.scale + 0.04, 5);
  });
});
