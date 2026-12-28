// The game loop. A run goes dive into the shared cannon → aim → charge → launch → ascent → apex → fall →
// parachute → landing, then the player is free in town: gems from the sky buy pulls at the hub's gacha
// machines, brainrots on display in their plot earn coins, and coins buy upgrades at the shop stall. The
// flight is scripted rather than simulated, so the apex hits launchHeight() exactly.
import { GroupCuller, warmShaders } from './perf';
import * as THREE from 'three';
import { Sfx } from './audio';
import { profileEditor } from './profile';
import { EmojiPops, applyEmote, type Emote } from './emotes';
import { EmoteWheel } from './emoteWheel';
import { EVENT_TIMING, EventClock, clock, type EventId } from './events';
import { Base, COLLECT_RADIUS_PAD, COLLECT_X, COLLECT_Z, UPGRADE_X, FLOOR_H, PLATFORM_RADIUS, STAIR, bumpSolids, floorWorld, stairHeight, stairSide } from './base';
import { animateShared } from './characters';
import { Hub } from './hub';
import { brainrotIconInto, prefetchIcons, warmIcons } from './icons';
import {
  CANNON_FOOT as FOOT,
  CAULDRON_FRONT,
  OWN_SLOT,
  PAD_RADIUS,
  PLOT_DEPTH,
  PLOT_HALF,
  REBIRTH_FRONT,
  SHOP_FRONT,
  SLOTS,
  fromPlot,
  laneFront,
  machineAt,
  plotAt,
  pullPad,
  toPlot,
  walkStep,
  type PlotSlot,
} from './layout';
import { FakeServer, describePad } from './net';
import { RemoteView } from './remote';
import {
  AD_REWARDS,
  BOOSTERS,
  BOOSTS,
  JETPACK,
  type BoostId,
  type GiftKind,
  CHARGE,
  CHUTE,
  CRASH_DROP,
  ECONOMY,
  FLIGHT,
  GACHA,
  GEMS,
  HAZARD_SPACING,
  LEVELS,
  MAX_ZONE,
  RARE,
  RARITIES,
  ROSTER,
  REBIRTH,
  TRACKS,
  TUTORIAL,
  UPGRADES,
  ZONES,
  launchHeight,
  levelToReach,
  zoneIndexAt,
} from './config';
import {
  buyUpgrade,
  expansionCost,
  formatCoins,
  formatRate,
  incomeMultiplier,
  gainXp,
  incomePerSecond,
  levelCost,
  levelReady,
  countInBackpack,
  emptyPad,
  flightApex,
  flightCeiling,
  floorsOf,
  formatMult,
  maxPads,
  zoneCap,
  putOnPad,
  rebirthCannonLevel,
  merge,
  mergeChosen,
  rebirthSave,
  mergeNeed,
  xpNeeded,
  padIncome,
  pickName,
  pull,
  sellValue,
  takeFromBackpack,
  tierUnlocked,
  trackBoost,
  upgradeCost,
} from './economy';
import { Particles, Sparks, Streaks } from './fx';
import { Hud, type PadButton, type RevealItem, type ShopItem, type ShopRow } from './hud';
import { Input } from './input';
import { Menu } from './menu';
import { BOOSTER_SPOTS, makeBooster, makeJetpack, makeJetpackPickup, type BoosterRig, type JetpackRig } from './pickups';
import { MenuScene } from './menuScene';
import { PauseMenu } from './pause';
import { BOOK_ZONES, DAILY, bookEntries, dailyCoins, dailyStatus, dayKey, OFFLINE, offlineCapHours, offlineEarnings, zoneComplete } from './meta';
import { PORTAL, SETTINGS_KEY, platform } from './platform';
import { LORE } from './lore';
import { claimSave, clearSave, loadSave, watchOtherTabs, writeSave, type Owned, type PadSlot, type Save } from './store';
import {
  BARREL_Y,
  buildEnv,
  makeBird,
  GEM_SCALE,
  makeGem,
  animateGems,
  makeGuide,
  makeLabel,
  makePlane,
  makeStormCloud,
  makeMeteor,
  makeSatellite,
  makePlayer,
  skyColorAt,
  type BirdRig,
  type Env,
  type GemRig,
  type GuideRig,
  type Label,
  type PlayerRig,
  fitSprites,
} from './world';

/** The floating flight joystick (touch): pixels of drag for full tilt, and the dead zone around the centre. */
// A wider radius means a longer thumb travel for full tilt, so steering on a phone is calmer.
const FLIGHT_STICK = { radius: 90, dead: 8 };

type State = 'aim' | 'charging' | 'ascent' | 'fall' | 'landed' | 'reveal' | 'home' | 'boarding';
type Chute = 'closed' | 'open' | 'tangled';

interface Gem {
  /** Gems it pays, before the gem finder bonus. */
  value: number;
  big: boolean;
  color: number;
  rig: GemRig;
  x: number;
  y: number;
  state: 'floating' | 'taken';
  /** Progress of a collected gem's zip into the player, 0 to 1. */
  t: number;
  seed: number;
}

type HazardKind = 'bird' | 'plane' | 'storm' | 'satellite' | 'meteor';

const HAZARDS: Record<HazardKind, { radius: number; speed: [number, number]; toast: string }> = {
  bird: { radius: FLIGHT.hazardRadius, speed: [4, 7], toast: 'BONK!' },
  plane: { radius: 1.4, speed: [9, 13], toast: 'WHAM!' },
  storm: { radius: 1.9, speed: [0.6, 1.2], toast: 'ZAP!' },
  satellite: { radius: 1.5, speed: [2.5, 4], toast: 'CLANG!' },
  meteor: { radius: 1.3, speed: [5, 8], toast: 'KABOOM!' },
};

interface Bird {
  kind: HazardKind;
  rig: BirdRig;
  x: number;
  y: number;
  baseY: number;
  dir: number;
  speed: number;
  seed: number;
  hit: boolean;
  vy: number;
}

const MUZZLE_Y = 3.2;
/** Height of the player's collision centre above their feet. */
const BODY_MID = 0.95;
/** Depth the player drifts to while landing, clear of the cannon at z = 0. */
const LANDING_Z = 3.5;
/** This client's plot. */
const OWN = SLOTS[OWN_SLOT];
/** Where returning players start: in the lane in front of their plot, looking at it. */
const HOME_SPOT = (() => {
  const [x, z] = laneFront(OWN);
  return new THREE.Vector3(x, 0, z);
})();
const HOME_YAW = (() => {
  const [x0, z0] = fromPlot(OWN, 0, 0);
  const [x1, z1] = fromPlot(OWN, 0, -1);
  return Math.atan2(-(x1 - x0), -(z1 - z0));
})();
/** Where players step up to the shared cannon, stand at the shop's counter, and use the cauldron. */
const CANNON_FOOT = new THREE.Vector3(FOOT.x, 0, FOOT.z);
/** Where a brand-new player stands at the start: in front of the cannon, out of reach of its "Get in" button. */
const FIRST_SPOT = new THREE.Vector3(0, 0, 6);
const SHOP_SPOT = new THREE.Vector3(SHOP_FRONT.x, 0, SHOP_FRONT.z);
const CAULDRON_SPOT = new THREE.Vector3(CAULDRON_FRONT.x, 0, CAULDRON_FRONT.z);
const REBIRTH_SPOT = new THREE.Vector3(REBIRTH_FRONT.x, 0, REBIRTH_FRONT.z);
/** Launching from further from the cannon than this teleports the player there. */
const TELEPORT_RANGE = 14;
/** The town feed (other players' pulls, merges, rebirths) starts after the tutorial's first flights. */
const FEED_FROM_FLIGHT = 3;
/** Hazards only appear where the ascent is slower than this (m/s), so they can be dodged. */
const HAZARD_MAX_SPEED = 60;
/** Seconds of the comic dive into the cannon. */
const DIVE_TIME = 0.95;
/** How far the cannon swings either way while aiming (radians), and how long a swung shot keeps that line. */
const AIM_TILT = 0.3;
const AIM_HOLD = 0.9;
/** Distance from the barrel's pivot to where the player sits in it. */
const BARREL_REACH = 3;
const WALK_SPEED = 9;
/** Playgama (and Y8, before a flight): ad breaks start once the tutorial's first flights are done. */
const PLAYGAMA_ADS_FROM_FLIGHT = 3;
/** Playgama interstitials: at most one every this many flights and seconds, so they never come after every landing. */
const PLAYGAMA_AD_EVERY_FLIGHTS = 8;
const PLAYGAMA_AD_GAP_MS = 480_000;
/** No interstitial in the first five minutes of a session. */
const PLAYGAMA_FIRST_AD_MS = 300_000;
/** Seconds of walking by themselves after which a player no longer gets the WASD (or dragging thumb) hint. */
const WALK_HINT_UNTIL = 2;
/** Walking up within this distance of a slot's centre collects its coins (the pedestal itself is solid): walking
 * down a plot's aisle collects both lines. */
const COLLECT_RADIUS = 3.2;
/** How wide the player is, for bumping into things at the base. */
const PLAYER_RADIUS = 0.45;
/** Level-up buttons show for slots this close to the player. */
const BUTTON_RANGE = 11;
/** Radians the base camera turns per pixel dragged. */
const ORBIT_SPEED = 0.006;
/** Touch screens: the share of ORBIT_SPEED a finger drag gets. */
const TOUCH_ORBIT = 0.5;
/** How far the base camera can tilt down and up from its usual view (radians). Up is enough to watch flights. */
const PITCH_MIN = -0.35;
const PITCH_MAX = 1.16;

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** Frame-rate independent smoothing factor. */
const damp = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);
/** Eases angle a toward b the short way round. */
const lerpAngle = (a: number, b: number, t: number) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * t;
const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
/** The shield bubble: a faint cyan shell with up to five thin rings that orbit it, one per shield. */
function makeShieldBubble(): THREE.Group {
  const g = new THREE.Group();
  g.position.y = BODY_MID;
  const shell = new THREE.Mesh(
    new THREE.SphereGeometry(1.35, 32, 20),
    new THREE.MeshBasicMaterial({ color: 0x7fe8ff, transparent: true, opacity: 0.18, depthWrite: false, blending: THREE.AdditiveBlending }),
  );
  g.add(shell);
  for (let i = 0; i < 5; i++) {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(1.42, 0.03, 6, 48),
      new THREE.MeshBasicMaterial({ color: 0xbff6ff, transparent: true, opacity: 0.7, depthWrite: false, blending: THREE.AdditiveBlending }),
    );
    g.add(ring);
  }
  g.visible = false;
  return g;
}

/** A ball dropped on the floor: falls, then two smaller bounces. */
const bounceOut = (t: number) => {
  const n = 7.5625;
  const d = 2.75;
  if (t < 1 / d) return n * t * t;
  if (t < 2 / d) return n * (t -= 1.5 / d) * t + 0.75;
  if (t < 2.5 / d) return n * (t -= 2.25 / d) * t + 0.9375;
  return n * (t -= 2.625 / d) * t + 0.984375;
};

/** Distance from (cx, cy) to the segment a→b, so fast frames can't skip past a pickup. */
function segmentDistance(ax: number, ay: number, bx: number, by: number, cx: number, cy: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  const t = len2 > 0 ? clamp(((cx - ax) * dx + (cy - ay) * dy) / len2, 0, 1) : 0;
  return Math.hypot(ax + dx * t - cx, ay + dy * t - cy);
}

/** Phones: how near the player (metres) something must be to cast a shadow. */
const SHADOW_NEAR = 30;

/**
 * On a phone, with the game opened directly (not inside a portal's player, which has its own full-screen view),
 * goes full screen so the browser's address bar stops taking up the screen. Needs a tap; does nothing where the
 * browser can't (iPhone Safari only allows it for videos).
 */
function fullscreenOnPhone(): void {
  const root = document.documentElement;
  if (!document.body.classList.contains('mobile') || window.top !== window) return;
  if (document.fullscreenElement || typeof root.requestFullscreen !== 'function') return;
  root.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});
}

export class Game {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(60, 1, 0.1, 900);
  private env: Env;
  private base: Base;
  /** The shared hub: cauldron, shop, gacha machines, fountain. */
  private hub: Hub;
  /** The best height the hub shows (machine locks): only catches up at the base, so unlocks play out there. */
  private shownBest = 0;
  /** The (fake) multiplayer server, and the other players and plots drawn from it. */
  private server = new FakeServer();
  private remote: RemoteView;
  /** The other player's plot the local player is standing in, or null. */
  private visiting: number | null = null;
  private boardTimer = 0;
  private player: PlayerRig;
  private fx: Particles;
  /** Emoji popping up: over your head when you emote, over a brainrot you liked. */
  private pops = new EmojiPops();
  /** The emote wheel, and the emote you're playing (seconds in). */
  private wheel = new EmoteWheel((e) => this.playEmote(e));
  private emote: { e: Emote; t: number } | null = null;
  /** Timed events (Gem Rush and co.). */
  private events = new EventClock();
  private streaks: Streaks;
  private input: Input;
  private hud = new Hud();
  private sfx = new Sfx();
  private save: Save = loadSave();
  private recordLine = new THREE.Group();
  private recordLabel: Label;
  private goal = new THREE.Group();
  private goalGem = new THREE.Group();
  private goalLabel: Label;
  private sky = new THREE.Color(0x8fd3ff);
  private tmp = new THREE.Vector3();
  private tmp2 = new THREE.Vector3();
  private player3 = new THREE.Vector3();
  private wantPos = new THREE.Vector3();
  private wantLook = new THREE.Vector3();
  private camOff = new THREE.Vector3(0, -0.8, 8.5);
  private camLook = new THREE.Vector3(0, 3.8, -1.5);

  private state: State = 'aim';
  private time = 0;
  private lastFrame = 0;
  /** Phones and tablets: drawn lighter, and kept smooth by the two helpers below (see keepSmooth). */
  private readonly mobile = platform.isMobile;
  private culler = new GroupCuller();
  /** Resolution that adapts to the phone's speed: the current pixel ratio, its ceiling, and the timing window. */
  private res = { ratio: 1, max: 1, t: 0, frames: 0, good: 0 };
  /** Seconds until the shadow casters are re-picked by distance (phones only). */
  private shadowTimer = 0;
  /** When the game last advanced (frame or background tick), in performance.now() time. */
  private lastUpdate = 0;

  private px = 0;
  private py = MUZZLE_Y;
  /** Depth only changes while landing and at the base; the run itself is in z = 0. */
  private pz = 0;
  private vx = 0;
  private vy = 0;
  private prevX = 0;
  private prevY = MUZZLE_Y;
  private targetX = 0;
  /** Steerable half-width for this run; narrower on portrait screens so the camera can stay close. */
  private lane: number = FLIGHT.lane;
  private facing = 0;
  private walking = false;
  /** Walking under keyboard control this frame. */
  private stepping = false;
  /** Seconds the player has walked by themselves (keys or stick): once they clearly can, the WASD/thumb hint stops. */
  private selfWalked = 0;
  /** Walking forward (W or tap-to-walk), which swings the base camera round behind the player. */
  private followCam = false;
  /** When the camera was last turned by hand (a drag), so the follow camera waits a moment after. */
  private lastOrbitAt = -99;
  /** Base camera heading: it looks along (-sin, -cos) of this, from behind the player. */
  private camYaw = 0;
  /** How far the base camera is tilted up from its usual view (radians; negative looks further down). */
  private camPitch = 0;
  private walkPhase = 0;
  /** Base walking velocity on the ground (x, z). */
  private walkVel = new THREE.Vector2();
  private walkTarget = new THREE.Vector3();

  private chargeT = 0;
  private charge = 0;
  private gUp = 0;
  private gFall = 0;
  private vTerminal = 0;
  private apex = 0;
  private chute: Chute = 'closed';
  private chuteScale = 0;
  /** The parachute opened in the bullseye window this flight: the run's gems get a bonus. */
  private bullseye = false;
  /** The last-moment parachute warning has flashed this fall. */
  private chuteWarned = false;
  private landing = '';
  private recordPassed = false;
  /** When this flight launched, for the tutorial's steering tip. */
  private launchT = 0;
  /** The highest zone this run has announced, so each one is celebrated once on the way up. */
  private zoneShown = 0;
  /** Gems picked up this run, and gems knocked loose by hazards or lost in a crash. */
  private runGems = 0;
  private gemsLost = 0;

  private gems: Gem[] = [];
  private birds: Bird[] = [];
  /** The tutorial's green arrows, and the place they point at (null hides them). */
  private guide: GuideRig;
  private guideTarget: THREE.Vector3 | null = null;
  private objTarget = new THREE.Vector3();
  /** Seconds left of the machine's spin before the pending pull's result shows. */
  private pulling = 0;
  private pendingPull: { got: Owned[]; index: number; isNew: boolean[] } | null = null;
  /** Cannon aim while in it (-1 left to 1 right), the barrel's swing chasing it on a spring, and its speed. */
  private aim = 0;
  private aimShown = 0;
  private aimVel = 0;
  /** After a swung shot: seconds the flight keeps leaning the swung way, and where it leans to. */
  private aimHold = 0;
  private aimTarget = 0;
  /** 1 as the cannon fires, easing to 0: the barrel kicks down and springs back. */
  private recoil = 0;
  /** Seconds into the dive into the cannon, or -1. */
  private dive = -1;
  /** Where the dive started (it can start from any side of the cannon). */
  private diveFrom = new THREE.Vector3(0, 0, 2.6);
  /** 1 as the cannon swallows the player, easing to 0: the barrel bulges. */
  private gulp = 0;
  /** Pop-in after a teleport, and the pop out of the muzzle, easing from their start to 0. */
  private appear = 0;
  private popOut = 0;
  /** The helmet dropping onto the player's head (seconds left), and whether it has clonked yet. */
  private helmetDrop = 0;
  private clonked = false;
  /** The camera jumps straight to its place for one frame (after a teleport). */
  private camSnap = false;
  /** When the parachute alarm last beeped. */
  private beepAt = 0;
  private screen = new THREE.Vector3();
  /** What to do when the current walk arrives. */
  private arrive: (() => void) | null = null;

  private slowmo = 0;
  private shake = 0;
  private stun = 0;
  private invuln = 0;
  private landedT = 0;
  private revealT = 0;
  private bounceVy = 0;
  private bounces = 0;
  private spin = 0;
  private sessionT = 0;
  private saveTimer = 3;
  private shopTimer = 0;
  /** Seconds toward the next once-a-second income tick. */
  private incomeTimer = 0;
  /** Rebirth needs a second tap in the shop. */
  /** Which floor of the base the player is on (0 is the ground), and the flight of stairs they're on (or -1). */
  private level = 0;
  private stair = -1;
  /** Jumping at the base: height, upward speed, and the squash on landing (1 easing to 0). */
  private jumpY = 0;
  private jumpV = 0;
  private landSquash = 0;
  /** Fireworks: their own big particle pool, and the rockets in the air. */
  private sparks!: Sparks;
  private rockets: { pos: THREE.Vector3; vel: THREE.Vector3; fuse: number; color: number; loud: number }[] = [];
  /** Shields left this flight, and the bubble's flare after a block (1 easing to 0). */
  private shields = 0;
  private shieldFlash = 0;
  private shieldBubble!: THREE.Group;
  /** Standing on the Upgrade all pad (so it fires once per visit). */
  private onUpgradePad = false;
  /** Brainrots picked in the merge station. */
  private mergePick: Owned[] = [];

  /** Dev-only: stops the frame loop from advancing the game, so debugStep() is the only clock. */
  debugPaused = false;
  /** Playtest speed-up from the Tune panel (x1 to x20); not saved. */
  timeScale = 1;

