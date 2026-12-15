// Sound effects and voices from recorded files (CC0: Kenney's sound packs and OpenGameArt, listed in
// public/audio/CREDITS.txt), played through Web Audio so they can be layered, pitched and faded. The short
// effects are fetched and decoded behind the loading screen; the music streams (music.ts).
import { Music, type Mood } from './music';

/** How far ahead (seconds) a booked sound is started before it plays; timers can run a little late. */
const LOOKAHEAD = 0.25;

/** Every effect file in public/audio (without .mp3). */
const SOUNDS = [
  'step1', 'step2', 'step3', 'click', 'pluck', 'pluck2', 'glass', 'tick', 'metalclick', 'coins', 'coins2', 'knock',
  'latch', 'softthud', 'card', 'cardslide', 'phaserup', 'powerup', 'slime', 'open', 'confirm', 'confirm2', 'error',
  'switch', 'punch', 'cloth', 'plate', 'forcefield', 'metal', 'twotone', 'threetone', 'explosion', 'cannon',
  'cannonbig', 'bang1', 'bang2', 'fwlaunch', 'swish1', 'swish2', 'boing', 'boing2', 'gulp', 'gulp2', 'whoop', 'v1',
  'v2', 'v3', 'v4', 'j_rare', 'j_epic', 'j_legend', 'j_mythic', 'j_zone', 'j_rebirth', 'j_level', 'j_unlock', 'wind',
] as const;
type Sound = (typeof SOUNDS)[number];

interface PlayOptions {
  /** Volume (1 = as recorded, before the master level). */
  gain?: number;
  /** Playback speed: above 1 is higher and shorter. */
  rate?: number;
  delay?: number;
  /** A low-pass filter's cutoff (Hz), for distant or muffled sounds. */
  lowpass?: number;
  /** Where to send it (the master by default). */
  to?: AudioNode;
}

/** A little random variety in pitch, so repeated sounds don't sound copied. */
const vary = (amount = 0.06) => 1 + (Math.random() * 2 - 1) * amount;

export class Sfx {
  /** The audio engine sounds play through: set on the first press, so nothing plays (or queues up) before it. */
  private ctx: AudioContext | null = null;
  /** The engine, built ahead of time behind the loading screen. */
  private built: AudioContext | null = null;
  private master!: GainNode;
  private windGain!: GainNode;
  private windFilter!: BiquadFilterNode;
  private windOn = false;
  private buffers = new Map<Sound, AudioBuffer>();
  private muted = false;
  private music: Music | null = null;
  private musicOn = true;
  private mood: Mood = 'base';

  /** Browsers only let audio play after a user gesture: the first press starts it (and resumes it after a pause). */
  unlock(): void {
    if (!this.built) this.prepare();
    const ctx = (this.ctx = this.built);
    if (!ctx) return;
    this.music?.unlock();
    if (ctx.state === 'running') return;
    void ctx.resume();
    // iOS Safari also wants a sound started inside the gesture itself: one silent sample.
    const blip = ctx.createBufferSource();
    blip.buffer = ctx.createBuffer(1, 1, ctx.sampleRate);
    blip.connect(ctx.destination);
    blip.start();
  }

