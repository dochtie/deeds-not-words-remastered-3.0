import type { DistrictId, PostcardDef, Vec2 } from '../types/game';
import {
  WORLD_PLAYABLE_LIMIT,
  findNearestSafePoint,
  getDistrictAt,
  isPointInSolidBuilding,
} from '../world/cityData';

const SAFE_CLEARANCE = 2.0;
const SAFE_LIMIT = WORLD_PLAYABLE_LIMIT - 5;

function ensureClearPostcardPos(x: number, z: number, expectedDistrict: DistrictId): Vec2 {
  const isValid = (cx: number, cz: number): boolean =>
    Math.abs(cx) <= SAFE_LIMIT &&
    Math.abs(cz) <= SAFE_LIMIT &&
    getDistrictAt(cx, cz) === expectedDistrict &&
    !isPointInSolidBuilding(cx, cz, SAFE_CLEARANCE, 0);

  if (isValid(x, z)) {
    return { x, z };
  }

  const dirs: readonly Vec2[] = [
    { x: 0, z: 1 },
    { x: 0, z: -1 },
    { x: 1, z: 0 },
    { x: -1, z: 0 },
    { x: 1, z: 1 },
    { x: -1, z: 1 },
    { x: 1, z: -1 },
    { x: -1, z: -1 },
  ];
  for (let dist = 4; dist <= 40; dist += 4) {
    for (const d of dirs) {
      const cx = Math.round(x + d.x * dist);
      const cz = Math.round(z + d.z * dist);
      if (isValid(cx, cz)) {
        return { x: cx, z: cz };
      }
    }
  }
  return findNearestSafePoint(x, z, SAFE_CLEARANCE, 0);
}

