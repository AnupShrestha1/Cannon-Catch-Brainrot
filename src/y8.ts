// Y8's SDK (https://docs.y8.com), used only by the Y8 build (`npm run build:y8`): sign-in, a cloud copy of the save
// for signed-in players, ads, and Y8's rule that a game stops and goes silent whenever it loses focus.

interface Y8User {
  nickname?: string;
}

interface Y8AdOptions {
  type: 'start' | 'pause' | 'next' | 'browse' | 'reward';
  name: string;
  beforeAd?(): void;
  afterAd?(): void;
  beforeReward?(showAd: () => void): void;
  adViewed?(): void;
  adDismissed?(): void;
  adBreakDone?(info?: { breakStatus?: string }): void;
}

interface Y8Sdk {
  init(app: { appId: string; autoLogin: boolean }, ads?: { gameId: string; preloadAdBreaks: 'on' | 'auto'; sound: 'on' | 'off' }): Promise<void>;
  onAuth(listener: (user: Y8User | null, error: unknown) => void): void;
  login(): unknown;
  getUser(): Y8User | null;
  showAd(options: Y8AdOptions): Promise<unknown>;
  saveData(options: { key: string; value: string }): Promise<unknown>;
  loadData(options: { key: string }): Promise<string | null>;
}

declare global {
  interface Window {
    y8?: { sdk(): Y8Sdk };
  }
}

/** From the game's SDK Initialization tab in Y8's developer portal (.env.y8). */
const APP_ID: string = import.meta.env.VITE_Y8_APP_ID ?? '';
const GAME_ID: string = import.meta.env.VITE_Y8_GAME_ID ?? '';

/** The save's key (store.ts). */
const KEY = 'ccb-slice-v1';
/** Y8 takes one write per key every 5 seconds and asks games to save sparingly. */
const SAVE_GAP = 20_000;
/** Y8's limit on one stored value. */
const SAVE_MAX = 30 * 1024;

type SignIn = 'ok' | 'adopted' | 'failed';

export class Y8 {
  /** The game isn't in front (another tab or window, a click outside it), or an ad is on screen. */
  private away = false;
  private adOn = false;
  private user: Y8User | null = null;
  /** Ends the sign-in the player asked for, while one is open. */
  private signingIn: ((result: SignIn) => void) | null = null;
  /** The account's save is being adopted and the page reloads: nothing may write the old one over it. */
  private locked = false;
  /** The account's copy has been compared with this device's, so it's safe to write to. */
  private synced = false;
  private dirty = false;
  private lastWrite = 0;
  private timer = 0;

  private constructor(
    /** Null when the SDK is blocked or there's no App ID: the game still plays, saved on this device. */
    private sdk: Y8Sdk | null,
    private progressOf: (json: string | undefined) => number,
    private changed: () => void,
  ) {
    this.watchFocus();
  }

  static async start(ready: () => Promise<void>, progressOf: (json: string | undefined) => number, changed: () => void): Promise<Y8> {
    let sdk: Y8Sdk | null = null;
    if (APP_ID) {
      await ready();
      try {
        sdk = window.y8?.sdk() ?? null;
      } catch (err) {
        console.warn('Y8 SDK unavailable', err);
      }
    }
    const y8 = new Y8(sdk, progressOf, changed);
    await y8.connect();
    return y8;
  }

  /** Starts the SDK and gives Y8's automatic sign-in a moment, so a signed-in player's save is there from the start. */
  private connect(): Promise<void> {
    const sdk = this.sdk;
    if (!sdk) return Promise.resolve();
    return new Promise<void>((resolve) => {
      let starting = true;
      const started = () => {
        starting = false;
        resolve();
      };
      setTimeout(started, 3000);
      const onUser = async (user: Y8User | null, error: unknown) => {
        if (error) console.warn('Y8 sign-in failed', error);
        this.user = error ? null : user;
        this.synced = false;
        if (!this.user) {
          this.signingIn?.('failed');
          started();
          return;
        }
        const adopted = await this.resync();
        if (this.signingIn) this.signingIn(adopted ? 'adopted' : 'ok');
        // Signed in after the game had already started: reload to play the account's save.
        else if (adopted && !starting) location.reload();
        else this.locked = false;
        started();
      };
      try {
        void Promise.resolve(
          sdk.init({ appId: APP_ID, autoLogin: true }, GAME_ID ? { gameId: GAME_ID, preloadAdBreaks: 'on', sound: 'on' } : undefined),
        ).catch((err) => {
          console.warn('Y8 SDK init failed', err);
          started();
        });
        sdk.onAuth((user, error) => void onUser(user, error));
      } catch (err) {
        console.warn('Y8 SDK init failed', err);
        this.sdk = null;
        started();
      }
    });
  }

  // ---------------------------------------------------------------- focus

