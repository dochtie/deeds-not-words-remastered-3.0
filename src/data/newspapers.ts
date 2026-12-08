import type {
  CampaignProfile,
  DistrictId,
  GameState,
  MissionId,
  NewspaperIssue,
} from '../types/game';
import { getMissionById } from './missions';

const DISTRICT_DISPLAY_NAMES: Readonly<Record<DistrictId, string>> = {
  princes_parade: 'Princes Parade & Gardens',
  fleet_press: 'Fleet Press Quarter',
  wspu_hq: 'WSPU HQ & Tea Rooms',
  market_square: 'Market Square & Clocktower',
  royal_mile: 'Royal Mile & Bail House',
  parliament_square: 'Parliament Square',
};

const MISSION_POSTER_ASSETS: Readonly<Record<MissionId, string>> = {
  m1_hot_off_press: './assets/art/poster_votes.png',
  m2_suffragist: './assets/art/portrait_inglis.webp',
  m2_suffragette: './assets/art/portrait_pankhurst.webp',
  m3_deeds_on_skyline: './assets/art/portrait_dunlop.webp',
  m4_suffragist: './assets/art/portrait_inglis.webp',
  m4_suffragette: './assets/art/poster_votes.png',
  m5_census_boycott: './assets/art/portrait_inglis.webp',
  m6_chalk_boycott: './assets/art/portrait_inglis.webp',
  m6_broken_pane: './assets/art/portrait_pankhurst.webp',
  m7_underground_press: './assets/art/portrait_dunlop.webp',
  m5_breaking_cordon: './assets/art/portrait_pankhurst.webp',
  m6_grand_march: './assets/art/poster_votes.png',
};

const MISSION_MASTHEADS: Readonly<Record<CampaignProfile, string>> = {
  suffragist: 'THE CALEDONIAN CHRONICLE',
  balanced: 'THE EDWARDIAN CHRONICLE',
  suffragette: 'VOTES FOR WOMEN EXTRA',
};

const ARREST_MASTHEADS: Readonly<Record<CampaignProfile, string>> = {
  suffragist: 'THE CALEDONIAN CHRONICLE — BAIL EDITION',
  balanced: 'THE EDWARDIAN CHRONICLE — SPECIAL BAIL EDITION',
  suffragette: 'VOTES FOR WOMEN — SPECIAL BAIL EDITION',
};

function profileEditorial(profile: CampaignProfile, state: Readonly<GameState>): string {
  switch (profile) {
    case 'suffragist':
      return `Our correspondents note the steady power of lawful persuasion: following Dr Elsie Inglis's peaceful suffragist lead, Public Support now stands at ${state.publicSupport}% across the city.`;
    case 'suffragette':
      return `True to the bold "Deeds, Not Words" spirit of the WSPU, dramatic non-violent action has gripped every newsstand, pushing Press Coverage to ${state.pressCoverage}%.`;
    case 'balanced':
      return `Just as in real Edwardian history, campaigners are uniting calm suffragist persuasion (${state.publicSupport}% Public Support) with headline-grabbing suffragette energy (${state.pressCoverage}% Press Coverage).`;
  }
}

function arrestSummaryNote(arrestCount: number): string {
  if (arrestCount <= 0) return 'Spotless record: 0 arrests';
  if (arrestCount === 1) return 'Bailed out once by the WSPU';
  return `Bailed out ${arrestCount} times by the WSPU`;
}

