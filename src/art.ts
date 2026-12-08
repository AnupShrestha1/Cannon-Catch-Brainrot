// The game's own little icons, used wherever a symbol sits in text: coins, gems, the jetpack, the video (ad) mark,
// boosts, events, locks and the emotes. One family in the candy style: solid fills, a dark ink outline, round joins
// and a lighter top-left. No emoji anywhere (they look different on every phone and clash with the art).
//
// Each icon is a list of shapes in a 24×24 box, so the same drawing goes to the page (inline SVG) and to canvases
// (the signs, boards and pop-ups in the 3D world, through Path2D). In text, an icon is written as a token like
// {coin}: setArtText() turns tokens into icons on the page, drawArtText() on a canvas.

export type ArtName =
  | 'coin'
  | 'gem'
  | 'rocket'
  | 'video'
  | 'clover'
  | 'thumb'
  | 'lock'
  | 'target'
  | 'gift'
  | 'shield'
  | 'capsule'
  | 'parachute'
  | 'wave'
  | 'dance'
  | 'clap'
  | 'flex'
  | 'cry'
  | 'laugh';

interface Shape {
  d: string;
  /** Fill colour, or 'none' for a line. */
  fill: string;
  /** Outline colour (ink by default) and width (1.8 by default). */
  stroke?: string;
  width?: number;
}

const INK = '#1d1640';
const SKIN = '#ffc873';
const FACE = '#ffd23f';

/** A circle as path data (Path2D and SVG both read it). */
const circle = (cx: number, cy: number, r: number) =>
  `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`;

/** An ellipse turned by `rot` degrees. */
const ellipse = (cx: number, cy: number, rx: number, ry: number, rot: number) => {
  const t = (rot * Math.PI) / 180;
  const dx = Math.cos(t) * rx;
  const dy = Math.sin(t) * rx;
  return `M${cx - dx} ${cy - dy}A${rx} ${ry} ${rot} 1 0 ${cx + dx} ${cy + dy}A${rx} ${ry} ${rot} 1 0 ${cx - dx} ${cy - dy}z`;
};

/** An open hand, fingers up and spread a little, thumb out to the left. */
const HAND =
  'M7.6 21.6C5.6 20.2 4.7 18.2 4.5 15.8L3.2 12.5c-.5-1.3 1.1-2.2 2-1.1l1.4 2V6.6c0-1.7 2.6-1.7 2.6 0V11V4.8c0-1.7 2.6-1.7 2.6 0V11V5.6c0-1.7 2.6-1.7 2.6 0V11.4V7.8c0-1.7 2.6-1.7 2.6 0v7.4c0 4-2.4 6.4-5.6 6.4z';

