// The landing menu for returning players: a title screen over its own stage (menuScene.ts). The game's logo, big
// and tilted; a nameplate with the player's rebirths, best height, income and collection; one hero PLAY button and
// two tiles under it (the collection book and the character editor); a settings gear in the corner (sound, music,
// mouse steering on a computer, About). One click (or
// Space / Enter) on PLAY and you're in: CrazyGames allows at most one click before gameplay, and new players skip
// the menu altogether and land straight in the tutorial.

import { aboutBlock } from './pause';
import { SETTINGS_KEY } from './platform';
import { uiIcon, type UiIcon } from './uiIcons';

export interface MenuInfo {
  name: string;
  best: string;
  income: string;
  rebirths: number;
  collected: number;
  total: number;
  sound: boolean;
  music: boolean;
  /** The Mouse steering switch; left out on phones and tablets, which steer by touch. */
  mouseSteer?: boolean;
  /** Show a Sign in button (Playgama, where the platform has accounts and the player isn't signed in). */
  canSignIn?: boolean;
}

export interface MenuActions {
  play(): void;
  /** Open the collection book / the profile editor over the menu. */
  book(): void;
  profile(): void;
  /** Toggle and return the new state (true = on). */
  sound(): boolean;
  music(): boolean;
  mouseSteer(): boolean;
  /** Opens the platform's sign-in; resolves true once signed in. */
  signIn?: () => Promise<boolean>;
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
};

/** Inline icons, drawn in the game's style: white fill, ink outline. */
const ICON = {
  play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 4.8v14.4c0 .8.9 1.3 1.6.8l10.6-7.2a1 1 0 0 0 0-1.6L9.6 4c-.7-.5-1.6 0-1.6.8z"/></svg>',
  book: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 5.5c3-1 6-1 8.5 1v13c-2.5-2-5.5-2-8.5-1z"/><path d="M21 5.5c-3-1-6-1-8.5 1v13c2.5-2 5.5-2 8.5-1z"/></svg>',
  shirt:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8.5 3.5 3 6.5l2 4.2 2.3-1V20.5h9.4V9.7l2.3 1 2-4.2-5.5-3c-.6 1.7-1.9 2.6-3.5 2.6S9.1 5.2 8.5 3.5z"/></svg>',
  trophy:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4h10v4a5 5 0 0 1-10 0z"/><path class="line" d="M7 6H4.5a2.5 2.5 0 0 0 2.6 3M17 6h2.5a2.5 2.5 0 0 1-2.6 3"/><path d="M10.5 13h3v3.5h-3zM8 17h8v3H8z"/></svg>',
  gear:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9.97 4.68 L10.05 1.99 L13.95 1.99 L14.03 4.68 L15.74 5.39 L17.70 3.54 L20.46 6.30 L18.61 8.26 L19.32 9.97 L22.01 10.05 L22.01 13.95 L19.32 14.03 L18.61 15.74 L20.46 17.70 L17.70 20.46 L15.74 18.61 L14.03 19.32 L13.95 22.01 L10.05 22.01 L9.97 19.32 L8.26 18.61 L6.30 20.46 L3.54 17.70 L5.39 15.74 L4.68 14.03 L1.99 13.95 L1.99 10.05 L4.68 9.97 L5.39 8.26 L3.54 6.30 L6.30 3.54 L8.26 5.39Z"/><circle cx="12" cy="12" r="3.4"/></svg>',
  coin: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path class="line" d="M12 7.5v9"/></svg>',
};

export class Menu {
  private root = el('div');
  private closed = false;
  private gear!: HTMLButtonElement;
  private panel!: HTMLDivElement;

