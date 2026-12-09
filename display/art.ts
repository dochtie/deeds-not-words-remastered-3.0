/**
 * SVG artwork for the class display pack, drawn in the game's look:
 * flat colour, thick ink outlines and sunburst rays.
 * Every function returns an SVG string, so pages can be built as plain HTML.
 */

export const C = {
  ink: '#1d1226',
  purple: '#6a1b9a',
  purpleDeep: '#3b0f5c',
  purpleDark: '#24103a',
  purpleSoft: '#efe2f7',
  lilac: '#c9a3e0',
  green: '#1b7a43',
  greenSoft: '#e2f3e8',
  greenLight: '#8fcfa8',
  gold: '#d99b26',
  goldSoft: '#fbf1d8',
  goldLight: '#f3c96a',
  brick: '#9c3b2b',
  brickSoft: '#fae6e2',
  navy: '#1e3a5f',
  navySoft: '#e3eaf3',
  cream: '#faf8f2',
  news: '#f1ead8',
  white: '#ffffff',
  stone: '#b8a98f',
  stoneDark: '#8a7b63',
  wood: '#8a5a3c',
} as const;

const SKIN = ['#f2c9a5', '#e0ac85', '#c68a62', '#8d5a3b', '#f7d9bf'] as const;
const HAIR = ['#5a3a22', '#2b1d14', '#8a5a2b', '#a33d1e', '#3d2a1e'] as const;

const f = (n: number): string => (Math.round(n * 100) / 100).toString();

/** Escapes text placed inside SVG or HTML. */
export function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

let uid = 0;
/** A unique id for clip paths and patterns, so many SVGs can share one page. */
export function nextId(prefix: string): string {
  uid += 1;
  return `${prefix}${uid}`;
}

export function svg(w: number, h: number, body: string, attrs = ''): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" ${attrs}>${body}</svg>`;
}

/** Alternating rays from a centre point, filling a w x h box. */
export function sunburst(w: number, h: number, cx: number, cy: number, c1: string, c2: string, rays = 28): string {
  const r = Math.hypot(w, h) * 1.3;
  let s = `<rect width="${w}" height="${h}" fill="${c1}"/>`;
  for (let i = 0; i < rays; i += 2) {
    const a0 = (i / rays) * Math.PI * 2;
    const a1 = ((i + 1) / rays) * Math.PI * 2;
    s += `<path d="M${f(cx)} ${f(cy)}L${f(cx + r * Math.cos(a0))} ${f(cy + r * Math.sin(a0))}L${f(cx + r * Math.cos(a1))} ${f(
      cy + r * Math.sin(a1),
    )}Z" fill="${c2}"/>`;
  }
  return s;
}

/** Five-point star path centred on (cx, cy). */
export function starPath(cx: number, cy: number, r: number, inner = 0.45): string {
  let d = '';
  for (let i = 0; i < 10; i += 1) {
    const rad = i % 2 === 0 ? r : r * inner;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    d += `${i === 0 ? 'M' : 'L'}${f(cx + rad * Math.cos(a))} ${f(cy + rad * Math.sin(a))}`;
  }
  return `${d}Z`;
}

export function star(cx: number, cy: number, r: number, fill: string, stroke = C.ink, sw = 2): string {
  return `<path d="${starPath(cx, cy, r)}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" stroke-linejoin="round"/>`;
}

/** Bunting string with small triangular flags in the suffrage colours. */
export function bunting(x1: number, x2: number, y: number, sag: number, flag: number, colours: readonly string[]): string {
  const mid = (x1 + x2) / 2;
  let s = `<path d="M${x1} ${y}Q${mid} ${y + sag * 2} ${x2} ${y}" fill="none" stroke="${C.ink}" stroke-width="1.6"/>`;
  const n = Math.max(3, Math.floor((x2 - x1) / (flag * 1.35)));
  for (let i = 0; i <= n; i += 1) {
    const t = i / n;
    const px = (1 - t) * (1 - t) * x1 + 2 * (1 - t) * t * mid + t * t * x2;
    const py = (1 - t) * (1 - t) * y + 2 * (1 - t) * t * (y + sag * 2) + t * t * y;
    const c = colours[i % colours.length];
    s += `<path d="M${f(px - flag / 2)} ${f(py)}L${f(px + flag / 2)} ${f(py)}L${f(px)} ${f(py + flag * 1.1)}Z" fill="${c}" stroke="${C.ink}" stroke-width="1.4" stroke-linejoin="round"/>`;
  }
  return s;
}

export const TRICOLOUR = [C.purple, C.white, C.green] as const;
export const NUWSS_COLOURS = ['#b3261e', C.white, C.green] as const;

/* ------------------------------------------------------------------ */
/* People                                                              */
/* ------------------------------------------------------------------ */

export interface FigureOpts {
  coat: string;
  skin?: number;
  hair?: number;
  hat?: 'brim' | 'boater' | 'beret' | 'bonnet' | 'none';
  hatColor?: string;
  feather?: string;
  sash?: 'wspu' | 'nuwss' | 'none';
  arm?: 'left' | 'right' | 'both' | 'none';
  stripes?: boolean;
  apron?: boolean;
  face?: boolean;
  flat?: string; // single colour silhouette, e.g. for a bronze statue
}

/** An Edwardian campaigner, feet at (x, y). About 92 units tall at scale 1. */
export function figure(x: number, y: number, s: number, o: FigureOpts): string {
  const sw = f(2.2 / s);
  const ink = `stroke="${C.ink}" stroke-width="${sw}" stroke-linejoin="round" stroke-linecap="round"`;
  const flat = o.flat;
  const skin = flat ?? SKIN[(o.skin ?? 0) % SKIN.length];
  const hair = flat ?? HAIR[(o.hair ?? 0) % HAIR.length];
  const coat = flat ?? o.coat;
  const hatColor = flat ?? o.hatColor ?? C.purpleDeep;
  let g = `<g transform="translate(${f(x)} ${f(y)}) scale(${f(s)})">`;

  const arm = (side: 1 | -1): string => {
    const sx = 8 * side;
    const hx = 15 * side;
    return (
      `<path d="M${sx} -56L${hx} -82" stroke="${C.ink}" stroke-width="8.5" stroke-linecap="round"/>` +
      `<path d="M${sx} -56L${hx} -82" stroke="${coat}" stroke-width="5" stroke-linecap="round"/>` +
      `<circle cx="${hx}" cy="-83" r="3.4" fill="${skin}" ${ink}/>`
    );
  };
  if (o.arm === 'left' || o.arm === 'both') g += arm(-1);
  if (o.arm === 'right' || o.arm === 'both') g += arm(1);

  // Hair behind the head
  g += `<circle cx="0" cy="-72" r="11" fill="${hair}" ${ink}/>`;
  if (o.hat === 'none' || o.hat === undefined) {
    g += `<circle cx="0" cy="-84" r="5.5" fill="${hair}" ${ink}/>`;
  }
  // Body: long skirt and fitted jacket
  g += `<path d="M-17 0L17 0L11.5 -40Q12.5 -58 0 -61Q-12.5 -58 -11.5 -40Z" fill="${coat}" ${ink}/>`;
  if (o.stripes && !flat) {
    const id = nextId('stripe');
    g += `<defs><clipPath id="${id}"><path d="M-17 0L17 0L13.4 -26L-13.4 -26Z"/></clipPath></defs>`;
    g += `<g clip-path="url(#${id})">`;
    for (let yy = -24; yy < 0; yy += 5) {
      g += `<rect x="-18" y="${yy}" width="36" height="2.5" fill="${C.white}"/>`;
    }
    g += `</g><path d="M-17 0L17 0L13.4 -26L-13.4 -26Z" fill="none" ${ink}/>`;
  }
  if (o.apron && !flat) {
    g += `<path d="M-7 -40L7 -40L9 -8L-9 -8Z" fill="${C.white}" ${ink}/>`;
  }
  // Sash, shoulder to hip
  if (o.sash && o.sash !== 'none' && !flat) {
    const cols = o.sash === 'wspu' ? TRICOLOUR : NUWSS_COLOURS;
    const ax = -9;
    const ay = -58;
    const bx = 11;
    const by = -37;
    const len = Math.hypot(bx - ax, by - ay);
    const nx = -(by - ay) / len;
    const ny = (bx - ax) / len;
    const w = 7.2;
    for (let k = 0; k < 3; k += 1) {
      const o1 = -w / 2 + (k * w) / 3;
      const o2 = o1 + w / 3;
      g += `<path d="M${f(ax + nx * o1)} ${f(ay + ny * o1)}L${f(bx + nx * o1)} ${f(by + ny * o1)}L${f(bx + nx * o2)} ${f(
        by + ny * o2,
      )}L${f(ax + nx * o2)} ${f(ay + ny * o2)}Z" fill="${cols[k]}"/>`;
    }
    g += `<path d="M${f(ax - nx * w / 2)} ${f(ay - ny * w / 2)}L${f(bx - nx * w / 2)} ${f(by - ny * w / 2)}M${f(ax + nx * w / 2)} ${f(
      ay + ny * w / 2,
    )}L${f(bx + nx * w / 2)} ${f(by + ny * w / 2)}" ${ink} fill="none"/>`;
  }
  // Neck and head
  g += `<rect x="-3" y="-64" width="6" height="5" fill="${skin}"/>`;
  g += `<circle cx="0" cy="-72" r="9.5" fill="${skin}" ${ink}/>`;
  // Fringe
  g += `<path d="M-9.4 -73Q-8 -82 0 -82Q8 -82 9.4 -73Q4 -78 0 -77Q-5 -78 -9.4 -73Z" fill="${hair}"/>`;
  if (o.face !== false && !flat) {
    g += `<circle cx="-3.4" cy="-71.5" r="1.25" fill="${C.ink}"/><circle cx="3.4" cy="-71.5" r="1.25" fill="${C.ink}"/>`;
    g += `<path d="M-3 -67.4Q0 -65 3 -67.4" fill="none" stroke="${C.ink}" stroke-width="${f(1.3 / s)}" stroke-linecap="round"/>`;
    g += `<circle cx="-6" cy="-68.5" r="1.6" fill="#e88" opacity=".45"/><circle cx="6" cy="-68.5" r="1.6" fill="#e88" opacity=".45"/>`;
  }
  // Hats
  switch (o.hat) {
    case 'brim':
      g += `<path d="M-9 -79Q-9 -91 0 -91Q9 -91 9 -79Z" fill="${hatColor}" ${ink}/>`;
      g += `<ellipse cx="0" cy="-79" rx="18" ry="4.4" fill="${hatColor}" ${ink}/>`;
      if (o.feather && !flat) {
        g += `<path d="M5 -88Q16 -100 21 -93Q14 -90 7 -85Z" fill="${o.feather}" ${ink}/>`;
      }
      break;
    case 'boater':
      g += `<ellipse cx="0" cy="-80" rx="15" ry="3.6" fill="${hatColor}" ${ink}/>`;
      g += `<path d="M-8 -80L-8 -87L8 -87L8 -80Z" fill="${hatColor}" ${ink}/>`;
      g += `<rect x="-8" y="-83.5" width="16" height="2.6" fill="${flat ?? C.purple}"/>`;
      break;
    case 'beret':
      g += `<ellipse cx="2" cy="-81" rx="13" ry="5.5" fill="${hatColor}" ${ink}/>`;
      g += `<circle cx="2" cy="-87" r="1.8" fill="${hatColor}" ${ink}/>`;
      break;
    case 'bonnet':
      g += `<path d="M-11 -70Q-13 -88 0 -88Q13 -88 11 -70Q8 -80 0 -80Q-8 -80 -11 -70Z" fill="${hatColor}" ${ink}/>`;
      break;
    default:
      break;
  }
  return `${g}</g>`;
}