const ART: Record<ArtName, Shape[]> = {
  coin: [
    { d: circle(12, 12, 9.4), fill: '#ffc21a' },
    { d: circle(12, 12, 6.2), fill: 'none', stroke: '#e08a00', width: 1.5 },
    { d: 'M7.6 8.6a5.6 5.6 0 0 1 3.6-2.5', fill: 'none', stroke: '#fff3b8', width: 1.6 },
  ],
  gem: [
    { d: 'M12 2.6 21.4 11 12 21.4 2.6 11z', fill: '#3fc8ff', stroke: 'none' },
    { d: 'M12 2.6 2.6 11H12z', fill: '#c9f3ff', stroke: 'none' },
    { d: 'M12 21.4 21.4 11H12z', fill: '#1f6fd6', stroke: 'none' },
    { d: 'M12 2.6 21.4 11 12 21.4 2.6 11z', fill: 'none' },
  ],
  rocket: [
    { d: 'M9.6 17.2h4.8L12 22z', fill: '#ffb020' },
    { d: 'M7.4 12.6 4.2 16.8v3l3.6-2.4zM16.6 12.6l3.2 4.2v3l-3.6-2.4z', fill: '#ff5f7e' },
    { d: 'M12 2.2c3.3 2.4 4.8 5.8 4.8 9.6v5.4H7.2v-5.4c0-3.8 1.5-7.2 4.8-9.6z', fill: '#ffffff' },
    { d: circle(12, 10.2, 2.1), fill: '#3fc8ff', width: 1.5 },
  ],
  video: [
    { d: 'M5.5 4.8h13A2.6 2.6 0 0 1 21.1 7.4v9.2a2.6 2.6 0 0 1-2.6 2.6h-13a2.6 2.6 0 0 1-2.6-2.6V7.4a2.6 2.6 0 0 1 2.6-2.6z', fill: '#ff5f7e' },
    { d: 'M10 8.6v6.8l5.6-3.4z', fill: '#ffffff', width: 1.4 },
  ],
  clover: [
    { d: 'M12 13.4c.6 3.2 2 5.8 4.4 7.6', fill: 'none', stroke: '#1f8a3a', width: 2.2 },
    { d: circle(8.3, 8.3, 3.8), fill: '#3ccf5a' },
    { d: circle(15.7, 8.3, 3.8), fill: '#3ccf5a' },
    { d: circle(8.3, 15.2, 3.8), fill: '#3ccf5a' },
    { d: circle(15.7, 15.2, 3.8), fill: '#3ccf5a' },
    { d: circle(12, 11.8, 1.8), fill: '#8ff0a0', width: 1.2 },
  ],
  thumb: [
    { d: 'M3.4 10.6h3.6v10.2H3.4z', fill: '#3fb6ff' },
    { d: 'M7 10.6h2.4l3.4-6.4c1.6 0 2.7 1.2 2.3 2.8l-.8 3.4h4.6c1.3 0 2.2 1.2 1.9 2.4l-1.6 6.4c-.3 1-1.2 1.6-2.2 1.6H7z', fill: SKIN },
  ],
  lock: [
    { d: 'M8 10.4V8a4 4 0 0 1 8 0v2.4', fill: 'none', width: 4.2 },
    { d: 'M8 10.4V8a4 4 0 0 1 8 0v2.4', fill: 'none', stroke: '#c9ced6', width: 1.6 },
    { d: 'M6.6 10.2h10.8a1.8 1.8 0 0 1 1.8 1.8v7a1.8 1.8 0 0 1-1.8 1.8H6.6A1.8 1.8 0 0 1 4.8 19v-7a1.8 1.8 0 0 1 1.8-1.8z', fill: '#ffc21a' },
    { d: `${circle(12, 14.4, 1.4)}M11.3 15.2h1.4l.4 2.6h-2.2z`, fill: INK, stroke: 'none' },
  ],
  target: [
    { d: circle(12, 12, 9.4), fill: '#ff5f7e' },
    { d: circle(12, 12, 6.2), fill: '#ffffff' },
    { d: circle(12, 12, 3), fill: '#ff5f7e' },
  ],
  gift: [
    { d: 'M4.6 10.6h14.8v10H4.6z', fill: '#ff5fa2' },
    { d: 'M3.4 7.4h17.2v3.6H3.4z', fill: '#ff8cc0' },
    { d: 'M10.4 7.4h3.2v13.2h-3.2z', fill: '#ffd23f' },
    { d: 'M12 7.2C10.4 3.6 6.4 4 7.4 6.2c.6 1.2 4.6 1 4.6 1zm0 0c1.6-3.6 5.6-3.2 4.6-1-.6 1.2-4.6 1-4.6 1z', fill: '#ffd23f' },
  ],
  shield: [
    { d: 'M12 2.4 20 5.4v5.4c0 5-3.4 8.7-8 10.8-4.6-2.1-8-5.8-8-10.8V5.4z', fill: '#3fb6ff' },
    { d: 'M12 5.2v13.6c3.2-1.8 5.4-4.6 5.4-8V7.2z', fill: '#1f7fd0', stroke: 'none' },
  ],
  capsule: [
    { d: circle(12, 12, 9.2), fill: '#ffffff' },
    { d: 'M2.8 12a9.2 9.2 0 0 1 18.4 0z', fill: '#ff5fa2' },
    { d: 'M2.8 12h18.4', fill: 'none', width: 1.8 },
    { d: circle(12, 12, 2.4), fill: '#ffd23f', width: 1.5 },
    { d: 'M7 7.4a5.4 5.4 0 0 1 3-2.2', fill: 'none', stroke: '#ffd0e6', width: 1.5 },
  ],
  parachute: [
    { d: 'M3.5 11.2 10.6 17.4M20.5 11.2 13.4 17.4M8.6 11.2 11.2 17.4M15.4 11.2 12.8 17.4', fill: 'none', stroke: INK, width: 1.3 },
    { d: 'M3 11.2C3 5.6 7 2.4 12 2.4s9 3.2 9 8.8c-1-1.3-2.4-1.3-3.2 0-.9-1.3-2.5-1.3-3.4 0-.8-1.3-2.4-1.3-3.4 0-.9-1.3-2.5-1.3-3.4 0-.8-1.3-2.2-1.3-3.2 0z', fill: '#ffffff' },
    { d: 'M12 2.4c-2 1.6-3 4.6-3.4 8.8 1-1.3 2.6-1.3 3.4 0 .9-1.3 2.5-1.3 3.4 0-.4-4.2-1.4-7.2-3.4-8.8z', fill: '#ffd23f', width: 1.3 },
    { d: 'M10.3 17.2h3.4v4.4h-3.4z', fill: '#3fb6ff', width: 1.5 },
  ],
  wave: [
    { d: HAND, fill: SKIN },
    { d: 'M19.4 4.2c1.3.9 2 2.2 2.2 3.6M19.6 10.4c.6-.8.8-1.7.6-2.6', fill: 'none', stroke: INK, width: 1.6 },
  ],
  dance: [
    { d: 'M9.2 17.2V6.9l11-2.7v10.6', fill: 'none', width: 4.2 },
    { d: 'M9.2 17.2V6.9l11-2.7v10.6', fill: 'none', stroke: '#8a5cff', width: 2 },
    { d: ellipse(6.7, 17.4, 3, 2.4, -20), fill: '#8a5cff' },
    { d: ellipse(17.5, 14.9, 3, 2.4, -20), fill: '#8a5cff' },
  ],
  clap: [
    { d: 'M12 1.8v2.6M7.2 3.4l1.3 2.1M16.8 3.4l-1.3 2.1', fill: 'none', stroke: INK, width: 1.6 },
    { d: ellipse(9.6, 14, 4, 6.6, 70), fill: '#f2b25c' },
    { d: ellipse(14.4, 14, 4, 6.6, 110), fill: SKIN },
  ],
  flex: [
    { d: 'M3 19.5C3 15.5 6 14 9.5 14.5c1.5-2.5 4-3 5.5-1.9l.6-4c-.2-1.6 1-2.8 2.4-2.8 1.8 0 3 1.4 2.6 3.2l-1 5.6c-.6 4-3.6 6-7.6 6H3.8c-.5 0-.8-.5-.8-1.1z', fill: SKIN },
    { d: 'M9.5 14.5c1 1.2 1.2 2.8.6 4.2M16 8h3.8', fill: 'none', stroke: INK, width: 1.4 },
  ],
  cry: [
    { d: circle(12, 12, 9.4), fill: FACE },
    { d: 'M6.6 10.4c.8-.9 2.2-.9 3 0M14.4 10.4c.8-.9 2.2-.9 3 0', fill: 'none', stroke: INK, width: 1.6 },
    { d: 'M8.6 17c1.8-2 5-2 6.8 0', fill: 'none', stroke: INK, width: 1.7 },
    { d: 'M7.4 11.6c-.6 3-.8 6-.4 9M16.6 11.6c.6 3 .8 6 .4 9', fill: 'none', stroke: '#3fc8ff', width: 2.6 },
  ],
  laugh: [
    { d: circle(12, 12, 9.4), fill: FACE },
    { d: 'M6.6 9.8c.8-1 2.2-1 3 0M14.4 9.8c.8-1 2.2-1 3 0', fill: 'none', stroke: INK, width: 1.6 },
    { d: 'M6.8 13h10.4c0 3-2.3 5.4-5.2 5.4S6.8 16 6.8 13z', fill: '#c2185b', width: 1.6 },
    { d: 'M9.6 16.8c1.4-1 3.4-1 4.8 0', fill: 'none', stroke: '#ff8fb0', width: 1.6 },
    { d: `${circle(4.2, 11.4, 1.5)}${circle(19.8, 11.4, 1.5)}`, fill: '#3fc8ff', width: 1.2 },
  ],
};

