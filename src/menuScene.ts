// The landing menu's own stage, drawn instead of the town while the menu is up: a little island floating in the
// sky above a sea of clouds. The player stands on its launch pad pointing up at the sky, the cannon behind them,
// their two best brainrots beside them, gems glinting round the muzzle and far islands drifting in the haze. A
// fixed camera frames it into the room the menu leaves (right of the buttons, or between title and buttons on a
// tall phone), so the title screen never looks like a game already under way.
import * as THREE from 'three';
import { makeCharacter, type CharacterRig } from './characters';
import { RARITIES, ZONES } from './config';
import { makeCloud, makeGem, makePlayer, type GemRig, type Outfit, type PlayerRig } from './world';

const lambert = (color: number, extra: THREE.MeshLambertMaterialParameters = {}) => new THREE.MeshLambertMaterial({ color, ...extra });

/** A vertical sky gradient: deep blue overhead, pale haze at the horizon, warm light below it. */
function skyTexture(): THREE.Texture {
  const canvas = document.createElement('canvas');
  canvas.width = 4;
  canvas.height = 512;
  const g = canvas.getContext('2d')!;
  const grad = g.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0, '#1d63d8');
  grad.addColorStop(0.38, '#3fa6f5');
  grad.addColorStop(0.62, '#a9e1ff');
  grad.addColorStop(0.75, '#fff3d6');
  grad.addColorStop(1, '#ffd9a8');
  g.fillStyle = grad;
  g.fillRect(0, 0, 4, 512);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** A floating island: a grass cap with a darker lip, over a jagged rock cone. */
function makeIsland(radius: number): THREE.Group {
  const island = new THREE.Group();
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius * 1.04, radius * 0.12, 40), lambert(0x62cf58));
  cap.position.y = -radius * 0.06;
  const lip = new THREE.Mesh(new THREE.CylinderGeometry(radius * 1.04, radius * 0.98, radius * 0.1, 40), lambert(0x3fa848));
  lip.position.y = -radius * 0.17;
  const under = new THREE.Mesh(new THREE.ConeGeometry(radius * 0.98, radius * 1.15, 9), lambert(0xb98a5c, { flatShading: true }));
  under.rotation.x = Math.PI;
  under.position.y = -radius * 0.22 - radius * 0.575;
  const chunk = new THREE.Mesh(new THREE.ConeGeometry(radius * 0.42, radius * 0.7, 7), lambert(0x9c6f48, { flatShading: true }));
  chunk.rotation.x = Math.PI;
  chunk.position.set(radius * 0.35, -radius * 1.0, radius * 0.2);
  island.add(cap, lip, under, chunk);
  island.traverse((o) => {
    if (o instanceof THREE.Mesh) o.castShadow = o.receiveShadow = true;
  });
  return island;
}

function makeTree(scale: number): THREE.Group {
  const tree = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.17, 0.9, 8), lambert(0x8a5a35));
  trunk.position.y = 0.45;
  const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(0.8, 1), lambert(0x3fae4f, { flatShading: true }));
  crown.position.y = 1.35;
  const top = new THREE.Mesh(new THREE.IcosahedronGeometry(0.5, 1), lambert(0x5ccb5a, { flatShading: true }));
  top.position.set(0.15, 1.85, 0.1);
  tree.add(trunk, crown, top);
  tree.scale.setScalar(scale);
  tree.traverse((o) => (o.castShadow = true));
  return tree;
}

export class MenuScene {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(36, 1, 0.1, 400);
  private player: PlayerRig;
  private outfitKey = '';
  private pets: CharacterRig[] = [];
  private gems: { rig: GemRig; angle: number; radius: number; y: number; speed: number }[] = [];
  private clouds: { group: THREE.Group; speed: number; span: number }[] = [];
  private far: THREE.Group[] = [];
  private muzzle = new THREE.Vector3(2.35, 2.7, -2.5);
  private t = 0;

  /** `cannon` is the town's cannon, copied; `best` are the brainrots shown beside the player (rarest first). */
  constructor(cannon: THREE.Group, outfit: Outfit, best: { name: string; rarity: number }[]) {
    const s = this.scene;
    s.background = skyTexture();
    s.fog = new THREE.Fog(0xcfeeff, 34, 110);

    // Light: a warm key from the front left (with shadows), a cool rim from behind to lift the figures off the sky.
    s.add(new THREE.HemisphereLight(0xdcefff, 0x8a7a5a, 1.0));
    const key = new THREE.DirectionalLight(0xfff0d2, 1.9);
    key.position.set(-6, 10, 8);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.bias = -0.0005;
    Object.assign(key.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 1, far: 40 });
    const rim = new THREE.DirectionalLight(0xb9e2ff, 1.1);
    rim.position.set(7, 6, -9);
    s.add(key, rim);

