import type { OutfitStyle, PlayerCustomization, SashColor } from '../../types/game';
import {
  CharBody,
  CharExtra,
  CharHat,
  CharPattern,
  type CharacterColours,
  type CharacterLook,
  type CharHatId,
  type CharPatternId,
} from './storybookCharacter';

/**
 * The cast's wardrobe: how the player's outfits, the citizens, the constables, Inspector
 * MacLeod, the named mission givers, Parliament MPs and the marchers look in the
 * sculpted Edwardian storybook character system.
 */

export const SKIN_TONES = [0xf0c9a8, 0xe3b48f, 0xf5d6bd, 0xd29c76, 0xb98260, 0x8d5a3c];
const HAIR = [0x3b281c, 0x5a3a22, 0x2a1d16, 0x8a5a2e, 0xb08a52, 0x6b6560, 0xa33f1f];

const LADY_COATS = [
  0x5b3a5e, 0x2f4a6b, 0x4f5d47, 0x7c3b4b, 0x8a6f52, 0x2c4a4a, 0xe8dcc4, 0x6b5b8a, 0x3d5a40, 0xa05a3c, 0x6e2d42, 0x3d4f6b,
];
const LADY_SKIRTS = [0x2b2b3a, 0x3c2e2a, 0x26384a, 0x4a3a2a, 0x2e3d2e, 0x5a2a36, 0x6b5a48];
const LADY_HATS = [0x3a2a3e, 0xe6cb88, 0x5c2d48, 0xf0e6d0, 0x2a3a4e, 0x7a2a3a, 0x3f5e47];
const RIBBONS = [0x1d7a43, 0xb3261e, 0x5b1f7a, 0xe8b53a, 0xf2e9d8, 0x2a4a8a, 0xd77a8a];
const GENT_COATS = [0x2a2a30, 0x3a3228, 0x2c3440, 0x4a4036, 0x1f2a24, 0x5a4a3a];
const GENT_TROUSERS = [0x3a3a40, 0x4a4238, 0x2a2a2e, 0x5c5446, 0x6a6058];
const WORKER_COATS = [0x5d4a37, 0x4f5d47, 0x6e5842, 0x3e4a52, 0x7a6248];
const NECKERCHIEFS = [0xb3261e, 0x2a4a8a, 0xe8b53a, 0x1d7a43];

const pick = <T>(rand: () => number, list: readonly T[]): T => list[Math.floor(rand() * list.length) % list.length];

function colours(partial: Partial<CharacterColours>): CharacterColours {
  return {
    coat: 0x2e354f,
    lower: 0x252b40,
    skin: 0xe8bfa0,
    hat: 0x3a2a3e,
    hair: 0x3b281c,
    accent: 0x1b7a43,
    cape: 0x6a1b9a,
    shirt: 0xf4efe4,
    ...partial,
  };
}

export const SASH_PATTERNS: Record<SashColor, CharPatternId> = {
  wspu_tricolour: CharPattern.wspu,
  suffragist_r_w_g: CharPattern.suffragist,
  scottish_tartan: CharPattern.scottish,
  wfl_green_gold: CharPattern.wfl,
  gude_cause_gold: CharPattern.gudeCause,
};