/** The icon as SVG markup, sized by CSS (class "art": 1.15em by default). Decorative: aria-hidden. */
export function artSvg(name: ArtName, cls = 'art'): string {
  const body = ART[name]
    .map((s) => {
      const stroke = s.stroke ?? INK;
      const w = s.width ?? 1.8;
      return `<path d="${s.d}" fill="${s.fill}" stroke="${stroke}" stroke-width="${stroke === 'none' ? 0 : w}" stroke-linejoin="round" stroke-linecap="round"/>`;
    })
    .join('');
  return `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${body}</svg>`;
}

const paths = new Map<string, Path2D>();
const path2d = (d: string) => {
  let p = paths.get(d);
  if (!p) {
    p = new Path2D(d);
    paths.set(d, p);
  }
  return p;
};

/** Draws the icon on a canvas with its top-left at (x, y), `size` pixels square. */
export function drawArt(g: CanvasRenderingContext2D, name: ArtName, x: number, y: number, size: number): void {
  g.save();
  g.translate(x, y);
  g.scale(size / 24, size / 24);
  g.lineJoin = 'round';
  g.lineCap = 'round';
  for (const s of ART[name]) {
    const p = path2d(s.d);
    if (s.fill !== 'none') {
      g.fillStyle = s.fill;
      g.fill(p);
    }
    const stroke = s.stroke ?? INK;
    if (stroke !== 'none') {
      g.strokeStyle = stroke;
      g.lineWidth = s.width ?? 1.8;
      g.stroke(p);
    }
  }
  g.restore();
}

const NAMES = Object.keys(ART) as ArtName[];
/** {coin}, {gem}… (any case, so upper-cased text keeps its icons). */
const TOKEN = new RegExp(`\\{(${NAMES.join('|')})\\}`, 'i');
const TOKENS = new RegExp(`(\\{(?:${NAMES.join('|')})\\})`, 'gi');
const KEYS = /(\[[A-Za-z0-9 ]+\])/;

