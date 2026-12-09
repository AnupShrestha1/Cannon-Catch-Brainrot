// The small UI icons: home, settings, pause, play, sound on/off and music on/off. One family of chunky shapes in the game's
// style: a solid fill, a 1.8 px ink outline and rounded corners. Off states go grey and add a cross or a slash,
// so they read without relying on colour. Each returns SVG markup sized by CSS (1em by default).

const INK = '#1d1640';
export const ICON_GREY = '#b9b4cf';

export type UiIcon =
  | 'home'
  | 'settings'
  | 'pause'
  | 'play'
  | 'soundOn'
  | 'soundOff'
  | 'musicOn'
  | 'musicOff'
  | 'mouseOn'
  | 'mouseOff'
  | 'user';

/** The colour each icon wears on a white button. */
export const ICON_COLOR: Record<UiIcon, string> = {
  home: '#ff9f1c',
  settings: '#8b7cf6',
  pause: '#2f8cff',
  play: '#3ccf5a',
  soundOn: '#1fc8b4',
  soundOff: ICON_GREY,
  musicOn: '#ff5fa2',
  musicOff: ICON_GREY,
  mouseOn: '#ffb020',
  mouseOff: ICON_GREY,
  user: '#7c5cff',
};

/** A line drawn with an ink edge: the ink stroke underneath, the colour on top. */
const inked = (d: string, fill: string, width: number) =>
  `<g fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="${d}" stroke="${INK}" stroke-width="${width + 2.4}"/><path d="${d}" stroke="${fill}" stroke-width="${width}"/></g>`;

const speaker = (fill: string) =>
  `<path d="M3.2 9h3.5l5-4.2c.6-.5 1.6-.1 1.6.8v12.8c0 .9-1 1.3-1.6.8l-5-4.2H3.2c-.6 0-1-.4-1-1V10c0-.6.4-1 1-1z" fill="${fill}" stroke="${INK}" stroke-width="1.8" stroke-linejoin="round"/>`;

const note = (fill: string) =>
  inked('M9.2 17.2V6.9l11-2.7v10.6', fill, 2.6) +
  `<g fill="${fill}" stroke="${INK}" stroke-width="1.8"><ellipse cx="6.7" cy="17.4" rx="3" ry="2.4" transform="rotate(-20 6.7 17.4)"/><ellipse cx="17.5" cy="14.9" rx="3" ry="2.4" transform="rotate(-20 17.5 14.9)"/></g>`;

/** A computer mouse: a rounded body with its two buttons and the wheel. */
const mouse = (fill: string) =>
  `<g stroke="${INK}" stroke-linejoin="round" stroke-linecap="round"><rect x="6.4" y="2.6" width="11.2" height="18.8" rx="5.6" fill="${fill}" stroke-width="1.8"/><path d="M6.6 9.8h10.8M12 3v6.8" fill="none" stroke-width="1.6"/><rect x="10.7" y="5" width="2.6" height="3.6" rx="1.3" fill="#fff" stroke-width="1.4"/></g>`;