/** The player's six Edwardian outfits with period tailoring and suffrage badges. */
export function playerLook(custom: PlayerCustomization): CharacterLook {
  const sash = SASH_PATTERNS[custom.sashColor] ?? CharPattern.wspu;
  const base = { skin: 0xe8bfa0, hair: 0x3b281c };
  const style: OutfitStyle = custom.outfitStyle;
  switch (style) {
    case 'blouse_boater':
      return {
        body: CharBody.lady,
        hat: CharHat.boater,
        sash,
        extras: CharExtra.rosette,
        colours: colours({ ...base, coat: 0xf2ede0, lower: 0x1d4d3a, hat: 0xe6cb88, accent: 0x1b7a43, shirt: 0xffffff }),
      };
    case 'tweed_cap':
      return {
        body: CharBody.lady,
        hat: CharHat.flatCap,
        sash,
        extras: CharExtra.rosette | CharExtra.buttons,
        colours: colours({ ...base, coat: 0x6e5842, lower: 0x3a4a3a, hat: 0x5d4a37, accent: 0x8a3a2a, shirt: 0xeadfc8 }),
      };
    case 'fishwife_shawl':
      return {
        body: CharBody.lady,
        hat: CharHat.headscarf,
        sash,
        extras: CharExtra.cape | CharExtra.creel | CharExtra.apron,
        skirtPattern: CharPattern.fishSkirt,
        capePattern: CharPattern.fishShawl,
        colours: colours({ ...base, coat: 0x263a63, lower: 0xc0392b, hat: 0xd6a83a, accent: 0xb8892a, shirt: 0xf4efe4 }),
      };
    case 'graduate_gown':
      return {
        body: CharBody.lady,
        hat: CharHat.mortarboard,
        sash,
        extras: CharExtra.hood | CharExtra.glasses,
        colours: colours({ ...base, coat: 0x1c1b22, lower: 0x141318, hat: 0x1b1a20, accent: 0xd9a520, cape: 0x6a1b9a }),
      };
    case 'tartan_cloak':
      return {
        body: CharBody.lady,
        hat: CharHat.tam,
        sash,
        extras: CharExtra.cape | CharExtra.rosette,
        capePattern: CharPattern.redTartan,
        colours: colours({ ...base, coat: 0x24324a, lower: 0x1d3b2c, hat: 0x1f2a4a, accent: 0xa61e22 }),
      };
    case 'coat_hat':
    default:
      return {
        body: CharBody.lady,
        hat: CharHat.picture,
        sash,
        extras: CharExtra.rosette,
        colours: colours({ ...base, coat: 0x2e354f, lower: 0x252b40, hat: 0x4b1d66, accent: 0x1b7a43 }),
      };
  }
}

/** A random Edwardian passer-by: ladies, gentlemen and working folk with varied period accessories. */
export function citizenLook(rand: () => number): CharacterLook {
  const skin = pick(rand, SKIN_TONES);
  const hair = pick(rand, HAIR);
  const r = rand();
  if (r < 0.5) {
    const hat = pick<CharHatId>(rand, [CharHat.picture, CharHat.picture, CharHat.bonnet, CharHat.boater, CharHat.none]);
    const market = rand() < 0.2;
    const hasShawl = !market && rand() < 0.16;
    const hasBag = !market && rand() < 0.42;
    const hasGlasses = rand() < 0.14;
    const capeColour = pick(rand, [0x4c2d3a, 0x2d4454, 0x6b5842, 0x3f4c3a]);
    return {
      body: CharBody.lady,
      hat,
      sash: CharPattern.none,
      extras:
        (market ? CharExtra.apron : 0) |
        (hasShawl ? CharExtra.cape : 0) |
        (hasBag ? CharExtra.handbag : 0) |
        (hasGlasses ? CharExtra.glasses : 0),
      colours: colours({
        skin,
        hair,
        coat: pick(rand, LADY_COATS),
        lower: pick(rand, LADY_SKIRTS),
        hat: hat === CharHat.boater ? 0xe6cb88 : pick(rand, LADY_HATS),
        accent: pick(rand, RIBBONS),
        cape: capeColour,
        shirt: market ? 0xf4efe4 : pick(rand, [0xf4efe4, 0xf8f0dc, 0xe8e0f0]),
      }),
    };
  }
  if (r < 0.82) {
    const hat = pick<CharHatId>(rand, [CharHat.bowler, CharHat.bowler, CharHat.topHat, CharHat.boater]);
    const hasMoustache = rand() < 0.5;
    const hasBeard = rand() < 0.22;
    const hasWatchChain = rand() < 0.45;
    const hasGlasses = rand() < 0.18;
    return {
      body: CharBody.gent,
      hat,
      sash: CharPattern.none,
      extras:
        (hasMoustache ? CharExtra.moustache : 0) |
        (hasBeard ? CharExtra.beard : 0) |
        (hasWatchChain ? CharExtra.watchChain : 0) |
        (hasGlasses ? CharExtra.glasses : 0) |
        (rand() < 0.35 ? CharExtra.buttons : 0),
      colours: colours({
        skin,
        hair,
        coat: pick(rand, GENT_COATS),
        lower: pick(rand, GENT_TROUSERS),
        hat: hat === CharHat.boater ? 0xe6cb88 : pick(rand, [0x1e1c20, 0x2a2420, 0x3a2e28]),
        accent: pick(rand, [0x7a2a3a, 0x2a3a5a, 0x1d4d3a, 0x9a7a2a]),
        shirt: 0xf6f2ea,
      }),
    };
  }
  return {
    body: CharBody.worker,
    hat: CharHat.flatCap,
    sash: CharPattern.none,
    extras:
      (rand() < 0.55 ? CharExtra.moustache : 0) |
      (rand() < 0.25 ? CharExtra.beard : 0) |
      (rand() < 0.25 ? CharExtra.buttons : 0),
    colours: colours({
      skin,
      hair,
      coat: pick(rand, WORKER_COATS),
      lower: pick(rand, GENT_TROUSERS),
      hat: pick(rand, [0x5d4a37, 0x4a4a44, 0x6a5a40]),
      accent: pick(rand, NECKERCHIEFS),
    }),
  };
}