  constructor(info: MenuInfo, private actions: MenuActions) {
    this.root.id = 'menu';
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-label', 'Cannon Catch Brainrot');

    // The logo: two words on top, BRAINROT huge under them; each layer is drawn by CSS from data-text.
    const logo = el('h1', 'mlogo');
    logo.setAttribute('aria-label', 'Cannon Catch Brainrot');
    const top = el('span', 'mlogo-top');
    top.dataset.text = 'Cannon Catch';
    top.textContent = 'Cannon Catch';
    const main = el('span', 'mlogo-main');
    main.dataset.text = 'Brainrot';
    main.textContent = 'Brainrot';
    logo.append(top, main);

    // The nameplate: a badge with the rebirth count, the name, two stats and the collection bar.
    const plate = el('div', 'mplate');
    const badge = el('div', 'mplate-badge');
    badge.append(el('b', '', String(info.rebirths)), el('small', '', info.rebirths === 1 ? 'rebirth' : 'rebirths'));
    const body = el('div', 'mplate-body');
    const name = el('div', 'mplate-name', info.name || 'Player');
    const stats = el('div', 'mplate-stats');
    const stat = (icon: string, text: string, label: string) => {
      const s = el('span', 'mstat');
      s.title = label;
      s.innerHTML = icon;
      s.append(el('span', '', text));
      stats.append(s);
    };
    stat(ICON.trophy, info.best, 'Best height');
    if (info.income !== '0') stat(ICON.coin, `${info.income}/s`, 'Income');
    const bar = el('div', 'mplate-bar');
    bar.setAttribute('role', 'img');
    bar.setAttribute('aria-label', `Collection ${info.collected} of ${info.total}`);
    const fill = el('i');
    fill.style.width = `${Math.max(3, Math.round((info.collected / Math.max(1, info.total)) * 100))}%`;
    bar.append(fill, el('span', '', `Collection ${info.collected}/${info.total}`));
    body.append(name, stats, bar);
    plate.append(badge, body);

    // PLAY, and the two tiles under it.
    const play = el('button', 'mplay');
    play.type = 'button';
    const playIcon = el('span', 'mplay-ic');
    playIcon.innerHTML = ICON.play;
    const playText = el('span', 'mplay-tx');
    playText.append(el('span', 'mplay-lb', 'PLAY'), el('span', 'mplay-key', 'Space'));
    play.append(playIcon, playText);
    play.addEventListener('click', () => this.play());

    const tiles = el('div', 'mtiles');
    const tile = (cls: string, icon: string, label: string, badgeText: string, run: () => void) => {
      const b = el('button', `mtile ${cls}`);
      b.type = 'button';
      const ic = el('span', 'mtile-ic');
      ic.innerHTML = icon;
      b.append(ic, el('span', 'mtile-lb', label));
      if (badgeText) b.append(el('span', 'mtile-badge', badgeText));
      b.addEventListener('click', () => {
        b.blur();
        run();
      });
      tiles.append(b);
    };
    tile('book', ICON.book, 'Collection', '', () => this.actions.book());
    tile('profile', ICON.shirt, 'Customize', '', () => this.actions.profile());

    // Settings, in the corner: one gear that opens a small panel with sound, music and About.
    const corner = el('div', 'mcorner');
    const gear = el('button', 'mround mgear');
    gear.type = 'button';
    gear.innerHTML = ICON.gear;
    gear.setAttribute('aria-label', 'Settings');
    gear.setAttribute('aria-expanded', 'false');
    gear.title = 'Settings';
    const panel = el('div', 'msettings hidden');
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'Settings');
    const toggles = el('div', 'msettings-rows');
    const toggle = (label: string, on: boolean, flip: () => boolean, icons: [UiIcon, UiIcon]) => {
      const b = el('button', 'mswitch');
      b.type = 'button';
      b.setAttribute('role', 'switch');
      const ic = el('span', 'mswitch-ic');
      b.append(ic, el('span', 'mswitch-lb', label), el('span', 'mswitch-knob'));
      const paint = (state: boolean) => {
        b.setAttribute('aria-checked', String(state));
        b.classList.toggle('off', !state);
        ic.innerHTML = uiIcon(state ? icons[0] : icons[1]);
      };
      paint(on);
      b.addEventListener('click', () => paint(flip()));
      toggles.append(b);
    };
    toggle('Sound', info.sound, () => this.actions.sound(), ['soundOn', 'soundOff']);
    toggle('Music', info.music, () => this.actions.music(), ['musicOn', 'musicOff']);
    if (info.mouseSteer !== undefined)
      toggle('Mouse steering', info.mouseSteer, () => this.actions.mouseSteer(), ['mouseOn', 'mouseOff']);
    panel.append(el('h2', 'msettings-title', 'Settings'), toggles, aboutBlock());
    gear.addEventListener('click', (e) => {
      e.stopPropagation();
      this.setSettings(panel.classList.contains('hidden'));
    });
    const signIn = this.actions.signIn;
    if (info.canSignIn && signIn) {
      const b = el('button', 'mround msignin');
      b.type = 'button';
      b.innerHTML = uiIcon('user', '#ffffff');
      b.append(el('span', '', 'Sign in'));
      b.title = 'Sign in to keep your progress in your account';
      b.addEventListener('click', async (e) => {
        e.stopPropagation();
        b.blur();
        b.disabled = true;
        if (await signIn()) b.remove();
        else b.disabled = false;
      });
      corner.append(b);
    }
    corner.append(gear, panel);
    this.gear = gear;
    this.panel = panel;

