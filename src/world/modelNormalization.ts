/**
 * Pure bounding-box normalization math for fitting external Sketchfab GLB
 * assets to exact world-metre dimensions and flush grounding at y = 0.
 * Kept Three.js-free so it can be unit-tested cleanly in Node/Vitest.
 */

export interface Vec3Like {
  x: number;
  y: number;
  z: number;
}

export interface ModelFitSpec {
  /** Desired world-space height (Y) in metres. */
  targetHeight?: number;
  /** Desired world-space length (Z) in metres (e.g. for vehicles). */
  targetLength?: number;
  /** Desired world-space width (X) in metres. */
  targetWidth?: number;
  /** Optional bounding box ceiling — uniformly shrinks scale if exceeded. */
  maxBox?: Partial<Vec3Like>;
  /** Extra vertical offset after grounding bottom at y = 0 (metres). */
  yOffset?: number;
}

export interface ModelFitResult {
  scale: number;
  offset: Vec3Like;
  fittedSize: Vec3Like;
}

/**
 * Computes a uniform scale factor and local translation offset so that a model
 * whose rotated bounding box spans `[rawMin, rawMax]` is centered on X and Z,
 * rests its lowest vertex cleanly at `y = yOffset`, and matches the requested
 * target dimension without exceeding `maxBox`.
 */
export function computeModelFit(
  rawMin: Vec3Like,
  rawMax: Vec3Like,
  spec: ModelFitSpec,
): ModelFitResult {
  const sx = Math.max(1e-5, rawMax.x - rawMin.x);
  const sy = Math.max(1e-5, rawMax.y - rawMin.y);
  const sz = Math.max(1e-5, rawMax.z - rawMin.z);

  let scale = 1;
  if (spec.targetHeight && spec.targetHeight > 0) {
    scale = spec.targetHeight / sy;
  } else if (spec.targetLength && spec.targetLength > 0) {
    scale = spec.targetLength / sz;
  } else if (spec.targetWidth && spec.targetWidth > 0) {
    scale = spec.targetWidth / sx;
  }

  if (spec.maxBox) {
    if (spec.maxBox.x && spec.maxBox.x > 0) {
      scale = Math.min(scale, spec.maxBox.x / sx);
    }
    if (spec.maxBox.y && spec.maxBox.y > 0) {
      scale = Math.min(scale, spec.maxBox.y / sy);
    }
    if (spec.maxBox.z && spec.maxBox.z > 0) {
      scale = Math.min(scale, spec.maxBox.z / sz);
    }
  }

  if (!Number.isFinite(scale) || scale <= 0) {
    scale = 1;
  }

  const cx = (rawMin.x + rawMax.x) * 0.5;
  const cz = (rawMin.z + rawMax.z) * 0.5;
  const yOffset = spec.yOffset ?? 0;

  return {
    scale,
    offset: {
      x: -cx * scale,
      y: -rawMin.y * scale + yOffset,
      z: -cz * scale,
    },
    fittedSize: {
      x: sx * scale,
      y: sy * scale,
      z: sz * scale,
    },
  };
}