  constructor(canvas: HTMLCanvasElement) {
    // Phones and tablets draw a little lighter: at most 1.5× resolution, plain (not soft) shadows from a smaller
    // shadow map. Edges stay smooth (antialiasing is nearly free on phone GPUs, and jagged edges were the most
    // visible loss). Desktop keeps the full look.
    const mobile = platform.isMobile;
    // The device type (from CrazyGames' system info, not touch detection) picks the phone layout's key hints.
    document.body.classList.toggle('mobile', mobile);
    document.body.classList.toggle('poki', PORTAL === 'poki');
    this.hud.pauseBtn.title = `Settings (${SETTINGS_KEY.label})`;
    // Phones opened straight in the browser go full screen on the first tap, hiding the address bar.
    window.addEventListener('pointerup', () => fullscreenOnPhone(), { once: true });
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.res.max = Math.min(window.devicePixelRatio, mobile ? 1.5 : 2);
    // Everyone starts at full sharpness; phones step down only if the frame rate actually suffers (keepSmooth).
    this.res.ratio = this.res.max;
    this.renderer.setPixelRatio(this.res.ratio);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = mobile ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
    this.scene.background = this.sky;
    this.scene.fog = new THREE.Fog(0x8fd3ff, 90, 420);
    this.env = buildEnv(this.scene);
    if (mobile) {
      this.scene.traverse((o) => {
        if (o instanceof THREE.DirectionalLight && o.castShadow) o.shadow.mapSize.set(1024, 1024);
      });
    }
    this.base = new Base(this.scene, OWN);
    this.hub = new Hub(this.scene);
    this.hub.onUnlock = (i) => this.onMachineUnlock(i);
    // Capsules bouncing nearby click on the floor (anyone's).
    this.hub.onBounce = (at, strength) => {
      const near = 1 - Math.hypot(at.x - this.px, at.z - this.pz) / 18;
      if (near > 0 && (this.state === 'home' || this.state === 'boarding')) this.sfx.bounce(strength * near);
    };
    this.shownBest = this.save.bestSinceRebirth;
    this.remote = new RemoteView(this.scene, this.server);
    this.player = makePlayer();
    this.player.group.traverse((o) => {
      if (o instanceof THREE.Mesh) o.castShadow = true;
    });
    this.scene.add(this.player.group);
    this.applyProfile();
    this.shieldBubble = makeShieldBubble();
    this.player.group.add(this.shieldBubble);
    this.fx = new Particles(this.scene);
    this.sparks = new Sparks(this.scene);
    this.streaks = new Streaks(this.scene);
    this.input = new Input(canvas);
    this.input.setMouseSteer(this.save.mouseSteer);
    this.input.onGesture = () => this.sfx.unlock();
    // Any press anywhere (the main menu's buttons and stage too, not just the game canvas) lets the sound start,
    // so the menu's own music plays before PLAY.
    // iOS lets sound start on the finger lifting (touchend), so that counts too.
    for (const type of ['pointerdown', 'pointerup', 'touchend', 'keydown'] as const)
      document.addEventListener(type, () => this.sfx.unlock(), true);
    this.applyMute();

    const bar = new THREE.Mesh(
      new THREE.BoxGeometry(FLIGHT.lane * 2 + 4, 0.08, 0.08),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8 }),
    );
    this.recordLabel = makeLabel();
    this.recordLabel.sprite.position.set(FLIGHT.lane - 1, 0.7, 0);
    this.recordLine.add(bar, this.recordLabel.sprite);
    this.recordLine.visible = false;
    this.scene.add(this.recordLine);

    // The goal in the sky: the next zone's bigger gems, and the cannon level that reaches them.
    this.goalLabel = makeLabel();
    this.goalLabel.sprite.position.y = 4.4;
    this.goalLabel.sprite.scale.multiplyScalar(1.5);
    this.goal.add(this.goalGem, this.goalLabel.sprite);
    this.goal.visible = false;
    this.scene.add(this.goal);

    this.guide = makeGuide();
    this.scene.add(this.guide.marker, this.guide.ground);

    this.paintCannon();
    platform.onSettingsChange(() => {
      this.applyMute();
      // Y8: out of focus the game stands still, and carries on from there (no catching up on the time away).
      if (PORTAL === 'y8') {
        this.input.reset();
        this.lastUpdate = performance.now();
      }
    });
    // A signed-in CrazyGames player who hasn't picked a name goes by their CrazyGames username.
    void platform.username().then((name) => {
      if (!name || this.save.profile.name) return;
      this.save.profile.name = name.slice(0, 16);
      writeSave(this.save);
      this.applyProfile();
    });
    this.bindUi();
    window.addEventListener('resize', () => this.resize());
    this.resize();

    this.base.sync(this.save);
    this.base.setTrophies(this.trophyCount());
    if (this.save.flightNo > 0) {
      // Returning players start in the showcase, where their brainrots have been earning.
      this.px = HOME_SPOT.x;
      this.py = this.prevY = 0;
      this.pz = HOME_SPOT.z;
      this.camYaw = HOME_YAW;
      this.state = 'home';
    } else {
      // A brand-new player starts on their feet a few steps in front of the cannon (clear of its "Get in"
      // button), looking at it, and the coach points at LAUNCH.
      this.px = FIRST_SPOT.x;
      this.py = this.prevY = 0;
      this.pz = FIRST_SPOT.z;
      this.camYaw = 0;
      this.facing = 0;
      this.state = 'home';
    }
    // Two tabs of the game would overwrite each other's progress: the tab in use claims the save (on opening,
    // coming to the front, or a touch), and any other one stops and offers to reload with the newer save.
    claimSave();
    window.addEventListener('focus', claimSave);
    window.addEventListener('pointerdown', claimSave, true);
    window.addEventListener('keydown', claimSave, true);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') claimSave();
    });
    watchOtherTabs(() => {
      this.otherTab = true;
      this.hud.showModal('Playing in another tab', [document.createTextNode('Your game is open in another tab or window, and that one is saving your progress now. Reload here to carry on with it.')], [
        { label: 'Reload here', primary: true, action: () => location.reload() },
      ]);
    });
    // Progress also saves when the page is hidden or closed (switching apps, closing the tab), not just every
    // few seconds.
    const saveNow = () => {
      if (!this.otherTab) writeSave(this.save);
    };
    window.addEventListener('pagehide', saveNow);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') saveNow();
    });
    // Returning players get the landing menu first (one click to play); new players land straight in the
    // tutorial, as CrazyGames asks.
    if (this.save.flightNo > 0) this.openMenu();
    else this.welcome();
  }

  /**
   * The pause screen's Main menu button: back to the landing menu, from the base or the cannon only (not mid-flight,
   * nor over a panel). The game saves first; PLAY drops the player back where they were.
   */
  private backToMenu(): void {
    if (this.menu || this.settingsOpen || this.breakPending || this.hud.modalOpen || this.hud.shopOpen) return;
    if (this.state !== 'home' && this.state !== 'aim') return;
    this.input.reset();
    this.wheel.close();
    if (!this.otherTab) writeSave(this.save);
    this.openMenu(true);
  }

  /**
   * The landing menu over the live town; PLAY closes it and the welcome-back rewards follow (not when the player
   * came `back` from the game with the pause screen's Main menu button: they just carry on).
   */
  /**
   * Playgama's account sign-in, from the menu or Settings. If the account already holds a save further along than
   * this device's, the page reloads to play that one; otherwise this save is written to the account.
   */
  private async signIn(): Promise<boolean> {
    writeSave(this.save);
    const result = await platform.signIn();
    if (result === 'adopted') {
      this.hud.toast('Signed in! Loading your saved progress...');
      window.setTimeout(() => location.reload(), 1200);
    } else if (result === 'ok') {
      this.hud.toast('Signed in! Your progress now saves to your account.');
    } else if (result === 'unsupported') {
      this.hud.toast("Sign-in isn't available on this site. Your progress still saves on this device.");
    }
    return result === 'ok' || result === 'adopted';
  }

  private openMenu(back = false): void {
    const s = this.save;
    // The menu's own title theme (the game update, which picks the track, rests while the menu is up).
    this.sfx.setMood('menu');
    // The stage: the player posed by the cannon with their two most valuable brainrots (different ones, by what
    // they earn: rarity, then the level of the slot they're on), the best at the player's side.
    const worth = (o: Owned | PadSlot) => padIncome(s, { rarity: o.rarity, level: 'level' in o ? o.level : 1 });
    const owned = [...s.pads.filter((p): p is PadSlot => p !== null), ...s.inventory].sort((a, b) => worth(b) - worth(a));
    const best = owned.filter((o, i) => owned.findIndex((x) => x.name === o.name) === i);
    this.menuScene = new MenuScene(this.env.cannon, s.profile.outfit, best);
    this.menu = new Menu(
      {
        name: s.profile.name,
        best: `${Math.round(s.best)} m`,
        income: formatCoins(incomePerSecond(s)),
        rebirths: s.rebirths,
        collected: s.collected.length,
        total: ROSTER.flat().length,
        sound: !s.muted,
        music: !s.musicOff,
        mouseSteer: platform.isMobile ? undefined : s.mouseSteer,
        canSignIn: platform.canSignIn,
      },
      {
        play: () => {
          fullscreenOnPhone();
          this.menu = null;
          this.menuScene?.dispose();
          this.menuScene = null;
          this.placePill(true);
          this.sfx.unlock();
          // Presses made on the menu (its backdrop reaches the game's canvas) don't carry into play: from the
          // cannon, a stored click would fire it the moment the game resumes.
          this.input.reset();
          if (!back) this.welcome();
        },
        book: () => this.openBook(),
        profile: () => this.openProfile(),
        sound: () => {
          this.toggleMute();
          return !this.save.muted;
        },
        music: () => {
          this.toggleMusic();
          return !this.save.musicOff;
        },
        mouseSteer: () => this.toggleMouseSteer(),
        signIn: () => this.signIn(),
      },
    );
    this.placePill(true);
  }

  /**
   * Prepares every shader the opening view needs (so the first seconds don't stutter) and draws one frame
   * behind the loading screen.
   */
  async warmUp(): Promise<void> {
    // Everything here only saves stutters later: if any of it fails on some browser, the game still starts.
    try {
      this.sfx.prepare();
    } catch {
      // Sound then starts on the first press.
    }
    // Every character, for the card portraits (each row of the roster is one rarity).
    const all = ROSTER.flatMap((row, rarity) => row.map((name) => ({ name, rarity })));
    try {
      await warmIcons(all);
      await this.renderer.compileAsync(this.scene, this.camera);
      if (this.menuScene) await this.renderer.compileAsync(this.menuScene.scene, this.menuScene.camera);
    } catch {
      // Older browsers without parallel shader compiling: the first frame compiles them instead.
    }
    // Every shader drawn once now, not on its first appearance in play (see warmShaders).
    try {
      warmShaders(this.renderer, this.scene, this.camera);
      if (this.menuScene) warmShaders(this.renderer, this.menuScene.scene, this.menuScene.camera);
    } catch {
      // They're then finished on first sight instead, as before.
    }
    this.renderer.render(this.scene, this.camera);
  }

  start(): void {
    requestAnimationFrame(this.frame);
    // Browsers stop animation frames for a window that's hidden or behind another one, so a plain timer keeps
    // the game running then (bots, income, flights); browsers slow timers too, so each tick catches up the
    // time since the last update.
    setInterval(() => {
      const now = performance.now();
      if (now - this.lastUpdate > 250) this.catchUp(now);
    }, 250);
  }

  /**
   * Runs the game forward to `now`: up to 20 seconds in normal small steps (so flights, bots and the economy
   * play out as usual), and any longer gap as income only.
   */
  private catchUp(now: number): void {
    const gap = this.lastUpdate ? (now - this.lastUpdate) / 1000 : 0;
    this.lastUpdate = now;
    if (this.frozen || gap <= 0) return;
    const scaled = gap * this.timeScale;
    let steps = Math.min(scaled, 20);
    while (steps > 0) {
      const dt = Math.min(0.05, steps);
      this.update(dt);
      steps -= dt;
    }
    if (scaled > 20) this.updateEconomy(scaled - 20);
  }

  /** Dev-only: advance the game by fixed 60 fps steps and render once, for testing in throttled tabs. */
  debugStep(seconds: number): { state: State; y: number; vy: number; gems: number; coins: number } {
    for (let t = 0; t < seconds; t += 1 / 60) this.update(1 / 60);
    this.renderer.render(this.scene, this.camera);
    return {
      state: this.state,
      y: Math.round(this.py * 10) / 10,
      vy: Math.round(this.vy * 10) / 10,
      gems: this.runGems,
      coins: Math.floor(this.save.coins),
    };
  }

  private frame = (now: number) => {
    // Phones: at most 60 frames a second. High-end phones refresh at 90-120 Hz; drawing every one of those doubles
    // the work for no visible gain, heats the phone and makes it throttle itself, which is what reads as lag.
    if (this.mobile && this.lastFrame && now - this.lastFrame < 15) {
      requestAnimationFrame(this.frame);
      return;
    }
    const dt = this.lastFrame ? Math.min(0.05, (now - this.lastFrame) / 1000) : 1 / 60;
    this.lastFrame = now;
    // Mobile browsers don't always send a resize after rotating or when their toolbars slide, so the size is
    // checked every frame (two cheap reads) and the picture redrawn to fit when it changes.
    const el = this.renderer.domElement;
    if (el.clientWidth && (el.clientWidth !== this.drawnW || el.clientHeight !== this.drawnH)) this.resize();
    // Back from a pause (another window, a background tab): catch up first; otherwise one normal step.
    if (this.lastUpdate && now - this.lastUpdate > 250) this.catchUp(now);
    else {
      this.lastUpdate = now;
      // The title screen is its own scene: the town stands still behind it (no bots, income or events) until PLAY.
      if (!this.frozen && !this.menu) {
        // Sped up for playtests: several normal-sized steps per frame.
        let left = dt * this.timeScale;
        while (left > 1e-6) {
          const step = Math.min(0.05, left);
          this.update(step);
          left -= step;
        }
        // Active play time: only frames drawn while the tab is on screen count (not background catch-up).
        if (document.visibilityState === 'visible') {
          this.save.playReal = (this.save.playReal ?? 0) + dt;
          this.save.playTime = (this.save.playTime ?? 0) + dt * this.timeScale;
        }
      }
    }
    if (this.menuScene) {
      // The landing menu draws its own stage, not the town.
      this.menuScene.setOutfit(this.save.profile.outfit);
      this.menuScene.update(dt);
      const room = this.menu?.stageRoom(this.drawnW, this.drawnH) ?? { x: 0, y: 0, w: this.drawnW, h: this.drawnH };
      this.menuScene.render(this.renderer, this.drawnW, this.drawnH, room);
    } else {
      if (this.mobile) this.limitShadows(dt);
      // Signs stay readable on small screens; name tags never fill the screen.
      fitSprites(this.camera, window.innerHeight);
      // Plots out of view are skipped whole (hundreds of objects each).
      this.culler.update(this.camera, [this.base.root, ...this.remote.plotGroups()], this.time);
      this.renderer.render(this.scene, this.camera);
    }
    if (this.mobile) this.keepSmooth(dt);
    requestAnimationFrame(this.frame);
  };

  /**
   * Phones: the resolution follows the frame rate. Over each 2-second window, slower than ~45 fps steps the
   * pixel ratio down a notch (never below 1, where it would turn blurry and jagged; resolution was not what made
   * phones slow); three windows in a row faster than ~60 fps step it back up.
   */
  private keepSmooth(dt: number): void {
    const r = this.res;
    r.t += dt;
    r.frames++;
    if (r.t < 2) return;
    const ms = (r.t / r.frames) * 1000;
    r.t = 0;
    r.frames = 0;
    let next = r.ratio;
    if (ms > 22) {
      r.good = 0;
      next = Math.max(Math.min(1, r.max), r.ratio - 0.25);
    } else if (ms < 17.5 && ++r.good >= 3) {
      r.good = 0;
      next = Math.min(r.max, r.ratio + 0.25);
    }
    if (next === r.ratio) return;
    r.ratio = next;
    this.renderer.setPixelRatio(next);
    this.resize();
  }

  /**
   * Phones: only things within SHADOW_NEAR metres of the player cast shadows (the bots' bases alone have hundreds
   * of parts), and the instanced scenery (trees, rocks, hedges) none. Re-picked a few times a second.
   */
  private limitShadows(dt: number): void {
    this.shadowTimer -= dt;
    if (this.shadowTimer > 0) return;
    this.shadowTimer = 0.4;
    const near2 = SHADOW_NEAR * SHADOW_NEAR;
    const px = this.px;
    const py = this.py;
    const pz = this.pz;
    this.scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      // Remember what each part was made to do the first time it's seen.
      if (o.userData.casts === undefined) o.userData.casts = o.castShadow && !(o instanceof THREE.InstancedMesh);
      if (!o.userData.casts) {
        o.castShadow = false;
        return;
      }
      const e = o.matrixWorld.elements;
      const dx = e[12] - px;
      const dy = e[13] - py;
      const dz = e[14] - pz;
      o.castShadow = dx * dx + dy * dy + dz * dz < near2;
    });
  }

  private bindUi(): void {
    const hud = this.hud;
    const onClick = (el: HTMLElement, fn: () => void) =>
      el.addEventListener('click', () => {
        fn();
        el.blur();
      });
    // ◀ ▶ (phones, in flight): held like A and D. Touch events (the most dependable on iOS Safari) and pointer
    // events both; holding is the same either way, so both firing does no harm.
    const steerButton = (el: HTMLElement, side: 'left' | 'right') => {
      const hold = (down: boolean) => (e: Event) => {
        if (e.cancelable) e.preventDefault();
        if (down) this.sfx.unlock();
        this.input.steerButtons[side] = down;
        el.classList.toggle('held', down);
      };
      el.addEventListener('touchstart', hold(true), { passive: false });
      el.addEventListener('touchend', hold(false), { passive: false });
      el.addEventListener('touchcancel', hold(false), { passive: false });
      el.addEventListener('pointerdown', hold(true));
      el.addEventListener('pointerup', hold(false));
      el.addEventListener('pointercancel', hold(false));
      el.addEventListener('pointerleave', hold(false));
      el.addEventListener('contextmenu', (e) => e.preventDefault());
    };
    steerButton(hud.steerLeft, 'left');
    steerButton(hud.steerRight, 'right');
    hud.chuteBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.sfx.unlock();
      this.input.requestChute();
    });
    onClick(hud.againBtn, () => {
      if (this.state === 'reveal') this.goHome();
    });
    // The Tune panel (cheats for playtesting: levels, coins, game speed, reset) only exists in development.
    if (import.meta.env.DEV) onClick(hud.tuneBtn, () => hud.tunePanel.classList.toggle('hidden'));
    else hud.removeTuning();
    onClick(hud.profileBtn, () => this.openProfile());
    onClick(hud.upgradesBtn, () => this.goShop());
    onClick(hud.exitBtn, () => this.exitCannon());
    onClick(hud.launchBtn, () => {
      if (this.state !== 'home' || this.breakPending) return;
      // Y8 allows interstitials only after a press on a button like this one, never by themselves after a landing.
      if (PORTAL === 'y8' && this.adDue()) {
        this.lastAdAt = performance.now();
        this.lastAdFlight = this.save.flightNo;
        this.naturalBreak(() => this.startBoarding());
      } else this.startBoarding();
    });
    onClick(hud.freeBtn, () => this.openRewards());
    // Jump on press, not release, so it feels instant.
    hud.jumpBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.input.pressJump();
    });
    onClick(hud.heightOffer, () => this.claimBoost('height'));
    onClick(hud.bookBtn, () => this.openBook());
    onClick(hud.emoteBtn, () => this.wheel.toggle());
    hud.onEventPill(() => {
      const p = this.events.phase;
      if (p.kind !== 'idle') this.hud.toast(`${p.event.icon} ${p.event.description}`, 'small');
    });
    window.addEventListener('keyup', (e) => {
      if (e.target instanceof HTMLInputElement) return;
      this.wheel.key(e.code, false);
    });
    onClick(hud.backpackBtn, () => this.openBackpack());
    hud.iconFor = brainrotIconInto;
    hud.onBuy = (item) => this.buy(item);
    hud.onAction = () => this.useHere();
    hud.onPadButton = (i) => (i >= this.save.pads.length ? this.expandBase() : this.levelUp(i));
    window.addEventListener('keydown', (e) => {
      // Typing in a text field (the name box, the tuning panel) isn't a shortcut.
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.code === SETTINGS_KEY.code && !e.repeat) {
        if (hud.shopOpen) hud.closeShop();
        else this.openSettings();
        return;
      }
      if (e.code === 'KeyT' && import.meta.env.DEV) hud.tunePanel.classList.toggle('hidden');
      const atBase = !hud.modalOpen && (this.state === 'home' || this.state === 'aim');
      if (this.wheel.key(e.code, true)) {
        e.preventDefault();
        return;
      }
      if (e.code === 'KeyG' && !e.repeat && this.state === 'home' && !hud.modalOpen) {
        this.wheel.show(true);
        return;
      }
      if (e.code === 'KeyB' && atBase) this.openBackpack();
      if (e.code === 'KeyM') this.toggleMute();
    });
    // During an ad break the game takes no keys at all (capture phase, ahead of everything else).
    window.addEventListener(
      'keydown',
      (e) => {
        if (!this.breakPending) return;
        e.stopImmediatePropagation();
        e.preventDefault();
      },
      true,
    );
    onClick(hud.pauseBtn, () => this.openSettings());
    if (import.meta.env.DEV) hud.bindTuning(this.save, {
      changed: () => {
        writeSave(this.save);
        this.refreshShop();
      },
      addCoins: (amount) => {
        this.save.coins += amount;
        writeSave(this.save);
        this.refreshShop();
        this.hud.toast(`+${formatCoins(amount)} coins (test)`, 'good small');
      },
      addGems: (amount) => {
        this.save.gems += amount;
        writeSave(this.save);
        this.hud.toast(`+${formatCoins(amount)} gems (test)`, 'good small');
      },
      setSpeed: (scale) => {
        this.timeScale = scale;
      },
      startEvent: () => this.events.triggerSoon(),
      resetAll: () => {
        clearSave();
        location.reload();
      },
    });
    this.sfx.setMusic(!this.save.musicOff);
  }

  /** The game's own mute, overridden by the portal's (CrazyGames' mute setting, Playgama's audio and pause). */
  private applyMute(): void {
    this.sfx.setMuted(this.save.muted || platform.muted || this.adMute);
  }

  // ---------------------------------------------------------------- pause and breaks

  /**
   * Esc or the gear (top right): the settings window, over the game without stopping it (flights, bots and income
   * carry on behind it; it takes the keys and presses while open). Not over the title menu, a panel or the shop.
   */
  private openSettings(): void {
    if (this.settingsOpen || this.breakPending || this.menu || this.hud.modalOpen || this.hud.shopOpen) return;
    this.settingsOpen = true;
    this.input.reset();
    this.wheel.close();
    new PauseMenu(
      {
        mobile: platform.isMobile,
        sound: !this.save.muted,
        music: !this.save.musicOff,
        mouseSteer: this.save.mouseSteer,
        canSignIn: platform.canSignIn,
      },
      {
        resume: () => {
          this.settingsOpen = false;
          this.input.reset();
          this.placePill(true);
        },
        sound: () => {
          this.toggleMute();
          return !this.save.muted;
        },
        music: () => {
          this.toggleMusic();
          return !this.save.musicOff;
        },
        mouseSteer: () => this.toggleMouseSteer(),
        signIn: () => this.signIn(),
        // Main menu: from the base or the cannon (not mid-flight), from the very start (new players too).
        menu:
          this.state === 'home' || this.state === 'aim'
            ? () => {
                this.settingsOpen = false;
                this.backToMenu();
              }
            : undefined,
      },
    );
    // Poki's pill sits at the very top while settings are open, clear of the full-width buttons.
    if (PORTAL === 'poki') this.sendPill(24);
  }

  private toggleMusic(): void {
    this.save.musicOff = !this.save.musicOff;
    this.sfx.setMusic(!this.save.musicOff);
    writeSave(this.save);
  }

  /** The music follows the flight: the base track at home, then the sky, the storm and space as you climb. */
  private updateMusic(): void {
    // The main menu has its own title theme.
    if (this.menu) {
      this.sfx.setMood('menu');
      return;
    }
    if (this.state === 'fall') return; // keep the flight's track through the fall, switch once landed
    if (this.state !== 'ascent') {
      this.sfx.setMood('base');
      return;
    }
    const zone = zoneIndexAt(this.py);
    this.sfx.setMood(zone >= 3 ? 'space' : zone === 2 ? 'storm' : 'sky');
  }

  /** Settings: the mouse steers in flight and aims the cannon, or (the default) only A/D and the arrows do. */
  private toggleMouseSteer(): boolean {
    this.save.mouseSteer = !this.save.mouseSteer;
    this.input.setMouseSteer(this.save.mouseSteer);
    writeSave(this.save);
    return this.save.mouseSteer;
  }

  private toggleMute(): void {
    this.save.muted = !this.save.muted;
    this.applyMute();
    writeSave(this.save);
  }

  /** The landing menu, while it's up (returning players only), and the little stage drawn behind it. */
  private menu: Menu | null = null;
  private menuScene: MenuScene | null = null;
  /** The settings window is open (the game keeps running behind it), and a rewarded ad is being decided or playing. */
  private settingsOpen = false;
  private breakPending = false;
  /** Everything goes quiet while an ad plays. */
  private adMute = false;

  /** The game doesn't run: in an ad break, paused by the portal (Playgama), or stopped by a test. Time doesn't catch up afterwards. */
  private get frozen(): boolean {
    return this.debugPaused || this.breakPending || this.otherTab || platform.paused;
  }

  /** The game was saved from another tab: this one stops (and stops saving) until it's reloaded. */
  private otherTab = false;

  /** What the flight joystick ring shows (it only moves sideways). */
  private flightStick = { active: true, originX: 0, originY: 0, x: 0, y: 0 };

  /** The canvas size the picture was last drawn for. */
  private drawnW = 0;
  private drawnH = 0;

  private resize(): void {
    // The canvas's own on-screen box, not the window: on iPhones the window size lags behind a rotation and
    // can include the notch margins, which drew the picture squashed. A hidden or collapsed frame reports
    // 0 × 0; a 0/0 aspect would poison the camera with NaN.
    const el = this.renderer.domElement;
    const w = Math.max(1, el.clientWidth || window.innerWidth);
    const h = Math.max(1, el.clientHeight || window.innerHeight);
    this.drawnW = w;
    this.drawnH = h;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.placePill(true);
  }

  /**
   * Poki lays its pill (a small button) over the game's left edge, 24 px down by default: right on the coins. It
   * goes just below the top-left stack instead (coins, gems and the flight's altitude panel), measured with the
   * altitude panel showing. A new screen size places it afresh; otherwise it only ever moves down (once, when the
   * panel first fills in at the cannon), never during a flight.
   */
  private pillTop = 0;
  private placePill(fresh: boolean): void {
    if (PORTAL !== 'poki') return;
    if (fresh) this.pillTop = 0;
    // On the landing menu the pill keeps its own spot (the menu leaves room for it); placed for the game after PLAY.
    if (this.menu) {
      this.pillTop = 0;
      this.sendPill(24);
      return;
    }
    const stack = document.getElementById('topLeft');
    const alt = document.getElementById('alt');
    if (!stack) return;
    const hidden = alt?.classList.contains('hidden-soft') ?? false;
    if (hidden) alt!.classList.remove('hidden-soft');
    const bottom = stack.getBoundingClientRect().bottom;
    if (hidden) alt!.classList.add('hidden-soft');
    const top = Math.round(bottom + 10);
    if (top <= this.pillTop) return;
    this.pillTop = top;
    this.sendPill(top);
  }

  /** Moves Poki's pill, sending only the last of several moves made in a row (the SDK keeps the first otherwise). */
  private pillTimer = 0;
  private sendPill(top: number): void {
    clearTimeout(this.pillTimer);
    this.pillTimer = window.setTimeout(() => platform.movePill(0, top), 80);
  }

  private hasHint(id: string): boolean {
    return this.save.hints.includes(id);
  }

  private completeHint(id: string): void {
    if (!this.hasHint(id)) this.save.hints.push(id);
  }

  // ---------------------------------------------------------------- update

  private update(realDt: number): void {
    this.slowmo = Math.max(0, this.slowmo - realDt);
    const dt = realDt * (this.slowmo > 0 ? 0.3 : 1);
    this.time += dt;
    this.shake *= Math.exp(-realDt * 6);
    this.stun = Math.max(0, this.stun - dt);
    this.invuln = Math.max(0, this.invuln - dt);
    if (this.pulling > 0) {
      this.pulling -= realDt;
      if (this.pulling <= 0) this.showPullResult();
    }
    // The shop, other modals and a pull in progress swallow presses.
    const blocked = this.hud.shopOpen || this.hud.modalOpen || this.pulling > 0;
    const pressed = this.input.consumePressed() && !blocked;
    const space = this.input.consumeSpace() && !blocked;
    // Clicks and taps don't move or select anything any more; drop them.
    this.input.consumeTap();
    const chuteRequested = this.input.consumeChute();

    switch (this.state) {
      case 'aim':
        this.updateAim(dt);
        // Q (or the Exit button) climbs back out.
        if (!blocked && this.input.consumeKey('KeyQ')) {
          this.exitCannon();
          break;
        }
        if (pressed) this.startCharge();
        break;
      case 'charging':
        this.updateAim(dt);
        this.updateCharge(dt);
        if (!this.input.actionDown) this.launch();
        break;
      case 'ascent':
      case 'fall':
        this.updateFlight(dt, chuteRequested);
        break;
      case 'landed':
        this.updateLanded(dt);
        break;
      case 'reveal':
        this.revealT += realDt;
        if (space && this.revealT > 0.6) this.goHome();
        break;
      case 'home':
        this.updateHome(dt, space, blocked);
        break;
      case 'boarding':
        if (this.dive >= 0) {
          this.updateDive(dt);
        } else {
          this.updateWalk(dt);
          if (this.state === 'boarding') this.py = lerp(this.py, this.floorHere(), damp(20, dt));
        }
        break;
    }
    // Machine locks catch up with the player's best only at the base, so an unlock plays out in front of them.
    if (this.state === 'home' || this.state === 'aim' || this.state === 'boarding') this.shownBest = this.save.bestSinceRebirth;
    this.server.setCannonBusy(this.state === 'aim' || this.state === 'charging' || this.dive >= 0);

    // Camera drags only mean something at the base; drop any made during a run.
    if (this.state !== 'home') {
      this.input.consumeOrbitDx();
      this.input.consumeOrbitDy();
    }
    // The joystick ring: the walking stick at the base, and the floating steering stick during a flight.
    const flying = this.state === 'ascent' || this.state === 'fall';
    this.hud.showSteer(flying && this.touchHints && !this.settingsOpen);
    // In the air, the corner's Settings and Profile buttons step aside (nothing to change mid-flight).
    document.body.classList.toggle('in-flight', flying);
    // Falling: the height card drops its "next zone in … m" line (it only matters on the way up).
    document.body.classList.toggle('falling', this.state === 'fall');
    if (flying && this.input.mode === 'touch' && this.input.touchHeld) {
      this.flightStick.originX = this.input.touchOriginX;
      this.flightStick.originY = this.input.touchOriginY;
      this.flightStick.x = this.flightStickAxis();
      this.hud.showStick(this.flightStick);
    } else this.hud.showStick(this.state === 'home' && !blocked ? this.input.stick : null);
    this.updateEconomy(realDt);
    this.updateEvents(realDt);
    this.updateGems(dt);
    this.updateBirds(dt);
    this.updateJetpack(dt);
    this.updateBoosters(dt, blocked);
    this.base.update(this.save, this.time, realDt);
    this.hub.update(this.time, realDt, this.shownBest, this.save.gems, this.px, this.pz);
    {
      const s = this.save;
      const need = rebirthCannonLevel(s);
      const ready = s.cannon >= need;
      const { mult, floor } = this.rebirthPrize();
      this.hub.setRebirth(
        ready,
        ready ? `×${formatMult(mult)} income${floor ? ` + Floor ${floor}` : ''}` : `Cannon Lv ${s.cannon}/${need}`,
        s.cannon / need,
        s.rebirths,
      );
    }
    this.updateServer(realDt);
    this.fx.update(dt);
    this.pops.update(realDt);
    this.updateFireworks(realDt);
    this.updateVisuals(realDt, dt);
    // The reveal screen and the shop are breaks in play.
    // The landing is the end of a level: play stops until the player is home again.
    platform.setPlaying(
      !this.menu && this.state !== 'landed' && this.state !== 'reveal' && !this.hud.shopOpen && !this.hud.modalOpen,
    );
    this.input.endFrame();
  }

  // ---------------------------------------------------------------- charge and launch

  private startCharge(): void {
    this.state = 'charging';
    this.chargeT = 0;
    this.charge = 0;
    this.hud.prompt('');
  }

  private updateCharge(dt: number): void {
    this.chargeT += dt;
    const phase = (this.chargeT / CHARGE.period) % 1;
    this.charge = phase < 0.5 ? phase * 2 : 2 - phase * 2;
    this.hud.showCharge(this.charge);
  }

  private launch(): void {
    this.hud.prompt('');
    const m = this.charge;
    const perfect = m >= CHARGE.perfect[0] && m <= CHARGE.perfect[1];
    const green = m >= CHARGE.green[0] && m <= CHARGE.green[1];
    const bonus = perfect ? CHARGE.perfectBonus : green ? CHARGE.greenBonus : 0;

    this.save.flightNo += 1;
    // The Jetpack boost: this launch fires the jetpack and flies higher, using up one of its launches.
    const boost = this.save.heightFlights > 0 ? AD_REWARDS.heightBoost : 0;
    if (boost) {
      this.save.heightFlights -= 1;
      this.jetFlight = true;
      const left = this.save.heightFlights;
      this.hud.toast(`{rocket} Jetpack +${Math.round(boost * 100)}%${left ? ` (${left} more)` : ''}`, 'good small');
    }
    writeSave(this.save);

    const apex = flightApex(this.save, bonus, boost);
    const tUp = FLIGHT.ascentTime(apex);
    const v0 = (2 * (apex - MUZZLE_Y)) / tUp;
    this.gUp = v0 / tUp;
    this.vy = v0;
    this.vTerminal = Math.max(FLIGHT.minTerminal, apex / (tUp * 0.9));
    this.gFall = this.vTerminal / FLIGHT.terminalReach;
    this.apex = 0;
    this.chute = 'closed';
    this.chuteWarned = false;
    this.bullseye = false;
    this.landing = '';
    this.recordPassed = false;
    this.zoneShown = 0;
    this.runGems = 0;
    this.gemsLost = 0;
    this.input.consumeTouchDx();
    this.lane = FLIGHT.lane * clamp(this.camera.aspect, 0.55, 1);
    // The flight sets off the way the cannon was swung, as if steered there, then the player's own steering
    // takes over: a cannon aimed left feels like the mouse started on the left.
    const swing = this.aimShown;
    this.vx = swing * FLIGHT.steerSpeed * 0.8;
    this.shields = this.save.shield;
    this.aimTarget = swing * this.lane * 0.75;
    this.aimHold = Math.abs(swing) > 0.05 ? AIM_HOLD : 0;
    this.targetX = this.aimHold > 0 ? this.aimTarget : this.px;
    this.aim = 0;
    this.recoil = 1;
    this.recordLabel.sprite.position.x = this.lane - 1;
    this.spawnRun(apex, v0, tUp);
    this.state = 'ascent';
    this.launchT = this.time;

    this.hud.showCharge(null);
    this.hud.setFlight(this.save.flightNo);
    this.recordLine.visible = this.save.best > 1;
    this.recordLine.position.y = this.save.best;
    this.recordLabel.set(`BEST ${Math.round(this.save.best)} m`);

    const muzzle = this.tmp.set(this.px, MUZZLE_Y + 1.2, 0);
    this.fx.burst(muzzle, { count: 26, color: 0xd9dde3, speed: 7, life: 1.1, size: 1.6, grow: 2.5, up: 2, drag: 2.5 });
    this.fx.burst(muzzle, { count: 10, color: 0xffb347, speed: 9, life: 0.35, size: 1.1 });
    if (bonus > 0) {
      this.fx.burst(muzzle, {
        count: perfect ? 40 : 18,
        color: perfect ? 0xffe066 : 0x9dffb0,
        speed: 14,
        life: 0.8,
        size: 0.5,
        up: 6,
      });
    }
    this.shake = 0.35 + bonus * 1.6;
    this.sfx.boom(0.6 + bonus);
    if (perfect) {
      this.hud.toast('PERFECT LAUNCH!', 'gold');
      this.sfx.sparkle();
    } else if (green) {
      this.hud.toast('GREAT LAUNCH!', 'good');
    }
  }

  /** Places gems along the predicted ascent, so every row passes by at a readable pace. */
  private spawnRun(apex: number, v0: number, tUp: number): void {
    const flight = this.save.flightNo;
    const width = FLIGHT.spawnHalfWidth * (this.lane / FLIGHT.lane);
    // A Storm Layer flight blasts through Low Sky too fast to collect anything, so nothing spawns there.
    const apexZone = Math.min(zoneIndexAt(apex), MAX_ZONE);
    const floor = apexZone >= 2 ? ZONES[apexZone - 1].from : 14;
    if (flight === 1) {
      // Tutorial: a straight line of gems up the flight path, enough for the first gacha pull.
      const n = GEMS.tutorialLine;
      for (let i = 0; i < n; i++) this.addGem(0, 12 + ((apex - 20) * i) / (n - 1), false);
    } else {
      let lastY = -Infinity;
      for (let t = 0.6; t < tUp - 0.1; t += FLIGHT.pickupStep * rand(0.8, 1.2)) {
        const y = MUZZLE_Y + v0 * t - 0.5 * this.gUp * t * t;
        if (y < floor || y - lastY < FLIGHT.pickupMinGap) continue;
        lastY = y;
        const x = rand(-width, width);
        this.addGem(x, y, Math.random() < GEMS.bigChance);
        // Now and then a pair, side by side.
        if (Math.random() < 0.3) this.addGem(clamp(x + (x > 0 ? -2.6 : 2.6), -width, width), y + 0.5, false);
      }
      this.maybeSpawnJetpack(apex, floor, width);
    }

    const mode = this.save.hazards;
    if (mode === 'on' || (mode === 'auto' && flight >= TUTORIAL.hazardFromFlight)) {
      // A few hazards, a little denser with height, capped per flight.
      const h = HAZARD_SPACING;
      // At high cannon levels the first stretch flashes by too fast to dodge anything, so hazards only start
      // where the ascent has slowed to a dodgeable speed.
      const dodgeable = MUZZLE_Y + Math.max(0, (v0 * v0 - HAZARD_MAX_SPEED * HAZARD_MAX_SPEED) / (2 * this.gUp));
      let count = 0;
      for (let y = Math.max(h.start, floor, dodgeable); y < apex - 3 && count < h.maxPerFlight; count++) {
        this.addBird(y);
        y += lerp(h.gapLow, h.gapHigh, Math.min(1, y / 1500)) * rand(0.8, 1.2);
      }
    }
  }

  /** A gem worth its zone's value; big ones are gold and worth GEMS.bigMultiplier times as much. */
  private addGem(x: number, y: number, big: boolean): void {
    const zone = ZONES[Math.min(zoneIndexAt(y), MAX_ZONE)];
    const color = big ? 0xffd23f : zone.gemColor;
    const rig = makeGem(color, big);
    rig.group.position.set(x, y, 0);
    this.scene.add(rig.group);
    this.gems.push({
      value: zone.gems * (big ? GEMS.bigMultiplier : 1),
      big,
      color,
      rig,
      x,
      y,
      state: 'floating',
      t: 0,
      seed: Math.random() * 10,
    });
  }

  /** Birds below the Storm Layer; planes and thunderclouds inside it. */
  private addBird(y: number): void {
    const zone = zoneIndexAt(y);
    // Birds low down, planes and storm clouds in the Storm Layer, satellites at the Edge of Space, meteors in Outer Space.
    const kind: HazardKind =
      zone < 2 ? 'bird' : zone === 3 ? 'satellite' : zone >= 4 ? 'meteor' : Math.random() < 0.5 ? 'plane' : 'storm';
    const rig =
      kind === 'bird'
        ? makeBird(ZONES[zone].hazard)
        : kind === 'plane'
          ? makePlane()
          : kind === 'satellite'
            ? makeSatellite()
            : kind === 'meteor'
              ? makeMeteor()
              : makeStormCloud();
    this.scene.add(rig.group);
    this.birds.push({
      kind,
      rig,
      x: rand(-this.lane, this.lane),
      y,
      baseY: y,
      dir: Math.random() < 0.5 ? -1 : 1,
      speed: rand(...HAZARDS[kind].speed),
      seed: Math.random() * 10,
      hit: false,
      vy: 0,
    });
  }

  // ---------------------------------------------------------------- flight

  private updateFlight(dt: number, chuteRequested: boolean): void {
    // Falling for real (past the pause at the top): the "Next: …" card goes, so it isn't over the fall.
    if (this.state === 'fall' && this.vy < -4) this.hud.hideGoalCard();
    this.prevX = this.px;
    this.prevY = this.py;

    if (this.state === 'ascent') {
      this.vy -= this.gUp * dt;
      if (this.vy <= 0) {
        this.vy = 0;
        this.reachApex();
      }
    } else if (this.chute === 'closed') {
      this.vy = Math.max(this.vy - this.gFall * dt, -this.vTerminal);
    } else {
      // A parachute opened high comes down fast (it would take ages otherwise), slowing to a gentle drift
      // for the last stretch.
      const drift = FLIGHT.chuteSpeed + Math.max(0, this.py - 14) * 0.8;
      const target = this.chute === 'open' ? -Math.min(drift, Math.max(FLIGHT.chuteSpeed, this.vTerminal * 0.85)) : -this.vTerminal * 0.55;
      this.vy += (target - this.vy) * damp(FLIGHT.chuteDecel, dt);
    }
    this.py += this.vy * dt;
    this.steer(dt);

    if (this.state === 'fall' && chuteRequested && this.chute === 'closed') this.openChute();
    this.collide();

    if (this.state === 'ascent') this.announceZone();
    if (this.state === 'ascent' && !this.recordPassed && this.save.best > 5 && this.py > this.save.best) {
      this.recordPassed = true;
      this.hud.toast('NEW RECORD!', 'gold');
      this.sfx.ding();
    }
    if (this.state === 'fall') this.updateGroundBar();
    if (this.py <= 0) {
      this.py = 0;
      this.land();
    }
  }

  /**
   * Entering a new zone on the way up: its name and gem value, bigger (with a sparkle and a moment of slow
   * motion) the first time the player has ever reached it.
   */
  private announceZone(): void {
    const zone = Math.min(zoneIndexAt(this.py), MAX_ZONE);
    if (zone <= this.zoneShown) return;
    this.zoneShown = zone;
    const first = this.save.best < ZONES[zone].from;
    const z = ZONES[zone];
    const css = `#${z.gemColor.toString(16).padStart(6, '0')}`;
    this.hud.toast(first ? `NEW ZONE: ${z.name.toUpperCase()}!` : z.name.toUpperCase(), first ? 'big' : '', css);
    this.hud.toast(`Gems worth ×${z.gems}`, 'small', css);
    if (first) {
      this.slowmo = Math.max(this.slowmo, 0.5);
      this.sfx.zone();
      this.sfx.sparkle();
      this.server.reportLocal({ kind: 'zone', text: `reached ${z.name}!` });
    } else {
      this.sfx.ding();
    }
  }

  /**
   * The flight joystick's tilt, -1 (full left) to 1 (full right): the finger's distance from where it first
   * touched, with a small dead zone so a resting thumb doesn't drift.
   */
  private flightStickAxis(): number {
    const dx = this.input.touchPx - this.input.touchOriginX;
    const dead = FLIGHT_STICK.dead;
    if (Math.abs(dx) < dead) return 0;
    return clamp((dx - Math.sign(dx) * dead) / (FLIGHT_STICK.radius - dead), -1, 1);
  }

  private steer(dt: number): void {
    const lane = this.lane;
    const maxSpeed =
      FLIGHT.steerSpeed * trackBoost(this.save, 'steering') * (this.chute === 'closed' ? 1 : FLIGHT.chuteSteer);
    if (this.stun > 0) {
      this.vx *= Math.max(0, 1 - 6 * dt);
    } else {
      // The steering zones win while one is held, whatever else the input last was. On a touch screen, with
      // nothing held, the player simply stops drifting sideways: no momentum carries them on after letting go
      // (and a stray mouse reading from the last touch can't steer them).
      const held = this.input.steerButtons.left || this.input.steerButtons.right;
      let steering = true;
      if (held) this.targetX = this.px + this.input.buttonAxis * lane;
      else if (this.touchHints && !(this.input.mode === 'touch' && this.input.touchHeld)) {
        this.input.consumeTouchDx();
        steering = false;
      } else
        switch (this.input.mode) {
          case 'mouse':
            this.targetX = (this.input.mouseX * 2 - 1) * lane * 1.15;
            break;
          case 'touch':
            // A floating joystick: wherever the finger first touches is the centre, and dragging left or right
            // of it steers that way, harder the further it goes (like A/D, but analog).
            this.input.consumeTouchDx();
            if (this.input.touchHeld) this.targetX = this.px + this.flightStickAxis() * lane;
            else steering = false;
            break;
          case 'keys':
            this.targetX = this.px + this.input.axis * lane;
            if (this.input.axis === 0) steering = false;
            break;
        }
      if (!steering) {
        // Let go: stop where they are.
        this.targetX = this.px;
        this.vx *= Math.max(0, 1 - 25 * dt);
      }
      this.targetX = clamp(this.targetX, -lane, lane);
      if (this.aimHold > 0) {
        // Leaning the way the cannon was swung, fading into the player's own steering.
        const k = this.aimHold / AIM_HOLD;
        this.targetX = lerp(this.targetX, this.aimTarget, k * k);
        this.aimHold = Math.max(0, this.aimHold - dt);
      }
      const want = clamp((this.targetX - this.px) * 6, -maxSpeed, maxSpeed);
      this.vx += (want - this.vx) * damp(14, dt);
    }
    this.px = clamp(this.px + this.vx * dt, -lane, lane);
  }

  private collide(): void {
    const ax = this.prevX;
    const ay = this.prevY + BODY_MID;
    const bx = this.px;
    const by = this.py + BODY_MID;

    const reach = FLIGHT.playerRadius + FLIGHT.pickupRadius * trackBoost(this.save, 'magnet');
    for (const g of this.gems) {
      if (g.state === 'floating' && segmentDistance(ax, ay, bx, by, g.x, g.y) < reach) this.grabGem(g);
    }
    const jet = this.jetPickup;
    if (jet && this.state === 'ascent' && segmentDistance(ax, ay, bx, by, jet.x, jet.group.position.y) < reach + 0.6) this.grabJetpack();

    if (this.invuln > 0) return;
    for (const b of this.birds) {
      if (b.hit) continue;
      if (segmentDistance(ax, ay, bx, by, b.x, b.y) < FLIGHT.playerRadius + HAZARDS[b.kind].radius) {
        this.hitBird(b);
        return;
      }
    }
  }

  private grabGem(g: Gem): void {
    g.state = 'taken';
    g.t = 0;
    const value = Math.max(1, Math.round(g.value * trackBoost(this.save, 'finder') * this.gemMult()));
    this.runGems += value;
    const at = this.tmp.set(g.x, g.y, 0);
    this.fx.burst(at, { count: g.big ? 24 : 8, color: g.color, speed: g.big ? 9 : 6, life: 0.5, size: g.big ? 0.7 : 0.45 });
    this.floatAt(at.setY(g.y + 1.2), `+${value}`, 'gem');
    this.sfx.pop(g.big ? 4 : 1);
    if (g.big) {
      this.slowmo = Math.max(this.slowmo, 0.25);
      this.hud.toast(`BIG GEM! +${value}`, 'gold');
      this.sfx.sparkle();
    }
  }

  private hitBird(b: Bird): void {
    b.hit = true;
    b.vy = 14;
    if (this.shields > 0) {
      // A shield takes the hit: the bubble flares and pops, the hazard bounces off, nothing is lost.
      this.shields -= 1;
      this.shieldFlash = 1;
      this.invuln = 0.6;
      this.shake = Math.max(this.shake, 0.25);
      this.fx.burst(this.tmp.set(this.px, this.py + BODY_MID, 0), { count: 26, color: 0x7fe8ff, speed: 9, life: 0.6, size: 0.5 });
      this.sfx.shieldBlock();
      this.hud.toast(this.shields ? `BLOCKED! ${this.shields} shield${this.shields > 1 ? 's' : ''} left` : 'BLOCKED! Last shield gone', 'good small');
      return;
    }
    this.invuln = 0.9;
    this.stun = 0.3;
    this.shake = Math.max(this.shake, 0.4);
    const rising = this.state === 'ascent';
    this.vy *= rising ? FLIGHT.hitSlow : 0.7;
    this.fx.burst(this.tmp.set(b.x, b.y, 0), { count: 14, color: 0xffffff, speed: 6, life: 0.7, size: 0.45, gravity: 4 });
    this.sfx.hit();
    // A hit knocks some of the run's gems loose (none during the tutorial flights).
    const tutorial = this.save.flightNo <= TUTORIAL.noDropFlights;
    const lost = tutorial ? 0 : Math.min(this.runGems, Math.max(1, Math.round(this.runGems * GEMS.hitLoss)));
    const word = HAZARDS[b.kind].toast;
    if (lost > 0) {
      this.runGems -= lost;
      this.gemsLost += lost;
      this.fx.burst(this.tmp.set(this.px, this.py + BODY_MID, 0), {
        count: 12,
        color: 0x3fc8ff,
        speed: 8,
        life: 0.9,
        size: 0.45,
        gravity: 12,
      });
      this.hud.toast(`${word} -${lost} gems`, 'bad small');
    } else {
      this.hud.toast(rising ? word : `${word}`, 'bad small');
    }
  }

  private reachApex(): void {
    this.apex = this.py;
    this.state = 'fall';
    const goal = this.showGoal();
    this.slowmo = Math.max(this.slowmo, goal ? 1.1 : 0.55);
    this.hud.toast(`${Math.round(this.apex)} m`, 'big');
    this.save.bestSinceRebirth = Math.max(this.save.bestSinceRebirth, this.apex);
    if (this.apex > this.save.best) {
      this.save.best = this.apex;
      writeSave(this.save);
    }
  }

  /** From flight 4, the apex shows a silhouette from the next locked zone and the cannon level it needs. */
  private showGoal(): boolean {
    if (this.save.flightNo < TUTORIAL.goalFromFlight) return false;
    const next = zoneIndexAt(this.apex) + 1;
    if (next > MAX_ZONE) return false;
    const zone = ZONES[next];
    const level = levelToReach(zone.from);
    // A zone that's still closed: the flight stops just under it, and only a rebirth opens it.
    const closed = next > zoneCap(this.save);
    if (!closed && this.save.cannon >= level) return false;
    this.goal.position.set(0, this.apex + 13, -2);
    this.goal.visible = true;
    this.goalGem.clear();
    const gem = makeGem(zone.gemColor, true);
    gem.group.scale.setScalar(3.2);
    this.goalGem.add(gem.group);
    // In the sky, just the zone's name over its gem; the details go in a heads-up card that stays readable.
    this.goalLabel.set(zone.name, '#ffe58a');
    const color = `#${zone.gemColor.toString(16).padStart(6, '0')}`;
    this.hud.goalCard(
      `Next: ${zone.name}`,
      closed ? 'Rebirth to break through!' : `${zone.gems}× gems up there · needs Cannon Lv ${level}`,
      color,
    );
    return true;
  }

  /** The parachute upgrade lengthens the safe window by letting it run closer to the ground. */
  private chuteLate(): number {
    const late = this.save.flightNo <= TUTORIAL.wideChuteFlights ? CHUTE.tutorialLate : CHUTE.late;
    return late / trackBoost(this.save, 'chute');
  }

  private secondsToImpact(): number {
    return this.py / Math.max(1, -this.vy);
  }

  private updateGroundBar(): void {
    if (this.chute !== 'closed') return;
    const tau = this.secondsToImpact();
    const late = this.chuteLate();
    const bullLo = late + CHUTE.bullseyeAt - CHUTE.bullseyeWidth / 2;
    // The bar rides beside the player on screen.
    const at = this.tmp.set(this.px, this.py + BODY_MID, this.pz).project(this.camera);
    this.hud.placeGround(((at.x + 1) / 2) * window.innerWidth, ((1 - at.y) / 2) * window.innerHeight);
    this.hud.showGround(
      clamp(tau / CHUTE.barSeconds, 0, 1),
      late / CHUTE.barSeconds,
      (late + CHUTE.perfectSpan) / CHUTE.barSeconds,
      [bullLo / CHUTE.barSeconds, (bullLo + CHUTE.bullseyeWidth) / CHUTE.barSeconds],
      this.py,
      this.bullseyeBonus(),
    );
    const urgent = tau < 3.2;
    this.hud.showChute(true, urgent);
    // From a little before the gold zone: the alarm. The screen's edges pulse red, the button bounces, a hand
    // taps it, and it beeps until the parachute opens.
    if (tau < this.chuteWarnAt()) {
      if (!this.chuteWarned) {
        this.chuteWarned = true;
        this.hud.toast('OPEN PARACHUTE!', 'bad big flash', undefined, 1500);
        this.hud.chuteAlarm(true);
      }
      if (this.time - this.beepAt > 0.32) {
        this.beepAt = this.time;
        this.sfx.alarm();
      }
    }
    if (urgent && this.save.flightNo <= TUTORIAL.wideChuteFlights) {
      this.hud.prompt(this.touchHints ? 'Tap PARACHUTE!' : 'Press Space or click to open your parachute!', true);
    }
  }

  /** Seconds to impact when the parachute alarm starts: comfortably before the gold zone. */
  private chuteWarnAt(): number {
    return this.chuteLate() + CHUTE.perfectSpan + 0.9;
  }

  private openChute(): void {
    const tau = this.secondsToImpact();
    const late = this.chuteLate();
    this.sfx.chute();
    this.hud.chuteAlarm(false);
    this.hud.showChute(false);
    this.hud.showGround(null);
    this.hud.prompt('');
    if (tau < late) {
      this.chute = 'tangled';
      this.hud.toast('TOO LATE!', 'bad');
      return;
    }
    this.chute = 'open';
    const perfect = tau < late + CHUTE.perfectSpan;
    const lo = late + CHUTE.bullseyeAt - CHUTE.bullseyeWidth / 2;
    const bullseye = tau >= lo && tau <= lo + CHUTE.bullseyeWidth;
    this.bullseye = bullseye;
    this.landing = bullseye ? 'Bullseye landing' : perfect ? 'Perfect landing' : 'Safe landing';
    if (bullseye) {
      this.hud.toast(`BULLSEYE! ×${this.bullseyeBonus()} GEMS`, 'gold big');
      this.sfx.sparkle();
      this.slowmo = Math.max(this.slowmo, 0.4);
      this.fx.burst(this.tmp.set(this.px, this.py + 2, this.pz), { count: 40, color: 0xffd84a, speed: 10, life: 0.9, size: 0.6 });
    } else if (perfect) {
      this.hud.toast('PERFECT TIMING!', 'gold');
    }
  }

  // ---------------------------------------------------------------- landing

  private land(): void {
    this.vx = 0;
    this.vy = 0;
    this.hud.chuteAlarm(false);
    this.hud.showChute(false);
    this.hud.showGround(null);
    this.hud.prompt('');
    const at = this.tmp.set(this.px, 0.3, this.pz);

    if (this.chute === 'open') {
      this.state = 'landed';
      this.landedT = 0.5;
      this.fx.burst(at, { count: 12, color: 0xd8c3a0, speed: 4, life: 0.7, size: 1, grow: 1.5, flatten: 0.3, up: 0.5 });
      this.sfx.thud(0.35);
      this.hud.toast(this.landing.toUpperCase(), this.landing.startsWith('Perfect') ? 'gold' : 'good');
      return;
    }

    const tangled = this.chute === 'tangled';
    this.landing = tangled ? 'Crash landing' : 'No parachute';
    const tutorial = this.save.flightNo <= TUTORIAL.noDropFlights;
    const share = tangled ? CRASH_DROP.tangled : CRASH_DROP.noChute;
    const lost = tutorial ? 0 : Math.floor(this.runGems * share);
    if (lost > 0) {
      this.runGems -= lost;
      this.gemsLost += lost;
      this.fx.burst(this.tmp.set(this.px, 1, this.pz), { count: 18, color: 0x3fc8ff, speed: 10, life: 1, size: 0.5, up: 6, gravity: 14 });
    }

    this.state = 'landed';
    this.landedT = 1.5;
    this.bounceVy = 9;
    this.bounces = 2;
    this.spin = rand(9, 13) * (Math.random() < 0.5 ? -1 : 1);
    this.fx.burst(at, { count: 30, color: 0xd8c3a0, speed: 9, life: 1.1, size: 1.4, grow: 2, flatten: 0.35, up: 1.5 });
    this.shake = 1;
    this.sfx.thud(1);
    this.hud.toast(tangled ? 'CRASH!' : 'SPLAT!', 'bad big');
    if (lost > 0) this.hud.toast(`Lost ${lost} gems`, 'bad small');
    else if (tutorial && this.runGems) this.hud.toast('Tutorial: no gems lost', 'small');
  }

  /** Comic ragdoll: two shrinking bounces, then the body lies flat until the reveal. */
  private updateLanded(dt: number): void {
    if (this.bounces > 0) {
      this.bounceVy -= 28 * dt;
      this.py += this.bounceVy * dt;
      if (this.py <= 0) {
        this.py = 0;
        this.bounces--;
        this.bounceVy = this.bounces > 0 ? Math.abs(this.bounceVy) * 0.45 : 0;
        this.fx.burst(this.tmp.set(this.px, 0.3, this.pz), {
          count: 8,
          color: 0xd8c3a0,
          speed: 4,
          life: 0.6,
          size: 0.9,
          grow: 1.5,
          flatten: 0.3,
        });
        this.sfx.thud(0.4);
      }
    }
    this.landedT -= dt;
    if (this.landedT <= 0 && !this.breakPending) this.showReveal();
  }

  /** The run's gems go into the wallet with a toast, and the player heads straight home: no result window. */
  private showReveal(): void {
    if (this.bullseye) {
      this.runGems = Math.round(this.runGems * this.bullseyeBonus());
      this.bullseye = false;
    }
    this.save.gems += this.runGems;
    writeSave(this.save);
    // No ad here on Poki (it asks for commercial breaks only when leaving the pause screen for play). Playgama asks
    // for interstitials at natural pauses: the end of a flight, once the tutorial's first flights are done.
    const gems = this.runGems;
    if (gems > 0) {
      this.hud.toast(`+${formatCoins(gems)} gems`, 'gold big');
      this.sfx.coin();
    } else {
      this.hud.toast('No gems this run', 'small');
    }
    if (PORTAL === 'playgama' && this.adDue()) {
      this.lastAdAt = performance.now();
      this.lastAdFlight = this.save.flightNo;
      this.naturalBreak(() => this.goHome());
    } else this.goHome();
  }

  /**
   * A natural break in play (the end of a flight): the platform may show an ad here. Everything goes quiet while it
   * plays, and the game carries on with `then` without catching up the time the ad took.
   */
  private lastAdAt = performance.now() + PLAYGAMA_FIRST_AD_MS - PLAYGAMA_AD_GAP_MS;
  private lastAdFlight = 0;

  /** An end-of-flight ad is due: past the tutorial, and enough flights and minutes since the last one. */
  private adDue(): boolean {
    const n = this.save.flightNo;
    if (n < PLAYGAMA_ADS_FROM_FLIGHT) return false;
    if (this.lastAdFlight && n - this.lastAdFlight < PLAYGAMA_AD_EVERY_FLIGHTS) return false;
    return performance.now() - this.lastAdAt >= PLAYGAMA_AD_GAP_MS;
  }

  private naturalBreak(then: () => void): void {
    this.breakPending = true;
    this.input.reset();
    void platform
      .commercialBreak(() => {
        this.adMute = true;
        this.applyMute();
      })
      .then(() => {
        this.adMute = false;
        this.applyMute();
        this.input.reset();
        this.lastUpdate = performance.now();
        this.breakPending = false;
        then();
      });
  }

  private clearRun(): void {
    this.dropJetpack();
    for (const g of this.gems) this.scene.remove(g.rig.group);
    for (const b of this.birds) this.scene.remove(b.rig.group);
    this.gems = [];
    this.birds = [];
    this.goal.visible = false;
    this.recordLine.visible = false;
  }

  // ---------------------------------------------------------------- base

  /** After a run the player stays where they landed, in control, with the camera behind them. */
  private goHome(): void {
    this.clearRun();
    this.hud.hideReveal();
    this.hud.chuteAlarm(false);
    writeSave(this.save);
    this.state = 'home';
    this.walking = false;
    this.walkVel.set(0, 0);
    this.camYaw = 0;
    this.facing = 0;
    // Back from the first flight: who the others in town are, said once.
    if (!this.hasHint('bots')) {
      this.completeHint('bots');
      this.after(1.6, () => this.hud.toast('Everyone else in town is a bot. Out-earn them on the leaderboards!', 'small'));
    }
  }

  /** A machine the player is standing on a pull pad of, and which pad (×1 or ×10), or null. */
  private pullPadUnder(): { index: number; ten: boolean } | null {
    for (let i = 0; i < GACHA.length; i++) {
      for (const ten of [false, true]) {
        const p = pullPad(i, ten);
        if (Math.hypot(p.x - this.px, p.z - this.pz) < PAD_RADIUS + 0.15) return { index: i, ten };
      }
    }
    return null;
  }

  /** A machine unlocking in front of the player: the padlock bursts off, with a chime and confetti. */
  private onMachineUnlock(i: number): void {
    const tier = GACHA[i];
    const at = machineAt(i);
    this.sfx.unlockChime();
    this.hud.toast(`${tier.short} MACHINE UNLOCKED!`, 'gold big');
    this.after(0.45, () =>
      this.fx.burst(new THREE.Vector3(at.x + 1.6, 3.2, at.z), { count: 60, color: 0xffd84a, speed: 12, life: 1.2, size: 0.6, up: 6 }),
    );
  }

  /**
   * Pulls machine `index` `count` times, from its ×1 or ×10 pad: spends the gems, spins the machine, and shows
   * the cards once it stops. No panel: the machine itself is the interface.
   */
  private pullMachine(index: number, count: number): void {
    const s = this.save;
    const tier = GACHA[index];
    if (!tierUnlocked(s, tier)) {
      this.hud.toast(`Fly to ${tier.unlockBest} m to unlock ${tier.short}`, 'small');
      this.hub.refuse(index);
      this.sfx.full();
      return;
    }
    const cost = tier.cost * count;
    if (s.gems < cost) {
      this.hud.toast(`Need ${formatCoins(cost - s.gems)} more gems`, 'bad small');
      this.hub.refuse(index);
      this.sfx.full();
      return;
    }
    const got: Owned[] = [];
    for (let i = 0; i < count; i++) {
      const one = pull(s, tier, this.luck());
      if (!one) break;
      got.push(one);
    }
    const isNew = got.map((o) => this.addToBook(o.name));
    this.completeHint('pull');
    this.completeHint(`tier-${tier.id}`);
    this.autoDisplay();
    writeSave(s);
    // The machine spins with a soft ratchet, spits out a capsule in the best result's colour (glowing for an
    // Epic or better), and the big sound comes when the capsule pops open.
    const best = got.reduce((a, b) => (b.rarity > a.rarity ? b : a));
    this.pulling = this.hub.spin(index, count, RARITIES[best.rarity].color, best.rarity >= 3);
    this.sfx.gachaSpin(count > 1 ? 1.9 : 1.5, count > 1, best.rarity >= 3);
    this.pendingPull = { got, index, isNew };
    // The cards' portraits get drawn while the machine spins.
    prefetchIcons(got);
  }

  private showPullResult(): void {
    const pending = this.pendingPull;
    this.pendingPull = null;
    if (!pending) return;
    const best = pending.got.reduce((a, b) => (b.rarity > a.rarity ? b : a));
    this.fx.burst(this.hub.machineExit(pending.index, this.tmp), {
      count: 20 + best.rarity * 12,
      color: RARITIES[best.rarity].color,
      speed: 8 + best.rarity,
      life: 0.9,
      size: 0.6,
      up: 5,
    });
    this.sfx.capsule();
    if (best.rarity >= 4) platform.happytime();
    if (best.rarity >= 3) {
      const r = RARITIES[best.rarity];
      this.server.reportLocal({ kind: 'pull', text: `pulled ${r.name === 'Epic' ? 'an' : 'a'} ${r.name.toUpperCase()} ${best.name}!`, rarity: best.rarity });
    }
    // Flip the cards, then straight back to the machine: still on the pad, pulling again is one more press.
    const title = pending.got.length > 1 ? `Tap the cards to flip them!` : 'Tap the card to flip it!';
    // The very first brainrot gets the full celebration, whatever its rarity.
    const first = !this.hasHint('first-card') && this.save.pulls <= pending.got.length;
    this.completeHint('first-card');
    this.hud.revealCards(
      this.revealItems(pending.got, pending.isNew),
      title,
      (item) => {
        this.onCardFlip(item);
        if (first) this.sfx.fanfare(4);
      },
      () => {},
      () => this.sfx.suspense(),
      first,
    );
  }

  /** Cards for the flip reveal, noting where each brainrot went. */
  private revealItems(got: Owned[], isNew: boolean[]): RevealItem[] {
    return got.map((o, i) => ({
      name: o.name,
      rarity: o.rarity,
      isNew: isNew[i],
      note: this.save.pads.some((slot) => slot?.name === o.name) ? 'On display' : 'In backpack',
      income: `+${formatRate(padIncome(this.save, { rarity: o.rarity }))}/s`,
    }));
  }

  /**
   * Each flip pops; Rare and better get a fanfare (grander the rarer), call out their rarity and sing their
   * name; Epic and better shake the screen too.
   */
  private onCardFlip(item: RevealItem): void {
    this.sfx.flip();
    this.sfx.pop(item.rarity);
    if (item.rarity >= RARE) {
      this.queueShout(item);
      this.hud.toast(`${RARITIES[item.rarity].name.toUpperCase()}!`, item.rarity >= 4 ? 'big grand' : 'big', RARITIES[item.rarity].css);
    }
    if (item.rarity >= 3) this.shake = Math.max(this.shake, item.rarity >= 5 ? 1.2 : item.rarity >= 4 ? 0.8 : 0.4);
  }

  /** A shout (fanfare + sung name) waiting to play, and until when the last one is still sounding. */
  private shoutPending: RevealItem | null = null;
  private shoutBusyUntil = 0;
  private shoutTimer = 0;

  /**
   * Only one shout at a time: flips close together (a ×10 pull) pick their rarest to shout, and flips while a
   * shout is still sounding stay quiet.
   */
  private queueShout(item: RevealItem): void {
    if (performance.now() < this.shoutBusyUntil) return;
    // Wait for a pause in the flips (Flip all turns one every 0.16 s, rarest last), then shout the rarest.
    if (!this.shoutPending || item.rarity >= this.shoutPending.rarity) this.shoutPending = item;
    clearTimeout(this.shoutTimer);
    this.shoutTimer = window.setTimeout(() => {
      const best = this.shoutPending;
      this.shoutPending = null;
      if (!best) return;
      this.shoutBusyUntil = performance.now() + (best.rarity >= 4 ? 3000 : 1800);
      this.sfx.fanfare(best.rarity);
      this.after(best.rarity >= 4 ? 0.7 : 0.35, () => this.sfx.chant(best.name, best.rarity));
    }, 230);
  }

  /** Runs something a little later (real time). */
  private after(seconds: number, run: () => void): void {
    setTimeout(run, seconds * 1000);
  }

  /**
   * Fills empty slots from the backpack, best first, and swaps a rarer backpack brainrot in for a level-1
   * one on display (which goes to the backpack, its coins collected). Nothing levelled is ever moved.
   */
  private autoDisplay(): void {
    const s = this.save;
    let placed = 0;
    for (;;) {
      let k = -1;
      s.inventory.forEach((o, i) => {
        if (k < 0 || o.rarity > s.inventory[k].rarity) k = i;
      });
      if (k < 0) break;
      const cand = s.inventory[k];
      let pad = s.pads.findIndex((slot) => slot === null);
      if (pad < 0) {
        s.pads.forEach((slot, i) => {
          if (!slot || slot.rarity >= cand.rarity) return;
          if (pad < 0 || slot.rarity < s.pads[pad]!.rarity) pad = i;
        });
        if (pad < 0) break;
        const old = s.pads[pad]!;
        s.coins += Math.floor(old.cash);
        s.inventory.push({ name: old.name, rarity: old.rarity });
      }
      s.inventory.splice(k, 1);
      // The slot keeps its level: the new brainrot earns at it straight away.
      putOnPad(s, pad, cand);
      this.fx.burst(this.padAt(pad, this.tmp).setY(1.2), {
        count: 16,
        color: RARITIES[cand.rarity].color,
        speed: 6,
        life: 0.8,
        size: 0.6,
        up: 4,
      });
      placed++;
    }
    if (placed) {
      this.base.sync(s);
      this.completeHint('place');
    }
  }

  /**
   * The merge station. Pick which brainrots to merge (tap a card to add one of it, again to add another; once all
   * of it are picked, a tap clears it), or let Auto merge do everything it can from the bottom up. Each rarity
   * shows its recipe and a quick Pick button.
   */
  private openMerger(): void {
    const s = this.save;
    this.sfx.open();
    // Drop picks that are no longer in the backpack.
    this.mergePick = this.mergePick.filter((o) => s.inventory.includes(o));
    const body: HTMLElement[] = [];
    const rules = document.createElement('p');
    rules.className = 'sub';
    rules.textContent = 'Tap brainrots to pick them, then Merge picked, or Auto merge everything. Merged ones go on display if they beat what is there.';
    body.push(rules);
    const picked = this.mergePick;
    const pickRarity = picked.length ? picked[0].rarity : null;
    const pickNeed = pickRarity === null ? null : mergeNeed(pickRarity);
    const status = document.createElement('div');
    status.className = 'merge-status';
    if (pickRarity === null || pickNeed === null) status.textContent = 'Nothing picked yet';
    else {
      status.style.setProperty('--c', RARITIES[pickRarity].css);
      status.textContent = `Picked ${picked.length}/${pickNeed} ${RARITIES[pickRarity].name} → 1 ${RARITIES[pickRarity + 1].name}`;
    }
    body.push(status);
    let any = false;
    for (let r = 0; r < RARITIES.length; r++) {
      const need = mergeNeed(r);
      const items = s.inventory.filter((o) => o.rarity === r);
      if (need === null || !items.length) continue;
      any ||= items.length >= need;
      const section = document.createElement('div');
      section.className = 'merge-section';
      section.style.setProperty('--c', RARITIES[r].css);
      const head = document.createElement('div');
      head.className = 'merge-head';
      const title = document.createElement('span');
      title.textContent = `${RARITIES[r].name} · ${items.length} (${need} → 1 ${RARITIES[r + 1].name})`;
      const quick = document.createElement('button');
      quick.type = 'button';
      quick.textContent = `Pick ${need}`;
      quick.disabled = items.length < need;
      quick.addEventListener('click', () => {
        this.mergePick = items.slice(0, need);
        this.sfx.click();
        this.openMerger();
      });
      head.append(title, quick);
      const row = document.createElement('div');
      row.className = 'merge-cards';
      // One card per character, with how many you have and how many are picked.
      const byName = new Map<string, Owned[]>();
      for (const o of items) byName.set(o.name, [...(byName.get(o.name) ?? []), o]);
      for (const [name, group] of byName) {
        const card = this.hud.characterCard(name, r);
        card.classList.add('merge-card');
        const chosen = group.filter((o) => picked.includes(o)).length;
        if (chosen) card.classList.add('picked');
        const have = document.createElement('span');
        have.className = 'count';
        have.textContent = chosen ? `${chosen}/${group.length}` : `×${group.length}`;
        card.append(have);
        card.addEventListener('click', () => {
          // Picks are one rarity at a time.
          if (pickRarity !== null && pickRarity !== r) this.mergePick = [];
          const free = group.filter((o) => !this.mergePick.includes(o));
          if (free.length) this.mergePick.push(free[0]);
          else this.mergePick = this.mergePick.filter((o) => !group.includes(o));
          this.sfx.click();
          this.openMerger();
        });
        row.append(card);
      }
      section.append(head, row);
      body.push(section);
    }
    // With nothing in the backpack to merge, the merge buttons would do nothing: only Close shows.
    const empty = body.length === 2;
    if (empty) {
      const none = document.createElement('p');
      none.textContent = 'Your backpack has nothing to merge. Pulls that are not on display land there.';
      body.push(none);
    }
    const ready = pickNeed !== null && picked.length >= pickNeed;
    const times = ready ? Math.floor(picked.length / pickNeed!) : 0;
    this.hud.showModal(
      'Merge station',
      body,
      empty
        ? [{ label: 'Close', primary: true }]
        : [
            { label: times > 1 ? `Merge picked ×${times}` : 'Merge picked', primary: ready, action: () => (ready ? this.mergePicked() : this.openMerger()) },
            { label: 'Auto merge', primary: !ready && any, action: () => this.mergeAll(null) },
            { label: 'Close' },
          ],
    );
  }

  /** Merges the picked brainrots, in as many full groups as were picked. */
  private mergePicked(): void {
    const s = this.save;
    const picked = this.mergePick.filter((o) => s.inventory.includes(o));
    this.mergePick = [];
    const need = picked.length ? mergeNeed(picked[0].rarity) : null;
    const got: Owned[] = [];
    if (need !== null) {
      for (let i = 0; i + need <= picked.length; i += need) {
        const one = mergeChosen(s, picked.slice(i, i + need));
        if (one) got.push(one);
      }
    }
    this.finishMerge(got);
  }

  /** Auto merge: one rarity, or everything possible from the bottom up when `only` is null. */
  private mergeAll(only: number | null): void {
    const s = this.save;
    this.mergePick = [];
    const got: Owned[] = [];
    for (let r = 0; r < RARITIES.length; r++) {
      if (only !== null && r !== only) continue;
      let one = merge(s, r);
      while (one) {
        got.push(one);
        one = only === null ? merge(s, r) : null;
      }
    }
    this.finishMerge(got);
  }

  /** After a merge: the cauldron bubbles over, the results burst out and are revealed, then back to the station. */
  private finishMerge(got: Owned[]): void {
    const s = this.save;
    if (!got.length) {
      this.hud.toast('Not enough to merge yet', 'small');
      this.openMerger();
      return;
    }
    // Merging up the chain can use up earlier results; only show what is still owned.
    const owned = got.filter((o) => s.inventory.includes(o));
    const isNew = owned.map((o) => this.addToBook(o.name));
    this.completeHint('merge');
    this.autoDisplay();
    writeSave(s);
    // A Celestial is the end game's trophy: a big show, and a gold cup on your base's name board.
    const celestial = owned.find((o) => o.rarity === 6);
    if (celestial) {
      this.base.setTrophies(this.trophyCount());
      this.after(0.6, () => {
        this.hud.grandBanner('TROPHY!', `${celestial.name} · Celestial`);
        this.sfx.rebirth();
        this.launchFireworks(this.hub.mergerExit(new THREE.Vector3()), 9, 1);
      });
      this.server.reportLocal({ kind: 'pull', text: `merged a CELESTIAL ${celestial.name}!`, rarity: 6 });
    }
    this.hub.stir();
    const best = owned.reduce((a, b) => (b.rarity > a.rarity ? b : a), owned[0]);
    if (best) {
      this.fx.burst(this.hub.mergerExit(this.tmp), {
        count: 24 + best.rarity * 10,
        color: RARITIES[best.rarity].color,
        speed: 8,
        life: 0.9,
        size: 0.6,
        up: 5,
      });
      if (best.rarity >= 4) platform.happytime();
    }
    this.sfx.brew();
    this.hud.revealCards(
      this.revealItems(owned, isNew),
      'Merged! Tap to flip',
      (item) => this.onCardFlip(item),
      () => this.openMerger(),
      () => this.sfx.suspense(),
    );
  }

  /**
   * The backpack: brainrots not on display, grouped by rarity, with merge, sell and place buttons.
   * Opened from an empty slot, placing puts the brainrot on that slot.
   */
  private openBackpack(slot: number | null = null): void {
    const s = this.save;
    const reopen = () => this.openBackpack(slot);
    if (!s.inventory.length) {
      const text = document.createElement('p');
      text.textContent = 'Your backpack is empty. Pull brainrots at the gacha machines in the hub.';
      this.hud.showModal('Backpack', [text], [{ label: 'Close' }]);
      return;
    }
    const target = slot ?? s.pads.findIndex((p) => p === null);
    const rules = document.createElement('p');
    rules.className = 'sub';
    rules.textContent = 'Merge: 10 Common → 1 Uncommon · 8 Uncommon → 1 Rare · 6 Rare → 1 Epic · 4 Epic → 1 Legendary · 3 Legendary → 1 Mythic';
    const button = (label: string, onClick: () => void, disabled = false) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      b.disabled = disabled;
      b.addEventListener('click', onClick);
      return b;
    };
    const groups: HTMLElement[] = [];
    for (let r = RARITIES.length - 1; r >= 0; r--) {
      const items = s.inventory.filter((o) => o.rarity === r);
      if (!items.length) continue;
      const group = document.createElement('div');
      group.className = 'inv-group';
      group.style.setProperty('--c', RARITIES[r].css);
      const head = document.createElement('div');
      head.className = 'inv-head';
      const title = document.createElement('b');
      title.textContent = `${RARITIES[r].name} ×${items.length}`;
      head.append(title);
      const need = mergeNeed(r);
      if (need !== null) {
        head.append(
          button(`Merge ${need} → ${RARITIES[r + 1].name}`, () => this.mergeAll(r), items.length < need),
        );
      }
      const each = sellValue(s, { rarity: r });
      head.append(
        button(`Sell all · ${formatCoins(each * items.length)}`, () => {
          this.sellAllOf(r);
          reopen();
        }),
      );
      const cards = document.createElement('div');
      cards.className = 'inv-cards';
      const names = [...new Set(items.map((o) => o.name))];
      for (const name of names) {
        const count = items.filter((o) => o.name === name).length;
        const card = this.hud.characterCard(name, r);
        card.classList.add('inv-card');
        if (count > 1) {
          const badge = document.createElement('span');
          badge.className = 'count';
          badge.textContent = `×${count}`;
          card.append(badge);
        }
        const actions = document.createElement('div');
        actions.className = 'inv-actions';
        actions.append(
          button('Display', () => this.placeFromBackpack(name, target), target < 0),
          button(`Sell ${formatCoins(each)}`, () => {
            this.sellFromBackpack(name);
            if (s.inventory.length) reopen();
            else this.hud.closeModal();
          }),
        );
        card.append(actions);
        cards.append(card);
      }
      group.append(head, cards);
      groups.push(group);
    }
    const title = slot !== null ? `Choose a brainrot for slot ${slot + 1}` : `Backpack · ${s.inventory.length}`;
    const full = document.createElement('p');
    full.className = 'sub';
    full.textContent = target < 0 ? 'Every slot is taken: store or sell one, or unlock more slots in Upgrades.' : '';
    this.hud.showModal(title, [rules, full, ...groups], [{ label: 'Close' }]);
  }

  /** Puts a backpack brainrot on an empty, open slot. */
  private placeFromBackpack(name: string, pad: number): void {
    const s = this.save;
    if (pad < 0 || pad >= s.pads.length || s.pads[pad]) {
      this.hud.toast('No empty slot: store or sell one, or unlock more', 'bad small');
      return;
    }
    const got = takeFromBackpack(s, name);
    if (!got) return;
    putOnPad(s, pad, got);
    this.base.sync(s);
    this.hud.closeModal();
    this.fx.burst(this.padAt(pad, this.tmp).setY(1.2), {
      count: 20,
      color: RARITIES[got.rarity].color,
      speed: 6,
      life: 0.8,
      size: 0.6,
      up: 4,
    });
    this.sfx.pop(got.rarity);
    this.sfx.chant(got.name, got.rarity);
    this.completeHint('place');
    writeSave(s);
  }

  private sellFromBackpack(name: string): void {
    const got = takeFromBackpack(this.save, name);
    if (!got) return;
    const coins = sellValue(this.save, got);
    this.save.coins += coins;
    this.hud.toast(`Sold ${got.name} +${formatCoins(coins)}`, 'good small');
    this.sfx.coin();
    writeSave(this.save);
  }

  private sellAllOf(rarity: number): void {
    const s = this.save;
    const count = s.inventory.filter((o) => o.rarity === rarity).length;
    if (!count) return;
    const coins = sellValue(s, { rarity }) * count;
    s.inventory = s.inventory.filter((o) => o.rarity !== rarity);
    s.coins += coins;
    this.hud.toast(`Sold ${count} ${RARITIES[rarity].name} +${formatCoins(coins)}`, 'good small');
    this.sfx.coin();
    writeSave(s);
  }

  /** Moves a slot's brainrot into the backpack, collecting its coins first. The slot keeps its level. */
  private storePad(i: number): void {
    const s = this.save;
    const slot = s.pads[i];
    if (!slot) return;
    this.collect(i);
    s.inventory.push({ name: slot.name, rarity: slot.rarity });
    emptyPad(s, i);
    this.base.sync(s);
    this.hud.toast(`${slot.name} is in your backpack${(slot.level ?? 1) > 1 ? ` (the slot stays Lv ${slot.level})` : ''}`, 'small');
    writeSave(s);
  }

  private walkTo(target: THREE.Vector3, then: (() => void) | null = null): void {
    this.followCam = true;
    this.walkTarget.copy(target);
    this.walking = true;
    this.arrive = then;
  }

  private updateWalk(dt: number): void {
    if (!this.walking) return;
    const dx = this.walkTarget.x - this.px;
    const dz = this.walkTarget.z - this.pz;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.05) {
      this.walking = false;
      const then = this.arrive;
      this.arrive = null;
      // A walk with more waypoints goes on; the last stop of a boarding walk is the cannon.
      if (then) then();
      else if (this.state === 'boarding') this.boardCannon();
      return;
    }
    const step = Math.min(dist, WALK_SPEED * dt);
    this.px += (dx / dist) * step;
    this.pz += (dz / dist) * step;
    this.facing = lerpAngle(this.facing, Math.atan2(-dx, -dz), damp(14, dt));
  }

  private updateHome(dt: number, space: boolean, blocked: boolean): void {
    this.stepping = false;
    this.moveAtBase(dt, blocked);
    this.updateWalk(dt);
    // Step up onto platforms and the showcase floor.
    this.py = lerp(this.py, this.floorHere(), damp(20, dt));
    // Space jumps.
    this.updateJump(dt, space);
    this.save.pads.forEach((slot, i) => {
      if (!slot || slot.cash < 1 || Base.padFloor(i) !== this.level) return;
      const pad = this.padAt(i, this.tmp);
      if (Math.hypot(pad.x - this.px, pad.z - this.pz) < COLLECT_RADIUS) this.collect(i);
    });
    // From the second rebirth, the Collect all pad on your path collects every slot at once.
    if (this.save.rebirths >= 2 && this.level === 0) {
      const [cx, cz] = fromPlot(OWN, COLLECT_X, COLLECT_Z);
      if (Math.hypot(cx - this.px, cz - this.pz) < COLLECT_RADIUS_PAD) this.collectAll();
      // Upgrade all, on the other side: once per visit, so walking on doesn't keep buying.
      const [ux, uz] = fromPlot(OWN, UPGRADE_X, COLLECT_Z);
      const onUpgrade = Math.hypot(ux - this.px, uz - this.pz) < COLLECT_RADIUS_PAD;
      if (onUpgrade && !this.onUpgradePad) this.upgradeAll();
      this.onUpgradePad = onUpgrade;
    }
    // F (or the Launch button) heads for the cannon.
    if (!blocked && this.input.consumeKey('KeyF')) {
      this.startBoarding();
      return;
    }
    this.updateVisit();
    this.updateHomePrompt();
  }

  /** A hop: a quick squash-free take-off, stretched in the air, squashed on landing. */
  private updateJump(dt: number, jump: boolean): void {
    if (jump && this.jumpY === 0 && this.jumpV === 0) {
      this.jumpV = 9.5;
      this.sfx.hop();
    }
    if (this.jumpV === 0 && this.jumpY === 0) return;
    this.jumpY += this.jumpV * dt;
    this.jumpV -= 30 * dt;
    if (this.jumpY <= 0) {
      this.jumpY = 0;
      this.jumpV = 0;
      this.landSquash = 1;
      this.sfx.step();
    }
  }

  /** The plot whose stairs and decks the player is on (their own, or someone else's they climbed). */
  private stairPlot: PlotSlot = OWN;

  /**
   * Walking the base's stairs. On a flight the player stays on its treads and climbs or descends with depth;
   * stepping off the top landing (or a higher flight's bottom landing) onto a deck puts them on that floor, and
   * off the ground flight's bottom onto the ground. On a deck, the railing holds except at its gaps, where a
   * landing waits. On the ground, the climbing part of the first flight is solid.
   */
  private walkStairs(): void {
    // Anyone's base can be climbed: on the ground, whichever plot you're at; up top, the one you climbed.
    if (this.level === 0 && this.stair < 0) {
      // The plot whose stairs are nearest: they stand just outside the plot's edge.
      this.stairPlot =
        SLOTS.find((slot) => {
          const [x, z] = toPlot(slot, this.px, this.pz);
          return Math.abs(x) < STAIR.outer + 0.6 && z < STAIR.z0 + STAIR.landing + 0.5 && z > -PLOT_DEPTH - 1;
        }) ?? OWN;
    }
    const plot = this.stairPlot;
    const floors = plot === OWN ? this.base.floors : this.remote.floorsOf(plot.index);
    let [lx, lz] = toPlot(plot, this.px, this.pz);
    const S = STAIR;
    const onFlight = (k: number) => {
      const a = stairSide(k) * lx;
      return a > S.inner - 0.05 && a < S.outer + 0.3 && lz < S.z0 + S.landing && lz > S.z1 - S.landing;
    };
    if (this.stair >= 0) {
      const k = this.stair;
      const side = stairSide(k);
      const a = side * lx;
      const atTop = lz < S.z1;
      const atBottom = lz > S.z0;
      if (a < S.inner + 0.25 && atTop) {
        this.level = k + 1;
        this.stair = -1;
      } else if (a < S.inner + 0.25 && atBottom) {
        this.level = k;
        this.stair = -1;
      } else if (k === 0 && lz > S.z0 + S.landing - 0.3) {
        this.level = 0;
        this.stair = -1;
      } else {
        // Held on the treads between the handrail and the plot's edge.
        lx = side * clamp(a, S.inner + 0.2, S.outer - 0.35);
        lz = clamp(lz, S.z1 - S.landing + 0.35, k === 0 ? S.z0 + S.landing : S.z0 + S.landing - 0.35);
        [this.px, this.pz] = fromPlot(plot, lx, lz);
      }
      return;
    }
    // Stepping onto a flight: at its bottom from the floor it leaves, or at its top from the deck it reaches.
    for (let k = 0; k < floors - 1; k++) {
      if (!onFlight(k)) continue;
      if ((this.level === k && lz > S.z0) || (this.level === k + 1 && lz < S.z1)) {
        this.stair = k;
        return;
      }
    }
    if (this.level > 0) {
      // On a deck: the railing holds, except at the gaps where a flight's landing meets it.
      const gapAt = (k: number, top: boolean) =>
        k >= 0 && k < floors - 1 && Math.sign(lx) === stairSide(k) && (top ? lz < S.z1 && lz > S.z1 - S.landing : lz > S.z0 && lz < S.z0 + S.landing);
      const open = gapAt(this.level - 1, true) || gapAt(this.level, false);
      const edge = open ? S.outer : PLOT_HALF - 0.6;
      [this.px, this.pz] = fromPlot(plot, clamp(lx, -edge, edge), clamp(lz, -PLOT_DEPTH + 0.6, -0.6));
    } else if (floors > 1 && stairSide(0) * lx > S.inner - 0.45 && stairSide(0) * lx < S.outer + 0.45 && lz < S.z0 && lz > S.z1 - S.landing) {
      // On the ground, the first flight's climbing part is solid: step back out to the nearer side.
      const a = stairSide(0) * lx;
      const out = a - (S.inner - 0.45) < S.outer + 0.45 - a ? S.inner - 0.45 : S.outer + 0.45;
      [this.px, this.pz] = fromPlot(plot, stairSide(0) * out, lz);
    }
  }

  /**
   * Walking at the base: WASD or the touch stick, relative to the camera, easing in and out so it doesn't
   * snap. Dragging turns the camera; E uses the slot underfoot or the gacha machine.
   */
  private moveAtBase(dt: number, blocked: boolean): void {
    if (blocked) {
      this.walkVel.set(0, 0);
      return;
    }
    const orbitDx = this.input.consumeOrbitDx();
    if (orbitDx) this.lastOrbitAt = this.time;
    // A finger turns the camera at half the mouse's rate: phone screens are small, so the same drag in pixels
    // is a much bigger swipe.
    const orbit = ORBIT_SPEED * (this.input.isTouch ? TOUCH_ORBIT : 1);
    this.camYaw -= orbitDx * orbit;
    // Dragging up looks up (into the sky, to watch people fly), down looks down a little.
    this.camPitch = clamp(this.camPitch - this.input.consumeOrbitDy() * orbit, PITCH_MIN, PITCH_MAX);
    const stick = this.input.stick;
    const right = this.input.axis + (stick.active ? stick.x : 0);
    const forward = this.input.axisY + (stick.active ? stick.y : 0);
    const amount = Math.min(1, Math.hypot(right, forward));
    let wantX = 0;
    let wantZ = 0;
    if (amount > 0.1) {
      this.selfWalked += dt;
      // Steering by hand cancels a tap-to-walk, and the camera stays where the player put it.
      this.walking = false;
      this.arrive = null;
      this.followCam = false;
      // The camera's forward is (-sin, -cos) of camYaw and its right is (cos, -sin).
      const sin = Math.sin(this.camYaw);
      const cos = Math.cos(this.camYaw);
      const mx = -sin * forward + cos * right;
      const mz = -cos * forward - sin * right;
      const len = Math.hypot(mx, mz);
      wantX = (mx / len) * WALK_SPEED * amount;
      wantZ = (mz / len) * WALK_SPEED * amount;
      this.facing = lerpAngle(this.facing, Math.atan2(-mx, -mz), damp(14, dt));
    }
    if (!this.walking) {
      const k = damp(12, dt);
      this.walkVel.x += (wantX - this.walkVel.x) * k;
      this.walkVel.y += (wantZ - this.walkVel.y) * k;
      // No fences: neighbours' plots, the lane and the hub are all open; only things on the ground are solid.
      [this.px, this.pz] = walkStep(this.px + this.walkVel.x * dt, this.pz + this.walkVel.y * dt);
      [this.px, this.pz] = bumpSolids(this.px, this.pz, PLAYER_RADIUS);
      this.walkStairs();
      this.stepping = this.walkVel.length() > 0.6;
    } else {
      this.walkVel.set(0, 0);
    }
    if (this.input.consumeKey('KeyE')) this.useHere();
  }

  // ---------------------------------------------------------------- multiplayer (fake server)

  /** Runs the server, draws the other players, and passes on its events, standings and player count. */
  private updateServer(realDt: number): void {
    this.server.setLocal({ name: this.save.profile.name || 'You', income: incomePerSecond(this.save), best: this.save.best });
    this.server.update(realDt);
    this.remote.update(this.time, realDt, this.px, this.pz, this.camera.position, this.state === 'aim' || this.state === 'charging');
    for (const e of this.server.drain()) {
      if (e.kind === 'act') {
        this.onRemoteAct(e.act, e.tier ?? 0, e.count ?? 1);
        continue;
      }
      // The feed carries news worth reading: arrivals and departures only show as a puff in town, and during the
      // first flights (the tutorial) the feed stays quiet so the coach's banner is the one thing to read.
      const news = e.kind !== 'join' && e.kind !== 'leave';
      if (news && this.save.flightNo >= FEED_FROM_FLIGHT) this.hud.feed(e.name, e.text, e.kind, e.color);
      // Players appear and vanish in a puff.
      if (e.at && (e.kind === 'join' || e.kind === 'leave')) {
        this.fx.burst(this.tmp.set(...e.at), { count: 22, color: 0xffffff, speed: 4, life: 0.9, size: 1.1, grow: 1.6, up: 2 });
      }
    }
    this.boardTimer -= realDt;
    if (this.boardTimer <= 0) {
      this.boardTimer = 2;
      const all = this.server.standings();
      const rows = (sorted: typeof all, value: (p: (typeof all)[number]) => string) =>
        sorted.map((p) => ({ name: p.name, value: value(p), you: p.you }));
      this.env.drawBoard(0, 'TOP EARNERS', rows([...all].sort((a, b) => b.income - a.income), (p) => `${formatRate(p.income)}/s`));
      this.env.drawBoard(1, 'TOP FLYERS', rows([...all].sort((a, b) => b.best - a.best), (p) => `${Math.round(p.best)} m`));
    }
  }

  /** Another player used something shared: the cannon fires them off, a machine spins, the cauldron bubbles. */
  private onRemoteAct(act: 'fire' | 'spin' | 'stir' | 'rebirth' | undefined, tier: number, count: number): void {
    if (act === 'rebirth') {
      this.hub.rebirthBurst();
      this.launchFireworks(this.hub.rebirthCrystal(new THREE.Vector3()), 5, 0.6);
      return;
    }
    if (act === 'fire') {
      const muzzle = this.tmp.set(0, MUZZLE_Y + 1.2, 0);
      this.fx.burst(muzzle, { count: 18, color: 0xd9dde3, speed: 6, life: 1, size: 1.4, grow: 2.2, up: 2, drag: 2.5 });
      this.fx.burst(muzzle, { count: 8, color: 0xffb347, speed: 8, life: 0.3, size: 1 });
      // Heard across town, quieter with distance; not while the player is up in the sky.
      const d = Math.hypot(this.px, this.pz);
      if (this.state === 'home' || this.state === 'boarding') this.sfx.distantBoom(clamp(1 - d / 90, 0, 1) * 0.7);
      if (this.state !== 'aim' && this.state !== 'charging') this.recoil = Math.max(this.recoil, 0.8);
    } else if (act === 'spin') {
      this.hub.spin(tier, count);
      // Someone else's pull: heard nearby, quieter with distance.
      if (this.state === 'home') {
        const p = pullPad(tier, false);
        this.sfx.gachaSpin(count > 1 ? 1.9 : 1.5, count > 1, false, clamp(1 - Math.hypot(this.px - p.x, this.pz - p.z) / 30, 0, 1) * 0.5);
      }
    } else if (act === 'stir') {
      this.hub.stir();
    }
  }

  /** Notices the player walking into someone else's plot: a toast. */
  private updateVisit(): void {
    const here = plotAt(this.px, this.pz);
    const index = here && here.index !== OWN_SLOT ? here.index : null;
    if (index === this.visiting) return;
    this.visiting = index;
    if (index === null) return;
    const owner = this.remote.ownerOf(index);
    if (owner) {
      this.hud.toast(`Visiting ${owner.name}'s base`, 'small');
    } else {
      this.hud.toast('An open plot, waiting for a player', 'small');
    }
  }

  /** The brainrot on another player's showcase the player is standing next to, or null. */
  private visitPad(): { index: number; pad: PadSlot } | null {
    if (this.visiting === null) return null;
    const owner = this.remote.ownerOf(this.visiting);
    if (!owner) return null;
    const slot = SLOTS[this.visiting];
    let best: { index: number; pad: PadSlot } | null = null;
    let bestD = COLLECT_RADIUS;
    owner.pads.forEach((pad, i) => {
      // Only brainrots on the floor you're standing on (their decks can be climbed).
      if (!pad || Base.padFloor(i) !== this.level) return;
      const local = Base.padPosition(i, this.tmp);
      const [x, z] = fromPlot(slot, local.x, local.z);
      const d = Math.hypot(x - this.px, z - this.pz);
      if (d < bestD) {
        bestD = d;
        best = { index: i, pad };
      }
    });
    return best;
  }

  private visitLabel(): string | null {
    const owner = this.visiting !== null ? this.remote.ownerOf(this.visiting) : null;
    if (!owner) return null;
    const near = this.visitPad();
    return near ? `View ${near.pad.name}` : null;
  }

  /** E while visiting: look at a brainrot on their showcase (and like it), or learn their machines are theirs. */
  private useVisit(): void {
    const owner = this.visiting !== null ? this.remote.ownerOf(this.visiting) : null;
    if (!owner) {
      this.hud.toast('Nobody owns this plot yet', 'small');
      return;
    }
    const near = this.visitPad();
    if (!near) {
      this.hud.toast(`Walk up to one of ${owner.name}'s brainrots to look at it`, 'small');
      return;
    }
    const card = this.hud.characterCard(near.pad.name, near.pad.rarity);
    const info = document.createElement('p');
    info.textContent = describePad(near.pad, owner);
    this.hud.showModal(near.pad.name, [card, info], [
      {
        label: '{thumb} Nice!',
        primary: true,
        action: () => {
          this.likePop(SLOTS[owner.slot], near.index);
          this.hud.feed('You', `liked ${owner.name}'s ${near.pad.name}`, 'news');
        },
      },
      { label: 'Close' },
    ]);
  }

  /** Height of the floor under the player: raised on the pads, the cauldron platform and showcase floors. */
  private floorHere(): number {
    if (this.stair >= 0) return stairHeight(this.stair, toPlot(this.stairPlot, this.px, this.pz)[1]) + 0.02;
    if (this.level > 0) return this.level * FLOOR_H + 0.02;
    return floorWorld(this.px, this.pz);
  }

  /** The nearest open slot the player is standing at, or null. */
  private padUnderfoot(): number | null {
    let best: number | null = null;
    let bestD = COLLECT_RADIUS;
    for (let i = 0; i < this.save.pads.length; i++) {
      if (Base.padFloor(i) !== this.level) continue;
      const at = this.padAt(i, this.tmp);
      const d = Math.hypot(at.x - this.px, at.z - this.pz);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    return best;
  }

  /** A locked slot the player stands on, or null. */
  private lockedUnderfoot(): number | null {
    for (let i = this.save.pads.length; i < maxPads(this.save); i++) {
      if (Base.padFloor(i) !== this.level) continue;
      const at = this.padAt(i, this.tmp);
      if (Math.hypot(at.x - this.px, at.z - this.pz) < COLLECT_RADIUS) return i;
    }
    return null;
  }

  /** What E (or the action button) would do here, or null when there's nothing to do. */
  private actionLabel(): string | null {
    if (this.visiting !== null) return this.visitLabel();
    const pull = this.pullPadUnder();
    if (pull) {
      const tier = GACHA[pull.index];
      if (!tierUnlocked(this.save, tier)) return `${tier.short} · reach ${tier.unlockBest} m`;
      const n = pull.ten ? 10 : 1;
      return `Pull ${tier.short} ×${n} · {gem}${formatCoins(tier.cost * n)}`;
    }
    if (this.atCannon()) return 'Get in the cannon';
    if (this.onRebirthPad()) {
      const s = this.save;
      const need = rebirthCannonLevel(s);
      return s.cannon >= need ? 'REBIRTH!' : `Rebirth · Cannon Lv ${s.cannon}/${need}`;
    }
    if (this.onPlatform(CAULDRON_SPOT)) return 'Merge station';
    if (this.atShop()) return 'Upgrades';
    const pad = this.padUnderfoot();
    if (pad !== null) {
      const slot = this.save.pads[pad];
      if (slot) return `Open ${slot.name}`;
      return this.save.inventory.length ? 'Display a brainrot' : null;
    }
    if (this.lockedUnderfoot() !== null) {
      const cost = expansionCost(this.save);
      return cost === null ? null : `Unlock ${ECONOMY.padStep} slots · ${formatCoins(cost)}`;
    }
    return null;
  }

  /** Whether the player stands on the platform at a station's front. */
  private onPlatform(at: THREE.Vector3): boolean {
    return Math.hypot(at.x - this.px, at.z - this.pz) < PLATFORM_RADIUS;
  }

  /** Whether the player stands at the shop's counter. */
  private atShop(): boolean {
    return Math.hypot(SHOP_SPOT.x - this.px, SHOP_SPOT.z - this.pz) < 1.8;
  }

  /** Slot i of this client's showcase, in world space. */
  private padAt(i: number, out: THREE.Vector3): THREE.Vector3 {
    return Base.padWorld(OWN, i, out);
  }

  private useHere(): void {
    if (this.state !== 'home') return;
    if (this.visiting !== null) {
      this.useVisit();
      return;
    }
    const pull = this.pullPadUnder();
    if (pull) {
      this.pullMachine(pull.index, pull.ten ? 10 : 1);
      return;
    }
    if (this.atCannon()) {
      this.startBoarding();
      return;
    }
    if (this.onRebirthPad()) {
      this.openRebirth();
      return;
    }
    if (this.onPlatform(CAULDRON_SPOT)) {
      this.mergePick = [];
      this.openMerger();
      return;
    }
    if (this.atShop()) {
      this.hub.greet();
      this.openShopPanel();
      return;
    }
    const pad = this.padUnderfoot();
    if (pad !== null) {
      if (this.save.pads[pad]) this.openPad(pad);
      else if (this.save.inventory.length) this.openBackpack(pad);
      else this.hud.toast('Empty slot: pull the gacha to get a brainrot', 'small');
      return;
    }
    if (this.lockedUnderfoot() !== null) {
      this.expandBase();
      return;
    }
    this.hud.toast('Walk up to a slot, a machine pad, the cauldron or the shop first', 'small');
  }

  private collect(i: number): void {
    const slot = this.save.pads[i];
    if (!slot) return;
    const amount = Math.floor(slot.cash);
    if (amount < 1) return;
    slot.cash -= amount;
    this.save.coins += amount;
    const at = this.padAt(i, this.tmp2).setY(1.4);
    this.fx.burst(at, { count: 10, color: 0xffc21a, speed: 5, life: 0.6, size: 0.5, up: 5, gravity: 10 });
    this.floatAt(at, `+${formatCoins(amount)}`);
    this.sfx.coin();
    this.completeHint('collect');
    writeSave(this.save);
  }

  /** Every slot that's ready and affordable levels up, cheapest first (the Upgrade all pad). */
  private upgradeAll(): void {
    const s = this.save;
    const ready = s.pads
      .map((slot, i) => ({ slot, i, cost: slot && levelReady(slot) ? levelCost(slot) : null }))
      .filter((r): r is { slot: PadSlot; i: number; cost: number } => r.slot !== null && r.cost !== null)
      .sort((a, b) => a.cost - b.cost);
    if (!ready.length) {
      this.hud.toast('No slot is ready to level up yet', 'small');
      return;
    }
    let done = 0;
    for (const r of ready) {
      if (s.coins < r.cost) break;
      s.coins -= r.cost;
      r.slot.level = (r.slot.level ?? 1) + 1;
      r.slot.xp = 0;
      done++;
      this.fx.burst(this.padAt(r.i, this.tmp2).setY(this.padAt(r.i, this.tmp2).y + 1.2), { count: 16, color: 0x9dffb0, speed: 6, life: 0.8, size: 0.5, up: 5 });
    }
    if (!done) {
      this.hud.toast(`Need ${formatCoins(ready[0].cost - s.coins)} more coins`, 'bad small');
      this.sfx.full();
      return;
    }
    this.hud.toast(`Upgraded ${done} slot${done > 1 ? 's' : ''}!${done < ready.length ? ` (${ready.length - done} more need coins)` : ''}`, 'gold');
    this.sfx.levelUp();
    this.completeHint('level');
    writeSave(s);
  }

  /** Every slot's coins at once (the Collect all pad): a shower of coins from each, and one total. */
  private collectAll(): void {
    let total = 0;
    this.save.pads.forEach((slot, i) => {
      if (!slot) return;
      const amount = Math.floor(slot.cash);
      if (amount < 1) return;
      slot.cash -= amount;
      total += amount;
      this.fx.burst(this.padAt(i, this.tmp2).setY(this.padAt(i, this.tmp2).y + 1), { count: 8, color: 0xffc21a, speed: 5, life: 0.6, size: 0.5, up: 5, gravity: 10 });
    });
    if (total < 1) return;
    this.save.coins += total;
    this.floatAt(this.tmp2.set(this.px, this.py + 2.4, this.pz), `+${formatCoins(total)}`);
    this.sfx.coin();
    this.sfx.sparkle();
    writeSave(this.save);
  }

  /** Coin pop-up text at a point in the world. */
  private floatAt(pos: THREE.Vector3, text: string, kind = ''): void {
    const v = this.tmp2.copy(pos).project(this.camera);
    if (v.z > 1) return;
    this.hud.floatText(((v.x + 1) / 2) * window.innerWidth, ((1 - v.y) / 2) * window.innerHeight, text, kind);
  }

  private wantsPullHint(): boolean {
    return !this.hasHint('pull') && this.save.gems >= GACHA[0].cost;
  }

  /** The lowest rarity the backpack has enough of to merge, or null. */
  private mergeableRarity(): number | null {
    for (let r = 0; r < RARITIES.length; r++) {
      const need = mergeNeed(r);
      if (need !== null && countInBackpack(this.save, r) >= need) return r;
    }
    return null;
  }

  private wantsUpgradeHint(): boolean {
    const cost = upgradeCost(this.save, 'cannon');
    return !this.hasHint('upgrade') && this.save.cannon === 1 && cost !== null && this.save.coins >= cost;
  }

  /** "All 4 starting pads fill, which prompts the first base expansion." */
  private wantsExpandHint(): boolean {
    // Only once it's affordable: sending a player to a button they can't pay for just stalls the tutorial.
    const cost = expansionCost(this.save);
    return !this.hasHint('expand') && this.save.pads.every(Boolean) && cost !== null && this.save.coins >= cost;
  }

  /** After the first upgrade: once a level-up is affordable, show how to buy one. */
  private wantsLevelHint(): boolean {
    const cost = this.cheapestLevel();
    return !this.hasHint('level') && this.hasHint('upgrade') && cost !== null && this.save.coins >= cost;
  }

  /** The current objective for new players: a prompt and, when it's a place, where the green arrow points. */
  private objective(): { text: string; target: THREE.Vector3 | null } {
    const s = this.save;
    const press = this.touchHints ? 'tap the button' : 'press [E]';
    // The very first step: launch.
    if (s.flightNo === 0) return { text: this.touchHints ? 'Tap LAUNCH to blast off!' : 'Press LAUNCH or [F] to blast off!', target: null };
    const basic = GACHA[0];
    const empty = s.pads.findIndex((slot) => slot === null);
    const cashPad = s.pads.findIndex((slot) => slot !== null && slot.cash >= 1);
    if (this.wantsPullHint()) {
      const p = pullPad(0, false);
      const there = Math.hypot(p.x - this.px, p.z - this.pz) < 2.5;
      return {
        text: there ? `Now ${press} to pull a brainrot!` : `Follow the arrows to the machine and ${press}`,
        target: this.objTarget.set(p.x, 0, p.z),
      };
    }
    // A machine just unlocked and affordable: point it out once.
    const fresh = GACHA.findIndex((t, i) => i > 0 && tierUnlocked(s, t) && s.gems >= t.cost && !this.hasHint(`tier-${t.id}`));
    if (fresh > 0 && this.hasHint('pull')) {
      const p = pullPad(fresh, false);
      return {
        text: `New machine: ${GACHA[fresh].short}! Better odds`,
        target: this.objTarget.set(p.x, 0, p.z),
      };
    }
    // A brainrot in the bag and an empty slot: always point at the slot (it earns nothing in the bag), not only
    // the first time.
    if (s.inventory.length && empty >= 0) {
      return {
        text: `Put it on the glowing slot: ${press}`,
        target: this.padAt(empty, this.objTarget),
      };
    }
    if (!this.hasHint('collect') && cashPad >= 0) {
      return { text: 'Walk to your brainrot to grab its coins', target: this.padAt(cashPad, this.objTarget) };
    }
    // Gems for a pull and an empty slot to fill: point at the best machine they can afford (any time, not only in
    // the tutorial), so gems don't just pile up.
    if (this.hasHint('pull') && empty >= 0 && !s.inventory.length) {
      let tier = -1;
      GACHA.forEach((t, i) => {
        if (tierUnlocked(s, t) && s.gems >= t.cost) tier = i;
      });
      if (tier >= 0) {
        const p = pullPad(tier, false);
        return { text: `Fill your empty slot: pull at ${GACHA[tier].short}`, target: this.objTarget.set(p.x, 0, p.z) };
      }
    }
    const mergeable = this.mergeableRarity();
    if (!this.hasHint('merge') && mergeable !== null) {
      return {
        text: `Merge your ${RARITIES[mergeable].name}s at the cauldron: ${press}`,
        target: CAULDRON_SPOT,
      };
    }
    if (this.wantsUpgradeHint()) return { text: `Upgrade your cannon at the shop: ${press}`, target: SHOP_SPOT };
    if (this.wantsExpandHint()) {
      return { text: `Showcase full! Unlock ${ECONOMY.padStep} more slots`, target: this.padAt(s.pads.length, this.objTarget) };
    }
    if (this.wantsLevelHint()) {
      const ready = s.pads.findIndex((slot) => slot !== null && levelReady(slot));
      return {
        text: this.touchHints ? 'Tap Level up under your brainrot' : 'Click Level up under your brainrot',
        target: ready >= 0 ? this.padAt(ready, this.objTarget) : null,
      };
    }
    if (s.cannon >= rebirthCannonLevel(s) && !this.onRebirthPad()) {
      return { text: `Rebirth is ready! Go to the station: ${press}`, target: REBIRTH_SPOT };
    }
    if (s.flightNo < 6 && s.gems < basic.cost && !s.inventory.length && empty >= 0) {
      return { text: `Launch for more gems (${s.gems}/${basic.cost} for a pull)`, target: CANNON_FOOT };
    }
    return { text: '', target: null };
  }

  private updateHomePrompt(): void {
    const { text, target } = this.objective();
    this.hud.prompt(text, !!text);
    this.guideTarget = target;
  }

  /**
   * Launch: from across the town the player teleports straight to the cannon; close by, they hop over. Either
   * way they then dive in.
   */
  private startBoarding(): void {
    this.state = 'boarding';
    this.guideTarget = null;
    this.hud.prompt('');
    this.jumpY = this.jumpV = 0;
    const d = Math.hypot(this.px - CANNON_FOOT.x, this.pz - CANNON_FOOT.z);
    // Close by (in the hub, on the ground floor), walk over; from further, teleport. Either way, dive in.
    if (this.level === 0 && Math.hypot(this.px, this.pz) < 3.6) {
      // Right beside the cannon, on any side: dive in from where you stand.
      this.startDive();
    } else if (d > TELEPORT_RANGE || this.level > 0) {
      this.teleport(CANNON_FOOT, 0, () => this.startDive());
    } else if (this.pz < CANNON_FOOT.z - 1) {
      // Behind the cannon: round its side first.
      const side = new THREE.Vector3(this.px < 0 ? -3.6 : 3.6, 0, 1.2);
      this.walkTo(side, () => this.walkTo(CANNON_FOOT, () => this.startDive()));
    } else if (d > 0.3) {
      this.walkTo(CANNON_FOOT, () => this.startDive());
    } else {
      this.startDive();
    }
  }

  /** Out of the cannon: the player springs out of the muzzle and lands at its foot, helmet off. */
  private exitCannon(): void {
    if (this.state !== 'aim') return;
    this.state = 'home';
    this.hud.showCharge(null);
    this.hud.prompt('');
    this.aim = 0;
    this.player.body.rotation.set(0, 0, 0);
    this.px = CANNON_FOOT.x;
    this.pz = CANNON_FOOT.z + 0.6;
    this.py = this.floorHere();
    // A hop out from muzzle height, down to the ground.
    this.jumpY = MUZZLE_Y + 0.6 - this.py;
    this.jumpV = 4;
    this.facing = 0;
    this.camYaw = 0;
    this.sfx.hop();
    this.fx.burst(this.tmp.set(0, MUZZLE_Y + 1.4, 0), { count: 10, color: 0xd9dde3, speed: 3, life: 0.5, size: 0.8, grow: 1.5 });
  }

  /** Whether the player stands next to the cannon (any side), where E climbs in. */
  private atCannon(): boolean {
    return this.level === 0 && Math.hypot(this.px, this.pz) < 3.6;
  }

  /**
   * A puff of smoke where the player was, a sparkle where they arrive, and a squash-and-stretch pop-in. The
   * camera cuts rather than flying across town.
   */
  private teleport(to: THREE.Vector3, yaw: number, then: () => void): void {
    const from = this.tmp.set(this.px, this.py + 1, this.pz);
    this.fx.burst(from, { count: 22, color: 0xffffff, speed: 5, life: 0.6, size: 1, grow: 1.5, up: 2 });
    this.fx.burst(from, { count: 12, color: 0x9dfcff, speed: 9, life: 0.5, size: 0.4, up: 4 });
    this.sfx.teleport();
    this.px = to.x;
    this.pz = to.z;
    this.py = floorWorld(to.x, to.z);
    this.walkVel.set(0, 0);
    this.walking = false;
    this.arrive = null;
    this.level = 0;
    this.stair = -1;
    this.jumpY = this.jumpV = 0;
    this.facing = yaw;
    this.camYaw = yaw;
    this.camSnap = true;
    this.appear = 0.4;
    this.fx.burst(this.tmp.set(this.px, this.py + 1, this.pz), { count: 18, color: 0xfff3a8, speed: 6, life: 0.6, size: 0.45, up: 3 });
    this.after(0.3, then);
  }

  /** Upgrades: off to the shop's counter (teleporting there from afar), a wave from the keeper, and the shop opens. */
  private goShop(): void {
    if (this.state === 'aim' || this.state === 'charging') {
      // Out of the cannon first.
      this.state = 'home';
      this.hud.showCharge(null);
      this.hud.prompt('');
      this.player.body.rotation.set(0, 0, 0);
      this.aim = 0;
    } else if (this.state !== 'home') {
      return;
    }
    if (Math.hypot(this.px - SHOP_SPOT.x, this.pz - SHOP_SPOT.z) > 2.5) {
      this.teleport(SHOP_SPOT, -Math.PI / 2, () => {
        this.hub.greet();
        this.openShopPanel();
      });
    } else {
      this.hub.greet();
      this.openShopPanel();
    }
  }

  private openShopPanel(): void {
    this.hud.openShop(`Rebirth Lv ${this.save.rebirths} · Offline earnings stored up to ${offlineCapHours(this.save)} h`);
    this.refreshShop();
  }

  private startDive(): void {
    this.state = 'boarding';
    this.walking = false;
    this.diveFrom.set(this.px, this.floorHere(), this.pz);
    // Facing the cannon, from whichever side.
    this.facing = Math.atan2(this.px, this.pz);
    this.dive = 0;
  }

  /** The dive's sound cues; the pose itself is drawn in updateVisuals. */
  private updateDive(dt: number): void {
    const before = this.dive;
    this.dive += dt;
    const crossed = (at: number) => before < at && this.dive >= at;
    if (crossed(0.2)) this.sfx.whoop();
    if (crossed(0.62)) {
      this.sfx.gulp();
      this.gulp = 1;
    }
    if (crossed(0.84)) this.fx.burst(this.tmp.set(0, MUZZLE_Y + 1.4, 0), { count: 10, color: 0xd9dde3, speed: 3, life: 0.5, size: 0.8, grow: 1.5 });
    if (this.dive >= DIVE_TIME) {
      this.dive = -1;
      this.boardCannon();
    }
  }

  /** Aiming in the cannon: A/D or arrows (or the mouse, with Mouse steering on), or a drag swings it a little. */
  private updateAim(dt: number): void {
    switch (this.input.mode) {
      case 'mouse':
        this.aim = clamp((this.input.mouseX * 2 - 1) * 1.3, -1, 1);
        break;
      case 'touch': {
        // One end to the other in a thumb's sweep (about 30% of the screen width, 110-160 px), not a whole-screen
        // drag.
        const span = clamp(window.innerWidth * 0.3, 110, 160);
        this.aim = clamp(this.aim + this.input.consumeTouchDx() * (2 / span), -1, 1);
        break;
      }
      case 'keys':
        this.aim = clamp(this.aim + this.input.axis * dt * 2.2, -1, 1);
        break;
    }
  }

  /** Into the cannon, ready to charge: the player pops back up out of the muzzle and a helmet drops on. */
  private boardCannon(): void {
    this.px = this.prevX = 0;
    this.py = this.prevY = MUZZLE_Y;
    this.pz = 0;
    this.dive = -1;
    this.aim = 0;
    this.popOut = 0.35;
    this.helmetDrop = 0.7;
    this.clonked = false;
    this.hud.chuteAlarm(false);
    this.vx = this.vy = 0;
    this.targetX = 0;
    this.facing = 0;
    this.walking = false;
    this.chute = 'closed';
    this.chuteScale = 0;
    this.bounces = 0;
    this.player.body.rotation.set(0, 0, 0);
    this.player.body.position.y = 0.9;
    this.state = 'aim';
    // The altitude panel is filled in now: the pill's spot below it is final.
    requestAnimationFrame(() => this.placePill(false));
    this.hud.showCharge(null);
    this.hud.showGround(null);
    this.hud.showChute(false);
    this.hud.setFlight(this.save.flightNo);
    this.fx.burst(this.tmp.set(0, MUZZLE_Y + 1, 0), { count: 10, color: 0xd9dde3, speed: 4, life: 0.6, size: 1, grow: 1.5 });
    const howTo = this.touchHints
      ? 'Hold to charge, release to fire'
      : 'Hold Space or the mouse to charge, release to fire';
    const aimTip = this.touchHints
      ? 'Drag to aim, hold to charge'
      : this.save.mouseSteer
        ? 'Aim with the mouse, hold to charge'
        : 'Aim with [A] [D], hold to charge';
    this.hud.prompt(this.save.flightNo < 2 ? howTo : aimTip, true);
  }

  // ---------------------------------------------------------------- economy and shop

  private updateEconomy(realDt: number): void {
    // Coins land once a second, a whole second's income at a time, so each pad's counter ticks up visibly.
    this.incomeTimer += realDt;
    const ticks = Math.floor(this.incomeTimer);
    this.incomeTimer -= ticks;
    for (const slot of this.save.pads) {
      if (!slot) continue;
      if (ticks > 0) {
        const income = padIncome(this.save, slot) * this.coinMult();
        const before = slot.cash;
        slot.cash = Math.min(income * ECONOMY.padCapSeconds, slot.cash + income * ticks);
        if (slot.cash > before) this.save.earned[slot.name] = (this.save.earned[slot.name] ?? 0) + slot.cash - before;
      }
      if (gainXp(slot, realDt)) this.hud.toast(`${slot.name} can level up!`, 'good small');
    }
    this.sessionT += realDt;
    for (const k of ['lucky', 'gems', 'coins'] as const) this.save.boosts[k] = Math.max(0, this.save.boosts[k] - realDt);
    this.save.gift.wait = Math.max(0, this.save.gift.wait - realDt);
    if (this.rewardsOpen) {
      // Closed, or another panel (Profile, say) took its place before this tick: stop refreshing it.
      if (!this.hud.modalOpen || this.hud.modalSeq !== this.rewardsSeq) this.rewardsOpen = false;
      else {
        this.rewardsTimer -= realDt;
        if (this.rewardsTimer <= 0) this.renderRewards();
      }
    }
    this.saveTimer -= realDt;
    if (this.saveTimer <= 0) {
      this.saveTimer = 3;
      writeSave(this.save);
    }
    this.shopTimer -= realDt;
    if (this.shopTimer <= 0 && this.hud.shopOpen) {
      this.shopTimer = 0.25;
      this.refreshShop();
    }
  }

  private refreshShop(): void {
    this.hud.renderShop(this.shopRows());
  }

  private shopRows(): ShopRow[] {
    const s = this.save;
    const apex = (level: number) => Math.round(launchHeight(level));
    const pct = (track: 'finder' | 'magnet' | 'steering' | 'chute', extra = 0) =>
      `+${Math.round((s[track] + extra) * UPGRADES[track].effect * 100)}%`;
    const rows: ShopRow[] = TRACKS.map((track) => {
      const cost = upgradeCost(s, track);
      let level: string;
      let detail: string;
      switch (track) {
        case 'cannon':
          level = `Lv ${s.cannon}`;
          detail =
            cost === null
              ? s.cannon >= UPGRADES.cannon.max + 1
                ? `Apex ${apex(s.cannon)} m, the top of this build`
                : `Max before rebirth: rebirth at the station to keep upgrading`
              : `Apex ${apex(s.cannon)} m → ${apex(s.cannon + 1)} m`;
          break;
        case 'shield':
          level = s.shield ? `${s.shield} shield${s.shield > 1 ? 's' : ''}` : 'None';
          detail = cost === null ? 'Maxed out: 5 hits blocked every flight' : `Blocks ${s.shield + 1} hit${s.shield ? 's' : ''} per flight`;
          break;
        default: {
          const what = { finder: 'Gems per pickup', magnet: 'Grab radius', steering: 'Turn speed', chute: 'Safe window' }[track];
          level = pct(track);
          detail = cost === null ? 'Maxed out' : `${what} ${pct(track)} → ${pct(track, 1)}`;
        }
      }
      return {
        id: track,
        title: UPGRADES[track].name,
        level,
        detail,
        cost,
        affordable: cost !== null && s.coins >= cost,
      };
    });

    return rows;
  }

  private buy(item: ShopItem): void {
    const s = this.save;
    // The shop sells flight upgrades only: slots are bought at the base, rebirth is its own station.
    if (item === 'pads' || item === 'rebirth') return;
    const cost = upgradeCost(s, item);
    if (cost === null || s.coins < cost) return;
    s.coins -= cost;
    buyUpgrade(s, item);
    if (item === 'cannon') this.completeHint('upgrade');
    this.hud.toast(
      item === 'cannon' ? `Cannon Lv ${s.cannon}!` : item === 'shield' ? `${s.shield} shield${s.shield > 1 ? 's' : ''}!` : `${UPGRADES[item].name} up!`,
      'gold',
    );
    this.sfx.buy();
    writeSave(s);
    this.refreshShop();
  }

  /** Two more slots at the base: bought there (the button over the next locked pair, or E beside it). */
  private expandBase(): void {
    const s = this.save;
    const cost = expansionCost(s);
    if (cost === null) {
      this.hud.toast('Every slot is open', 'small');
      return;
    }
    if (s.coins < cost) {
      this.hud.toast(`Need ${formatCoins(cost - s.coins)} more coins`, 'bad small');
      this.sfx.full();
      return;
    }
    s.coins -= cost;
    const first = s.pads.length;
    for (let i = 0; i < ECONOMY.padStep; i++) s.pads.push(null);
    this.base.sync(s);
    this.completeHint('expand');
    this.hud.toast(`${s.pads.length} slots open!`, 'gold');
    this.sfx.buy();
    for (let i = first; i < s.pads.length; i++) {
      this.fx.burst(this.padAt(i, this.tmp).setY(this.padAt(i, this.tmp2).y + 0.8), { count: 26, color: 0x9dfcff, speed: 7, life: 0.9, size: 0.5, up: 5 });
    }
    writeSave(s);
  }

  /** The profile editor: name and avatar. Saving dresses your player and renames your base. */
  private openProfile(): void {
    if (this.hud.modalOpen) return;
    const editor = profileEditor(this.save.profile);
    this.hud.showModal('Profile', editor.nodes, [
      { label: 'Cancel' },
      {
        label: 'Save',
        primary: true,
        action: () => {
          this.save.profile = editor.result();
          this.applyProfile();
          writeSave(this.save);
          this.hud.toast('Looking good!', 'good small');
        },
      },
    ]);
  }

  private applyProfile(): void {
    this.player.dress(this.save.profile.outfit);
    this.player.group.traverse((o) => {
      if (o instanceof THREE.Mesh) o.castShadow = true;
    });
    this.base.setOwnerName(this.save.profile.name);
    this.hud.setAvatar(this.save.profile.outfit);
  }

  /** Celestial characters collected: each is a trophy. */
  private trophyCount(): number {
    return ROSTER[6].filter((name) => this.save.collected.includes(name)).length;
  }

  /** Whether the player stands on the rebirth station's pad. */
  private onRebirthPad(): boolean {
    return Math.hypot(REBIRTH_FRONT.x - this.px, REBIRTH_FRONT.z - this.pz) < PLATFORM_RADIUS;
  }

  /** What the next rebirth gives: the new multiplier, and the floor it adds (if it does). */
  private rebirthPrize(): { mult: number; floor: number | null } {
    const s = this.save;
    const after = { rebirths: s.rebirths + 1 };
    return { mult: incomeMultiplier(after), floor: floorsOf(after) > floorsOf(s) ? floorsOf(after) : null };
  }

  /** The rebirth station: what it costs and gives, then a confirm. */
  private openRebirth(): void {
    const s = this.save;
    if (s.cannon < rebirthCannonLevel(s)) {
      this.hud.toast(`Rebirth needs Cannon Lv ${rebirthCannonLevel(s)} (you're Lv ${s.cannon})`, 'small');
      this.sfx.full();
      return;
    }
    const { mult, floor } = this.rebirthPrize();
    this.sfx.open();
    const lines = [
      `×${formatMult(mult)} income forever (now ×${formatMult(incomeMultiplier(s))}).`,
      floor ? `Your base grows a new floor: Floor ${floor}, with ${REBIRTH.newFloorPads} open slots.` : 'Your base keeps all its floors.',
      'You keep your rarest brainrot and every open slot.',
      'Coins, gems, upgrades, slot levels and the backpack start over.',
      `Rebirth Lv ${s.rebirths} → ${s.rebirths + 1}: offline earnings store up to ${offlineCapHours(s)} h → ${offlineCapHours({ rebirths: s.rebirths + 1 })} h.`,
      `The next rebirth will need Cannon Lv ${rebirthCannonLevel({ rebirths: s.rebirths + 1 })}.`,
    ].map((t) => Object.assign(document.createElement('p'), { textContent: t }));
    this.hud.showModal('Rebirth?', lines, [
      { label: 'REBIRTH!', primary: true, action: () => this.doRebirth() },
      { label: 'Not yet' },
    ]);
  }

  private doRebirth(): void {
    const s = this.save;
    const { newFloor } = rebirthSave(s);
    this.base.sync(s);
    this.paintCannon();
    writeSave(s);
    this.level = 0;
    const floors = floorsOf(s);
    this.hud.feed('You', `rebirthed! ×${formatMult(incomeMultiplier(s))} income${newFloor ? ` and Floor ${floors}` : ''}`, 'rebirth', '#ffd84a');
    this.grandRebirth(`×${formatMult(incomeMultiplier(s))} income${newFloor ? ` · Floor ${floors} unlocked!` : ''}`);
  }

  /**
   * The rebirth show, about three seconds: the station's crystal dips and blasts up in a pillar of light with a
   * shockwave, the screen flashes gold, a big banner and confetti, the camera tilts up, and a volley of fireworks
   * bursts overhead.
   */
  private grandRebirth(sub: string): void {
    this.hub.rebirthBurst();
    this.hud.flash('#fff1b0');
    this.hud.grandBanner('REBIRTH!', sub);
    this.sfx.rebirth();
    platform.happytime();
    this.shake = Math.max(this.shake, 1.2);
    const center = this.hub.rebirthCrystal(new THREE.Vector3());
    this.fx.burst(center, { count: 70, color: 0xffd84a, speed: 14, life: 1.3, size: 0.8, up: 6 });
    // Look up at the show, then back.
    const pitch = this.camPitch;
    this.camYaw = Math.atan2(-(center.x - this.px), -(center.z - this.pz));
    this.camPitch = Math.max(pitch, 0.7);
    this.after(3.4, () => (this.camPitch = pitch));
    this.launchFireworks(center, 11, 1);
  }

  /** A volley of rockets around a point, each bursting high in colour with a white crackle. */
  private launchFireworks(center: THREE.Vector3, count: number, loud: number): void {
    const colors = [0xff3b6b, 0xffd23f, 0x3fc8ff, 0x8a5cff, 0x3ccf5a, 0xff7a1a, 0xffffff];
    for (let i = 0; i < count; i++) {
      this.after(0.15 + i * 0.16, () => {
        // From behind the point, as seen by the player, so the bursts fill the sky in front of them.
        const dx = center.x - this.px;
        const dz = center.z - this.pz;
        const d = Math.hypot(dx, dz) || 1;
        const back = rand(4, 9);
        const across = rand(-7, 7);
        const pos = new THREE.Vector3(center.x + (dx / d) * back - (dz / d) * across, 1, center.z + (dz / d) * back + (dx / d) * across);
        this.rockets.push({
          pos,
          vel: new THREE.Vector3(rand(-2, 2), rand(17, 21), rand(-2, 2)),
          fuse: rand(0.75, 1.0),
          color: colors[i % colors.length],
          loud,
        });
        this.sfx.fireworkLaunch(loud * this.nearness(pos));
      });
    }
  }

  /** 1 next to the player, fading to 0 at 90 m. */
  private nearness(at: THREE.Vector3): number {
    return clamp(1 - Math.hypot(at.x - this.px, at.z - this.pz) / 90, 0, 1);
  }

  private updateFireworks(dt: number): void {
    this.sparks.update(dt);
    for (const r of [...this.rockets]) {
      r.vel.y -= 9 * dt;
      r.pos.addScaledVector(r.vel, dt);
      this.sparks.burst(r.pos, { count: 2, color: 0xffd9a0, speed: 0.6, life: 0.4, gravity: 2 });
      r.fuse -= dt;
      if (r.fuse > 0) continue;
      this.rockets.splice(this.rockets.indexOf(r), 1);
      this.sparks.burst(r.pos, { count: 160, color: r.color, speed: 15, life: 1.6, gravity: 5, drag: 1.3 });
      this.sparks.burst(r.pos, { count: 22, color: 0xffffff, speed: 6, life: 0.7, gravity: 4, drag: 1.1 });
      this.sfx.fireworkBang(r.loud * this.nearness(r.pos));
    }
  }

  /** Each rebirth unlocks a cannon colour  /** Each rebirth unlocks a cannon colour: the design doc's cosmetic skin, in gray-box form. */
  private paintCannon(): void {
    const colors = [0x3d4450, 0xc0392b, 0x2e86de, 0xe1b12c, 0x8e44ad, 0x27ae60];
    this.env.setBarrelColor(colors[this.save.rebirths % colors.length]);
  }

  // ---------------------------------------------------------------- pad panel

  /** Level up or sell the character on a pad. */
  private openPad(i: number, sellArmed = false): void {
    const s = this.save;
    const slot = s.pads[i];
    if (!slot) {
      this.hud.toast('Empty slot: pull the gacha to fill it', 'small');
      return;
    }
    const level = slot.level ?? 1;
    const cost = levelCost(slot);
    const income = padIncome(s, slot);
    const card = this.hud.characterCard(slot.name, slot.rarity);
    const stats = document.createElement('p');
    stats.textContent = `Level ${level}/${LEVELS.max} · {coin} ${formatRate(income)}/s`;
    const next = document.createElement('p');
    const need = xpNeeded(slot);
    const ready = levelReady(slot);
    next.textContent =
      cost === null || need === null
        ? 'Max level'
        : `XP ${Math.floor(slot.xp ?? 0)}/${need} s · next level {coin} ${formatRate(padIncome(s, { ...slot, level: level + 1 }))}/s`;
    const levelLabel =
      cost === null
        ? 'Max level'
        : ready
          ? `Level up · ${formatCoins(cost)}`
          : `Needs XP · ${Math.ceil((need ?? 0) - (slot.xp ?? 0))} s`;
    const sell = sellValue(s, slot);
    this.hud.showModal(slot.name, [card, stats, next], [
      {
        label: levelLabel,
        primary: ready && cost !== null && s.coins >= cost,
        action: () => this.levelUp(i, true),
      },
      { label: 'Store in backpack', action: () => this.storePad(i) },
      {
        label: sellArmed ? `Sure? +${formatCoins(sell)}` : `Sell · ${formatCoins(sell)}`,
        action: () => (sellArmed ? this.sellPad(i) : this.openPad(i, true)),
      },
      { label: 'Close' },
    ]);
  }

  /** Levels up a slot's brainrot; from its panel, the panel reopens. */
  private levelUp(i: number, reopen = false): void {
    const s = this.save;
    const slot = s.pads[i];
    if (!slot) return;
    const cost = levelCost(slot);
    if (cost === null) return;
    if (!levelReady(slot)) {
      this.hud.toast(`${slot.name} needs more XP: it earns XP while on display`, 'small');
    } else if (s.coins < cost) {
      this.hud.toast(`Need ${formatCoins(cost - s.coins)} more coins`, 'bad small');
    } else {
      s.coins -= cost;
      slot.level = (slot.level ?? 1) + 1;
      slot.xp = 0;
      this.completeHint('level');
      writeSave(s);
      this.sfx.levelUp();
      this.hud.toast(`Slot Lv ${slot.level}!`, 'gold');
      this.fx.burst(this.padAt(i, this.tmp).setY(1), {
        count: 18,
        color: RARITIES[slot.rarity].color,
        speed: 6,
        life: 0.7,
        size: 0.6,
        up: 4,
      });
    }
    if (reopen) this.openPad(i);
  }

  private sellPad(i: number): void {
    const s = this.save;
    const slot = s.pads[i];
    if (!slot) return;
    const coins = sellValue(s, slot) + Math.floor(slot.cash);
    s.coins += coins;
    emptyPad(s, i);
    this.base.sync(s);
    writeSave(s);
    this.sfx.coin();
    this.floatAt(this.padAt(i, this.tmp).setY(1.6), `Sold +${formatCoins(coins)}`);
  }

  /** The cheapest level-up on the base, for the level hint. */
  private cheapestLevel(): number | null {
    let best: number | null = null;
    for (const slot of this.save.pads) {
      const cost = slot && levelReady(slot) ? levelCost(slot) : null;
      if (cost !== null && (best === null || cost < best)) best = cost;
    }
    return best;
  }

  // ---------------------------------------------------------------- return visits

  /** On load: offline earnings first, then the daily reward. */
  private welcome(): void {
    const away = offlineEarnings(this.save, Date.now());
    for (const slot of this.save.pads) if (slot) gainXp(slot, away.seconds);
    if (away.coins <= 0) {
      this.offerDaily();
      return;
    }
    this.save.coins += away.coins;
    // The book credits each brainrot on display with its share of what was earned away.
    const shares = this.save.pads.filter((p): p is PadSlot => !!p).map((p) => ({ name: p.name, rate: padIncome(this.save, p) }));
    const totalRate = shares.reduce((n, p) => n + p.rate, 0);
    if (totalRate > 0) for (const p of shares) this.save.earned[p.name] = (this.save.earned[p.name] ?? 0) + (away.coins * p.rate) / totalRate;
    writeSave(this.save);
    const minutes = Math.round(away.seconds / 60);
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    const time = h === 0 ? `${minutes} min` : m === 0 ? `${h} h` : `${h} h ${m} min`;
    const text = document.createElement('p');
    text.textContent = `Your characters kept earning for ${time} while you were away, at ${Math.round(OFFLINE.rate * 100)}% of their rate (stored up to ${offlineCapHours(this.save)} h; each rebirth adds an hour).`;
    const amount = document.createElement('div');
    amount.className = 'big';
    amount.textContent = `+${formatCoins(away.coins)} coins`;
    this.hud.showModal('Welcome back!', [text, amount], [
      { label: 'Collect', primary: true, action: () => this.offerDaily() },
    ]);
  }

  private offerDaily(): void {
    // A brand-new player goes straight to the cannon; their streak starts next visit.
    if (this.save.flightNo === 0) return;
    const { due, day } = dailyStatus(this.save, new Date());
    if (!due) return;
    const grid = document.createElement('div');
    grid.className = 'daily-grid';
    DAILY.forEach((reward, i) => {
      const tile = document.createElement('div');
      tile.className = `daily-day${i + 1 < day ? ' done' : ''}${i + 1 === day ? ' today' : ''}`;
      const label = document.createElement('b');
      label.textContent = `Day ${i + 1}`;
      tile.append(
        label,
        reward.kind === 'coins'
          ? `${formatCoins(dailyCoins(this.save, reward.minutes))} coins`
          : `${/^[AEIOU]/.test(RARITIES[reward.rarity].name) ? 'An' : 'A'} ${RARITIES[reward.rarity].name}!`,
      );
      grid.append(tile);
    });
    const note = document.createElement('p');
    note.textContent = 'Come back tomorrow to keep your streak. Missing a day starts it over.';
    this.hud.showModal(`Daily reward · Day ${day}`, [grid, note], [
      { label: 'Claim', primary: true, action: () => this.claimDaily(day) },
    ]);
  }

  private claimDaily(day: number): void {
    const s = this.save;
    const reward = DAILY[day - 1];
    s.dailyStreak = day;
    s.lastDaily = dayKey(new Date());
    if (reward.kind === 'coins') {
      const coins = dailyCoins(s, reward.minutes);
      s.coins += coins;
      this.hud.toast(`+${formatCoins(coins)} coins!`, 'gold');
      this.sfx.coin();
    } else {
      const name = pickName(reward.rarity);
      s.inventory.push({ name, rarity: reward.rarity });
      this.addToBook(name);
      this.autoDisplay();
      this.hud.toast(`${RARITIES[reward.rarity].name}: ${name}! It's in your backpack`, '', RARITIES[reward.rarity].css);
      this.sfx.chant(name, reward.rarity);
    }
    writeSave(s);
  }

  /** Counts a catch for the book's stats; true when it's the first of its kind. */
  private addToBook(name: string): boolean {
    this.save.caught[name] = (this.save.caught[name] ?? 0) + 1;
    if (this.save.collected.includes(name)) return false;
    this.save.collected.push(name);
    return true;
  }

  private bookRewardWaiting(): boolean {
    return BOOK_ZONES.some((zone, i) => !this.save.bookClaimed.includes(i) && zoneComplete(this.save, zone));
  }

  private openBook(): void {
    const s = this.save;
    const pages = BOOK_ZONES.map((zone, i) => {
      const entries = bookEntries(zone);
      const caught = entries.filter((e) => s.collected.includes(e.name)).length;
      const page = document.createElement('div');
      page.className = 'book-page';
      const head = document.createElement('h3');
      const title = document.createElement('span');
      title.textContent = `${zone.name} · ${caught}/${entries.length}`;
      head.append(title);
      if (zoneComplete(s, zone) && !s.bookClaimed.includes(i)) {
        const claim = document.createElement('button');
        claim.type = 'button';
        claim.textContent = `Claim ${formatCoins(zone.reward)}`;
        claim.addEventListener('click', () => {
          s.bookClaimed.push(i);
          s.coins += zone.reward;
          writeSave(s);
          this.hud.toast(`${zone.name} complete! +${formatCoins(zone.reward)}`, 'gold');
          this.sfx.ding();
          this.openBook();
        });
        head.append(claim);
      } else {
        const status = document.createElement('span');
        status.textContent = s.bookClaimed.includes(i) ? 'Complete' : `Reward ${formatCoins(zone.reward)}`;
        head.append(status);
      }
      const grid = document.createElement('div');
      grid.className = 'book-grid';
      grid.append(
        ...entries.map((e) => {
          const known = s.collected.includes(e.name);
          const card = this.hud.characterCard(e.name, e.rarity, !known);
          if (known) {
            // Caught ones open their page: stats and a little lore.
            card.classList.add('tap');
            card.tabIndex = 0;
            card.setAttribute('role', 'button');
            card.setAttribute('aria-label', `${e.name}: stats and story`);
            const open = () => this.openBrainrot(e.name, e.rarity);
            card.addEventListener('click', open);
            card.addEventListener('keydown', (ev) => {
              if (ev.key === 'Enter' || ev.key === ' ') {
                ev.preventDefault();
                open();
              }
            });
          }
          return card;
        }),
      );
      page.append(head, grid);
      return page;
    });
    const total = BOOK_ZONES.reduce((n, zone) => n + bookEntries(zone).length, 0);
    const tip = document.createElement('p');
    tip.className = 'book-tip';
    tip.textContent = "Tap a brainrot you've caught to see its stats and story.";
    this.hud.showModal(`Collection book · ${s.collected.length}/${total}`, [tip, ...pages], [{ label: 'Close' }]);
  }

  /** A caught brainrot's page in the book: its card, how many you've caught and own, what it's earned, its story. */
  private openBrainrot(name: string, rarity: number): void {
    const s = this.save;
    const el = (tag: string, cls: string, text = '') => {
      const e = document.createElement(tag);
      e.className = cls;
      if (text) e.textContent = text;
      return e;
    };
    const onDisplay = s.pads.filter((p): p is PadSlot => !!p && p.name === name);
    const own = onDisplay.length + s.inventory.filter((o) => o.name === name).length;
    const rate = onDisplay.reduce((n, p) => n + padIncome(s, p), 0) * this.coinMult();
    const page = el('div', 'rot-page');
    const card = this.hud.characterCard(name, rarity);
    card.classList.add('big');
    const stats = el('div', 'rot-stats');
    const stat = (value: string, label: string) => {
      const box = el('div', 'rot-stat');
      box.append(el('b', '', value), el('span', '', label));
      return box;
    };
    stats.append(
      stat(`×${formatCoins(s.caught[name] ?? 1)}`, 'Caught'),
      stat(`${own}`, 'Owned now'),
      stat(`{coin} ${formatCoins(Math.floor(s.earned[name] ?? 0))}`, 'Earned'),
      stat(rate > 0 ? `{coin} ${formatRate(rate)}/s` : 'Resting', onDisplay.length ? 'Earning now' : 'Not on display'),
    );
    const lore = LORE[name];
    const story = el('div', 'rot-story');
    if (lore) story.append(el('p', '', lore.story), el('p', 'rot-likes', `Likes: ${lore.likes}`));
    page.append(card, stats, story);
    this.hud.showModal(name, [page], [
      { label: 'Back to book', primary: true, action: () => this.openBook() },
      { label: 'Close' },
    ]);
  }

  // ---------------------------------------------------------------- entities

  private updateGems(dt: number): void {
    for (const g of this.gems) {
      if (g.state === 'floating') {
        g.rig.gem.rotation.y = this.time * 2.5 + g.seed;
        g.rig.group.position.set(g.x, g.y + Math.sin(this.time * 2 + g.seed) * 0.2, 0);
      } else if (g.rig.group.visible) {
        // Collected: it zips into the player and shrinks away.
        g.t = Math.min(1, g.t + dt * 6);
        g.rig.group.position.lerp(this.tmp.set(this.px, this.py + BODY_MID, this.pz), g.t);
        g.rig.group.scale.setScalar((g.big ? GEM_SCALE.big : GEM_SCALE.small) * (1 - g.t));
        if (g.t >= 1) g.rig.group.visible = false;
      }
    }
  }

  private updateBirds(dt: number): void {
    const edge = this.lane + 3;
    for (const b of this.birds) {
      if (b.hit) {
        b.vy -= 6 * dt;
        b.y += b.vy * dt;
        b.x += b.dir * b.speed * 2 * dt;
        b.rig.group.rotation.z += 8 * dt;
      } else {
        b.x += b.dir * b.speed * dt;
        if (Math.abs(b.x) > edge) {
          b.dir = -b.dir;
          b.x = clamp(b.x, -edge, edge);
        }
        b.y = b.baseY + Math.sin(this.time * 2 + b.seed) * (b.kind === 'bird' ? 0.6 : 0.3);
        if (b.kind !== 'storm' && b.kind !== 'satellite') b.rig.group.rotation.y = b.dir > 0 ? 0 : Math.PI;
      }
      // A plane's propeller whirs; a meteor tumbles; a satellite turns slowly.
      if (b.rig.spinner && b.kind === 'meteor') b.rig.spinner.rotation.set(this.time * 1.4 + b.seed, this.time * 2 + b.seed, 0);
      else if (b.rig.spinner && b.kind === 'satellite') b.rig.spinner.rotation.set(Math.sin(this.time * 0.7 + b.seed) * 0.25, Math.sin(this.time * 0.5 + b.seed) * 0.5, Math.sin(this.time * 0.4 + b.seed) * 0.2);
      else if (b.rig.spinner) b.rig.spinner.rotation.x = this.time * 40;
      if (b.rig.flash) b.rig.flash.visible = Math.sin(this.time * 9 + b.seed * 3) > 0.6;
      const flap = Math.sin(this.time * 14 + b.seed) * 0.8;
      for (const wing of b.rig.wings) wing.rotation.x = flap * (wing.userData.side as number);
      b.rig.group.position.set(b.x, b.y, 0);
    }
  }

  // ---------------------------------------------------------------- presentation

  private updateVisuals(realDt: number, dt: number): void {
    const body = this.player.body;
    const inFlight = this.state === 'ascent' || this.state === 'fall';
    const atBase = this.state === 'home' || this.state === 'boarding';
    const crashed = (this.state === 'landed' || this.state === 'reveal') && this.chute !== 'open';
    const lying = crashed && this.bounces === 0;
    const squash = this.state === 'charging' ? this.charge : 0;

    const landingDrift = (this.state === 'fall' && this.chute !== 'closed') || this.state === 'landed';
    if (landingDrift) this.pz = lerp(this.pz, LANDING_Z, damp(1.5, dt));
    // The cannon's swing chases the aim on a spring, so it eases in and overshoots a touch as it settles.
    const inCannon = this.state === 'aim' || this.state === 'charging';
    const wantAim = inCannon ? this.aim : 0;
    this.aimVel += ((wantAim - this.aimShown) * 120 - this.aimVel * 14) * realDt;
    this.aimShown += this.aimVel * realDt;
    // Positive aim swings the muzzle right (+x), which is a negative turn about z.
    const tilt = -this.aimShown * AIM_TILT;
    if (inCannon) {
      // Sitting in the barrel, swung with it.
      this.px = -Math.sin(tilt) * BARREL_REACH;
      this.py = MUZZLE_Y - (1 - Math.cos(tilt)) * BARREL_REACH;
    }
    this.player.group.position.set(this.px, this.py - squash * 0.5 + this.jumpY, this.pz);
    this.player.group.rotation.y = atBase ? this.facing : 0;
    // Squash and stretch for pop-ins: after a teleport, and popping up out of the muzzle.
    this.appear = Math.max(0, this.appear - realDt);
    this.popOut = Math.max(0, this.popOut - realDt);
    let stretch = 0;
    if (this.appear > 0) stretch = Math.sin((1 - this.appear / 0.4) * Math.PI) * 0.35;
    // A jump stretches on the way up and squashes on landing.
    if (this.jumpY > 0) stretch += clamp(this.jumpV / 45, -0.06, 0.18);
    this.landSquash = Math.max(0, this.landSquash - realDt * 5);
    stretch -= Math.sin(this.landSquash * Math.PI) * 0.2;
    if (this.popOut > 0) {
      const p = 1 - this.popOut / 0.35;
      stretch = Math.sin(p * Math.PI) * 0.3;
      this.player.group.position.y += Math.sin(p * Math.PI) * 0.6;
    }
    body.scale.set(1 - stretch * 0.45, 1 + stretch, 1 - stretch * 0.45);
    if (this.dive >= 0) {
      this.poseDive(body);
    } else if (crashed) {
      if (this.bounces > 0) {
        body.rotation.z += this.spin * dt;
      } else {
        const z = Math.atan2(Math.sin(body.rotation.z), Math.cos(body.rotation.z));
        body.rotation.z = lerp(z, (Math.sign(this.spin) * Math.PI) / 2, damp(10, dt));
      }
      body.rotation.x = lerp(body.rotation.x, 0, damp(10, dt));
    } else if (this.state !== 'reveal') {
      const freefall = this.state === 'fall' && this.chute === 'closed';
      body.rotation.x = lerp(body.rotation.x, freefall ? -1.1 : 0, damp(inCannon || atBase ? 14 : 5, dt));
      const roll = inCannon ? tilt : clamp(-this.vx * 0.035, -0.5, 0.5);
      body.rotation.z = lerp(body.rotation.z, roll, damp(inCannon ? 30 : 10, dt));
    }
    if (this.dive < 0) body.position.y = lerp(body.position.y, lying ? 0.35 : 0.9, damp(10, dt));
    if (atBase && (this.walking || this.stepping)) body.position.y = 0.9 + Math.abs(Math.sin(this.time * 14)) * 0.08;
    body.visible = this.invuln <= 0 || Math.floor(this.time * 20) % 2 === 0;
    this.animateLimbs(dt, atBase);

    const chuteTarget = !inFlight ? 0 : this.chute === 'open' ? 1 : this.chute === 'tangled' ? 0.5 : 0;
    this.chuteScale = lerp(this.chuteScale, chuteTarget, damp(this.chuteScale < chuteTarget ? 14 : 6, realDt));
    this.player.chute.visible = this.chuteScale > 0.02;
    this.player.chute.scale.setScalar(this.chuteScale);
    // The canopy flutters harder the faster it's coming down (a parachute opened high drops fast).
    const flutter = clamp((-this.vy - FLIGHT.chuteSpeed) / 30, 0, 1);
    this.player.chute.rotation.z =
      this.chute === 'tangled'
        ? Math.sin(this.time * 30) * 0.3
        : Math.sin(this.time * (1.5 + flutter * 12)) * (0.05 + flutter * 0.08);
    this.player.chute.scale.y = this.chuteScale * (1 - flutter * 0.15 + Math.sin(this.time * 20) * flutter * 0.05);
    this.updateHelmet(realDt);
    this.updateShield(realDt, inFlight);

    const free = this.state === 'home' && !this.walking && this.pulling <= 0 && !this.hud.modalOpen;
    let action = free ? this.actionLabel() : null;
    // While the coach leads a new player somewhere, the action button only offers what that step is about (once
    // they're there), not whatever they happen to be standing next to on the way. A gacha pad always offers its
    // pull, though: walking to another machine (or its ×10 pad) is a choice, not a detour.
    const goal = this.guideTarget;
    if (action && goal && this.save.flightNo < 6 && !this.pullPadUnder() && Math.hypot(goal.x - this.px, goal.z - this.pz) > 2.6) {
      action = null;
    }
    // LAUNCH already takes you to the cannon and in, so the same thing doesn't get a second button beside it
    // (E still gets you in on a computer).
    this.hud.showAction(action === 'Get in the cannon' ? null : action);
    this.updateGuide();
    this.updateCoach();
    this.updateMusic();
    animateShared(this.time);
    animateGems(this.time);

    const shadow = this.env.shadow;
    const s = 0.9 + this.py * 0.04;
    shadow.position.x = this.px;
    shadow.position.z = this.pz;
    shadow.position.y = (atBase ? this.floorHere() : 0) + 0.03;
    shadow.scale.set(s, s, 1);
    (shadow.material as THREE.MeshBasicMaterial).opacity =
      this.state === 'aim' || this.state === 'charging' ? 0 : clamp(0.4 - this.py / 150, 0, 0.4);
    this.animateCannon(realDt, squash, tilt);
    this.env.followSun(this.px, this.pz);

    skyColorAt(Math.max(0, this.py), this.sky);

    this.updateCamera(realDt);
    // After the camera has moved (and its matrices are current), so the buttons stay glued to their brainrots
    // instead of trailing a frame behind when the camera turns.
    this.camera.updateMatrixWorld();
    this.updatePadButtons(atBase);
    this.env.updateScenery(this.time, this.sky, this.scene.fog as THREE.Fog, this.camera.position);
    this.env.updateDecor(this.camera.position.y);
    this.streaks.update(this.py, inFlight ? this.vy : 0);
    this.sfx.wind(inFlight ? clamp(Math.abs(this.vy) / 50, 0, 1) * (this.chute === 'open' ? 0.3 : 1) : 0);

    const alt = this.state === 'aim' || this.state === 'charging' ? 0 : Math.max(0, this.py);
    this.hud.setAlt(!atBase && this.state !== 'reveal', alt, ZONES[zoneIndexAt(alt)].name, this.save.best);
    this.hud.setRunGems(inFlight || this.state === 'landed' ? this.runGems : null);
    this.hud.setWallet(this.save.coins, incomePerSecond(this.save) * this.coinMult(), this.save.gems);
    this.hud.setBackpack(this.save.inventory.length);
    const canShop = this.state === 'home' || this.state === 'aim';
    const upgradeHint = this.wantsUpgradeHint();
    const launchHint =
      this.state === 'home' &&
      this.hasHint('collect') &&
      !upgradeHint &&
      !this.save.pads.some((slot) => slot !== null && slot.cash >= 1);
    this.hud.showExit(this.state === 'aim');
    const sv = this.save;
    const owns = sv.pulls > 0 || sv.inventory.length > 0 || sv.pads.some(Boolean);
    this.hud.unlockUi({
      backpack: owns,
      book: owns,
      upgrades: sv.flightNo >= 3 || sv.cannon > 1 || upgradeHint || this.hasHint('upgrade'),
      emote: sv.flightNo >= 3,
      profile: sv.flightNo >= 2,
      free: this.adsUnlocked(),
    });
    this.hud.setFreeDot(this.adsUnlocked() && this.freeReady());
    this.showBoosts(canShop);
    this.hud.showBaseButtons(canShop, this.state === 'home', {
      upgrades: canShop && upgradeHint,
      launch: launchHint,
      book: this.bookRewardWaiting(),
    });
  }

  /** A Level up button under each nearby brainrot, placed on screen under its pedestal's front edge. */
  private updatePadButtons(atBase: boolean): void {
    const s = this.save;
    const show = atBase && !this.hud.modalOpen && !this.hud.shopOpen;
    const items: PadButton[] = [];
    if (show) {
      const expand = expansionCost(s);
      const next = s.pads.length;
      if (expand !== null && Base.padFloor(next) === this.level) {
        const at = Base.buttonWorld(OWN, next, this.screen);
        if (Math.hypot(at.x - this.px, at.z - this.pz) < BUTTON_RANGE + 4) {
          at.project(this.camera);
          if (at.z < 1 && Math.abs(at.x) < 1.1 && Math.abs(at.y) < 1.1) {
            items.push({
              index: next,
              x: ((at.x + 1) / 2) * window.innerWidth,
              y: ((1 - at.y) / 2) * window.innerHeight,
              title: `Unlock ${ECONOMY.padStep} slots`,
              sub: formatCoins(expand),
              kind: s.coins >= expand ? 'go' : 'poor',
              progress: 1,
            });
          }
        }
      }
      s.pads.forEach((slot, i) => {
        if (!slot || Base.padFloor(i) !== this.level) return;
        const cost = levelCost(slot);
        const need = xpNeeded(slot);
        if (cost === null || need === null) return;
        const at = Base.buttonWorld(OWN, i, this.screen);
        if (Math.hypot(at.x - this.px, at.z - this.pz) > BUTTON_RANGE) return;
        at.project(this.camera);
        if (at.z > 1 || Math.abs(at.x) > 1.1 || Math.abs(at.y) > 1.1) return;
        const progress = Math.min(1, (slot.xp ?? 0) / need);
        const ready = progress >= 1;
        items.push({
          index: i,
          x: ((at.x + 1) / 2) * window.innerWidth,
          y: ((1 - at.y) / 2) * window.innerHeight,
          title: ready ? `Level up → ${(slot.level ?? 1) + 1}` : `Lv ${slot.level ?? 1}`,
          sub: ready ? formatCoins(cost) : `XP ${Math.floor(progress * 100)}%`,
          kind: !ready ? 'xp' : s.coins >= cost ? 'go' : 'poor',
          progress,
        });
      });
    }
    this.hud.padButtons(items);
  }

  /** The green arrows: one bobbing over the objective, one on the ground by the player pointing the way. */
  /**
   * The tutorial coach for new players: a big banner saying what to do now, and a cartoon hand showing how
   * (holding to charge, swiping to steer, tapping the parachute, pointing at the next button, or the walk keys).
   */
  /** Hints worded for touch: once a finger has touched the game, or on a phone or tablet from the start (so the
   * first hints don't mention keys or a mouse). */
  private get touchHints(): boolean {
    return this.input.isTouch || document.body.classList.contains('mobile');
  }

  private updateCoach(): void {
    const s = this.save;
    const hud = this.hud;
    const touch = this.touchHints;
    const newbie = s.flightNo < 3;
    if (hud.modalOpen || hud.shopOpen) {
      hud.coach(null);
      return;
    }
    if (this.state === 'aim' && s.flightNo < 2) {
      hud.coach(s.flightNo === 0 ? 'Hold to charge, let go to FIRE!' : 'Again! Hold, then let go', { mode: 'hold', x: 0.5, y: 0.42 });
      return;
    }
    if (this.state === 'charging' && s.flightNo < 2) {
      hud.coach('Let go when the needle is in the GREEN!', { mode: 'hold', x: 0.5, y: 0.42 });
      return;
    }
    if (this.state === 'ascent' && newbie && this.time - this.launchT < 4) {
      if (s.flightNo <= 1) hud.coach('Fly through the gems!');
      else if (touch) hud.coach('Hold and drag left or right to steer!', { mode: 'swipe', x: 0.5, y: 0.45 });
      else if (this.save.mouseSteer) hud.coach('Move the mouse to steer into gems!', { mode: 'swipe', x: 0.5, y: 0.45 });
      else hud.coach('Steer into gems with [A] and [D]!');
      return;
    }
    if (this.state === 'fall' && this.chute === 'closed' && this.secondsToImpact() < (newbie ? 3.4 : this.chuteWarnAt())) {
      hud.coach(touch ? 'TAP PARACHUTE NOW!' : 'PARACHUTE NOW: [Space]!', { mode: 'tap', el: hud.chuteBtn });
      return;
    }
    if (this.state === 'home' && !this.walking) {
      const { text, target } = this.objective();
      // Coach the first steps of each kind; after that, the plain prompt is enough.
      if (text && (s.flightNo < 6 || target)) {
        let hand: Parameters<Hud['coach']>[1] = null;
        // The action button is only the next step when it's for this objective: the player is at its spot (or it
        // has none). Otherwise the hand would point at, say, "Get in the cannon" while the banner says "go to the
        // new machine".
        const atTarget = !target || Math.hypot(target.x - this.px, target.z - this.pz) < 2.5;
        if (s.flightNo === 0) hand = { mode: 'point', el: hud.launchBtn };
        else if (hud.actionBtn.classList.contains('on') && atTarget) hand = { mode: 'point', el: hud.actionBtn };
        else if (/^Upgrade/.test(text)) hand = { mode: 'point', el: hud.upgradesBtn };
        else if (text.startsWith('Launch')) hand = { mode: 'point', el: hud.launchBtn };
        // On open ground, clear of the banner and the dock (higher on a phone on its side, where the banner is).
        // Only until the player has walked a couple of seconds by themselves: after that they know how, and the
        // flashing keys on every later step were just noise (the banner and the arrows still lead the way).
        else if (target && this.selfWalked < WALK_HINT_UNTIL) hand = { mode: 'walk', x: 0.3, y: innerHeight < 500 && innerWidth > innerHeight ? 0.42 : 0.62 };
        hud.coach(text, hand);
        return;
      }
    }
    hud.coach(null);
  }

  private updateGuide(): void {
    const { marker, ground } = this.guide;
    const target = this.state === 'home' && !this.hud.modalOpen && !this.hud.shopOpen ? this.guideTarget : null;
    ground.visible = false;
    // Once the player is there, the big arrow has done its job (from right behind it, it filled a phone's screen).
    marker.visible = !!target && Math.hypot(target.x - this.px, target.z - this.pz) >= 2.5;
    if (!target) return;
    marker.position.set(target.x, target.y + 3 + Math.abs(Math.sin(this.time * 3.2)) * 0.6, target.z);
    marker.rotation.y = this.time * 1.6;
    const dx = target.x - this.px;
    const dz = target.z - this.pz;
    const d = Math.hypot(dx, dz);
    if (d < 2.5) return;
    // A trail of chevrons from just ahead of the player to just short of the goal, flowing toward it.
    ground.visible = true;
    const spacing = 1.25;
    const start = 1.2;
    const end = d - 1.4;
    const flow = (this.time * 2.2) % spacing;
    const turn = Math.atan2(-dx, -dz);
    ground.children.forEach((chevron, i) => {
      const along = start + flow + i * spacing;
      chevron.visible = along < end;
      if (!chevron.visible) return;
      const x = this.px + (dx / d) * along;
      const z = this.pz + (dz / d) * along;
      chevron.position.set(x, floorWorld(x, z) + 0.06, z);
      chevron.rotation.y = turn;
      // Fade in at the player's feet and out at the goal; a wave of brightness rolls along the trail.
      const fade = Math.max(0, Math.min(1, (along - start) / 1.5, (end - along) / 1.5));
      chevron.scale.setScalar(0.85 + 0.15 * Math.max(0, Math.sin(this.time * 6 - i * 0.7)));
      for (const part of chevron.children as THREE.Mesh[]) (part.material as THREE.MeshBasicMaterial).opacity = fade;
    });
  }

  /** A big thumbs up pops over a brainrot you liked, with a burst of gold sparkles and a ding. */
  private likePop(slot: PlotSlot, index: number): void {
    const at = Base.padWorld(slot, index, new THREE.Vector3());
    at.y += 3.2;
    this.pops.spawn(this.scene, 'thumb', at, { size: 1.8, life: 1.8, rise: 1.4 });
    this.fx.burst(at, { count: 26, color: 0xffd23f, speed: 6, life: 0.8, size: 0.5, up: 3 });
    this.sfx.ding();
    this.sfx.sparkle();
  }

  private eventOn(id: EventId): boolean {
    return this.events.active(id);
  }

  // ---------------------------------------------------------------- rewarded ads

  /** Gems grabbed in the sky: ×2 in a Gem Rush, ×2 with the Double Gems boost (both: ×4). */
  private gemMult(): number {
    return (this.eventOn('gemRush') ? 2 : 1) * (this.save.boosts.gems > 0 ? 2 : 1);
  }

  /** Income: ×2 in a Coin Frenzy, ×2 with the Double Coins boost. */
  private coinMult(): number {
    return (this.eventOn('coinFrenzy') ? 2 : 1) * (this.save.boosts.coins > 0 ? 2 : 1);
  }

  /** Extra rolls per pull: one from Lucky Spins, one from the Lucky Pulls boost. */
  private luck(): number {
    return (this.eventOn('luckySpins') ? 1 : 0) + (this.save.boosts.lucky > 0 ? 1 : 0);
  }

  /** Rewarded ads (the player's choice) once the tutorial flights are done. There are no ad breaks between play. */
  private adsUnlocked(): boolean {
    return this.save.flightNo >= TUTORIAL.rewardedFromFlight;
  }

  /** Whether the jetpack boost would add anything: not when the cannon already reaches this zone's ceiling. */
  private heightBoostUseful(): boolean {
    return flightApex(this.save, 0, AD_REWARDS.heightBoost) > flightApex(this.save, 0) + 1;
  }

  /** The best gacha machine open right now: the gift's gems and pull are sized to it. */
  private bestMachine(): (typeof GACHA)[number] {
    let best = GACHA[0];
    for (const tier of GACHA) if (tierUnlocked(this.save, tier)) best = tier;
    return best;
  }

  /** What the free gift gives, before the ad's ×3. */
  private giftAmount(kind: GiftKind): number {
    if (kind === 'gems') return Math.max(AD_REWARDS.giftGemsMin, Math.round(this.bestMachine().cost * AD_REWARDS.giftGemsShare));
    if (kind === 'coins') return Math.max(AD_REWARDS.freeCoinsMin, Math.round(incomePerSecond(this.save) * AD_REWARDS.freeCoinSeconds));
    return 1;
  }

  private giftLabel(kind: GiftKind, n: number): { icon: string; text: string } {
    if (kind === 'gems') return { icon: '{gem}', text: `${formatCoins(n)} gems` };
    if (kind === 'coins') return { icon: '{coin}', text: `${formatCoins(n)} coins` };
    return { icon: '{capsule}', text: n > 1 ? `${n} lucky pulls` : 'A lucky pull' };
  }

  /** The free gift is waiting: the Free tile shows a red dot. */
  private freeReady(): boolean {
    return this.save.gift.wait <= 0;
  }

  /** The Rewards window is open (it re-renders every second, for its timers). */
  private rewardsOpen = false;
  /** Which panel the Free window is (the HUD's count when it opened). */
  private rewardsSeq = 0;
  private rewardsTimer = 0;
  /** A rewarded ad is on its way or playing. */
  private adBusy = false;

  /** A boost that can be had right now (not maxed; the jetpack only when it would add something). */
  private boostReady(id: BoostId): boolean {
    if (id === 'height') return this.save.heightFlights === 0 && this.heightBoostUseful();
    return this.save.boosts[id] + AD_REWARDS.boostSeconds <= AD_REWARDS.boostCap;
  }

  /**
   * The two boosts on offer (in the Free window and standing in town): ones that can't be had drop out, and the
   * gaps fill with others at random, never the one just taken.
   */
  private refreshOffers(): void {
    const s = this.save;
    s.boostOffers = s.boostOffers.filter((id) => this.boostReady(id));
    const pool = (Object.keys(BOOSTS) as BoostId[]).filter((id) => this.boostReady(id) && !s.boostOffers.includes(id) && id !== this.lastBoost);
    while (s.boostOffers.length < AD_REWARDS.boostOffers && pool.length) {
      s.boostOffers.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
    }
  }

  /** The boost taken last, kept out of the next offer so a new one comes up. */
  private lastBoost: BoostId | null = null;

  /** Running boosts under the wallet, and the jetpack offer beside LAUNCH while at home (when it's on offer). */
  private showBoosts(atHome: boolean): void {
    const s = this.save;
    this.refreshOffers();
    const items: { icon: string; text: string; title: string; color: string; ending: boolean }[] = [];
    const timed: { id: keyof Save['boosts']; label: string; color: string }[] = [
      { id: 'lucky', label: 'Lucky', color: '#3ccf5a' },
      { id: 'gems', label: '×2', color: '#3fb6ff' },
      { id: 'coins', label: '×2', color: '#ffc21a' },
    ];
    for (const b of timed) {
      const left = s.boosts[b.id];
      const def = BOOSTS[b.id];
      if (left > 0) items.push({ icon: def.icon, text: `${b.label} ${clock(left)}`, title: `${def.name}: ${def.detail}`, color: b.color, ending: left < 10 });
    }
    const pct = Math.round(AD_REWARDS.heightBoost * 100);
    if (s.heightFlights > 0) {
      items.push({ icon: '{rocket}', text: `+${pct}% ×${s.heightFlights}`, title: `Jetpack: the next ${s.heightFlights} launches fly ${pct}% higher`, color: '#ff7a2f', ending: false });
    }
    this.hud.setBoosts(items);
    const offer =
      atHome &&
      this.state === 'home' &&
      this.adsUnlocked() &&
      platform.rewardedAvailable &&
      s.boostOffers.includes('height') &&
      !this.adBusy &&
      !this.hud.modalOpen;
    this.hud.showHeightOffer(offer ? `Jetpack +${pct}%` : null);
  }

  /**
   * Plays a rewarded ad on the player's request. The game holds still and silent while it runs (like an ad break),
   * and `grant` runs only if it was watched to the end.
   */
  private watchAd(size: 'small' | 'medium' | 'large', grant: () => void): void {
    if (this.adBusy || this.breakPending) return;
    // Reward buttons only show while ads can play; if that changed in the meantime, nothing happens (Poki: no
    // custom "ads unavailable" messages).
    if (!platform.rewardedAvailable) return;
    this.adBusy = true;
    this.breakPending = true;
    this.input.reset();
    this.sfx.wind(0);
    void platform
      .rewardedBreak(size, () => {
        this.adMute = true;
        this.applyMute();
      })
      .then((watched) => {
        this.adMute = false;
        this.applyMute();
        this.input.reset();
        this.lastUpdate = performance.now();
        this.breakPending = false;
        this.adBusy = false;
        if (watched) {
          grant();
          writeSave(this.save);
        } else this.hud.toast("No reward this time: the ad didn't finish", 'bad small');
      });
  }

  private openRewards(): void {
    if (!this.adsUnlocked() || this.adBusy || this.breakPending) return;
    this.rewardsOpen = true;
    this.hud.showModal('Free rewards', [], [{ label: 'Close' }]);
    this.rewardsSeq = this.hud.modalSeq;
    this.renderRewards();
  }

  /**
   * The Free window: the gift on top (a small "claim it" and a big, shiny "×3 for an ad"), and the two boosts on
   * offer under it. While ads can't play, only the gift's plain claim shows.
   */
  private renderRewards(): void {
    this.rewardsTimer = 1;
    const s = this.save;
    const ads = platform.rewardedAvailable;
    const x = AD_REWARDS.freeMultiplier;
    const el = (tag: string, cls: string, text = '') => {
      const e = document.createElement(tag);
      e.className = cls;
      if (text) e.textContent = text;
      return e;
    };
    const act = (btn: HTMLElement, run: () => void) =>
      btn.addEventListener('click', () => {
        this.hud.closeModal();
        this.rewardsOpen = false;
        run();
      });
    const body = el('div', 'rewards');

    // The gift.
    const gift = el('div', s.gift.wait > 0 ? 'gift wait' : 'gift');
    const kind = s.gift.kind;
    const n = this.giftAmount(kind);
    const base = this.giftLabel(kind, n);
    const more = this.giftLabel(kind, n * x);
    gift.append(el('div', 'gift-ic', s.gift.wait > 0 ? '{gift}' : base.icon));
    if (s.gift.wait > 0) {
      gift.append(el('b', 'gift-name', 'Your next free gift'), el('span', 'gift-sub', `Ready in ${clock(s.gift.wait)}`));
    } else {
      gift.append(el('span', 'gift-sub', 'Your free gift'), el('b', 'gift-name', base.text));
      if (ads) {
        // Poki's rules: the plain claim is at least as big as the ad button and comes first (beside it, or above
        // it on a narrow screen); the ad button carries the {video} video icon and is never green.
        const row = el('div', 'gift-choice');
        const plain = el('button', 'gift-claim', `Claim ${base.text}`) as HTMLButtonElement;
        plain.type = 'button';
        act(plain, () => this.claimGift2(false));
        const big = el('button', 'gift-ad') as HTMLButtonElement;
        big.type = 'button';
        big.append(el('span', 'gift-ad-play', '{video}'), el('span', 'gift-ad-tx', `Get ${more.text}`), el('span', 'gift-ad-x', `×${x}`));
        big.setAttribute('aria-label', `Watch an ad to get ${more.text}`);
        act(big, () => this.claimGift2(true));
        row.append(plain, big);
        gift.append(row);
      } else {
        const plain = el('button', 'gift-claim', `Claim ${base.text}`) as HTMLButtonElement;
        plain.type = 'button';
        act(plain, () => this.claimGift2(false));
        gift.append(plain);
      }
    }
    body.append(gift);

    // The two boosts on offer.
    if (ads && s.boostOffers.length) {
      body.append(el('h3', 'rewards-head', 'Boosts'), el('p', 'rewards-note', 'Watch a short ad for a boost. Boosts stack with events.'));
      const list = el('div', 'rewards-list');
      for (const id of s.boostOffers) {
        const def = BOOSTS[id];
        const row = el('div', 'reward');
        const text = el('div', 'reward-tx');
        const left = id === 'height' ? 0 : s.boosts[id];
        const status = id === 'height' ? `For ${AD_REWARDS.heightFlights} launches` : left > 0 ? `On: ${clock(left)} left` : `For ${Math.round(AD_REWARDS.boostSeconds / 60)} minutes`;
        text.append(el('b', '', def.name), el('span', '', def.detail), el('small', '', status));
        const btn = el('button', 'reward-btn ad') as HTMLButtonElement;
        btn.type = 'button';
        btn.append(el('span', 'ad-play', '{video}'), left > 0 ? `+${Math.round(AD_REWARDS.boostSeconds / 60)} min` : 'Watch');
        btn.setAttribute('aria-label', `Watch an ad: ${def.name}`);
        act(btn, () => this.claimBoost(id));
        row.append(el('span', 'reward-ic', def.icon), text, btn);
        list.append(row);
      }
      body.append(list);
    }
    document.getElementById('modalBody')?.replaceChildren(body);
  }

  /** Takes the free gift, as it is or ×3 for an ad; the next one (a different kind, at random) comes later. */
  private claimGift2(withAd: boolean): void {
    const s = this.save;
    if (s.gift.wait > 0) return;
    const kind = s.gift.kind;
    const n = this.giftAmount(kind) * (withAd ? AD_REWARDS.freeMultiplier : 1);
    const give = () => {
      if (s.gift.wait > 0) return;
      if (kind === 'gems') s.gems += n;
      else if (kind === 'coins') s.coins += n;
      else this.freePull(n);
      if (kind !== 'pull') {
        this.hud.toast(`+${this.giftLabel(kind, n).text}!`, 'gold');
        this.sfx.ding();
      }
      s.gift = { kind: this.nextGiftKind(kind), wait: AD_REWARDS.freeCooldown };
      writeSave(s);
    };
    if (withAd) this.watchAd(kind === 'pull' ? 'medium' : 'small', give);
    else give();
  }

  /** The next gift's kind, by AD_REWARDS.giftWeights, and not the same as the last one. */
  private nextGiftKind(last: GiftKind): GiftKind {
    const kinds = (Object.keys(AD_REWARDS.giftWeights) as GiftKind[]).filter((k) => k !== last);
    const total = kinds.reduce((a, k) => a + AD_REWARDS.giftWeights[k], 0);
    let r = Math.random() * total;
    for (const k of kinds) {
      r -= AD_REWARDS.giftWeights[k];
      if (r <= 0) return k;
    }
    return kinds[0];
  }

  /** A boost, always for an ad. */
  private claimBoost(id: BoostId): void {
    const s = this.save;
    if (!this.boostReady(id)) return;
    this.watchAd('medium', () => {
      if (id === 'height') {
        s.heightFlights = AD_REWARDS.heightFlights;
        this.hud.toast(`{rocket} Jetpack on! Your next ${AD_REWARDS.heightFlights} launches fly ${Math.round(AD_REWARDS.heightBoost * 100)}% higher`, 'gold');
      } else {
        s.boosts[id] = Math.min(AD_REWARDS.boostCap, s.boosts[id] + AD_REWARDS.boostSeconds);
        this.hud.toast(`${BOOSTS[id].icon} ${BOOSTS[id].name} for ${clock(s.boosts[id])}!`, 'gold');
      }
      this.sfx.ding();
      // Taken: a different boost comes up in its place.
      this.lastBoost = id;
      s.boostOffers = s.boostOffers.filter((o) => o !== id);
      this.refreshOffers();
      this.lastBoost = null;
    });
  }

  /** Free pulls: on the best open machine, each with an extra roll on top, straight to the card reveal. */
  private freePull(count: number): void {
    const s = this.save;
    const tier = this.bestMachine();
    const got: Owned[] = [];
    for (let i = 0; i < count; i++) {
      s.gems += tier.cost;
      const one = pull(s, tier, this.luck() + 1);
      if (!one) {
        s.gems -= tier.cost;
        break;
      }
      got.push(one);
    }
    if (!got.length) return;
    const isNew = got.map((o) => this.addToBook(o.name));
    this.autoDisplay();
    writeSave(s);
    this.sfx.capsule();
    if (got.some((o) => o.rarity >= 4)) platform.happytime();
    this.hud.revealCards(
      this.revealItems(got, isNew),
      got.length > 1 ? 'Your free pulls! Tap the cards' : 'Your free pull! Tap the card',
      (item) => this.onCardFlip(item),
      () => {},
      () => this.sfx.suspense(),
      false,
    );
  }

  // ---------------------------------------------------------------- the jetpack

  /** The jetpack floating on this flight's way up, if one spawned. */
  private jetPickup: { group: THREE.Group; pack: JetpackRig; x: number; y: number } | null = null;
  /** The jetpack on the player's back: worn while the Jetpack boost has launches left, and on a jetpack flight. */
  private jetWorn: JetpackRig | null = null;
  /** This flight is jetpack-powered (the boost fired at launch, or one was grabbed in the sky): the flames burn. */
  private jetFlight = false;

  /** Now and then (never in the tutorial) a jetpack floats somewhere along the way up. */
  private maybeSpawnJetpack(apex: number, floor: number, width: number): void {
    if (this.jetFlight || this.save.flightNo < JETPACK.fromFlight || Math.random() >= JETPACK.chance) return;
    const low = Math.max(floor, 24);
    if (apex - low < 30) return;
    const y = lerp(low, apex, rand(JETPACK.at[0], JETPACK.at[1]));
    const x = rand(-width * 0.7, width * 0.7);
    const p = makeJetpackPickup();
    p.group.position.set(x, y, 0);
    this.scene.add(p.group);
    this.jetPickup = { ...p, x, y };
  }

  /**
   * Flying into the jetpack: it straps on and fires, and the climb goes on JETPACK.boost of a normal launch higher
   * (held under the zone's ceiling), with a fresh trail of gems up the extra stretch. At the ceiling already, it
   * pays a bag of gems instead.
   */
  private grabJetpack(): void {
    const p = this.jetPickup;
    if (!p) return;
    this.scene.remove(p.group);
    this.jetPickup = null;
    const at = this.tmp.set(p.x, p.y, 0);
    this.fx.burst(at, { count: 40, color: 0xffd23f, speed: 11, life: 0.8, size: 0.6, up: 4 });
    this.sfx.boom(0.5);
    this.sfx.sparkle();
    this.shake = Math.max(this.shake, 0.5);
    this.slowmo = Math.max(this.slowmo, 0.3);
    const apexNow = this.py + (this.vy * this.vy) / (2 * this.gUp);
    const target = Math.min(apexNow + flightApex(this.save, 0) * JETPACK.boost, flightCeiling(this.save));
    if (target < apexNow + 5) {
      const gems = Math.round(ZONES[Math.min(zoneIndexAt(this.py), MAX_ZONE)].gems * JETPACK.ceilingGems);
      this.runGems += gems;
      this.floatAt(at.setY(p.y + 1.5), `+${gems}`, 'gem');
      this.hud.toast(`JETPACK! +${gems} gems`, 'gold big');
      return;
    }
    this.vy = Math.sqrt(2 * this.gUp * (target - this.py));
    this.jetFlight = true;
    this.hud.toast(`{rocket} JETPACK! +${Math.round(target - apexNow)} m`, 'gold big');
    // Gems up the new stretch, so the extra climb pays too.
    const width = FLIGHT.spawnHalfWidth * (this.lane / FLIGHT.lane);
    for (let y = apexNow + FLIGHT.pickupMinGap; y < target - 3; y += FLIGHT.pickupMinGap * rand(1.2, 1.8)) {
      this.addGem(rand(-width, width), y, Math.random() < GEMS.bigChance * 1.5);
    }
  }

  /**
   * The floating jetpack turns and bobs. The worn one is on while the boost has launches left or on a jetpack
   * flight; its flames roar while climbing and go out at the top.
   */
  private updateJetpack(dt: number): void {
    const p = this.jetPickup;
    if (p) {
      p.pack.group.rotation.y += dt * 1.4;
      p.group.position.y = p.y + Math.sin(this.time * 2.4) * 0.3;
    }
    const wear = this.save.heightFlights > 0 || this.jetFlight;
    if (wear && !this.jetWorn) {
      const worn = makeJetpack();
      worn.group.position.set(0, 0.05, 0.42);
      worn.group.scale.setScalar(0.85);
      this.player.body.add(worn.group);
      this.jetWorn = worn;
    } else if (!wear && this.jetWorn) {
      this.jetWorn.group.removeFromParent();
      this.jetWorn = null;
    }
    const w = this.jetWorn;
    if (!w) return;
    const firing = this.state === 'ascent' && this.jetFlight;
    for (const f of w.flames) {
      f.visible = firing;
      if (firing) f.scale.set(1, 0.8 + Math.random() * 0.7, 1);
    }
    if (firing && Math.random() < 0.6) {
      this.fx.burst(this.tmp.set(this.px, this.py + 0.3, 0.3), { count: 2, color: 0xff9a2f, speed: 2, life: 0.35, size: 0.45 });
    }
  }

  /** The run is over: the sky jetpack goes; the worn one stays only while the boost has launches left. */
  private dropJetpack(): void {
    if (this.jetPickup) this.scene.remove(this.jetPickup.group);
    this.jetPickup = null;
    this.jetFlight = false;
  }

  // ---------------------------------------------------------------- boosters on the ground

  /** Boosters standing around town, one for each boost on offer: walk into one and it offers its boost for an ad. */
  private boosters: { id: BoostId; rig: BoosterRig; x: number; z: number; offered: boolean }[] = [];
  private boosterWait: number = BOOSTERS.first;

  private updateBoosters(dt: number, blocked: boolean): void {
    // Each booster's object floats and turns over its ring.
    for (const b of this.boosters) {
      b.rig.bubble.position.y = 2 + Math.sin(this.time * 2 + b.x) * 0.15;
      b.rig.bubble.rotation.y += dt * 1.6;
    }
    // Only the boosts on offer stand in town.
    for (const b of [...this.boosters]) if (!this.save.boostOffers.includes(b.id)) this.removeBooster(b);
    const ads = platform.rewardedAvailable;
    for (const b of this.boosters) b.rig.group.visible = ads;
    if (!this.adsUnlocked() || !ads) return;
    const missing = this.save.boostOffers.filter((id) => !this.boosters.some((b) => b.id === id));
    if (missing.length) {
      this.boosterWait -= dt;
      if (this.boosterWait <= 0) {
        this.boosterWait = rand(BOOSTERS.respawn[0], BOOSTERS.respawn[1]);
        this.spawnBooster(missing[0]);
      }
    }
    if (this.state !== 'home' || blocked || this.adBusy) return;
    for (const b of this.boosters) {
      const d = Math.hypot(b.x - this.px, b.z - this.pz);
      if (d > BOOSTERS.radius + 1.5) b.offered = false;
      else if (d < BOOSTERS.radius && !b.offered && this.level === 0) {
        b.offered = true;
        this.offerBooster(b);
        return;
      }
    }
  }

  private spawnBooster(id: BoostId): void {
    const spots = BOOSTER_SPOTS.filter(([x, z]) => Math.hypot(x - this.px, z - this.pz) > 6 && !this.boosters.some((b) => Math.hypot(b.x - x, b.z - z) < 4));
    if (!spots.length) return;
    const [x, z] = spots[Math.floor(Math.random() * spots.length)];
    const rig = makeBooster(id, BOOSTS[id].color);
    rig.group.position.set(x, 0, z);
    this.scene.add(rig.group);
    this.boosters.push({ id, rig, x, z, offered: false });
  }

  private removeBooster(b: (typeof this.boosters)[number]): void {
    this.scene.remove(b.rig.group);
    this.boosters.splice(this.boosters.indexOf(b), 1);
  }

  /** Stepping into a booster: what it gives, and a choice (an ad only ever plays on the player's tap). */
  private offerBooster(b: (typeof this.boosters)[number]): void {
    const def = BOOSTS[b.id];
    const p = document.createElement('p');
    p.textContent = b.id === 'height' ? `${def.detail}.` : `${def.detail}, for ${Math.round(AD_REWARDS.boostSeconds / 60)} minutes.`;
    const q = document.createElement('p');
    q.className = 'rewards-note';
    q.textContent = 'Watch a short ad to get it.';
    this.input.reset();
    this.hud.showModal(`${def.icon} ${def.name}`, [p, q], [
      // The plain choice first and the ad button no bigger, with the {video} icon and not green (Poki's rules).
      { label: 'Not now' },
      { label: '{video} Watch ad', ad: true, action: () => this.claimBoost(b.id) },
    ]);
  }

  /** The bullseye's pay: ×1.5, or ×3 during Bullseye Bonanza. */
  private bullseyeBonus(): number {
    return this.eventOn('bullseyeBonanza') ? 3 : CHUTE.bullseyeBonus;
  }

  /**
   * The timed-event clock: announced 45 s ahead (a toast and a chime), started with a big banner and a
   * fanfare (held back until the player is out of the air), ended with a toast. The pill under the wallet counts down throughout, and the server's players
   * talk about it.
   */
  private updateEvents(realDt: number): void {
    const ev = this.events;
    const what = ev.tick(realDt, this.save.flightNo >= EVENT_TIMING.fromFlight && !this.menu);
    const phase = ev.phase;
    if (what === 'soon' && phase.kind === 'soon') {
      this.hud.toast(`${phase.event.icon} ${phase.event.name} starts in ${Math.ceil(phase.left)} s!`, 'gold');
      this.hud.feed('Event', `${phase.event.name} starts soon: ${phase.event.description.toLowerCase()}`, 'news', phase.event.color);
      this.sfx.unlockChime();
    } else if (what === 'start' && phase.kind === 'live') {
      // The big banner waits while the player is in the air (it would cover the flight); it shows once they're
      // back on the ground, if the event is still on.
      this.eventBannerDue = true;
    } else if (what === 'end') {
      this.eventBannerDue = false;
      this.hud.toast('The event is over. Another one soon!', 'small');
    }
    const flying = this.state === 'ascent' || this.state === 'fall' || this.state === 'charging';
    if (this.eventBannerDue && !flying && phase.kind === 'live') {
      this.eventBannerDue = false;
      const mins = phase.event.length / 60;
      this.hud.grandBanner(`${phase.event.name.toUpperCase()}!`, `${phase.event.description} for ${mins % 1 ? mins.toFixed(1) : mins} minutes`);
      this.sfx.fanfare(4);
    }
    this.hud.setEvent(phase);
  }

  /** An event started during a flight: its big banner shows after landing. */
  private eventBannerDue = false;

  /** Plays an emote: at the base, standing still. Its icon pops over your head and people nearby may join in. */
  private playEmote(e: Emote): void {
    if (this.state !== 'home') return;
    this.emote = { e, t: 0 };
    this.walkVel.set(0, 0);
    this.pops.spawn(this.player.group, e.art, new THREE.Vector3(0, 3.3, 0), { size: 0.9, life: Math.min(2.2, e.length) });
    this.sfx.pop(2);
    this.server.localEmote(e.id, this.px, this.pz);
  }

  /**
   * Arm and leg poses for each state, eased so they blend: a walk cycle, Superman arms on the way up,
   * a flailing spread-eagle skydive with a wobble, and hanging from the straps under the parachute.
   */
  private animateLimbs(dt: number, atBase: boolean): void {
    const { arms, legs, body } = this.player;
    const t = this.time;
    const moving = atBase && (this.walking || this.stepping);
    // Stride speed follows ground speed, so easing in and out looks like stepping, not sliding.
    const pace = this.walking ? 1 : Math.min(1, this.walkVel.length() / WALK_SPEED);
    if (moving) {
      // A soft footstep each time a foot comes down (twice per stride).
      const before = Math.floor(this.walkPhase / Math.PI);
      this.walkPhase += dt * 11 * Math.max(0.4, pace);
      if (Math.floor(this.walkPhase / Math.PI) !== before && this.py < 1) this.sfx.step();
    }
    const freefall = this.state === 'fall' && this.chute === 'closed';
    let armOut = 0.25 + Math.sin(t * 2) * 0.04;
    let armSwing = 0;
    let legSwing = 0;
    let legSpread = 0;
    let flail = 0;
    let wobble = 0;
    let tuck = 0;
    if (atBase && this.jumpY > 0.05) {
      // Mid-jump: arms flung up and out, knees tucked.
      armOut = 1.5;
      tuck = 0.7;
    } else if (moving) {
      armOut = 0.15;
      armSwing = Math.sin(this.walkPhase) * 0.7;
      legSwing = Math.sin(this.walkPhase) * 0.8;
    } else if (this.state === 'ascent') {
      armOut = 2.9;
      legSwing = 0.15;
    } else if (freefall) {
      armOut = 1.7;
      flail = 0.35;
      legSpread = 0.35;
      wobble = Math.sin(t * 3.3) * 0.3;
    } else if (this.state === 'fall') {
      armOut = 2.75;
      legSwing = Math.sin(t * 2) * 0.25;
    } else if (this.dive >= 0) {
      if (this.dive < 0.2) {
        // Winding up: arms swung back.
        armOut = 0.5;
        armSwing = -1.1;
      } else {
        // Arms out front like a diver; legs kick once stuck in the muzzle.
        armOut = 2.9;
        if (this.dive > 0.62) {
          flail = 0.0001;
          legSpread = 0.25;
        }
      }
    } else if (this.state === 'charging') {
      armOut = 0.05;
    } else if (this.state === 'landed' && this.chute !== 'open') {
      armOut = 1.5;
      legSpread = 0.4;
    }
    const k = damp(14, dt);
    arms.forEach((arm, i) => {
      const side = i === 0 ? -1 : 1;
      const flap = flail * Math.sin(t * 14 + i * Math.PI);
      arm.rotation.z = lerp(arm.rotation.z, side * (armOut + flap), k);
      // Arms swing opposite the leg on the same side.
      arm.rotation.x = lerp(arm.rotation.x, -side * armSwing, k);
    });
    legs.forEach((leg, i) => {
      const side = i === 0 ? -1 : 1;
      const kick = this.dive > 0.62 ? Math.sin(t * 38 + i * Math.PI) * 0.9 : flail ? Math.sin(t * 11 + i * Math.PI) * 0.6 : 0;
      leg.rotation.x = lerp(leg.rotation.x, side * legSwing + kick - tuck, k);
      leg.rotation.z = lerp(leg.rotation.z, side * legSpread, k);
    });
    body.rotation.y = lerp(body.rotation.y, wobble, damp(6, dt));
    // An emote plays over all that while you stand still at the base; moving, jumping or leaving ends it.
    if (this.emote) {
      this.emote.t += dt;
      const still = atBase && this.state === 'home' && !moving && this.jumpY === 0;
      if (!still || !applyEmote(this.player, this.emote.e, this.emote.t, k)) {
        this.emote = null;
        body.position.y = 0.9;
      }
    }
  }

  /**
   * The dive into the cannon, in four beats: a crouch (anticipation), a leap in an arc turning head first
   * (stretched along the motion), stuck in the muzzle with legs kicking, and a slurp as the cannon swallows them.
   */
  private poseDive(body: THREE.Group): void {
    const t = this.dive;
    const g = this.player.group;
    const from = this.diveFrom;
    let x = from.x;
    let y = from.y + 0.9;
    let z = from.z;
    let pitch = 0;
    let sx = 1;
    let sy = 1;
    if (t < 0.2) {
      const a = easeInOut(t / 0.2);
      sy = 1 - 0.3 * a;
      sx = 1 + 0.18 * a;
      y -= 0.25 * a;
      pitch = -0.3 * a;
    } else if (t < 0.62) {
      // A quadratic arc from the foot, up over the muzzle, and down into it.
      const u = (t - 0.2) / 0.42;
      const p0 = [from.x, y, from.z];
      const p1 = [from.x * 0.6, 8.4, from.z * 0.6];
      const p2 = [0, 4.8, 0];
      const b0 = (1 - u) * (1 - u);
      const b1 = 2 * u * (1 - u);
      const b2 = u * u;
      x = b0 * p0[0] + b1 * p1[0] + b2 * p2[0];
      y = b0 * p0[1] + b1 * p1[1] + b2 * p2[1];
      z = b0 * p0[2] + b1 * p1[2] + b2 * p2[2];
      pitch = -Math.PI * easeInOut(u);
      const s = Math.sin(u * Math.PI);
      sy = 1 + 0.28 * s;
      sx = 1 - 0.14 * s;
    } else if (t < 0.82) {
      // Stuck: legs in the air, wiggling, sinking slowly.
      const u = (t - 0.62) / 0.2;
      x = Math.sin(this.time * 30) * 0.06;
      y = 4.8 - u * 0.35;
      z = 0;
      pitch = -Math.PI + Math.sin(this.time * 26) * 0.12;
      sy = 1 - Math.sin(u * Math.PI) * 0.08;
    } else {
      // Slurped in: a stretch as they're pulled down out of sight.
      const u = Math.min(1, (t - 0.82) / 0.13);
      x = 0;
      y = 4.45 - u * u * 3.1;
      z = 0;
      pitch = -Math.PI;
      sy = 1 + 0.35 * u;
      sx = 1 - 0.25 * u;
    }
    this.px = x;
    this.pz = z;
    this.py = y - 0.9;
    g.position.set(x, y - 0.9, z);
    g.rotation.y = this.facing;
    body.position.y = 0.9;
    body.rotation.set(pitch, 0, 0);
    body.scale.set(sx, sy, sx);
  }

  /**
   * The shield bubble round the player in flight while shields are left: faint and shimmering, a ring per
   * shield orbiting it. A block makes it flare up and wobble (and the last one pops it).
   */
  private updateShield(dt: number, inFlight: boolean): void {
    const bubble = this.shieldBubble;
    this.shieldFlash = Math.max(0, this.shieldFlash - dt * 2.5);
    const on = inFlight && (this.shields > 0 || this.shieldFlash > 0);
    bubble.visible = on;
    this.hud.setShields(inFlight || this.state === 'aim' || this.state === 'charging' ? (this.state === 'aim' || this.state === 'charging' ? this.save.shield : this.shields) : null);
    if (!on) return;
    const f = this.shieldFlash;
    const shell = bubble.children[0] as THREE.Mesh;
    const mat = shell.material as THREE.MeshBasicMaterial;
    mat.opacity = this.shields > 0 ? 0.16 + Math.sin(this.time * 4) * 0.04 + f * 0.5 : f * 0.6;
    const wobble = 1 + Math.sin(f * Math.PI * 4) * 0.12 * f + (this.shields > 0 ? 0 : (1 - f) * 0.5);
    bubble.scale.set(wobble, 1 / Math.sqrt(wobble), wobble);
    // One orbiting ring per shield left.
    bubble.children.slice(1).forEach((ring, i) => {
      ring.visible = i < this.shields;
      ring.rotation.set(this.time * (1.2 + i * 0.3), i * 1.1, this.time * 0.7 + i);
    });
  }

  /** The helmet is on in the cannon and in flight; boarding drops it onto the player's head with a bounce. */
  private updateHelmet(realDt: number): void {
    const { helmet, cap, spinner } = this.player;
    if (spinner) spinner.rotation.y = this.time * 12;
    const on = this.state === 'aim' || this.state === 'charging' || this.state === 'ascent' || this.state === 'fall' || this.state === 'landed' || this.state === 'reveal';
    helmet.visible = on;
    cap.visible = !on;
    if (!on) return;
    this.helmetDrop = Math.max(0, this.helmetDrop - realDt);
    const p = 1 - this.helmetDrop / 0.7;
    helmet.position.y = 0.8 + (1 - bounceOut(clamp(p, 0, 1))) * 1.8;
    if (!this.clonked && p > 0.37) {
      this.clonked = true;
      this.sfx.clonk();
    }
  }

  /**
   * The cannon: swung by the aim, squashed while charging, kicking down and springing back when it fires (or
   * fires someone else), and bulging as it swallows a diver.
   */
  private animateCannon(realDt: number, squash: number, tilt: number): void {
    const barrel = this.env.barrel;
    this.recoil = Math.max(0, this.recoil - realDt * 1.8);
    this.gulp = Math.max(0, this.gulp - realDt * 2.2);
    const r = this.recoil;
    // Fired: a sharp stretch up, then a wobble back to rest.
    const kick = r > 0 ? Math.sin((1 - r) * Math.PI * 3) * r * 0.22 : 0;
    const bulge = this.gulp > 0 ? Math.sin((1 - this.gulp) * Math.PI * 2.5) * this.gulp * 0.16 : 0;
    barrel.scale.set(1 + squash * 0.08 - kick * 0.4 + bulge, 1 - squash * 0.12 + kick - bulge * 0.6, 1 + squash * 0.08 - kick * 0.4 + bulge);
    barrel.position.y = BARREL_Y - r * r * 0.35;
    barrel.rotation.z = tilt;
  }

  /**
   * Each state wants the camera at some position and looking at some point. The camera eases toward
   * them as offsets from the player rather than as absolute positions, so a fast flight doesn't lag.
   */
  /**
   * How far along the ground from (x, z) towards (x + dx, z + dz) a box (grown by `pad`) starts, from 0 to 1;
   * 1 when the way is clear or the start is already inside it.
   */
  private entryAlong(x: number, z: number, dx: number, dz: number, box: THREE.Box3, pad: number): number {
    const x0 = box.min.x - pad;
    const x1 = box.max.x + pad;
    const z0 = box.min.z - pad;
    const z1 = box.max.z + pad;
    if (x > x0 && x < x1 && z > z0 && z < z1) return 1;
    let tMin = 0;
    let tMax = 1;
    for (const [p, d, lo, hi] of [
      [x, dx, x0, x1],
      [z, dz, z0, z1],
    ] as const) {
      if (Math.abs(d) < 1e-6) {
        if (p < lo || p > hi) return 1;
        continue;
      }
      let a = (lo - p) / d;
      let b = (hi - p) / d;
      if (a > b) [a, b] = [b, a];
      tMin = Math.max(tMin, a);
      tMax = Math.min(tMax, b);
      if (tMin > tMax) return 1;
    }
    return tMin;
  }

  private updateCamera(realDt: number): void {
    // 0 in landscape, up to 1 on a tall phone screen.
    const portrait = clamp((1 - this.camera.aspect) * 2, 0, 1);
    const speed = Math.abs(this.vy);
    const pos = this.wantPos;
    const look = this.wantLook;
    let rate = 4;

    switch (this.state) {
      case 'aim':
      case 'charging': {
        // Behind the cannon, looking up the barrel, leaning a little the way it's swung.
        const lean = this.aimShown * AIM_TILT;
        pos.set(lean * 3, MUZZLE_Y - 0.8, 8.5 + portrait * 4);
        look.set(Math.sin(lean) * 8, MUZZLE_Y + 3.8, -1.5);
        break;
      }
      case 'ascent':
      case 'fall': {
        const follow = lerp(0.6, 0.92, portrait);
        if (this.state === 'fall' && this.chute !== 'closed') {
          // Level with the player so the canopy stays in view.
          pos.set(this.px * follow, this.py + 1.5, this.pz + 15 * (1 + portrait * 0.25));
          look.set(this.px * follow * 1.2, this.py + 2.2, this.pz);
        } else {
          // Below the player looking up while rising, above looking down while falling.
          const f = clamp(0.5 - this.vy / 20, 0, 1);
          const dist = (12 + Math.min(18, speed * 0.1)) * (1 + portrait * 0.25);
          const height = lerp(-5 - Math.min(6, speed * 0.05), 6 + Math.min(6, speed * 0.04), f);
          pos.set(this.px * follow, this.py + height, this.pz + dist);
          // A look upward at the apex, toward what's above.
          const apexPan = this.state === 'fall' && this.slowmo > 0 && this.vy > -6 ? (this.goal.visible ? 14 : 8) : 0;
          // Falling, the big PARACHUTE button fills the bottom of the screen: the look up at the apex is gentler
          // and the camera aims a little lower, so the player stays above the button.
          const clearButton = this.state === 'fall' ? lerp(0.5, 1.5, portrait) : 0;
          look.set(this.px * follow * 1.2, this.py + lerp(7, -7, f) + apexPan * 0.35 - clearButton, this.pz);
        }
        rate = this.state === 'ascent' ? 3 : 4;
        break;
      }
      case 'landed':
      case 'reveal':
        pos.set(this.px * 0.6, 4.5, this.pz + 13 * (1 + portrait * 0.5));
        look.set(this.px, 1, this.pz);
        break;
      case 'home':
      case 'boarding': {
        if (this.dive >= 0) {
          // A three-quarter view of the cannon, to watch the dive.
          pos.set(4.5, 3.4, 9.5 + portrait * 4);
          look.set(0, 3.2, 0);
          rate = 5;
          break;
        }
        // Third person: behind and above the player, swinging round behind them as they walk forward.
        const moving = this.walking || this.stepping;
        // The camera eases round behind the way the player walks, so there's less dragging to do. Not while
        // they back up toward it (it would spin round), and not for a moment after they turn it by hand.
        if (moving) {
          const off = Math.abs(Math.atan2(Math.sin(this.facing - this.camYaw), Math.cos(this.facing - this.camYaw)));
          const handsOff = this.time - this.lastOrbitAt > 1.2;
          if (this.followCam) this.camYaw = lerpAngle(this.camYaw, this.facing, damp(1.5, realDt));
          else if (handsOff && off < 2.3) {
            const pace = Math.min(1, this.walkVel.length() / WALK_SPEED);
            this.camYaw = lerpAngle(this.camYaw, this.facing, damp(0.55 * pace, realDt));
          }
        }
        // The camera orbits a point at head height. Tilting up drops it low and pulls it in close behind the
        // player, turning the view skyward with their head still at the bottom of the screen; tilting down
        // raises it.
        const close = clamp((this.camPitch - 0.35) / (PITCH_MAX - 0.35), 0, 1);
        const dist = lerp(7.8, 2.6, close * close * (3 - 2 * close)) * (1 + portrait * 0.4);
        const sin = Math.sin(this.camYaw);
        const cos = Math.cos(this.camYaw);
        const elevation = 0.27 - this.camPitch * 0.62;
        const view = -0.21 + this.camPitch;
        const pivotY = this.py + 1.5;
        const across = Math.cos(elevation) * dist;
        pos.set(this.px + sin * across, Math.max(this.floorHere() + 0.45, pivotY + Math.sin(elevation) * dist), this.pz + cos * across);
        // Never inside a machine, the cauldron, the shop or a pedestal: come in toward the player until clear.
        for (let i = 0; i < 8; i++) {
          const [bx, bz] = bumpSolids(pos.x, pos.z, 0.8);
          if (Math.abs(bx - pos.x) < 1e-3 && Math.abs(bz - pos.z) < 1e-3) break;
          pos.x = lerp(pos.x, this.px, 0.2);
          pos.z = lerp(pos.z, this.pz, 0.2);
        }
        // Nor among another base's deck pillars and stairs (or your own, seen from outside): it stops in front.
        for (const box of [this.base.decks(), ...this.remote.deckBoxes()]) {
          if (!box || pos.y > box.max.y + 2) continue;
          const dx = pos.x - this.px;
          const dz = pos.z - this.pz;
          const t = this.entryAlong(this.px, this.pz, dx, dz, box, 0.8);
          if (t < 1) {
            pos.x = this.px + dx * Math.max(0.15, t);
            pos.z = this.pz + dz * Math.max(0.15, t);
          }
        }
        look.set(pos.x - sin * Math.cos(view) * 10, pos.y + Math.sin(view) * 10, pos.z - cos * Math.cos(view) * 10);
        rate = 6;
        break;
      }
    }

    const player = this.player3.set(this.px, this.py, this.pz);
    // Never let a bad frame leave the camera stuck on NaN.
    if (!Number.isFinite(this.camOff.lengthSq()) || !Number.isFinite(this.camLook.lengthSq())) {
      this.camOff.set(0, 3, 8);
      this.camLook.set(0, 1, 0);
    }
    if (!Number.isFinite(this.camera.fov)) this.camera.fov = 60;
    // In flight and on landing the camera sits well behind the player, which near the base can be inside the
    // showcase, looking out from under a deck. Approaching the top deck, its target comes in closer instead,
    // stopping in front of the building (same direction, nothing in the way); the usual easing smooths it.
    // (Aiming too: on a tall phone screen the cannon camera sits far enough back to be under the front stairs.)
    if (['aim', 'charging', 'ascent', 'fall', 'landed', 'reveal'].includes(this.state)) {
      const box = this.base.decks();
      if (box && pos.y < box.max.y + 6) {
        const dx = pos.x - player.x;
        const dz = pos.z - player.z;
        const t = this.entryAlong(player.x, player.z, dx, dz, box, 1.2);
        if (t < 1) {
          const keep = Math.max(0.3, t);
          pos.x = player.x + dx * keep;
          pos.z = player.z + dz * keep;
        }
      }
    }
    const k = this.camSnap ? 1 : damp(rate, realDt);
    this.camSnap = false;
    this.camOff.lerp(pos.sub(player), k);
    this.camLook.lerp(look.sub(player), k);
    const jitter = () => (Math.random() - 0.5) * this.shake;
    this.camera.position.set(
      player.x + this.camOff.x + jitter(),
      player.y + this.camOff.y + jitter(),
      player.z + this.camOff.z,
    );
    this.camera.lookAt(player.x + this.camLook.x, player.y + this.camLook.y, player.z + this.camLook.z);

    let fov = 60 + Math.min(18, speed * 0.12);
    if (this.state === 'charging') fov = 56 - this.charge * 4;
    if (this.state === 'home' || this.state === 'boarding') fov = 58;
    fov += portrait * 6;
    this.camera.fov = lerp(this.camera.fov, fov, damp(4, realDt));
    this.camera.updateProjectionMatrix();
  }
}
