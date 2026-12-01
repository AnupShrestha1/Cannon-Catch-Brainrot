// First-pass values from the design doc. Everything here is meant to be tuned in playtests.

export interface RarityDef {
  name: string;
  color: number;
  css: string;
  income: number;
}

export const RARITIES: RarityDef[] = [
  { name: 'Common', color: 0x9aa3ad, css: '#9aa3ad', income: 1 },
  { name: 'Uncommon', color: 0x3ccf5a, css: '#3ccf5a', income: 3 },
  { name: 'Rare', color: 0x2f7dff, css: '#2f7dff', income: 8 },
  { name: 'Epic', color: 0xa64dff, css: '#a64dff', income: 25 },
  { name: 'Legendary', color: 0xffc21a, css: '#ffc21a', income: 90 },
  { name: 'Mythic', color: 0xff3b3b, css: '#ff3b3b', income: 350 },
  // The end-game rarity: only from merging Mythics, and each one is a trophy.
  { name: 'Celestial', color: 0x9fb8ff, css: '#9fb8ff', income: 3000 },
];

/** Pulls at this rarity and above get a bigger reveal. */
export const RARE = 2;

// Basic Launch roster: 10 of the design doc's 21 characters, up to Legendary. It skips the three
// names the doc flags as too close to their originals.
export const ROSTER: string[][] = [
  ['Cannolini Cannonino', 'Tostino Tortorino', 'Biscottino Bassotto'],
  ['Lampadino Lumachino', 'Spazzolino Struzzo', 'Ombrellino Orsetto'],
  ['Ginnasta Gelatina', 'Ventilatore Tartarughino', 'Bollitore Bradipo'],
  ['Pizzarotto Pellicano', 'Ninja Macchiatino', 'Trombetta Tucano'],
  ['Elicottero Ippopotamo', 'Frigorifero Fenicottero', 'Lavatrice Leone'],
  // Mythic: from the Ultra pull, or by merging three Legendaries.
  ['Razzo Rinoceronte', 'Satellito Gattino', 'Astronauta Assolotto'],
  // Celestial: only by merging five Mythics.
  ['Galattico Gufo', 'Pianeta Pinguino', 'Nebulosa Medusa'],
];

export interface Zone {
  name: string;
  from: number;
  sky: number;
  /** Gems each pickup in this zone is worth, and its colour. */
  gems: number;
  gemColor: number;
  hazard: number;
}

export const ZONES: Zone[] = [
  { name: 'Low Sky', from: 0, sky: 0x8fd3ff, gems: 1, gemColor: 0x3fc8ff, hazard: 0x3b3b46 },
  { name: 'Cloud Kingdom', from: 150, sky: 0xffc98a, gems: 6, gemColor: 0xff5fb4, hazard: 0x8a4b2a },
  { name: 'Storm Layer', from: 400, sky: 0x5b3f8f, gems: 18, gemColor: 0xb57bff, hazard: 0x1e1e2c },
  { name: 'Edge of Space', from: 650, sky: 0x16224d, gems: 45, gemColor: 0x7dffd8, hazard: 0xb8c0cc },
  // The end-game area: celestial gems, which shimmer through every colour.
  { name: 'Outer Space', from: 1000, sky: 0x0b0620, gems: 150, gemColor: 0xfff1c0, hazard: 0xff7a3d },
];

/**
 * Low Sky, Cloud Kingdom, the Storm Layer, the Edge of Space and Outer Space. Each rebirth opens the next:
 * the Storm Layer after the first, the Edge of Space after the second, Outer Space after the third.
 */
export const MAX_ZONE = 4;

export function zoneIndexAt(y: number): number {
  let index = 0;
  for (let i = 0; i < ZONES.length; i++) if (y >= ZONES[i].from) index = i;
  return index;
}

/** Gems in the sky: each pickup pays its zone's `gems`, and now and then a big one pays `bigMultiplier` times that. */
export const GEMS = {
  bigChance: 0.1,
  bigMultiplier: 5,
  /** Share of the run's gems a hazard hit knocks loose. */
  hitLoss: 0.15,
  /** Flight 1 is a straight line of this many gems, enough for the first pull. */
  tutorialLine: 12,
};

