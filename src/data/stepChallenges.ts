/**
 * v2.2 Step Challenges — short, friendly mini-games that replace many plain "press E" steps.
 * Every challenge can always be completed (no fail state); wrong answers give a gentle,
 * historically accurate hint. Esc steps back and the pupil can try again at the beacon.
 */

export interface PersuadeOption {
  text: string;
  best: boolean;
  reply: string; // What the listener says back (teaches why it works or not)
}

export interface PersuadeChallenge {
  kind: 'persuade';
  title: string;
  speaker: string;
  objection: string;
  options: readonly PersuadeOption[];
  success: string;
}

export interface SloganChallenge {
  kind: 'slogan';
  title: string;
  slogan: string; // Capital letters and spaces only; pupils type it on the keyboard
  hint: string;
}

export interface SneakChallenge {
  kind: 'sneak';
  title: string;
  task: string; // e.g. "Post 3 bundles of pamphlets"
  bundles: number;
}

export interface RopeChallenge {
  kind: 'rope';
  title: string;
  task: string;
  pulls: number;
}

export interface AimChallenge {
  kind: 'aim';
  title: string;
  task: string;
}

export interface SortItem {
  text: string;
  bin: 0 | 1;
  fact: string;
}

export interface SortChallenge {
  kind: 'sort';
  title: string;
  prompt: string;
  bins: readonly [string, string];
  items: readonly SortItem[];
}

export type StepChallengeSpec =
  | PersuadeChallenge
  | SloganChallenge
  | SneakChallenge
  | RopeChallenge
  | AimChallenge
  | SortChallenge;

const sneak = (task: string): SneakChallenge => ({
  kind: 'sneak',
  title: 'Pillar-Box Pamphlet Raid',
  task,
  bundles: 3,
});

const aim = (place: string): AimChallenge => ({
  kind: 'aim',
  title: `The Argument of the Broken Pane — ${place}`,
  task: 'Wait until the marker is over the EMPTY window, then throw. Never aim at people!',
});

const rope = (place: string): RopeChallenge => ({
  kind: 'rope',
  title: `Hoist the Banner — ${place}`,
  task: 'Pull the rope each time the brass pulley glows gold.',
  pulls: 4,
});