export const hasArt = (text: string) => TOKEN.test(text);

/** Text for a page element: {icon} tokens become icons and [E]-style keys become keycaps. */
export function setArtText(el: HTMLElement, text: string): void {
  el.replaceChildren(...artNodes(text));
}

function artNodes(text: string): Node[] {
  const out: Node[] = [];
  for (const part of text.split(TOKENS)) {
    if (!part) continue;
    const m = /^\{(\w+)\}$/.exec(part);
    if (m && NAMES.includes(m[1].toLowerCase() as ArtName)) {
      const span = document.createElement('span');
      span.className = 'art-wrap';
      span.innerHTML = artSvg(m[1].toLowerCase() as ArtName);
      out.push(span);
      continue;
    }
    for (const bit of part.split(KEYS)) {
      if (!bit) continue;
      const key = /^\[(.+)\]$/.exec(bit);
      if (key) {
        const k = document.createElement('kbd');
        k.textContent = key[1];
        out.push(k);
      } else out.push(document.createTextNode(bit));
    }
  }
  return out;
}

/**
 * Turns any {icon} tokens that reach the page as plain text (a toast, the feed, a panel line) into icons, so text
 * anywhere can use them. Watches the page and fixes them as they arrive.
 */
export function watchArtTokens(root: Node = document.body): void {
  const fix = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const t = node.textContent ?? '';
      const parent = node.parentNode;
      if (!parent || !TOKEN.test(t) || parent.nodeName === 'SCRIPT' || parent.nodeName === 'STYLE') return;
      const frag = document.createDocumentFragment();
      for (const part of t.split(TOKENS)) {
        if (!part) continue;
        const m = /^\{(\w+)\}$/.exec(part);
        if (m && NAMES.includes(m[1].toLowerCase() as ArtName)) {
          const span = document.createElement('span');
          span.className = 'art-wrap';
          span.innerHTML = artSvg(m[1].toLowerCase() as ArtName);
          frag.append(span);
        } else frag.append(document.createTextNode(part));
      }
      parent.replaceChild(frag, node);
      return;
    }
    if (node.nodeType === Node.ELEMENT_NODE) {
      const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
      const found: Node[] = [];
      for (let n = walker.nextNode(); n; n = walker.nextNode()) if (TOKEN.test(n.textContent ?? '')) found.push(n);
      found.forEach(fix);
    }
  };
  fix(root);
  new MutationObserver((records) => {
    for (const r of records) {
      if (r.type === 'characterData') fix(r.target);
      else r.addedNodes.forEach(fix);
    }
  }).observe(root, { subtree: true, childList: true, characterData: true });
}

/** Text with its icons removed (for tooltips and screen-reader labels). */
export const plainText = (text: string) => text.replace(TOKENS, '').replace(/\s{2,}/g, ' ').trim();

/**
 * Draws text with {icon} tokens on a canvas, using the context's current font (whose pixel size is `size`),
 * fill and stroke, centred on (x, y) or starting/ending there by `align`. Returns the drawn width. With `outline`,
 * the text gets an ink edge of that width first (icons carry their own).
 */
export function drawArtText(
  g: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  size: number,
  align: 'left' | 'center' | 'right' = 'center',
  outline = 0,
): number {
  const parts = text.split(TOKENS).filter(Boolean);
  const icon = size * 1.05;
  const gap = size * 0.12;
  const widthOf = (p: string) => (TOKEN.test(p) && /^\{\w+\}$/.test(p) ? icon + gap : g.measureText(p).width);
  const total = parts.reduce((w, p) => w + widthOf(p), 0);
  let cx = align === 'center' ? x - total / 2 : align === 'right' ? x - total : x;
  const prevAlign = g.textAlign;
  g.textAlign = 'left';
  for (const p of parts) {
    const m = /^\{(\w+)\}$/.exec(p);
    if (m && NAMES.includes(m[1].toLowerCase() as ArtName)) {
      drawArt(g, m[1].toLowerCase() as ArtName, cx, y - icon / 2, icon);
      cx += icon + gap;
      continue;
    }
    if (outline) {
      g.lineWidth = outline;
      g.strokeText(p, cx, y);
    }
    g.fillText(p, cx, y);
    cx += g.measureText(p).width;
  }
  g.textAlign = prevAlign;
  return total;
}

/** How wide drawArtText would draw `text` (same font and size). */
export function measureArtText(g: CanvasRenderingContext2D, text: string, size: number): number {
  const icon = size * 1.05 + size * 0.12;
  return text
    .split(TOKENS)
    .filter(Boolean)
    .reduce((w, p) => w + (/^\{\w+\}$/.test(p) && TOKEN.test(p) ? icon : g.measureText(p).width), 0);
}
