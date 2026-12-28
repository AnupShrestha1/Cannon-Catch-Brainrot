// The game portal's SDK, behind one wrapper. `npm run build` makes the CrazyGames build (CrazyGames HTML5 SDK v3),
// `npm run build:poki` the Poki build (Poki SDK v2) and `npm run build:playgama` the Playgama build (Playgama Bridge,
// which also carries the game on to Playgama's partner sites), and `npm run build:y8` the Y8 build (y8.ts); the build mode picks the SDK script in index.html too.
// Either way the wrapper does nothing when the SDK is missing (blocked script, offline, ad blocker) or disabled,
// so the game always stays playable.
// Docs: https://docs.crazygames.com/sdk/intro/, https://developers.poki.com/guide/sdk-html5 and
// https://wiki.playgama.com/playgama/sdk/getting-started

import { Y8 } from './y8';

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

type BridgeEvent = 'audio_state_changed' | 'pause_state_changed' | 'rewarded_state_changed' | 'interstitial_state_changed';

interface BridgeSdk {
  initialize(): Promise<void>;
  setGameLoadingProgress?(percent: number): void;
  platform: {
    id: string;
    sendMessage(message: string): void;
    isAudioEnabled: boolean;
    on(event: BridgeEvent, listener: (value: boolean) => void): void;
  };
  device: { type: 'mobile' | 'tablet' | 'desktop' | 'tv' };
  advertisement: {
    isRewardedSupported: boolean;
    showRewarded(placement?: string): void;
    isInterstitialSupported: boolean;
    showInterstitial(placement?: string): void;
    on(event: BridgeEvent, listener: (state: 'loading' | 'opened' | 'rewarded' | 'closed' | 'failed') => void): void;
    off?(event: BridgeEvent, listener: (state: string) => void): void;
  };
  player?: {
    isAuthorizationSupported: boolean;
    isAuthorized: boolean;
    authorize(options?: object): Promise<void>;
  };
  storage: {
    get(keys: string[]): Promise<(string | object | null)[]>;
    set(keys: string[], values: string[]): Promise<void>;
    delete(keys: string[]): Promise<void>;
  };
}

declare global {
  interface Window {
    CrazyGames?: { SDK: CrazySdk };
    PokiSDK?: PokiSdk;
    bridge?: BridgeSdk;
  }
}

/** Which portal this build is for. */
export const PORTAL: 'crazygames' | 'poki' | 'playgama' | 'y8' =
  import.meta.env.MODE === 'poki'
    ? 'poki'
    : import.meta.env.MODE === 'playgama'
      ? 'playgama'
      : import.meta.env.MODE === 'y8'
        ? 'y8'
        : 'crazygames';
/**
 * The settings key. Playgama doesn't allow Esc (browsers keep it for leaving full screen), so there it's P; the
 * other portals use Esc.
 */
export const SETTINGS_KEY = PORTAL === 'playgama' ? { code: 'KeyP', label: 'P' } : { code: 'Escape', label: 'Esc' };
/** Rewarded ads on CrazyGames: off during Basic Launch (ads are disabled there); set true for a Full Launch. */
const CRAZY_REWARDED = false;

let crazy: CrazySdk | null = null;
let poki: PokiSdk | null = null;
/** Poki's init failed (usually an ad blocker): the game runs on, with no ad breaks. */
let pokiAds = false;
let bridge: BridgeSdk | null = null;
let y8: Y8 | null = null;
/** Playgama: the platform's sound switch, and whether it has paused the game (an ad, the tab in the background). */
let bridgeAudio = true;
let bridgePaused = false;
const bridgeListeners: (() => void)[] = [];
const bridgeChanged = (): void => bridgeListeners.forEach((f) => safely('Playgama', f));

/**
 * An ad is over: end the pause Bridge put on for it. Bridge pauses the game while an ad shows, but doesn't always say
 * so again when it closes (players saw the game frozen after an ad until their next tap or click), so a closed ad ends
 * the pause itself, unless the page is hidden (then the platform's pause is real and ends when it's back).
 */
let adEndedAt = -Infinity;

