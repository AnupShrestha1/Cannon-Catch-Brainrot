// The settings window (the corner gear, or Esc). It opens over the game without stopping it (flights, bots and
// income carry on behind), and shows: RESUME and MAIN MENU (at the base or in the cannon) as two big buttons, a How to play button that opens the
// controls, the sound and music
// switches (and Mouse steering on a computer), and a small "i" in the corner for the About note. Esc, Space, Enter or CONTINUE closes it.
import { uiIcon, type UiIcon } from './uiIcons';
import { SETTINGS_KEY } from './platform';

export interface PauseOptions {
  mobile: boolean;
  sound: boolean;
  music: boolean;
  /** Whether the mouse steers in flight and aims the cannon (computers only; A/D or the arrows otherwise). */
  mouseSteer: boolean;
  /** Show a Sign in button (Playgama, where the platform has accounts and the player isn't signed in). */
  canSignIn?: boolean;
}

export interface PauseActions {
  resume(): void;
  /** Toggle and return the new state (true = on). */
  sound(): boolean;
  music(): boolean;
  mouseSteer(): boolean;
  /** Back to the main menu; the button only shows when this is given (at the base or in the cannon). */
  menu?: () => void;
  /** Opens the platform's sign-in; resolves true once signed in. */
  signIn?: () => Promise<boolean>;
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
};

const desktop = (mouseSteer: boolean): [string, string][] => [
  ['Walk', 'WASD or arrow keys'],
  ['Look around', 'Drag with the mouse'],
  ['Use, pull, merge', 'E'],
  ['Launch', 'F, or the Launch button'],
  ['Charge and fire', 'Hold and release Space or the mouse'],
  ['Aim and steer', mouseSteer ? 'Mouse, or A / D' : 'A / D or arrow keys (mouse: switch on Mouse steering)'],
  ['Parachute', 'Space or click'],
  ['Backpack · Emotes · Mute', 'B · G · M'],
];

const TOUCH: [string, string][] = [
  ['Walk', 'Drag on the left side'],
  ['Look around', 'Drag on the right side'],
  ['Use, pull, merge', 'The action button'],
  ['Charge and fire', 'Hold and release anywhere'],
  ['Steer', 'Hold and drag left or right'],
  ['Parachute', 'The PARACHUTE button'],
];

/**
 * About the game, shared by the pause screen and the title screen's settings: where
 * progress lives, and credit for the open-source parts (full licence texts ship beside the game in licenses.txt).
 * Folded to its heading until clicked, so it doesn't take space from the rest.
 */
export function aboutBlock(): HTMLDetailsElement {
  const about = el('details', 'pause-about');
  about.append(
    el('summary', '', 'About'),
    el('span', '', 'Your progress saves automatically.'),
    el('small', 'pause-credits', 'Made with three.js (MIT). Fonts: Lilita One and Fredoka (SIL Open Font License).'),
  );
  return about;
}

export class PauseMenu {
  private root = el('div');
  private closed = false;

