/**
 * Words for the class display. The 12 postcards themselves come straight from
 * the game (src/data/postcards.ts), so the wall always matches what pupils find.
 */
import type { DistrictId } from '../src/types/game';

export type Tone = 'purple' | 'green' | 'gold' | 'brick' | 'navy';

export interface Heading {
  title: string;
  sub: string;
  tone: Tone;
  icons: readonly [string, string];
}

export const HEADINGS: readonly Heading[] = [
  { title: 'The Big Question', sub: 'What is the best way to change an unfair law?', tone: 'purple', icons: ['scales', 'lightbulb'] },
  { title: 'Suffragists & Suffragettes', sub: 'Two wings, one goal: Votes for Women', tone: 'green', icons: ['rosetteGreen', 'rosettePurple'] },
  { title: 'We Are Learning To…', sub: 'Our “I can” statements', tone: 'gold', icons: ['star', 'pencil'] },
  { title: 'Hidden History Postcards', sub: '12 true stories hidden in the game', tone: 'brick', icons: ['postcard', 'map'] },
  { title: 'Meet the Campaigners', sub: 'The real people behind the game', tone: 'navy', icons: ['people', 'medal'] },
  { title: 'The Road to the Vote', sub: 'Our timeline, 1897 to today', tone: 'purple', icons: ['hourglass', 'timeline'] },
  { title: 'Word Wall', sub: 'Key words for our learning', tone: 'green', icons: ['book', 'quill'] },
  { title: 'Our Banners', sub: 'Designed in the style of Marion Wallace Dunlop', tone: 'gold', icons: ['banner', 'paint'] },
  { title: 'Deeds or Words?', sub: 'Where do you stand?', tone: 'brick', icons: ['speech', 'megaphone'] },
  { title: 'Read All About It!', sub: 'Our newspaper front pages', tone: 'navy', icons: ['newspaper', 'quill'] },
  { title: 'Our Voice Today', sub: 'How can we speak up peacefully?', tone: 'green', icons: ['ballot', 'heart'] },
  { title: 'Our Grand March', sub: 'Our class choices and campaign results', tone: 'purple', icons: ['march', 'chart'] },
];

export type Area = 'SOC' | 'LIT' | 'HWB' | 'EXA' | 'MNU' | 'OWN';

export interface ICan {
  code: string;
  area: Area;
  text: string;
  where: string;
  icon: string;
}

export const AREA_INFO: Readonly<Record<Area, { name: string; tone: Tone }>> = {
  SOC: { name: 'Social Studies', tone: 'purple' },
  LIT: { name: 'Literacy & English', tone: 'green' },
  HWB: { name: 'Health & Wellbeing', tone: 'brick' },
  EXA: { name: 'Expressive Arts', tone: 'gold' },
  MNU: { name: 'Numeracy & Maths', tone: 'navy' },
  OWN: { name: 'My own goal', tone: 'gold' },
};