  private watchFocus(): void {
    const set = (away: boolean) => {
      if (this.away === away) return;
      this.away = away;
      this.changed();
    };
    const back = () => {
      if (!document.hidden) set(false);
    };
    document.addEventListener('visibilitychange', () => (document.hidden ? set(true) : document.hasFocus() && back()));
    // Focus moving into a frame inside the game (an ad, a sign-in panel) isn't leaving it.
    window.addEventListener('blur', () => setTimeout(() => !document.hasFocus() && set(true), 0));
    window.addEventListener('focus', back);
    // Whatever took the focus, a press in the game brings it back to life.
    window.addEventListener('pointerdown', back, true);
    window.addEventListener('keydown', back, true);
  }

  get paused(): boolean {
    return this.away || this.adOn;
  }

  // ---------------------------------------------------------------- ads

  get adsAvailable(): boolean {
    return this.sdk !== null && GAME_ID !== '';
  }

  /**
   * One ad break. Resolves true only for a rewarded ad watched to the end. `started` runs only if an ad really
   * shows. An ad that turns up after the caller gave up waiting still stops the game, through `paused`.
   */
  showAd(type: 'next' | 'reward', name: string, started: () => void): Promise<boolean> {
    const sdk = this.sdk;
    if (!sdk) return Promise.resolve(false);
    return new Promise<boolean>((resolve, reject) => {
      let earned = false;
      const showing = (on: boolean) => {
        if (this.adOn === on) return;
        this.adOn = on;
        this.changed();
      };
      const done = () => {
        showing(false);
        resolve(earned);
      };
      sdk
        .showAd({
          type,
          name,
          beforeAd: () => {
            showing(true);
            started();
          },
          afterAd: () => showing(false),
          beforeReward: (show) => show(),
          adViewed: () => (earned = true),
          adDismissed: () => (earned = false),
          adBreakDone: done,
        })
        .catch((err) => {
          showing(false);
          reject(err);
        });
    });
  }

  // ---------------------------------------------------------------- account

  get canSignIn(): boolean {
    return this.sdk !== null && !this.user;
  }

  get username(): string | null {
    return this.user?.nickname || null;
  }

  /** Opens Y8's sign-in window. It must be called straight from the press, or the browser blocks the window. */
  signIn(): Promise<SignIn> {
    const sdk = this.sdk;
    if (!sdk) return Promise.resolve('failed');
    return new Promise<SignIn>((resolve) => {
      const finish = (result: SignIn) => {
        if (this.signingIn !== finish) return;
        clearTimeout(timer);
        this.signingIn = null;
        resolve(result);
      };
      const timer = setTimeout(() => finish('failed'), 180_000);
      this.signingIn = finish;
      try {
        void Promise.resolve(sdk.login()).catch((err) => {
          console.warn('Y8 sign-in failed', err);
          finish('failed');
        });
      } catch (err) {
        console.warn('Y8 sign-in failed', err);
        finish('failed');
      }
    });
  }

  // ---------------------------------------------------------------- save

  /** The game's save: always on this device, with a copy in the account while signed in. */
  readonly storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> = {
    getItem: (key) => localStorage.getItem(key),
    setItem: (key, value) => {
      if (this.locked) return;
      localStorage.setItem(key, value);
      this.dirty = true;
      this.later();
    },
    removeItem: (key) => {
      if (!this.locked) localStorage.removeItem(key);
    },
  };

  private later(): void {
    if (this.timer || !this.user || !this.synced) return;
    this.timer = window.setTimeout(() => {
      this.timer = 0;
      this.flush();
    }, Math.max(0, this.lastWrite + SAVE_GAP - Date.now()));
  }

  private flush(): void {
    const value = localStorage.getItem(KEY);
    if (!this.sdk || !this.user || !this.synced || !this.dirty || this.locked || !value) return;
    if (new Blob([value]).size > SAVE_MAX) {
      console.warn('Save too big for Y8 cloud storage: kept on this device only');
      return;
    }
    this.dirty = false;
    this.lastWrite = Date.now();
    this.sdk.saveData({ key: KEY, value }).catch((err) => {
      console.warn('Y8 cloud save failed', err);
      this.dirty = true;
      this.later();
    });
  }

  /** Signed in: keep whichever save is further along. True if the account's was, and now stands on this device. */
  private async resync(): Promise<boolean> {
    const sdk = this.sdk!;
    try {
      const theirs = await sdk.loadData({ key: KEY });
      if (theirs && this.progressOf(theirs) > this.progressOf(localStorage.getItem(KEY) ?? undefined)) {
        localStorage.setItem(KEY, theirs);
        this.synced = true;
        this.locked = true;
        return true;
      }
    } catch (err) {
      // Unknown what the account holds: don't write over it this session.
      console.warn('Y8 cloud save unavailable', err);
      return false;
    }
    this.synced = true;
    this.dirty = true;
    this.later();
    return false;
  }
}