    const head = el('div', 'mhead');
    head.append(logo);
    const dock = el('div', 'mdock');
    dock.append(plate, play, tiles);
    this.root.append(head, dock, corner);
    document.body.append(this.root);
    document.body.classList.add('menu-open');
    window.addEventListener('keydown', this.onKey, true);
    document.addEventListener('pointerdown', this.onPress, true);
    // Focus PLAY so a keyboard (or a controller mapped to Enter) starts straight away.
    requestAnimationFrame(() => play.focus({ preventScroll: true }));
  }

  get open(): boolean {
    return !this.closed;
  }

  /**
   * The part of the screen the menu leaves free for its stage (CSS pixels): right of the logo and the buttons on a
   * wide screen, between them when they're stacked on a tall one.
   */
  stageRoom(w: number, h: number): { x: number; y: number; w: number; h: number } {
    const head = this.root.querySelector('.mhead')?.getBoundingClientRect();
    const dock = this.root.querySelector('.mdock')?.getBoundingClientRect();
    if (!head || !dock) return { x: 0, y: 0, w, h };
    if (this.root.classList.contains('tall') || w < h * 0.75) {
      const y = head.bottom + 4;
      return { x: 0, y, w, h: Math.max(80, dock.top - y - 4) };
    }
    // The logo is above the figures' heads, so only the controls bound the stage on the left.
    const x = dock.right + 12;
    return { x, y: h * 0.04, w: Math.max(80, w - x - 12), h: h * 0.92 };
  }

  /** While the menu is up the game gets no keys; Space or Enter plays (unless a panel from the menu is open). */
  private onKey = (e: KeyboardEvent) => {
    if (this.closed) return;
    if (!this.panel.classList.contains('hidden')) {
      // The settings panel takes the keys: Esc (P on Playgama) closes it, Space and Enter work its switches.
      e.stopImmediatePropagation();
      if (e.code === SETTINGS_KEY.code) {
        e.preventDefault();
        this.setSettings(false);
      }
      return;
    }
    const panelOpen = !document.getElementById('modal')?.classList.contains('hidden');
    if (panelOpen || e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    e.stopImmediatePropagation();
    if (e.code === 'Space' || e.code === 'Enter' || e.code === 'NumpadEnter') {
      e.preventDefault();
      if (!e.repeat) this.play();
    }
  };

  /**
   * A press anywhere outside the settings panel closes it (the scene too, which the menu lets clicks through to).
   * Not one on the gear: its click toggles, and closing on the way down would make that click reopen the panel.
   */
  private onPress = (e: PointerEvent) => {
    const t = e.target as Node | null;
    if (t && (this.panel.contains(t) || this.gear.contains(t))) return;
    this.setSettings(false);
  };

  private setSettings(open: boolean): void {
    if (open === !this.panel.classList.contains('hidden')) return;
    this.panel.classList.toggle('hidden', !open);
    this.gear.classList.toggle('on', open);
    this.gear.setAttribute('aria-expanded', String(open));
    if (open) (this.panel.querySelector('button') as HTMLButtonElement | null)?.focus({ preventScroll: true });
    else if (document.activeElement && this.panel.contains(document.activeElement)) this.gear.focus({ preventScroll: true });
  }

  private play(): void {
    if (this.closed) return;
    this.closed = true;
    window.removeEventListener('keydown', this.onKey, true);
    document.removeEventListener('pointerdown', this.onPress, true);
    document.body.classList.remove('menu-open');
    this.root.classList.add('done');
    setTimeout(() => this.root.remove(), 450);
    this.actions.play();
  }
}
