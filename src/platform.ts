// The game portal's SDK, behind one wrapper. `npm run build` makes the CrazyGames build (CrazyGames HTML5 SDK v3)
// and `npm run build:poki` the Poki build (Poki SDK v2); the build mode picks the SDK script in index.html too.
// Either way the wrapper does nothing when the SDK is missing (blocked script, offline, ad blocker) or disabled,
// so the game always stays playable.
// Docs: https://docs.crazygames.com/sdk/intro/ and https://developers.poki.com/guide/sdk-html5

interface CrazySettings {
  muteAudio: boolean;
}

interface CrazySdk {
  init(): Promise<void>;
  environment: 'local' | 'crazygames' | 'disabled';
  game: {
    loadingStart(): void;
    loadingStop(): void;
    gameplayStart(): void;
    gameplayStop(): void;
    happytime(): void;
    settings: CrazySettings;
    addSettingsChangeListener(listener: (settings: CrazySettings) => void): void;
  };
  ad: {
    requestAd(type: 'midgame' | 'rewarded', callbacks: { adStarted?(): void; adFinished?(): void; adError?(error: unknown): void }): void;
  };
  data: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
  user?: {
    getUser(): Promise<{ username: string } | null>;
    systemInfo?: { device?: { type?: 'desktop' | 'tablet' | 'mobile' } };
  };
}

interface PokiSdk {
  init(): Promise<void>;
  gameLoadingFinished(): void;
  gameplayStart(): void;
  gameplayStop(): void;
  commercialBreak(onStart?: () => void): Promise<void>;
  /** Resolves true when the player watched to the end and earned the reward. */
  rewardedBreak(options: { size?: 'small' | 'medium' | 'large'; onStart?: () => void }): Promise<boolean>;
  movePill?(topPercent: number, topPx: number): void;
}

declare global {
  interface Window {
    CrazyGames?: { SDK: CrazySdk };
    PokiSDK?: PokiSdk;
  }
}

/** Which portal this build is for. */
export const PORTAL: 'crazygames' | 'poki' = import.meta.env.MODE === 'poki' ? 'poki' : 'crazygames';
/** Rewarded ads on CrazyGames: off during Basic Launch (ads are disabled there); set true for a Full Launch. */
const CRAZY_REWARDED = false;

let crazy: CrazySdk | null = null;
let poki: PokiSdk | null = null;
/** Poki's init failed (usually an ad blocker): the game runs on, with no ad breaks. */
let pokiAds = false;

/** What the game says (playing or on a break), what the SDK was last told, and whether an ad is showing. */
let wantPlaying = false;
let playing = false;
let inBreak = false;
/** Poki: gameplay can only start on the player's first input, never on load. */
let interacted = PORTAL !== 'poki';

function safely(what: string, fn: () => void): void {
  try {
    fn();
  } catch (err) {
    console.warn(`${what} SDK call failed`, err);
  }
}

/**
 * Sends gameplayStart / gameplayStop when the state really changes: never the same event twice in a row, nothing
 * during an ad, and (on Poki) no start before the player's first input.
 */
function sync(): void {
  const next = wantPlaying && interacted && !inBreak;
  if (next === playing) return;
  playing = next;
  syncCrazy();
  if (poki) safely('Poki', () => (next ? poki!.gameplayStart() : poki!.gameplayStop()));
}

/**
 * CrazyGames throttles gameplayStart/Stop to one call a second (anything faster logs an SDK error). A change within
 * that second waits for it to pass and then sends only where things ended up, so a popup opened and closed in a
 * moment sends nothing at all.
 */
const CRAZY_GAP = 1100;
let crazyPlaying = false;
let crazyLastAt = 0;
let crazyTimer = 0;
function syncCrazy(): void {
  if (!crazy) return;
  const wait = crazyLastAt + CRAZY_GAP - Date.now();
  if (wait > 0) {
    clearTimeout(crazyTimer);
    crazyTimer = window.setTimeout(syncCrazy, wait);
    return;
  }
  if (playing === crazyPlaying) return;
  crazyPlaying = playing;
  crazyLastAt = Date.now();
  const start = playing;
  safely('CrazyGames', () => (start ? crazy!.game.gameplayStart() : crazy!.game.gameplayStop()));
}

/** Whether the device has a connection. Without one there are no ads, and the game plays on as normal. */
function online(): boolean {
  return navigator.onLine !== false;
}