/** A banner held between two poles. Text is squeezed to fit. */
export function bannerOnPoles(
  x1: number,
  x2: number,
  top: number,
  h: number,
  ground: number,
  lines: readonly string[],
  opts: { cloth?: string; band1?: string; band2?: string; text?: string } = {},
): string {
  const cloth = opts.cloth ?? C.white;
  const b1 = opts.band1 ?? C.purple;
  const b2 = opts.band2 ?? C.green;
  const txt = opts.text ?? C.ink;
  const w = x2 - x1;
  let s = '';
  s += `<line x1="${x1}" y1="${top - 8}" x2="${x1}" y2="${ground}" stroke="${C.ink}" stroke-width="4" stroke-linecap="round"/>`;
  s += `<line x1="${x2}" y1="${top - 8}" x2="${x2}" y2="${ground}" stroke="${C.ink}" stroke-width="4" stroke-linecap="round"/>`;
  s += `<circle cx="${x1}" cy="${top - 10}" r="3.5" fill="${C.gold}" stroke="${C.ink}" stroke-width="1.5"/>`;
  s += `<circle cx="${x2}" cy="${top - 10}" r="3.5" fill="${C.gold}" stroke="${C.ink}" stroke-width="1.5"/>`;
  s += `<path d="M${x1} ${top}L${x2} ${top}L${x2} ${top + h}Q${(x1 + x2) / 2} ${top + h + 7} ${x1} ${top + h}Z" fill="${cloth}" stroke="${C.ink}" stroke-width="2.4" stroke-linejoin="round"/>`;
  s += `<rect x="${x1 + 1.2}" y="${top + 1.2}" width="${w - 2.4}" height="${h * 0.16}" fill="${b1}"/>`;
  s += `<path d="M${x1 + 1.2} ${top + h * 0.86}L${x2 - 1.2} ${top + h * 0.86}L${x2 - 1.2} ${top + h - 1}Q${(x1 + x2) / 2} ${top + h + 5.5} ${x1 + 1.2} ${top + h - 1}Z" fill="${b2}"/>`;
  const inner = h * 0.7;
  const lh = inner / lines.length;
  lines.forEach((line, i) => {
    const fs = Math.min(lh * 0.78, (w * 0.9) / Math.max(4, line.length * 0.62));
    const y = top + h * 0.16 + lh * (i + 0.5) + fs * 0.35;
    const natural = line.length * fs * 0.62;
    const fit = natural > w * 0.9 ? ` textLength="${f(w * 0.9)}" lengthAdjust="spacingAndGlyphs"` : '';
    s += `<text x="${(x1 + x2) / 2}" y="${f(y)}" text-anchor="middle" font-family="Liberation Serif, serif" font-weight="700" font-size="${f(fs)}" fill="${txt}"${fit}>${esc(line)}</text>`;
  });
  return s;
}

/* ------------------------------------------------------------------ */
/* Buildings and props                                                 */
/* ------------------------------------------------------------------ */

export function clockTower(x: number, ground: number, w: number, h: number, body: string, lit = false): string {
  const top = ground - h;
  const face = lit ? '#fff3c4' : C.cream;
  let s = `<rect x="${x}" y="${top + w * 0.9}" width="${w}" height="${h - w * 0.9}" fill="${body}" stroke="${C.ink}" stroke-width="2.4"/>`;
  s += `<path d="M${x - 3} ${top + w * 0.9}L${x + w + 3} ${top + w * 0.9}L${x + w / 2} ${top - w * 0.7}Z" fill="${C.navy}" stroke="${C.ink}" stroke-width="2.4" stroke-linejoin="round"/>`;
  s += `<line x1="${x + w / 2}" y1="${top - w * 0.7}" x2="${x + w / 2}" y2="${top - w * 1.05}" stroke="${C.ink}" stroke-width="2"/>`;
  const cy = top + w * 1.55;
  const r = w * 0.36;
  s += `<rect x="${x + w * 0.08}" y="${cy - r * 1.25}" width="${w * 0.84}" height="${r * 2.5}" fill="${C.gold}" stroke="${C.ink}" stroke-width="1.8"/>`;
  s += `<circle cx="${x + w / 2}" cy="${cy}" r="${r}" fill="${face}" stroke="${C.ink}" stroke-width="2"/>`;
  s += `<path d="M${x + w / 2} ${cy}L${x + w / 2} ${cy - r * 0.75}M${x + w / 2} ${cy}L${x + w / 2 + r * 0.5} ${cy + r * 0.15}" stroke="${C.ink}" stroke-width="1.8" stroke-linecap="round"/>`;
  for (let wy = cy + r * 2; wy < ground - 14; wy += 22) {
    s += `<rect x="${x + w * 0.3}" y="${wy}" width="${w * 0.4}" height="12" rx="${w * 0.2}" fill="${lit ? '#ffd970' : C.purpleDark}" stroke="${C.ink}" stroke-width="1.4"/>`;
  }
  return s;
}

function windowsRow(x: number, y: number, w: number, n: number, ww: number, wh: number, fill: string): string {
  let s = '';
  const gap = (w - n * ww) / (n + 1);
  for (let i = 0; i < n; i += 1) {
    s += `<rect x="${f(x + gap + i * (ww + gap))}" y="${y}" width="${ww}" height="${wh}" fill="${fill}" stroke="${C.ink}" stroke-width="1.4"/>`;
  }
  return s;
}

export function tenement(x: number, ground: number, w: number, h: number, body: string, lit = false): string {
  let s = `<rect x="${x}" y="${ground - h}" width="${w}" height="${h}" fill="${body}" stroke="${C.ink}" stroke-width="2.2"/>`;
  s += `<rect x="${x - 3}" y="${ground - h - 5}" width="${w + 6}" height="6" fill="${C.stoneDark}" stroke="${C.ink}" stroke-width="2"/>`;
  const rows = Math.max(1, Math.floor((h - 24) / 26));
  for (let r = 0; r < rows; r += 1) {
    s += windowsRow(x, ground - h + 10 + r * 26, w, Math.max(1, Math.floor(w / 22)), 10, 15, lit ? '#ffd970' : C.navy);
  }
  return s;
}

export function ballotBox(cx: number, ground: number, w: number, label: string): string {
  const h = w * 0.78;
  const x = cx - w / 2;
  const y = ground - h;
  let s = `<path d="M${x} ${y}L${x + w} ${y}L${x + w} ${ground}L${x} ${ground}Z" fill="${C.wood}" stroke="${C.ink}" stroke-width="3" stroke-linejoin="round"/>`;
  s += `<path d="M${x - 6} ${y}L${x + w + 6} ${y}L${x + w - 4} ${y - w * 0.14}L${x + 4} ${y - w * 0.14}Z" fill="#a8714b" stroke="${C.ink}" stroke-width="3" stroke-linejoin="round"/>`;
  s += `<rect x="${cx - w * 0.22}" y="${y - w * 0.1}" width="${w * 0.44}" height="${w * 0.05}" rx="2" fill="${C.ink}"/>`;
  s += `<rect x="${x + w * 0.12}" y="${y + h * 0.32}" width="${w * 0.76}" height="${h * 0.36}" rx="4" fill="${C.goldSoft}" stroke="${C.ink}" stroke-width="2"/>`;
  const fs = w * 0.13;
  const fit = label.length * fs * 0.62 > w * 0.66 ? ` textLength="${f(w * 0.66)}" lengthAdjust="spacingAndGlyphs"` : '';
  s += `<text x="${cx}" y="${y + h * 0.56}" text-anchor="middle" font-family="Liberation Serif, serif" font-weight="700" font-size="${f(fs)}" fill="${C.ink}"${fit}>${esc(label)}</text>`;
  s += `<circle cx="${x + 10}" cy="${y + 10}" r="3" fill="${C.gold}" stroke="${C.ink}" stroke-width="1.2"/><circle cx="${x + w - 10}" cy="${y + 10}" r="3" fill="${C.gold}" stroke="${C.ink}" stroke-width="1.2"/>`;
  return s;
}

