import type { DistrictId, Vec2 } from '../types/game';

export type StreetEventAction = 'interact' | 'chant';

export interface StreetEventDef {
  readonly id: string;
  readonly title: string;
  readonly district: DistrictId;
  readonly districtLabel: string;
  readonly pos: Vec2;
  readonly radius: number;
  readonly action: StreetEventAction;
  readonly prompt: string;
  readonly announceToast: string;
  readonly completeToast: string;
  readonly supportDelta: number;
  readonly pressDelta: number;
  readonly triggersOneStarAlert?: boolean;
}

export interface ActiveStreetEvent {
  readonly def: StreetEventDef;
  remainingSec: number;
}

export const STREET_EVENTS: readonly StreetEventDef[] = [
  {
    id: 'evt_williams_petition',
    title: "Mr Williams's Wallyford Petition Table",
    district: 'princes_parade',
    districtLabel: 'Princes Parade',
    pos: { x: -186, z: -185 },
    radius: 10,
    action: 'interact',
    prompt: "[E] Sign Mr Williams's Wallyford Primary Suffrage Petition!",
    announceToast: 'LIVE EVENT: Local teacher Mr Williams opened a Wallyford Petition Table on Princes Parade!',
    completeToast: 'Mr Williams cheers on Wallyford P7! Extra signatures added (+4% Support, +2% Press)!',
    supportDelta: 4,
    pressDelta: 2,
  },
  {
    id: 'evt_chalk_princes',
    title: 'Pavement Chalking Brigade',
    district: 'princes_parade',
    districtLabel: 'Princes Parade',
    pos: { x: -175, z: -186 },
    radius: 10,
    action: 'interact',
    prompt: '[E] Chalk "VOTES FOR WOMEN!" on the Pavement',
    announceToast: 'LIVE EVENT: Pavement Chalking Brigade on Princes Parade! Follow the teal beacon!',
    completeToast: 'Pavement chalked! Passers-by stop to read your message (+3% Support).',
    supportDelta: 3,
    pressDelta: 1,
  },
  {
    id: 'evt_soapbox_market',
    title: 'Market Square Soapbox Debate',
    district: 'market_square',
    districtLabel: 'Market Square',
    pos: { x: 124, z: -32 },
    radius: 11,
    action: 'chant',
    prompt: '[Space] Cheer & Rally the Soapbox Crowd!',
    announceToast: 'LIVE EVENT: Soapbox Debate gathering in Market Square! Check your radar!',
    completeToast: 'The Market Square crowd cheers for equal votes! (+4% Support)',
    supportDelta: 4,
    pressDelta: 1,
  },
  {
    id: 'evt_newsboy_fleet',
    title: 'Extra Edition Newsboy Rush',
    district: 'fleet_press',
    districtLabel: 'Fleet Press Quarter',
    pos: { x: 147, z: -184 },
    radius: 10,
    action: 'interact',
    prompt: '[E] Help the Newsboy Hand Out Extra Editions',
    announceToast: 'LIVE EVENT: Extra Edition Rush in Fleet Press Quarter! Help spread the word!',
    completeToast: 'Fresh copies of Votes for Women fly off the stand! (+3% Press, +2% Support)',
    supportDelta: 2,
    pressDelta: 3,
  },
  {
    id: 'evt_bandstand_singalong',
    title: 'Bandstand Suffrage Sing-Along',
    district: 'princes_parade',
    districtLabel: 'Princes Gardens',
    pos: { x: -147, z: -120 },
    radius: 11,
    action: 'chant',
    prompt: '[Space] Lead "The March of the Women" at the Bandstand!',
    announceToast: 'LIVE EVENT: Singers gathering at Princes Gardens Bandstand!',
    completeToast: 'Voices ring across Princes Gardens! (+4% Public Support)',
    supportDelta: 4,
    pressDelta: 1,
  },
  {
    id: 'evt_tearoom_petition',
    title: 'WSPU Tea Room Petition Drive',
    district: 'wspu_hq',
    districtLabel: 'WSPU HQ & Tea Rooms',
    pos: { x: -146, z: -12 },
    radius: 10,
    action: 'interact',
    prompt: '[E] Collect Fresh Signatures at the Tea Room Table',
    announceToast: 'LIVE EVENT: Busy Petition Table outside WSPU Tea Rooms!',
    completeToast: 'Dozens of new Edinburgh & London signatures added! (+4% Public Support)',
    supportDelta: 4,
    pressDelta: 0,
  },
  {
    id: 'evt_heckler_parliament',
    title: 'Out-Chant the Parliament Heckler',
    district: 'parliament_square',
    districtLabel: 'Parliament Square',
    pos: { x: 148, z: 148 },
    radius: 11,
    action: 'chant',
    prompt: '[Space] Use Megaphone to Win Over the Crowd!',
    announceToast: 'LIVE EVENT: Anti-Suffrage Heckler in Parliament Square — speak up!',
    completeToast: 'Your calm argument wins the onlookers over! (+3% Support, +3% Press)',
    supportDelta: 3,
    pressDelta: 3,
  },
  {
    id: 'evt_flash_banner_monument',
    title: 'Flash Tricolour Banner Drop',
    district: 'princes_parade',
    districtLabel: 'Princes Monument',
    pos: { x: -147, z: -164 },
    radius: 10,
    action: 'interact',
    prompt: '[E] Help Hoist the Pop-Up Suffragette Banner!',
    announceToast: 'LIVE EVENT: Fellow Suffragettes hoisting a pop-up banner by Princes Monument!',
    completeToast: 'Photographers snap the purple-white-green banner! (+4% Press Coverage)',
    supportDelta: 1,
    pressDelta: 4,
    triggersOneStarAlert: true,
  },
  {
    id: 'evt_royal_mile_leaflets',
    title: 'Royal Mile Tram Commuter Leaflets',
    district: 'royal_mile',
    districtLabel: 'Royal Mile',
    pos: { x: -95, z: 184 },
    radius: 11,
    action: 'interact',
    prompt: '[E] Hand Leaflets to Royal Mile Tram Commuters',
    announceToast: 'LIVE EVENT: Evening commuters gathering on the Royal Mile!',
    completeToast: 'Commuters tuck Votes for Women into their coat pockets! (+2% Support, +3% Press)',
    supportDelta: 2,
    pressDelta: 3,
  },
];

