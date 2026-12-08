import type {
  AlertStars,
  DirectorContext,
  DirectorEvent,
  MissionDef,
  MissionId,
  MissionSlot,
  MissionStep,
  SfxName,
  Vec2,
  VehicleKind,
} from '../types/game';
import { CITY_LAYOUT, getDistrictAt } from '../world/cityData';
import { MISSIONS } from '../data/missions';
import { GameStore, HEAT_COOLDOWN_DURATION_SEC } from '../state/store';

export type { DirectorContext, DirectorEvent } from '../types/game';

export const EXPLORER_ESCAPE_DISTANCE_M = 100;
export const TRAM_HEAT_DECAY_MULTIPLIER = 2;
export const MARCH_CHANT_RECRUIT_CAP = 5;
export const GRAND_MARCH_INITIAL_CONTINGENT = 30;
const HEAT_COOLDOWN_EPSILON = 1e-6;

const MISSION_BY_ID: ReadonlyMap<MissionId, MissionDef> = new Map(MISSIONS.map((m) => [m.id, m]));
const ALL_SLOTS: readonly MissionSlot[] = [1, 2, 3, 4, 5, 6, 7, 8, 9];

function dist2D(a: Vec2, b: Vec2): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

function vehicleMountSfx(kind: VehicleKind | null): SfxName {
  switch (kind) {
    case 'bicycle':
      return 'bike_bell';
    case 'tram':
      return 'tram_bell';
    default:
      return 'car_horn';
  }
}

export class MissionDirector {
  private readonly store: GameStore;
  private escapeOrigin: Vec2 | null = null;
  private trackedStepKey: string | null = null;
  private readonly awardedStepIds = new Set<string>();
  private lastResetGeneration: number;

  constructor(store: GameStore) {
    this.store = store;
    this.lastResetGeneration = store.getResetGeneration();
  }

  getActiveMission(): MissionDef | null {
    const id = this.store.getState().activeMissionId;
    return id ? (MISSION_BY_ID.get(id) ?? null) : null;
  }

  getActiveStep(): MissionStep | null {
    const mission = this.getActiveMission();
    if (!mission) return null;
    const idx = this.store.getState().activeStepIndex;
    return mission.steps[idx] ?? null;
  }

  getAvailableMissions(): MissionDef[] {
    const state = this.store.getState();
    if (state.activeMissionId !== null) return [];
    if (state.accessibility.freeRoamMode) return [];

    const nextSlot = ALL_SLOTS.find((slot) => !state.completedSlots.includes(slot));
    if (nextSlot === undefined) return [];
    return MISSIONS.filter((m) => m.slot === nextSlot);
  }