export function createMissionNewspaper(
  missionId: MissionId,
  state: Readonly<GameState>,
  profile: CampaignProfile,
): NewspaperIssue {
  const mission = getMissionById(missionId);
  const masthead = MISSION_MASTHEADS[profile];
  const posterAsset = MISSION_POSTER_ASSETS[missionId];
  const editorial = profileEditorial(profile, state);
  const bailNote = arrestSummaryNote(state.arrestCount);
  const postcardCount = state.collectedPostcards.length;

  let dateLine = 'EDINBURGH & LONDON — 1909';
  let headline = 'VOTES FOR WOMEN CAMPAIGN GAINS MOMENTUM!';
  let subheadline = 'Citizens gather across the Edwardian city to debate equal voting rights.';
  let body = editorial;
  let editionNote = `Support: ${state.publicSupport}% • Press: ${state.pressCoverage}% • ${bailNote}`;

  switch (missionId) {
    case 'm1_hot_off_press':
      dateLine = 'EDINBURGH & LONDON — OCTOBER 1909';
      headline = 'VOTES FOR WOMEN HITS THE STREETS!';
      subheadline =
        'Cycling volunteer delivers fresh Fleet Press leaflets to eager citizens across Market Square.';
      body = `Shopkeepers, clerks, and passers-by in Market Square paused to read fresh editions of Votes for Women delivered by Safety Bicycle from Fleet Press Hall. ${editorial}`;
      break;

    case 'm2_suffragist':
      dateLine = 'EDINBURGH & LONDON — NOVEMBER 1909';
      headline = 'PEACEFUL PETITIONERS WIN OVER MARKET SQUARE!';
      subheadline =
        'Ten new signatures from Princes Gardens and a stirring Soapbox speech draw warm applause.';
      body = `Addressing a respectful crowd from the Market Square Soapbox Podium, suffragist speakers explained why Scottish and UK women deserve an equal voice in Parliament — earning cheers (plus a warm letter of backing from Wallyford schoolmaster Mr Williams!) without a single police whistle blown. ${editorial}`;
      break;

    case 'm2_suffragette':
      dateLine = 'HOUSES OF PARLIAMENT — NOVEMBER 1909';
      headline = 'PARLIAMENT CHAMBER INTERRUPTED — DEEDS NOT WORDS!';
      subheadline =
        'Campaigner enters the House of Commons Strangers\' Gallery to question the Cabinet MP before a nimble getaway!';
      body = `Reporters in the Westminster press gallery scrambled for their notebooks when a campaigner stepped right inside the Houses of Parliament Debating Chamber and boldly asked the Cabinet MP when Scottish and British women would win the vote! ${editorial}`;
      break;

    case 'm3_deeds_on_skyline':
      dateLine = 'EDINBURGH & LONDON — SPRING 1910';
      headline = 'VOTES FOR WOMEN FLIES OVER THE SKYLINE!';
      subheadline =
        'Three towering purple, white, and green banners unfurl above Market Clocktower, Fleet Press, and Princes Monument.';
      body = `Commuters looked skyward in amazement this morning as giant hand-painted "VOTES FOR WOMEN" banners unfurled simultaneously across three city landmarks, proving creative spectacle can capture every eye peacefully. ${editorial}`;
      break;

    case 'm4_suffragist':
      dateLine = 'EDINBURGH & LONDON — AUTUMN 1910';
      headline = 'GUILDS & TEA ROOMS BACK THE GRAND MARCH!';
      subheadline = `Printers, teachers, fishwives, and university graduates pledge support (${state.marchersRecruited} marchers ready).`;
      body = `Travelling by Campaign Motorcar between Fleet Press Quarter, WSPU Tea Rooms, Market Guildhall, and Royal Mile Hall, Dr Elsie Inglis's organisers united working groups across the city ahead of the Grand March. ${editorial}`;
      break;

    case 'm4_suffragette':
      dateLine = 'PARLIAMENT SQUARE — AUTUMN 1910';
      headline = 'PILLAR-BOX LEAFLET RAID & RAILINGS STANDOFF!';
      subheadline =
        'Votes for Women pamphlets fill four red pillar boxes before rhythmic chants ring out at Parliament Railings.';
      body = `Postal workers discovered neat bundles of suffrage leaflets inside four city pillar boxes just as bold chants of "Deeds, Not Words!" echoed from Parliament Railings in full view of Fleet Street photographers. ${editorial}`;
      break;

    case 'm5_census_boycott':
      dateLine = '2 APRIL 1911 — TWILIGHT CENSUS NIGHT';
      headline = 'NO VOTE, NO CENSUS! ALL-NIGHT VIGIL IN PRINCES GARDENS!';
      subheadline =
        'Hundreds of Scottish and UK women boycott the official household count under glowing gaslamps.';
      body = `From the cosy WSPU Tea Rooms parlor to Royal Mile boarding houses, women left their doors empty on Census Night and gathered peacefully at Princes Gardens Bandstand chanting "If women do not count, neither shall they be counted!" ${editorial}`;
      break;

    case 'm6_chalk_boycott':
      dateLine = 'EDINBURGH & LONDON — SPRING 1912';
      headline = 'PAVEMENT CHALK & BOYCOTT RALLY WIN OVER CITIZENS!';
      subheadline =
        'Bold "VOTES FOR WOMEN!" chalk slogans brighten four city squares ahead of a packed Market Square rally.';
      body = `Morning commuters stepped across neat white-and-purple chalk announcements calling for equal votes. Local teacher Mr Williams and readers across East Lothian praised Dr Elsie Inglis's lawful suffragist tactics for winning hearts and minds peacefully. ${editorial}`;
      break;

    case 'm6_broken_pane':
      dateLine = 'PARLIAMENT SQUARE — MARCH 1912';
      headline = 'ARGUMENT OF THE BROKEN PANE STUNS WESTMINSTER!';
      subheadline =
        'Paper-wrapped stones shatter empty Ministry windows with zero harm to people — sparking fierce national debate.';
      body = `Supporters of Emmeline Pankhurst argued that broken government glass forced stubborn politicians to notice women's rights, while many shopkeepers and suffragists warned it cost Public Support. Newspaper sales soared across Britain! ${editorial}`;
      break;

    case 'm7_underground_press':
      dateLine = 'FLEET PRESS & ROYAL MILE — SPRING 1913';
      headline = 'THE UNDERGROUND PRESS RAINS LEAFLETS FROM THE TRAM!';
      subheadline =
        'Rescued copper plates print a secret Royal Mile cellar edition before fluttering leaflets blanket Princes Parade.';
      body = `Despite police patrols around Fleet Press, volunteers smuggled the printing plates into a hidden Royal Mile cellar, inked the cast-iron rotary press, and showered cheering crowds from the upper deck of a Double-Decker Tram! ${editorial}`;
      break;

    case 'm5_breaking_cordon':
      dateLine = 'ROYAL MILE — JUNE 1913';
      headline = 'THE GUDE CAUSE BANNER REACHES THE ARCH!';
      subheadline =
        "Quick thinking via tram and Royal Mile alleys carries the embroidered silk banner past Inspector MacLeod's cordon.";
      body = `Cheers erupted beneath the Royal Mile Assembly Arch as the famous "A Gude Cause Maks a Strong Arm" silk banner arrived safely despite heavy boulevard patrols. Every district is now ready for the Grand March! ${editorial}`;
      break;

    case 'm6_grand_march': {
      dateLine = 'GRAND PROCESSION FINALE — EDINBURGH & LONDON';
      if (profile === 'suffragist') {
        headline = 'PEACEFUL THOUSANDS MARCH TO PARLIAMENT!';
      } else if (profile === 'suffragette') {
        headline = 'DEEDS NOT WORDS! GRAND MARCH SHAKES PARLIAMENT!';
      } else {
        headline = 'UNITED MOVEMENT MARCHES FOR VOTES FOR WOMEN!';
      }
      subheadline = `${state.marchersRecruited} marchers (including the Wallyford P7 delegation!) parade to Parliament to deliver the Petition!`;
      body = `Bands played The March of the Women as ${state.marchersRecruited} banner-bearers and newly recruited citizens paraded peacefully past Inspector MacLeod's final cordon to present the Women's Suffrage Petition on the steps of Parliament. ${editorial}`;
      editionNote = `Grand March Finale • Marchers: ${state.marchersRecruited} • Support: ${state.publicSupport}% • Press: ${state.pressCoverage}% • Postcards: ${postcardCount}/12 • ${bailNote}`;
      break;
    }
  }

  return {
    id: `${missionId}_${profile}_${state.completedMissions.length}`,
    variant: missionId === 'm6_grand_march' ? 'finale' : 'mission',
    masthead,
    dateLine,
    headline,
    subheadline,
    body,
    editionNote,
    posterAsset,
    supportDelta: mission.rewardSupport,
    pressDelta: mission.rewardPress,
  };
}