  /**
   * Builds the audio engine ahead of time, paused (browsers allow that before a gesture), and starts fetching and
   * decoding the effects behind the loading screen. Creating the engine takes a quarter to half a second, so it's
   * done there, not on the player's first tap.
   */
  prepare(): void {
    if (this.built) return;
    const Ctor =
      window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    let ctx: AudioContext;
    try {
      ctx = new Ctor();
    } catch {
      // Some browsers refuse a sound context before a press (or after too many): the first press tries again.
      return;
    }
    this.built = ctx;
    // No sound from a hidden page (another tab, the app in the background): the context sleeps until it's back.
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') void ctx.suspend().catch(() => {});
      else if (this.ctx) void ctx.resume().catch(() => {});
    });
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.5;
    this.master.connect(ctx.destination);

    // Wind while flying: a recorded wind loop, louder and brighter the faster the fall.
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'lowpass';
    this.windFilter.frequency.value = 800;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    this.windFilter.connect(this.windGain).connect(this.master);

    for (const name of SOUNDS) void this.load(ctx, name);

    this.music = new Music(ctx, this.master);
    this.music.setEnabled(this.musicOn);
    this.music.setMood(this.mood);
  }

  private async load(ctx: AudioContext, name: Sound): Promise<void> {
    try {
      const res = await fetch(new URL(`audio/${name}.mp3`, document.baseURI).href);
      if (!res.ok) return;
      const data = await res.arrayBuffer();
      // Older Safari only has the callback form.
      const buffer = await new Promise<AudioBuffer>((resolve, reject) => {
        const p = ctx.decodeAudioData(data, resolve, reject);
        if (p) p.then(resolve, reject);
      });
      this.buffers.set(name, buffer);
      if (name === 'wind') this.startWind(ctx, buffer);
    } catch (err) {
      // A missing or undecodable sound is silent; the game goes on.
      console.warn(`Sound ${name} failed to load`, err);
    }
  }

  private startWind(ctx: AudioContext, buffer: AudioBuffer): void {
    if (this.windOn) return;
    this.windOn = true;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    // MP3 pads the start and end with a few milliseconds of silence: loop inside them so there's no gap.
    src.loopStart = 0.06;
    src.loopEnd = Math.max(0.2, buffer.duration - 0.06);
    src.connect(this.windFilter);
    src.start(0, 0.06);
  }

  /** Background music on or off (the master mute silences it too). */
  setMusic(on: boolean): void {
    this.musicOn = on;
    this.music?.setEnabled(on);
  }

  /** Which music track fits what's happening. */
  setMood(mood: Mood): void {
    this.mood = mood;
    this.music?.setMood(mood);
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.ctx) this.master.gain.setTargetAtTime(muted ? 0 : 0.5, this.ctx.currentTime, 0.05);
    // Back from an ad (or a platform pause) the browser may have suspended the sound: wake it now rather than on the
    // player's next tap. Browsers that need a gesture simply keep it suspended until then.
    if (!muted && this.ctx && this.ctx.state === 'suspended' && document.visibilityState === 'visible') void this.ctx.resume().catch(() => {});
  }

  /**
   * A brainrot's voice: a silly babble of recorded vocal blips, one per syllable of its name, sung up and down.
   * Each name gets its own pitch and rhythm, and rarer brainrots sing lower and slower with a little echo.
   */
  chant(name: string, rarity = 0): void {
    const ctx = this.ctx;
    if (!ctx || this.muted) return;
    // A stable seed from the name, so each character always sounds the same.
    let seed = 0;
    for (const ch of name) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
    const rnd = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    const syllables = name.toLowerCase().match(/[^aeiou\s]*[aeiou]+/g)?.slice(0, 8) ?? ['ba'];
    const base = 1.05 + rnd() * 0.35 - rarity * 0.07;
    const beat = 0.12 + rnd() * 0.04 + rarity * 0.01;
    const out = ctx.createGain();
    out.gain.value = 0.9;
    // Rarer voices get a short echo, for a bit of grandeur.
    if (rarity >= 3) {
      const delay = ctx.createDelay();
      delay.delayTime.value = 0.13;
      const fb = ctx.createGain();
      fb.gain.value = 0.28;
      out.connect(delay).connect(fb).connect(delay);
      fb.connect(this.master);
    }
    out.connect(this.master);
    const blips: Record<string, Sound> = { a: 'v1', e: 'v4', i: 'v4', o: 'v2', u: 'v3' };
    syllables.forEach((syl, i) => {
      const vowel = syl.match(/[aeiou]/)?.[0] ?? 'a';
      // A sing-song contour: up through the name, a lift on the stressed syllable, down at the end.
      const last = i === syllables.length - 1;
      const step = [0, 3, 5, 3, 7, 5, 3, 0][i % 8] + (i === 1 ? 2 : 0) - (last ? 4 : 0);
      const rate = Math.max(0.5, base * Math.pow(2, step / 12) * (0.97 + rnd() * 0.06));
      this.play(blips[vowel] ?? 'v1', { rate, gain: 0.8, delay: 0.02 + i * beat, to: out });
    });
  }

  /** A soft footstep. Kept very quiet. */
  step(): void {
    this.play((['step1', 'step2', 'step3'] as const)[Math.floor(Math.random() * 3)], { gain: 0.35, rate: vary(0.08) });
  }

  /** A UI click. */
  click(): void {
    this.play('click', { gain: 0.6, rate: vary(0.04) });
  }

  /** A gacha capsule popping open. */
  capsule(): void {
    this.play('pluck', { gain: 0.8, rate: 1.1 });
    this.play('glass', { gain: 0.35, rate: 1.3, delay: 0.06 });
  }

  /** The machine's crank turning while a pull spins up: a soft ratchet. */
  crank(seconds: number): void {
    for (let t = 0; t < seconds; t += 0.11) this.play('metalclick', { gain: 0.25, rate: vary(0.1) * 1.2, delay: t });
  }

  /**
   * A gacha machine spinning: a coin clunks in, the crank ratchets faster and faster then slows (a prize wheel's
   * clicks), capsules knock about inside, and a ka-chunk drops the capsule at the end. A big prize (Epic or better)
   * adds a rising shimmer to tease it. `vol` scales it for someone else's machine across town.
   */
  gachaSpin(seconds: number, ten = false, big = false, vol = 1): void {
    if (!this.ctx || vol <= 0.02) return;
    const far = vol < 0.9 ? 1800 + vol * 6000 : undefined;
    this.play('coins', { gain: 0.6 * vol, lowpass: far });
    // Ratchet clicks: gaps shrink to the middle of the spin, then stretch out again as it slows.
    let t = 0.18;
    while (t < seconds) {
      const u = t / seconds;
      const gap = 0.045 + 0.13 * Math.pow(Math.abs(u - 0.45) * 1.8, 1.6);
      this.play('tick', { gain: 0.35 * vol, rate: vary(0.1), delay: t, lowpass: far });
      t += gap;
    }
    // Capsules knocking about inside.
    const knocks = ten ? 14 : 8;
    for (let i = 0; i < knocks; i++)
      this.play('knock', { gain: 0.25 * vol, rate: 1.2 + Math.random() * 0.6, delay: 0.2 + Math.random() * (seconds - 0.4), lowpass: far });
    // Ka-chunk: the capsule drops out.
    this.play('latch', { gain: 0.7 * vol, delay: seconds, lowpass: far });
    this.play('softthud', { gain: 0.5 * vol, delay: seconds + 0.02, lowpass: far });
    if (big) this.play('phaserup', { gain: 0.35 * vol, delay: seconds * 0.5, lowpass: far });
  }

  /** A card flipping over. */
  flip(): void {
    this.play('card', { gain: 0.7, rate: vary(0.05) });
  }

  /** A fanfare for a big reveal, grander the rarer: Rare a light jingle up to Mythic's big hit with a boom. */
  fanfare(rarity: number): void {
    if (rarity < 2) return;
    const jingle: Sound = rarity >= 5 ? 'j_mythic' : rarity === 4 ? 'j_legend' : rarity === 3 ? 'j_epic' : 'j_rare';
    this.play(jingle, { gain: 0.8 });
    if (rarity >= 4) this.sparkle();
    if (rarity >= 5) this.play('explosion', { gain: 0.6 });
  }

  /** The suspense before a Legendary or Mythic card turns: a rising whoosh. */
  suspense(): void {
    this.play('phaserup', { gain: 0.45, rate: 0.8 });
    this.play('wind', { gain: 0.3, rate: 1.4, lowpass: 3000 });
  }

  /** Buying an upgrade: a cash-register ka-ching. */
  buy(): void {
    this.play('coins2', { gain: 0.7 });
  }

  /** A brainrot levelling up: a quick climbing jingle. */
  levelUp(): void {
    this.play('powerup', { gain: 0.5 });
  }

  /** The merge cauldron bubbling up. */
  brew(): void {
    this.play('slime', { gain: 0.6 });
  }

  /** Entering a new zone: a bright little sting. */
  zone(): void {
    this.play('j_zone', { gain: 0.7 });
  }

  /** A whoosh as a panel opens. */
  open(): void {
    this.play('open', { gain: 0.35 });
  }

  coin(): void {
    this.play('glass', { gain: 0.45, rate: 1.4 * vary(0.05) });
  }

  wind(level: number): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.windGain.gain.setTargetAtTime(level * 0.9, t, 0.1);
    this.windFilter.frequency.setTargetAtTime(500 + level * 5000, t, 0.1);
  }

  /** The cannon firing: a big recorded blast, a tight crack on top, and a whoosh as the player leaves. */
  boom(power: number): void {
    const p = Math.min(1.6, power);
    this.play('cannonbig', { gain: 0.9 * p });
    this.play('cannon', { gain: 0.6 * p });
    this.play('swish2', { gain: 0.5, rate: 0.7, delay: 0.08 });
  }

  pop(rarity: number, delay = 0): void {
    this.play('pluck2', { gain: 0.7, rate: Math.pow(1.09, rarity), delay });
    if (rarity >= 2) this.play('glass', { gain: 0.3, rate: 1.2 + rarity * 0.08, delay: delay + 0.08 });
  }

  full(): void {
    this.play('error', { gain: 0.45 });
  }

  swap(): void {
    this.play('switch', { gain: 0.5 });
  }

  hit(): void {
    this.play('punch', { gain: 0.7 });
  }

  chute(): void {
    this.play('cloth', { gain: 0.9 });
    this.play('swish1', { gain: 0.5, rate: 0.8 });
  }

  thud(power: number): void {
    this.play('softthud', { gain: Math.min(1, power) });
  }

  ding(): void {
    this.play('confirm', { gain: 0.55 });
  }

  sparkle(): void {
    this.play('threetone', { gain: 0.3, rate: 1.2 });
  }

  /** A plastic capsule bouncing on the floor; strength 0 to 1. */
  bounce(strength: number): void {
    this.play('plate', { gain: 0.15 + strength * 0.4, rate: 1.1 + strength * 0.3 });
  }

  /** A shield blocking a hit. */
  shieldBlock(): void {
    this.play('forcefield', { gain: 0.6 });
  }

  /** A hop at the base: a short springy boing. */
  hop(): void {
    this.play('boing', { gain: 0.35, rate: vary(0.05) });
  }

  /** Rebirth: a bright sting over a deep boom. */
  rebirth(): void {
    this.play('explosion', { gain: 0.6 });
    this.play('j_rebirth', { gain: 0.8, delay: 0.1 });
    this.sparkle();
  }

  /** A firework rocket going up. Level 0 to 1. */
  fireworkLaunch(level: number): void {
    if (level < 0.03) return;
    this.play('fwlaunch', { gain: 0.25 * level, rate: 1.4 });
  }

  /** A firework bursting. Level 0 to 1. */
  fireworkBang(level: number): void {
    if (level < 0.03) return;
    this.play(Math.random() < 0.5 ? 'bang1' : 'bang2', { gain: 0.6 * level, rate: vary(0.08), lowpass: 1500 + level * 8000 });
  }

  /** Teleporting: a quick rising zip. */
  teleport(): void {
    this.play('phaserup', { gain: 0.45, rate: 1.3 });
  }

  /** Diving into the cannon: a whoop as the player leaps. */
  whoop(): void {
    this.play('whoop', { gain: 0.6 });
  }

  /** The cannon swallowing the player: a rubbery gulp and a hollow boing. */
  gulp(): void {
    this.play('gulp', { gain: 0.7 });
    this.play('boing2', { gain: 0.4, delay: 0.18, rate: 0.8 });
  }

  /** The helmet landing on the player's head. */
  clonk(): void {
    this.play('metal', { gain: 0.6 });
  }

  /** The parachute alarm: a short, urgent beep. */
  alarm(): void {
    this.play('twotone', { gain: 0.45 });
  }

  /** A machine unlocking: a latch clicks and a bright jingle. */
  unlockChime(): void {
    this.play('latch', { gain: 0.6 });
    this.play('j_unlock', { gain: 0.7, delay: 0.25 });
  }

  /** Someone else's cannon shot, quieter and duller with distance (0 to 1). */
  distantBoom(level: number): void {
    if (level < 0.03) return;
    this.play('cannon', { gain: 0.7 * level, rate: 0.9, lowpass: 400 + level * 2500 });
  }

  /**
   * Sounds due later than LOOKAHEAD seconds are started shortly before they play, a few at a time, instead of all
   * at once: a 2-second gacha ratchet is a few dozen sounds, which would all sit in the audio graph until they played.
   */
  private booked: { at: number; play: (delay: number) => void }[] = [];
  private bookTimer = 0;

  private book(delay: number, play: (delay: number) => void): void {
    const ctx = this.ctx;
    if (!ctx) return;
    this.booked.push({ at: ctx.currentTime + delay, play });
    if (!this.bookTimer) this.bookTimer = window.setInterval(() => this.playBooked(), 50);
  }

  private playBooked(): void {
    const ctx = this.ctx;
    const now = ctx ? ctx.currentTime : 0;
    const left: typeof this.booked = [];
    for (const b of this.booked) {
      if (b.at - now < LOOKAHEAD) b.play(Math.max(0, b.at - now));
      else left.push(b);
    }
    this.booked = left;
    if (!left.length) {
      clearInterval(this.bookTimer);
      this.bookTimer = 0;
    }
  }

  /** Plays one recorded sound (silently skipped until it has loaded). */
  private play(name: Sound, o: PlayOptions = {}): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const delay = o.delay ?? 0;
    if (delay > LOOKAHEAD) {
      this.book(delay, (d) => this.play(name, { ...o, delay: d }));
      return;
    }
    const buffer = this.buffers.get(name);
    if (!buffer) return;
    const t = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = o.rate ?? 1;
    const gain = ctx.createGain();
    gain.gain.value = o.gain ?? 1;
    let node: AudioNode = src;
    if (o.lowpass) {
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = o.lowpass;
      node = node.connect(filter);
    }
    node.connect(gain).connect(o.to ?? this.master);
    src.start(t);
  }
}
