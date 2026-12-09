// Background music: five recorded tracks (CC0, see public/audio/CREDITS.txt), one per mood: a march on the main
// menu, a bouncy loop at the base, a sunny one in the low sky, a darker one in the Storm Layer and a dreamy one at
// the Edge of Space and beyond. They stream (an <audio> element through the sound system), so nothing big loads
// before play, and only the track playing is ever fetched. Changing mood fades the old track out and the new one
// in; each track picks up where it was left, so landing doesn't restart the base tune every flight.

export type Mood = 'menu' | 'base' | 'sky' | 'storm' | 'space';

const TRACKS: Record<Mood, string> = {
  menu: 'music-menu',
  base: 'music-base',
  sky: 'music-sky',
  storm: 'music-storm',
  space: 'music-space',
};

/** How loud the music sits under the effects. */
const LEVEL = 0.32;
/** Seconds of the fade between tracks. */
const FADE = 0.45;

export class Music {
  private out: GainNode;
  /** One element plays every track: iOS lets an element play only once a press has started it, and then keeps
   * letting it, whatever it plays next. */
  private el = new Audio();
  private fader: GainNode;
  private wanted: Mood = 'base';
  private playing: Mood | null = null;
  private on = true;
  /** Where each track was left. */
  private at: Partial<Record<Mood, number>> = {};
  private switchTimer = 0;
  /** A press has started the element (browsers refuse to play music before one). */
  private unlocked = false;

  constructor(
    private ctx: AudioContext,
    dest: AudioNode,
  ) {
    this.out = ctx.createGain();
    this.out.gain.value = LEVEL;
    this.out.connect(dest);
    this.fader = ctx.createGain();
    this.fader.gain.value = 0;
    this.el.loop = true;
    this.el.preload = 'none';
    this.el.crossOrigin = 'anonymous';
    try {
      ctx.createMediaElementSource(this.el).connect(this.fader).connect(this.out);
    } catch {
      // Without the routing the element plays straight out; mute still works through pause().
    }
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') this.el.pause();
      else this.resume();
    });
  }

  /** Called inside the player's first press: the element may play from now on. */
  unlock(): void {
    if (this.unlocked) return;
    this.unlocked = true;
    this.switchTo(this.wanted, true);
  }

  setEnabled(on: boolean): void {
    this.on = on;
    this.out.gain.setTargetAtTime(on ? LEVEL : 0, this.ctx.currentTime, 0.15);
    if (on) this.resume();
    else window.setTimeout(() => !this.on && this.el.pause(), 500);
  }

  /** Which track should play: the current one fades out and this one fades in. */
  setMood(mood: Mood): void {
    if (mood === this.wanted) return;
    this.wanted = mood;
    if (this.unlocked) this.switchTo(mood, false);
  }

  private resume(): void {
    if (!this.unlocked || !this.on || document.visibilityState !== 'visible') return;
    if (this.playing !== this.wanted) this.switchTo(this.wanted, true);
    else void this.el.play().catch(() => {});
  }

  private switchTo(mood: Mood, now: boolean): void {
    const t = this.ctx.currentTime;
    clearTimeout(this.switchTimer);
    const start = () => {
      if (this.playing) this.at[this.playing] = this.el.currentTime;
      this.playing = mood;
      const url = new URL(`audio/${TRACKS[mood]}.mp3`, document.baseURI).href;
      if (this.el.src !== url) {
        this.el.src = url;
        const from = this.at[mood] ?? 0;
        if (from) this.el.addEventListener('loadedmetadata', () => (this.el.currentTime = from % (this.el.duration || Infinity)), { once: true });
      }
      if (this.on && document.visibilityState === 'visible') void this.el.play().catch(() => {});
      const t1 = this.ctx.currentTime;
      this.fader.gain.cancelScheduledValues(t1);
      this.fader.gain.setValueAtTime(0, t1);
      this.fader.gain.linearRampToValueAtTime(1, t1 + FADE);
    };
    if (mood === this.playing) {
      // Back to the track still playing (the mood flicked away and back): just fade it in again.
      this.fader.gain.cancelScheduledValues(t);
      this.fader.gain.setValueAtTime(this.fader.gain.value, t);
      this.fader.gain.linearRampToValueAtTime(1, t + FADE);
      if (this.on && document.visibilityState === 'visible') void this.el.play().catch(() => {});
      return;
    }
    if (now || !this.playing) {
      start();
      return;
    }
    // Fade the old track out first, then swap.
    this.fader.gain.cancelScheduledValues(t);
    this.fader.gain.setValueAtTime(this.fader.gain.value, t);
    this.fader.gain.linearRampToValueAtTime(0, t + FADE);
    this.switchTimer = window.setTimeout(start, FADE * 1000);
  }
}