  update(ctx: DirectorContext): DirectorEvent[] {
    const currentResetGen = this.store.getResetGeneration();
    if (currentResetGen !== this.lastResetGeneration) {
      this.lastResetGeneration = currentResetGen;
      this.awardedStepIds.clear();
      this.escapeOrigin = null;
      this.trackedStepKey = null;
    }

    const initialState = this.store.getState();
    if (initialState.screen !== 'playing') {
      return [];
    }

    const dt = Number.isFinite(ctx.dt) && ctx.dt > 0 ? ctx.dt : 0;
    const events: DirectorEvent[] = [];

    const mission = this.getActiveMission();
    const step = this.getActiveStep();

    const stepKey =
      mission && step ? `${mission.id}:${step.id}:${initialState.activeStepIndex}` : null;
    if (stepKey !== this.trackedStepKey) {
      this.trackedStepKey = stepKey;
      this.escapeOrigin =
        step?.kind === 'escape_heat' ? { x: ctx.playerPos.x, z: ctx.playerPos.z } : null;
    }

    // Phase 1: Location Context, Safe Houses & Global Heat Decay
    const district = getDistrictAt(ctx.playerPos.x, ctx.playerPos.z);
    const safeHouse =
      CITY_LAYOUT.safeHouses.find((sh) => dist2D(ctx.playerPos, sh.entryPos) <= sh.radius) ?? null;
    this.store.setLocationContext(district, safeHouse !== null);

    if (safeHouse !== null && this.store.getState().alertStars > 0) {
      this.store.setAlertStars(0);
      events.push({
        type: 'alert_cleared',
        toast: `Safe inside ${safeHouse.name} — Constable Alert cleared!`,
      });
    }

    if (this.store.getState().alertStars > 0) {
      if (ctx.bobbyHasLOS) {
        if (this.store.getState().heatCooldownSec > 0) {
          this.store.setHeatCooldown(0);
        }
      } else if (dt > 0) {
        const onTram = ctx.activeVehicleKind === 'tram';
        const rate = onTram ? TRAM_HEAT_DECAY_MULTIPLIER : 1;
        const nextCooldown = this.store.getState().heatCooldownSec + dt * rate;
        if (nextCooldown >= HEAT_COOLDOWN_DURATION_SEC - HEAT_COOLDOWN_EPSILON) {
          this.store.setAlertStars(0);
          events.push({
            type: 'alert_cleared',
            toast: onTram
              ? 'Escaped on the tram — Constable Alert cleared!'
              : 'Constables lost sight of you — Alert cleared!',
          });
        } else {
          this.store.setHeatCooldown(nextCooldown);
        }
      }
    }

    // Phase 2: Evaluate Active Mission Step
    if (!mission || !step) {
      return events;
    }

    const latest = this.store.getState();
    const isMissionReplay = latest.completedMissions.includes(mission.id);
    const canAwardStepRewards = !isMissionReplay && !this.awardedStepIds.has(step.id);
    const dist = dist2D(ctx.playerPos, step.interactPos);
    const vehicleSatisfied =
      !step.requiredVehicle || ctx.activeVehicleKind === step.requiredVehicle;
    let stepCompleted = false;

    switch (step.kind) {
      case 'enter_vehicle': {
        const matched = step.requiredVehicle
          ? ctx.activeVehicleKind === step.requiredVehicle
          : ctx.activeVehicleKind !== null;
        if (matched) {
          events.push({ type: 'sfx', sfx: vehicleMountSfx(ctx.activeVehicleKind) });
          stepCompleted = true;
        }
        break;
      }

      case 'reach_location': {
        if (dist <= step.radius && vehicleSatisfied) {
          stepCompleted = true;
        }
        break;
      }

      case 'interact_point': {
        if (dist <= step.radius && ctx.interactPressed && vehicleSatisfied) {
          if (step.windowTargetId) {
            this.store.recordBrokenWindow(step.windowTargetId);
            events.push({
              type: 'sfx',
              sfx: 'glass_shatter',
              toast: 'Paper-wrapped stone shattered empty Ministry pane! (+Press, -Support)',
            });
          } else if (step.chalkAction) {
            events.push({
              type: 'citizen_rallied',
              sfx: 'chalk_scrape',
              toast: 'Chalked "VOTES FOR WOMEN!" on the flagstones!',
            });
          } else if (step.leafletAction) {
            events.push({
              type: 'citizen_rallied',
              sfx: 'leaflet',
              toast: 'Fluttering leaflets showered onto Princes Parade!',
            });
          } else if (
            mission.id === 'm3_deeds_on_skyline' ||
            step.visualPos !== undefined ||
            step.id.includes('banner')
          ) {
            if (mission.id === 'm3_deeds_on_skyline' || step.visualPos !== undefined) {
              this.store.markBannerUnfurled(step.id);
              events.push({
                type: 'banner_unfurled',
                bannerId: step.id,
                sfx: 'banner_unfurl',
                toast: 'Giant "VOTES FOR WOMEN" banner unfurled!',
              });
            } else {
              events.push({ type: 'sfx', sfx: 'crowd_cheer' });
            }
          } else if (mission.id === 'm4_suffragist') {
            if (canAwardStepRewards) {
              this.store.addMarchersRecruited(3);
            }
            events.push({
              type: 'citizen_rallied',
              sfx: 'crowd_cheer',
              toast: 'Guild contingent pledged to the Grand March!',
            });
          } else if (mission.id === 'm2_suffragette') {
            events.push({ type: 'sfx', sfx: 'megaphone' });
          } else if (mission.id === 'm1_hot_off_press' || mission.id === 'm4_suffragette') {
            events.push({ type: 'sfx', sfx: 'leaflet' });
          } else if (mission.id === 'm7_underground_press') {
            events.push({ type: 'sfx', sfx: 'newspaper_press' });
          } else {
            events.push({ type: 'sfx', sfx: 'crowd_cheer' });
          }
          stepCompleted = true;
        }
        break;
      }

      case 'rally_citizens': {
        const target = Math.max(1, step.requiredCount ?? 1);
        if (dist <= step.radius && ctx.interactPressed && ctx.nearbyCitizenCount > 0) {
          const next = Math.min(target, latest.stepProgress + 1);
          this.store.setStepProgress(next);
          events.push({ type: 'citizen_rallied', sfx: 'leaflet' });
          events.push({
            type: 'step_progress',
            toast: `${next}/${target} citizens rallied!`,
          });
          if (next >= target) {
            stepCompleted = true;
          }
        }
        break;
      }

      case 'chant_challenge': {
        const target = Math.max(1, step.requiredCount ?? 5);
        if (dist <= step.radius && ctx.chantPressed) {
          const next = Math.min(target, latest.stepProgress + 1);
          this.store.setStepProgress(next);
          events.push({ type: 'chant_pulse', sfx: 'chant' });
          const motto = mission.path === 'suffragist' ? 'VOTES FOR WOMEN!' : 'DEEDS NOT WORDS!';
          events.push({
            type: 'step_progress',
            toast: `Chant ${next}/${target}: "${motto}"`,
          });
          // Trigger step's alert level as soon as the railings chant begins (e.g. M4B 4-star Alert)
          if (
            next === 1 &&
            step.alertOnComplete !== undefined &&
            step.alertOnComplete > this.store.getState().alertStars
          ) {
            const escalated = step.alertOnComplete;
            this.store.setAlertStars(escalated);
            this.store.setHeatCooldown(0);
            events.push({
              type: 'alert_escalated',
              sfx: 'whistle',
              toast: `Constable Alert ${escalated}★!`,
            });
          }
          if (next >= target) {
            stepCompleted = true;
          }
        }
        break;
      }

      case 'escape_heat': {
        if (latest.alertStars === 0) {
          stepCompleted = true;
        } else if (latest.accessibility.noArrestMode) {
          const onTram = ctx.activeVehicleKind === 'tram';
          const movedFromOrigin = this.escapeOrigin
            ? dist2D(ctx.playerPos, this.escapeOrigin)
            : 0;
          const movedFar = movedFromOrigin >= EXPLORER_ESCAPE_DISTANCE_M;
          if (latest.inSafeHouse || onTram || movedFar) {
            this.store.setAlertStars(0);
            events.push({
              type: 'alert_cleared',
              toast: onTram
                ? 'Escaped aboard the tram!'
                : 'Clean getaway! Constable Alert cleared.',
            });
            stepCompleted = true;
          }
        }
        break;
      }

      case 'grand_march_checkpoint': {
        if (ctx.chantPressed) {
          events.push({ type: 'chant_pulse', sfx: 'chant' });
          if (ctx.nearbyCitizenCount > 0) {
            const gained = Math.min(ctx.nearbyCitizenCount, MARCH_CHANT_RECRUIT_CAP);
            if (!isMissionReplay) {
              this.store.addMarchersRecruited(gained);
            }
            events.push({
              type: 'citizen_rallied',
              sfx: 'crowd_cheer',
              toast: `+${gained} onlookers joined the Grand March!`,
            });
          }
        }
        if (dist <= step.radius) {
          stepCompleted = true;
        }
        break;
      }
    }

    // Phase 3: Step Rewards, Alert Escalation & Mission Completion
    if (!stepCompleted) {
      return events;
    }

    if (canAwardStepRewards) {
      this.awardedStepIds.add(step.id);

      if (mission.id === 'm6_grand_march' && latest.activeStepIndex === 0) {
        this.store.addMarchersRecruited(GRAND_MARCH_INITIAL_CONTINGENT);
      }

      const supportDelta = step.supportDelta ?? 0;
      const pressDelta = step.pressDelta ?? 0;
      if (supportDelta !== 0 || pressDelta !== 0) {
        this.store.adjustMeters(supportDelta, pressDelta);
      }
    }

    if (step.alertOnComplete !== undefined && step.alertOnComplete > 0) {
      const currentStars = this.store.getState().alertStars;
      const nextStars = Math.max(currentStars, step.alertOnComplete) as AlertStars;
      this.store.setAlertStars(nextStars);
      this.store.setHeatCooldown(0);
      if (nextStars > currentStars || step.kind !== 'chant_challenge') {
        events.push({
          type: 'alert_escalated',
          sfx: 'whistle',
          toast: `Constable Alert ${nextStars}★!`,
        });
      }
    }

    events.push({
      type: 'step_complete',
      missionId: mission.id,
    });

    if (latest.activeStepIndex >= mission.steps.length - 1) {
      const newspaper = this.store.completeActiveMission();
      events.push({
        type: 'mission_complete',
        missionId: mission.id,
        newspaper,
        sfx: 'mission_complete',
        toast: `Mission Complete: ${mission.title}!`,
      });
      this.escapeOrigin = null;
      this.trackedStepKey = null;
    } else {
      this.store.advanceStep();
      const nextStep = this.getActiveStep();
      const updatedState = this.store.getState();
      this.trackedStepKey =
        nextStep ? `${mission.id}:${nextStep.id}:${updatedState.activeStepIndex}` : null;
      this.escapeOrigin =
        nextStep?.kind === 'escape_heat' ? { x: ctx.playerPos.x, z: ctx.playerPos.z } : null;
    }

    return events;
  }
}