export function createMrWilliamsNewspaper(
  state: Readonly<GameState>,
): NewspaperIssue {
  return {
    id: `mr_williams_special_${state.completedMissions.length}`,
    variant: 'mission',
    masthead: 'THE WALLYFORD & EDINBURGH CHRONICLE',
    dateLine: 'EAST LOTHIAN & EDINBURGH — SPECIAL EXTRA EDITION',
    headline: 'LOCAL TEACHER MR WILLIAMS SUPPORTS SUFFRAGIST MOVEMENT!',
    subheadline:
      'Well-known Wallyford Primary P7 schoolmaster signs Dr Elsie Inglis\'s petition and inspires young citizens to debate equal voting rights.',
    body: `Crowds along Princes Parade broke into warm applause today when local teacher Mr Williams stepped out of Dr Elsie Inglis's Bookshop to add his signature to the Scottish Women's Suffrage Petition. Speaking to our correspondent between marking P7 jotters, Mr Williams declared: "Every young citizen in Wallyford deserves to see how ordinary people stood up for fairness with courage, kindness, and teamwork — Deeds, Not Words!" Extra copies are already flying off the Wallyford newsstands!`,
    editionNote: `Hidden Classroom Extra • Support: ${state.publicSupport}% • Press: ${state.pressCoverage}% • Wallyford P7 Special`,
    posterAsset: './assets/art/portrait_mr_williams.webp',
    supportDelta: 3,
    pressDelta: 2,
  };
}

export function createArrestNewspaper(
  state: Readonly<GameState>,
  profile: CampaignProfile,
): NewspaperIssue {
  const districtName = DISTRICT_DISPLAY_NAMES[state.currentDistrict];
  const masthead = ARREST_MASTHEADS[profile];
  const headline =
    state.arrestCount <= 1
      ? 'SUFFRAGETTE ARRESTED — BAILED OUT BY WSPU!'
      : 'ARRESTED AGAIN — BAILED OUT TO FRONT-PAGE CHEERS!';
  const subheadline = `Escorted calmly from ${districtName} to Calton Bail House (Bail #${Math.max(1, state.arrestCount)}) — Press Coverage surges +5%!`;
  const body = `Inspector MacLeod's constables escorted the spirited campaigner peacefully from ${districtName} to Calton Bail House, where WSPU supporters paid bail promptly with everyone safe and unharmed. Front-page Press Coverage jumped +5% to ${state.pressCoverage}%. ${profileEditorial(profile, state)}`;
  const editionNote = `Calton Bail House Release • Arrests: ${state.arrestCount} • Support: ${state.publicSupport}% • Press: ${state.pressCoverage}%`;

  return {
    id: `arrest_${state.arrestCount}_${profile}`,
    variant: 'arrest',
    masthead,
    dateLine: `CALTON BAIL HOUSE — ${districtName.toUpperCase()}`,
    headline,
    subheadline,
    body,
    editionNote,
    posterAsset: './assets/art/portrait_macleod.webp',
    supportDelta: 0,
    pressDelta: 5,
  };
}