export function ballotPaper(cx: number, cy: number, w: number, rot: number): string {
  const h = w * 0.66;
  return `<g transform="translate(${cx} ${cy}) rotate(${rot})"><rect x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}" fill="${C.white}" stroke="${C.ink}" stroke-width="2"/>
  <line x1="${-w * 0.38}" y1="${-h * 0.18}" x2="${w * 0.12}" y2="${-h * 0.18}" stroke="${C.stoneDark}" stroke-width="2"/>
  <line x1="${-w * 0.38}" y1="${h * 0.16}" x2="${w * 0.12}" y2="${h * 0.16}" stroke="${C.stoneDark}" stroke-width="2"/>
  <rect x="${w * 0.2}" y="${-h * 0.3}" width="${w * 0.2}" height="${w * 0.2}" fill="none" stroke="${C.ink}" stroke-width="1.6"/>
  <path d="M${w * 0.23} ${-h * 0.27}L${w * 0.37} ${-h * 0.03}M${w * 0.37} ${-h * 0.27}L${w * 0.23} ${-h * 0.03}" stroke="${C.purple}" stroke-width="2.4" stroke-linecap="round"/></g>`;
}

function cobbles(y: number, w: number, h: number, base: string, dot: string): string {
  let s = `<rect x="0" y="${y}" width="${w}" height="${h}" fill="${base}"/>`;
  let row = 0;
  for (let yy = y + 8; yy < y + h; yy += 13) {
    for (let xx = (row % 2) * 11; xx < w + 20; xx += 22) {
      s += `<ellipse cx="${xx}" cy="${yy}" rx="9" ry="4.5" fill="${dot}"/>`;
    }
    row += 1;
  }
  return `${s}<line x1="0" y1="${y}" x2="${w}" y2="${y}" stroke="${C.ink}" stroke-width="2.4"/>`;
}

