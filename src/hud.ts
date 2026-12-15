// HTML overlay on top of the 3D canvas.
import { CHARGE, RARITIES, UPGRADES, ZONES, launchHeight, type Track } from './config';
import { formatCoins, formatRate } from './economy';
import type { HazardMode, Save } from './store';
import { clock, type EventPhase } from './events';
import { avatarIcon, uiIcon, type AvatarLook } from './uiIcons';
import { artSvg } from './art';
import { SETTINGS_KEY } from './platform';

const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

/** Fills `el` with `text`, drawing [E], [Space] and the like as keycaps. */
function withKeys(el: HTMLElement, text: string): void {
  el.replaceChildren(
    ...text.split(/(\[[A-Za-z0-9 ]+\])/).map((part) => {
      const key = /^\[(.+)\]$/.exec(part);
      if (!key) return document.createTextNode(part);
      const k = document.createElement('kbd');
      k.textContent = key[1];
      return k;
    }),
  );
}

export type ShopItem = Track | 'pads' | 'rebirth';

export interface ShopRow {
  id: ShopItem;
  title: string;
  level: string;
  detail: string;
  /** Null when maxed out. */
  cost: number | null;
  affordable: boolean;
  /** Button text instead of the cost, e.g. for rebirth. */
  button?: string;
}

/** A level-up button under a brainrot on display, at a screen position. */
export interface PadButton {
  index: number;
  x: number;
  y: number;
  title: string;
  sub: string;
  /** 'go': ready and affordable; 'poor': ready but short of coins; 'xp': still earning XP. */
  kind: 'go' | 'poor' | 'xp';
  progress: number;
}

/** One card in the flip reveal after a pull or a merge. */
export interface RevealItem {
  name: string;
  rarity: number;
  isNew: boolean;
  /** "On display" or "In backpack". */
  note: string;
  /** e.g. "+8/s". */
  income: string;
}

/** What the tutorial hand does: press and hold, tap, swipe to steer, point at a button, or show walking. */
export type HandMode = 'hold' | 'tap' | 'swipe' | 'point' | 'walk';

export interface TuningHooks {
  changed(): void;
  addCoins(amount: number): void;
  addGems(amount: number): void;
  setSpeed(scale: number): void;
  resetAll(): void;
  startEvent(): void;
}

/** Each zone's colour on the height meter (brighter than the skies themselves, to read on any of them). */
const ZONE_CSS = ['#3fb6ff', '#ff9a3d', '#a66bff', '#4a6bff', '#ff5fc8'];
/** Each zone's name colour on the white card (darker, to read on white). */
const ZONE_INK = ['#1f7fd0', '#c4620f', '#7a4cc9', '#3046c9', '#c2309a'];

export class Hud {
  readonly chuteBtn = byId<HTMLButtonElement>('chuteBtn');
  readonly steerLeft = byId<HTMLButtonElement>('steerLeft');
  readonly steerRight = byId<HTMLButtonElement>('steerRight');
  readonly againBtn = byId<HTMLButtonElement>('againBtn');
  readonly tuneBtn = byId<HTMLButtonElement>('tuneBtn');
  readonly pauseBtn = byId<HTMLButtonElement>('pauseBtn');
  readonly profileBtn = byId<HTMLButtonElement>('profileBtn');
  readonly upgradesBtn = byId<HTMLButtonElement>('upgradesBtn');
  readonly bookBtn = byId<HTMLButtonElement>('bookBtn');
  readonly emoteBtn = byId<HTMLButtonElement>('emoteBtn');
  readonly backpackBtn = byId<HTMLButtonElement>('backpackBtn');
  readonly freeBtn = byId<HTMLButtonElement>('freeBtn');
  readonly heightOffer = byId<HTMLButtonElement>('heightOffer');
  private boostsEl = byId('boosts');
  private boostsKey = '';
  private heightKey = '';
  /** A portrait image for a brainrot, or '' to fall back to the plain rarity swatch. */
  /** Hands over a brainrot's portrait (now if it's drawn already, else a frame or two later). */
  iconFor: (name: string, rarity: number, done: (img: CanvasImageSource | null) => void) => void = (_n, _r, done) => done(null);
  readonly launchBtn = byId<HTMLButtonElement>('launchBtn');
  /** Touch screens: jump at the base (Space on a keyboard). */
  readonly jumpBtn = byId<HTMLButtonElement>('jumpBtn');
  readonly exitBtn = byId<HTMLButtonElement>('exitBtn');
  readonly tunePanel = byId('tune');
  onBuy: (item: ShopItem) => void = () => {};
  onAction: () => void = () => {};
  onPadButton: (index: number) => void = () => {};

  private coins = byId('coins');
  private income = byId('income');
  private gemCount = byId('gemCount');
  private backpackCount = byId('backpackCount');
  private alt = byId('alt');
  private altNum = byId('altNum');
  private zone = byId('zone');
  private altNext = byId('altNext');
  private altFill = this.alt.querySelector<HTMLElement>('.alt-fill')!;
  /** The height readout's last update (real ms), to throttle it. */
  private altAt = 0;
  private stack = byId('stack');
  /** Shields left this flight, under the run's gems. */
  private shieldsEl = (() => {
    const el = document.createElement('div');
    el.id = 'shields';
    el.className = 'pill';
    byId('stack').after(el);
    return el;
  })();
  private shieldsKey = '';
  private promptEl = byId('prompt');
  private toasts = byId('toasts');
  private floats = byId('floats');
  private charge = byId('charge');
  private needle = this.charge.querySelector<HTMLElement>('.needle')!;
  private ground = byId('groundBar');
  private marker = this.ground.querySelector<HTMLElement>('.marker')!;
  private crashZone = this.ground.querySelector<HTMLElement>('.crash')!;
  private perfectZone = this.ground.querySelector<HTMLElement>('.perfect')!;
  private bullZone = this.ground.querySelector<HTMLElement>('.bullseye')!;
  private chip = this.ground.querySelector<HTMLElement>('.chip')!;
  private bullTag = this.ground.querySelector<HTMLElement>('.bull-tag')!;
  private reveal = byId('reveal');
  private revealTitle = byId('revealTitle');
  private cards = byId('cards');
  private summary = byId('summary');
  private shop = byId('shop');
  private shopRows = byId('shopRows');
  private flight = byId('flightNo');
  private stick = byId('stick');
  readonly actionBtn = byId<HTMLButtonElement>('actionBtn');
  private actionKey = '';
  private padLayer = byId('padBtns');
  private coachEl = byId('coach');
  private coachText = this.coachEl.querySelector<HTMLElement>('.coach-text')!;
  private handEl = byId('hand');
  private arrowEl = byId('coachArrow');
  private coachKey = '';
  private feedEl = byId('feed');
  private revealEl = byId('cardReveal');
  private revealHead = byId('revealHead');
  private revealRow = this.revealEl.querySelector<HTMLElement>('.tcards')!;
  private flipAllBtn = byId<HTMLButtonElement>('flipAllBtn');
  private revealDone = byId<HTMLButtonElement>('revealDone');
  /** Space or Enter during a reveal: flip the next card, or continue once all are face up. */
  private revealNext: (() => void) | null = null;
  private padPool = new Map<number, { el: HTMLButtonElement; key: string }>();
  private stickKnob = this.stick.querySelector<HTMLElement>('.knob')!;
  private modal = byId('modal');
  private modalTitle = byId('modalTitle');
  private modalBody = byId('modalBody');
  private modalButtons = byId('modalButtons');
  private last = { alt: -1, zone: '', best: -1, stack: '', prompt: '', coins: '', income: -1, gems: '', pack: -1, shop: '' };