export interface GachaTier {
  id: 'basic' | 'lucky' | 'super' | 'ultra' | 'cosmic' | 'galaxy';
  name: string;
  /** The machine's sign, and its theme colour (sign border, pads). */
  short: string;
  color: string;
  cost: number;
  /** [rarity, chance] pairs that sum to 1. */
  odds: [number, number][];
  /** The best height a run must have reached to unlock this tier. */
  unlockBest: number;
  /**
   * Hidden pity: [rarity, every] pairs. Every `every`-th pull without that rarity or better is guaranteed
   * at least that rarity. The player never sees these counters.
   */
  pity: [number, number][];
}

/** The gacha machines in the hub, cheapest first: each tier is its own machine, unlocked by flight height. */
export const GACHA: GachaTier[] = [
  // Each machine only gives its own band of rarities (nothing above it, ever), so ×10 on a cheap machine can
  // never farm what a better one gives: to aim higher, use a higher machine. Every machine is worth more per
  // gem than the one below (`npm run sim` prints the merged-up value per 1,000 gems).
  {
    id: 'basic',
    name: 'Basic pull',
    short: 'BASIC',
    color: '#ff5f7e',
    cost: 10,
    odds: [[0, 0.72], [1, 0.28]],
    unlockBest: 0,
    pity: [[1, 6]],
  },
  {
    id: 'lucky',
    name: 'Lucky pull',
    short: 'LUCKY',
    color: '#3ccf8e',
    cost: 20,
    odds: [[0, 0.4], [1, 0.42], [2, 0.18]],
    unlockBest: 130,
    pity: [[2, 8]],
  },
  {
    id: 'super',
    name: 'Super pull',
    short: 'SUPER',
    color: '#3f8cff',
    cost: 100,
    odds: [[1, 0.4], [2, 0.4], [3, 0.2]],
    unlockBest: 190,
    pity: [[3, 9]],
  },
  {
    id: 'ultra',
    name: 'Ultra pull',
    short: 'ULTRA',
    color: '#b45cff',
    cost: 300,
    odds: [[2, 0.45], [3, 0.4], [4, 0.15]],
    unlockBest: 290,
    pity: [[4, 10]],
  },
  {
    id: 'cosmic',
    name: 'Cosmic pull',
    short: 'COSMIC',
    color: '#ffc21a',
    cost: 800,
    // The first chance at a Mythic, still very rare.
    odds: [[3, 0.52], [4, 0.4], [5, 0.08]],
    unlockBest: 600,
    pity: [[4, 4], [5, 45]],
  },
  {
    id: 'galaxy',
    name: 'Galaxy pull',
    short: 'GALAXY',
    color: '#ff6bd5',
    cost: 1500,
    // Legendary or Mythic: the top machine, for the highest flights.
    odds: [[4, 0.8], [5, 0.2]],
    unlockBest: 700,
    pity: [[5, 15]],
  },
];

/**
 * The scripted start: within the first 10 pulls a player is guaranteed at least two Uncommons and one Rare,
 * by pull number. The 1st is their first brainrot, the 3rd lands as a glowing Rare at about 100 s, and the
 * 5th comes from the 2-minute gift. The other pulls roll the normal odds (and can come out better); from
 * the 11th pull on it's the normal odds and pity only.
 */
export const STARTER_PULLS: Record<number, number> = {};
export const STARTER_PULL_COUNT = 10;

/**
 * Merging: this many of a rarity make one random character of the next rarity up. A Mythic takes 8
 * Legendaries, and a Celestial (the end-game trophy, never pulled) takes 5 Mythics.
 */
export const MERGE: Record<number, number> = { 0: 10, 1: 8, 2: 6, 3: 4, 4: 8, 5: 5 };

export function rollTier(tier: GachaTier): number {
  let roll = Math.random();
  for (const [rarity, chance] of tier.odds) {
    roll -= chance;
    if (roll < 0) return rarity;
  }
  return tier.odds[tier.odds.length - 1][0];
}

