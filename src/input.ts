// One input layer for mouse, keyboard and touch.
// Desktop: hold Space or the mouse to charge, steer with A/D or the arrows (or the mouse, if Mouse steering is on
// in Settings), Space or click opens the chute.
// Touch: hold anywhere to charge, drag to steer, the on-screen button opens the chute.
// At the base: WASD or the arrows walk, dragging the mouse turns the camera, E uses the slot underfoot or
// the gacha machine, B opens the backpack and Space heads to the cannon. On touch, a drag that starts on the left of
// the screen is a joystick and a drag on the right turns the camera; on-screen buttons do the rest.

export type SteerMode = 'mouse' | 'keys' | 'touch';

/** Whether a wheel turn over `target` scrolls a panel under it (one with room to scroll in that direction). */
function scrollsInside(target: EventTarget | null, deltaY: number): boolean {
  for (let el = target instanceof Element ? target : null; el && el !== document.body; el = el.parentElement) {
    const style = getComputedStyle(el);
    if (!/(auto|scroll)/.test(style.overflowY) || el.scrollHeight <= el.clientHeight) continue;
    if (deltaY < 0 ? el.scrollTop > 0 : el.scrollTop + el.clientHeight < el.scrollHeight - 1) return true;
  }
  return false;
}

/** A press on the game surface, followed until release to tell taps from drags. */
interface Gesture {
  touch: boolean;
  startX: number;
  startY: number;
  lastX: number;
  lastY: number;
  kind: 'none' | 'stick' | 'orbit';
}

/** Pixels a press can move and still count as a tap. */
const TAP_SLOP = 10;
/** Pixels of joystick drag for full speed. */
const STICK_RANGE = 60;

export class Input {
  /** True while Space, the mouse button or a finger is held on the game. */
  actionDown = false;
  mouseX = 0.5;
  mode: SteerMode = 'keys';
  /** The Mouse steering setting: only then does moving the mouse steer in flight and aim the cannon. */
  private mouseSteers = false;
  isTouch = false;
  onGesture: () => void = () => {};
  /** The touch joystick at the base: where it started on screen, and its direction (x right, y up, length ≤ 1). */
  readonly stick = { active: false, originX: 0, originY: 0, x: 0, y: 0 };

  private pressed = false;
  private spacePressed = false;
  private tap: { x: number; y: number } | null = null;
  private chute = false;
  private touchDx = 0;
  private orbitDx = 0;
  private orbitDy = 0;
  private touchId = -1;
  /** Where the steering finger is across the screen (0 left, 1 right), and whether it's down. */
  touchX = 0.5;
  /** Where the steering finger first touched down (pixels): the centre of the floating flight joystick. */
  touchOriginX = 0;
  touchOriginY = 0;
  /** Where the steering finger is now (pixels). */
  touchPx = 0;
  get touchHeld(): boolean {
    return this.touchId >= 0;
  }
  private lastTouchX = 0;
  private gestures = new Map<number, Gesture>();
  private keys = new Set<string>();
  /** Keys pressed since last consumed, for one-shot actions. */
  private taps = new Set<string>();

