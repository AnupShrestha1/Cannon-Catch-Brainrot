// Local save. Browser storage can be missing or blocked, so every access is guarded.
import { ECONOMY, UPGRADES } from './config';
import { maxPads } from './economy';
import { defaultProfile, type Profile } from './profile';

export type HazardMode = 'auto' | 'on' | 'off';

export interface PadSlot {
  name: string;
  rarity: number;
  /** Uncollected coins piled on the pad. */
  cash: number;
  /** 1 to LEVELS.max; missing in saves from before levels. */
  level?: number;
  /** Seconds of XP toward the next level. */
  xp?: number;
}

/** An empty slot's level and XP, kept for the next brainrot put on it. */
export interface SlotLevel {
  level: number;
  xp: number;
}

/** A brainrot in the backpack: pulled or stored, not on a showcase slot. */
export interface Owned {
  name: string;
  rarity: number;
}

export interface Save {
  flightNo: number;
  best: number;
  /** The best height since the last rebirth: gacha machines unlock from this, so they lock again on rebirth. */
  bestSinceRebirth: number;
  /** Cannon level, from 1. */
  cannon: number;
  /** Gem finder, gem magnet, steering and parachute upgrades bought. */
  finder: number;
  magnet: number;
  steering: number;
  chute: number;
  /** Shields bought: each blocks one hit per flight. */
  shield: number;
  rebirths: number;
  coins: number;
  /** The gacha currency, collected in the sky. */
  gems: number;
  /** Gacha pulls made, for the guaranteed first pull. */
  pulls: number;
  /** Hidden pity: per gacha tier, pulls since the last of each pity rarity or better. */
  pity: Record<string, Record<number, number>>;
  /** Showcase slots that are open; locked ones aren't in the array. */
  pads: (PadSlot | null)[];
  /** Levels of empty slots, by index (a filled slot keeps its level on its brainrot). */
  padLevels: (SlotLevel | null)[];
  /** Brainrots owned but not on a slot. */
  inventory: Owned[];
  hazards: HazardMode;
  muted: boolean;
  /** Background music switched off (sound effects stay on). */
  musicOff: boolean;
  /** Desktop: the mouse steers in flight and aims the cannon (a setting, off by default: A/D or the arrows do). */
  mouseSteer: boolean;
  /** Tutorial hints already completed. */
  hints: string[];
  /** When the game last saved, for offline earnings (ms since 1970). */
  lastSeen: number;
  /** Day of the login streak last claimed (1–7), and the local date it was claimed. */
  dailyStreak: number;
  lastDaily: string;
  /** Names of every character ever caught, for the collection book. */
  collected: string[];
  /** Book pages whose completion reward was claimed. */
  bookClaimed: number[];
  /** Per brainrot name: how many have been caught (pulled, merged, given), and the coins they've earned. */
  caught: Record<string, number>;
  earned: Record<string, number>;
  /** Active play time in game seconds (sped-up time counts as game time), and in real seconds. */
  playTime: number;
  playReal: number;
  /** Your name and avatar. */
  profile: Profile;
  /** Seconds of play left on each boost earned by watching an ad. */
  boosts: { lucky: number; gems: number; coins: number };
  /** Launches left on the ad height boost. */
  heightFlights: number;
  /** The free gift: what it is, and seconds of play until it's ready (0: ready now). */
  gift: { kind: 'gems' | 'coins' | 'pull'; wait: number };
  /** The two boosts on offer (in the Free window and standing in town). */
  boostOffers: ('lucky' | 'gems' | 'coins' | 'height')[];
}

const KEY = 'ccb-slice-v1';
// Dev-only: ?nosave starts fresh and never touches the real save, for scripted tests.
const ephemeral = import.meta.env.DEV && new URLSearchParams(location.search).has('nosave');

type Backend = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
let backend: Backend | null = null;

/** Saves go to this instead of localStorage, e.g. the CrazyGames SDK's cross-device save. */
export function useStorage(storage: Backend): void {
  backend = storage;
}

