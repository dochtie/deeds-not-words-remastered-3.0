import type { MissionId } from '../types/game';

/**
 * v2.2 Learning content: post-mission questions, "Real or Game?" panels,
 * path-choice reasons with "what really happened", and postcard "Did you know?" facts.
 * Pure data so it can be unit-tested and reviewed by teachers.
 */

export interface MissionQuiz {
  question: string;
  options: readonly [string, string, string];
  correctIndex: 0 | 1 | 2;
  explain: string; // Shown after answering (right or wrong)
}

export const MISSION_QUIZZES: Readonly<Record<MissionId, MissionQuiz>> = {
  m1_hot_off_press: {
    question: 'What were "Votes for Women" and "The Common Cause"?',
    options: [
      'Newspapers sold on street corners to explain the campaign',
      'The names of two Edinburgh trams',
      'Songs sung at football matches',
    ],
    correctIndex: 0,
    explain:
      'Volunteers sold these suffrage newspapers for a penny so ordinary people could read why women deserved the vote.',
  },
  m2_suffragist: {
    question: 'How did suffragists like Dr Elsie Inglis try to win the vote?',
    options: [
      'By breaking windows',
      'With petitions, letters, meetings and peaceful speeches',
      'By refusing to pay for tram tickets',
    ],
    correctIndex: 1,
    explain:
      'Suffragists used lawful, peaceful methods to show that lots of ordinary citizens agreed with them.',
  },
  m2_suffragette: {
    question: 'What question did suffragettes shout at political meetings?',
    options: [
      'When does the next tram leave?',
      'Who will win the Derby?',
      'Will the Liberal Government give votes to women?',
    ],
    correctIndex: 2,
    explain:
      'In 1905 Christabel Pankhurst and Annie Kenney asked this at a meeting in Manchester and were arrested. It put the campaign in the newspapers.',
  },
  m3_deeds_on_skyline: {
    question: 'What did the suffragette colours purple, white and green stand for?',
    options: [
      'Dignity, purity and hope',
      'The colours of the Edinburgh trams',
      'The only paint colours sold in 1909',
    ],
    correctIndex: 0,
    explain:
      'The WSPU chose purple for dignity, white for purity and green for hope in 1908, so supporters could be spotted in a crowd.',
  },
  m4_suffragist: {
    question: 'Why did teachers, fishwives, doctors and graduates march in separate groups in 1909?',
    options: [
      'Because they had got lost',
      'To show women from every walk of life wanted the vote',
      'To sell fish to Parliament',
    ],
    correctIndex: 1,
    explain:
      "Marching in organised groups showed that women of every job and background supported the cause — a powerful picture for newspapers.",
  },
  m4_suffragette: {
    question: 'Why did some suffragettes chain themselves to railings?',
    options: [
      'To keep warm in winter',
      'So the police could not quickly move them while they spoke',
      'To practise for a race',
    ],
    correctIndex: 1,
    explain:
      'In 1908 suffragettes chained themselves to the railings at Downing Street so they could keep speaking while police found the keys.',
  },
  m5_census_boycott: {
    question: 'What does a census count?',
    options: [
      'Every tram ticket sold',
      'Every vote women had cast',
      'Every person living in each home',
    ],
    correctIndex: 2,
    explain:
      'Campaigners said: "If women do not count in elections, they will not be counted in the census!" — so many stayed away from home on 2 April 1911.',
  },
  m6_chalk_boycott: {
    question: 'Why did suffragists chalk slogans on pavements?',
    options: [
      'It was cheap, and everyone walking to work would see the message',
      'To mark the way home in the dark',
      'Because paper had not been invented',
    ],
    correctIndex: 0,
    explain:
      'Chalking meeting times and slogans was a free, peaceful way to reach thousands of workers and shoppers every morning.',
  },
  m6_broken_pane: {
    question: 'Why did many suffragists disagree with breaking windows in 1912?',
    options: [
      'They wanted to break even more windows',
      'They worried it would lose public sympathy for the cause',
      'They thought glass was too expensive to make',
    ],
    correctIndex: 1,
    explain:
      'Millicent Fawcett\'s suffragists believed damage would turn people against votes for women. People still debate which tactics helped most.',
  },
  m7_underground_press: {
    question: 'What did volunteers do when police raided suffragette offices in 1913?',
    options: [
      'Kept printing The Suffragette newspaper in secret places',
      'Stopped campaigning for ever',
      'Moved the newspaper to Australia',
    ],
    correctIndex: 0,
    explain:
      'Printers and volunteers moved the work from place to place so The Suffragette kept appearing every week.',
  },
  m5_breaking_cordon: {
    question: 'Which motto was stitched on a banner in the 1909 Edinburgh procession?',
    options: ['Mind the Gap', 'A Gude Cause Maks a Strong Arm', 'Keep Calm and Carry On'],
    correctIndex: 1,
    explain:
      '"A Gude Cause Maks a Strong Arm" is Scots for "a good cause makes a strong arm" — campaigners stitched beautiful silk banners by hand.',
  },
  m6_grand_march: {
    question: 'In which year did ALL women in the UK get the vote on the same terms as men?',
    options: ['1909', '1928', '1950'],
    correctIndex: 1,
    explain:
      'In 1918 some women over 30 won the vote. In 1928 the Equal Franchise Act finally gave the vote to all women aged 21 and over, the same as men.',
  },
};