function moon(cx: number, cy: number, r: number): string {
  return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="#fff3c4" stroke="${C.ink}" stroke-width="2"/><circle cx="${cx + r * 0.45}" cy="${cy - r * 0.2}" r="${r * 0.85}" fill="#22305a"/>`;
}

function noteGlyph(x: number, y: number, fill: string): string {
  return `<ellipse cx="${x}" cy="${y}" rx="6" ry="4.4" transform="rotate(-20 ${x} ${y})" fill="${fill}" stroke="${C.ink}" stroke-width="1.4"/><line x1="${x + 5.2}" y1="${y - 1}" x2="${x + 5.2}" y2="${y - 26}" stroke="${C.ink}" stroke-width="2"/><path d="M${x + 5.2} ${y - 26}Q${x + 14} ${y - 20} ${x + 12} ${y - 12}" fill="none" stroke="${C.ink}" stroke-width="2"/>`;
}

/** Stamp-style roundel with text around the edge. */
export function stampRoundel(cx: number, cy: number, r: number, top: string, middle: string, colour: string): string {
  const id = nextId('arc');
  return `<g><circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${colour}" stroke-width="3"/>
  <circle cx="${cx}" cy="${cy}" r="${r * 0.68}" fill="none" stroke="${colour}" stroke-width="1.6"/>
  <defs><path id="${id}" d="M${cx - r * 0.84} ${cy}A${r * 0.84} ${r * 0.84} 0 0 1 ${cx + r * 0.84} ${cy}"/></defs>
  <text font-family="Inter, sans-serif" font-weight="800" font-size="${f(Math.min(r * 0.2, (r * 2.3) / Math.max(1, top.length * 0.78)))}" letter-spacing="0.6" fill="${colour}"><textPath href="#${id}" startOffset="50%" text-anchor="middle">${esc(top)}</textPath></text>
  <text x="${cx}" y="${cy + r * 0.12}" text-anchor="middle" font-family="Liberation Serif, serif" font-weight="700" font-size="${f(Math.min(r * 0.3, (r * 1.2) / Math.max(1, middle.length * 0.52)))}" fill="${colour}">${esc(middle)}</text></g>`;
}

/* ------------------------------------------------------------------ */
/* Postcard scenes (400 x 300)                                         */
/* ------------------------------------------------------------------ */

const W = 400;
const H = 300;

function frameBorder(): string {
  return `<rect x="1.5" y="1.5" width="${W - 3}" height="${H - 3}" fill="none" stroke="${C.ink}" stroke-width="3"/>`;
}

function portraitScene(src: string, c1: string, c2: string, props: string): string {
  return svg(
    W,
    H,
    sunburst(W, H, 200, 150, c1, c2, 32) +
      props +
      `<rect x="111" y="19" width="190" height="190" fill="${C.ink}"/>` +
      `<image href="${src}" x="105" y="13" width="190" height="190" preserveAspectRatio="xMidYMid slice"/>` +
      `<rect x="105" y="13" width="190" height="190" fill="none" stroke="${C.ink}" stroke-width="3"/>` +
      frameBorder(),
  );
}

export const SCENES: Readonly<Record<string, () => string>> = {
  pc_gude_cause_1909: () => {
    let s = sunburst(W, H, 200, 210, C.goldLight, '#f7dc96', 30);
    // Edinburgh Castle on its rock
    s += `<path d="M0 214L0 150Q24 128 52 134Q76 118 104 128Q128 132 150 170L162 214Z" fill="#7c6a8c" stroke="${C.ink}" stroke-width="2.4" stroke-linejoin="round"/>`;
    s += `<path d="M30 136L30 110L38 110L38 104L46 104L46 110L58 110L58 98L66 98L66 92L74 92L74 98L82 98L82 112L94 112L94 104L102 104L102 112L110 112L110 130Q76 118 52 134Q40 131 30 136Z" fill="#5b4a6e" stroke="${C.ink}" stroke-width="2.2" stroke-linejoin="round"/>`;
    s += `<rect x="64" y="104" width="5" height="8" fill="#ffd970"/><rect x="88" y="116" width="5" height="8" fill="#ffd970"/>`;
    // Scott Monument
    s += `<path d="M320 214L318 150L328 150L334 70L338 40L342 70L348 150L358 150L356 214Z" fill="#5b4a6e" stroke="${C.ink}" stroke-width="2.2" stroke-linejoin="round"/>`;
    s += `<path d="M312 214L312 160L318 150M364 214L364 160L358 150" fill="none" stroke="${C.ink}" stroke-width="2"/>`;
    s += `<path d="M330 120L338 100L346 120Z M326 160L338 136L350 160Z" fill="#8f7da3" stroke="${C.ink}" stroke-width="1.6"/>`;
    s += tenement(176, 214, 54, 62, '#c9b28f');
    s += tenement(232, 214, 64, 76, '#b89c78');
    s += bunting(150, 400, 20, 8, 13, TRICOLOUR);
    s += cobbles(214, W, 86, '#a29682', '#8f8370');
    s += bannerOnPoles(84, 300, 126, 52, 282, ['A GUDE CAUSE', 'MAKS A STRONG ARM']);
    s += figure(84, 284, 1.05, { coat: C.purpleDeep, hat: 'brim', hatColor: C.purple, feather: C.white, sash: 'wspu', arm: 'right', skin: 0 });
    s += figure(130, 288, 1.05, { coat: '#3a5f8a', hat: 'none', stripes: true, apron: true, skin: 1, hair: 2 });
    s += figure(174, 290, 1.05, { coat: C.green, hat: 'boater', hatColor: C.cream, sash: 'nuwss', skin: 3, hair: 1 });
    s += figure(216, 290, 1.05, { coat: '#2f2a3a', hat: 'brim', hatColor: C.ink, sash: 'none', skin: 2 });
    s += figure(258, 288, 1.05, { coat: C.brick, hat: 'bonnet', hatColor: C.cream, sash: 'wspu', skin: 4, hair: 3 });
    s += figure(300, 284, 1.05, { coat: C.navy, hat: 'boater', hatColor: C.cream, sash: 'wspu', arm: 'left', skin: 1 });
    return svg(W, H, s + frameBorder());
  },

  pc_elsie_inglis: () => {
    let props = '';
    // Red cross medical bag and a hospital flag
    props += `<g transform="translate(300 200)"><rect x="0" y="0" width="74" height="52" rx="8" fill="${C.cream}" stroke="${C.ink}" stroke-width="3"/><path d="M20 0Q20 -16 37 -16Q54 -16 54 0" fill="none" stroke="${C.ink}" stroke-width="4"/><path d="M31 12H43V20H51V32H43V40H31V32H23V20H31Z" fill="#c0392b" stroke="${C.ink}" stroke-width="1.6"/></g>`;
    props += `<g transform="translate(36 96)"><line x1="0" y1="0" x2="0" y2="180" stroke="${C.ink}" stroke-width="4"/><path d="M0 4L58 12L58 52L0 46Z" fill="${C.white}" stroke="${C.ink}" stroke-width="2.4"/><path d="M24 15H34V24H44V34H34V43H24V34H14V24H24Z" fill="#c0392b"/></g>`;
    props += `<rect x="0" y="252" width="${W}" height="48" fill="${C.green}" stroke="${C.ink}" stroke-width="2.4"/>`;
    props += `<text x="200" y="283" text-anchor="middle" font-family="Liberation Serif, serif" font-weight="700" font-size="20" fill="${C.white}">SCOTTISH WOMEN'S HOSPITALS · 1914</text>`;
    return portraitScene('/assets/art/portrait_inglis.png', '#d6eadb', '#e9f5ec', props);
  },

  pc_marion_dunlop: () => {
    let props = '';
    // Stencil, brush and scroll
    props += `<g transform="translate(22 110) rotate(-8)"><rect x="0" y="0" width="74" height="96" fill="${C.news}" stroke="${C.ink}" stroke-width="2.4"/>`;
    for (let i = 0; i < 7; i += 1) props += `<line x1="10" y1="${16 + i * 11}" x2="${i % 2 ? 54 : 64}" y2="${16 + i * 11}" stroke="${C.stoneDark}" stroke-width="2.4"/>`;
    props += `<text x="37" y="11" text-anchor="middle" font-family="Liberation Serif, serif" font-weight="700" font-size="8" fill="${C.ink}">BILL OF RIGHTS</text></g>`;
    props += `<g transform="translate(316 120) rotate(18)"><rect x="-6" y="0" width="12" height="70" rx="3" fill="${C.wood}" stroke="${C.ink}" stroke-width="2.2"/><rect x="-8" y="-10" width="16" height="12" fill="#c0c0c0" stroke="${C.ink}" stroke-width="2"/><path d="M-8 -10L-5 -30L5 -30L8 -10Z" fill="${C.purple}" stroke="${C.ink}" stroke-width="2"/></g>`;
    props += `<rect x="0" y="252" width="${W}" height="48" fill="${C.purple}" stroke="${C.ink}" stroke-width="2.4"/>`;
    props += `<text x="200" y="283" text-anchor="middle" font-family="Liberation Serif, serif" font-weight="700" font-size="20" fill="${C.white}">ARTIST · BANNER-MAKER · 1909</text>`;
    return portraitScene('/assets/art/portrait_dunlop.png', '#e7d3f2', '#f3e9f9', props);
  },

  pc_ethel_moorhead: () => {
    let s = sunburst(W, H, 160, 120, '#ead9f4', '#f5ecfa', 30);
    // Floorboards
    s += `<rect x="0" y="236" width="${W}" height="64" fill="#c9a77a" stroke="${C.ink}" stroke-width="2.4"/>`;
    for (let x = 0; x < W; x += 44) s += `<line x1="${x}" y1="236" x2="${x - 18}" y2="300" stroke="#a7865c" stroke-width="2"/>`;
    // Easel
    s += `<path d="M100 282L140 70M200 282L160 70M150 74L150 290" stroke="${C.wood}" stroke-width="7" stroke-linecap="round"/>`;
    s += `<path d="M100 282L140 70M200 282L160 70M150 74L150 290" stroke="${C.ink}" stroke-width="1.5" fill="none"/>`;
    s += `<rect x="78" y="70" width="146" height="112" fill="${C.white}" stroke="${C.ink}" stroke-width="3"/>`;
    s += `<svg x="84" y="76" width="134" height="100" viewBox="0 0 134 100">${sunburst(134, 100, 67, 80, '#b68ad3', '#c9a3e0', 20)}<path d="M0 72Q34 52 67 68Q100 52 134 70L134 100L0 100Z" fill="${C.green}"/><circle cx="67" cy="68" r="15" fill="${C.goldLight}"/><path d="M0 84Q40 72 80 86Q110 80 134 88L134 100L0 100Z" fill="#14552f"/></svg>`;
    s += `<rect x="78" y="182" width="146" height="8" fill="${C.wood}" stroke="${C.ink}" stroke-width="2"/>`;
    // Palette and brush
    s += `<path d="M28 262Q20 236 48 230Q78 226 86 246Q90 262 72 262Q62 260 60 270Q56 282 40 278Q30 274 28 262Z" fill="#e8cfa4" stroke="${C.ink}" stroke-width="2.4"/>`;
    s += `<circle cx="44" cy="244" r="5" fill="${C.purple}"/><circle cx="60" cy="238" r="5" fill="${C.green}"/><circle cx="74" cy="246" r="5" fill="${C.white}" stroke="${C.ink}" stroke-width="1"/><circle cx="42" cy="262" r="5" fill="${C.gold}"/>`;
    // Tax demand letter with a protest stamp
    s += `<g transform="translate(256 52) rotate(5)"><rect x="0" y="0" width="122" height="160" fill="${C.cream}" stroke="${C.ink}" stroke-width="2.6"/>`;
    s += `<text x="61" y="24" text-anchor="middle" font-family="Liberation Serif, serif" font-weight="700" font-size="16" fill="${C.ink}">TAX DEMAND</text><line x1="12" y1="32" x2="110" y2="32" stroke="${C.ink}" stroke-width="1.5"/>`;
    for (let i = 0; i < 6; i += 1) s += `<line x1="12" y1="${46 + i * 13}" x2="${i % 2 ? 92 : 110}" y2="${46 + i * 13}" stroke="${C.stone}" stroke-width="3"/>`;
    s += `<g transform="translate(61 112) rotate(-16)"><rect x="-56" y="-22" width="112" height="44" rx="6" fill="none" stroke="${C.purple}" stroke-width="3.4"/><text x="0" y="-3" text-anchor="middle" font-family="Inter, sans-serif" font-weight="900" font-size="12" fill="${C.purple}">NO VOTE,</text><text x="0" y="13" text-anchor="middle" font-family="Inter, sans-serif" font-weight="900" font-size="12" fill="${C.purple}">NO TAX!</text></g></g>`;
    // Coins
    for (let i = 0; i < 4; i += 1) s += `<ellipse cx="${300 + i * 6}" cy="${262 - i * 7}" rx="20" ry="7" fill="${C.goldLight}" stroke="${C.ink}" stroke-width="2"/>`;
    s += `<ellipse cx="350" cy="266" rx="20" ry="7" fill="${C.goldLight}" stroke="${C.ink}" stroke-width="2"/>`;
    return svg(W, H, s + frameBorder());
  },

  pc_emmeline_pankhurst: () => {
    let props = '';
    // WSPU rosette and megaphone
    props += `<g transform="translate(330 120)">${rosetteShape(0, 0, 34, TRICOLOUR)}</g>`;
    props += `<g transform="translate(26 130) rotate(-18)"><path d="M0 18L60 -6L60 58L0 34Z" fill="${C.purple}" stroke="${C.ink}" stroke-width="2.6" stroke-linejoin="round"/><rect x="-14" y="16" width="16" height="20" rx="3" fill="${C.ink}"/><path d="M70 6Q82 24 70 44M80 -4Q98 24 80 54" fill="none" stroke="${C.ink}" stroke-width="2.6" stroke-linecap="round"/></g>`;
    props += `<rect x="0" y="252" width="${W}" height="48" fill="${C.purple}" stroke="${C.ink}" stroke-width="2.4"/>`;
    props += `<text x="200" y="283" text-anchor="middle" font-family="Liberation Serif, serif" font-weight="700" font-size="20" fill="${C.white}">“DEEDS, NOT WORDS” · WSPU 1903</text>`;
    return portraitScene('/assets/art/portrait_pankhurst.png', '#e4cdf1', '#f1e6f8', props);
  },

  pc_sophia_duleep_singh: () => {
    let s = sunburst(W, H, 200, 150, '#d6eadb', '#e9f5ec', 30);
    // Hampton Court gatehouse
    const brick = '#a4513b';
    s += `<rect x="40" y="70" width="320" height="170" fill="#b8664d" stroke="${C.ink}" stroke-width="2.4"/>`;
    s += `<rect x="150" y="52" width="100" height="188" fill="${brick}" stroke="${C.ink}" stroke-width="2.4"/>`;
    for (const tx of [136, 250]) {
      s += `<rect x="${tx}" y="40" width="28" height="200" fill="${brick}" stroke="${C.ink}" stroke-width="2.4"/>`;
      s += `<path d="M${tx - 2} 40Q${tx + 14} 14 ${tx + 30} 40Z" fill="${C.stoneDark}" stroke="${C.ink}" stroke-width="2.2"/>`;
      s += `<line x1="${tx + 14}" y1="22" x2="${tx + 14}" y2="10" stroke="${C.ink}" stroke-width="2"/>`;
    }
    s += `<path d="M174 240L174 170Q200 140 226 170L226 240Z" fill="${C.purpleDark}" stroke="${C.ink}" stroke-width="2.4"/>`;
    s += windowsRow(40, 100, 96, 2, 18, 26, C.navy) + windowsRow(278, 100, 82, 2, 18, 26, C.navy);
    s += `<rect x="170" y="86" width="60" height="44" fill="${C.goldSoft}" stroke="${C.ink}" stroke-width="2"/><circle cx="200" cy="108" r="16" fill="${C.gold}" stroke="${C.ink}" stroke-width="2"/>`;
    for (let x = 40; x < 360; x += 16) s += `<rect x="${x}" y="62" width="9" height="9" fill="#b8664d" stroke="${C.ink}" stroke-width="1.4"/>`;
    s += cobbles(240, W, 60, '#a29682', '#8f8370');
    // Newspaper board
    s += `<g transform="translate(268 150)"><path d="M6 0L96 0L104 120L-2 120Z" fill="${C.wood}" stroke="${C.ink}" stroke-width="2.4"/><rect x="10" y="8" width="82" height="96" fill="${C.cream}" stroke="${C.ink}" stroke-width="2"/>`;
    s += `<rect x="10" y="8" width="82" height="20" fill="${C.purple}"/><text x="51" y="22.5" text-anchor="middle" font-family="Liberation Serif, serif" font-weight="700" font-size="11" textLength="74" lengthAdjust="spacingAndGlyphs" fill="${C.white}">THE SUFFRAGETTE</text>`;
    s += `<text x="51" y="52" text-anchor="middle" font-family="Liberation Serif, serif" font-weight="700" font-size="17" fill="${C.ink}">VOTES</text><text x="51" y="70" text-anchor="middle" font-family="Liberation Serif, serif" font-weight="700" font-size="13" fill="${C.ink}">FOR WOMEN</text><text x="51" y="94" text-anchor="middle" font-family="Inter, sans-serif" font-weight="800" font-size="11" fill="${C.green}">ONE PENNY</text></g>`;
    // Census form
    s += `<g transform="translate(40 170) rotate(-9)"><rect x="0" y="0" width="120" height="104" fill="${C.white}" stroke="${C.ink}" stroke-width="2.4"/><text x="60" y="18" text-anchor="middle" font-family="Liberation Serif, serif" font-weight="700" font-size="13" fill="${C.ink}">CENSUS 1911</text>`;
    for (let i = 0; i < 5; i += 1) s += `<line x1="10" y1="${32 + i * 13}" x2="110" y2="${32 + i * 13}" stroke="${C.stone}" stroke-width="2"/>`;
    s += `<text x="60" y="66" text-anchor="middle" font-family="Liberation Serif, serif" font-style="italic" font-weight="700" font-size="15" fill="${C.purple}" transform="rotate(-10 60 66)">No vote,</text><text x="60" y="86" text-anchor="middle" font-family="Liberation Serif, serif" font-style="italic" font-weight="700" font-size="15" fill="${C.purple}" transform="rotate(-10 60 86)">no census!</text></g>`;
    return svg(W, H, s + frameBorder());
  },

  pc_millicent_fawcett: () => {
    let s = sunburst(W, H, 200, 140, '#dfe7f1', '#eef3f8', 30);
    s += clockTower(318, 250, 44, 210, '#c9b28f');
    s += tenement(10, 250, 80, 92, '#d3c4a6');
    // Lawn and path
    s += `<rect x="0" y="250" width="${W}" height="50" fill="#6fae7f" stroke="${C.ink}" stroke-width="2.4"/>`;
    // Plinth
    s += `<rect x="128" y="196" width="144" height="70" fill="#b9b2a3" stroke="${C.ink}" stroke-width="2.6"/><rect x="118" y="186" width="164" height="14" fill="#cfc8b9" stroke="${C.ink}" stroke-width="2.4"/><rect x="118" y="262" width="164" height="14" fill="#cfc8b9" stroke="${C.ink}" stroke-width="2.4"/>`;
    s += `<text x="200" y="230" text-anchor="middle" font-family="Liberation Serif, serif" font-weight="700" font-size="13" fill="${C.ink}">MILLICENT</text><text x="200" y="248" text-anchor="middle" font-family="Liberation Serif, serif" font-weight="700" font-size="13" fill="${C.ink}">GARRETT FAWCETT</text>`;
    // Bronze statue holding a banner
    s += figure(200, 186, 1.5, { coat: '#6f6a4a', hat: 'none', flat: '#6f6a4a', face: false });
    s += `<g transform="translate(200 122)"><rect x="-58" y="-20" width="116" height="38" rx="2" fill="#8a8460" stroke="${C.ink}" stroke-width="2.4"/><text x="0" y="-4" text-anchor="middle" font-family="Liberation Serif, serif" font-weight="700" font-size="10" textLength="98" lengthAdjust="spacingAndGlyphs" fill="#f3ecd2">COURAGE CALLS TO</text><text x="0" y="11" text-anchor="middle" font-family="Liberation Serif, serif" font-weight="700" font-size="10" textLength="104" lengthAdjust="spacingAndGlyphs" fill="#f3ecd2">COURAGE EVERYWHERE</text></g>`;
    // Pigeons
    s += `<g transform="translate(70 262)"><ellipse cx="0" cy="0" rx="10" ry="6" fill="#8d93a3" stroke="${C.ink}" stroke-width="1.6"/><circle cx="9" cy="-6" r="4" fill="#8d93a3" stroke="${C.ink}" stroke-width="1.6"/><path d="M13 -6L17 -5L13 -4Z" fill="${C.gold}"/></g>`;
    s += `<g transform="translate(330 270) scale(-1 1)"><ellipse cx="0" cy="0" rx="10" ry="6" fill="#8d93a3" stroke="${C.ink}" stroke-width="1.6"/><circle cx="9" cy="-6" r="4" fill="#8d93a3" stroke="${C.ink}" stroke-width="1.6"/><path d="M13 -6L17 -5L13 -4Z" fill="${C.gold}"/></g>`;
    return svg(W, H, s + frameBorder());
  },

  pc_coronation_1911: () => {
    let s = sunburst(W, H, 200, 200, C.goldLight, '#f7dc96', 30);
    // Music staff
    s += `<g opacity=".95">`;
    for (let i = 0; i < 5; i += 1) s += `<path d="M10 ${30 + i * 7}Q200 ${14 + i * 7} 390 ${34 + i * 7}" fill="none" stroke="${C.ink}" stroke-width="1.3"/>`;
    s += noteGlyph(60, 52, C.purple) + noteGlyph(120, 44, C.green) + noteGlyph(190, 40, C.purple) + noteGlyph(260, 46, C.green) + noteGlyph(330, 54, C.purple);
    s += `</g>`;
    s += clockTower(16, 200, 30, 128, '#c9b28f');
    s += `<path d="M330 200L330 120L338 120L338 104L346 120L354 104L362 120L362 120L370 120L370 200Z" fill="#a8937a" stroke="${C.ink}" stroke-width="2.2" stroke-linejoin="round"/>`;
    s += tenement(52, 200, 70, 70, '#c9b28f') + tenement(250, 200, 74, 64, '#b89c78');
    s += cobbles(200, W, 100, '#a29682', '#8f8370');
    // Back row of marchers
    const back = [C.green, C.purpleDeep, C.brick, C.navy, '#2f2a3a', C.purple, C.green, C.brick, C.navy];
    back.forEach((coat, i) => {
      s += figure(40 + i * 42, 236, 0.72, { coat, hat: i % 3 === 0 ? 'boater' : i % 3 === 1 ? 'brim' : 'bonnet', hatColor: i % 2 ? C.cream : C.purpleDeep, sash: i % 2 ? 'wspu' : 'nuwss', skin: i, hair: i });
    });
    s += bannerOnPoles(36, 144, 128, 34, 238, ['SCOTLAND'], { band1: C.navy, band2: C.navy });
    s += `<path d="M52 136L128 156M128 136L52 156" stroke="${C.navy}" stroke-width="2" opacity=".35"/>`;
    s += bannerOnPoles(158, 290, 112, 40, 238, ['VOTES FOR WOMEN']);
    s += bannerOnPoles(304, 380, 132, 30, 238, ['WALES'], { band1: '#b3261e', band2: C.green });
    // Front row
    const front = [C.purple, C.navy, C.green, '#2f2a3a', C.brick, C.purpleDeep, C.green];
    front.forEach((coat, i) => {
      s += figure(30 + i * 57, 292, 0.95, { coat, hat: i % 2 ? 'brim' : 'boater', hatColor: i % 2 ? C.purpleDeep : C.cream, feather: i === 1 ? C.green : undefined, sash: i % 3 === 2 ? 'nuwss' : 'wspu', skin: i + 2, hair: i + 1 });
    });
    return svg(W, H, s + frameBorder());
  },

  pc_cat_and_mouse_1913: () => {
    let s = sunburst(W, H, 260, 150, '#f6dcd6', '#fbece8', 30);
    // Prison wall
    s += `<rect x="0" y="0" width="160" height="300" fill="#a56d5a"/><svg x="0" y="0" width="160" height="300">`;
    for (let y = 0; y < 300; y += 16) {
      for (let x = (y / 16) % 2 ? -14 : 0; x < 160; x += 28) s += `<rect x="${x}" y="${y}" width="28" height="16" fill="none" stroke="#7e4c3d" stroke-width="2"/>`;
    }
    s += `</svg>`;
    s += `<line x1="160" y1="0" x2="160" y2="300" stroke="${C.ink}" stroke-width="3"/>`;
    s += `<rect x="36" y="40" width="80" height="70" fill="${C.purpleDark}" stroke="${C.ink}" stroke-width="3"/>`;
    for (let x = 50; x < 116; x += 16) s += `<line x1="${x}" y1="40" x2="${x}" y2="110" stroke="#9aa0ad" stroke-width="5"/>`;
    s += `<rect x="28" y="124" width="96" height="26" fill="${C.cream}" stroke="${C.ink}" stroke-width="2.4"/><text x="76" y="143" text-anchor="middle" font-family="Liberation Serif, serif" font-weight="700" font-size="16" fill="${C.ink}">PRISON</text>`;
    // Mouse hole
    s += `<path d="M110 252Q110 222 134 222Q158 222 158 252Z" fill="${C.ink}"/>`;
    s += `<rect x="0" y="252" width="${W}" height="48" fill="#9b8f7f" stroke="${C.ink}" stroke-width="2.4"/>`;
    // Mouse with a tiny sash
    s += `<g transform="translate(196 246)"><path d="M-22 0Q-40 -4 -44 8" fill="none" stroke="${C.ink}" stroke-width="2"/><ellipse cx="0" cy="-8" rx="22" ry="13" fill="#b8b0bf" stroke="${C.ink}" stroke-width="2.2"/><circle cx="18" cy="-16" r="10" fill="#b8b0bf" stroke="${C.ink}" stroke-width="2.2"/><circle cx="13" cy="-27" r="6" fill="#f4c6cf" stroke="${C.ink}" stroke-width="2"/><circle cx="21" cy="-17" r="1.8" fill="${C.ink}"/><circle cx="28" cy="-14" r="2.2" fill="#e88"/>`;
    s += `<path d="M-6 -20L4 4" stroke="${C.purple}" stroke-width="4"/><path d="M-2 -20L8 4" stroke="${C.white}" stroke-width="4"/><path d="M2 -20L12 4" stroke="${C.green}" stroke-width="4"/></g>`;
    // Big cat
    s += `<g transform="translate(316 252)"><path d="M40 -4Q86 -10 70 -60Q64 -78 80 -86" fill="none" stroke="${C.ink}" stroke-width="13" stroke-linecap="round"/><path d="M40 -4Q86 -10 70 -60Q64 -78 80 -86" fill="none" stroke="#4b4453" stroke-width="9" stroke-linecap="round"/>`;
    s += `<path d="M-48 0Q-56 -70 -10 -96Q40 -110 50 -50Q56 -10 44 0Z" fill="#4b4453" stroke="${C.ink}" stroke-width="2.6"/>`;
    s += `<path d="M-14 0Q-18 -40 4 -56Q20 -40 18 0Z" fill="${C.cream}" stroke="${C.ink}" stroke-width="2"/>`;
    s += `<circle cx="-8" cy="-118" r="38" fill="#4b4453" stroke="${C.ink}" stroke-width="2.6"/>`;
    s += `<path d="M-40 -136L-44 -170L-16 -152Z M12 -150L30 -172L32 -136Z" fill="#4b4453" stroke="${C.ink}" stroke-width="2.6" stroke-linejoin="round"/>`;
    s += `<ellipse cx="-24" cy="-122" rx="8" ry="10" fill="${C.goldLight}" stroke="${C.ink}" stroke-width="1.8"/><ellipse cx="8" cy="-122" rx="8" ry="10" fill="${C.goldLight}" stroke="${C.ink}" stroke-width="1.8"/>`;
    s += `<ellipse cx="-28" cy="-120" rx="2.6" ry="7" fill="${C.ink}"/><ellipse cx="4" cy="-120" rx="2.6" ry="7" fill="${C.ink}"/>`;
    s += `<path d="M-12 -104L-4 -104L-8 -99Z" fill="#f4a0b0" stroke="${C.ink}" stroke-width="1.4"/><path d="M-8 -99Q-14 -92 -20 -96M-8 -99Q-2 -92 4 -96" fill="none" stroke="${C.ink}" stroke-width="1.6"/>`;
    s += `<path d="M-30 -104L-60 -110M-30 -100L-60 -98M14 -104L44 -110M14 -100L44 -98" stroke="${C.ink}" stroke-width="1.4"/>`;
    s += `<path d="M-40 -82Q-8 -70 24 -82" fill="none" stroke="#c0392b" stroke-width="6"/><circle cx="-8" cy="-74" r="9" fill="${C.gold}" stroke="${C.ink}" stroke-width="1.8"/><text x="-8" y="-71" text-anchor="middle" font-family="Inter, sans-serif" font-weight="900" font-size="6.5" fill="${C.ink}">1913</text></g>`;
    return svg(W, H, s + frameBorder());
  },

  pc_emily_davison: () => {
    let s = sunburst(W, H, 120, 120, '#1e2a4f', '#24325c', 30);
    for (const [x, y, r] of [[40, 30, 4], [210, 24, 3], [250, 60, 5], [182, 92, 3], [380, 30, 3], [300, 18, 4]] as const) s += star(x, y, r * 1.6, '#fff3c4', C.ink, 1);
    s += moon(330, 70, 26);
    s += clockTower(46, 300, 58, 250, '#a8937a', true);
    s += `<rect x="0" y="282" width="${W}" height="18" fill="#3a3550"/>`;
    // Panelled wall with the cupboard
    s += `<rect x="150" y="122" width="250" height="178" fill="#6b4f3a" stroke="${C.ink}" stroke-width="2.6"/>`;
    s += `<rect x="186" y="140" width="110" height="160" fill="#3a2a20" stroke="${C.ink}" stroke-width="2.4"/>`;
    s += `<path d="M186 140L296 140L296 300L186 300Z" fill="#ffd970" opacity=".9"/>`;
    s += `<path d="M296 140L340 150L340 300L296 300Z" fill="#8a6a4f" stroke="${C.ink}" stroke-width="2.4"/><circle cx="330" cy="224" r="4" fill="${C.gold}" stroke="${C.ink}" stroke-width="1.4"/>`;
    s += `<rect x="186" y="128" width="110" height="18" fill="${C.cream}" stroke="${C.ink}" stroke-width="2"/><text x="241" y="141" text-anchor="middle" font-family="Inter, sans-serif" font-weight="800" font-size="10" fill="${C.ink}">CUPBOARD</text>`;
    // Candle and a census form on the floor
    s += `<rect x="204" y="236" width="12" height="30" fill="${C.cream}" stroke="${C.ink}" stroke-width="1.6"/><path d="M210 236Q203 226 210 214Q217 226 210 236Z" fill="${C.gold}" stroke="${C.ink}" stroke-width="1.4"/><ellipse cx="210" cy="268" rx="16" ry="5" fill="${C.gold}" stroke="${C.ink}" stroke-width="1.6"/>`;
    s += `<g transform="translate(236 238) rotate(-6)"><rect x="0" y="0" width="54" height="44" fill="${C.white}" stroke="${C.ink}" stroke-width="1.8"/><text x="27" y="12" text-anchor="middle" font-family="Inter, sans-serif" font-weight="800" font-size="6" fill="${C.ink}">CENSUS 1911</text><text x="27" y="24" text-anchor="middle" font-family="Liberation Serif, serif" font-style="italic" font-size="6.2" fill="${C.purple}">Address:</text><text x="27" y="34" text-anchor="middle" font-family="Liberation Serif, serif" font-style="italic" font-weight="700" font-size="6.2" fill="${C.purple}">House of Commons</text></g>`;
    s += `<text x="241" y="196" text-anchor="middle" font-family="Liberation Serif, serif" font-weight="700" font-size="15" fill="#6b4f3a">2 April 1911</text>`;
    return svg(W, H, s + frameBorder());
  },

  pc_act_1918: () => {
    let s = sunburst(W, H, 200, 170, '#7e3fae', '#8e52bd', 30);
    s += `<path d="M0 300L0 236L30 236L30 214L44 196L58 214L58 236L110 236L110 222L290 222L290 236L340 236L340 214L354 196L368 214L368 236L400 236L400 300Z" fill="${C.purpleDark}" stroke="${C.ink}" stroke-width="2.4" stroke-linejoin="round"/>`;
    s += ballotBox(200, 280, 170, 'BALLOT BOX');
    s += ballotPaper(200, 132, 74, -8);
    s += `<path d="M190 168L200 184L210 168" fill="none" stroke="${C.white}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`;
    s += `<g transform="translate(66 100)">${rosetteShape(0, 0, 44, [C.gold, C.goldLight, C.gold])}<text x="0" y="12" text-anchor="middle" font-family="Liberation Serif, serif" font-weight="700" font-size="34" fill="${C.ink}">30+</text></g>`;
    s += `<g transform="translate(326 104)"><rect x="-62" y="-30" width="124" height="60" rx="6" fill="${C.cream}" stroke="${C.ink}" stroke-width="2.6"/><text x="0" y="-5" text-anchor="middle" font-family="Liberation Serif, serif" font-weight="700" font-size="19" fill="${C.ink}">8.4 MILLION</text><text x="0" y="16" text-anchor="middle" font-family="Inter, sans-serif" font-weight="800" font-size="10" textLength="104" lengthAdjust="spacingAndGlyphs" fill="${C.purple}">NEW WOMEN VOTERS</text></g>`;
    s += `<text x="200" y="44" text-anchor="middle" font-family="Liberation Serif, serif" font-weight="700" font-size="40" fill="${C.goldLight}" stroke="${C.ink}" stroke-width="1.6" paint-order="stroke">1918</text>`;
    return svg(W, H, s + frameBorder());
  },

  pc_act_1928: () => {
    let s = sunburst(W, H, 200, 160, '#2b8c55', '#34a062', 30);
    s += bunting(0, 400, 14, 10, 14, TRICOLOUR);
    s += ballotBox(200, 284, 150, 'EQUAL VOTES');
    // Equals sign between two badges
    s += `<g transform="translate(86 138)"><circle r="50" fill="${C.cream}" stroke="${C.ink}" stroke-width="3"/><text y="-8" text-anchor="middle" font-family="Inter, sans-serif" font-weight="900" font-size="16" fill="${C.ink}">WOMEN</text><text y="28" text-anchor="middle" font-family="Liberation Serif, serif" font-weight="700" font-size="34" fill="${C.purple}">21+</text></g>`;
    s += `<g transform="translate(314 138)"><circle r="50" fill="${C.cream}" stroke="${C.ink}" stroke-width="3"/><text y="-8" text-anchor="middle" font-family="Inter, sans-serif" font-weight="900" font-size="16" fill="${C.ink}">MEN</text><text y="28" text-anchor="middle" font-family="Liberation Serif, serif" font-weight="700" font-size="34" fill="${C.green}">21+</text></g>`;
    s += `<rect x="166" y="112" width="68" height="16" rx="4" fill="${C.gold}" stroke="${C.ink}" stroke-width="2.6"/><rect x="166" y="140" width="68" height="16" rx="4" fill="${C.gold}" stroke="${C.ink}" stroke-width="2.6"/>`;
    // Confetti
    const conf = [[30, 230], [60, 60], [140, 70], [260, 76], [350, 60], [370, 230], [24, 280], [376, 282], [120, 210], [290, 214]] as const;
    conf.forEach(([x, y], i) => {
      s += `<rect x="${x}" y="${y}" width="9" height="5" transform="rotate(${i * 37} ${x} ${y})" fill="${TRICOLOUR[i % 3]}" stroke="${C.ink}" stroke-width="1"/>`;
    });
    s += `<text x="200" y="64" text-anchor="middle" font-family="Liberation Serif, serif" font-weight="700" font-size="40" fill="${C.goldLight}" stroke="${C.ink}" stroke-width="1.6" paint-order="stroke">1928</text>`;
    return svg(W, H, s + frameBorder());
  },
};