const SHAPES: Record<UiIcon, (fill: string) => string> = {
  settings: (f) =>
    `<g stroke="${INK}" stroke-width="1.8" stroke-linejoin="round"><path d="M9.97 4.68 L10.05 1.99 L13.95 1.99 L14.03 4.68 L15.74 5.39 L17.70 3.54 L20.46 6.30 L18.61 8.26 L19.32 9.97 L22.01 10.05 L22.01 13.95 L19.32 14.03 L18.61 15.74 L20.46 17.70 L17.70 20.46 L15.74 18.61 L14.03 19.32 L13.95 22.01 L10.05 22.01 L9.97 19.32 L8.26 18.61 L6.30 20.46 L3.54 17.70 L5.39 15.74 L4.68 14.03 L1.99 13.95 L1.99 10.05 L4.68 9.97 L5.39 8.26 L3.54 6.30 L6.30 3.54 L8.26 5.39Z" fill="${f}"/><circle cx="12" cy="12" r="3.4" fill="#fff"/></g>`,
  home: (f) =>
    `<g stroke="${INK}" stroke-width="1.8" stroke-linejoin="round"><path d="M3.2 11.4 12 3.8l8.8 7.6c.6.5.2 1.5-.6 1.5h-1.5v6.6c0 .6-.4 1-1 1H6.3c-.6 0-1-.4-1-1v-6.6H3.8c-.8 0-1.2-1-.6-1.5z" fill="${f}"/><path d="M10 20.5v-4.8c0-.6.4-1 1-1h2c.6 0 1 .4 1 1v4.8z" fill="#fff"/></g>`,
  pause: (f) =>
    `<g fill="${f}" stroke="${INK}" stroke-width="1.8" stroke-linejoin="round"><rect x="5.2" y="4.2" width="5" height="15.6" rx="1.8"/><rect x="13.8" y="4.2" width="5" height="15.6" rx="1.8"/></g>`,
  play: (f) =>
    `<path d="M7.6 4.6v14.8c0 1 1.1 1.6 1.9 1l11-7.4c.7-.5.7-1.5 0-2L9.5 3.6c-.8-.6-1.9 0-1.9 1z" fill="${f}" stroke="${INK}" stroke-width="1.8" stroke-linejoin="round"/>`,
  soundOn: (f) => speaker(f) + inked('M16.4 9.3c1.3 1.6 1.3 3.8 0 5.4M19.2 6.6c2.6 3.1 2.6 7.7 0 10.8', f, 2.2),
  soundOff: (f) => speaker(f) + inked('M16.4 9.4l5 5.2M21.4 9.4l-5 5.2', f, 2.2),
  musicOn: (f) => note(f),
  musicOff: (f) => note(f) + inked('M3.4 3.4l17.2 17.2', f, 2.2),
  mouseOn: (f) => mouse(f),
  mouseOff: (f) => mouse(f) + inked('M3.4 3.4l17.2 17.2', f, 2.2),
  user: (f) =>
    `<g fill="${f}" stroke="${INK}" stroke-width="1.8" stroke-linejoin="round"><circle cx="12" cy="8" r="4.4"/><path d="M3.8 20.6c0-4.6 3.7-7.6 8.2-7.6s8.2 3 8.2 7.6c0 .5-.4.9-.9.9H4.7c-.5 0-.9-.4-.9-.9z"/></g>`,
};

/** The icon as SVG markup, in its own colour or `fill` (white on a coloured button). Decorative: aria-hidden. */
export function uiIcon(name: UiIcon, fill = ICON_COLOR[name]): string {
  return `<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${SHAPES[name](fill)}</svg>`;
}

// ---------------------------------------------------------------- the profile avatar

/** What the avatar icon draws: the player's head shape, skin, face, hat and hat colour. */
export interface AvatarLook {
  skin: number;
  cap: number;
  head?: string;
  face?: string;
  hat?: string;
}

const css = (c: number) => `#${c.toString(16).padStart(6, '0')}`;

/**
 * The Profile button's icon: the player's own blocky head, in the game's chunky ink style, so the button reads
 * as "you". Drawn in a 32×32 box; the head sits low so hats have room on top.
 */