/** Pins a purple, white and green sash and rosette on a won-over citizen. */
export function withSash(look: CharacterLook, sash: CharPatternId = CharPattern.wspu): CharacterLook {
  return { ...look, sash, extras: look.extras | (sash !== CharPattern.none ? CharExtra.rosette : 0) };
}

export function constableLook(rand: () => number): CharacterLook {
  return {
    body: CharBody.constable,
    hat: CharHat.helmet,
    sash: CharPattern.none,
    extras: CharExtra.buttons | CharExtra.watchChain | (rand() < 0.65 ? CharExtra.moustache : 0),
    colours: colours({
      skin: pick(rand, SKIN_TONES.slice(0, 4)),
      hair: pick(rand, HAIR.slice(0, 5)),
      coat: 0x1c2440,
      lower: 0x1a2038,
      hat: 0x161c30,
      accent: 0xd3d6de,
    }),
  };
}

export const MACLEOD_LOOK: CharacterLook = {
  body: CharBody.constable,
  hat: CharHat.helmet,
  sash: CharPattern.none,
  extras: CharExtra.buttons | CharExtra.moustache | CharExtra.watchChain,
  colours: colours({
    skin: 0xe0b08e,
    hair: 0x6b6560,
    coat: 0x20222c,
    lower: 0x1a1c24,
    hat: 0x151720,
    accent: 0xd9a83c,
  }),
};

/** Grand March marchers: white dresses, suffrage sashes, rosettes and hats trimmed in the colours. */
export function marcherLook(rand: () => number): CharacterLook {
  const hat = pick<CharHatId>(rand, [CharHat.picture, CharHat.picture, CharHat.boater, CharHat.bonnet]);
  return {
    body: CharBody.lady,
    hat,
    sash: CharPattern.wspu,
    extras: CharExtra.rosette,
    colours: colours({
      skin: pick(rand, SKIN_TONES),
      hair: pick(rand, HAIR),
      coat: pick(rand, [0xf6f2e8, 0xf2ece0, 0xefe9f2]),
      lower: pick(rand, [0xf0ebe0, 0xebe5d8, 0xf2ede4, 0xf0ebe0, 0x5b1f7a, 0x1d4d3a]),
      hat: hat === CharHat.boater ? 0xe6cb88 : pick(rand, [0xf4efe4, 0x5b1f7a, 0x1d4d3a, 0x2a2430]),
      accent: pick(rand, [0x5b1f7a, 0x1d7a43, 0xf4efe4]),
      shirt: 0xffffff,
    }),
  };
}

