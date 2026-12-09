import './display.css';
import { POSTCARDS } from '../src/data/postcards';
import { POSTCARD_DID_YOU_KNOW } from '../src/data/learning';
import { HEADINGS, I_CAN, POSTCARD_EXTRAS, TIMELINE, WORDS } from './data';
import {
  bannerDesignPage,
  bigQuestionPage,
  bubblesPage,
  buntingPage,
  campaignerPage,
  charactersPage,
  classResultsPage,
  coverPage,
  headingsPage,
  iCanPage,
  missionRoutePage,
  newspaperPage,
  opinionSheet,
  placardsPage,
  planPage,
  postcardBack,
  postcardFront,
  postcardOwnBack,
  postcardOwnFront,
  rosettesPage,
  timelineSheet,
  titleSheet,
  trackerPage,
  twoWingsPage,
  wordsPage,
  type PageDef,
  type SectionId,
  type TocEntry,
} from './pages';

declare global {
  interface Window {
    __DISPLAY_READY__?: boolean;
    __DISPLAY_PAGES__?: number;
  }
}

function pairs<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

function buildBody(): PageDef[] {
  const pages: PageDef[] = [];

  pages.push(titleSheet('DEEDS', '★  VOTES FOR WOMEN  ★', 'big'));
  pages.push(titleSheet('NOT', 'EDINBURGH  ·  LONDON', 'mid'));
  pages.push(titleSheet('WORDS', '★  A GUDE CAUSE MAKS A STRONG ARM  ★', 'big'));

  const glyphs = ['V', 'O', 'T', 'E', 'S', '★', 'F', 'O', 'R', '★', 'W', 'O', 'M', 'E', 'N'];
  for (const set of pairs(glyphs, 3)) pages.push(buntingPage(set));

  for (const [a, b] of pairs(HEADINGS, 2)) pages.push(headingsPage(a, b));

  pages.push(bigQuestionPage(), twoWingsPage(), charactersPage(), missionRoutePage());

  for (const [a, b] of pairs(I_CAN, 2)) pages.push(iCanPage(a, b));
  pages.push(trackerPage());

  for (const pc of POSTCARDS) {
    const extra = POSTCARD_EXTRAS[pc.id];
    if (!extra) throw new Error(`No display extras for postcard ${pc.id}`);
    pages.push(postcardFront(pc, extra, POSTCARD_DID_YOU_KNOW[pc.id] ?? ''));
    pages.push(postcardBack(pc, extra));
  }
  pages.push(postcardOwnFront(), postcardOwnBack());

  const sheets = pairs(TIMELINE, 4);
  sheets.forEach((events, i) => pages.push(timelineSheet(events, i, sheets.length)));

  for (const set of pairs(WORDS, 4)) pages.push(wordsPage(set));

  pages.push(opinionSheet(0), opinionSheet(1), rosettesPage());
  pages.push(
    bubblesPage([
      'I think the Suffragists / Suffragettes did more to win the vote because…',
      'If I lived in 1909, I would campaign by…',
    ]),
    bubblesPage(['Is it ever right to break a rule to change an unfair law? I think…', 'One thing that surprised me about the fight for the vote was…']),
  );
  pages.push(bannerDesignPage(), newspaperPage(), campaignerPage(), placardsPage(), classResultsPage());
  return pages;
}

const TOC_META: readonly Omit<TocEntry, 'pages'>[] = [
  { section: 'title', title: 'Title banner', desc: 'DEEDS · NOT · WORDS on three sheets', icon: 'banner', tone: 'purple' },
  { section: 'bunting', title: 'Colour-in bunting', desc: 'VOTES FOR WOMEN pennants', icon: 'march', tone: 'green' },
  { section: 'headings', title: 'Section headings', desc: '12 ribbon headings, two per sheet', icon: 'star', tone: 'gold' },
  { section: 'posters', title: 'Big ideas posters', desc: 'Big Question, two wings, who’s who, mission tally', icon: 'scales', tone: 'navy' },
  { section: 'ican', title: '“I can” statements', desc: '15 CfE cards, own goal and a pupil tracker', icon: 'pencil', tone: 'gold' },
  { section: 'postcards', title: 'History postcards', desc: 'All 12 from the game, front and back, plus No. 13', icon: 'postcard', tone: 'brick' },
  { section: 'timeline', title: 'Timeline', desc: '1897 to “my first vote”, with frames to draw in', icon: 'timeline', tone: 'purple' },
  { section: 'words', title: 'Word wall', desc: '12 key words with sentence lines', icon: 'book', tone: 'green' },
  { section: 'joinin', title: 'Join in: write & draw', desc: 'Opinion line, rosettes, bubbles, banner, newspaper…', icon: 'quill', tone: 'brick' },
  { section: 'teacher', title: 'Teacher pages', desc: 'This cover and a layout plan', icon: 'map', tone: 'navy' },
];