  constructor(surface: HTMLElement) {
    // iOS Safari: a finger held and dragged on the game could be taken over by Safari's own gestures (long-press,
    // page scroll and bounce), which cancel the pointer partway through, so steering in flight stopped answering.
    // Claiming the touch here keeps every press and drag on the game ours. Pointer events still fire as usual; only
    // the game surface does this, so buttons and scrolling panels keep their normal touch behaviour.
    const claim = (e: TouchEvent) => {
      if (e.cancelable) e.preventDefault();
    };
    surface.addEventListener('touchstart', claim, { passive: false });
    surface.addEventListener('touchmove', claim, { passive: false });
    surface.addEventListener('pointerdown', (e) => {
      this.onGesture();
      const touch = e.pointerType === 'touch';
      if (touch) {
        this.isTouch = true;
        this.mode = 'touch';
        if (this.touchId < 0) {
          this.touchId = e.pointerId;
          this.lastTouchX = e.clientX;
          this.touchX = e.clientX / window.innerWidth;
          this.touchOriginX = this.touchPx = e.clientX;
          this.touchOriginY = e.clientY;
        }
      } else {
        this.mouseX = e.clientX / window.innerWidth;
        this.chute = true;
      }
      // Keep this finger's moves coming to the game even when it slides over a HUD element.
      try {
        surface.setPointerCapture(e.pointerId);
      } catch {
        // Not capturable (already lifted): the window listeners still see it.
      }
      this.gestures.set(e.pointerId, { touch, startX: e.clientX, startY: e.clientY, lastX: e.clientX, lastY: e.clientY, kind: 'none' });
      this.actionDown = true;
      this.pressed = true;
    });
    window.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch') {
        if (e.pointerId === this.touchId) {
          this.touchDx += e.clientX - this.lastTouchX;
          this.lastTouchX = e.clientX;
          this.touchX = e.clientX / window.innerWidth;
          this.touchPx = e.clientX;
        }
      } else {
        this.mouseX = e.clientX / window.innerWidth;
        if (this.mouseSteers) this.mode = 'mouse';
      }
      const g = this.gestures.get(e.pointerId);
      if (g) this.drag(g, e.clientX, e.clientY);
    });
    const release = (e: PointerEvent) => {
      const g = this.gestures.get(e.pointerId);
      if (g) {
        if (g.kind === 'none') this.tap = { x: e.clientX, y: e.clientY };
        if (g.kind === 'stick') this.stick.active = false;
        this.gestures.delete(e.pointerId);
      }
      if (e.pointerType === 'touch' && e.pointerId !== this.touchId) return;
      this.touchId = -1;
      this.actionDown = false;
    };
    window.addEventListener('pointerup', release);
    window.addEventListener('pointercancel', release);

    window.addEventListener('keydown', (e) => {
      // Typing in a text field never moves, fires or uses anything.
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.code === 'Space') {
        e.preventDefault();
        if (e.repeat) return;
        this.onGesture();
        this.actionDown = true;
        this.pressed = true;
        this.spacePressed = true;
        this.chute = true;
        return;
      }
      if (e.code === 'Tab') e.preventDefault();
      if (!e.repeat) this.taps.add(e.code);
      if (['KeyA', 'KeyD', 'ArrowLeft', 'ArrowRight'].includes(e.code)) this.mode = 'keys';
      if (['KeyA', 'KeyD', 'KeyW', 'KeyS', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.code)) {
        if (e.code.startsWith('Arrow')) e.preventDefault();
        this.keys.add(e.code);
      }
    });
    window.addEventListener('keyup', (e) => {
      if (e.code === 'Space') {
        e.preventDefault();
        this.actionDown = false;
      }
      this.keys.delete(e.code);
    });
    window.addEventListener('blur', () => this.reset());
    // The mouse wheel never scrolls the page round the game (a portal's page, when it's in an iframe); it only
    // scrolls a panel that can scroll that way.
    window.addEventListener(
      'wheel',
      (e) => {
        if (!scrollsInside(e.target, e.deltaY)) e.preventDefault();
      },
      { passive: false },
    );
  }

  /** Turns Mouse steering on or off; off hands steering to the keys straight away. */
  setMouseSteer(on: boolean): void {
    this.mouseSteers = on;
    if (this.mode !== 'touch') this.mode = on ? 'mouse' : 'keys';
  }

  /** Lets go of everything held or pressed (pausing, an ad break, the window losing focus). */
  reset(): void {
    this.keys.clear();
    this.gestures.clear();
    this.taps.clear();
    this.stick.active = false;
    this.actionDown = false;
    this.pressed = false;
    this.spacePressed = false;
    this.chute = false;
    this.steerButtons.left = this.steerButtons.right = false;
  }

  /** Once a press moves past TAP_SLOP it becomes a drag: a joystick on the left half for touch, else the camera. */
  private drag(g: Gesture, x: number, y: number): void {
    const dx = x - g.startX;
    const dy = y - g.startY;
    if (g.kind === 'none' && Math.hypot(dx, dy) > TAP_SLOP) {
      g.kind = g.touch && g.startX < window.innerWidth * 0.45 ? 'stick' : 'orbit';
      if (g.kind === 'stick') {
        this.stick.active = true;
        this.stick.originX = g.startX;
        this.stick.originY = g.startY;
      }
    }
    if (g.kind === 'orbit') {
      this.orbitDx += x - g.lastX;
      this.orbitDy += y - g.lastY;
    }
    if (g.kind === 'stick') {
      const len = Math.hypot(dx, dy);
      const scale = len > STICK_RANGE ? 1 / len : 1 / STICK_RANGE;
      this.stick.x = dx * scale;
      this.stick.y = -dy * scale;
    }
    g.lastX = x;
    g.lastY = y;
  }

  /** The on-screen ◀ ▶ buttons on phones (in flight): held like A and D. */
  readonly steerButtons = { left: false, right: false };

  /** -1 to 1 from the ◀ ▶ buttons, while one is held. */
  get buttonAxis(): number {
    return (this.steerButtons.right ? 1 : 0) - (this.steerButtons.left ? 1 : 0);
  }

  /** -1 to 1 from A/D or the arrow keys. */
  get axis(): number {
    const right = this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0;
    const left = this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0;
    return right - left;
  }

  /** -1 to 1 from W/S or the up/down arrows; up is +1. */
  get axisY(): number {
    const up = this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0;
    const down = this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0;
    return up - down;
  }

  /** True once per press of a key, e.g. 'KeyE' or 'Digit3'. */
  consumeKey(code: string): boolean {
    return this.taps.delete(code);
  }

  /** Drops one-shot presses nobody read this frame, so they don't fire later. */
  endFrame(): void {
    this.taps.clear();
  }

  requestChute(): void {
    this.chute = true;
  }

  consumePressed(): boolean {
    const v = this.pressed;
    this.pressed = false;
    return v;
  }

  /** The on-screen JUMP button on touch screens: the same as pressing Space. */
  pressJump(): void {
    this.spacePressed = true;
  }

  /** Like consumePressed, but only for Space, so a tap on the base isn't read as a launch. */
  consumeSpace(): boolean {
    const v = this.spacePressed;
    this.spacePressed = false;
    return v;
  }

  /** Screen position of the last tap or click: a press released without dragging. */
  consumeTap(): { x: number; y: number } | null {
    const v = this.tap;
    this.tap = null;
    return v;
  }

  consumeChute(): boolean {
    const v = this.chute;
    this.chute = false;
    return v;
  }

  consumeTouchDx(): number {
    const v = this.touchDx;
    this.touchDx = 0;
    return v;
  }

  /** Horizontal pixels dragged to turn the base camera since last read. */
  /** Vertical camera drag since the last call, in pixels (down is positive). */
  consumeOrbitDy(): number {
    const v = this.orbitDy;
    this.orbitDy = 0;
    return v;
  }

  consumeOrbitDx(): number {
    const v = this.orbitDx;
    this.orbitDx = 0;
    return v;
  }
}
