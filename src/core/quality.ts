import type { GraphicsQuality } from '../types/game';

/**
 * Chromebook-friendly graphics quality manager.
 *
 * - 'sharp'  : fixed full resolution (device pixel ratio, capped at 1.5) + ink outlines.
 * - 'smooth' : fixed reduced resolution (0.8x) and no outlines — for the slowest machines.
 * - 'auto'   : starts sharp and steps the render resolution down when the frame rate
 *              drops below ~40 fps, and back up again when there is plenty of headroom.
 *              Outlines switch off automatically at the lowest step.
 *
 * `richShading` (shadows, reflections & bumpy normal-mapped stone) is on for 'sharp' and for
 * 'auto' at its starting step. The first slowdown in 'auto' switches it off, because on
 * Chromebook GPUs it costs more per pixel than anything else; 'smooth' never uses it.
 */

export const AUTO_PIXEL_RATIO_STEPS: readonly number[] = [1.5, 1.25, 1.0, 0.85, 0.75];
const SMOOTH_PIXEL_RATIO = 0.8;
const SLOW_FRAME_MS = 25; // < 40 fps
const FAST_FRAME_MS = 17.6; // > ~57 fps
const STEP_DOWN_AFTER_SEC = 1.5;
const STEP_UP_AFTER_SEC = 6;
const STEP_UP_LOCKOUT_SEC = 30;

export interface QualityState {
  pixelRatio: number;
  outlines: boolean;
  richShading: boolean;
}

export class QualityManager {
  private mode: GraphicsQuality;
  private readonly deviceRatio: number;
  private level = 0;
  private emaMs = 16.7;
  private slowTime = 0;
  private fastTime = 0;
  private lockoutTime = 0;
  private lockedLevel = -1;
  private readonly onChange: (state: QualityState) => void;
  private lastState: QualityState | null = null;

  constructor(mode: GraphicsQuality, deviceRatio: number, onChange: (state: QualityState) => void) {
    this.mode = mode;
    this.deviceRatio = Number.isFinite(deviceRatio) && deviceRatio > 0 ? deviceRatio : 1;
    this.onChange = onChange;
    this.level = this.firstUsableLevel();
    this.emit();
  }

  getMode(): GraphicsQuality {
    return this.mode;
  }

  setMode(mode: GraphicsQuality): void {
    if (mode === this.mode) return;
    this.mode = mode;
    this.level = this.firstUsableLevel();
    this.slowTime = 0;
    this.fastTime = 0;
    this.lockoutTime = 0;
    this.lockedLevel = -1;
    this.emaMs = 16.7;
    this.emit();
  }

  /** Current state (pixel ratio & outlines) for the active mode and level. */
  getState(): QualityState {
    const maxRatio = Math.min(this.deviceRatio, 1.5);
    if (this.mode === 'sharp') return { pixelRatio: maxRatio, outlines: true, richShading: true };
    if (this.mode === 'smooth') {
      return { pixelRatio: Math.min(maxRatio, SMOOTH_PIXEL_RATIO), outlines: false, richShading: false };
    }
    const ratio = Math.min(maxRatio, AUTO_PIXEL_RATIO_STEPS[this.level]);
    return {
      pixelRatio: ratio,
      outlines: this.level < AUTO_PIXEL_RATIO_STEPS.length - 1,
      richShading: this.level <= this.firstUsableLevel(),
    };
  }

  /** Feed one gameplay frame time (ms). Only meaningful while the 3D city is animating. */
  sample(frameMs: number, dtSec: number): void {
    if (this.mode !== 'auto') return;
    if (!Number.isFinite(frameMs) || frameMs <= 0 || frameMs > 250) return;
    this.emaMs += (frameMs - this.emaMs) * 0.08;
    if (this.lockoutTime > 0) this.lockoutTime = Math.max(0, this.lockoutTime - dtSec);

    if (this.emaMs > SLOW_FRAME_MS) {
      this.slowTime += dtSec;
      this.fastTime = 0;
      if (this.slowTime >= STEP_DOWN_AFTER_SEC && this.level < AUTO_PIXEL_RATIO_STEPS.length - 1) {
        this.lockedLevel = this.level;
        this.lockoutTime = STEP_UP_LOCKOUT_SEC;
        this.level += 1;
        this.slowTime = 0;
        this.emaMs = 16.7 + (this.emaMs - 16.7) * 0.5;
        this.emit();
      }
    } else if (this.emaMs < FAST_FRAME_MS) {
      this.fastTime += dtSec;
      this.slowTime = 0;
      const target = this.level - 1;
      const blocked = this.lockoutTime > 0 && target <= this.lockedLevel;
      if (this.fastTime >= STEP_UP_AFTER_SEC && target >= this.firstUsableLevel() && !blocked) {
        this.level = target;
        this.fastTime = 0;
        this.emit();
      }
    } else {
      this.slowTime = Math.max(0, this.slowTime - dtSec * 0.5);
      this.fastTime = 0;
    }
  }

  /** Lowest index whose ratio the device can actually show (no point exceeding devicePixelRatio). */
  private firstUsableLevel(): number {
    const maxRatio = Math.min(this.deviceRatio, 1.5);
    for (let i = 0; i < AUTO_PIXEL_RATIO_STEPS.length; i += 1) {
      if (AUTO_PIXEL_RATIO_STEPS[i] <= maxRatio + 1e-6) return i;
    }
    return AUTO_PIXEL_RATIO_STEPS.length - 1;
  }

  private emit(): void {
    const state = this.getState();
    if (
      this.lastState &&
      this.lastState.pixelRatio === state.pixelRatio &&
      this.lastState.outlines === state.outlines &&
      this.lastState.richShading === state.richShading
    ) {
      return;
    }
    this.lastState = state;
    this.onChange(state);
  }
}
