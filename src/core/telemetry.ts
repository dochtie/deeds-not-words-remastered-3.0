import type { TelemetrySnapshot, Vec2 } from '../types/game';
import type { GameStore } from '../state/store';

export interface TelemetryRuntimeSource {
  readonly store: GameStore;
  getPlayerPos(): Vec2;
  getPaused(): boolean;
  getFps(): number;
  getDrawCalls(): number;
  getWebglOk(): boolean;
}

function finiteNumber(value: number, fallback = 0): number {
  return Number.isFinite(value) ? value : fallback;
}

/**
 * Builds a strictly frozen, 23-field read-only telemetry snapshot matching
 * Contract H (TelemetrySnapshot / DnwTelemetrySnapshot).
 */
export function buildTelemetrySnapshot(
  source: TelemetryRuntimeSource,
): Readonly<TelemetrySnapshot> {
  const state = source.store.getState();
  const pos = source.getPlayerPos();

  const playerPos = Object.freeze({
    x: Number(finiteNumber(pos.x, 0).toFixed(3)),
    z: Number(finiteNumber(pos.z, 0).toFixed(3)),
  });

  const completedSlots = Object.freeze([...state.completedSlots]);

  return Object.freeze({
    screen: state.screen,
    paused: Boolean(source.getPaused()),
    playerPos,
    currentDistrict: state.currentDistrict,
    activeVehicleKind: state.activeVehicleKind,
    publicSupport: state.publicSupport,
    pressCoverage: state.pressCoverage,
    alertStars: state.alertStars,
    arrestCount: state.arrestCount,
    activeMissionId: state.activeMissionId,
    activeStepIndex: state.activeStepIndex,
    stepProgress: state.stepProgress,
    completedSlots,
    collectedPostcardsCount: state.collectedPostcards.length,
    marchersRecruited: state.marchersRecruited,
    radioStation: state.radioStation,
    muted: state.accessibility.muted,
    dyslexiaMode: state.accessibility.dyslexiaMode,
    noArrestMode: state.accessibility.noArrestMode,
    freeRoamMode: state.accessibility.freeRoamMode,
    fps: Math.max(0, Math.round(finiteNumber(source.getFps(), 0))),
    drawCalls: Math.max(0, Math.round(finiteNumber(source.getDrawCalls(), 0))),
    webglOk: Boolean(source.getWebglOk()),
  });
}

/**
 * Installs the strictly read-only `window.__DNW_STATE__` property getter
 * (Contract H). Zero setters, teleporters, or mutation hooks are exposed.
 */
export function installReadOnlyTelemetry(source: TelemetryRuntimeSource): void {
  if (typeof window === 'undefined') return;
  if (Object.prototype.hasOwnProperty.call(window, '__DNW_STATE__')) return;

  Object.defineProperty(window, '__DNW_STATE__', {
    get: () => buildTelemetrySnapshot(source),
    configurable: false,
    enumerable: true,
  });
}