  constructor() {
    for (const id of ['modalBody', 'shopRows', 'cards']) this.dragScroll(byId(id));
    this.dragScroll(this.revealRow);
    window.addEventListener('resize', () => {
      if (this.revealing) this.fitReveal();
    });
    const pauseIcon = this.pauseBtn.querySelector('.ic');
    if (pauseIcon) pauseIcon.innerHTML = uiIcon('settings');
    // PARACHUTE (phones): the game's drawn parachute, with OPEN! flashing under it during the alarm.
    const chuteIcon = this.chuteBtn.querySelector('.chute-ic');
    if (chuteIcon) chuteIcon.innerHTML = artSvg('parachute', 'art chute-art');
    // Phones stack the bottom rows on the dock's real height (it wraps when full) and LAUNCH's width.
    // LAUNCH (at the base) and EXIT (in the cannon) take turns in the bottom-right corner; the dock leaves room
    // for whichever is showing.
    const dock = byId('dock');
    const launchCol = byId('launchCol');
    const exit = byId('exitBtn');
    const measure = () => {
      document.documentElement.style.setProperty('--dock-h', `${dock.offsetHeight}px`);
      document.documentElement.style.setProperty('--launch-w', `${Math.max(launchCol.offsetWidth, exit.offsetWidth)}px`);
    };
    const sizes = new ResizeObserver(measure);
    sizes.observe(dock);
    sizes.observe(launchCol);
    sizes.observe(exit);
    // Modals answer the keyboard and the backdrop too, so there's always a way out. Capture phase and
    // stopImmediatePropagation keep the key from also reaching the game (Space would launch).
    window.addEventListener(
      'keydown',
      (e) => {
        if (this.revealing) {
          if (e.code !== 'Enter' && e.code !== 'Space' && e.code !== 'NumpadEnter') return;
          e.preventDefault();
          e.stopImmediatePropagation();
          if (!e.repeat) this.revealNext?.();
          return;
        }
        if (this.modal.classList.contains('hidden')) return;
        const buttons = this.modalButtons.querySelectorAll('button');
        let pick: HTMLButtonElement | undefined;
        if (e.code === 'Enter' || e.code === 'Space' || e.code === 'NumpadEnter') pick = buttons[0];
        else if (e.code === SETTINGS_KEY.code) pick = buttons[buttons.length - 1];
        else return;
        e.preventDefault();
        e.stopImmediatePropagation();
        if (!e.repeat) pick?.click();
      },
      true,
    );
    this.actionBtn.addEventListener('click', () => {
      this.onAction();
      this.actionBtn.blur();
    });
    this.modal.addEventListener('click', (e) => {
      if (e.target !== this.modal) return;
      const buttons = this.modalButtons.querySelectorAll('button');
      buttons[buttons.length - 1]?.click();
    });
    const place = (el: HTMLElement, [from, to]: readonly [number, number]) => {
      el.style.bottom = `${from * 100}%`;
      el.style.height = `${(to - from) * 100}%`;
    };
    place(this.charge.querySelector<HTMLElement>('.green')!, CHARGE.green);
    place(this.charge.querySelector<HTMLElement>('.perfect')!, CHARGE.perfect);
    byId('shopClose').addEventListener('click', () => this.closeShop());
    this.shop.addEventListener('click', (e) => {
      if (e.target === this.shop) this.closeShop();
    });
    this.shopRows.addEventListener('click', (e) => {
      const button = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-item]');
      if (button && !button.disabled) this.onBuy(button.dataset.item as ShopItem);
    });
  }

  setWallet(coins: number, income: number, gems: number): void {
    const gemText = formatCoins(gems);
    if (gemText !== this.last.gems) {
      this.last.gems = gemText;
      this.gemCount.textContent = gemText;
    }
    const text = formatCoins(coins);
    if (text !== this.last.coins) {
      this.last.coins = text;
      this.coins.textContent = text;
    }
    if (income !== this.last.income) {
      this.last.income = income;
      this.income.textContent = income > 0 ? `+${formatRate(income)}/s` : '';
    }
  }

  /**
   * The height card: the height and the zone on one line, a thin bar filling toward the next zone in the
   * zone's colour, and how far that zone is. Fixed-width digits, updated at most 20 times a second, so it
   * doesn't shimmer at speed. (best is kept in the signature for callers; the card doesn't show it.)
   */
  setAlt(visible: boolean, y: number, zone: string, _best: number): void {
    this.alt.classList.toggle('hidden-soft', !visible);
    if (!visible) return;
    const now = performance.now();
    if (now - this.altAt < 50) return;
    this.altAt = now;
    const alt = Math.max(0, Math.round(y));
    if (alt === this.last.alt && zone === this.last.zone) return;
    this.last.alt = alt;
    const zi = Math.max(0, ZONES.findIndex((z) => z.name === zone));
    const here = ZONES[zi];
    const next = ZONES[zi + 1];
    this.altNum.textContent = String(alt);
    this.altFill.style.transform = `scaleX(${next ? Math.min(1, Math.max(0, (alt - here.from) / (next.from - here.from))).toFixed(3) : 1})`;
    this.altNext.textContent = next ? `${next.name} in ${Math.max(0, next.from - alt)} m` : 'The top of the sky!';
    if (zone !== this.last.zone) {
      this.last.zone = zone;
      this.zone.textContent = zone.toUpperCase();
      this.alt.style.setProperty('--zone', ZONE_CSS[zi] ?? '#7fd6ff');
      this.alt.style.setProperty('--zone-ink', ZONE_INK[zi] ?? '#1d1640');
    }
  }


  /** The gems collected this run, shown at the top during a flight; null hides it. */
  /** Shields left (null hides the counter); a lost one makes it shake. */
  setShields(n: number | null): void {
    const key = n === null || n === 0 ? '' : String(n);
    if (key === this.shieldsKey) return;
    const lost = key !== '' && this.shieldsKey !== '' && Number(key) < Number(this.shieldsKey);
    const gone = key === '' && this.shieldsKey !== '';
    this.shieldsKey = key;
    this.shieldsEl.classList.toggle('on', key !== '');
    if (key) this.shieldsEl.textContent = `{shield} ${key}`;
    if (lost || gone) {
      this.shieldsEl.classList.remove('hit');
      void this.shieldsEl.offsetWidth;
      this.shieldsEl.classList.add('hit');
    }
  }

  setRunGems(gems: number | null): void {
    const key = gems === null ? '' : String(gems);
    if (key === this.last.stack) return;
    const grew = gems !== null && Number(this.last.stack) < gems;
    this.last.stack = key;
    this.stack.classList.toggle('on', gems !== null);
    if (gems === null) return;
    this.stack.innerHTML = '<span class="gem-icon"></span>';
    this.stack.append(String(gems));
    if (grew) {
      this.stack.classList.remove('bump');
      void this.stack.offsetWidth;
      this.stack.classList.add('bump');
    }
  }

  /** How many brainrots wait in the backpack, as a badge on its button. */
  setBackpack(count: number): void {
    if (count === this.last.pack) return;
    this.last.pack = count;
    this.backpackCount.textContent = count > 0 ? String(count) : '';
  }

  prompt(text: string, pulse = false): void {
    const key = `${text}|${pulse}`;
    if (key === this.last.prompt) return;
    this.last.prompt = key;
    if (text) withKeys(this.promptEl, text);
    this.promptEl.classList.toggle('on', !!text);
    this.promptEl.classList.toggle('pulse', pulse && !!text);
  }

  /** A message that pops up and fades; `ms` shortens it for a quick flash. */
  toast(text: string, kind = '', color?: string, ms = 1400): void {
    const el = document.createElement('div');
    el.className = `toast outline ${kind}`;
    el.textContent = text;
    if (color) el.style.color = color;
    if (ms !== 1400) el.style.animationDuration = `${ms}ms`;
    this.toasts.appendChild(el);
    setTimeout(() => el.remove(), ms);
  }

  /** Text that rises from a screen position, for coins earned at a spot in the world. */
  floatText(x: number, y: number, text: string, kind = ''): void {
    const el = document.createElement('div');
    el.className = `float outline ${kind}`;
    el.textContent = text;
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    this.floats.appendChild(el);
    setTimeout(() => el.remove(), 1100);
  }

  showCharge(m: number | null): void {
    this.charge.classList.toggle('on', m !== null);
    if (m === null) return;
    this.needle.style.bottom = `calc(${m * 100}% - 4px)`;
    const perfect = m >= CHARGE.perfect[0] && m <= CHARGE.perfect[1];
    const green = m >= CHARGE.green[0] && m <= CHARGE.green[1];
    this.needle.className = `needle${perfect ? ' perfect' : green ? ' green' : ''}`;
  }

  /**
   * The parachute bar. frac = time to impact as a share of the bar; crash and perfect are the tops of those
   * zones; bull is the bullseye window [bottom, top]; meters is the height, shown beside the marker. Each zone
   * is labelled at its side.
   */
  showGround(frac: number | null, crash = 0, perfect = 0, bull: [number, number] = [0, 0], meters = 0, bonus = 1.5): void {
    this.ground.classList.toggle('on', frac !== null);
    if (frac === null) return;
    const pct = (v: number) => `${v * 100}%`;
    const f = Math.min(1, Math.max(0, frac));
    this.crashZone.style.height = pct(crash);
    this.perfectZone.style.bottom = pct(crash);
    this.perfectZone.style.height = pct(perfect - crash);
    this.bullZone.style.bottom = pct(bull[0]);
    this.bullZone.style.height = pct(bull[1] - bull[0]);
    this.bullTag.style.bottom = pct((bull[0] + bull[1]) / 2);
    this.bullTag.textContent = `×${bonus}`;
    this.marker.style.bottom = pct(f);
    const inBull = frac >= bull[0] && frac <= bull[1];
    const good = frac >= crash && frac <= perfect;
    const danger = frac < crash;
    this.ground.classList.toggle('danger', danger);
    this.ground.classList.toggle('good', good && !inBull);
    this.ground.classList.toggle('inbull', inBull);
    const text = inBull ? `NOW ×${bonus}` : good ? 'OPEN!' : danger ? 'CRASH!' : `${Math.max(0, Math.round(meters))} m`;
    if (this.chip.textContent !== text) this.chip.textContent = text;
  }


  /**
   * Once kept the parachute bar beside the player; it now has a fixed place above the PARACHUTE button,
   * where it can't run off screen or vanish against the sky.
   */
  placeGround(_x: number, _y: number): void {
    // The gauge has a fixed place now, above the PARACHUTE button (kept for callers).
  }


  /** The PARACHUTE button: phones and tablets only (on desktop, Space or a click opens the parachute). */
  showChute(on: boolean, pulse = false): void {
    const show = on && this.isTouchLike;
    this.chuteBtn.classList.toggle('on', show);
    this.chuteBtn.classList.toggle('pulse', show && pulse);
  }

  /** The ◀ ▶ steering buttons, on phones during a flight. */
  showSteer(on: boolean): void {
    this.steerLeft.classList.toggle('on', on);
    this.steerRight.classList.toggle('on', on);
  }

  /** The small Exit button, shown while sitting in the cannon. */
  showExit(on: boolean): void {
    this.exitBtn.classList.toggle('on', on);
  }

  /** The parachute alarm: the screen's edges pulse red and the parachute button bounces and glows. */
  chuteAlarm(on: boolean): void {
    document.body.classList.toggle('chute-alarm', on);
    this.chuteBtn.classList.toggle('alarm', on);
  }

  private unlocked = new Map<HTMLElement, boolean>();

  /**
   * New players see a button only once it's useful (Poki: reveal actions gradually, don't front-load them).
   * A button that appears mid-game pops in so it's noticed.
   */
  unlockUi(on: { backpack: boolean; book: boolean; upgrades: boolean; emote: boolean; profile: boolean; free: boolean }): void {
    const els: [HTMLElement, boolean][] = [
      [this.freeBtn, on.free],
      [this.backpackBtn, on.backpack],
      [this.bookBtn, on.book],
      [this.upgradesBtn, on.upgrades],
      [this.emoteBtn, on.emote],
      [this.profileBtn, on.profile],
    ];
    for (const [el, show] of els) {
      const was = this.unlocked.get(el);
      if (was === show) continue;
      this.unlocked.set(el, show);
      el.classList.toggle('locked', !show);
      if (show && was === false) {
        el.classList.remove('just-unlocked');
        void el.offsetWidth;
        el.classList.add('just-unlocked');
        setTimeout(() => el.classList.remove('just-unlocked'), 1400);
      }
    }
  }

  /** The dock (Upgrades, Bag, Book) and the Launch button, each pulsing when it's the next step. */
  showBaseButtons(
    dock: boolean,
    launch: boolean,
    pulse: { upgrades: boolean; launch: boolean; book: boolean },
  ): void {
    const tiles: [HTMLButtonElement, boolean][] = [
      [this.upgradesBtn, pulse.upgrades],
      [this.backpackBtn, false],
      [this.bookBtn, pulse.book],
      [this.emoteBtn, false],
      [this.freeBtn, false],
    ];
    for (const [tile, on] of tiles) {
      tile.classList.toggle('on', dock);
      tile.classList.toggle('pulse', dock && on);
    }
    this.launchBtn.classList.toggle('on', launch);
    this.launchBtn.classList.toggle('pulse', launch && pulse.launch);
    this.jumpBtn.classList.toggle('on', launch && this.isTouchLike);
  }

  /** The boosts running from ads, under the wallet: an icon and the time (or launches) left, blinking near the end. */
  setBoosts(items: { icon: string; text: string; title: string; color: string; ending: boolean }[]): void {
    const key = items.map((b) => `${b.icon}${b.text}${b.ending}`).join('|');
    if (key === this.boostsKey) return;
    this.boostsKey = key;
    this.boostsEl.replaceChildren(
      ...items.map((b) => {
        const pill = document.createElement('div');
        pill.className = b.ending ? 'boost ending' : 'boost';
        pill.style.setProperty('--ev', b.color);
        pill.title = b.title;
        pill.textContent = `${b.icon} ${b.text}`;
        return pill;
      }),
    );
  }

  /** A red dot on the Free tile while something free is waiting. */
  setFreeDot(on: boolean): void {
    this.freeBtn.classList.toggle('dot', on);
  }

  /** The height boost offer beside LAUNCH (null hides it). */
  showHeightOffer(text: string | null): void {
    const key = text ?? '';
    if (key === this.heightKey) return;
    this.heightKey = key;
    this.heightOffer.classList.toggle('hidden', text === null);
    if (text !== null) (this.heightOffer.querySelector('.ho-tx') as HTMLElement).textContent = text;
  }

  setFlight(n: number): void {
    this.flight.textContent = n > 0 ? `Flight ${n}` : '';
  }


  /** After landing: the gems this run brought home, and the new total. */
  showRunResult(gems: number, total: number, summary: string): void {
    this.revealTitle.textContent = gems > 0 ? `+${formatCoins(gems)} gems!` : 'No gems this time';
    const big = document.createElement('div');
    big.className = 'run-gems';
    big.innerHTML = '<span class="gem-icon big"></span>';
    const line = document.createElement('div');
    line.className = 'run-total';
    line.textContent = `You have ${formatCoins(total)} gems`;
    this.cards.replaceChildren(big, line);
    this.summary.textContent = summary;
    this.againBtn.textContent = 'Back to base';
    this.reveal.classList.remove('hidden');
  }

  hideReveal(): void {
    this.reveal.classList.add('hidden');
  }

  /** A phone or tablet (CrazyGames' device type, not touch detection): key hints are left off there. */
  private get isTouchLike(): boolean {
    return document.body.classList.contains('mobile');
  }

  /** The context button for the pad underfoot, e.g. "Place Cannolini"; null hides it. */
  showAction(label: string | null): void {
    const text = label ? (this.isTouchLike ? label : `${label} (E)`) : '';
    if (text === this.actionKey) return;
    this.actionKey = text;
    this.actionBtn.textContent = text;
    this.actionBtn.classList.toggle('on', !!label);
  }

  /**
   * The server feed: big moments from everyone ("name text"), newest at the bottom, each fading after a while.
   */
  feed(name: string, text: string, kind: string, color?: string): void {
    const line = document.createElement('div');
    line.className = `feed-line news ${kind}`;
    const who = document.createElement('b');
    who.textContent = name;
    const what = document.createElement('span');
    what.textContent = ` ${text}`;
    if (color) what.style.color = color;
    line.append(who, what);
    this.feedEl.append(line);
    while (this.feedEl.children.length > 6) this.feedEl.firstElementChild?.remove();
    setTimeout(() => line.classList.add('old'), 9000);
    setTimeout(() => line.remove(), 10000);
  }

  /** A full-screen flash of colour that fades out. */
  flash(color: string): void {
    const el = document.createElement('div');
    el.className = 'screen-flash';
    el.style.setProperty('--c', color);
    document.body.append(el);
    setTimeout(() => el.remove(), 1000);
  }

  /**
   * A huge banner for a big moment (rebirth): the title slams in, wobbles and settles, a line under it, gold
   * rays turning behind, confetti bursting from the middle; it's all gone in under three seconds.
   */
  grandBanner(title: string, sub: string): void {
    const wrap = document.createElement('div');
    wrap.className = 'grand-banner';
    const rays = document.createElement('div');
    rays.className = 'grand-rays';
    const h = document.createElement('h1');
    h.textContent = title;
    const p = document.createElement('p');
    p.textContent = sub;
    wrap.append(rays, h, p);
    const w = window.innerWidth;
    const hgt = window.innerHeight;
    wrap.append(confettiBurst(90, { w, h: hgt, x: w * 0.5, y: hgt * 0.42, dist: [160, 420], lift: 160, delay: 0.25, colors: CONFETTI_COLORS }));
    document.body.append(wrap);
    setTimeout(() => wrap.remove(), 2900);
  }

  /**
   * Mouse drag-to-scroll for a scrolling panel (touch already scrolls by dragging): grab anywhere and pull, with
   * a little momentum on release. A real drag swallows the click it ends with, so buttons still work on a tap.
   */
  private dragScroll(el: HTMLElement): void {
    let startY = 0;
    let startTop = 0;
    let lastY = 0;
    let lastT = 0;
    let velocity = 0;
    let dragging = false;
    let moved = false;
    let glide = 0;
    el.classList.add('drag-scroll');
    el.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'mouse' || e.button !== 0) return;
      cancelAnimationFrame(glide);
      dragging = true;
      moved = false;
      startY = lastY = e.clientY;
      startTop = el.scrollTop;
      lastT = performance.now();
      velocity = 0;
    });
    window.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      if (!moved && Math.abs(e.clientY - startY) > 6) {
        moved = true;
        el.classList.add('dragging');
      }
      if (!moved) return;
      el.scrollTop = startTop - (e.clientY - startY);
      const now = performance.now();
      velocity = (lastY - e.clientY) / Math.max(1, now - lastT);
      lastY = e.clientY;
      lastT = now;
    });
    window.addEventListener('pointerup', () => {
      if (!dragging) return;
      dragging = false;
      el.classList.remove('dragging');
      if (!moved) return;
      // Glide on, slowing down.
      let v = velocity * 16;
      const step = () => {
        v *= 0.92;
        el.scrollTop += v;
        if (Math.abs(v) > 0.4) glide = requestAnimationFrame(step);
      };
      glide = requestAnimationFrame(step);
    });
    el.addEventListener(
      'click',
      (e) => {
        if (!moved) return;
        e.stopPropagation();
        e.preventDefault();
        moved = false;
      },
      true,
    );
  }

  /**
   * The tutorial coach: a big bouncing banner with a step, and a cartoon hand showing how to do it. `x` and `y`
   * are fractions of the screen for hold, tap, swipe and walk; `el` is the button a 'point' hand points down at.
   * Null text hides both.
   */
  coach(text: string | null, hand: { mode: HandMode; el?: HTMLElement; x?: number; y?: number } | null = null): void {
    const key = text ? [text, hand?.mode ?? '', hand?.el?.id ?? '', hand?.x ?? '', hand?.y ?? ''].join('|') : '';
    if (key !== this.coachKey) {
      this.coachKey = key;
      this.coachEl.classList.toggle('on', !!text);
      if (text) {
        withKeys(this.coachText, text);
        // Fade in once for each new step.
        this.coachEl.classList.remove('pop');
        void this.coachEl.offsetWidth;
        this.coachEl.classList.add('pop');
      }
      this.promptEl.classList.toggle('coached', !!text);
      // A button to press gets the big bouncing arrow; a gesture on the screen (hold, drag) gets the hand.
      const gesture = !!text && !!hand && !hand.el;
      this.handEl.className = gesture && hand ? [hand.mode, 'on', this.isTouchLike ? 'touch' : ''].join(' ') : '';
      if (!(text && hand?.el)) this.arrowEl.className = '';
    }
    if (!text || !hand) return;
    if (hand.el) {
      this.pointArrowAt(hand.el);
      return;
    }
    // Place the fingertip at a spot on the screen.
    this.handEl.style.left = Math.round((hand.x ?? 0.5) * window.innerWidth) + 'px';
    this.handEl.style.top = Math.round((hand.y ?? 0.6) * window.innerHeight) + 'px';
  }

  /**
   * The coach's arrow: big, gold and bouncing, pointing straight at the button to press. It sits above the button
   * (pointing down), or beside or under it when the coach's line or the screen's edge is in the way.
   */
  private pointArrowAt(el: HTMLElement): void {
    const r = el.getBoundingClientRect();
    if (!r.width) {
      this.arrowEl.className = '';
      return;
    }
    const size = 64;
    const gap = 6;
    // Kept clear of the coach's line and of the other buttons near the target (JUMP sits right above LAUNCH).
    const blockers = [this.coachEl, ...['jumpBtn', 'actionBtn', 'heightOffer', 'launchBtn', 'exitBtn', 'chuteBtn'].map((id) => document.getElementById(id))]
      .filter((b): b is HTMLElement => !!b && b !== el)
      .map((b) => b.getBoundingClientRect())
      .filter((b) => b.width > 0);
    const overlaps = (x: number, y: number) =>
      blockers.some((b) => x < b.right && x + size > b.left && y < b.bottom && y + size > b.top);
    const cx = r.left + r.width / 2 - size / 2;
    const cy = r.top + r.height / 2 - size / 2;
    const spots: [string, number, number][] = [
      ['down', cx, r.top - size - gap],
      ['left', r.left - size - gap, cy],
      ['right', r.right + gap, cy],
      ['up', cx, r.bottom + gap],
    ];
    const fits = ([, x, y]: [string, number, number]) =>
      x >= 4 && y >= 4 && x + size <= window.innerWidth - 4 && y + size <= window.innerHeight - 4 && !overlaps(x, y);
    const [dir, x, y] = spots.find(fits) ?? spots[0];
    this.arrowEl.className = `on ${dir}`;
    this.arrowEl.style.left = Math.round(x) + 'px';
    this.arrowEl.style.top = Math.round(y) + 'px';
  }

  /**
   * The big moment for an Epic or better: a flash of its colour over the screen, light rays turning behind
   * the card, confetti bursting from it and a banner with the rarity; Mythic shakes the whole screen too.
   */
  private celebrate(card: HTMLElement, item: RevealItem, headline?: string): void {
    const color = RARITIES[item.rarity].css;
    const flash = document.createElement('div');
    flash.className = 'reveal-flash';
    flash.style.setProperty('--c', color);
    this.revealEl.append(flash);
    setTimeout(() => flash.remove(), 900);
    const rays = document.createElement('div');
    rays.className = 'rays';
    card.prepend(rays);
    card.classList.add('grand');
    const r = card.getBoundingClientRect();
    const host = this.revealEl.getBoundingClientRect();
    const count = item.rarity >= 5 ? 70 : item.rarity >= 4 || headline ? 45 : 22;
    const burst = confettiBurst(count, {
      w: host.width,
      h: host.height,
      x: r.left - host.left + r.width / 2,
      y: r.top - host.top + r.height / 2,
      dist: [120, item.rarity >= 4 ? 320 : 200],
      lift: 120,
      delay: 0.12,
      colors: [color, '#ffd23f', '#ffffff', '#ff5fa2', '#3fc8ff', '#8a5cff'],
    });
    this.revealEl.append(burst);
    setTimeout(() => burst.remove(), 1900);
    // One banner at a time: a new one (MYTHIC! right after LEGENDARY!) replaces the last instead of stacking on it.
    this.revealEl.querySelectorAll('.reveal-banner').forEach((b) => b.remove());
    const banner = document.createElement('div');
    banner.className = `reveal-banner r${item.rarity}`;
    banner.style.setProperty('--c', color);
    banner.textContent = headline ?? `${RARITIES[item.rarity].name.toUpperCase()}!`;
    this.revealEl.append(banner);
    setTimeout(() => banner.remove(), item.rarity >= 4 ? 2200 : 1500);
    if (item.rarity >= 5) {
      this.revealEl.classList.remove('quake');
      void this.revealEl.offsetWidth;
      this.revealEl.classList.add('quake');
    }
  }

  private eventPill = byId<HTMLButtonElement>('eventPill');
  private eventKey = '';

  /**
   * The timed-event pill under the wallet: "Gem Rush in 0:42" while it's coming (gently pulsing), then the
   * event's name, what it gives and the time left on its colour, blinking in the last ten seconds.
   */
  setEvent(phase: EventPhase): void {
    const pill = this.eventPill;
    if (phase.kind === 'idle') {
      if (this.eventKey) {
        this.eventKey = '';
        pill.classList.add('hidden');
      }
      return;
    }
    const e = phase.event;
    const text = phase.kind === 'soon' ? `${e.icon} ${e.name} in ${clock(phase.left)}` : `${e.icon} ${e.name.toUpperCase()} · ${e.short} · ${clock(phase.left)}`;
    const key = `${phase.kind}|${text}|${phase.left < 10}`;
    if (key === this.eventKey) return;
    this.eventKey = key;
    pill.classList.remove('hidden');
    pill.textContent = text;
    pill.title = e.description;
    pill.style.setProperty('--ev', e.color);
    pill.classList.toggle('soon', phase.kind === 'soon');
    pill.classList.toggle('live', phase.kind === 'live');
    pill.classList.toggle('ending', phase.kind === 'live' && phase.left < 10);
  }

  /** Tapping the pill: what the event does. */
  onEventPill(fn: () => void): void {
    this.eventPill.addEventListener('click', () => {
      fn();
      this.eventPill.blur();
    });
  }

  /** Places one level-up button per item, reusing them frame to frame, and hides the rest. */
  padButtons(items: PadButton[]): void {
    const seen = new Set<number>();
    for (const item of items) {
      seen.add(item.index);
      let entry = this.padPool.get(item.index);
      if (!entry) {
        const el = document.createElement('button');
        el.type = 'button';
        el.className = 'pad-btn';
        const index = item.index;
        el.addEventListener('click', () => {
          this.onPadButton(index);
          el.blur();
        });
        this.padLayer.append(el);
        entry = { el, key: '' };
        this.padPool.set(item.index, entry);
      }
      const key = `${item.title}|${item.sub}|${item.kind}|${Math.round(item.progress * 50)}`;
      if (key !== entry.key) {
        entry.key = key;
        entry.el.className = `pad-btn ${item.kind}`;
        entry.el.style.setProperty('--p', String(item.progress));
        entry.el.innerHTML = '';
        const title = document.createElement('b');
        title.textContent = item.title;
        const sub = document.createElement('span');
        sub.textContent = item.sub;
        if (item.kind !== 'xp') sub.prepend(Object.assign(document.createElement('i'), { className: 'coin-dot' }));
        entry.el.append(title, sub);
      }
      entry.el.style.display = '';
      // Sub-pixel, on its own GPU layer: no stepping or repaint while the camera turns.
      entry.el.style.transform = `translate3d(${item.x.toFixed(1)}px, ${item.y.toFixed(1)}px, 0) translate(-50%, -50%)`;
    }
    for (const [index, entry] of this.padPool) if (!seen.has(index)) entry.el.style.display = 'none';
  }

  /** The touch joystick at the base: a ring where the drag started and a knob that follows it. */
  showStick(stick: { active: boolean; originX: number; originY: number; x: number; y: number } | null): void {
    const on = !!stick?.active;
    this.stick.classList.toggle('on', on);
    if (!stick || !on) return;
    this.stick.style.left = `${stick.originX}px`;
    this.stick.style.top = `${stick.originY}px`;
    this.stickKnob.style.transform = `translate(${stick.x * 44}px, ${-stick.y * 44}px)`;
  }

  /** Draws the player's own head (skin, face, hat) on the Profile button; called whenever the outfit changes. */
  setAvatar(look: AvatarLook): void {
    const ic = this.profileBtn.querySelector('.ic');
    if (ic) ic.innerHTML = avatarIcon(look);
  }

  /** True while any panel or the card reveal covers the game. */
  get modalOpen(): boolean {
    return !this.modal.classList.contains('hidden') || this.revealing;
  }

  get revealing(): boolean {
    return !this.revealEl.classList.contains('hidden');
  }

  /**
   * Trading-card reveal: the cards are dealt face down, rarest last, and each flips over when tapped (or all
   * at once with Flip all). Rare and better glow through their backs first; Epic and better have holo foil.
   */
  revealCards(
    items: RevealItem[],
    title: string,
    onFlip: (item: RevealItem) => void,
    onDone: () => void,
    onTease: (item: RevealItem) => void = () => {},
    first = false,
  ): void {
    const ordered = [...items].sort((a, b) => a.rarity - b.rarity);
    let left = ordered.length;
    const flips: (() => void)[] = [];
    const update = () => {
      this.revealHead.textContent = left > 0 ? title : first ? 'It earns coins at your base!' : 'All revealed!';
      this.flipAllBtn.classList.toggle('hidden', left === 0 || ordered.length === 1);
      this.revealDone.classList.toggle('hidden', left > 0);
    };
    const close = () => {
      this.revealEl.classList.add('hidden');
      this.revealNext = null;
      this.revealDone.onclick = null;
      this.flipAllBtn.onclick = null;
      onDone();
    };
    this.revealRow.replaceChildren(
      ...ordered.map((item, i) => {
        const r = RARITIES[item.rarity];
        const card = document.createElement('div');
        card.className = 'tcard';
        card.style.setProperty('--c', r.css);
        card.style.animationDelay = `${i * 0.08}s`;
        if (item.rarity >= 2) card.classList.add('tease');
        if (item.rarity >= 3) card.classList.add('holo');
        if (item.rarity === RARITIES.length - 1) card.classList.add('secret');
        const inner = document.createElement('div');
        inner.className = 'tcard-inner';
        const back = document.createElement('div');
        back.className = 'tcard-back';
        back.innerHTML = '<div class="tc-emblem"><span>BRAIN</span><span>ROT</span></div>';
        const front = document.createElement('div');
        front.className = 'tcard-front';
        const top = document.createElement('div');
        top.className = 'tc-top';
        const name = document.createElement('span');
        name.className = 'tc-name';
        name.textContent = item.name;
        const income = document.createElement('span');
        income.className = 'tc-income';
        income.textContent = item.income;
        top.append(name, income);
        const art = document.createElement('div');
        art.className = 'tc-art';
        this.iconFor(item.name, item.rarity, (icon) => {
          if (icon) art.append(portraitCanvas(icon));
        });
        const type = document.createElement('div');
        type.className = 'tc-type';
        type.textContent = `${r.name} ${'★'.repeat(item.rarity + 1)}`;
        const note = document.createElement('div');
        note.className = 'tc-note';
        note.textContent = item.note;
        front.append(top, art, type, note);
        if (item.isNew) {
          const badge = document.createElement('div');
          badge.className = 'tc-new';
          badge.textContent = 'NEW!';
          front.append(badge);
        }
        const shine = document.createElement('div');
        shine.className = 'tc-shine';
        front.append(shine);
        inner.append(back, front);
        card.append(inner);
        if (item.rarity >= 5) card.classList.add('mythic');
        const turn = () => {
          card.classList.remove('charging');
          card.classList.add('flipped');
          left--;
          onFlip(item);
          if (item.rarity >= 3 || first) this.celebrate(card, item, first ? 'YOUR FIRST BRAINROT!' : undefined);
          update();
        };
        const flip = () => {
          if (card.classList.contains('flipped') || card.classList.contains('charging')) return;
          // When the cards don't all fit, the one turning over is brought into view.
          if (this.revealRow.classList.contains('scrolls')) card.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
          // Legendary and Mythic hold back a moment: the card shakes and blazes before it turns.
          if (item.rarity >= 4) {
            card.classList.add('charging');
            onTease(item);
            setTimeout(turn, item.rarity >= 5 ? 1300 : 900);
          } else {
            turn();
          }
        };
        card.addEventListener('click', flip);
        flips.push(flip);
        return card;
      }),
    );
    this.revealEl.classList.toggle('many', ordered.length > 5);
    this.revealRow.scrollTop = 0;
    this.flipAllBtn.onclick = () => {
      flips.forEach((flip, i) => setTimeout(flip, i * 160));
      this.flipAllBtn.blur();
    };
    this.revealDone.onclick = close;
    this.revealNext = () => {
      const next = flips.find((_, i) => !this.revealRow.children[i].classList.contains('flipped'));
      if (next) next();
      else close();
    };
    update();
    this.revealEl.classList.remove('hidden');
    this.fitReveal();
  }

  /** Lets the reveal's cards scroll when they don't all fit between its heading and buttons. */
  private fitReveal(): void {
    const row = this.revealRow;
    row.classList.remove('scrolls');
    const cards = [...row.children] as HTMLElement[];
    if (!cards.length) return;
    const top = Math.min(...cards.map((c) => c.offsetTop));
    const bottom = Math.max(...cards.map((c) => c.offsetTop + c.offsetHeight));
    row.classList.toggle('scrolls', bottom - top > row.clientHeight + 1);
  }

  /** One modal at a time: a title, any content, and buttons that each close it and run their action. */
  /** Counts the panels opened, so a panel that refreshes itself can tell when another one has replaced it. */
  modalSeq = 0;

  showModal(title: string, body: Node[], buttons: { label: string; primary?: boolean; ad?: boolean; action?: () => void }[]): void {
    this.modalSeq++;
    this.modalTitle.textContent = title;
    this.modalBody.replaceChildren(...body);
    this.modalButtons.replaceChildren(
      ...buttons.map(({ label, primary, ad, action }) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = label;
        if (primary) button.className = 'primary';
        if (ad) button.className = 'ad-btn';
        button.addEventListener('click', () => {
          this.closeModal();
          action?.();
        });
        return button;
      }),
    );
    this.modal.classList.remove('hidden');
  }

  closeModal(): void {
    this.modal.classList.add('hidden');
  }

  /** A character card like the reveal's; locked ones show a dark silhouette and no name. */
  characterCard(name: string, rarity: number, locked = false): HTMLElement {
    const r = RARITIES[rarity];
    const card = document.createElement('div');
    card.className = locked ? 'card locked' : 'card';
    card.style.setProperty('--c', r.css);
    const swatch = document.createElement('div');
    swatch.className = 'swatch';
    this.iconFor(name, rarity, (icon) => {
      if (!icon) return;
      swatch.append(portraitCanvas(icon));
      swatch.classList.add('has-icon');
    });
    const label = document.createElement('div');
    label.className = 'name';
    label.textContent = locked ? '???' : name;
    const tier = document.createElement('div');
    tier.className = 'rarity';
    tier.textContent = r.name;
    card.append(swatch, label, tier);
    return card;
  }

  get shopOpen(): boolean {
    return !this.shop.classList.contains('hidden');
  }

  openShop(note = ''): void {
    byId('shopNote').textContent = note;
    this.shop.classList.remove('hidden');
  }

  closeShop(): void {
    this.shop.classList.add('hidden');
  }

  /** Redraws the shop only when a row's text or affordability changed. */
  renderShop(rows: ShopRow[]): void {
    const key = JSON.stringify(rows);
    if (key === this.last.shop) return;
    this.last.shop = key;
    this.shopRows.replaceChildren(
      ...rows.map((row) => {
        const el = document.createElement('div');
        el.className = 'shop-row';
        const text = document.createElement('div');
        text.className = 'text';
        const title = document.createElement('span');
        title.className = 'title';
        title.textContent = row.title;
        const level = document.createElement('span');
        level.className = 'level';
        level.textContent = row.level;
        const detail = document.createElement('div');
        detail.className = 'detail';
        detail.textContent = row.detail;
        text.append(title, level, detail);
        const buy = document.createElement('button');
        buy.type = 'button';
        buy.dataset.item = row.id;
        if (row.button || row.cost === null) {
          buy.textContent = row.button ?? 'MAX';
        } else {
          // A price: coin icon, then the amount.
          const coin = document.createElement('i');
          coin.className = 'coin-dot';
          buy.append(coin, formatCoins(row.cost));
        }
        buy.disabled = !row.affordable;
        el.append(text, buy);
        return el;
      }),
    );
  }

  /** The dev tuning panel. It edits the save directly, so it can skip past upgrade costs. */
  /**
   * The next zone's heads-up at the top of a flight: a card high on the screen (clear of the height number
   * in the middle), with the zone's name and what it takes to get there, held long enough to read.
   */
  private goalCardUp = false;

  /** Takes the "Next: …" card down (it fades out), as soon as the player starts to fall. */
  hideGoalCard(): void {
    if (!this.goalCardUp) return;
    this.goalCardUp = false;
    const card = document.querySelector('.goal-card');
    if (!card) return;
    card.classList.add('out');
    setTimeout(() => card.remove(), 500);
  }

  goalCard(title: string, sub: string, color: string): void {
    document.querySelector('.goal-card')?.remove();
    const card = document.createElement('div');
    card.className = 'goal-card';
    card.style.setProperty('--gc', color);
    const h = document.createElement('div');
    h.className = 'goal-title';
    h.textContent = title;
    const p = document.createElement('div');
    p.className = 'goal-sub';
    p.textContent = sub;
    card.append(h, p);
    byId('hud').append(card);
    this.goalCardUp = true;
    setTimeout(() => card.classList.add('out'), 4200);
    setTimeout(() => card.remove(), 4700);
  }

  /** Release builds: the Tune button and panel are taken out of the page. */
  removeTuning(): void {
    // Release builds don't ship the markup at all; this covers a build made without that step.
    this.tuneBtn?.remove();
    this.tunePanel?.remove();
  }

  bindTuning(save: Save, hooks: TuningHooks): void {
    const level = byId<HTMLInputElement>('levelIn');
    const hazards = byId<HTMLSelectElement>('hazIn');
    level.max = String(UPGRADES.cannon.max + 1);
    const show = () => {
      level.value = String(save.cannon);
      hazards.value = save.hazards;
      byId('levelVal').textContent = String(save.cannon);
      const h = launchHeight(save.cannon);
      byId('heightVal').textContent =
        `Apex ${Math.round(h)} m · green ${Math.round(h * (1 + CHARGE.greenBonus))} m · ` +
        `perfect ${Math.round(h * (1 + CHARGE.perfectBonus))} m`;
    };
    level.addEventListener('input', () => {
      save.cannon = Number(level.value);
      show();
      hooks.changed();
    });
    // Drop focus so Space and the arrow keys go back to the game.
    level.addEventListener('change', () => level.blur());
    hazards.addEventListener('change', () => {
      save.hazards = hazards.value as HazardMode;
      hooks.changed();
      hazards.blur();
    });
    for (const btn of this.tunePanel.querySelectorAll<HTMLButtonElement>('[data-coins]')) {
      btn.addEventListener('click', () => {
        hooks.addCoins(Number(btn.dataset.coins));
        btn.blur();
      });
    }
    for (const btn of this.tunePanel.querySelectorAll<HTMLButtonElement>('[data-gems]')) {
      btn.addEventListener('click', () => {
        hooks.addGems(Number(btn.dataset.gems));
        btn.blur();
      });
    }
    // Playtest speed-up, x1 to x20 (not saved, so a reload is back to x1).
    const speed = byId<HTMLInputElement>('speedIn');
    speed.addEventListener('input', () => {
      byId('speedVal').textContent = `×${speed.value}`;
      hooks.setSpeed(Number(speed.value));
    });
    speed.addEventListener('change', () => speed.blur());
    // Active play time, in game time (what a player at normal speed would have played) and real time.
    const clock = (s: number) => {
      const h = Math.floor(s / 3600);
      const m = Math.floor((s % 3600) / 60);
      const sec = Math.floor(s % 60);
      return h ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}m ${String(sec).padStart(2, '0')}s`;
    };
    const showTime = () => {
      byId('playVal').textContent = clock(save.playTime ?? 0);
      byId('playReal').textContent = `(real ${clock(save.playReal ?? 0)})`;
    };
    showTime();
    window.setInterval(showTime, 500);
    // Reset wipes the save, so it takes a second tap within 3 seconds.
    byId('eventNowBtn').addEventListener('click', () => hooks.startEvent());
    const resetBtn = byId<HTMLButtonElement>('resetBtn');
    let resetTimer = 0;
    resetBtn.addEventListener('click', () => {
      if (resetTimer) {
        hooks.resetAll();
        return;
      }
      resetBtn.textContent = 'Tap again to wipe the save';
      resetBtn.classList.add('armed');
      resetTimer = window.setTimeout(() => {
        resetTimer = 0;
        resetBtn.textContent = 'Reset everything';
        resetBtn.classList.remove('armed');
      }, 3000);
      resetBtn.blur();
    });
    // Upgrades bought in the shop move the sliders too.
    this.tuneBtn.addEventListener('click', show);
    window.addEventListener('keydown', (e) => {
      if (e.code === 'KeyT') show();
    });
    show();
  }
}

/** An eased 0..1 curve like CSS cubic-bezier(x1, y1, x2, y2). */
function cubicBezier(x1: number, y1: number, x2: number, y2: number): (t: number) => number {
  const at = (a: number, b: number, u: number) => 3 * a * u * (1 - u) * (1 - u) + 3 * b * u * u * (1 - u) + u * u * u;
  return (t) => {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 20; i++) {
      const mid = (lo + hi) / 2;
      if (at(x1, x2, mid) < t) lo = mid;
      else hi = mid;
    }
    return at(y1, y2, (lo + hi) / 2);
  };
}

const confettiEase = cubicBezier(0.15, 0.7, 0.4, 1);
const CONFETTI_COLORS = ['#ffd23f', '#ff5fa2', '#3fc8ff', '#8a5cff', '#3ccf5a', '#ffffff', '#ff7a1a'];

/**
 * A burst of confetti from (x, y) in a w x h area: pieces fly out `dist` px (at least the first number, plus up to
 * the second), with an upward `lift`, then tumble, fall and fade over 1.6 s, each starting up to `delay` s late.
 * All drawn on one canvas (as page elements each piece was its own animated layer, and setting up dozens of those
 * at once stalled the frame a banner or a card flip happened in, worst on phones).
 */
function confettiBurst(
  count: number,
  o: { w: number; h: number; x: number; y: number; dist: [number, number]; lift: number; delay: number; colors: string[] },
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.className = 'confetti-canvas';
  const { w, h } = o;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  const bits = Array.from({ length: count }, (_, i) => {
    const angle = Math.random() * Math.PI * 2;
    const dist = o.dist[0] + Math.random() * o.dist[1];
    return {
      dx: Math.cos(angle) * dist,
      // Out and up, then down 260 px as it falls.
      dy: Math.sin(angle) * dist - o.lift + 260,
      spin: ((Math.random() * 900 - 450) * Math.PI) / 180,
      delay: Math.random() * o.delay,
      color: o.colors[i % o.colors.length],
    };
  });
  const x0 = o.x;
  const y0 = o.y;
  const start = performance.now();
  const draw = (now: number) => {
    if (!canvas.isConnected && now - start > 100) return;
    const t = (now - start) / 1000;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    let alive = false;
    for (const b of bits) {
      const k = (t - b.delay) / 1.6;
      if (k >= 1) continue;
      alive = true;
      const p = confettiEase(Math.max(0, k));
      const fade = k < 0.8 ? 1 : 1 - confettiEase((k - 0.8) / 0.2);
      ctx.globalAlpha = fade;
      ctx.fillStyle = b.color;
      // Each 12 x 7 piece turns about its own middle, as the page-element pieces did.
      ctx.setTransform(dpr, 0, 0, dpr, (x0 + 6 + b.dx * p) * dpr, (y0 + 3.5 + b.dy * p) * dpr);
      ctx.rotate(b.spin * p);
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(-6, -3.5, 12, 7, 2);
      else ctx.rect(-6, -3.5, 12, 7);
      ctx.fill();
    }
    if (alive || t < 0.3) requestAnimationFrame(draw);
    else ctx.clearRect(0, 0, canvas.width, canvas.height);
  };
  requestAnimationFrame(draw);
  return canvas;
}

/** A card's portrait: the drawn picture copied into a small canvas (a GPU copy, no image decoding). */
function portraitCanvas(src: CanvasImageSource): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = 192;
  c.className = 'portrait';
  c.getContext('2d')?.drawImage(src, 0, 0, 192, 192);
  return c;
}
