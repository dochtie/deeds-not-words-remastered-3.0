import type { GameState, OutfitStyle, SashColor } from '../types/game';

/**
 * v2.2 Wardrobe unlocks — visible rewards for progress and for collecting History Postcards.
 * Pure functions only, so they are unit-tested and safe to call every frame.
 */

export type UnlockKind = 'outfit' | 'sash';

export interface UnlockDef {
  id: string; // stable id stored in save.seenUnlocks
  kind: UnlockKind;
  value: OutfitStyle | SashColor;
  label: string;
  requirement: string; // shown on locked buttons, e.g. "Finish 3 missions"
  history: string; // one-line real-history reason, shown when unlocked
  isUnlocked(state: Pick<GameState, 'completedSlots' | 'collectedPostcards'>): boolean;
}

export const BASE_OUTFITS: readonly { value: OutfitStyle; label: string }[] = [
  { value: 'coat_hat', label: 'Coat & Hat' },
  { value: 'blouse_boater', label: 'Blouse & Boater' },
  { value: 'tweed_cap', label: 'Tweed & Cap' },
];

export const BASE_SASHES: readonly { value: SashColor; label: string }[] = [
  { value: 'wspu_tricolour', label: 'WSPU Purple-White-Green' },
  { value: 'suffragist_r_w_g', label: 'Suffragist Red-White-Green' },
  { value: 'scottish_tartan', label: 'Scottish Tartan' },
];

export const UNLOCKS: readonly UnlockDef[] = [
  {
    id: 'outfit_fishwife',
    kind: 'outfit',
    value: 'fishwife_shawl',
    label: 'Musselburgh Fishwife',
    requirement: 'Finish Mission 1',
    history:
      'Fishwives from Musselburgh and Newhaven marched in striped skirts in the 1909 Edinburgh procession.',
    isUnlocked: (s) => s.completedSlots.length >= 1,
  },
  {
    id: 'sash_wfl',
    kind: 'sash',
    value: 'wfl_green_gold',
    label: "Women's Freedom League",
    requirement: 'Finish 3 missions',
    history:
      "The Women's Freedom League wore green, white and gold. It was very strong in Scotland.",
    isUnlocked: (s) => s.completedSlots.length >= 3,
  },
  {
    id: 'outfit_graduate',
    kind: 'outfit',
    value: 'graduate_gown',
    label: 'University Graduate',
    requirement: 'Finish 5 missions',
    history:
      'Women graduates marched in their academic gowns to show they were educated but still could not vote.',
    isUnlocked: (s) => s.completedSlots.length >= 5,
  },
  {
    id: 'outfit_tartan',
    kind: 'outfit',
    value: 'tartan_cloak',
    label: 'Tartan Cloak & Tam',
    requirement: 'Collect 6 History Postcards',
    history: 'Scottish campaigners often wore tartan to show the Scottish fight for the vote.',
    isUnlocked: (s) => s.collectedPostcards.length >= 6,
  },
  {
    id: 'sash_gude_cause',
    kind: 'sash',
    value: 'gude_cause_gold',
    label: 'Gude Cause Gold',
    requirement: 'Collect all 12 History Postcards',
    history: '"A Gude Cause Maks a Strong Arm" was stitched on banners in the 1909 procession.',
    isUnlocked: (s) => s.collectedPostcards.length >= 12,
  },
];

export function getUnlock(value: OutfitStyle | SashColor): UnlockDef | undefined {
  return UNLOCKS.find((u) => u.value === value);
}

/** True when a style is a starting style or its unlock condition is met. */
export function isStyleAvailable(
  value: OutfitStyle | SashColor,
  state: Pick<GameState, 'completedSlots' | 'collectedPostcards'>,
): boolean {
  const def = getUnlock(value);
  return def ? def.isUnlocked(state) : true;
}

/** Unlocks that are now available but have not been announced to the pupil yet. */
export function findNewUnlocks(
  state: Pick<GameState, 'completedSlots' | 'collectedPostcards' | 'seenUnlocks'>,
): UnlockDef[] {
  const seen = new Set(state.seenUnlocks ?? []);
  return UNLOCKS.filter((u) => !seen.has(u.id) && u.isUnlocked(state));
}

export const OUTFIT_LABELS: Readonly<Record<OutfitStyle, string>> = {
  coat_hat: 'Coat & Hat',
  blouse_boater: 'Blouse & Boater',
  tweed_cap: 'Tweed & Cap',
  fishwife_shawl: 'Musselburgh Fishwife',
  graduate_gown: 'University Graduate',
  tartan_cloak: 'Tartan Cloak & Tam',
};

export const SASH_LABELS: Readonly<Record<SashColor, string>> = {
  wspu_tricolour: 'WSPU Purple-White-Green',
  suffragist_r_w_g: 'Suffragist Red-White-Green',
  scottish_tartan: 'Scottish Tartan',
  wfl_green_gold: "Women's Freedom League",
  gude_cause_gold: 'Gude Cause Gold',
};
