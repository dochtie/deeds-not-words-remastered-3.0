import type { PostcardDef } from '../src/types/game';
import { C, TRICOLOUR, NUWSS_COLOURS, SCENES, bannerOnPoles, clockTower, esc, figure, icon, qrCode, stampRoundel, starPath, sunburst, svg } from './art';
import {
  AREA_INFO,
  DISTRICT_NAMES,
  I_CAN,
  MISSION_ROUTE,
  WING_INFO,
  type Heading,
  type ICan,
  type PostcardExtra,
  type TimelineEvent,
  type Tone,
  type Word,
} from './data';

export type Orientation = 'portrait' | 'landscape';
export type SectionId =
  | 'teacher'
  | 'title'
  | 'bunting'
  | 'headings'
  | 'posters'
  | 'ican'
  | 'postcards'
  | 'timeline'
  | 'words'
  | 'joinin';

export interface PageDef {
  section: SectionId;
  orient: Orientation;
  html: string;
  cls?: string;
  dark?: boolean;
  /** Postcard number, for the "print one postcard" list. */
  postcard?: number;
}

export interface TocEntry {
  section: SectionId;
  title: string;
  desc: string;
  icon: string;
  tone: Tone;
  pages: string;
}

const TONE_SOFT: Readonly<Record<Tone, string>> = {
  purple: C.purpleSoft,
  green: C.greenSoft,
  gold: C.goldSoft,
  brick: C.brickSoft,
  navy: C.navySoft,
};

const mmSvg = (w: number, h: number, body: string, cls = 'full-svg'): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" class="${cls}" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none">${body}</svg>`;

const cutH = (topMm: number): string => `<div class="cut-h" style="top:${topMm}mm"></div>`;
const cutV = (leftMm: number): string => `<div class="cut-v" style="left:${leftMm}mm"></div>`;

const JOIN_TILES: readonly (readonly [string, string, string])[] = [
  ['paint', 'Colour', 'bunting, rosettes and the banner'],
  ['postcard', 'Write', 'a postcard home from 1909'],
  ['timeline', 'Draw', 'each event on the timeline'],
  ['star', 'Track', 'colour an “I can” star'],
  ['rosettePurple', 'Decide', 'pin a rosette on the opinion line'],
  ['speech', 'Speak', 'fill a speech or thought bubble'],
  ['newspaper', 'Report', 'write the P7 Chronicle'],
  ['chart', 'Count', 'graph our class results'],
];

const ROUTE_ICONS: Readonly<Record<string, string>> = {
  M1: 'newspaper',
  M3: 'banner',
  M5: 'clipboard',
  M7: 'quill',
  M8: 'shield',
  M9: 'march',
};

/** A wide street scene for the Big Question poster: Suffragists on the left, Suffragettes on the right. */
function bigQuestionScene(): string {
  const W = 372;
  const H = 104;
  const G = 97;
  let s = `<rect width="${W}" height="${H}" fill="${C.goldLight}"/>`;
  s += sunburst(W, H, W / 2, G, C.goldLight, '#f6dd9f', 34);
  s += `<rect x="-2" y="${G}" width="${W + 4}" height="${H - G + 2}" fill="${C.stone}" stroke="${C.ink}" stroke-width="1.6"/>`;
  s += clockTower(W / 2 - 14, G, 28, 82, C.stone);
  s += bannerOnPoles(22, 146, 12, 26, G, ['LAW-ABIDING SUFFRAGISTS'], { band1: '#b3261e', band2: C.green });
  s += bannerOnPoles(226, 350, 12, 26, G, ['DEEDS NOT WORDS']);
  s += figure(22, G, 0.6, { coat: C.green, hat: 'boater', hatColor: C.cream, sash: 'nuwss', arm: 'right', skin: 1, hair: 1 });
  s += figure(64, G, 0.6, { coat: '#3a5f8a', hat: 'brim', hatColor: C.green, sash: 'nuwss', skin: 3, hair: 2 });
  s += figure(105, G, 0.6, { coat: C.brick, hat: 'bonnet', hatColor: C.cream, sash: 'nuwss', skin: 0, hair: 3 });
  s += figure(146, G, 0.6, { coat: C.navy, hat: 'boater', hatColor: C.cream, sash: 'nuwss', arm: 'left', skin: 2 });
  s += figure(226, G, 0.6, { coat: C.purpleDeep, hat: 'brim', hatColor: C.purple, feather: C.white, sash: 'wspu', arm: 'right', skin: 4 });
  s += figure(267, G, 0.6, { coat: '#2f2a3a', hat: 'beret', hatColor: C.purple, sash: 'wspu', skin: 1, hair: 1 });
  s += figure(309, G, 0.6, { coat: C.green, hat: 'brim', hatColor: C.purpleDeep, feather: C.green, sash: 'wspu', skin: 2, hair: 2 });
  s += figure(350, G, 0.6, { coat: C.brick, hat: 'boater', hatColor: C.cream, sash: 'wspu', arm: 'left', skin: 3 });
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg">${s}</svg>`;
}

/* ------------------------------------------------------------------ */
/* Teacher pages                                                       */
/* ------------------------------------------------------------------ */

export function coverPage(toc: readonly TocEntry[]): PageDef {
  const rays = mmSvg(210, 150, sunburst(210, 150, 105, 64, C.purpleDeep, '#4a1872', 36));
  const items = toc
    .map(
      (t) => `<div class="toc-item tone-${t.tone}">
        <div>${icon(t.icon)}</div>
        <div><div class="t">${esc(t.title)}</div><div class="d">${esc(t.desc)}</div></div>
        <div class="p">${esc(t.pages)}</div>
      </div>`,
    )
    .join('');
  const html = `
    <div class="cover-top" style="height:150mm">${rays}
      <div class="cover-title">
        <div class="kicker">Primary 7 · CfE Second Level · Social Studies</div>
        <h1>DEEDS NOT<br>WORDS</h1>
        <div class="yr">★ 1909 ★</div>
        <div class="pack">Class Display Pack</div>
      </div>
    </div>
    <img class="cover-splash" style="top:99mm;left:47mm;width:116mm" src="/assets/art/title_splash.png" alt="">
    <div class="cover-body" style="top:172mm">
      <h2>What’s inside</h2>
      <div class="toc">${items}</div>
    </div>
    <div class="cover-foot">
      <div class="qr-box">${qrCode()}</div>
      <div>
        <div class="play">Play the game free</div>
        <div class="url">mrwilliams.co.uk</div>
        <div class="note">Every page is A4. Print in colour at “actual size” or “fit to page”. Headings and the title banner also look great printed at A3. The postcards, timeline and “I can” cards come straight from the game, so the wall matches what pupils find.</div>
      </div>
    </div>`;
  return { section: 'teacher', orient: 'portrait', html, cls: 'paper tri-top' };
}