export function avatarIcon(look: AvatarLook): string {
  const skin = css(look.skin);
  const hatC = css(look.cap);
  const ink = `stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"`;
  // Head: its box (x, y, w, h), then the shape.
  const head = look.head ?? 'block';
  const [hx, hy, hw, hh] = head === 'tall' ? [9.5, 9.5, 13, 18] : [8.5, 12, 15, 15];
  const cx = 16;
  const shape =
    head === 'round'
      ? `<circle cx="${cx}" cy="${hy + hh / 2}" r="${hw / 2 + 0.4}" fill="${skin}" ${ink}/>`
      : `<rect x="${hx}" y="${hy}" width="${hw}" height="${hh}" rx="2.6" fill="${skin}" ${ink}/>`;
  const top = head === 'round' ? hy - 0.4 : hy;
  // Face, centred a little below the middle of the head.
  const ey = hy + hh * 0.5;
  const my = hy + hh * 0.76;
  const eye = (x: number) => `<rect x="${x - 0.9}" y="${ey - 1.3}" width="1.8" height="2.6" rx="0.9" fill="${INK}"/>`;
  const line = (x1: number, y1: number, x2: number, y2: number, w = 1.4) =>
    `<path d="M${x1} ${y1}L${x2} ${y2}" stroke="${INK}" stroke-width="${w}" stroke-linecap="round"/>`;
  const smile = `<path d="M${cx - 2.8} ${my - 0.6}q2.8 2.2 5.6 0" fill="none" stroke="${INK}" stroke-width="1.4" stroke-linecap="round"/>`;
  const faces: Record<string, string> = {
    smile: eye(cx - 3) + eye(cx + 3) + smile,
    grin:
      eye(cx - 3) +
      eye(cx + 3) +
      `<path d="M${cx - 3.2} ${my - 1.2}h6.4q-0.4 3.2-3.2 3.2t-3.2-3.2z" fill="#fff" stroke="${INK}" stroke-width="1.2" stroke-linejoin="round"/>`,
    cool:
      `<path d="M${cx - 6} ${ey - 1.6}h12v1.2q-0.6 2.4-2.8 2.4t-2.6-2h-1.2q-0.4 2-2.6 2t-2.8-2.4z" fill="${INK}"/>` + smile,
    wink: line(cx - 4, ey, cx - 2, ey) + eye(cx + 3) + smile,
    wow: eye(cx - 3) + eye(cx + 3) + `<ellipse cx="${cx}" cy="${my}" rx="1.4" ry="1.8" fill="${INK}"/>`,
    sleepy:
      line(cx - 4, ey + 0.4, cx - 2, ey + 0.4) + line(cx + 2, ey + 0.4, cx + 4, ey + 0.4) + line(cx - 1.2, my, cx + 1.2, my),
    cat:
      eye(cx - 3) +
      eye(cx + 3) +
      `<path d="M${cx - 2.6} ${my - 0.8}q1.3 1.6 2.6 0q1.3 1.6 2.6 0" fill="none" stroke="${INK}" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/>`,
  };
  const face = faces[look.face ?? 'smile'] ?? faces.smile;
  // Hat, sitting on the top edge of the head.
  const l = cx - hw / 2;
  const y = top;
  const hats: Record<string, string> = {
    none: `<path d="M${l} ${y + 3.4}c0-3 2.6-4.8 ${hw / 2} -4.8s${hw / 2} 1.8 ${hw / 2} 4.8c-2-1.4-4-1.9-${hw / 2}-1.9s-${hw / 2 - 2} 0.5-${hw / 2} 1.9z" fill="#5a3a24" ${ink}/>`,
    cap: `<path d="M${l - 0.4} ${y + 1.4}c0-5 3.4-7.4 ${hw / 2 + 0.4}-7.4s${hw / 2 + 0.4} 2.4 ${hw / 2 + 0.4} 7.4z" fill="${hatC}" ${ink}/><rect x="${l - 2.2}" y="${y}" width="${hw + 4.4}" height="3" rx="1.4" fill="${hatC}" ${ink}/>`,
    beanie: `<path d="M${l - 0.4} ${y + 2.4}c0-5.6 3.4-8.2 ${hw / 2 + 0.4}-8.2s${hw / 2 + 0.4} 2.6 ${hw / 2 + 0.4} 8.2z" fill="${hatC}" ${ink}/><rect x="${l - 0.8}" y="${y}" width="${hw + 1.6}" height="3.4" rx="1.4" fill="${hatC}" ${ink}/><circle cx="${cx}" cy="${y - 6.4}" r="1.8" fill="#fff" ${ink}/>`,
    tophat: `<rect x="${cx - 5}" y="${y - 9}" width="10" height="9.6" rx="1" fill="${hatC}" ${ink}/><rect x="${l - 2.4}" y="${y - 0.6}" width="${hw + 4.8}" height="2.6" rx="1.2" fill="${hatC}" ${ink}/>`,
    cowboy: `<path d="M${cx - 5} ${y + 0.4}c0-4 1-6.6 2.6-6.6l2.4 1.4 2.4-1.4c1.6 0 2.6 2.6 2.6 6.6z" fill="${hatC}" ${ink}/><path d="M${l - 3.4} ${y - 0.4}q${hw / 2 + 3.4} 4 ${hw + 6.8} 0q-${hw / 2 + 3.4} 2.2-${hw + 6.8} 0z" fill="${hatC}" ${ink}/>`,
    crown: `<path d="M${l + 0.4} ${y + 1}v-6.6l3.2 3 ${hw / 2 - 3.6}-4.6 ${hw / 2 - 3.6} 4.6 3.2-3v6.6z" fill="${hatC}" ${ink}/>`,
    propeller: `<path d="M${l - 0.4} ${y + 1.4}c0-5 3.4-7.4 ${hw / 2 + 0.4}-7.4s${hw / 2 + 0.4} 2.4 ${hw / 2 + 0.4} 7.4z" fill="${hatC}" ${ink}/><path d="M${cx} ${y - 6}v-2.4" stroke="${INK}" stroke-width="1.4"/><path d="M${cx - 6} ${y - 9.6}q6 -2 12 0q-6 2-12 0z" fill="#ffd23f" ${ink}/>`,
    party: `<path d="M${cx - 5.6} ${y + 1}L${cx} ${y - 10}L${cx + 5.6} ${y + 1}z" fill="${hatC}" ${ink}/><circle cx="${cx}" cy="${y - 10}" r="1.8" fill="#ffd23f" ${ink}/>`,
  };
  const hat = hats[look.hat ?? 'cap'] ?? hats.cap;
  return `<svg class="ui-icon avatar-icon" viewBox="0 0 32 32" aria-hidden="true" focusable="false">${shape}${face}${hat}</svg>`;
}