const INITIAL_SPAWN_DELAY_SEC = 7.0;
const RESPAWN_COOLDOWN_SEC = 14.0;
const EVENT_DURATION_SEC = 55.0;

export class StreetEventDirector {
  private active: ActiveStreetEvent | null = null;
  private cooldownSec = INITIAL_SPAWN_DELAY_SEC;
  private nextIndex = 0;

  getActive(): ActiveStreetEvent | null {
    return this.active;
  }

  reset(): void {
    this.active = null;
    this.cooldownSec = INITIAL_SPAWN_DELAY_SEC;
    this.nextIndex = 0;
  }

  /**
   * Advances event timers and returns a newly spawned event (if any) this tick.
   */
  update(dt: number, playerPos: Vec2, allowSpawn: boolean): StreetEventDef | null {
    const safeDt = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.05) : 0;

    if (this.active) {
      this.active.remainingSec -= safeDt;
      if (this.active.remainingSec <= 0) {
        this.active = null;
        this.cooldownSec = RESPAWN_COOLDOWN_SEC;
      }
      return null;
    }

    if (!allowSpawn) {
      return null;
    }

    this.cooldownSec -= safeDt;
    if (this.cooldownSec > 0) {
      return null;
    }

    // Prefer an event reasonably nearby (< 240m) on first spawn so pupils notice street life quickly
    let chosen: StreetEventDef = STREET_EVENTS[this.nextIndex % STREET_EVENTS.length];
    for (let attempt = 0; attempt < STREET_EVENTS.length; attempt += 1) {
      const candidate = STREET_EVENTS[(this.nextIndex + attempt) % STREET_EVENTS.length];
      const d = Math.hypot(candidate.pos.x - playerPos.x, candidate.pos.z - playerPos.z);
      if (d >= 18 && d <= 220) {
        chosen = candidate;
        this.nextIndex = (this.nextIndex + attempt + 1) % STREET_EVENTS.length;
        break;
      }
    }
    if (chosen === STREET_EVENTS[this.nextIndex % STREET_EVENTS.length]) {
      this.nextIndex = (this.nextIndex + 1) % STREET_EVENTS.length;
    }

    this.active = {
      def: chosen,
      remainingSec: EVENT_DURATION_SEC,
    };
    return chosen;
  }

  completeActive(): StreetEventDef | null {
    if (!this.active) return null;
    const done = this.active.def;
    this.active = null;
    this.cooldownSec = RESPAWN_COOLDOWN_SEC;
    return done;
  }
}