  constructor(options: PauseOptions, private actions: PauseActions) {
    this.root.id = 'pause';
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-label', 'Settings');

    const card = el('div', 'pause-card');
    const title = el('h2', 'pause-title', 'SETTINGS');

    // The two big buttons, the same size one under the other: RESUME, then MAIN MENU (when allowed).
    const bigButton = (cls: string, icon: string, label: string, key?: string) => {
      const b = el('button', `pause-resume ${cls}`);
      b.type = 'button';
      const row = el('span', 'pause-resume-row');
      row.innerHTML = icon;
      row.append(label);
      b.append(row);
      if (key && !options.mobile) b.append(el('span', 'key', key));
      return b;
    };
    const resume = bigButton('', uiIcon('play', '#ffffff'), 'CONTINUE', SETTINGS_KEY.label);
    resume.addEventListener('click', () => this.close());
    const buttons: HTMLElement[] = [resume];
    const toMenu = this.actions.menu;
    if (toMenu) {
      const menu = bigButton('pause-menu', uiIcon('home', '#ffffff'), 'MAIN MENU');
      menu.addEventListener('click', () => {
        if (this.dismiss()) toMenu();
      });
      buttons.push(menu);
    }

    // How to play: a button that opens the controls for this device in a card under it (beside it on short screens).
    const howtoBtn = el('button', 'pause-howto-btn', 'How to play');
    howtoBtn.type = 'button';
    howtoBtn.setAttribute('aria-controls', 'pauseHowto');
    howtoBtn.setAttribute('aria-expanded', 'false');
    const howto = el('section', 'pause-howto hidden');
    howto.id = 'pauseHowto';
    howto.setAttribute('aria-label', 'How to play');
    const controls = el('dl', 'pause-controls');
    const fill = (mouseSteer: boolean) =>
      controls.replaceChildren(
        ...(options.mobile ? TOUCH : desktop(mouseSteer)).flatMap(([what, how]) => [el('dt', '', what), el('dd', '', how)]),
      );
    fill(options.mouseSteer);
    howto.append(controls);
    howtoBtn.addEventListener('click', () => {
      const open = howto.classList.toggle('hidden') === false;
      howtoBtn.setAttribute('aria-expanded', String(open));
      card.classList.toggle('howto-open', open);
      howtoBtn.blur();
    });

    const toggles = el('div', 'pause-toggles');
    const toggle = (label: string, on: boolean, icons: [UiIcon, UiIcon], flip: () => boolean, cls = '') => {
      const b = el('button', `pause-toggle ${cls}`.trim());
      b.type = 'button';
      const paint = (state: boolean) => {
        b.innerHTML = uiIcon(state ? icons[0] : icons[1]);
        b.append(`${label} ${state ? 'on' : 'off'}`);
        b.classList.toggle('off', !state);
        b.setAttribute('aria-pressed', String(state));
      };
      paint(on);
      b.addEventListener('click', () => {
        paint(flip());
        b.blur();
      });
      toggles.append(b);
    };
    toggle('Sound', options.sound, ['soundOn', 'soundOff'], () => this.actions.sound());
    toggle('Music', options.music, ['musicOn', 'musicOff'], () => this.actions.music());
    // Phones and tablets steer by touch, so the mouse switch is for computers only (a full-width row under the two).
    if (!options.mobile)
      toggle(
        'Mouse steering',
        options.mouseSteer,
        ['mouseOn', 'mouseOff'],
        () => {
          const on = this.actions.mouseSteer();
          fill(on);
          return on;
        },
        'wide',
      );

    const signIn = this.actions.signIn;
    if (options.canSignIn && signIn) {
      const b = el('button', 'pause-toggle wide pause-signin');
      b.type = 'button';
      b.innerHTML = uiIcon('user');
      b.append('Sign in to save to your account');
      b.addEventListener('click', async () => {
        b.blur();
        b.disabled = true;
        if (await signIn()) b.remove();
        else b.disabled = false;
      });
      toggles.append(b);
    }

    // About: a small round "i" in the corner; tapping it opens a bubble with the save note and credits.
    const info = el('div', 'pause-info');
    const bubble = el('div', 'pause-info-bubble hidden');
    bubble.id = 'pauseInfo';
    bubble.setAttribute('role', 'note');
    bubble.append(
      el('b', '', 'Your progress saves automatically.'),
      el('small', 'pause-credits', 'Made with three.js (MIT). Fonts: Lilita One and Fredoka (SIL Open Font License).'),
    );
    const infoBtn = el('button', 'pause-info-btn', 'i');
    infoBtn.type = 'button';
    infoBtn.setAttribute('aria-label', 'About this game');
    infoBtn.setAttribute('aria-controls', 'pauseInfo');
    infoBtn.setAttribute('aria-expanded', 'false');
    infoBtn.addEventListener('click', () => {
      const open = bubble.classList.toggle('hidden') === false;
      infoBtn.setAttribute('aria-expanded', String(open));
      infoBtn.blur();
    });
    info.append(bubble, infoBtn);

    card.append(title, ...buttons, howtoBtn, howto, toggles);
    this.root.append(card, info);
    document.body.append(this.root);
    window.addEventListener('keydown', this.onKey, true);
    requestAnimationFrame(() => resume.focus({ preventScroll: true }));
  }

  /** While it's open the game gets no keys; Esc, Space or Enter closes it. */
  private onKey = (e: KeyboardEvent) => {
    if (this.closed) return;
    e.stopImmediatePropagation();
    if ([SETTINGS_KEY.code, 'Space', 'Enter', 'NumpadEnter'].includes(e.code)) {
      e.preventDefault();
      if (!e.repeat) this.close();
    }
  };

  private close(): void {
    if (this.dismiss()) this.actions.resume();
  }

  /** Takes the pause screen down; false if it already was. */
  private dismiss(): boolean {
    if (this.closed) return false;
    this.closed = true;
    window.removeEventListener('keydown', this.onKey, true);
    this.root.remove();
    return true;
  }
}