export interface RealOrGame {
  real: readonly string[];
  game: readonly string[];
}

export const REAL_OR_GAME: Readonly<Record<MissionId, RealOrGame>> = {
  m1_hot_off_press: {
    real: [
      'Volunteers sold "Votes for Women" and "The Common Cause" on busy street corners.',
      'Dr Elsie Inglis was a real Edinburgh doctor who led Scottish suffragists.',
    ],
    game: [
      'Elsie Inglis did not run a bookshop — she was a surgeon who later set up hospitals in the First World War.',
      'The city is a made-up mix of Edinburgh and London.',
    ],
  },
  m2_suffragist: {
    real: [
      'Suffragists collected huge petitions and gave open-air speeches.',
      "Millicent Fawcett led the National Union of Women's Suffrage Societies (NUWSS).",
    ],
    game: [
      'Real petitions took months and came from towns all over Britain, not one garden.',
      'Speeches did not need a rhythm game!',
    ],
  },
  m2_suffragette: {
    real: [
      'Suffragettes interrupted politicians by asking "Will the Liberal Government give votes to women?"',
      'Many were arrested for doing this.',
    ],
    game: [
      'Nobody drove an open-top motorcar into Parliament Square to do it.',
      'Inspector MacLeod is a made-up character.',
    ],
  },
  m3_deeds_on_skyline: {
    real: [
      'Marion Wallace Dunlop was a real Scottish artist and suffragette.',
      'In 1909 she stencilled words from the Bill of Rights onto a wall in Parliament.',
    ],
    game: [
      'She did not hang banners from a clocktower while being chased.',
      'The three skyline banners are invented for the game.',
    ],
  },
  m4_suffragist: {
    real: [
      'Edinburgh\'s 1909 Gude Cause procession had groups of teachers, graduates, nurses and fishwives.',
      'Thousands of people marched along Princes Street.',
    ],
    game: [
      'Groups were organised by letters and meetings, not by driving a motorcar between halls.',
    ],
  },
  m4_suffragette: {
    real: [
      'In 1908 suffragettes chained themselves to the railings at Downing Street.',
      'In 1912–13 some suffragettes spoiled letters in post boxes by pouring in ink.',
    ],
    game: ['The game shows leaflets in the pillar boxes instead of ink.', 'The railings chant is invented.'],
  },
  m5_census_boycott: {
    real: [
      'The census boycott happened on the night of 2 April 1911.',
      'Women held all-night parties and vigils so they would not be counted.',
      'Emily Wilding Davison hid overnight in a cupboard inside Parliament!',
    ],
    game: ['The tea-room and boarding-house visits are made up.'],
  },
  m6_chalk_boycott: {
    real: [
      'Suffragists really did chalk slogans and meeting times on pavements.',
      'Most suffragists kept campaigning peacefully in 1912.',
    ],
    game: ['The "Great Chalk Campaign" across four squares is invented.'],
  },
  m6_broken_pane: {
    real: [
      'In March 1912 suffragettes broke shop and office windows in London.',
      'Emmeline Pankhurst called it "the argument of the broken pane".',
      'Many suffragettes went to prison for it.',
    ],
    game: [
      'The game uses empty Ministry windows. In real life they were busy shop windows in the West End.',
    ],
  },
  m7_underground_press: {
    real: [
      'Police raided the WSPU offices in 1913.',
      'The Suffragette newspaper kept being printed every week.',
    ],
    game: ['There was no secret Royal Mile cellar or leaflet shower from a tram.'],
  },
  m5_breaking_cordon: {
    real: [
      'Suffrage societies carried beautiful hand-stitched silk banners.',
      '"A Gude Cause Maks a Strong Arm" was a real banner motto.',
    ],
    game: ["Inspector MacLeod's cordon and the tram escape are invented."],
  },
  m6_grand_march: {
    real: [
      "Around 40,000 women marched in London's 1911 Coronation Procession.",
      'Ethel Smyth wrote "The March of the Women" in 1911 — the tune on your gramophone!',
    ],
    game: [
      'Real change came from new laws in 1918 and 1928, not from one petition on the steps.',
    ],
  },
};