export const I_CAN: readonly ICan[] = [
  {
    code: 'SOC 2-01a',
    area: 'SOC',
    text: 'I can use primary and secondary sources to find out about the fight for Votes for Women.',
    where: 'Read the real quotes on the 12 History Postcards (press P).',
    icon: 'scroll',
  },
  {
    code: 'SOC 2-02a',
    area: 'SOC',
    text: 'I can put events from 1897 to 1928 in order on a timeline and explain what changed.',
    where: 'Add each postcard you find to our class timeline.',
    icon: 'timeline',
  },
  {
    code: 'SOC 2-03a',
    area: 'SOC',
    text: 'I can explain how Scottish women like Dr Elsie Inglis and Marion Wallace Dunlop helped shape Scotland’s story.',
    where: 'Missions with Elsie Inglis and Marion Wallace Dunlop, and the 1909 Gude Cause march.',
    icon: 'thistle',
  },
  {
    code: 'SOC 2-04a',
    area: 'SOC',
    text: 'I can compare who could vote in 1909 with who can vote today.',
    where: 'Report Card question 1, and our timeline’s last box.',
    icon: 'scales',
  },
  {
    code: 'SOC 2-05a',
    area: 'SOC',
    text: 'I can explain why the people and events of the suffrage campaign were important.',
    where: 'The “Real history” notes on every mission briefing.',
    icon: 'medal',
  },
  {
    code: 'SOC 2-06a',
    area: 'SOC',
    text: 'I can discuss why Suffragists and Suffragettes chose different tactics, and what happened because of their choices.',
    where: 'Your three big choices: Missions 2, 4 and 6.',
    icon: 'signpost',
  },
  {
    code: 'SOC 2-16a',
    area: 'SOC',
    text: 'I can explain how women were treated unfairly in 1909, and how this affected their lives.',
    where: 'Ethel Moorhead, Princess Sophia and the 1911 census boycott (Mission 5).',
    icon: 'scalesTilt',
  },
  {
    code: 'SOC 2-17a',
    area: 'SOC',
    text: 'I can describe how democracy works in Scotland and the rights and responsibilities of citizens.',
    where: 'Report Card question 3: active citizenship today.',
    icon: 'parliament',
  },
  {
    code: 'SOC 2-18a',
    area: 'SOC',
    text: 'I can explain how an election works and what MPs do.',
    where: 'Petitioning Parliament, the 1918 Act and our class mock election.',
    icon: 'ballot',
  },
  {
    code: 'LIT 2-08a',
    area: 'LIT',
    text: 'I can tell fact from opinion, and spot when a newspaper is trying to persuade me.',
    where: 'The newspaper front pages and the “Real or Game?” panels.',
    icon: 'newspaper',
  },
  {
    code: 'LIT 2-09a',
    area: 'LIT',
    text: 'I can share my ideas in a discussion, listen to others and sum up the main points.',
    where: 'Driver and navigator pairs, and our “Deeds or Words?” debate.',
    icon: 'speech',
  },
  {
    code: 'LIT 2-29a',
    area: 'LIT',
    text: 'I can persuade others using good reasons and evidence.',
    where: 'The “Win them over” mini-games and the soapbox speech.',
    icon: 'megaphone',
  },
  {
    code: 'HWB 2-09a',
    area: 'HWB',
    text: 'I can explain my rights and the responsibilities that come with them, and use them peacefully.',
    where: 'Mission 6: chalk or broken pane? Nobody is ever hurt.',
    icon: 'shield',
  },
  {
    code: 'EXA 2-05a',
    area: 'EXA',
    text: 'I can design a banner that shares a message, inspired by Marion Wallace Dunlop.',
    where: 'The Mission 3 banners and our banner design sheet.',
    icon: 'paint',
  },
  {
    code: 'MNU 2-20b',
    area: 'MNU',
    text: 'I can collect our class’s game results and show them in a graph.',
    where: 'Report Card scores and our Class Results chart.',
    icon: 'chart',
  },
  {
    code: 'My goal',
    area: 'OWN',
    text: '',
    where: '',
    icon: 'pencil',
  },
];

export interface Word {
  word: string;
  meaning: string;
  icon: string;
  tone: Tone;
}

export const WORDS: readonly Word[] = [
  { word: 'Suffrage', meaning: 'The right to vote in elections.', icon: 'ballot', tone: 'purple' },
  { word: 'Franchise', meaning: 'Who is allowed to vote.', icon: 'clipboard', tone: 'green' },
  { word: 'Enfranchise', meaning: 'To give someone the right to vote.', icon: 'key', tone: 'gold' },
  { word: 'Suffragist', meaning: 'A peaceful campaigner for votes for women (NUWSS).', icon: 'rosetteGreen', tone: 'green' },
  { word: 'Suffragette', meaning: 'A militant campaigner for votes for women (WSPU).', icon: 'rosettePurple', tone: 'purple' },
  { word: 'Militant', meaning: 'Ready to use bold, forceful action.', icon: 'window', tone: 'brick' },
  { word: 'Petition', meaning: 'A request signed by lots of people.', icon: 'clipboard', tone: 'navy' },
  { word: 'Procession', meaning: 'An organised march.', icon: 'march', tone: 'gold' },
  { word: 'Hunger strike', meaning: 'Refusing to eat as a protest.', icon: 'plate', tone: 'brick' },
  { word: 'MP', meaning: 'Member of Parliament: elected to make laws.', icon: 'parliament', tone: 'navy' },
  { word: 'Bail', meaning: 'Money paid so a prisoner can go free until their trial.', icon: 'coins', tone: 'gold' },
  { word: 'Civil disobedience', meaning: 'Openly breaking a rule to protest.', icon: 'railings', tone: 'purple' },
];

export type Wing = 'suffragist' | 'suffragette' | 'both' | 'law' | 'today';

export interface TimelineEvent {
  date: string;
  text: string;
  wing: Wing;
  cards: readonly number[];
}