// Normal-launch apex per cannon level, log-linear between these anchors, so each zone's level
// in the design doc is the first level whose normal launch reaches it.
// The first few levels climb fast, so a good launch reaches Cloud Kingdom within the first few minutes.
// The Storm Layer (400 m) comes at level 25, a few levels after the first rebirth's (21), and the Edge of Space
// (650 m) at level 31, a few after the second's (25), so a reborn player soon has a new area to reach.
// Outer Space (1,000 m) at level 36, a few after the third rebirth's (29); the cannon tops out at 51.
const HEIGHT_ANCHORS: [number, number][] = [[1, 90], [6, 155], [25, 410], [31, 650], [36, 1000], [51, 1800]];

export function launchHeight(level: number): number {
  const l = Math.min(60, Math.max(1, level));
  for (let i = 1; i < HEIGHT_ANCHORS.length; i++) {
    const [l1, h1] = HEIGHT_ANCHORS[i];
    if (l <= l1) {
      const [l0, h0] = HEIGHT_ANCHORS[i - 1];
      return h0 * Math.pow(h1 / h0, (l - l0) / (l1 - l0));
    }
  }
  return HEIGHT_ANCHORS[HEIGHT_ANCHORS.length - 1][1];
}

/** The first cannon level whose normal launch reaches a height. */
export function levelToReach(height: number): number {
  for (let level = 1; level <= 60; level++) if (launchHeight(level) >= height) return level;
  return 60;
}

export const CHARGE = {
  /** Seconds for the meter to go 0 → 1 → 0. */
  period: 1.3,
  green: [0.7, 0.92] as const,
  perfect: [0.79, 0.85] as const,
  greenBonus: 0.15,
  perfectBonus: 0.3,
};

export const FLIGHT = {
  /** Half-width of the steerable column, in metres. */
  lane: 11,
  spawnHalfWidth: 9.5,
  steerSpeed: 17,
  chuteSteer: 0.55,
  /** Seconds from launch to apex for a given apex height. */
  ascentTime: (h: number) => 4 + 2.5 * Math.sqrt(h / 150),
  minTerminal: 16,
  /** Seconds of free fall to reach terminal speed. */
  terminalReach: 1.6,
  chuteSpeed: 6,
  chuteDecel: 5,
  /** Ascent speed kept after a hazard hit. */
  hitSlow: 0.85,
  tumbleFall: 5,
  playerRadius: 0.8,
  pickupRadius: 1.1,
  hazardRadius: 1.0,
  /** Seconds of ascent between gem rows, and the smallest height gap between them. */
  pickupStep: 0.45,
  pickupMinGap: 4,
};

export const CHUTE = {
  /** Opening with less than this many seconds to impact tangles the chute (crash). */
  late: 0.6,
  tutorialLate: 0.3,
  /** Opening within this many seconds after `late` is a Perfect landing. */
  perfectSpan: 0.7,
  /** Seconds to impact the ground bar shows at its top (3: the zones fill more of it). */
  barSeconds: 3,
  /**
   * The bullseye: a narrow window inside the gold zone (centred this many seconds above the crash zone, this
   * wide) where opening pays the run's gems ×bullseyeBonus. Widened after playtests: most of the gold zone's
   * upper part.
   */
  bullseyeAt: 0.25,
  bullseyeWidth: 0.4,
  bullseyeBonus: 1.5,
};

/**
 * Hazard density: the first one at `start` metres, then one every `gapLow` metres near the ground, closing to
 * `gapHigh` by 1,500 m (±20% jitter), and never more than `maxPerFlight`. Playtests found the first pass
 * (from 24 m, every 24 → 12 m, no cap) far too crowded.
 */
export const HAZARD_SPACING = { start: 40, gapLow: 55, gapHigh: 35, maxPerFlight: 8 };