/** Scalloped rosette, used for badges and the Suffragist/Suffragette colours. */
export function rosetteShape(cx: number, cy: number, r: number, cols: readonly string[]): string {
  let petals = '';
  const n = 16;
  for (let i = 0; i < n; i += 1) {
    const a = (i / n) * Math.PI * 2;
    petals += `<circle cx="${f(cx + r * 0.82 * Math.cos(a))}" cy="${f(cy + r * 0.82 * Math.sin(a))}" r="${f(r * 0.24)}" fill="${cols[0]}" stroke="${C.ink}" stroke-width="2"/>`;
  }
  return (
    `<path d="M${cx - r * 0.45} ${cy + r * 0.5}L${cx - r * 0.75} ${cy + r * 1.55}L${cx - r * 0.42} ${cy + r * 1.32}L${cx - r * 0.2} ${cy + r * 1.6}L${cx} ${cy + r * 0.5}Z" fill="${cols[2] ?? cols[0]}" stroke="${C.ink}" stroke-width="2" stroke-linejoin="round"/>` +
    `<path d="M${cx + r * 0.45} ${cy + r * 0.5}L${cx + r * 0.75} ${cy + r * 1.55}L${cx + r * 0.42} ${cy + r * 1.32}L${cx + r * 0.2} ${cy + r * 1.6}L${cx} ${cy + r * 0.5}Z" fill="${cols[0]}" stroke="${C.ink}" stroke-width="2" stroke-linejoin="round"/>` +
    petals +
    `<circle cx="${cx}" cy="${cy}" r="${r * 0.82}" fill="${cols[0]}"/>` +
    `<circle cx="${cx}" cy="${cy}" r="${r * 0.66}" fill="${cols[1]}" stroke="${C.ink}" stroke-width="2"/>` +
    `<circle cx="${cx}" cy="${cy}" r="${r * 0.4}" fill="${cols[2] ?? cols[0]}" stroke="${C.ink}" stroke-width="2"/>`
  );
}