export type BranchSlot = 2 | 4 | 6;

export interface PathReasonSet {
  suffragist: readonly string[];
  suffragette: readonly string[];
  history: string; // What really happened
}

export const PATH_REASONS: Readonly<Record<BranchSlot, PathReasonSet>> = {
  2: {
    suffragist: [
      'Peaceful persuasion changes people\'s minds for good.',
      'I want to stay within the law.',
      'Petitions prove lots of ordinary people agree.',
    ],
    suffragette: [
      'Polite letters have been ignored for 40 years.',
      'Bold actions get on the front page.',
      'Deeds, not words — we need action now!',
    ],
    history:
      'Both happened! Suffragists (NUWSS) collected petitions and held meetings. Suffragettes (WSPU) interrupted meetings and many were arrested. The peaceful NUWSS grew to be the bigger group.',
  },
  4: {
    suffragist: [
      'A huge march shows everyone standing together.',
      'More people will join a friendly, peaceful march.',
      'Every community deserves a voice.',
    ],
    suffragette: [
      'If we are chained to the railings, they must listen.',
      'Reporters will write about it.',
      'Marching has not worked fast enough.',
    ],
    history:
      "Both happened! Edinburgh's 1909 Gude Cause procession had thousands of marchers. In 1908 suffragettes chained themselves to the railings at Downing Street.",
  },
  6: {
    suffragist: [
      'Breaking windows might lose public support.',
      'Chalk messages reach people every morning.',
      'We can win without damaging anything.',
    ],
    suffragette: [
      'Glass can be replaced, but our rights are being denied.',
      'Parliament broke its promise again.',
      'Headlines put pressure on the Government.',
    ],
    history:
      'Both happened in 1912. Suffragettes broke windows in London and many were jailed. Suffragists disagreed and kept campaigning peacefully. Historians still debate which tactics helped most — what do you think?',
  },
};

export const POSTCARD_DID_YOU_KNOW: Readonly<Record<string, string>> = {
  pc_gude_cause_1909:
    'Musselburgh fishwives — from right next door to Wallyford — marched in their striped skirts!',
  pc_elsie_inglis:
    'When Elsie Inglis offered to help in the war she was told to "go home and sit still". She set up hospitals anyway!',
  pc_marion_dunlop:
    'Marion Wallace Dunlop was the first suffragette to go on hunger strike, in July 1909.',
  pc_ethel_moorhead:
    'Ethel Moorhead refused to pay her taxes, saying there should be "no taxation without representation".',
  pc_emmeline_pankhurst:
    'Emmeline Pankhurst started the WSPU in her own front room in Manchester in 1903.',
  pc_sophia_duleep_singh:
    'Princess Sophia sold suffrage newspapers right outside Hampton Court Palace, where she lived!',
  pc_millicent_fawcett:
    'Millicent Fawcett was the first woman to get a statue in Parliament Square — in 2018.',
  pc_coronation_1911:
    'Composer Ethel Smyth once conducted "The March of the Women" from a prison window — using a toothbrush!',
  pc_cat_and_mouse_1913:
    'It was nicknamed the "Cat and Mouse Act" because prisoners were let go and then caught again, like a cat playing with a mouse.',
  pc_emily_davison:
    "On Census night 1911 Emily Davison's address was written down as the House of Commons!",
  pc_act_1918:
    'In the 1918 election, Constance Markievicz became the first woman elected to Parliament.',
  pc_act_1928:
    'The 1928 Act added about five million women voters at once.',
};