export const TIMELINE: readonly TimelineEvent[] = [
  { date: '1897', text: 'Millicent Fawcett leads the newly united NUWSS: the Suffragists.', wing: 'suffragist', cards: [7] },
  { date: '1903', text: 'Emmeline Pankhurst starts the WSPU in Manchester: the Suffragettes.', wing: 'suffragette', cards: [5] },
  { date: 'Oct 1908', text: 'Pankhurst in court: “We are here not because we are law-breakers…”', wing: 'suffragette', cards: [5] },
  { date: '1909', text: 'Marion Wallace Dunlop stencils the Bill of Rights in Parliament, then begins the first hunger strike.', wing: 'suffragette', cards: [3] },
  { date: '9 Oct 1909', text: 'The Gude Cause Procession marches along Princes Street, Edinburgh.', wing: 'both', cards: [1] },
  { date: '1909–14', text: 'Ethel Moorhead and the Tax Resistance League: “No taxation without representation!”', wing: 'suffragette', cards: [4] },
  { date: '2 Apr 1911', text: 'Census boycott. Princess Sophia refuses to fill in her form; Emily Wilding Davison hides in Parliament.', wing: 'both', cards: [6, 10] },
  { date: '17 Jun 1911', text: 'Women’s Coronation Procession: about 40,000 marchers in London.', wing: 'both', cards: [8] },
  { date: 'Mar 1912', text: 'The WSPU window-smashing campaign: “the argument of the broken pane”.', wing: 'suffragette', cards: [] },
  { date: '1913', text: 'The “Cat and Mouse” Act. Emily Wilding Davison dies after a protest at the Epsom Derby.', wing: 'law', cards: [9, 10] },
  { date: '1913', text: 'Police raid the WSPU, but The Suffragette newspaper keeps printing in secret.', wing: 'suffragette', cards: [] },
  { date: '1914', text: 'War begins. Dr Elsie Inglis sets up the Scottish Women’s Hospitals.', wing: 'suffragist', cards: [2] },
  { date: '6 Feb 1918', text: 'About 8.4 million women over 30 (with property) win the vote.', wing: 'law', cards: [11] },
  { date: '2 Jul 1928', text: 'Equal Franchise Act: women vote on the same terms as men, at 21.', wing: 'law', cards: [12] },
  { date: '2015', text: 'Scotland lowers the voting age to 16 for Scottish Parliament and council elections.', wing: 'today', cards: [] },
  { date: '20__', text: 'My first vote! I will be 16 in the year ______.', wing: 'today', cards: [] },
];

export const WING_INFO: Readonly<Record<Wing, { label: string; tone: Tone }>> = {
  suffragist: { label: 'Suffragists', tone: 'green' },
  suffragette: { label: 'Suffragettes', tone: 'purple' },
  both: { label: 'Both wings', tone: 'gold' },
  law: { label: 'A new law', tone: 'navy' },
  today: { label: 'Today', tone: 'brick' },
};

export const DISTRICT_NAMES: Readonly<Record<DistrictId, string>> = {
  princes_parade: 'Princes Parade & Gardens',
  fleet_press: 'Fleet Press Quarter',
  wspu_hq: 'WSPU HQ & Tea Rooms',
  market_square: 'Market Square & Clocktower',
  royal_mile: 'Royal Mile & Bail House',
  parliament_square: 'Parliament Square',
};

export interface PostcardExtra {
  wing: Wing;
  prompt: string;
  words: readonly string[];
  postmark: readonly [string, string];
}