/* ------------------------------------------------------------------ */
/* Icons (64 x 64)                                                     */
/* ------------------------------------------------------------------ */

const IS = `stroke="${C.ink}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"`;

const ICONS: Readonly<Record<string, string>> = {
  scroll: `<path d="M14 12H46Q52 12 52 18V50H20Q14 50 14 44Z" fill="${C.news}" ${IS}/><path d="M46 12Q40 12 40 18V22H52" fill="${C.goldSoft}" ${IS}/><path d="M20 50Q26 50 26 44V40H10V44Q10 50 16 50" fill="${C.goldSoft}" ${IS}/><path d="M22 24H34M22 31H38M22 38H32" ${IS}/>`,
  timeline: `<path d="M6 40H58" ${IS} stroke-width="4"/><circle cx="14" cy="40" r="5" fill="${C.purple}" ${IS}/><circle cx="32" cy="40" r="5" fill="${C.green}" ${IS}/><circle cx="50" cy="40" r="5" fill="${C.gold}" ${IS}/><path d="M14 35V14H26V22H14" fill="${C.purpleSoft}" ${IS}/><path d="M50 35V18H60V26H50" fill="${C.goldSoft}" ${IS}/>`,
  thistle: `<path d="M32 60V34" ${IS} stroke="${C.green}" stroke-width="4"/><path d="M32 46Q18 44 12 34Q24 34 32 42M32 50Q46 48 52 38Q40 38 32 46" fill="${C.greenLight}" ${IS}/><path d="M22 30Q22 20 32 20Q42 20 42 30Q42 36 32 38Q22 36 22 30Z" fill="${C.greenLight}" ${IS}/><path d="M22 22L20 6L27 16L30 4L33 16L38 5L39 17L45 8L42 22Z" fill="${C.purple}" ${IS}/>`,
  scales: `<path d="M32 10V54M18 56H46M12 20H52" ${IS}/><path d="M12 20L4 38H20Z M52 20L44 38H60Z" fill="${C.goldSoft}" ${IS}/><circle cx="32" cy="10" r="4" fill="${C.gold}" ${IS}/>`,
  scalesTilt: `<path d="M32 10V54M18 56H46M12 16L52 26" ${IS}/><path d="M12 16L4 34H20Z" fill="${C.brickSoft}" ${IS}/><path d="M52 26L44 44H60Z" fill="${C.goldSoft}" ${IS}/><circle cx="32" cy="10" r="4" fill="${C.gold}" ${IS}/>`,
  medal: `<path d="M20 4L32 24L44 4" fill="none" ${IS}/><path d="M20 4H28L36 18M44 4H36" ${IS}/><circle cx="32" cy="40" r="18" fill="${C.goldLight}" ${IS}/><path d="${starPath(32, 40, 10)}" fill="${C.gold}" ${IS} stroke-width="2"/>`,
  signpost: `<path d="M32 8V60" ${IS} stroke-width="4"/><path d="M32 14H10L4 20L10 26H32Z" fill="${C.green}" ${IS}/><path d="M32 32H54L60 38L54 44H32Z" fill="${C.purple}" ${IS}/><text x="16" y="24" font-family="Inter" font-weight="900" font-size="10" fill="#fff">A</text><text x="42" y="42" font-family="Inter" font-weight="900" font-size="10" fill="#fff">B</text>`,
  parliament: `<path d="M8 58V30H56V58Z" fill="${C.stone}" ${IS}/><path d="M24 30V12H40V30" fill="${C.stone}" ${IS}/><path d="M22 12L32 2L42 12Z" fill="${C.navy}" ${IS}/><circle cx="32" cy="20" r="4" fill="${C.cream}" ${IS} stroke-width="2"/><path d="M14 38V52M24 38V52M40 38V52M50 38V52" ${IS}/><path d="M4 58H60" ${IS}/>`,
  ballot: `<path d="M10 28H54V58H10Z" fill="${C.wood}" ${IS}/><path d="M22 28H42" ${IS} stroke-width="4"/><path d="M22 6H42V30H22Z" fill="#fff" ${IS} transform="rotate(-8 32 18)"/><path d="M27 12L37 22M37 12L27 22" stroke="${C.purple}" stroke-width="3.4" stroke-linecap="round" transform="rotate(-8 32 18)"/><rect x="18" y="38" width="28" height="10" rx="2" fill="${C.goldSoft}" ${IS} stroke-width="2"/>`,
  newspaper: `<path d="M6 10H48V54H12Q6 54 6 48Z" fill="${C.news}" ${IS}/><path d="M12 18H42M12 26H28M12 33H28M12 40H28" ${IS} stroke-width="2.6"/><circle cx="44" cy="40" r="11" fill="#dff1ff" ${IS}/><path d="M52 48L60 56" ${IS} stroke-width="5"/>`,
  speech: `<path d="M4 8H38V30H18L10 38V30H4Z" fill="${C.purpleSoft}" ${IS}/><path d="M26 26H60V48H54V56L46 48H26Z" fill="${C.greenSoft}" ${IS}/><path d="M12 18H30M34 37H52" ${IS} stroke-width="2.6"/>`,
  megaphone: `<path d="M8 26L40 12V52L8 38Z" fill="${C.purple}" ${IS}/><path d="M4 26H10V38H4Z" fill="${C.ink}"/><path d="M14 40L18 54H26L22 42" fill="${C.purpleSoft}" ${IS}/><path d="M48 22Q54 32 48 42M54 16Q62 32 54 48" fill="none" ${IS}/>`,
  shield: `<path d="M32 4L56 12V30Q56 50 32 60Q8 50 8 30V12Z" fill="${C.greenSoft}" ${IS}/><path d="M32 46Q18 36 20 26Q22 18 32 24Q42 18 44 26Q46 36 32 46Z" fill="#e05a6b" ${IS}/>`,
  paint: `<path d="M8 40Q4 18 28 12Q52 8 56 28Q58 40 46 40Q38 40 38 48Q38 58 24 56Q10 54 8 40Z" fill="#e8cfa4" ${IS}/><circle cx="20" cy="28" r="4.5" fill="${C.purple}"/><circle cx="32" cy="22" r="4.5" fill="${C.green}"/><circle cx="44" cy="26" r="4.5" fill="${C.gold}"/><path d="M60 6L36 38" ${IS} stroke-width="5"/><path d="M36 38L30 46" stroke="${C.purple}" stroke-width="6" stroke-linecap="round"/>`,
  chart: `<path d="M8 6V56H60" ${IS}/><rect x="14" y="34" width="10" height="22" fill="${C.green}" ${IS}/><rect x="28" y="20" width="10" height="36" fill="${C.purple}" ${IS}/><rect x="42" y="28" width="10" height="28" fill="${C.gold}" ${IS}/>`,
  pencil: `<path d="M12 52L16 38L46 8L56 18L26 48Z" fill="${C.goldLight}" ${IS}/><path d="M12 52L16 38L26 48Z" fill="${C.cream}" ${IS}/><path d="M40 14L50 24" ${IS}/><path d="M10 60H54" ${IS} stroke-dasharray="4 5"/>`,
  key: `<circle cx="20" cy="22" r="13" fill="${C.goldLight}" ${IS}/><circle cx="20" cy="22" r="5" fill="#fff" ${IS}/><path d="M29 31L54 56M44 46L50 40M50 52L56 46" ${IS} stroke-width="4"/>`,
  clipboard: `<path d="M12 10H52V60H12Z" fill="${C.wood}" ${IS}/><path d="M16 16H48V56H16Z" fill="#fff" ${IS} stroke-width="2"/><path d="M24 6H40V14H24Z" fill="${C.stone}" ${IS}/><path d="M21 26Q24 22 27 26T33 26M21 36Q24 32 27 36T33 36M21 46Q24 42 27 46T33 46" fill="none" stroke="${C.purple}" stroke-width="2.4"/><path d="M38 26H44M38 36H44M38 46H44" ${IS} stroke-width="2"/>`,
  march: `<path d="M12 60V8M32 60V12M52 60V8" ${IS}/><path d="M12 8L28 14L12 20Z" fill="${C.purple}" ${IS}/><path d="M32 12L48 18L32 24Z" fill="#fff" ${IS}/><path d="M52 8L64 14L52 20Z" fill="${C.green}" ${IS}/><path d="M4 60H60" ${IS}/>`,
  plate: `<circle cx="32" cy="34" r="22" fill="#fff" ${IS}/><circle cx="32" cy="34" r="13" fill="none" ${IS} stroke-width="2"/><path d="M4 14V56M8 14V28Q8 32 4 32M60 14Q54 22 56 34H60V56" fill="none" ${IS}/>`,
  coins: `<ellipse cx="24" cy="48" rx="16" ry="6" fill="${C.goldLight}" ${IS}/><path d="M8 40V48M40 40V48" ${IS}/><ellipse cx="24" cy="40" rx="16" ry="6" fill="${C.goldLight}" ${IS}/><ellipse cx="42" cy="26" rx="16" ry="6" fill="${C.goldLight}" ${IS}/><path d="M26 18V26M58 18V26" ${IS}/><ellipse cx="42" cy="18" rx="16" ry="6" fill="${C.goldLight}" ${IS}/>`,
  railings: `<path d="M4 54H60M4 22H60" ${IS}/><path d="M10 54V14M22 54V14M34 54V14M46 54V14M58 54V14" ${IS}/><path d="M7 14L10 6L13 14M19 14L22 6L25 14M31 14L34 6L37 14M43 14L46 6L49 14M55 14L58 6L61 14" fill="${C.ink}" ${IS} stroke-width="2"/><path d="M16 32Q22 40 28 32Q34 40 40 32Q46 40 52 32" fill="none" stroke="${C.stoneDark}" stroke-width="5"/>`,
  rosetteGreen: rosetteShape(32, 24, 18, NUWSS_COLOURS),
  rosettePurple: rosetteShape(32, 24, 18, TRICOLOUR),
  window: `<path d="M10 6H54V58H10Z" fill="${C.navy}" ${IS}/><path d="M32 6V58M10 32H54" ${IS}/><path d="M36 14L44 22L40 28L50 30M44 22L52 18" fill="none" stroke="#dff1ff" stroke-width="2.4" stroke-linecap="round"/>`,
  postcard: `<path d="M4 12H60V52H4Z" fill="${C.cream}" ${IS}/><path d="M34 18V46" ${IS} stroke-width="2"/><path d="M40 26H54M40 34H54M40 42H50" ${IS} stroke-width="2"/><rect x="46" y="16" width="10" height="8" fill="${C.purple}"/><path d="M10 22H28M10 30H24" ${IS} stroke-width="2"/>`,
  star: `<path d="${starPath(32, 33, 27)}" fill="${C.goldLight}" ${IS}/>`,
  book: `<path d="M32 14Q20 6 6 10V54Q20 50 32 58Q44 50 58 54V10Q44 6 32 14Z" fill="#fff" ${IS}/><path d="M32 14V58" ${IS}/><path d="M12 20Q20 18 26 22M12 30Q20 28 26 32M38 22Q44 18 52 20M38 32Q44 28 52 30" fill="none" ${IS} stroke-width="2"/>`,
  banner: `<path d="M8 6V60M56 6V60" ${IS}/><path d="M8 12H56V42Q32 50 8 42Z" fill="#fff" ${IS}/><path d="M9.5 13.5H54.5V19H9.5Z" fill="${C.purple}"/><path d="M9.5 36H54.5V41Q32 48 9.5 41Z" fill="${C.green}"/><path d="M18 28H46" ${IS} stroke-width="2.6"/>`,
  people: `<circle cx="20" cy="20" r="8" fill="${SKIN[1]}" ${IS}/><path d="M6 52Q8 32 20 32Q32 32 34 52Z" fill="${C.purple}" ${IS}/><circle cx="44" cy="22" r="8" fill="${SKIN[3]}" ${IS}/><path d="M30 54Q32 34 44 34Q56 34 58 54Z" fill="${C.green}" ${IS}/>`,
  hourglass: `<path d="M14 6H50M14 58H50" ${IS} stroke-width="4"/><path d="M18 6Q18 26 32 32Q18 38 18 58H46Q46 38 32 32Q46 26 46 6Z" fill="#fff" ${IS}/><path d="M24 52Q32 42 40 52Z M26 16H38Q36 24 32 26Q28 24 26 16Z" fill="${C.gold}"/>`,
  map: `<path d="M4 12L22 6L42 12L60 6V52L42 58L22 52L4 58Z" fill="${C.greenSoft}" ${IS}/><path d="M22 6V52M42 12V58" ${IS} stroke-width="2"/><path d="M12 40Q22 24 32 34T52 22" fill="none" stroke="${C.purple}" stroke-width="3" stroke-dasharray="4 4"/><path d="${starPath(52, 22, 6)}" fill="${C.gold}" ${IS} stroke-width="1.6"/>`,
  heart: `<path d="M32 56Q6 38 8 22Q10 8 22 8Q30 8 32 18Q34 8 42 8Q54 8 56 22Q58 38 32 56Z" fill="#e05a6b" ${IS}/>`,
  lightbulb: `<path d="M22 40Q12 32 12 22Q12 6 32 6Q52 6 52 22Q52 32 42 40V46H22Z" fill="${C.goldLight}" ${IS}/><path d="M24 52H40M26 58H38" ${IS}/>`,
  quill: `<path d="M54 4Q20 10 14 50L18 52Q30 30 54 4Z" fill="#fff" ${IS}/><path d="M14 50L8 60" ${IS}/><path d="M24 30L40 22" ${IS} stroke-width="2"/>`,
};