/**
 * How long an ad gets to start before the game gives up on it and carries on (a stalled request, no fill). Losing
 * the connection while waiting gives up at once.
 */
const AD_START_WAIT = 12_000;
/** And how long a started ad can run at most before the game carries on anyway. */
const AD_MAX = 120_000;

/**
 * Runs an ad call so it can never leave the game stuck: if no ad has started after AD_START_WAIT (or one runs past
 * AD_MAX), it resolves with `fallback` and the game goes on. `onAdStart` still runs when an ad starts.
 */
function guardAd<T>(call: (onStart: () => void) => Promise<T>, onAdStart: () => void, fallback: T): Promise<T> {
  return new Promise<T>((resolve) => {
    let done = false;
    let adOn = false;
    const dropped = () => {
      if (!adOn) finish(fallback);
    };
    const finish = (value: T) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      window.removeEventListener('offline', dropped);
      resolve(value);
    };
    window.addEventListener('offline', dropped);
    let timer = setTimeout(() => finish(fallback), AD_START_WAIT);
    const started = () => {
      if (done) return;
      adOn = true;
      clearTimeout(timer);
      timer = setTimeout(() => finish(fallback), AD_MAX);
      onAdStart();
    };
    call(started).then(finish, (err) => {
      console.warn('Ad failed', err);
      finish(fallback);
    });
  });
}

/**
 * The portal's SDK script loads without holding up the page (async), so a slow or missing connection can't stall
 * it: this waits for it to arrive, at most `ms`.
 */
function sdkLoaded(ready: () => boolean, ms: number): Promise<void> {
  if (ready()) return Promise.resolve();
  const script = document.querySelector<HTMLScriptElement>('script[data-portal-sdk]');
  if (!script || !online()) return Promise.resolve();
  return new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, ms);
    const done = () => {
      clearTimeout(timer);
      resolve();
    };
    script.addEventListener('load', done, { once: true });
    script.addEventListener('error', done, { once: true });
  });
}

/** Waits for a promise, but never longer than `ms`. */
function capped<T>(promise: Promise<T>, ms: number): Promise<T> {
  return Promise.race([promise, new Promise<T>((_, reject) => setTimeout(() => reject(new Error('timed out')), ms))]);
}

