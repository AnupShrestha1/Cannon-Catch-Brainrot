// The landing menu for returning players, a title screen over its own stage (menuScene.ts): the logo, who you are
// and how your collection is going, big stacked buttons (PLAY, Collection, Customize) and small sound and music
// buttons. One click (or Space / Enter) on PLAY and you're in: CrazyGames allows at most one click before
// gameplay, and new players skip the menu altogether and land straight in the tutorial.

export interface MenuInfo {
  name: string;
  best: string;
  income: string;
  rebirths: number;
  collected: number;
  total: number;
  sound: boolean;
  music: boolean;
}

export interface MenuActions {
  play(): void;
  /** Open the collection book / the profile editor over the menu. */
  book(): void;
  profile(): void;
  /** Toggle and return the new state (true = on). */
  sound(): boolean;
  music(): boolean;
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
};

const ICONS = {
  play: '<svg viewBox="0 0 24 24"><path d="M7 4.5v15l12.5-7.5z"/></svg>',
  book: '<svg viewBox="0 0 24 24"><path d="M3 5.5c3-1 6-1 8.5 1v13c-2.5-2-5.5-2-8.5-1z"/><path d="M21 5.5c-3-1-6-1-8.5 1v13c2.5-2 5.5-2 8.5-1z"/></svg>',
  profile:
    '<svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="4.2"/><path d="M3.8 20.5c.8-4.4 4.2-6.6 8.2-6.6s7.4 2.2 8.2 6.6z"/></svg>',
};

export class Menu {
  private root = el('div');
  private closed = false;

  constructor(info: MenuInfo, private actions: MenuActions) {
    this.root.id = 'menu';
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-label', 'Cannon Catch Brainrot');

    const logo = el('h1', 'menu-logo');
    logo.append(el('span', 'l1', 'Cannon'), el('span', 'l2', 'Catch'), el('span', 'l3', 'Brainrot'));

    // Who you are, and how far your collection has come.
    const card = el('div', 'menu-player');
    const who = el('div', 'menu-who');
    who.append(el('b', '', info.name || 'Player'), el('span', '', info.rebirths > 0 ? `Rebirth ${info.rebirths}` : `Best ${info.best}`));
    const bar = el('div', 'menu-bar');
    const fill = el('i');
    fill.style.width = `${Math.round((info.collected / Math.max(1, info.total)) * 100)}%`;
    bar.append(fill);
    const meta = el('div', 'menu-meta');
    meta.append(el('span', '', `Collection ${info.collected}/${info.total}`), el('span', '', info.income !== '0' ? `💰 ${info.income}/s` : ''));
    card.append(who, bar, meta);

    const buttons = el('div', 'menu-buttons');
    const big = (cls: string, icon: string, label: string, sub: string, run: () => void) => {
      const b = el('button', `menu-btn ${cls}`);
      b.type = 'button';
      const ic = el('span', 'ic');
      ic.innerHTML = icon;
      const text = el('span', 'tx');
      text.append(el('span', 'lb', label));
      if (sub) text.append(el('span', 'sub', sub));
      b.append(ic, text);
      b.addEventListener('click', () => {
        b.blur();
        run();
      });
      buttons.append(b);
      return b;
    };
    const play = big('play', ICONS.play, 'PLAY', 'Space', () => this.play());
    big('book', ICONS.book, 'COLLECTION', `${info.collected}/${info.total}`, () => this.actions.book());
    big('profile', ICONS.profile, 'CUSTOMIZE', '', () => this.actions.profile());

    const icons = el('div', 'menu-icons');
    const toggle = (label: string, on: boolean, glyphs: [string, string], flip: () => boolean) => {
      const b = el('button', 'menu-icon');
      b.type = 'button';
      const paint = (state: boolean) => {
        b.textContent = state ? glyphs[0] : glyphs[1];
        b.setAttribute('aria-label', `${label} ${state ? 'on' : 'off'}`);
        b.title = `${label} ${state ? 'on' : 'off'}`;
        b.classList.toggle('off', !state);
      };
      paint(on);
      b.addEventListener('click', () => {
        paint(flip());
        b.blur();
      });
      icons.append(b);
    };
    toggle('Sound', info.sound, ['🔊', '🔇'], () => this.actions.sound());
    toggle('Music', info.music, ['🎵', '🔕'], () => this.actions.music());

    const solo = el('p', 'menu-solo', 'Single-player · your neighbours are 🤖 bots');

    const panel = el('div', 'menu-panel');
    const top = el('div', 'menu-top');
    top.append(logo, card);
    const bottom = el('div', 'menu-bottom');
    bottom.append(buttons, icons, solo);
    panel.append(top, bottom);
    this.root.append(el('div', 'menu-shade'), panel);
    document.body.append(this.root);
    document.body.classList.add('menu-open');
    window.addEventListener('keydown', this.onKey, true);
    // Focus PLAY so a keyboard (or a controller mapped to Enter) starts straight away.
    requestAnimationFrame(() => play.focus({ preventScroll: true }));
  }

  get open(): boolean {
    return !this.closed;
  }

  /**
   * The part of the screen the menu leaves free for its stage (CSS pixels): right of the panel on a wide screen,
   * between the title and the buttons when they're stacked on a tall one.
   */
  stageRoom(w: number, h: number): { x: number; y: number; w: number; h: number } {
    const top = this.root.querySelector('.menu-top')?.getBoundingClientRect();
    const bottom = this.root.querySelector('.menu-bottom')?.getBoundingClientRect();
    const panel = this.root.querySelector('.menu-panel')?.getBoundingClientRect();
    if (!top || !bottom || !panel) return { x: 0, y: 0, w, h };
    if (panel.width < w * 0.7) {
      const x = panel.right + 16;
      return { x, y: h * 0.06, w: Math.max(80, w - x - 16), h: h * 0.88 };
    }
    const y = top.bottom + 4;
    return { x: 0, y, w, h: Math.max(80, bottom.top - y - 4) };
  }

  /** While the menu is up the game gets no keys; Space or Enter plays (unless a panel from the menu is open). */
  private onKey = (e: KeyboardEvent) => {
    if (this.closed) return;
    const panelOpen = !document.getElementById('modal')?.classList.contains('hidden');
    if (panelOpen || e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    e.stopImmediatePropagation();
    if (e.code === 'Space' || e.code === 'Enter' || e.code === 'NumpadEnter') {
      e.preventDefault();
      if (!e.repeat) this.play();
    }
  };

  private play(): void {
    if (this.closed) return;
    this.closed = true;
    window.removeEventListener('keydown', this.onKey, true);
    document.body.classList.remove('menu-open');
    this.root.classList.add('done');
    setTimeout(() => this.root.remove(), 450);
    this.actions.play();
  }
}