export function icon(name: string, size = '100%'): string {
  const body = ICONS[name] ?? ICONS.star;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="${size}" height="${size}" class="icon" overflow="visible">${body}</svg>`;
}

/** Real QR code for https://mrwilliams.co.uk/ (version 3, ECC Q), copied from the teacher's guide. */
const QR_ROWS: readonly string[] = [
  '11111110110011110000101111111',
  '10000010100000101011101000001',
  '10111010100010011000101011101',
  '10111010100110110011101011101',
  '10111010100010100111001011101',
  '10000010000010110011001000001',
  '11111110101010101010101111111',
  '00000000111101001000000000000',
  '01101011001111011000101011111',
  '10011100110100010001101001001',
  '10010010011111100011100001011',
  '10000001010100110110111011010',
  '01101111010001000101001100000',
  '10011000010000011100111100001',
  '01110011001011101010011100111',
  '01010101000101011111100100000',
  '01000110011110101011111001010',
  '01010000010000111011011100111',
  '10101111011000011000010100011',
  '01010001100010101100101010000',
  '10010010101010111101111110000',
  '00000000111011101001100010011',
  '11111110100001100101101010111',
  '10000010010011010000100010000',
  '10111010111001110000111111001',
  '10111010001010010000110011000',
  '10111010110011100001000111001',
  '10000010101000010101111100010',
  '11111110001111001100110010011',
];

export function qrCode(dark = C.ink, light = '#ffffff'): string {
  const n = QR_ROWS.length;
  const q = 2; // quiet zone
  let d = '';
  QR_ROWS.forEach((row, r) => {
    for (let c = 0; c < row.length; c += 1) if (row[c] === '1') d += `M${c + q} ${r + q}h1v1h-1z`;
  });
  return svg(n + q * 2, n + q * 2, `<rect width="${n + q * 2}" height="${n + q * 2}" fill="${light}"/><path d="${d}" fill="${dark}"/>`, 'shape-rendering="crispEdges"');
}