export const TUTORIAL = {
  /**
   * No ad breaks before this flight: the first minutes stay ad-free while a new player learns the game (the first
   * break can come after the 7th landing; Poki's own timer decides from there).
   */
  adsFromFlight: 7,
  /** Rewarded ads (the Free tile, boosters, the jetpack offer) from this flight: only ever the player's choice. */
  rewardedFromFlight: 3,
  hazardFromFlight: 3,
  noDropFlights: 3,
  wideChuteFlights: 2,
  /** From this flight, the apex shows the next locked zone and the cannon level it needs. */
  goalFromFlight: 2,
};

/** Share of the run's gems lost in a crash. */
export const CRASH_DROP = { tangled: 0.15, noChute: 0.25 };

export type Track = 'cannon' | 'finder' | 'magnet' | 'steering' | 'chute' | 'shield';

export const TRACKS: Track[] = ['cannon', 'shield', 'finder', 'magnet', 'steering', 'chute'];

/**
 * Cost of the k-th purchase is base × growth^(k−1). `max` counts purchases; `effect` is the gain per
 * purchase for the three percentage tracks.
 */
export const UPGRADES: Record<Track, { name: string; base: number; growth: number; max: number; effect: number }> = {
  // Basic Launch stops at cannon level 37, whose perfect launch stays inside the Storm Layer. The doc goes to 60.
  // Tuned with `npm run sim` (the doc's 50 × 1.18 let rebirth unlock after 8 minutes): about 60 minutes now.
  cannon: { name: 'Cannon power', base: 25, growth: 1.52, max: 50, effect: 0 },
  finder: { name: 'Gem finder', base: 150, growth: 1.45, max: 20, effect: 0.1 },
  magnet: { name: 'Gem magnet', base: 120, growth: 1.25, max: 25, effect: 0.1 },
  steering: { name: 'Steering', base: 100, growth: 1.22, max: 25, effect: 0.06 },
  chute: { name: 'Parachute', base: 150, growth: 1.28, max: 20, effect: 0.05 },
  // One shield per level, each blocking one hit per flight. Stingy on purpose: the first is cheap enough to buy
  // in the first few minutes, then each costs ten times the last (300, 3K, 30K, 300K, 3M).
  shield: { name: 'Shield', base: 300, growth: 10, max: 5, effect: 1 },
};

export const REBIRTH = {
  /** Rebirth unlocks at the cannon level whose normal launch reaches the Storm Layer. */
  cannonLevel: 21,
  /** A run this high counts as reaching the Storm Layer. */
  unlockHeight: 400,
  /** Each of the first rebirths adds this much to the income multiplier: ×1.5, ×2, ×2.5. */
  incomeBonus: 0.5,
  /**
   * The end game: from this many rebirths on (once Outer Space is open), every further rebirth multiplies income
   * by (1 + endGameBonus) again, compounding: ×2.5, ×3.25, ×4.2, ×5.5... Rebirth as often as you like.
   */
  endGameAfter: 3,
  endGameBonus: 0.3,
  /** End-game rebirths need at least this cannon level: the one whose normal launch reaches Outer Space. */
  endGameCannonLevel: 36,
  /** Each rebirth asks for this many more cannon levels than the last (capped at the top level): 21, 25, 29... */
  cannonStep: 4,
  /** The first this-many rebirths each add a floor to the base (on top of the bonus); later ones only the bonus. */
  floors: 3,
  /** A new floor comes with this many slots already open. */
  newFloorPads: 4,
};

export const ECONOMY = {
  /** The showcase: two lines of 5 slots per floor, 4 open at the start, 2 more per expansion. */
  startPads: 4,
  padStep: 2,
  padsPerFloor: 10,
  // Retuned with `npm run sim` from the doc's 400 × 3, which let income outrun every cost.
  firstExpansion: 600,
  expansionGrowth: 6,
  /** On the floors above, each pair costs this much more than the last on that floor... */
  lateExpansionGrowth: 1.9,
  /** ...and each floor's first pair costs this much more than the floor below's first. */
  floorExpansionGrowth: 4,
  /** A pad's cash pile stops growing at this many seconds of its income. */
  padCapSeconds: 600,
  /** Selling a character pays this many seconds of its income. */
  sellSeconds: 60,
};