function endAdPause(): void {
  adEndedAt = performance.now();
  if (!bridgePaused || document.visibilityState !== 'visible') return;
  bridgePaused = false;
  bridgeChanged();
}
/** Playgama: the save, read once at start; writes go back through Bridge (its own cloud or local save). */
let bridgeStore: BridgeStore | null = null;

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
/** Y8's interstitials follow a press on LAUNCH, so the player waits only this long for one. */
const Y8_AD_WAIT = 4_000;
/** And how long a started ad can run at most before the game carries on anyway. */
const AD_MAX = 120_000;

/**
 * Runs an ad call so it can never leave the game stuck: if no ad has started after AD_START_WAIT (or one runs past
 * AD_MAX), it resolves with `fallback` and the game goes on. `onAdStart` still runs when an ad starts.
 */
function guardAd<T>(call: (onStart: () => void) => Promise<T>, onAdStart: () => void, fallback: T, wait = AD_START_WAIT): Promise<T> {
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
    let timer = setTimeout(() => finish(fallback), wait);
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

/**
 * Playgama's storage as the game's synchronous save: everything is read once at start (as Playgama asks), reads
 * come from that copy, and writes go back to Bridge, at most every 20 seconds (the game saves often), with the
 * last one sent straight away when the page is hidden or closed.
 */
type BridgeStore = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> & {
  /** After signing in: reads the account's save and returns true if it's further along than this one (adopted). */
  resync(): Promise<boolean>;
};

/** How far along a save is, for choosing between the device's and the account's. */
function progressOf(json: string | undefined): number {
  try {
    const s = JSON.parse(json ?? '');
    return (Number(s.rebirths) || 0) * 1e6 + (Number(s.flightNo) || 0);
  } catch {
    return -1;
  }
}

async function bridgeStorage(sdk: BridgeSdk): Promise<BridgeStore> {
  const values = new Map<string, string>();
  // The save's key (store.ts).
  const KEYS = ['ccb-slice-v1'];
  /** Set once the account's save is adopted: the page reloads, and nothing may write the old one over it. */
  let locked = false;
  const read = async () => {
    const got = await capped(sdk.storage.get(KEYS), 5000);
    const out = new Map<string, string>();
    KEYS.forEach((key, i) => {
      const v = got[i];
      if (v !== null && v !== undefined) out.set(key, typeof v === 'string' ? v : JSON.stringify(v));
    });
    return out;
  };
  try {
    for (const [k, v] of await read()) values.set(k, v);
  } catch (err) {
    console.warn('Playgama storage unavailable', err);
  }
  // Playgama counts storage written too often against a game: at most every 20 seconds while playing.
  const SAVE_GAP = 20_000;
  const dirty = new Set<string>();
  let lastWrite = 0;
  let timer = 0;
  const flush = () => {
    clearTimeout(timer);
    timer = 0;
    if (!dirty.size) return;
    const keys = [...dirty];
    dirty.clear();
    lastWrite = Date.now();
    const set = keys.filter((k) => values.has(k));
    const gone = keys.filter((k) => !values.has(k));
    if (set.length) sdk.storage.set(set, set.map((k) => values.get(k)!)).catch((err) => console.warn('Playgama save failed', err));
    if (gone.length) sdk.storage.delete(gone).catch((err) => console.warn('Playgama delete failed', err));
  };
  const later = () => {
    if (timer) return;
    timer = window.setTimeout(flush, Math.max(0, lastWrite + SAVE_GAP - Date.now()));
  };
  window.addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flush();
  });
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      if (locked || values.get(key) === value) return;
      values.set(key, value);
      dirty.add(key);
      later();
    },
    removeItem: (key) => {
      if (locked) return;
      values.delete(key);
      dirty.add(key);
      later();
    },
    // Signing in can switch Bridge to the account's storage: keep whichever save is further along, and write this
    // device's there if it wins (or the account has none).
    async resync() {
      let theirs: Map<string, string>;
      try {
        theirs = await read();
      } catch {
        return false;
      }
      const key = KEYS[0];
      if (progressOf(theirs.get(key)) > progressOf(values.get(key))) {
        values.set(key, theirs.get(key)!);
        locked = true;
        return true;
      }
      for (const k of KEYS) if (values.has(k)) dirty.add(k);
      flush();
      return false;
    },
  };
}

