// The fonts ship with the game (no requests to Google): only the Latin files load, as text needs them.
import '@fontsource/fredoka/latin-500.css';
import '@fontsource/fredoka/latin-600.css';
import '@fontsource/fredoka/latin-700.css';
import '@fontsource/lilita-one/latin-400.css';
import './style.css';
import './perf';
import { Game } from './game';
import { watchArtTokens } from './art';
import { platform } from './platform';
import { useStorage } from './store';

const loader = document.getElementById('loader');
const fill = loader?.querySelector<HTMLElement>('.fill');
const status = loader?.querySelector<HTMLElement>('.status');

/** Moves the loading bar on to `pct` and says what's happening. */
function step(pct: number, text: string): void {
  if (fill) {
    // The last step jumps straight to full: the game starts right after and would freeze the bar mid-slide.
    if (pct === 100) fill.style.transition = 'none';
    fill.style.width = `${pct}%`;
  }
  loader?.setAttribute('aria-valuenow', String(pct));
  platform.loadingProgress(pct);
  if (status) status.textContent = text;
}

/**
 * Lets the browser paint the loading screen before the next heavy step. Background tabs get no animation
 * frames, so a short timer stands in and loading carries on there too.
 */
const paint = () =>
  new Promise<void>((r) => {
    const go = () => setTimeout(r, 0);
    requestAnimationFrame(go);
    setTimeout(go, 120);
  }).then(() => undefined);

/** Waits for the game's fonts, but never long: the fallback fonts are fine. */
function fonts(): Promise<unknown> {
  return Promise.race([document.fonts?.ready ?? Promise.resolve(), new Promise((r) => setTimeout(r, 2500))]);
}

/** Fades the loading screen away and removes it. */
function hideLoader(): void {
  if (!loader) return;
  clearInterval((window as unknown as { __loaderTips?: number }).__loaderTips);
  loader.classList.add('done');
  setTimeout(() => loader.remove(), 600);
}

async function boot(): Promise<void> {
  step(15, 'Waking up the cannon…');
  await platform.init();
  platform.loadingStart();
  if (platform.storage) useStorage(platform.storage);
  step(30, 'Fetching fonts…');
  await fonts();
  step(45, 'Building the town…');
  await paint();
  const canvas = document.getElementById('game') as HTMLCanvasElement;
  // Text anywhere on the page can carry {coin}-style icon tokens; they're drawn as the game's own icons.
  watchArtTokens();
  // iOS Safari: no pinch zoom and no double-tap zoom either (it ignores user-scalable=no in the page's viewport).
  for (const type of ['gesturestart', 'gesturechange', 'dblclick'])
    document.addEventListener(type, (e) => e.preventDefault(), { passive: false });
  const game = new Game(canvas);
  step(75, 'Painting the sky…');
  await paint();
  await game.warmUp();
  step(100, 'Ready!');
  platform.loadingStop();
  game.start();
  if (import.meta.env.DEV) (window as unknown as { game: Game }).game = game;
  // Two frames so the first picture is on screen before the loading screen fades.
  void paint().then(paint).then(() => setTimeout(hideLoader, 250));
}

boot().catch((err) => {
  console.error(err);
  loader?.classList.add('failed');
  step(0, 'The game couldn\u2019t start. Check your connection and try again.');
});