export const POSTCARDS: readonly PostcardDef[] = [
  // NW: Princes Parade & Gardens
  {
    id: 'pc_gude_cause_1909',
    number: 1,
    title: '1909 Edinburgh Gude Cause Procession',
    year: '9 October 1909',
    district: 'princes_parade',
    position: ensureClearPostcardPos(-194, -206, 'princes_parade'),
    summary:
      'On 9 October 1909, thousands of women marched along Princes Street in Edinburgh in the great Gude Cause pageant. Led by Flora Drummond, doctors, teachers, university graduates, and Musselburgh fishwives walked together with bright embroidered banners to ask Parliament for votes for women.',
    quote: 'A Gude Cause Maks a Strong Arm.',
    attribution: 'Banner carried in the Edinburgh Gude Cause Procession, 9 October 1909',
  },
  {
    id: 'pc_elsie_inglis',
    number: 2,
    title: 'Dr Elsie Inglis',
    year: '1864–1917',
    district: 'princes_parade',
    position: ensureClearPostcardPos(-100, -165, 'princes_parade'),
    summary:
      "Edinburgh doctor Elsie Inglis helped lead the Scottish Federation of Women's Suffrage Societies, campaigning through lawful petitions and peaceful speeches. When war began in 1914 and officials turned her away, she founded the Scottish Women's Hospitals, running fourteen medical units across Europe.",
    quote: 'My good lady, go home and sit still.',
    attribution:
      "British War Office remark to Dr Elsie Inglis (1914), which she defied by founding the Scottish Women's Hospitals",
  },

  // NE: Fleet Press Quarter
  {
    id: 'pc_marion_dunlop',
    number: 3,
    title: 'Marion Wallace Dunlop',
    year: '1864–1942',
    district: 'fleet_press',
    position: ensureClearPostcardPos(194, -206, 'fleet_press'),
    summary:
      'Born in Inverness, artist Marion Wallace Dunlop designed suffrage banners and campaigned with the WSPU. In June 1909, she stencilled words from the 1689 Bill of Rights onto a wall in Parliament. When jailed in July 1909, she began the first suffragette hunger strike.',
    quote:
      'It is the right of the subjects to petition the King, and all commitments and prosecutions for such petitionings are illegal.',
    attribution: 'Bill of Rights (1689), stencilled in Parliament by Marion Wallace Dunlop in June 1909',
  },
  {
    id: 'pc_ethel_moorhead',
    number: 4,
    title: 'Ethel Moorhead',
    year: '1869–1955',
    district: 'fleet_press',
    position: ensureClearPostcardPos(100, -135, 'fleet_press'),
    summary:
      'Painter Ethel Moorhead was a fearless Scottish suffragette who campaigned across Dundee and Edinburgh. She refused to pay taxes until women could vote. Arrested several times for protest actions, her bravery against harsh prison treatment in 1914 sparked huge public debate across Scotland.',
    quote: 'No taxation without representation!',
    attribution: "Motto of the Women's Tax Resistance League (1909–1914)",
  },

  // CW: WSPU HQ & Tea Rooms
  {
    id: 'pc_emmeline_pankhurst',
    number: 5,
    title: 'Emmeline Pankhurst',
    year: '1858–1928',
    district: 'wspu_hq',
    position: ensureClearPostcardPos(-206, -6, 'wspu_hq'),
    summary:
      "In 1903, Emmeline Pankhurst founded the Women's Social and Political Union in Manchester with her daughters Christabel and Sylvia. Tired of ignored petitions, she urged suffragettes to use bold public protests under the motto Deeds, not words to keep suffrage in the news.",
    quote: 'We are here not because we are law-breakers; we are here in our efforts to become law-makers.',
    attribution: "Emmeline Pankhurst, Bow Street Magistrates' Court speech, October 1908",
  },
  {
    id: 'pc_sophia_duleep_singh',
    number: 6,
    title: 'Princess Sophia Duleep Singh',
    year: '1876–1948',
    district: 'wspu_hq',
    position: ensureClearPostcardPos(-100, 20, 'wspu_hq'),
    summary:
      'Princess Sophia Duleep Singh, daughter of the last Maharaja of the Sikh Empire and goddaughter of Queen Victoria, became a dedicated UK suffragette. She sold suffrage newspapers outside Hampton Court Palace, boycotted the 1911 Census, and refused to pay taxes without a vote.',
    quote:
      'When the women of England are enfranchised and the State acknowledges me as a citizen, I shall, of course, pay my share willingly.',
    attribution: 'Princess Sophia Duleep Singh, letter to the court, 1911',
  },

  // CE: Market Square & Clocktower
  {
    id: 'pc_millicent_fawcett',
    number: 7,
    title: 'Millicent Garrett Fawcett',
    year: '1847–1929',
    district: 'market_square',
    position: ensureClearPostcardPos(100, -25, 'market_square'),
    summary:
      "Millicent Garrett Fawcett led the National Union of Women's Suffrage Societies from 1897 to 1919. Believing in patient, lawful persuasion, she united hundreds of local suffragist groups behind petitions, meetings, and peaceful marches. In 2018 she became the first woman honoured with a statue in Parliament Square.",
    quote: 'Courage calls to courage everywhere, and its voice cannot be denied.',
    attribution: 'Millicent Garrett Fawcett, tribute speech (1920)',
  },
  {
    id: 'pc_coronation_1911',
    number: 8,
    title: "1911 Women's Coronation Procession",
    year: '17 June 1911',
    district: 'market_square',
    position: ensureClearPostcardPos(206, 15, 'market_square'),
    summary:
      "On 17 June 1911, around 40,000 women from more than twenty-eight suffrage societies marched five miles through London. Campaigners from Scotland, England, Wales, Ireland, India, and across the Commonwealth walked together carrying colourful banners while bands played Ethel Smyth's anthem, The March of the Women.",
    quote: 'Shout, shout, up with your song! Cry with the wind, for the dawn is breaking!',
    attribution: 'Cicely Hamilton, lyrics to The March of the Women (1911)',
  },

  // SW: Royal Mile & Bail House
  {
    id: 'pc_cat_and_mouse_1913',
    number: 9,
    title: '1913 Cat & Mouse Act',
    year: '25 April 1913',
    district: 'royal_mile',
    position: ensureClearPostcardPos(-206, 206, 'royal_mile'),
    summary:
      'Passed on 25 April 1913, the Prisoners (Temporary Discharge for Ill-Health) Act became known as the Cat and Mouse Act. It released jailed hunger-striking suffragettes temporarily, then arrested them again once they recovered. Many ordinary citizens thought this law was deeply unfair.',
    quote:
      'An Act to provide for the temporary discharge of prisoners whose further detention in prison is undesirable on account of the condition of their health.',
    attribution: 'Long title of the Prisoners (Temporary Discharge for Ill-Health) Act, Royal Assent 25 April 1913',
  },
  {
    id: 'pc_emily_davison',
    number: 10,
    title: 'Emily Wilding Davison',
    year: '1872–1913',
    district: 'royal_mile',
    position: ensureClearPostcardPos(-100, 155, 'royal_mile'),
    summary:
      'Emily Wilding Davison was a determined WSPU campaigner who fought tirelessly for equal voting rights. On Census night in April 1911, she hid overnight inside Parliament so her official address read House of Commons. She sadly lost her life protesting at the 1913 Epsom Derby.',
    quote: 'Deeds, not words.',
    attribution: "WSPU motto inscribed on Emily Wilding Davison's gravestone (1913)",
  },

  // SE: Parliament Square
  {
    id: 'pc_act_1918',
    number: 11,
    title: '1918 Representation of the People Act',
    year: '6 February 1918',
    district: 'parliament_square',
    position: ensureClearPostcardPos(100, 194, 'parliament_square'),
    summary:
      'On 6 February 1918, Parliament passed the Representation of the People Act, the first UK law granting women parliamentary votes. Around 8.4 million women aged thirty and over who met property rules won the franchise (the right to vote), though younger women were still excluded.',
    quote:
      'A woman shall be entitled to be registered as a parliamentary elector for a constituency (other than a university constituency) if she has attained the age of thirty years...',
    attribution: 'Section 4(1), Representation of the People Act 1918 (7 & 8 Geo. 5 c. 64), Royal Assent 6 February 1918',
  },
  {
    id: 'pc_act_1928',
    number: 12,
    title: '1928 Equal Franchise Act',
    year: '2 July 1928',
    district: 'parliament_square',
    position: ensureClearPostcardPos(206, 210, 'parliament_square'),
    summary:
      'On 2 July 1928, Parliament passed the Equal Franchise Act after more than sixty years of campaigning by suffragists and suffragettes alike. It granted all women aged twenty-one and over the exact same voting rights as men, adding five million new women voters.',
    quote: 'For the purpose of providing that the parliamentary franchise shall be the same for men and women...',
    attribution:
      'Section 1, Representation of the People (Equal Franchise) Act 1928 (18 & 19 Geo. 5 c. 12), Royal Assent 2 July 1928',
  },
];

export const POSTCARD_MAP: Readonly<Record<string, PostcardDef>> = POSTCARDS.reduce(
  (acc, card) => {
    acc[card.id] = card;
    return acc;
  },
  {} as Record<string, PostcardDef>,
);

export function getPostcardById(id: string): PostcardDef | undefined {
  return POSTCARD_MAP[id];
}

export function getPostcardsByDistrict(district: DistrictId): readonly PostcardDef[] {
  return POSTCARDS.filter((p) => p.district === district);
}