/** Waits for a promise, but never longer than `ms`. */
function capped<T>(promise: Promise<T>, ms: number): Promise<T> {
  return Promise.race([promise, new Promise<T>((_, reject) => setTimeout(() => reject(new Error('timed out')), ms))]);
}

export const platform = {
  /** Waits for the SDK, but never more than 4 seconds, so a slow or blocked script can't stall the game. */
  async init(): Promise<void> {
    if (PORTAL === 'y8') {
      y8 = await Y8.start(() => sdkLoaded(() => !!window.y8, 4000), progressOf, bridgeChanged);
      return;
    }
    if (PORTAL === 'playgama') {
      // Bridge is loaded first and synchronously (Playgama's rule), so it's there unless it was blocked.
      const candidate = window.bridge;
      if (!candidate) return;
      try {
        await capped(candidate.initialize(), 6000);
      } catch (err) {
        console.warn('Playgama Bridge init failed', err);
        return;
      }
      bridge = candidate;
      bridgeAudio = candidate.platform.isAudioEnabled !== false;
      safely('Playgama', () => {
        candidate.platform.on('audio_state_changed', (on) => {
          bridgeAudio = on;
          bridgeChanged();
        });
        candidate.platform.on('pause_state_changed', (paused) => {
          // A pause that arrives just after an ad closed is that ad's, arriving late: ignore it while the page shows.
          if (paused && !inBreak && performance.now() - adEndedAt < 2000 && document.visibilityState === 'visible') return;
          bridgePaused = paused;
          bridgeChanged();
        });
      });
      bridgeStore = await bridgeStorage(candidate);
      return;
    }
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
    return crazy ? crazy.data : (y8?.storage ?? bridgeStore);
  },

  loadingStart(): void {
    if (crazy) safely('CrazyGames', () => crazy!.game.loadingStart());
  },

  /** Loading is done (CrazyGames' loadingStop, Poki's gameLoadingFinished). */
  loadingStop(): void {
    if (crazy) safely('CrazyGames', () => crazy!.game.loadingStop());
    if (poki) safely('Poki', () => poki!.gameLoadingFinished());
    if (bridge) safely('Playgama', () => bridge!.platform.sendMessage('game_ready'));
  },

  /** Loading progress (0-100) for platforms that show their own loading bar (Playgama). */
  loadingProgress(percent: number): void {
    if (bridge?.setGameLoadingProgress) safely('Playgama', () => bridge!.setGameLoadingProgress!(percent));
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
    if (!online()) return;
    if (y8) {
      const sdk = y8;
      if (!sdk.adsAvailable) return;
      wantPlaying = false;
      sync();
      inBreak = true;
      try {
        await guardAd((started) => sdk.showAd('next', 'next-flight', started), onAdStart, false, Y8_AD_WAIT);
      } finally {
        inBreak = false;
      }
      return;
    }
    if (bridge) {
      const sdk = bridge;
      if (!sdk.advertisement.isInterstitialSupported) return;
      wantPlaying = false;
      sync();
      inBreak = true;
      try {
        // Bridge decides whether an ad is due (its own minimum gap between ads, which Playgama says not to add to):
        // one that isn't due reports 'failed' straight away and play goes on.
        await guardAd(
          (started) =>
            new Promise<void>((resolve) => {
              let over = false;
              const onState = (state: string) => {
                if (over) return;
                if (state === 'opened') started();
                else if (state === 'closed' || state === 'failed') {
                  over = true;
                  sdk.advertisement.off?.('interstitial_state_changed', onState);
                  resolve();
                }
              };
              sdk.advertisement.on('interstitial_state_changed', onState);
              sdk.advertisement.showInterstitial();
            }),
          onAdStart,
          undefined,
        );
      } finally {
        inBreak = false;
        endAdPause();
      }
      return;
    }
    if (!poki || !pokiAds) return;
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
    if (y8?.adsAvailable) return online();
    if (import.meta.env.DEV && !poki && !crazy && !bridge) return true;
    if (bridge) return online() && bridge.advertisement.isRewardedSupported;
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
      if (y8?.adsAvailable) {
        const sdk = y8;
        return await guardAd((started) => sdk.showAd('reward', 'reward', started), onAdStart, false);
      }
      if (poki && pokiAds) {
        const sdk = poki;
        return await guardAd((started) => sdk.rewardedBreak({ size, onStart: started }), onAdStart, false);
      }
      if (bridge) {
        const sdk = bridge;
        // Bridge reports the ad through its state: the reward is due only on 'rewarded' (Playgama's rule), and the
        // ad is over on 'closed' or 'failed'.
        return await guardAd(
          (started) =>
            new Promise<boolean>((resolve) => {
              let earned = false;
              let over = false;
              const onState = (state: string) => {
                if (over) return;
                if (state === 'opened') started();
                else if (state === 'rewarded') earned = true;
                else if (state === 'closed' || state === 'failed') {
                  over = true;
                  sdk.advertisement.off?.('rewarded_state_changed', onState);
                  resolve(earned);
                }
              };
              sdk.advertisement.on('rewarded_state_changed', onState);
              sdk.advertisement.showRewarded();
            }),
          onAdStart,
          false,
        );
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
      endAdPause();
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
    const type = crazy?.user?.systemInfo?.device?.type ?? bridge?.device.type;
    if (type) return type !== 'desktop' && type !== 'tv';
    return matchMedia('(pointer: coarse)').matches;
  },

  /** The signed-in CrazyGames or Y8 username, or null for guests and elsewhere. */
  async username(): Promise<string | null> {
    if (y8) return y8.username;
    if (!crazy?.user) return null;
    try {
      return (await crazy.user.getUser())?.username || null;
    } catch {
      return null;
    }
  },

  /**
   * Show the Sign in button: on Playgama whenever the player isn't signed in. It's shown even where Bridge says
   * accounts aren't supported (Playgama's QA tool asks for a visible sign-in); pressing it there says so.
   */
  get canSignIn(): boolean {
    if (y8) return y8.canSignIn;
    const p = bridge?.player;
    return !!p && !p.isAuthorized;
  },

  /**
   * Opens the platform's sign-in (from a button press only). Resolves 'adopted' when the account had a save further
   * along than this device's (the page should reload to use it), 'ok' when signed in, or 'failed'.
   */
  async signIn(): Promise<'ok' | 'adopted' | 'failed' | 'unsupported'> {
    if (y8) return y8.signIn();
    const p = bridge?.player;
    if (!p) return 'failed';
    if (!p.isAuthorizationSupported) return 'unsupported';
    try {
      await p.authorize();
    } catch (err) {
      console.warn('Playgama sign-in cancelled or failed', err);
      return 'failed';
    }
    if (!p.isAuthorized) return 'failed';
    return (await bridgeStore?.resync()) ? 'adopted' : 'ok';
  },

  /** The portal's own sound switch (CrazyGames' mute setting, Playgama's audio state), which overrides the game's. */
  get muted(): boolean {
    if (y8) return y8.paused;
    if (bridge) return !bridgeAudio || bridgePaused;
    return crazy?.game.settings.muteAudio ?? false;
  },

  /** Playgama or Y8 has paused the game (an ad, or the game hidden or out of focus): nothing runs or plays until it resumes. */
  get paused(): boolean {
    return y8 ? y8.paused : bridgePaused;
  },

  /** The portal's sound or pause state changed. */
  onSettingsChange(listener: () => void): void {
    if (crazy) safely('CrazyGames', () => crazy!.game.addSettingsChangeListener(listener));
    if (bridge || y8) bridgeListeners.push(listener);
  },

  /** Poki's pill on phones: moves it down the game area (topPercent 0-50, then topPx). */
  movePill(topPercent: number, topPx: number): void {
    if (poki?.movePill) safely('Poki', () => poki!.movePill!(topPercent, topPx));
  },
};