export const STEP_CHALLENGES: Readonly<Record<string, StepChallengeSpec>> = {
  // ---- Mission 1: learn the difference between suffragists and suffragettes ----
  m1_s2_collect_bundles: {
    kind: 'sort',
    title: 'Fleet Press Hall — Pack the Right Satchel',
    prompt: 'Sort each card into the right satchel before you deliver the newspapers.',
    bins: ['Suffragists (peaceful)', 'Suffragettes (Deeds, Not Words)'],
    items: [
      {
        text: 'Millicent Fawcett',
        bin: 0,
        fact: 'Millicent Fawcett led the peaceful NUWSS suffragists.',
      },
      {
        text: 'Emmeline Pankhurst',
        bin: 1,
        fact: 'Emmeline Pankhurst founded the WSPU suffragettes in 1903.',
      },
      {
        text: 'Petitions and letters to MPs',
        bin: 0,
        fact: 'Suffragists used petitions, letters and meetings.',
      },
      {
        text: 'Interrupting politicians',
        bin: 1,
        fact: 'Suffragettes interrupted meetings to get into the newspapers.',
      },
      {
        text: '"The Common Cause" newspaper',
        bin: 0,
        fact: '"The Common Cause" was the suffragists\' newspaper.',
      },
      {
        text: 'Motto: "Deeds, not words"',
        bin: 1,
        fact: '"Deeds, not words" was the suffragette motto.',
      },
    ],
  },

  // ---- Mission 3: hoist the skyline banners ----
  m3_s1_banner_clocktower: rope('Market Clocktower'),
  m3_s2_banner_fleet_press: rope('Fleet Press Hall'),
  m3_s3_banner_monument: rope('Princes Monument'),

  // ---- Mission 4A: persuade four groups to join the march ----
  m4a_s2_guild_printers: {
    kind: 'persuade',
    title: "Printers' Guild — Recruit the Printers",
    speaker: 'Head Printer',
    objection: '"Why should printers march? We have newspapers to finish!"',
    options: [
      {
        text: 'Women work in print shops too, but have no say in the laws about their pay.',
        best: true,
        reply: '"True enough — my own sister sets type here. We\'ll march!"',
      },
      {
        text: 'There will be free cake at the end.',
        best: false,
        reply: '"Cake? I need a better reason than cake to leave the presses."',
      },
      {
        text: 'Because Inspector MacLeod says you must.',
        best: false,
        reply: '"The Inspector? He\'d rather we stayed home! Try again."',
      },
    ],
    success: "The Printers' Guild will march with their banner!",
  },
  m4a_s3_guild_tea_rooms: {
    kind: 'persuade',
    title: "Tea Rooms — Recruit the Scottish Teachers",
    speaker: 'Head Teacher',
    objection: '"Teachers must be respectable. Is marching in the street really proper?"',
    options: [
      {
        text: 'A march is just a shout — it doesn\'t matter.',
        best: false,
        reply: '"Then why should I bother? Give me a real reason."',
      },
      {
        text: 'Women teach the nation\'s children, yet cannot vote for the people who run the schools.',
        best: true,
        reply: '"That is a lesson worth teaching. The teachers will march!"',
      },
      {
        text: 'You\'ll get a day off school.',
        best: false,
        reply: '"The march is on a Saturday, dear. Try again."',
      },
    ],
    success: 'The Scottish Teachers will march together!',
  },
  m4a_s4_guild_market: {
    kind: 'persuade',
    title: 'Market Guildhall — Recruit the Fishwives & Traders',
    speaker: 'Musselburgh Fishwife',
    objection: '"We work hard enough at the harbour. What has the vote got to do with us?"',
    options: [
      {
        text: 'The vote lets you choose who makes the laws about your work, prices and harbour.',
        best: true,
        reply: '"Well, if it\'s about the harbour — count every one of us in!"',
      },
      {
        text: 'Voting is only for rich people anyway.',
        best: false,
        reply: '"Then it\'s no use to me, is it? Try again."',
      },
      {
        text: 'You can sell fish to the marchers.',
        best: false,
        reply: '"Ha! Nobody buys herring at a march. Try again."',
      },
    ],
    success: 'The Fishwives & Traders will march in their striped skirts!',
  },
  m4a_s5_guild_royal_mile: {
    kind: 'persuade',
    title: 'Royal Mile Hall — Recruit the University Graduates',
    speaker: 'Graduate',
    objection: '"We already have university degrees. Isn\'t that enough?"',
    options: [
      {
        text: 'Degrees are not important.',
        best: false,
        reply: '"I worked hard for mine! Try again."',
      },
      {
        text: 'You should stay at home and study.',
        best: false,
        reply: '"That is exactly what the anti-suffragists say! Try again."',
      },
      {
        text: 'Even women with degrees cannot vote, while many men with no degree can.',
        best: true,
        reply:
          '"Quite right. In 1908 Scottish women graduates took their case all the way to the House of Lords — and lost. We\'ll march in our gowns!"',
      },
    ],
    success: 'The University Graduates will march in their academic gowns!',
  },

  // ---- Mission 4B: sneak past the constable at the pillar boxes ----
  m4b_s1_pillar_1: sneak('Post 3 bundles of leaflets into Pillar Box #1'),
  m4b_s2_pillar_2: sneak('Post 3 bundles of leaflets into Pillar Box #2'),
  m4b_s3_pillar_3: sneak('Post 3 bundles of leaflets into Pillar Box #3'),
  m4b_s4_pillar_4: sneak('Post 3 bundles of leaflets into Pillar Box #4'),

  // ---- Mission 5: persuade people to join the Census boycott ----
  m5c_s2_bookshop: {
    kind: 'persuade',
    title: 'Bookshop — Invite the Scottish Writers',
    speaker: 'Writer',
    objection: '"Isn\'t hiding from the census breaking the rules?"',
    options: [
      {
        text: 'Staying out all night is peaceful. It says: if women don\'t count, we won\'t be counted.',
        best: true,
        reply: '"A peaceful protest with a clever message — I\'ll write about it!"',
      },
      {
        text: 'Nobody will ever find out.',
        best: false,
        reply: '"The whole point is that people DO find out! Try again."',
      },
      {
        text: 'The census is boring.',
        best: false,
        reply: '"That\'s not a reason. Try again."',
      },
    ],
    success: 'The Scottish writers will join the Census vigil!',
  },
  m5c_s3_royal_mile: {
    kind: 'persuade',
    title: 'Royal Mile — Invite the Weavers',
    speaker: 'Mill Weaver',
    objection: '"We need our sleep — the mill opens at six tomorrow!"',
    options: [
      {
        text: 'You will get extra pay for coming.',
        best: false,
        reply: '"Nobody is paying anyone tonight! Try again."',
      },
      {
        text: 'Women in the mills work as hard as any man, but the Government counts us without asking us.',
        best: true,
        reply: '"That\'s the truth. One night\'s sleep is worth it — we\'ll come!"',
      },
      {
        text: 'It will only take five minutes.',
        best: false,
        reply: '"The vigil is all night, lass! Try again."',
      },
    ],
    success: 'The weavers will join the lantern-lit vigil!',
  },
  m5c_s4_market_house: {
    kind: 'persuade',
    title: 'Market Square — Invite the Boarding-House Residents',
    speaker: 'Landlady',
    objection: '"Will one night away from home really make any difference?"',
    options: [
      {
        text: 'No, but it will be fun.',
        best: false,
        reply: '"Then I\'ll stay in by the fire. Try again."',
      },
      {
        text: 'Only if the police see us.',
        best: false,
        reply: '"I don\'t want the police! Try again."',
      },
      {
        text: 'If thousands of women stay away, the count will be wrong — and every newspaper will notice.',
        best: true,
        reply: '"Thousands of us? Then count me OUT of that census!"',
      },
    ],
    success: 'The boarding-house residents will stay out all night!',
  },

  // ---- Mission 6A: type the chalk slogans ----
  m6a_s1_chalk_princes: {
    kind: 'slogan',
    title: 'Chalk the Flagstones — Princes Parade',
    slogan: 'VOTES FOR WOMEN',
    hint: 'Type the letters on your keyboard to chalk the slogan.',
  },
  m6a_s2_chalk_market: {
    kind: 'slogan',
    title: 'Chalk the Flagstones — Market Square',
    slogan: 'JOIN THE RALLY',
    hint: 'Type the letters on your keyboard to chalk the invitation.',
  },
  m6a_s3_chalk_fleet: {
    kind: 'slogan',
    title: 'Chalk the Flagstones — Fleet Press Hall',
    slogan: 'MEETING TONIGHT',
    hint: 'Type the letters on your keyboard to chalk the meeting notice.',
  },
  m6a_s4_chalk_mile: {
    kind: 'slogan',
    title: 'Chalk the Cobbles — Royal Mile',
    slogan: 'A GUDE CAUSE',
    hint: '"A Gude Cause" is Scots for "a good cause". Type it to chalk it!',
  },

  // ---- Mission 6B: aim only at the empty windows ----
  m6b_s1_win_treasury: aim('Treasury Office'),
  m6b_s2_win_ministry: aim('West Ministry'),
  m6b_s3_win_chancery: aim('Chancery Office'),
  m6b_s4_win_market: aim('Market Tax Office'),

  // ---- Mission 7: fact-check the front page ----
  m7_s2_fetch_plates: {
    kind: 'sort',
    title: 'Fleet Press Hall — Fact-Check the Copper Plates',
    prompt: 'Only true facts go on the front page! Sort each plate.',
    bins: ['Print it — TRUE', 'Melt it down — FALSE'],
    items: [
      {
        text: 'Police raided the suffragette offices in 1913.',
        bin: 0,
        fact: 'True — but volunteers kept the newspaper going.',
      },
      {
        text: 'Women over 21 could already vote in 1913.',
        bin: 1,
        fact: 'False — that did not happen until 1928.',
      },
      {
        text: 'The "Cat and Mouse Act" was passed in 1913.',
        bin: 0,
        fact: 'True — it let hunger strikers out of prison, then re-arrested them.',
      },
      {
        text: 'All suffragists agreed with breaking windows.',
        bin: 1,
        fact: 'False — many suffragists strongly disagreed with it.',
      },
      {
        text: 'Emily Wilding Davison campaigned with the WSPU.',
        bin: 0,
        fact: 'True — she was a determined WSPU campaigner.',
      },
    ],
  },

  // ---- Missions 8 & 9 ----
  m6_s1_assemble_arch: rope('Assembly Arch'),
  m6_s5_deliver_petition: {
    kind: 'persuade',
    title: 'Parliament Steps — Deliver the Petition',
    speaker: 'Member of Parliament',
    objection: '"Why should Parliament listen to this petition?"',
    options: [
      {
        text: 'Because thousands of men and women from every town have signed it.',
        best: true,
        reply: '"Thousands? From every town? Very well — I shall take it into the House."',
      },
      {
        text: 'Because we will make lots of noise if you don\'t.',
        best: false,
        reply: '"Noise alone won\'t change my mind. Try again."',
      },
      {
        text: 'Because it is very long.',
        best: false,
        reply: '"Long, yes — but WHO signed it? Try again."',
      },
    ],
    success: 'The Petition is delivered to Parliament!',
  },
};

export function getStepChallenge(stepId: string): StepChallengeSpec | null {
  return STEP_CHALLENGES[stepId] ?? null;
}