/**
 * The named mission-givers, tailored to match their illustrated briefing portraits:
 * - Emmeline Pankhurst: deep purple plumed picture hat, tailored dark jacket, cameo & WSPU rosette/sash
 * - Dr Elsie Inglis: round gold spectacles, Scottish green tweed jacket, crisp white collar & NUWSS rosette/sash
 * - Marion Wallace Dunlop: navy coat & draped artist's cape, plum hat, WSPU rosette/sash
 * - Inspector MacLeod: dark navy custodian tunic, epaulettes, handlebar moustache & gold whistle chain
 */
export const MAIN_CHARACTER_LOOKS: Record<'pankhurst' | 'inglis' | 'dunlop' | 'macleod', CharacterLook> = {
  pankhurst: {
    body: CharBody.lady,
    hat: CharHat.picture,
    sash: CharPattern.wspu,
    extras: CharExtra.rosette,
    colours: colours({
      skin: 0xf0cdb0,
      hair: 0x4a3426,
      coat: 0x3d2b52,
      lower: 0x2a1f38,
      hat: 0x4a1d6e,
      accent: 0x1b7a43,
      shirt: 0xf6f0f8,
    }),
  },
  inglis: {
    body: CharBody.lady,
    hat: CharHat.boater,
    sash: CharPattern.suffragist,
    extras: CharExtra.glasses | CharExtra.rosette,
    colours: colours({
      skin: 0xeec3a2,
      hair: 0x5a4030,
      coat: 0x2b4a3a,
      lower: 0x20352a,
      hat: 0xd9c08a,
      accent: 0xb71c1c,
      shirt: 0xf4efe4,
    }),
  },
  dunlop: {
    body: CharBody.lady,
    hat: CharHat.picture,
    sash: CharPattern.wspu,
    extras: CharExtra.cape | CharExtra.rosette,
    colours: colours({
      skin: 0xf2d0b6,
      hair: 0x8a5a2e,
      coat: 0x2f3a55,
      lower: 0x232a3f,
      hat: 0x5a3d6b,
      accent: 0x1b7a43,
      cape: 0x3a4766,
      shirt: 0xf4efe4,
    }),
  },
  macleod: MACLEOD_LOOK,
};

/** A Member of Parliament in 1909: dark frock coat, watch chains, spectacles, beards and top hats. */
export function mpLook(rand: () => number): CharacterLook {
  const hat = rand() < 0.4 ? CharHat.topHat : CharHat.none;
  return {
    body: CharBody.gent,
    hat,
    sash: CharPattern.none,
    extras:
      (rand() < 0.55 ? CharExtra.moustache : 0) |
      (rand() < 0.3 ? CharExtra.beard : 0) |
      (rand() < 0.25 ? CharExtra.glasses : 0) |
      (rand() < 0.55 ? CharExtra.watchChain : 0) |
      CharExtra.buttons,
    colours: colours({
      skin: pick(rand, SKIN_TONES.slice(0, 4)),
      hair: pick(rand, [0x3b281c, 0x6b6560, 0x9a948c, 0x2a1d16, 0xc8c2b8]),
      coat: pick(rand, [0x1e1c22, 0x24262e, 0x2a2420]),
      lower: pick(rand, [0x3a3a40, 0x4a4648, 0x2a2a2e]),
      hat: 0x18161a,
      accent: pick(rand, [0x7a2a3a, 0x2a3a5a, 0x9a7a2a, 0xd8d2c4]),
      shirt: 0xf6f2ea,
    }),
  };
}

/** Mr Speaker: black court dress, watch chain and the full white wig. */
export const SPEAKER_LOOK: CharacterLook = {
  body: CharBody.gent,
  hat: CharHat.none,
  sash: CharPattern.none,
  extras: CharExtra.buttons | CharExtra.watchChain,
  colours: colours({
    skin: 0xf0c9a8,
    hair: 0xf2eee4,
    coat: 0x16141a,
    lower: 0x16141a,
    hat: 0x16141a,
    accent: 0xf2eee4,
    shirt: 0xf6f2ea,
  }),
};