export function defaultSave(): Save {
  return {
    flightNo: 0,
    best: 0,
    bestSinceRebirth: 0,
    cannon: 1,
    finder: 0,
    shield: 0,
    magnet: 0,
    steering: 0,
    chute: 0,
    rebirths: 0,
    coins: 0,
    gems: 0,
    pulls: 0,
    pity: {},
    pads: Array.from({ length: ECONOMY.startPads }, () => null),
    padLevels: [],
    inventory: [],
    hazards: 'auto',
    muted: false,
    musicOff: false,
    mouseSteer: false,
    hints: [],
    lastSeen: 0,
    dailyStreak: 0,
    lastDaily: '',
    collected: [],
    bookClaimed: [],
    caught: {},
    earned: {},
    playTime: 0,
    playReal: 0,
    profile: defaultProfile(),
    boosts: { lucky: 0, gems: 0, coins: 0 },
    heightFlights: 0,
    gift: { kind: 'gems', wait: 0 },
    boostOffers: [],
  };
}

export function loadSave(): Save {
  const save = defaultSave();
  if (ephemeral) return save;
  try {
    const raw = (backend ?? localStorage).getItem(KEY);
    if (raw) {
      const old = JSON.parse(raw) as Partial<Save> & { carrying?: Owned[]; carryLevel?: number };
      // Saves from before the gacha: catches still carried go to the backpack.
      if (Array.isArray(old.carrying)) save.inventory.push(...old.carrying);
      delete old.carrying;
      delete old.carryLevel;
      Object.assign(save, old);
      // Saves from before ad rewards, or with only some of their fields.
      save.boosts = { ...defaultSave().boosts, ...old.boosts };
      save.gift = { ...defaultSave().gift, ...old.gift };
      delete (save as Partial<Save> & { adCooldowns?: unknown }).adCooldowns;
      // Saves from before per-brainrot stats: each one already in the book was caught at least once.
      save.caught = { ...old.caught };
      save.earned = { ...old.earned };
      for (const name of save.collected) save.caught[name] = Math.max(1, save.caught[name] ?? 0);
      // Saves from before machines re-locked on rebirth: their machines stay as they were.
      if (old.bestSinceRebirth === undefined) save.bestSinceRebirth = save.best;
    }
  } catch {
    // fall through to defaults
  }
  // The showcase holds 10 slots per floor, in pairs; older bases could have 40 pads, whose extras go to the backpack.
  for (const slot of save.pads.splice(maxPads(save))) if (slot) save.inventory.push({ name: slot.name, rarity: slot.rarity });
  while (save.pads.length < ECONOMY.startPads || save.pads.length % ECONOMY.padStep) save.pads.push(null);
  save.finder = Math.min(save.finder, UPGRADES.finder.max);
  return save;
}

/**
 * Two tabs of the game on one device share one save, and each would overwrite the other's progress. The tab in
 * use wins: a tab claims the save when it opens, comes to the front or is touched, and any other open tab is then
 * "stale": it never writes again, so an older copy left open can't overwrite newer progress.
 */
let staleTab = false;
const tabId = Math.random().toString(36).slice(2);
const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('ccb-save') : null;
let lastClaim = 0;

/** This tab is the one being played: tells any other open tab of the game to stop saving. */
export function claimSave(): void {
  if (!channel || staleTab || ephemeral) return;
  const now = Date.now();
  if (now - lastClaim < 2000) return;
  lastClaim = now;
  channel.postMessage({ active: tabId, at: now });
}

/** Calls `onStale` (once) when another tab of the game claims the save. */
export function watchOtherTabs(onStale: () => void): void {
  channel?.addEventListener('message', (e: MessageEvent<{ active?: string; at?: number }>) => {
    if (!e.data?.active || e.data.active === tabId || staleTab || ephemeral) return;
    // Two tabs opening at once both claim: only the later claim counts.
    if ((e.data.at ?? 0) < lastClaim) return;
    staleTab = true;
    onStale();
  });
}

export function writeSave(save: Save): void {
  save.lastSeen = Date.now();
  if (ephemeral || staleTab) return;
  try {
    (backend ?? localStorage).setItem(KEY, JSON.stringify(save));
  } catch {
    // progress just won't persist
  }
}

export function clearSave(): void {
  if (ephemeral) return;
  try {
    (backend ?? localStorage).removeItem(KEY);
  } catch {
    // nothing to clear
  }
}
