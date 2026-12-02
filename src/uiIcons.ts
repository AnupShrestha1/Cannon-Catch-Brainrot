// The small UI icons: pause, play, sound on/off and music on/off. One family of chunky shapes in the game's
// style: a solid fill, a 1.8 px ink outline and rounded corners. Off states go grey and add a cross or a slash,
// so they read without relying on colour. Each returns SVG markup sized by CSS (1em by default).

const INK = '#1d1640';
export const ICON_GREY = '#b9b4cf';

export type UiIcon = 'pause' | 'play' | 'soundOn' | 'soundOff' | 'musicOn' | 'musicOff';

/** The colour each icon wears on a white button. */
export const ICON_COLOR: Record<UiIcon, string> = {
  pause: '#2f8cff',
  play: '#3ccf5a',
  soundOn: '#1fc8b4',
  soundOff: ICON_GREY,
  musicOn: '#ff5fa2',
  musicOff: ICON_GREY,
};

/** A line drawn with an ink edge: the ink stroke underneath, the colour on top. */
const inked = (d: string, fill: string, width: number) =>
  `<g fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="${d}" stroke="${INK}" stroke-width="${width + 2.4}"/><path d="${d}" stroke="${fill}" stroke-width="${width}"/></g>`;

const speaker = (fill: string) =>
  `<path d="M3.2 9h3.5l5-4.2c.6-.5 1.6-.1 1.6.8v12.8c0 .9-1 1.3-1.6.8l-5-4.2H3.2c-.6 0-1-.4-1-1V10c0-.6.4-1 1-1z" fill="${fill}" stroke="${INK}" stroke-width="1.8" stroke-linejoin="round"/>`;

const note = (fill: string) =>
  inked('M9.2 17.2V6.9l11-2.7v10.6', fill, 2.6) +
  `<g fill="${fill}" stroke="${INK}" stroke-width="1.8"><ellipse cx="6.7" cy="17.4" rx="3" ry="2.4" transform="rotate(-20 6.7 17.4)"/><ellipse cx="17.5" cy="14.9" rx="3" ry="2.4" transform="rotate(-20 17.5 14.9)"/></g>`;

const SHAPES: Record<UiIcon, (fill: string) => string> = {
  pause: (f) =>
    `<g fill="${f}" stroke="${INK}" stroke-width="1.8" stroke-linejoin="round"><rect x="5.2" y="4.2" width="5" height="15.6" rx="1.8"/><rect x="13.8" y="4.2" width="5" height="15.6" rx="1.8"/></g>`,
  play: (f) =>
    `<path d="M7.6 4.6v14.8c0 1 1.1 1.6 1.9 1l11-7.4c.7-.5.7-1.5 0-2L9.5 3.6c-.8-.6-1.9 0-1.9 1z" fill="${f}" stroke="${INK}" stroke-width="1.8" stroke-linejoin="round"/>`,
  soundOn: (f) => speaker(f) + inked('M16.4 9.3c1.3 1.6 1.3 3.8 0 5.4M19.2 6.6c2.6 3.1 2.6 7.7 0 10.8', f, 2.2),
  soundOff: (f) => speaker(f) + inked('M16.4 9.4l5 5.2M21.4 9.4l-5 5.2', f, 2.2),
  musicOn: (f) => note(f),
  musicOff: (f) => note(f) + inked('M3.4 3.4l17.2 17.2', f, 2.2),
};

/** The icon as SVG markup, in its own colour or `fill` (white on a coloured button). Decorative: aria-hidden. */
export function uiIcon(name: UiIcon, fill = ICON_COLOR[name]): string {
  return `<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${SHAPES[name](fill)}</svg>`;
}
