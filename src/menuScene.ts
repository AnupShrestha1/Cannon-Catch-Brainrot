// The landing menu's own little stage, drawn instead of the town while the menu is up: the player's character
// posed on a grassy podium beside the cannon, their best brainrots on pedestals, gems floating and clouds drifting
// in a bright sky. A fixed camera frames it to the right of the menu's buttons (above them on a tall phone), so the
// title screen never looks like a game already under way.
import * as THREE from 'three';
import { makeCharacter, type CharacterRig } from './characters';
import { RARITIES, ZONES } from './config';
import { makeCloud, makeGem, makePlayer, type GemRig, type Outfit, type PlayerRig } from './world';

const lambert = (color: number) => new THREE.MeshLambertMaterial({ color });

/** A vertical sky gradient for the background. */
function skyTexture(): THREE.Texture {
  const canvas = document.createElement('canvas');
  canvas.width = 4;
  canvas.height = 256;
  const g = canvas.getContext('2d')!;
  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#2f8cff');
  grad.addColorStop(0.55, '#5cc2ff');
  grad.addColorStop(1, '#c9efff');
  g.fillStyle = grad;
  g.fillRect(0, 0, 4, 256);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class MenuScene {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(36, 1, 0.1, 300);
  private player: PlayerRig;
  private outfitKey = '';
  private pets: CharacterRig[] = [];
  private gems: { rig: GemRig; base: THREE.Vector3; phase: number }[] = [];
  private clouds: { group: THREE.Group; speed: number }[] = [];
  private t = 0;
  private disposables: { dispose(): void }[] = [];

  /** `cannon` is the town's cannon, copied; `best` are the brainrots shown on the pedestals (rarest first). */
  constructor(cannon: THREE.Group, outfit: Outfit, best: { name: string; rarity: number }[]) {
    const s = this.scene;
    const sky = skyTexture();
    s.background = sky;
    this.disposables.push(sky);

    s.add(new THREE.HemisphereLight(0xe4f3ff, 0x5f8a45, 1.15));
    const sun = new THREE.DirectionalLight(0xfff0d6, 1.8);
    sun.position.set(-6, 10, 8);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 1, far: 40 });
    s.add(sun);

    // The podium: a round grassy island with a sandy rim, and soft hills far behind.
    const grassGeo = new THREE.CylinderGeometry(7, 7.6, 0.8, 56);
    const grass = new THREE.Mesh(grassGeo, lambert(0x66d15a));
    grass.position.y = -0.4;
    grass.receiveShadow = true;
    const rimGeo = new THREE.TorusGeometry(7.05, 0.18, 8, 64);
    const rim = new THREE.Mesh(rimGeo, lambert(0xf2d38c));
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.01;
    s.add(grass, rim);
    const hillGeo = new THREE.SphereGeometry(1, 24, 12);
    this.disposables.push(grassGeo, rimGeo, hillGeo);
    for (const [x, z, r, c] of [
      [-22, -30, 14, 0x4fbf5a],
      [6, -38, 18, 0x5ccb62],
      [30, -32, 15, 0x46b453],
      [-4, -24, 9, 0x6ad66a],
    ] as const) {
      const hill = new THREE.Mesh(hillGeo, lambert(c));
      hill.scale.set(r, r * 0.45, r);
      hill.position.set(x, -r * 0.15, z);
      s.add(hill);
    }
    // A few round trees at the island's back edge.
    const trunkGeo = new THREE.CylinderGeometry(0.12, 0.16, 0.8, 8);
    const crownGeo = new THREE.SphereGeometry(0.75, 14, 10);
    this.disposables.push(trunkGeo, crownGeo);
    for (const [x, z, k] of [
      [-5.2, -3.6, 1.1],
      [4.9, -4.2, 1.3],
      [6.1, -1.8, 0.9],
      [-6.3, -1.2, 0.8],
    ] as const) {
      const tree = new THREE.Group();
      const trunk = new THREE.Mesh(trunkGeo, lambert(0x8a5a35));
      trunk.position.y = 0.4;
      const crown = new THREE.Mesh(crownGeo, lambert(0x3fae4f));
      crown.position.y = 1.25;
      tree.add(trunk, crown);
      tree.scale.setScalar(k);
      tree.position.set(x, 0, z);
      tree.traverse((o) => (o.castShadow = true));
      s.add(tree);
    }

    // The cannon, behind the player on the right, aimed up at the sky.
    const gun = cannon.clone(true);
    gun.scale.setScalar(0.62);
    gun.position.set(2.9, 0, -3.8);
    gun.rotation.y = -0.6;
    gun.traverse((o) => (o.castShadow = true));
    s.add(gun);

    // The player, facing the camera, turned a little toward the menu.
    this.player = makePlayer(outfit);
    this.player.helmet.visible = false;
    this.player.cap.visible = true;
    this.player.group.rotation.y = Math.PI + 0.32;
    this.player.group.scale.setScalar(1.25);
    this.player.group.traverse((o) => (o.castShadow = true));
    s.add(this.player.group);
    this.outfitKey = JSON.stringify(outfit);

    // Their best brainrots on pedestals, either side of the player.
    const padGeo = new THREE.CylinderGeometry(0.75, 0.85, 0.36, 32);
    const ringGeo = new THREE.TorusGeometry(0.78, 0.07, 8, 40);
    this.disposables.push(padGeo, ringGeo);
    const spots: [number, number, number][] = [
      [-1.7, -0.5, 0.5],
      [1.75, 0.7, -0.5],
    ];
    best.slice(0, spots.length).forEach((b, i) => {
      const [x, z, turn] = spots[i];
      const pad = new THREE.Mesh(padGeo, lambert(0xfdf7ea));
      pad.position.set(x, 0.18, z);
      pad.castShadow = pad.receiveShadow = true;
      const ring = new THREE.Mesh(ringGeo, new THREE.MeshLambertMaterial({ color: RARITIES[b.rarity].color, emissive: RARITIES[b.rarity].color, emissiveIntensity: 0.4 }));
      ring.rotation.x = Math.PI / 2;
      ring.position.set(x, 0.37, z);
      const pet = makeCharacter(b.rarity, b.name);
      pet.group.position.set(x, 0.36, z);
      pet.group.rotation.y = turn;
      pet.group.traverse((o) => (o.castShadow = true));
      s.add(pad, ring, pet.group);
      this.pets.push(pet);
    });

    // Gems floating about, and clouds drifting across the sky.
    const colors = [ZONES[0].gemColor, ZONES[1].gemColor, ZONES[2].gemColor, 0xffd23f];
    for (const [x, y, z] of [
      [-3.4, 3.4, -1.5],
      [3.6, 3.9, 0.2],
      [-1.2, 4.4, -2.6],
      [1.6, 2.7, 1.6],
      [-4.6, 2.2, 0.8],
    ] as const) {
      const rig = makeGem(colors[this.gems.length % colors.length], this.gems.length === 1);
      rig.group.scale.multiplyScalar(0.42);
      rig.group.position.set(x, y, z);
      s.add(rig.group);
      this.gems.push({ rig, base: new THREE.Vector3(x, y, z), phase: this.gems.length * 1.3 });
    }
    for (const [x, y, z, k] of [
      [-14, 9, -18, 2.2],
      [10, 11, -22, 2.8],
      [-2, 13, -26, 2.4],
      [20, 7, -16, 1.8],
    ] as const) {
      const cloud = makeCloud(k, 5);
      cloud.position.set(x, y, z);
      s.add(cloud);
      this.clouds.push({ group: cloud, speed: 0.25 + Math.random() * 0.3 });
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
    // Standing tall and proud: a slow breath, one arm waving hello now and then, the other on the hip.
    body.position.y = 0.9 + Math.sin(t * 2.2) * 0.03;
    const wave = Math.max(0, Math.sin(t * 0.9));
    arms[1].rotation.z = 0.35 + wave * 2.3;
    arms[1].rotation.x = wave * Math.sin(t * 9) * 0.25;
    arms[0].rotation.z = -0.55;
    arms[0].rotation.x = 0.35;
    legs[0].rotation.z = -0.08;
    legs[1].rotation.z = 0.08;
    this.player.spinner?.rotateY(dt * 8);
    for (const pet of this.pets) pet.animate(t);
    for (const g of this.gems) {
      g.rig.group.position.y = g.base.y + Math.sin(t * 1.6 + g.phase) * 0.18;
      g.rig.gem.rotation.y = t * 1.4 + g.phase;
    }
    for (const c of this.clouds) {
      c.group.position.x += c.speed * dt;
      if (c.group.position.x > 32) c.group.position.x = -32;
    }
  }

  /**
   * Frames the stage into `room`, the part of the screen the menu leaves free (CSS pixels): right of the buttons on
   * a wide screen, between the title and the buttons on a tall one. The player fills most of its height, centred
   * in it; the cannon, pedestals and sky carry on round them.
   */
  render(renderer: THREE.WebGLRenderer, w: number, h: number, room: { x: number; y: number; w: number; h: number }): void {
    const cam = this.camera;
    const DIST = 11;
    /** The player's height with a little air above and below (world units), and the middle of it. */
    const SUBJECT = 3.4;
    const MID = 1.55;
    // Size: the subject's height on screen is about 60% of the room's (or what its width allows), leaving the
    // cannon, the pedestals and some sky round them.
    const want = Math.max(40, Math.min(room.h * 0.6, room.w * 1.05));
    const fov = 2 * Math.atan((SUBJECT * h) / (2 * DIST * want));
    cam.fov = THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(fov), 14, 70);
    cam.aspect = w / h;
    cam.position.set(0.7, MID + 0.7, DIST);
    cam.lookAt(0.7, MID, 0);
    // Place: shift the picture so the subject's middle lands on the room's middle.
    cam.setViewOffset(w, h, w / 2 - (room.x + room.w / 2), h / 2 - (room.y + room.h / 2), w, h);
    cam.updateProjectionMatrix();
    renderer.render(this.scene, cam);
  }

  dispose(): void {
    for (const d of this.disposables) d.dispose();
    this.scene.clear();
  }
}