function range(first: number, last: number): string {
  return first === last ? `${first}` : `${first}–${last}`;
}

function assemble(): PageDef[] {
  const body = buildBody();
  const front = 2; // cover + plan
  const toc: TocEntry[] = TOC_META.map((m) => {
    if (m.section === 'teacher') return { ...m, pages: range(1, front) };
    const idx = body.map((p, i) => (p.section === m.section ? i : -1)).filter((i) => i >= 0);
    const first = (idx[0] ?? 0) + front + 1;
    const last = (idx[idx.length - 1] ?? 0) + front + 1;
    return { ...m, pages: range(first, last) };
  });
  const postcardPages: { n: number; pages: string; title: string }[] = [];
  body.forEach((p, i) => {
    if (p.postcard === undefined) return;
    const existing = postcardPages.find((x) => x.n === p.postcard);
    const pageNo = i + front + 1;
    if (existing) existing.pages = `${existing.pages.split('–')[0]}–${pageNo}`;
    else postcardPages.push({ n: p.postcard, pages: `${pageNo}`, title: '' });
  });
  return [coverPage(toc), planPage(postcardPages, toc), ...body];
}

function render(pages: readonly PageDef[]): void {
  const root = document.getElementById('pages');
  if (!root) throw new Error('#pages missing');
  root.innerHTML = pages
    .map(
      (p, i) =>
        `<section class="page ${p.orient} ${p.cls ?? ''}" data-section="${p.section as SectionId}">${p.html}<div class="pgno${p.dark ? ' light' : ''}">${i + 1}</div></section>`,
    )
    .join('');
}

/** Shrink text that overflows its box. data-fit="w": one line; "h"/"h2": until its box stops overflowing. */
function fitText(): void {
  const els = Array.from(document.querySelectorAll<HTMLElement>('[data-fit]'));
  for (const el of els) {
    const mode = el.dataset.fit ?? 'w';
    let size = parseFloat(getComputedStyle(el).fontSize);
    const min = size * 0.5;
    const box = mode === 'w' ? el : (el.closest<HTMLElement>('[data-fit-box]') ?? el.parentElement ?? el);
    const over = (): boolean => (mode === 'w' ? el.scrollWidth > el.clientWidth + 1 : box.scrollHeight > box.clientHeight + 1);
    let guard = 0;
    while (over() && size > min && guard < 80) {
      size -= 0.5;
      el.style.fontSize = `${size}px`;
      guard += 1;
    }
  }
}

/** Draw writing lines as real rules, which print crisper than a repeating gradient. */
function ruleLines(): void {
  const pxPerMm = 96 / 25.4;
  for (const el of Array.from(document.querySelectorAll<HTMLElement>('.lines'))) {
    const raw = getComputedStyle(el).getPropertyValue('--lh').trim() || '9mm';
    const lh = raw.endsWith('mm') ? parseFloat(raw) * pxPerMm : parseFloat(raw);
    if (!(lh > 0)) continue;
    const count = Math.floor((el.clientHeight + 1) / lh);
    let html = '';
    for (let k = 1; k <= count; k += 1) html += `<div class="rl" style="top:${(k * lh - 0.3 * pxPerMm).toFixed(2)}px"></div>`;
    el.insertAdjacentHTML('beforeend', html);
  }
}

async function waitForImages(): Promise<void> {
  const imgs = Array.from(document.images);
  await Promise.all(imgs.map((img) => (img.complete ? Promise.resolve() : img.decode().catch(() => undefined))));
  // SVG <image> elements inside postcards
  const svgImgs = Array.from(document.querySelectorAll('image')).map((im) => im.getAttribute('href') ?? '');
  await Promise.all(
    [...new Set(svgImgs)].filter(Boolean).map(
      (src) =>
        new Promise<void>((resolve) => {
          const i = new Image();
          i.onload = () => resolve();
          i.onerror = () => resolve();
          i.src = src;
        }),
    ),
  );
}

async function main(): Promise<void> {
  const pages = assemble();
  render(pages);
  await document.fonts.ready;
  await waitForImages();
  fitText();
  // The postcard title fits after the summary has been sized, so run once more.
  fitText();
  ruleLines();
  window.__DISPLAY_PAGES__ = pages.length;
  window.__DISPLAY_READY__ = true;
}

void main();