    // The island and its launch pad.
    s.add(makeIsland(5.2));
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(1.35, 1.45, 0.14, 40), lambert(0xf1e4c4));
    pad.position.set(-0.1, 0.07, 0.7);
    pad.receiveShadow = true;
    const padRing = new THREE.Mesh(new THREE.TorusGeometry(1.36, 0.07, 8, 48), lambert(0xffc21a, { emissive: 0x6a4a00, emissiveIntensity: 0.4 }));
    padRing.rotation.x = Math.PI / 2;
    padRing.position.set(-0.1, 0.15, 0.7);
    s.add(pad, padRing);
    const treeL = makeTree(1.15);
    treeL.position.set(-3.7, 0, -2.4);
    const treeR = makeTree(0.9);
    treeR.position.set(4.3, 0, -1.4);
    s.add(treeL, treeR);
    // A few bushes, so the grass isn't one flat field.
    const bushGeo = new THREE.IcosahedronGeometry(0.45, 1);
    const bushMat = lambert(0x4cbf52, { flatShading: true });
    for (const [x, z, k] of [
      [-4.3, 1.2, 1],
      [-1.2, -3.9, 1.2],
      [0.9, 3.9, 0.8],
      [4.4, 2.2, 0.9],
    ] as const) {
      const bush = new THREE.Mesh(bushGeo, bushMat);
      bush.scale.set(k * 1.3, k, k * 1.3);
      bush.position.set(x, 0.25 * k, z);
      bush.castShadow = true;
      s.add(bush);
    }

    // The cannon behind the player on the right, aimed at the sky.
    const gun = cannon.clone(true);
    gun.scale.setScalar(0.72);
    gun.position.set(2.2, 0, -2.0);
    gun.rotation.y = -0.55;
    gun.traverse((o) => (o.castShadow = true));
    s.add(gun);

    // The player on the pad, turned a little toward the menu, one arm up at the sky.
    this.player = makePlayer(outfit);
    this.player.helmet.visible = false;
    this.player.cap.visible = true;
    this.player.group.position.set(-0.1, 0.14, 0.7);
    this.player.group.rotation.y = Math.PI + 0.28;
    this.player.group.scale.setScalar(1.3);
    this.player.group.traverse((o) => (o.castShadow = true));
    s.add(this.player.group);
    this.outfitKey = JSON.stringify(outfit);

    // Their best brainrots: one at the player's side, one on the island's front edge.
    const spots: [number, number, number][] = [
      [-2.35, 0.3, 0.55],
      [3.05, 1.7, -0.6],
    ];
    best.slice(0, spots.length).forEach((b, i) => {
      const [x, z, turn] = spots[i];
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.8, 0.3, 32), lambert(0xfdf7ea));
      base.position.set(x, 0.15, z);
      base.castShadow = base.receiveShadow = true;
      const color = RARITIES[b.rarity].color;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.74, 0.07, 8, 40), lambert(color, { emissive: color, emissiveIntensity: 0.45 }));
      ring.rotation.x = Math.PI / 2;
      ring.position.set(x, 0.31, z);
      const pet = makeCharacter(b.rarity, b.name);
      pet.cloud.visible = false;
      pet.group.position.set(x, 0.3, z);
      pet.group.rotation.y = turn;
      pet.group.traverse((o) => (o.castShadow = true));
      s.add(base, ring, pet.group);
      this.pets.push(pet);
    });

    // Gems circling above the cannon's muzzle, catching the light.
    const colors = [ZONES[0].gemColor, ZONES[1].gemColor, 0xffd23f, ZONES[2].gemColor, ZONES[0].gemColor];
    colors.forEach((c, i) => {
      const rig = makeGem(c, i === 2);
      rig.group.scale.multiplyScalar(i === 2 ? 0.34 : 0.26);
      s.add(rig.group);
      this.gems.push({ rig, angle: (i / colors.length) * Math.PI * 2, radius: 0.95 + (i % 2) * 0.35, y: 0.5 + i * 0.22, speed: 0.35 + (i % 3) * 0.08 });
    });

    // A sea of clouds below, and a few far islands in the haze.
    for (let i = 0; i < 16; i++) {
      const cloud = makeCloud(3 + Math.random() * 3.5, 6);
      const span = 70;
      cloud.position.set(-span / 2 + (i / 16) * span + Math.random() * 4, -5.5 - Math.random() * 3, -28 + Math.random() * 30);
      s.add(cloud);
      this.clouds.push({ group: cloud, speed: 0.12 + Math.random() * 0.18, span });
    }
    for (const [x, y, z, k] of [
      [-12, 13, -48, 2.4],
      [18, 15, -54, 2.8],
      [2, 19, -70, 2.2],
    ] as const) {
      const cloud = makeCloud(k, 5);
      cloud.position.set(x, y, z);
      s.add(cloud);
      this.clouds.push({ group: cloud, speed: 0.2 + Math.random() * 0.15, span: 90 });
    }
    for (const [x, y, z, r] of [
      [16, 2.5, -30, 2.2],
      [30, 7.5, -48, 2.8],
      [-6, 9, -62, 2.6],
    ] as const) {
      const far = makeIsland(r);
      const tree = makeTree(r * 0.35);
      tree.position.set(r * 0.2, 0, -r * 0.1);
      far.add(tree);
      far.position.set(x, y, z);
      s.add(far);
      this.far.push(far);
    }
  }

  /** Re-dresses the player when the profile changes (the menu's Customize button). */
  setOutfit(outfit: Outfit): void {
    const key = JSON.stringify(outfit);
    if (key === this.outfitKey) return;
    this.outfitKey = key;
    this.player.dress(outfit);
    this.player.helmet.visible = false;
    this.player.cap.visible = true;
    this.player.group.traverse((o) => (o.castShadow = true));
  }

  update(dt: number): void {
    const t = (this.t += dt);
    const { body, arms, legs } = this.player;
    // Ready to launch: a slow breath, one arm raised to the sky (now and then a little wave), the other on the hip.
    body.position.y = 0.9 + Math.sin(t * 2.1) * 0.025;
    body.rotation.z = Math.sin(t * 1.05) * 0.02;
    const wave = Math.max(0, Math.sin(t * 0.7)) ** 3;
    arms[1].rotation.z = 2.75 + Math.sin(t * 8) * 0.18 * wave;
    arms[1].rotation.x = -0.25;
    arms[0].rotation.z = -0.62;
    arms[0].rotation.x = 0.4;
    legs[0].rotation.z = -0.1;
    legs[1].rotation.z = 0.1;
    this.player.spinner?.rotateY(dt * 8);
    for (const pet of this.pets) pet.animate(t);
    for (const g of this.gems) {
      const a = g.angle + t * g.speed;
      g.rig.group.position.set(
        this.muzzle.x + Math.cos(a) * g.radius,
        this.muzzle.y + g.y + Math.sin(t * 1.7 + g.angle) * 0.15,
        this.muzzle.z + Math.sin(a) * g.radius * 0.6,
      );
      g.rig.gem.rotation.y = t * 1.6 + g.angle;
    }
    for (const c of this.clouds) {
      c.group.position.x += c.speed * dt;
      if (c.group.position.x > c.span / 2) c.group.position.x -= c.span;
    }
    this.far.forEach((f, i) => (f.position.y += Math.sin(t * 0.5 + i * 2) * 0.002));
  }

  /**
   * Frames the stage into `room`, the part of the screen the menu leaves free (CSS pixels). The figures fill most
   * of its height, centred in it; the island, the sky and the clouds carry on round them.
   */
  render(renderer: THREE.WebGLRenderer, w: number, h: number, room: { x: number; y: number; w: number; h: number }): void {
    const cam = this.camera;
    const DIST = 12;
    /** The group of figures (player, cannon, pets) with a little air (world units), and its middle. */
    const SUBJECT = 6.7;
    const MID = 0.95;
    const want = Math.max(40, Math.min(room.h * 0.82, room.w * 1.0));
    const fov = 2 * Math.atan((SUBJECT * h) / (2 * DIST * want));
    cam.fov = THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(fov), 14, 70);
    cam.aspect = w / h;
    // A touch above, looking slightly down onto the island.
    cam.position.set(0.5, MID + 2.6, DIST);
    cam.lookAt(0.5, MID, 0);
    cam.setViewOffset(w, h, w / 2 - (room.x + room.w / 2), h / 2 - (room.y + room.h / 2), w, h);
    cam.updateProjectionMatrix();
    renderer.render(this.scene, cam);
  }

  /** Lets go of the stage. Its own geometry is tiny; shared models (characters, gems, the cannon) stay with the game. */
  dispose(): void {
    (this.scene.background as THREE.Texture | null)?.dispose();
    this.scene.clear();
  }
}