/** Display-only extras for each postcard: which wing it belongs to and a writing task for the back. */
export const POSTCARD_EXTRAS: Readonly<Record<string, PostcardExtra>> = {
  pc_gude_cause_1909: {
    wing: 'both',
    prompt:
      'It is 9 October 1909. You are marching along Princes Street with the Musselburgh fishwives and thousands of others. Write to a friend: what can you see, hear and feel?',
    words: ['procession', 'banner', 'Princes Street', 'fishwives', 'Gude Cause'],
    postmark: ['EDINBURGH', '9 OCT 1909'],
  },
  pc_elsie_inglis: {
    wing: 'suffragist',
    prompt:
      'Dr Inglis was told to “go home and sit still”. Write to her and cheer her on, or write as Elsie, telling a friend your plan for the Scottish Women’s Hospitals.',
    words: ['doctor', 'hospital', 'determined', 'suffragist', 'Scotland'],
    postmark: ['EDINBURGH', '1914'],
  },
  pc_marion_dunlop: {
    wing: 'suffragette',
    prompt:
      'You are Marion Wallace Dunlop in June 1909. Write a postcard explaining why you stencilled words from the Bill of Rights onto a wall in Parliament.',
    words: ['stencil', 'Bill of Rights', 'petition', 'artist', 'Parliament'],
    postmark: ['LONDON', 'JUNE 1909'],
  },
  pc_ethel_moorhead: {
    wing: 'suffragette',
    prompt:
      'The tax collector has written to Ethel Moorhead. Write her reply, explaining “no taxation without representation” in your own words.',
    words: ['tax', 'representation', 'fair', 'vote', 'refuse'],
    postmark: ['DUNDEE', '1912'],
  },
  pc_emmeline_pankhurst: {
    wing: 'suffragette',
    prompt:
      'Write to Emmeline Pankhurst. Do you agree with her motto “Deeds, not words”? Give at least one reason why, or why not.',
    words: ['WSPU', 'militant', 'deeds', 'motto', 'law-makers'],
    postmark: ['MANCHESTER', '1903'],
  },
  pc_sophia_duleep_singh: {
    wing: 'suffragette',
    prompt:
      'It is census night, 2 April 1911. Princess Sophia has refused to fill in her census form. Write a postcard from her explaining why.',
    words: ['census', 'boycott', 'citizen', 'taxes', 'Hampton Court'],
    postmark: ['HAMPTON COURT', '2 APR 1911'],
  },
  pc_millicent_fawcett: {
    wing: 'suffragist',
    prompt:
      'Millicent Fawcett believed in patient, peaceful persuasion. Write a postcard to persuade a friend to sign a petition for votes for women.',
    words: ['petition', 'peaceful', 'persuade', 'NUWSS', 'courage'],
    postmark: ['LONDON', '1897'],
  },
  pc_coronation_1911: {
    wing: 'both',
    prompt:
      'Around 40,000 women are marching through London while a band plays The March of the Women. Describe the scene for someone back home in Scotland.',
    words: ['procession', 'anthem', 'banners', 'crowd', 'together'],
    postmark: ['LONDON', '17 JUNE 1911'],
  },
  pc_cat_and_mouse_1913: {
    wing: 'law',
    prompt:
      'Many people thought the Cat and Mouse Act was unfair. Write a postcard to your MP saying what you think of it, and why.',
    words: ['Act', 'prison', 'hunger strike', 'unfair', 'MP'],
    postmark: ['LONDON', '25 APR 1913'],
  },
  pc_emily_davison: {
    wing: 'suffragette',
    prompt:
      'On census night 1911, Emily Wilding Davison hid in a cupboard in the Houses of Parliament! Write her postcard from the cupboard: what is it like, and why is she there?',
    words: ['census', 'Parliament', 'hide', 'address', 'brave'],
    postmark: ['WESTMINSTER', '2 APR 1911'],
  },
  pc_act_1918: {
    wing: 'law',
    prompt:
      'It is 1918. Some women can vote for the first time, but only if they are over 30 and own property. Write to a friend who still can’t vote. Is it fair?',
    words: ['vote', 'election', 'property', 'thirty', 'fair'],
    postmark: ['LONDON', '6 FEB 1918'],
  },
  pc_act_1928: {
    wing: 'law',
    prompt:
      'It is 2 July 1928. Women over 21 can now vote, just like men! Write a postcard to a campaigner from 1909 telling them the news.',
    words: ['equal', 'franchise', 'twenty-one', 'victory', 'campaign'],
    postmark: ['LONDON', '2 JULY 1928'],
  },
};

export const MISSION_ROUTE: readonly (
  | { kind: 'joint'; id: string; title: string; note: string }
  | { kind: 'choice'; id: string; a: { id: string; title: string; note: string }; b: { id: string; title: string; note: string } }
)[] = [
  { kind: 'joint', id: 'M1', title: 'Hot Off the Press', note: 'Cycle the city handing out leaflets.' },
  {
    kind: 'choice',
    id: 'M2',
    a: { id: '2A', title: 'Petitions & Soapbox', note: '10 signatures, then a speech.' },
    b: { id: '2B', title: 'Megaphone at Parliament', note: 'Heckle an MP in the Commons.' },
  },
  { kind: 'joint', id: 'M3', title: 'Deeds on the Skyline', note: 'Hoist three giant banners.' },
  {
    kind: 'choice',
    id: 'M4',
    a: { id: '4A', title: 'Guilds & Tea Rooms', note: 'Win groups over for the march.' },
    b: { id: '4B', title: 'Pillar-Box Raid', note: 'Leaflets in pillar boxes, then the railings.' },
  },
  { kind: 'joint', id: 'M5', title: 'No Vote, No Census!', note: '1911: an all-night census vigil.' },
  {
    kind: 'choice',
    id: 'M6',
    a: { id: '6A', title: 'Chalk & Boycott', note: '1912: chalk slogans, then rally.' },
    b: { id: '6B', title: 'The Broken Pane', note: '1912: break empty Ministry windows.' },
  },
  { kind: 'joint', id: 'M7', title: 'The Underground Press', note: '1913: rescue the printing plates.' },
  { kind: 'joint', id: 'M8', title: 'Breaking the Cordon', note: 'Smuggle the Gude Cause banner.' },
  { kind: 'joint', id: 'M9', title: 'The Grand March', note: 'Lead 30+ marchers to Parliament.' },
];