/**
 * Character levels: each adds `incomeBonus`; level 2 costs `firstCostSeconds` of base income, then ×`growth`.
 * A level also needs XP, earned by time on a pad: `xpFirstSeconds` for level 2, then ×`xpGrowth`.
 */
export const LEVELS = { max: 10, incomeBonus: 0.25, xpFirstSeconds: 30, xpGrowth: 1.6, slotCost: 80, costGrowth: 2.1 };

export interface Gift {
  /** Seconds of play in this session before it can be claimed. */
  at: number;
  /** Gems it gives. */
  gems: number;
  /** Seconds of current income it pays in coins (0 for none), at least GIFT_COINS.min when it pays coins. */
  incomeSeconds: number;
}

/** Session gifts, in order. */
export const GIFTS: Gift[] = [
  // At 2 minutes: two more pulls, to keep a new player going.
  { at: 120, gems: 20, incomeSeconds: 0 },
  { at: 300, gems: 30, incomeSeconds: 60 },
  { at: 600, gems: 50, incomeSeconds: 120 },
  { at: 1200, gems: 100, incomeSeconds: 120 },
  { at: 2400, gems: 200, incomeSeconds: 240 },
];
export const GIFT_COINS = { min: 100 };

/**
 * Rewards for watching an ad, always the player's choice (the Free tile). Timed boosts last `boostSeconds` of play
 * and watching again while one runs adds the same again, up to `boostCap`. The height boost lasts `heightFlights`
 * launches. Free gems, coins and the free pull can each be claimed again `freeCooldown` seconds of play later.
 */
export const AD_REWARDS = {
  boostSeconds: 300,
  boostCap: 900,
  heightBoost: 0.3,
  heightFlights: 3,
  /**
   * The free gift: one at a time, ready every freeCooldown seconds of play, or freeMultiplier times as much for an
   * ad. Its kind is picked by giftWeights (never the same twice running). Gems: giftGemsShare of a pull on the best
   * open machine (at least giftGemsMin); coins: freeCoinSeconds of income (at least freeCoinsMin); or one lucky pull.
   */
  freeCooldown: 420,
  freeMultiplier: 3,
  giftWeights: { gems: 0.45, coins: 0.45, pull: 0.1 } as Record<GiftKind, number>,
  giftGemsShare: 0.5,
  giftGemsMin: 5,
  freeCoinSeconds: 120,
  freeCoinsMin: 150,
  /** How many boosts are on offer at once (in the Free window, and standing in town). */
  boostOffers: 2,
};

export type GiftKind = 'gems' | 'coins' | 'pull';

export type BoostId = 'lucky' | 'gems' | 'coins' | 'height';

/** The four ad boosts: how the panel, the pills and the boosters on the ground show them. */
export const BOOSTS: Record<BoostId, { icon: string; name: string; detail: string; color: number }> = {
  lucky: { icon: '🍀', name: 'Lucky Pulls', detail: 'Every pull rolls twice and keeps the better one', color: 0x3ccf5a },
  gems: { icon: '💎', name: 'Double Gems', detail: 'Gems you grab in the sky count ×2', color: 0x3fb6ff },
  coins: { icon: '🪙', name: 'Double Coins', detail: 'Your brainrots earn ×2 coins', color: 0xffc21a },
  height: { icon: '🚀', name: 'Jetpack', detail: 'Wear a jetpack: your next 3 launches fly 30% higher', color: 0xff7a2f },
};

/**
 * Boosters standing in town (walk into one to be offered its boost for an ad): at most `max` at once, the first
 * `first` seconds into play, then a new one `respawn` seconds after one is taken. `radius`: how close is "in".
 */
export const BOOSTERS = { max: 2, first: 12, respawn: [50, 100] as [number, number], radius: 1.3 };

/**
 * The jetpack in the sky: on `chance` of flights from `fromFlight`, somewhere `at` of the way up. Grabbed, it adds
 * `boost` of a normal launch's height to the climb; at the zone's ceiling it pays `ceilingGems` gems of the zone's
 * value instead.
 */
export const JETPACK = { chance: 0.14, fromFlight: 4, at: [0.3, 0.6] as [number, number], boost: 0.35, ceilingGems: 12 };