export function planPage(postcardPages: readonly { n: number; pages: string; title: string }[], toc: readonly TocEntry[]): PageDef {
  const p = (s: SectionId): string => toc.find((t) => t.section === s)?.pages ?? '';
  // Wall layout sketch, in millimetres of the drawing.
  let m = `<rect x="0" y="0" width="186" height="92" fill="#e9d9b6"/>`;
  for (let i = 0; i < 160; i += 1) {
    const x = (i * 37) % 186;
    const y = (i * 53) % 92;
    m += `<circle cx="${x}" cy="${y}" r="0.5" fill="#cdb98f"/>`;
  }
  const zone = (x: number, y: number, w: number, h: number, fill: string, label: string, n: number, dark = false, atTop = false): string => {
    const lines = label.split('|');
    const y0 = atTop ? y + 5.4 : y + h / 2 + 1.4 - ((lines.length - 1) * 4.2) / 2;
    const txt = lines
      .map((l, i) => `<text x="${x + w / 2}" y="${y0 + i * 4.2}" text-anchor="middle" font-family="Inter" font-weight="700" font-size="3.4" fill="${dark ? '#fff' : C.ink}">${esc(l)}</text>`)
      .join('');
    return (
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="1.2" fill="${fill}" stroke="${C.ink}" stroke-width="0.5"/>` +
    txt +
    `<circle cx="${x + 2.8}" cy="${y + 2.8}" r="2.3" fill="${C.gold}" stroke="${C.ink}" stroke-width="0.4"/><text x="${x + 2.8}" y="${y + 4}" text-anchor="middle" font-family="Inter" font-weight="800" font-size="3.2" fill="${C.ink}">${n}</text>`
    );
  };
  m += zone(50, 3, 86, 12, C.purpleDeep, 'Title banner: DEEDS · NOT · WORDS', 1, true);
  // bunting
  for (let x = 6; x < 182; x += 6) {
    const c = [C.purple, '#fff', C.green][Math.floor(x / 6) % 3];
    m += `<path d="M${x} 17L${x + 5} 17L${x + 2.5} 21Z" fill="${c}" stroke="${C.ink}" stroke-width="0.3"/>`;
  }
  m += `<path d="M4 17Q93 19 184 17" fill="none" stroke="${C.ink}" stroke-width="0.3"/>`;
  m += zone(4, 24, 42, 30, '#fff', 'Big Question|+ Two Wings|posters', 2);
  m += zone(50, 24, 86, 44, C.brickSoft, '12 History Postcards', 3, false, true);
  for (let r = 0; r < 3; r += 1) for (let c = 0; c < 4; c += 1) m += `<rect x="${55 + c * 20}" y="${31 + r * 12}" width="16" height="9" rx="0.6" fill="#fff" stroke="${C.ink}" stroke-width="0.35"/>`;
  m += zone(140, 24, 42, 44, C.goldSoft, '“I can”|cards', 4);
  m += zone(4, 57, 42, 11, C.greenSoft, 'Word Wall', 5);
  m += zone(4, 72, 118, 17, '#fff', 'Timeline (4 sheets)|+ pupils’ drawings', 6);
  m += zone(126, 72, 56, 17, C.purpleSoft, 'Deeds or Words?|opinion line', 7);
  const planSvg = `<svg class="plan-map" viewBox="0 0 186 92" xmlns="http://www.w3.org/2000/svg">${m}</svg>`;
  const pcList = postcardPages
    .map((x) => `<span class="chip soft tone-brick" style="text-transform:none;letter-spacing:0">No. ${x.n} · pp. ${x.pages}</span>`)
    .join(' ');
  const html = `
    <div class="plan">
      <div class="kicker">For the teacher</div>
      <h1>Putting up the display</h1>
      <p class="lead">A suggested layout for a large board. Every piece works on its own, so use as much or as little as you have space for. Pages marked with a dashed line are cut in half.</p>
      ${planSvg}
      <div class="plan-cols">
        <div>
          <h2>What goes where</h2>
          <ol class="plan-list">
            <li><span class="n">1</span><span><b>Title banner</b> (pp. ${p('title')}): three sheets side by side. Hang the colour-in <b>bunting</b> (pp. ${p('bunting')}) above or below it.</span></li>
            <li><span class="n">2</span><span><b>Section headings</b> (pp. ${p('headings')}): twelve ribbons, two per sheet. Use the ones you need.</span></li>
            <li><span class="n">3</span><span><b>History postcards</b> (pp. ${p('postcards')}): each one has a picture front and a writing back. Pin the fronts up and the pupils’ backs beside them.</span></li>
            <li><span class="n">4</span><span><b>“I can” cards</b> (pp. ${p('ican')}): pupils colour a star when they can do it. A pupil tracker sheet is included.</span></li>
            <li><span class="n">5</span><span><b>Word wall</b> (pp. ${p('words')}) and the <b>Big Question</b> posters (pp. ${p('posters')}).</span></li>
            <li><span class="n">6</span><span><b>Timeline</b> (pp. ${p('timeline')}): four sheets join into one long line. Pupils draw in the empty frames.</span></li>
            <li><span class="n">7</span><span><b>Join in</b> (pp. ${p('joinin')}): opinion line, rosettes, speech bubbles, banner, newspaper, placards and class results.</span></li>
          </ol>
        </div>
        <div>
          <h2>Printing tips</h2>
          <ul class="plan-list">
            <li><span class="n">✓</span><span><b>Paper:</b> A4. Choose “actual size” or “fit to page”. Headings and the banner scale up well to A3.</span></li>
            <li><span class="n">✓</span><span><b>Ink saver:</b> the bunting, rosettes, banner, placards and writing sheets are mostly line art, so they print well in black and white.</span></li>
            <li><span class="n">✓</span><span><b>Postcards both sides:</b> print a postcard’s two pages double-sided, “flip on short edge”, to make a real postcard.</span></li>
            <li><span class="n">✓</span><span><b>One per pupil:</b> the postcard backs, “My Campaigner”, newspaper, banner, placards and tracker.</span></li>
          </ul>
          <div class="tip-box"><b>Print a single postcard:</b><div style="display:flex;flex-wrap:wrap;gap:1.4mm;margin-top:1.6mm">${pcList}</div></div>
        </div>
      </div>
      <h2 class="plan-h2">Ways pupils join in</h2>
      <div class="join-tiles">${JOIN_TILES.map(([ic, t, d]) => `<div class="join-tile"><div>${icon(ic)}</div><div><b>${esc(t)}</b>${esc(d)}</div></div>`).join('')}</div>
    </div>`;
  return { section: 'teacher', orient: 'portrait', html, cls: 'paper tri-top' };
}

/* ------------------------------------------------------------------ */
/* Title banner and bunting                                            */
/* ------------------------------------------------------------------ */

export function titleSheet(word: string, label: string, kind: 'big' | 'mid'): PageDef {
  let s = sunburst(297, 210, 148.5, 250, C.purpleDeep, '#4a1872', 40);
  // Gold top rule with stars
  s += `<rect x="0" y="0" width="297" height="22" fill="${C.purpleDark}"/><rect x="0" y="22" width="297" height="1.6" fill="${C.gold}"/>`;
  s += `<text x="148.5" y="14.6" text-anchor="middle" font-family="Inter" font-weight="900" font-size="7.4" letter-spacing="3" fill="${C.goldLight}">${esc(label)}</text>`;
  // Tricolour foot
  s += `<rect x="0" y="190" width="99" height="20" fill="${C.purple}"/><rect x="99" y="190" width="99" height="20" fill="#fff"/><rect x="198" y="190" width="99" height="20" fill="${C.green}"/><rect x="0" y="189" width="297" height="1.4" fill="${C.ink}"/>`;
  const draw = (txt: string, x: number, y: number, size: number, len: number, fill: string): string =>
    `<text x="${x + 4}" y="${y + 4}" text-anchor="middle" font-family="Liberation Serif" font-weight="700" font-size="${size}" textLength="${len}" lengthAdjust="spacingAndGlyphs" fill="${C.ink}">${esc(txt)}</text>` +
    `<text x="${x}" y="${y}" text-anchor="middle" font-family="Liberation Serif" font-weight="700" font-size="${size}" textLength="${len}" lengthAdjust="spacingAndGlyphs" fill="${fill}" stroke="${C.ink}" stroke-width="2.6" paint-order="stroke">${esc(txt)}</text>`;
  if (kind === 'big') {
    s += draw(word, 148.5, 160, 150, word.length >= 5 ? 262 : 200, C.cream);
  } else {
    s += draw(word, 148.5, 128, 120, 176, C.cream);
    s += `<path d="${starPath(84, 165, 11)}" fill="${C.gold}" stroke="${C.ink}" stroke-width="1.4"/><path d="${starPath(213, 165, 11)}" fill="${C.gold}" stroke="${C.ink}" stroke-width="1.4"/>`;
    s += draw('1909', 148.5, 178, 44, 92, C.goldLight);
  }
  return { section: 'title', orient: 'landscape', html: mmSvg(297, 210, s), dark: true };
}

function pennant(x: number, top: number, w: number, h: number, inverted: boolean, glyph: string): string {
  const tab = 12;
  const cx = x + w / 2;
  let g = '';
  // Drawn upright (tab on top, tip down). An inverted pennant is turned 180 degrees so its
  // triangle sits exactly in the gap between its neighbours, with its tab below.
  const baseY = top + tab;
  g += `<path d="M${x + 8} ${top}L${x + w - 8} ${top}L${x + w - 8} ${baseY}L${x + 8} ${baseY}Z" fill="#fff" stroke="${C.ink}" stroke-width="0.6" stroke-dasharray="2 1.4"/>`;
  g += `<text x="${cx}" y="${top + 7.8}" text-anchor="middle" font-family="Inter" font-weight="700" font-size="3.6" letter-spacing="0.6" fill="#a497b1">FOLD OVER THE STRING · GLUE HERE</text>`;
  g += `<path d="M${x} ${baseY}L${x + w} ${baseY}L${cx} ${baseY + h}Z" fill="#fff" stroke="${C.ink}" stroke-width="1.1" stroke-linejoin="round"/>`;
  // Inner border to colour as a frame
  const inset = 7;
  g += `<path d="M${x + inset * 1.9} ${baseY + inset}L${x + w - inset * 1.9} ${baseY + inset}L${cx} ${baseY + h - inset * 2.6}Z" fill="none" stroke="${C.ink}" stroke-width="0.5"/>`;
  if (glyph === '★') {
    g += `<path d="${starPath(cx, baseY + 50, 30, 0.48)}" fill="#fff" stroke="${C.ink}" stroke-width="1.1" stroke-linejoin="round"/>`;
  } else {
    const wide = /[MW]/.test(glyph);
    g += `<text x="${cx}" y="${baseY + 72}" text-anchor="middle" font-family="Liberation Serif" font-weight="700" font-size="70" ${wide ? 'textLength="52" lengthAdjust="spacingAndGlyphs"' : ''} fill="#fff" stroke="${C.ink}" stroke-width="1.1" stroke-linejoin="round">${esc(glyph)}</text>`;
  }
  // Little stars near the tip
  g += `<path d="${starPath(cx - 9, baseY + 96, 4)}" fill="#fff" stroke="${C.ink}" stroke-width="0.6"/>`;
  g += `<path d="${starPath(cx + 9, baseY + 96, 4)}" fill="#fff" stroke="${C.ink}" stroke-width="0.6"/>`;
  g += `<path d="${starPath(cx, baseY + 109, 4)}" fill="#fff" stroke="${C.ink}" stroke-width="0.6"/>`;
  if (inverted) {
    const cy = top + (2 * tab + h) / 2;
    return `<g transform="rotate(180 ${cx} ${cy})">${g}</g>`;
  }
  return g;
}

export function buntingPage(glyphs: readonly string[]): PageDef {
  const w = 136;
  const h = 160;
  let s = `<rect width="297" height="210" fill="#fff"/>`;
  s += pennant(10.5, 13, w, h, false, glyphs[0] ?? '★');
  if (glyphs[1]) s += pennant(80.5, 13, w, h, true, glyphs[1]);
  if (glyphs[2]) s += pennant(150.5, 13, w, h, false, glyphs[2]);
  s += `<text x="148.5" y="205.5" text-anchor="middle" font-family="Inter" font-weight="600" font-size="3.4" fill="#8a7e97">Colour in the WSPU colours: purple for dignity, white for purity, green for hope. Suffragists used red, white and green. Cut out, fold the tab over a string and glue.</text>`;
  return { section: 'bunting', orient: 'landscape', html: mmSvg(297, 210, s) };
}

/* ------------------------------------------------------------------ */
/* Section headings                                                    */
/* ------------------------------------------------------------------ */

function ribbon(hd: Heading): string {
  let s = '';
  s += `<rect x="20.2" y="2.2" width="234" height="58" rx="1.6" fill="${C.ink}"/>`;
  s += `<path d="M0 12H42V70H0L12 41Z" style="fill:var(--c-deep)" stroke="${C.ink}" stroke-width="1" stroke-linejoin="round"/>`;
  s += `<path d="M270 12H228V70H270L258 41Z" style="fill:var(--c-deep)" stroke="${C.ink}" stroke-width="1" stroke-linejoin="round"/>`;
  s += `<path d="M18 58L42 58L42 70Z" fill="#000" opacity=".35"/><path d="M252 58L228 58L228 70Z" fill="#000" opacity=".35"/>`;
  s += `<rect x="18" y="0" width="234" height="58" rx="1.6" style="fill:var(--c)" stroke="${C.ink}" stroke-width="1.1"/>`;
  s += `<rect x="21.4" y="3.4" width="227.2" height="51.2" rx="1" fill="none" style="stroke:var(--on)" stroke-width="0.5" stroke-dasharray="2.2 1.6" opacity=".55"/>`;
  return `<div class="ribbon">${mmSvg(270, 70, s)}
    <div class="ribbon-band">
      <div class="ribbon-icon">${icon(hd.icons[0])}</div>
      <div class="ribbon-text"><div class="ribbon-title" data-fit="w">${esc(hd.title)}</div><div class="ribbon-sub" data-fit="w">${esc(hd.sub)}</div></div>
      <div class="ribbon-icon">${icon(hd.icons[1])}</div>
    </div></div>`;
}

export function headingsPage(a: Heading, b?: Heading): PageDef {
  let html = `<div class="heading-half tone-${a.tone}" style="top:0">${ribbon(a)}</div>`;
  if (b) html += `${cutH(105)}<div class="heading-half tone-${b.tone}" style="top:105mm">${ribbon(b)}</div>`;
  return { section: 'headings', orient: 'landscape', html };
}

/* ------------------------------------------------------------------ */
/* Posters                                                             */
/* ------------------------------------------------------------------ */

export function bigQuestionPage(): PageDef {
  const html = `
    <div class="poster-pad">
      <div class="poster-title"><div class="kicker">The heart of the game</div><h1 class="h-serif" style="font-size:34pt">The Big Question</h1></div>
      <div class="bigq-question"><div class="q">What is the best way to change an <em>unfair&nbsp;law</em>?</div></div>
      <div class="bigq-sides">
        <div class="side-card tone-green">
          <div class="top"><div class="small">Words</div><div class="big">Patient persuasion</div></div>
          <ul><li>Petitions and signatures</li><li>Letters to MPs</li><li>Speeches and meetings</li><li>Huge peaceful marches</li></ul>
          <div class="who"><b>The Suffragists</b> (NUWSS), led by Millicent Fawcett. In Scotland: Dr Elsie Inglis.</div>
        </div>
        <div class="bigq-mid">${icon('scales')}<div class="vs">VS</div></div>
        <div class="side-card tone-purple">
          <div class="top"><div class="small">Deeds</div><div class="big">Bold action</div></div>
          <ul><li>Heckling MPs</li><li>Chaining to railings</li><li>Hunger strikes</li><li>Breaking windows (1912)</li></ul>
          <div class="who"><b>The Suffragettes</b> (WSPU), led by Emmeline Pankhurst. In Scotland: Marion Wallace Dunlop.</div>
        </div>
      </div>
      <div class="fact-strip">
        <div class="fact tone-purple"><div class="num">0</div><div class="txt">women who could vote in a UK general election in 1909</div></div>
        <div class="fact tone-gold"><div class="num">1918</div><div class="txt">some women over 30 win the vote</div></div>
        <div class="fact tone-green"><div class="num">1928</div><div class="txt">women and men vote equally, at 21</div></div>
      </div>
      <div class="think-box"><div class="h">What do you think? Which way would you campaign, and why?</div><div class="lines" style="--lh:9mm;height:36mm"></div></div>
      <div class="bigq-scene">${bigQuestionScene()}</div>
    </div>`;
  return { section: 'posters', orient: 'portrait', html, cls: 'paper tri-top' };
}

export function twoWingsPage(): PageDef {
  const wing = (
    tone: Tone,
    img: string,
    org: string,
    name: string,
    motto: string,
    rows: readonly (readonly [string, string])[],
  ): string => `
    <div class="wing-card tone-${tone}">
      <div class="wing-head"><img src="${img}" alt=""><div><div class="org">${esc(org)}</div><div class="name">${esc(name)}</div><div class="motto">${esc(motto)}</div></div></div>
      <div class="wing-rows">${rows.map(([k, v]) => `<div class="wing-row"><div class="k">${esc(k)}</div><div>${v}</div></div>`).join('')}</div>
      <div class="wing-say"><div class="lb">What might a ${esc(name.replace(/s$/, ''))} say?</div><div class="lines"></div></div>
    </div>`;
  const sw = (cols: readonly string[]): string => `<span class="swatch">${cols.map((c) => `<i style="background:${c}"></i>`).join('')}</span>`;
  const html = `
    <div class="sheet-title" style="top:7mm"><div class="kicker">Two wings, one goal</div></div>
    <div class="wings" style="top:14mm;bottom:17mm">
      ${wing('green', '/assets/art/portrait_inglis.png', 'NUWSS · founded 1897', 'Suffragists', '“Patient, lawful persuasion”', [
        ['Leaders', 'Millicent Garrett Fawcett. In Scotland, Dr Elsie Inglis.'],
        ['Methods', 'Petitions, public meetings, soapbox speeches, letters to MPs, huge peaceful processions.'],
        ['Colours', `${sw(NUWSS_COLOURS)} Red, white and green`],
        ['Famous moment', '<b>1913:</b> the Great Pilgrimage. Thousands walked to London from all over Britain for a peaceful rally in Hyde Park.'],
        ['In the game', 'Petitions, speeches, chalking and recruiting raise <b>Public Support</b>. Green beacons.'],
      ])}
      <div class="wings-mid"><div class="vs">VS</div><div class="goal">Same goal:<br>Votes for Women</div><div style="width:22mm;height:22mm">${icon('ballot')}</div></div>
      ${wing('purple', '/assets/art/portrait_pankhurst.png', 'WSPU · founded 1903', 'Suffragettes', '“Deeds, not words”', [
        ['Leaders', 'Emmeline, Christabel and Sylvia Pankhurst. In Scotland, Flora Drummond, Marion Wallace Dunlop and Ethel Moorhead.'],
        ['Methods', 'Heckling MPs, chaining to railings, hunger strikes, tax and census boycotts, later window-smashing.'],
        ['Colours', `${sw(TRICOLOUR)} Purple, white and green`],
        ['Famous moment', '<b>1908:</b> campaigners chained themselves to the railings at 10 Downing Street.'],
        ['In the game', 'Heckling, railings, pillar boxes and the 1912 window campaign raise <b>Press Coverage</b>. Purple beacons.'],
      ])}
    </div>
    <div class="wings-banner">Nobody is ever “wrong” in the game: both paths lead to the Grand March. Which kind of campaigner are you?</div>`;
  return { section: 'posters', orient: 'landscape', html, cls: 'paper tri-top' };
}

export function charactersPage(): PageDef {
  const card = (img: string, name: string, chip: string, tone: Tone, text: string): string => `
    <div class="char-card">
      <img src="${img}" alt="">
      <div class="body"><span class="chip fill tone-${tone}">${esc(chip)}</span><div class="nm" style="margin-top:1.4mm">${esc(name)}</div><div class="tx">${text}</div></div>
    </div>`;
  const html = `
    <div class="sheet-title"><div class="kicker">Meet the campaigners</div><h1 class="h-serif">Who’s who in the game</h1></div>
    <div class="chars" style="top:30mm">
      ${card('/assets/art/portrait_inglis.png', 'Dr Elsie Inglis', 'Real · Suffragist', 'green', 'Edinburgh doctor and Scottish suffragist leader. In 1914 she was told to <b>“go home and sit still”</b>. Instead she founded the Scottish Women’s Hospitals.')}
      ${card('/assets/art/portrait_pankhurst.png', 'Emmeline Pankhurst', 'Real · Suffragette', 'purple', 'Founded the WSPU in Manchester in 1903 with her daughters. Her motto, <b>“Deeds, not words”</b>, gives the game its name.')}
      ${card('/assets/art/portrait_dunlop.png', 'Marion Wallace Dunlop', 'Real · Suffragette', 'purple', 'Artist born near Inverness. She designed banners, and in 1909 she became the <b>first suffragette to go on hunger strike</b>.')}
      ${card('/assets/art/portrait_macleod.png', 'Inspector MacLeod', 'Made up', 'navy', '<b>Invented for the game.</b> A firm but fair police chief. He gives you someone to outwit, never someone to fight.')}
    </div>`;
  return { section: 'posters', orient: 'portrait', html, cls: 'paper tri-top' };
}

export function missionRoutePage(): PageDef {
  const joint = (id: string, title: string, note: string, finale = false): string => `
    <div class="r-joint${finale ? ' finale' : ''}"><div><span class="r-id">${esc(id)}</span></div><div class="r-title">${esc(title)}</div><div class="r-note">${esc(note)}</div><div class="r-ic">${icon(ROUTE_ICONS[id] ?? 'star')}</div></div>`;
  const opt = (tone: Tone, o: { id: string; title: string; note: string }): string => `
    <div class="r-opt tone-${tone}"><div><span class="r-id">${esc(o.id)}</span><div class="r-title">${esc(o.title)}</div><div class="r-note">${esc(o.note)}</div></div><div class="tally"></div></div>`;
  const parts = MISSION_ROUTE.map((m) =>
    m.kind === 'joint'
      ? joint(m.id, m.title, m.note, m.id === 'M9')
      : `<div class="r-choice">${opt('green', m.a)}<span class="r-or">OR</span>${opt('purple', m.b)}</div>`,
  );
  const arrow = '<div class="r-arrow">›</div>';
  const row1 = parts.slice(0, 5).join(arrow);
  const row2 = parts.slice(5).join(arrow);
  const prof = (tone: Tone, t: string, sub: string): string =>
    `<div class="profile-tally tone-${tone}"><div><div class="t">${esc(t)}</div><div class="s">${esc(sub)}</div></div><div class="tally"></div></div>`;
  const html = `
    <div class="sheet-title" style="top:8mm"><div class="kicker">Our Grand March</div><h1 class="h-serif">Nine missions, three big choices</h1><div class="sub">Which way did you go? Add a tally mark for your choice at Missions 2, 4 and 6.</div></div>
    <div class="route">
      <div class="route-row">${row1}${arrow}</div>
      <div class="route-row"><div class="r-arrow">›</div>${row2}</div>
    </div>
    <div class="route-foot">
      ${prof('green', 'Peaceful Suffragist', 'Support well ahead of Press')}
      ${prof('gold', 'Balanced Campaigner', 'Roughly even, like the united movement')}
      ${prof('purple', 'Militant Suffragette', 'Press well ahead of Support')}
    </div>`;
  return { section: 'posters', orient: 'landscape', html, cls: 'paper tri-top' };
}

/* ------------------------------------------------------------------ */
/* I can                                                               */
/* ------------------------------------------------------------------ */

function smallStar(): string {
  return `<svg viewBox="0 0 20 20"><path d="${starPath(10, 10.6, 9.4, 0.46)}" fill="#fff" stroke="${C.ink}" stroke-width="1.1" stroke-linejoin="round"/></svg>`;
}

function iCanCard(item: ICan, topMm: number): string {
  const area = AREA_INFO[item.area];
  const tone = area.tone;
  const disc = mmSvg(46, 46, sunburst(46, 46, 23, 23, TONE_SOFT[tone], '#fff', 20));
  const stars = Array.from({ length: 15 }, smallStar).join('');
  const own = item.area === 'OWN';
  const body = own
    ? `<div class="ican-stmt"><span style="color:var(--c-deep)">I can</span> …</div><div class="lines ican-own-lines"></div>`
    : `<div class="ican-stmt" data-fit="h"><span style="color:${tone === 'gold' ? '#9c6a10' : 'var(--c)'}">I can</span> ${esc(item.text.replace(/^I can /, ''))}</div>
       <div class="ican-where"><b>In the game:</b><span>${esc(item.where)}</span></div>`;
  return `
    <div class="card ican tone-${tone}" style="top:${topMm}mm">
      <div class="ican-top"><span class="area">${esc(own ? 'My own “I can”' : area.name)}</span><span class="code">${esc(own ? 'Write your goal' : item.code)}</span></div>
      <div class="ican-main">
        <div class="ican-disc">${disc}<div class="ic">${icon(item.icon)}</div></div>
        <div class="ican-text" data-fit-box style="overflow:hidden">${body}</div>
      </div>
      <div class="ican-stars"><div class="lbl">When you can do this, colour in a star</div><div class="star-row">${stars}</div><div class="star-row" style="margin-top:1.6mm">${stars}</div></div>
    </div>`;
}

export function iCanPage(a: ICan, b?: ICan): PageDef {
  let html = iCanCard(a, 9);
  if (b) html += cutH(148.5) + iCanCard(b, 157.5);
  return { section: 'ican', orient: 'portrait', html };
}

export function trackerPage(): PageDef {
  const rows = I_CAN.filter((i) => i.area !== 'OWN')
    .map((i) => {
      const tone = AREA_INFO[i.area].tone;
      return `<div class="tracker-row"><div class="codechip tone-${tone}">${esc(i.code)}</div><div class="stmt">${esc(i.text)}</div>
        <div class="lights"><span class="dot"></span><span class="dot"></span><span class="dot"></span></div><div class="ev"></div></div>`;
    })
    .join('');
  const html = `
    <div class="tracker">
      <div class="kicker">Deeds Not Words: 1909</div>
      <div class="tracker-head"><h1 class="h-serif">My Learning Tracker</h1><div class="tracker-name">Name:</div></div>
      <div class="tracker-key">Colour a circle:
        <span><span class="dot" style="background:#f4b6ad"></span> red = not yet</span>
        <span><span class="dot" style="background:#f7dc96"></span> amber = getting there</span>
        <span><span class="dot" style="background:#a9dcbc"></span> green = I can do it!</span>
      </div>
      <div class="tracker-cols"><div>Code</div><div>I can…</div><div>R · A · G</div><div>Where I showed it</div></div>
      ${rows}
    </div>`;
  return { section: 'ican', orient: 'portrait', html, cls: 'paper tri-top' };
}

/* ------------------------------------------------------------------ */
/* Postcards                                                           */
/* ------------------------------------------------------------------ */

function wingChip(tone: Tone, label: string): string {
  return `<span class="chip fill tone-${tone}">${esc(label)}</span>`;
}

export function postcardFront(pc: PostcardDef, extra: PostcardExtra, dyk: string): PageDef {
  const wing = WING_INFO[extra.wing];
  const scene = SCENES[pc.id]?.() ?? '';
  const html = `
    <div class="card pc tone-${wing.tone}">
      <div class="pc-front">
        <div class="pc-left">
          <div class="pc-scene">${scene}</div>
          <div class="pc-quote" data-fit-box><span class="chip src">Primary source</span><div class="q" data-fit="h">“${esc(pc.quote)}”</div><div class="a">${esc(pc.attribution)}</div></div>
        </div>
        <div class="pc-right" data-fit-box style="overflow:hidden">
          <div class="pc-meta">
            <div class="pc-num"><span class="no">NO.</span><span class="n">${pc.number}</span></div>
            <div><div>${wingChip(wing.tone, wing.label)}</div><div class="date">${esc(pc.year)}</div></div>
          </div>
          <h2 class="pc-title" data-fit="h2">${esc(pc.title)}</h2>
          <p class="pc-summary" data-fit="h">${esc(pc.summary)}</p>
          <div class="pc-keys"><span class="lb">Key words</span>${extra.words.map((w) => `<span class="chip soft">${esc(w)}</span>`).join('')}</div>
          <div class="pc-dyk"><div>${icon('lightbulb')}</div><div><div class="lb">Did you know?</div><div class="tx">${esc(dyk)}</div></div></div>
          <div class="pc-find">${icon('map')}<span>Find it in the game: <b>${esc(DISTRICT_NAMES[pc.district])}</b> · History Postcard ${pc.number} of 12</span></div>
        </div>
      </div>
    </div>`;
  return { section: 'postcards', orient: 'landscape', html, postcard: pc.number };
}

function postcardBackHtml(tone: Tone, num: string, title: string, prompt: string, words: readonly string[], postmark: readonly [string, string]): string {
  const pm = svg(80, 80, stampRoundel(40, 40, 36, postmark[0], postmark[1], C.purpleDeep));
  return `
    <div class="card pc tone-${tone}">
      <div class="pc-back">
        <div class="pc-back-head"><div class="pcard">POST CARD</div><div class="sub">Deeds Not Words · 1909 · Votes for Women</div></div>
        <div class="pc-back-body">
          <div class="pc-msg">
            <div class="pc-task"><div class="mini">${esc(num)}</div><div><div class="tt">Your writing task · ${esc(title)}</div><div class="tx">${esc(prompt)}</div></div></div>
            <div class="pc-write lines"><span class="dear">Dear</span></div>
            <div class="pc-bank"><span class="lb">Word bank</span>${words.map((w) => `<span class="chip">${esc(w)}</span>`).join('')}</div>
          </div>
          <div class="pc-divider"></div>
          <div class="pc-addr">
            <div class="pc-stamprow"><div class="pc-postmark">${pm}</div><div class="pc-stamp"><div class="s1">Design<br>a stamp</div><div class="s2">½d</div></div></div>
            <div class="pc-to"><div class="lb">To</div><div class="addr-line"></div><div class="addr-line"></div><div class="addr-line"></div><div class="addr-line"></div></div>
            <div class="pc-from">From (your name)<div class="addr-line"></div></div>
          </div>
        </div>
      </div>
    </div>`;
}

export function postcardBack(pc: PostcardDef, extra: PostcardExtra): PageDef {
  const wing = WING_INFO[extra.wing];
  return {
    section: 'postcards',
    orient: 'landscape',
    html: postcardBackHtml(wing.tone, String(pc.number), pc.title, extra.prompt, extra.words, extra.postmark),
    postcard: pc.number,
  };
}

export function postcardOwnFront(): PageDef {
  const html = `
    <div class="card pc tone-gold">
      <div class="pc-front">
        <div class="pc-left">
          <div class="draw-box pc-blank-scene"><div class="draw-label">Draw your picture here</div></div>
          <div class="pc-quote" style="justify-content:flex-start"><span class="chip src">Primary source</span><div class="q" style="color:var(--ink-soft);font-size:11pt">A quote from my source:</div><div class="lines" style="flex:1;--lh:8.4mm"></div></div>
        </div>
        <div class="pc-right">
          <div class="pc-meta">
            <div class="pc-num"><span class="no">NO.</span><span class="n">13</span></div>
            <div><div>${wingChip('gold', 'Your research')}</div><div class="date" style="display:flex;gap:2mm;align-items:flex-end">Date: <span style="display:inline-block;width:46mm;border-bottom:0.4mm solid var(--ink-soft);height:6mm"></span></div></div>
          </div>
          <div style="margin-top:4mm;font:700 9pt var(--sans);color:var(--ink-soft)">Make your own history postcard about another campaigner, such as <b style="color:var(--ink)">Flora Drummond</b>, <b style="color:var(--ink)">Chrystal Macmillan</b>, <b style="color:var(--ink)">Muriel Matters</b> or <b style="color:var(--ink)">Frances Parker</b>.</div>
          <div style="margin-top:3mm;font:800 7pt var(--sans);letter-spacing:.14em;text-transform:uppercase;color:var(--ink-soft)">Title</div>
          <div class="write-line" style="height:10mm"></div>
          <div style="margin-top:3mm;font:800 7pt var(--sans);letter-spacing:.14em;text-transform:uppercase;color:var(--ink-soft)">What happened?</div>
          <div class="lines pc-lines-block" style="flex:1"></div>
          <div class="pc-dyk" style="margin-top:3mm;align-items:start"><div>${icon('lightbulb')}</div><div><div class="lb">Did you know?</div><div class="lines" style="height:17mm;--lh:8.4mm"></div></div></div>
        </div>
      </div>
    </div>`;
  return { section: 'postcards', orient: 'landscape', html, postcard: 13 };
}

export function postcardOwnBack(): PageDef {
  return {
    section: 'postcards',
    orient: 'landscape',
    html: postcardBackHtml(
      'gold',
      '13',
      'Your own postcard',
      'Imagine you are the campaigner on your postcard. Write home about one day in your campaign: what did you do, and why did it matter?',
      ['campaign', 'suffrage', 'brave', 'equal', 'vote'],
      ['VOTES FOR WOMEN', '19__'],
    ),
    postcard: 13,
  };
}

/* ------------------------------------------------------------------ */
/* Timeline                                                            */
/* ------------------------------------------------------------------ */

export function timelineSheet(events: readonly TimelineEvent[], index: number, total: number): PageDef {
  const last = index === total - 1;
  const cols = events
    .map((e) => {
      const tone = WING_INFO[e.wing].tone;
      const chips = e.cards.map((n) => `<span class="chip soft tone-brick">Postcard ${n}</span>`).join('');
      const mine = e.date === '20__';
      return `<div class="tl-ev tone-${tone}">
        <div class="tl-date">${esc(e.date)}</div><div class="tl-stem"></div><div class="tl-dot"></div>
        <div class="tl-card"><span class="chip fill wing">${esc(WING_INFO[e.wing].label)}</span><div class="tx">${esc(e.text)}</div>${chips ? `<div class="cards">${chips}</div>` : ''}</div>
        <div class="draw-box tl-draw"><div class="draw-label">${mine ? 'Draw yourself voting!' : 'Draw it!'}</div></div>
      </div>`;
    })
    .join('');
  const arrow = last
    ? `<svg class="tl-arrow" viewBox="0 0 16 17"><path d="M0 0L16 8.5L0 17Z" fill="${C.ink}"/></svg>`
    : '';
  const html = `<div class="tl-sheet${last ? ' last' : ''}"><div class="tl-line"></div>${arrow}<div class="tl-cols">${cols}</div>
    <div class="tl-sheetno">The Road to the Vote · sheet ${index + 1} of ${total}${last ? '' : ' · join to the next sheet →'}</div></div>`;
  return { section: 'timeline', orient: 'landscape', html, cls: 'paper' };
}

/* ------------------------------------------------------------------ */
/* Word wall                                                           */
/* ------------------------------------------------------------------ */

export function wordsPage(words: readonly Word[]): PageDef {
  const pos = [
    [5.25, 5],
    [153.75, 5],
    [5.25, 110],
    [153.75, 110],
  ] as const;
  const cards = words
    .map((w, i) => {
      const [x, y] = pos[i];
      return `<div class="card word tone-${w.tone}" style="left:${x}mm;top:${y}mm">
        <div class="word-top"></div>
        <div class="word-main"><div class="word-disc">${icon(w.icon)}</div><div style="min-width:0"><div class="word-w" data-fit="w">${esc(w.word)}</div><div class="word-m">${esc(w.meaning)}</div></div></div>
        <div class="word-use"><div class="lb">Use it in a sentence</div><div class="lines"></div></div>
      </div>`;
    })
    .join('');
  return { section: 'words', orient: 'landscape', html: cutV(148.5) + cutH(105) + cards };
}

/* ------------------------------------------------------------------ */
/* Join in                                                             */
/* ------------------------------------------------------------------ */

export function opinionSheet(side: 0 | 1): PageDef {
  const id = side === 0 ? 'gradL' : 'gradR';
  const from = side === 0 ? C.green : C.gold;
  const to = side === 0 ? C.gold : C.purple;
  let s = `<defs><linearGradient id="${id}" x1="0" x2="1"><stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient></defs>`;
  const y = 30;
  const h = 26;
  // Filled shapes have no stroke where the two sheets join; only the outer edges are inked.
  const sk = `stroke="${C.ink}" stroke-width="1.2" stroke-linejoin="round" fill="none"`;
  if (side === 0) {
    s += `<path d="M20 ${y}H297V${y + h}H20Q8 ${y + h} 8 ${y + h / 2}Q8 ${y} 20 ${y}Z" fill="url(#${id})"/>`;
    s += `<path d="M297 ${y}H20Q8 ${y} 8 ${y + h / 2}Q8 ${y + h} 20 ${y + h}H297" ${sk}/>`;
    s += `<text x="20" y="${y + h / 2 + 4.6}" font-family="Liberation Serif" font-weight="700" font-size="14" fill="#fff" stroke="${C.ink}" stroke-width="0.8" paint-order="stroke">WORDS</text>`;
  } else {
    s += `<path d="M0 ${y}H262V${y - 10}L290 ${y + h / 2}L262 ${y + h + 10}V${y + h}H0Z" fill="url(#${id})"/>`;
    s += `<path d="M0 ${y}H262V${y - 10}L290 ${y + h / 2}L262 ${y + h + 10}V${y + h}H0" ${sk}/>`;
    s += `<text x="258" y="${y + h / 2 + 4.6}" text-anchor="end" font-family="Liberation Serif" font-weight="700" font-size="14" fill="#fff" stroke="${C.ink}" stroke-width="0.8" paint-order="stroke">DEEDS</text>`;
  }
  // Numbered scale 1-10 across both sheets
  const nums = side === 0 ? [1, 2, 3, 4, 5] : [6, 7, 8, 9, 10];
  const xs = side === 0 ? [86, 128, 170, 212, 254] : [24, 66, 108, 150, 192];
  nums.forEach((n, i) => {
    const x = xs[i];
    s += `<circle cx="${x}" cy="${y + h / 2}" r="7.4" fill="#fff" stroke="${C.ink}" stroke-width="1"/><text x="${x}" y="${y + h / 2 + 3.2}" text-anchor="middle" font-family="Inter" font-weight="800" font-size="8.6" fill="${C.ink}">${n}</text>`;
    s += `<line x1="${x}" y1="${y + h + 2}" x2="${x}" y2="${y + h + 12}" stroke="${C.ink}" stroke-width="0.8" stroke-dasharray="1.6 1.2"/>`;
  });
  const svgTag = `<svg class="op-svg" viewBox="0 0 297 86" xmlns="http://www.w3.org/2000/svg">${s}</svg>`;
  const html =
    side === 0
      ? `<div class="op-q"><div class="kicker">Our opinion line</div><h1 class="h-serif">Deeds or Words?</h1><div class="sub">Is it ever right to break a rule to change an unfair law?</div></div>${svgTag}
         <div class="op-end tone-green" style="left:14mm;border-top:3mm solid var(--green)"><div class="ic">${icon('scroll')}</div><div class="t">Words: patient persuasion</div><div class="d">Petitions, letters, speeches and peaceful marches. Like <b>Millicent Fawcett</b> and <b>Dr Elsie Inglis</b>.</div></div>
         <div class="op-pin" style="left:142mm;right:14mm">Pin your rosettes along the line</div>`
      : `<div class="op-q"><div class="kicker">Our opinion line</div><h1 class="h-serif">Where do you stand?</h1><div class="sub">Write your name and your reason on a rosette, then pin it on the line.</div></div>${svgTag}
         <div class="op-pin" style="left:14mm;right:150mm">Pin your rosettes along the line</div>
         <div class="op-end tone-purple" style="left:163mm;border-top:3mm solid var(--purple)"><div class="ic">${icon('megaphone')}</div><div class="t">Deeds: bold action</div><div class="d">Heckling, chaining to railings, hunger strikes and broken windows. Like <b>Emmeline Pankhurst</b>.</div></div>`;
  return { section: 'joinin', orient: 'landscape', html, cls: 'paper tri-top' };
}

function rosetteOutline(): string {
  let petals = '';
  const n = 18;
  const cx = 33;
  const cy = 30;
  const r = 27;
  for (let i = 0; i < n; i += 1) {
    const a = (i / n) * Math.PI * 2;
    petals += `<circle cx="${(cx + r * 0.84 * Math.cos(a)).toFixed(2)}" cy="${(cy + r * 0.84 * Math.sin(a)).toFixed(2)}" r="${(r * 0.22).toFixed(2)}" fill="#fff" stroke="${C.ink}" stroke-width="0.7"/>`;
  }
  return (
    `<svg viewBox="0 0 66 82" xmlns="http://www.w3.org/2000/svg">` +
    `<path d="M22 46L12 80L20 74L26 81L33 50Z" fill="#fff" stroke="${C.ink}" stroke-width="0.8" stroke-linejoin="round"/>` +
    `<path d="M44 46L54 80L46 74L40 81L33 50Z" fill="#fff" stroke="${C.ink}" stroke-width="0.8" stroke-linejoin="round"/>` +
    petals +
    `<circle cx="${cx}" cy="${cy}" r="${r * 0.84}" fill="#fff"/>` +
    `<circle cx="${cx}" cy="${cy}" r="${r * 0.72}" fill="#fff" stroke="${C.ink}" stroke-width="0.8"/>` +
    `<circle cx="${cx}" cy="${cy}" r="${r * 0.5}" fill="#fff" stroke="${C.ink}" stroke-width="0.8"/>` +
    `<text x="${cx}" y="${cy - 3}" text-anchor="middle" font-family="Inter" font-weight="800" font-size="3.2" letter-spacing="0.4" fill="#a497b1">MY NAME</text>` +
    `<line x1="${cx - 10}" y1="${cy + 5}" x2="${cx + 10}" y2="${cy + 5}" stroke="#a497b1" stroke-width="0.5"/>` +
    `</svg>`
  );
}

export function rosettesPage(): PageDef {
  const tops = [6, 104.5, 203];
  const tag = (top: number): string => `
    <div class="rosette-tag" style="top:${top}mm">
      ${rosetteOutline()}
      <div>
        <div class="name-line">Name:<span></span></div>
        <div class="lb">I stand at number ____ because…</div>
        <div class="lines"></div>
        <div class="colour">Colour your rosette: <b>red, white &amp; green</b> for the Suffragists, <b>purple, white &amp; green</b> for the Suffragettes, or mix them!</div>
      </div>
    </div>`;
  return { section: 'joinin', orient: 'portrait', html: tops.map(tag).join('') + cutH(99) + cutH(198) };
}

function speechBubble(thought: boolean): string {
  if (thought) {
    return `<svg class="bubble-svg" viewBox="0 0 190 128" xmlns="http://www.w3.org/2000/svg">
      <rect x="4" y="4" width="182" height="96" rx="34" fill="#fff" stroke="${C.ink}" stroke-width="1.1"/>
      <circle cx="160" cy="108" r="6" fill="#fff" stroke="${C.ink}" stroke-width="1"/>
      <circle cx="170" cy="119" r="3.6" fill="#fff" stroke="${C.ink}" stroke-width="1"/></svg>`;
  }
  return `<svg class="bubble-svg" viewBox="0 0 190 128" xmlns="http://www.w3.org/2000/svg">
    <path d="M30 98L22 124L56 98Z" fill="#fff" stroke="${C.ink}" stroke-width="1.1" stroke-linejoin="round"/>
    <rect x="4" y="4" width="182" height="96" rx="12" fill="#fff" stroke="${C.ink}" stroke-width="1.1"/>
    <path d="M31.5 99L56 99L52 97L32 97Z" fill="#fff"/></svg>`;
}

export function bubblesPage(starters: readonly [string, string]): PageDef {
  const b = (top: number, thought: boolean, starter: string): string => `
    <div class="bubble-wrap" style="top:${top}mm">${speechBubble(thought)}
      <div class="bubble-inner"><div class="starter">${esc(starter)}</div><div class="lines"></div></div>
      <div class="bubble-name" style="${thought ? 'left:6mm' : 'left:64mm'};top:107mm">Name:<span></span></div>
    </div>`;
  return { section: 'joinin', orient: 'portrait', html: b(9, false, starters[0]) + cutH(148.5) + b(158, true, starters[1]) };
}

export function bannerDesignPage(): PageDef {
  // Outline banner on poles, ready to colour.
  let s = '';
  s += `<line x1="14" y1="6" x2="14" y2="196" stroke="${C.ink}" stroke-width="2.6" stroke-linecap="round"/><line x1="200" y1="6" x2="200" y2="196" stroke="${C.ink}" stroke-width="2.6" stroke-linecap="round"/>`;
  s += `<circle cx="14" cy="5" r="3.4" fill="#fff" stroke="${C.ink}" stroke-width="1"/><circle cx="200" cy="5" r="3.4" fill="#fff" stroke="${C.ink}" stroke-width="1"/>`;
  s += `<path d="M14 16H200V150Q107 166 14 150Z" fill="#fff" stroke="${C.ink}" stroke-width="1.3" stroke-linejoin="round"/>`;
  s += `<path d="M14 34H200" stroke="${C.ink}" stroke-width="0.8"/><path d="M14 132Q107 146 200 132" fill="none" stroke="${C.ink}" stroke-width="0.8"/>`;
  s += `<text x="107" y="27.5" text-anchor="middle" font-family="Inter" font-weight="700" font-size="4" letter-spacing="1" fill="#b0a5bd">TOP BAND: COLOUR ME</text>`;
  s += `<text x="107" y="145" text-anchor="middle" font-family="Inter" font-weight="700" font-size="4" letter-spacing="1" fill="#b0a5bd">BOTTOM BAND: COLOUR ME</text>`;
  s += `<rect x="30" y="44" width="154" height="30" rx="3" fill="none" stroke="#c9c0d3" stroke-width="0.6" stroke-dasharray="2.4 1.8"/><text x="107" y="61" text-anchor="middle" font-family="Inter" font-weight="700" font-size="4.2" letter-spacing="1" fill="#c9c0d3">YOUR SLOGAN</text>`;
  s += `<rect x="72" y="80" width="70" height="44" rx="3" fill="none" stroke="#c9c0d3" stroke-width="0.6" stroke-dasharray="2.4 1.8"/><text x="107" y="104" text-anchor="middle" font-family="Inter" font-weight="700" font-size="4.2" letter-spacing="1" fill="#c9c0d3">YOUR SYMBOL</text>`;
  // Tassels
  for (const x of [40, 74, 107, 140, 174]) {
    const yy = 150 + 16 * (1 - Math.pow((x - 107) / 93, 2));
    s += `<line x1="${x}" y1="${yy - 1}" x2="${x}" y2="${yy + 9}" stroke="${C.ink}" stroke-width="0.8"/><path d="M${x - 3} ${yy + 9}L${x + 3} ${yy + 9}L${x + 4} ${yy + 19}L${x - 4} ${yy + 19}Z" fill="#fff" stroke="${C.ink}" stroke-width="0.8"/>`;
  }
  const svgTag = `<svg viewBox="0 0 214 200" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="xMidYMid meet">${s}</svg>`;
  const html = `
    <div class="banner-sheet">
      <div class="banner-left">${svgTag}</div>
      <div class="banner-right">
        <div><div class="kicker">Expressive arts</div><h1 class="h-serif">Design a suffrage banner</h1></div>
        <div class="tipcard"><b>Marion Wallace Dunlop</b> was a Scottish artist who designed suffrage banners. Real banners were hand-stitched and carried in huge processions.</div>
        <div class="tipcard"><b>1. A short slogan.</b> Real ones: <i>“Votes for Women”</i>, <i>“Deeds, not words”</i>, <i>“A Gude Cause Maks a Strong Arm”</i>.</div>
        <div class="tipcard"><b>2. A symbol.</b> A thistle, a star, a rising sun, a key, a ballot box…</div>
        <div class="tipcard"><b>3. Colours with meaning.</b>
          <div class="sw"><span><i style="background:${C.purple}"></i>dignity</span><span><i style="background:#fff"></i>purity</span><span><i style="background:${C.green}"></i>hope</span><span><i style="background:#b3261e"></i>NUWSS red</span></div></div>
        <div class="tipcard" style="margin-top:auto"><div class="name-line">Designed by:<span></span></div></div>
      </div>
    </div>`;
  return { section: 'joinin', orient: 'landscape', html };
}

export function newspaperPage(): PageDef {
  const html = `
    <div class="news">
      <div class="news-top"><span>Extra! Extra!</span><span>Votes for Women</span><span>Price one penny</span></div>
      <div class="news-mast">The P7 Chronicle</div>
      <div class="news-under"><span>Date: <i></i></span><span>Reporter: <i style="width:40mm"></i></span><span>Edinburgh &amp; London</span></div>
      <div class="news-head lines"><span class="lbl">HEADLINE</span></div>
      <div class="news-cols">
        <div class="news-col">
          <div class="draw-box news-pic"><div class="draw-label">Draw your picture</div></div>
          <div class="news-caption">Caption:</div>
          <div class="lines"></div>
        </div>
        <div class="news-col">
          <div class="lines"></div>
          <div class="news-key"><b>Fact or opinion?</b> When you have finished, check your report.
            <div class="row"><i style="background:#a9dcbc"></i> Underline facts in green</div>
            <div class="row"><i style="background:#d9b8ec"></i> Underline opinions in purple</div>
            <div class="row" style="margin-top:2mm">Who is your paper trying to persuade?</div>
            <div class="write-line" style="height:7mm"></div>
          </div>
        </div>
      </div>
    </div>`;
  return { section: 'joinin', orient: 'portrait', html };
}

export function campaignerPage(): PageDef {
  let fig = `<rect width="92" height="236" fill="#fff"/>`;
  fig += `<path d="M0 206H92" stroke="#b6abc2" stroke-width="0.6" stroke-dasharray="2 2"/>`;
  fig += figureOutline();
  const figSvg = `<svg viewBox="0 0 92 236" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="xMidYMid meet">${fig}</svg>`;
  const choice = (m: string): string =>
    `<div class="choice-row"><div>Mission ${m}</div><div class="ab"><span style="background:${C.greenSoft}">A</span><span style="background:${C.purpleSoft}">B</span></div><div class="why"></div></div>`;
  const html = `
    <div class="camp">
      <div class="tracker-head"><div><div class="kicker">Deeds Not Words: 1909</div><h1 class="h-serif" style="font-size:26pt;color:var(--purple-dark)">My Campaigner</h1></div><div class="tracker-name">Name:</div></div>
      <div class="camp-grid">
        <div class="camp-fig">${figSvg}<div class="cap">Colour in your outfit and sash!</div></div>
        <div class="camp-right">
          <div class="box"><div class="t">My campaign profile</div><div class="s">Tick the one on your Report Card.</div>
            <div class="tick-row">
              <div class="tick-opt tone-green"><i></i>Peaceful Suffragist</div>
              <div class="tick-opt tone-gold"><i></i>Balanced Campaigner</div>
              <div class="tick-opt tone-purple"><i></i>Militant Suffragette</div>
            </div></div>
          <div class="box"><div class="t">My meters</div><div class="s">Colour the bars to match your Report Card. Each section is 10%.</div>
            <div class="meter"><span style="color:var(--green)">Public Support</span><div class="bar"></div><div class="pct">%</div></div>
            <div class="meter"><span style="color:var(--purple)">Press Coverage</span><div class="bar"></div><div class="pct">%</div></div></div>
          <div class="box"><div class="t">My three big choices</div><div class="s">Circle A or B, then say why.</div>${choice('2')}${choice('4')}${choice('6')}</div>
          <div class="box"><div class="t">My scrapbook</div>
            <div class="meter" style="grid-template-columns:44mm 1fr"><span>Postcards found</span><div class="write-line" style="height:6mm;text-align:right;font:700 9pt var(--sans)">/ 12</div></div>
            <div class="meter" style="grid-template-columns:44mm 1fr"><span>My favourite postcard</span><div class="write-line" style="height:6mm"></div></div>
            <div class="meter" style="grid-template-columns:44mm 1fr"><span>History quiz score</span><div class="write-line" style="height:6mm"></div></div></div>
          <div class="box" style="flex:1;display:flex;flex-direction:column"><div class="t">Next time I would…</div><div class="lines" style="flex:1;--lh:8.6mm"></div></div>
        </div>
      </div>
    </div>`;
  return { section: 'joinin', orient: 'portrait', html, cls: 'paper tri-top' };
}

/** Large colour-in campaigner for the "My Campaigner" sheet. */
function figureOutline(): string {
  const ink = `stroke="${C.ink}" stroke-width="0.9" stroke-linejoin="round" stroke-linecap="round"`;
  let s = `<g transform="translate(40 206) scale(1.7)">`;
  s += `<path d="M8 -56L16 -82" stroke="${C.ink}" stroke-width="7.6" stroke-linecap="round"/><path d="M8 -56L16 -82" stroke="#fff" stroke-width="5.8" stroke-linecap="round"/><circle cx="16" cy="-83" r="3.4" fill="#fff" ${ink}/>`;
  s += `<line x1="17" y1="-100" x2="17" y2="2" ${ink} stroke-width="1.2"/><path d="M17 -100L30 -96L17 -92Z" fill="#fff" ${ink}/>`;
  s += `<circle cx="0" cy="-72" r="11" fill="#fff" ${ink}/>`;
  s += `<path d="M-17 0L17 0L11.5 -40Q12.5 -58 0 -61Q-12.5 -58 -11.5 -40Z" fill="#fff" ${ink}/>`;
  s += `<path d="M-14.6 -18H14.6" ${ink}/><path d="M-12 -40H12" ${ink}/>`;
  // Sash bands
  s += `<path d="M-10.6 -61.8L9.4 -40.8L12.4 -43.8L-7.6 -64.8Z" fill="#fff" ${ink}/><path d="M-9.1 -63.3L10.9 -42.3" ${ink} stroke-width="0.5"/>`;
  s += `<rect x="-3" y="-64" width="6" height="4" fill="#fff"/>`;
  s += `<circle cx="0" cy="-72" r="9.5" fill="#fff" ${ink}/>`;
  s += `<circle cx="-3.4" cy="-71.5" r="1.1" fill="${C.ink}"/><circle cx="3.4" cy="-71.5" r="1.1" fill="${C.ink}"/><path d="M-3 -67.4Q0 -65 3 -67.4" fill="none" ${ink}/>`;
  s += `<path d="M-9 -79Q-9 -91 0 -91Q9 -91 9 -79Z" fill="#fff" ${ink}/><ellipse cx="0" cy="-79" rx="18" ry="4.4" fill="#fff" ${ink}/><path d="M-9 -83H9" ${ink}/>`;
  s += `<path d="M5 -88Q16 -100 21 -93Q14 -90 7 -85Z" fill="#fff" ${ink}/>`;
  return `${s}</g>`;
}

export function placardsPage(): PageDef {
  const board = `<svg viewBox="0 0 190 134" xmlns="http://www.w3.org/2000/svg">
    <rect x="88" y="84" width="14" height="50" fill="#fff" stroke="${C.ink}" stroke-width="1"/>
    <rect x="14" y="2" width="162" height="86" rx="3" fill="#fff" stroke="${C.ink}" stroke-width="1.3"/>
    <rect x="19" y="7" width="152" height="76" rx="2" fill="none" stroke="${C.ink}" stroke-width="0.5" stroke-dasharray="2 1.6"/></svg>`;
  const one = (top: number): string => `
    <div class="placard" style="top:${top}mm">${board}
      <div class="placard-inner"><div class="p1">What unfair rule would you change today? Write your slogan here</div></div>
      <div class="placard-side"><div class="lb">How would you campaign peacefully?</div><div class="lines"></div></div>
      <div class="placard-name"><div class="name-line">Name:<span></span></div></div>
    </div>`;
  const html = `${one(8)}${cutH(148.5)}${one(156)}`;
  return { section: 'joinin', orient: 'portrait', html };
}

export function classResultsPage(): PageDef {
  // Bar graph frame: 0 to 30 pupils, three bars to colour.
  let g = '';
  const x0 = 22;
  const y0 = 150;
  const top = 26;
  for (let i = 0; i <= 30; i += 1) {
    const y = y0 - ((y0 - top) * i) / 30;
    g += `<line x1="${x0}" y1="${y}" x2="146" y2="${y}" stroke="${i % 5 === 0 ? '#c9c0d3' : '#ece7f1'}" stroke-width="${i % 5 === 0 ? 0.5 : 0.35}"/>`;
    if (i % 5 === 0) g += `<text x="${x0 - 3}" y="${y + 1.4}" text-anchor="end" font-family="Inter" font-weight="700" font-size="4" fill="${C.ink}">${i}</text>`;
  }
  g += `<path d="M${x0} ${top - 4}V${y0}H148" fill="none" stroke="${C.ink}" stroke-width="1"/>`;
  const bars = [
    ['Peaceful', 'Suffragist', C.green],
    ['Balanced', 'Campaigner', C.gold],
    ['Militant', 'Suffragette', C.purple],
  ] as const;
  bars.forEach(([a, b, col], i) => {
    const x = 34 + i * 38;
    g += `<rect x="${x}" y="${top}" width="24" height="${y0 - top}" fill="none" stroke="${col}" stroke-width="0.7" stroke-dasharray="2 1.6"/>`;
    g += `<text x="${x + 12}" y="${y0 + 7}" text-anchor="middle" font-family="Inter" font-weight="800" font-size="4.2" fill="${col}">${a}</text><text x="${x + 12}" y="${y0 + 12}" text-anchor="middle" font-family="Inter" font-weight="800" font-size="4.2" fill="${col}">${b}</text>`;
  });
  g += `<text x="8" y="${(y0 + top) / 2}" transform="rotate(-90 8 ${(y0 + top) / 2})" text-anchor="middle" font-family="Inter" font-weight="800" font-size="4.2" fill="${C.ink}">NUMBER OF PUPILS</text>`;
  g += `<text x="85" y="12" text-anchor="middle" font-family="Liberation Serif" font-weight="700" font-size="9" fill="${C.purpleDark}">Our campaign profiles</text>`;
  g += `<text x="85" y="19" text-anchor="middle" font-family="Inter" font-weight="600" font-size="3.8" fill="#4a3f55">Count our Report Card badges, then colour each bar.</text>`;
  const graphSvg = `<svg viewBox="0 0 150 168" xmlns="http://www.w3.org/2000/svg">${g}</svg>`;
  const row = (m: string, a: string, b: string): string =>
    `<tr><td rowspan="2" style="width:20mm">${m}</td><td class="a">A · ${esc(a)}</td><td class="tal" style="width:34mm"></td></tr><tr><td class="b">B · ${esc(b)}</td><td class="tal"></td></tr>`;
  const html = `
    <div class="results">
      <div class="graph">${graphSvg}</div>
      <div class="side">
        <div><div class="kicker">Numeracy · MNU 2-20b</div><h1 class="h-serif" style="font-size:22pt;color:var(--purple-dark)">Our Class Results</h1></div>
        <table class="res-table"><tr><th>Mission</th><th>Choice</th><th>Tally</th></tr>
          ${row('M2', 'Petitions & Soapbox', 'Megaphone at Parliament')}
          ${row('M4', 'Guilds & Tea Rooms', 'Pillar-Box Raid')}
          ${row('M6', 'Chalk & Boycott', 'The Broken Pane')}
        </table>
        <div class="box"><div class="t">Our averages</div>
          <div class="meter" style="grid-template-columns:36mm 1fr"><span style="color:var(--green)">Public Support</span><div class="write-line" style="height:6mm;text-align:right">%</div></div>
          <div class="meter" style="grid-template-columns:36mm 1fr"><span style="color:var(--purple)">Press Coverage</span><div class="write-line" style="height:6mm;text-align:right">%</div></div></div>
        <div class="box" style="flex:1;display:flex;flex-direction:column"><div class="t">What does our graph show?</div><div class="lines" style="flex:1;--lh:8.4mm"></div></div>
      </div>
    </div>`;
  return { section: 'joinin', orient: 'landscape', html, cls: 'paper tri-top' };
}