export const platform = {
  /** Waits for the SDK, but never more than 4 seconds, so a slow or blocked script can't stall the game. */
  async init(): Promise<void> {
    if (PORTAL === 'poki') {
      await sdkLoaded(() => !!window.PokiSDK, 4000);
      const candidate = window.PokiSDK;
      if (!candidate) return;
      poki = candidate;
      try {
        await capped(candidate.init(), 4000);
        pokiAds = true;
      } catch (err) {
        // Poki's advice: load the game anyway.
        console.warn('Poki SDK init failed', err);
      }
      const first = () => {
        interacted = true;
        sync();
        for (const type of ['pointerdown', 'keydown', 'touchstart'] as const) window.removeEventListener(type, first, true);
      };
      for (const type of ['pointerdown', 'keydown', 'touchstart'] as const) window.addEventListener(type, first, true);
      return;
    }
    await sdkLoaded(() => !!window.CrazyGames?.SDK, 4000);
    const candidate = window.CrazyGames?.SDK;
    if (!candidate) return;
    try {
      await capped(candidate.init(), 4000);
    } catch (err) {
      console.warn('CrazyGames SDK unavailable', err);
      return;
    }
    if (candidate.environment !== 'disabled') crazy = candidate;
  },

  /** CrazyGames' cross-device save (localStorage for guests). Null elsewhere: the game uses localStorage. */
  get storage(): Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null {
    return crazy ? crazy.data : null;
  },

  loadingStart(): void {
    if (crazy) safely('CrazyGames', () => crazy!.game.loadingStart());
  },

  /** Loading is done (CrazyGames' loadingStop, Poki's gameLoadingFinished). */
  loadingStop(): void {
    if (crazy) safely('CrazyGames', () => crazy!.game.loadingStop());
    if (poki) safely('Poki', () => poki!.gameLoadingFinished());
  },

  /**
   * Whether the player is in play or on a break (menu, pause, shop, popup, the end of a flight). Safe to call every
   * frame: only changes are sent.
   */
  setPlaying(on: boolean): void {
    wantPlaying = on;
    sync();
  },

  /**
   * A natural break heading back into play (the end of a flight, leaving the pause screen): on Poki an ad may show
   * here. Gameplay stops first; `onAdStart` runs if an ad really starts (mute everything then). Resolves when play can
   * go on; the game's next setPlaying(true) is the gameplayStart that follows. Elsewhere it resolves at once.
   */
  async commercialBreak(onAdStart: () => void): Promise<void> {
    // No connection, no ad: straight back into play.
    if (!poki || !pokiAds || !online()) return;
    const sdk = poki;
    wantPlaying = false;
    sync();
    inBreak = true;
    try {
      await guardAd((started) => sdk.commercialBreak(started), onAdStart, undefined);
    } finally {
      inBreak = false;
    }
  },

  /**
   * Whether a rewarded ad can be asked for at all (an SDK is up; in development, a stand-in ad always works).
   * CrazyGames: off. Its Basic Launch has ads disabled, so "Watch" buttons would do nothing; with this false every
   * ad button, booster and offer steps aside and free claims keep working. Turn it on for a Full Launch.
   */
  get rewardedAvailable(): boolean {
    if (PORTAL === 'crazygames' && !CRAZY_REWARDED) return false;
    if (import.meta.env.DEV && !poki && !crazy) return true;
    return online() && ((poki !== null && pokiAds) || crazy !== null);
  },

  /**
   * A rewarded ad, only ever on the player's request: gameplay stops, `onAdStart` runs if an ad really starts (mute
   * everything then), and it resolves true only if the ad was watched to the end, when the reward is due. With no
   * SDK (an ad blocker) it resolves false at once and nothing is given. Poki sizes the ad by how big the reward is.
   */
  async rewardedBreak(size: 'small' | 'medium' | 'large', onAdStart: () => void): Promise<boolean> {
    wantPlaying = false;
    sync();
    inBreak = true;
    try {
      if (!online()) return false;
      if (poki && pokiAds) {
        const sdk = poki;
        return await guardAd((started) => sdk.rewardedBreak({ size, onStart: started }), onAdStart, false);
      }
      if (crazy) {
        const sdk = crazy;
        return await guardAd(
          (started) =>
            new Promise<boolean>((resolve) =>
              sdk.ad.requestAd('rewarded', {
                adStarted: started,
                adFinished: () => resolve(true),
                adError: (error) => {
                  console.warn('CrazyGames rewarded ad failed', error);
                  resolve(false);
                },
              }),
            ),
          onAdStart,
          false,
        );
      }
      if (import.meta.env.DEV) {
        // No SDK in development (a plain `npm run dev` page): a short stand-in ad that always pays.
        onAdStart();
        await new Promise((r) => setTimeout(r, 800));
        return true;
      }
      return false;
    } catch (err) {
      console.warn('Rewarded ad failed', err);
      return false;
    } finally {
      inBreak = false;
    }
  },

  /** A celebration moment; CrazyGames asks for it to be rare. */
  happytime(): void {
    if (crazy) safely('CrazyGames', () => crazy!.game.happytime());
  },

  /**
   * Whether this is a phone or tablet (tablets get the touch controls too). CrazyGames asks games to use its system
   * info for this rather than touch detection; elsewhere a coarse pointer (a finger) stands in.
   */
  get isMobile(): boolean {
    // Dev only: ?phone forces the phone path (layout, lighter drawing) for testing on a desktop.
    if (import.meta.env.DEV && new URLSearchParams(location.search).has('phone')) return true;
    const type = crazy?.user?.systemInfo?.device?.type;
    if (type) return type !== 'desktop';
    return matchMedia('(pointer: coarse)').matches;
  },

  /** The signed-in CrazyGames username, or null for guests and elsewhere. */
  async username(): Promise<string | null> {
    if (!crazy?.user) return null;
    try {
      return (await crazy.user.getUser())?.username || null;
    } catch {
      return null;
    }
  },

  /** CrazyGames' mute setting, which overrides the game's own. */
  get muted(): boolean {
    return crazy?.game.settings.muteAudio ?? false;
  },

  onSettingsChange(listener: () => void): void {
    if (crazy) safely('CrazyGames', () => crazy!.game.addSettingsChangeListener(listener));
  },

  /** Poki's pill on phones: moves it down the game area (topPercent 0-50, then topPx). */
  movePill(topPercent: number, topPx: number): void {
    if (poki?.movePill) safely('Poki', () => poki!.movePill!(topPercent, topPx));
  },
};
