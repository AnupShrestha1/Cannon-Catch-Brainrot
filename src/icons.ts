// Portrait icons for brainrot cards: each character's 3D model rendered once, three-quarter on, into a small
// transparent image, then cached by name. A second, tiny WebGL renderer does the drawing so the game's own
// renderer and camera are never touched.
import * as THREE from 'three';
import { makeCharacter } from './characters';

const SIZE = 192;
/** A drawn portrait (kept on the GPU), or null where WebGL isn't available for them. */
export type Portrait = ImageBitmap | HTMLCanvasElement;
const cache = new Map<string, Portrait | null>();
let renderer: THREE.WebGLRenderer | null = null;
let scene: THREE.Scene | null = null;
const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 50);
const box = new THREE.Box3();
const size = new THREE.Vector3();
const center = new THREE.Vector3();

function setup(): boolean {
  if (renderer) return true;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = SIZE;
    renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true });
    renderer.setSize(SIZE, SIZE, false);
    renderer.setClearColor(0x000000, 0);
  } catch {
    return false;
  }
  scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xffffff, 0x9a8fb8, 1.4));
  const key = new THREE.DirectionalLight(0xffffff, 1.6);
  key.position.set(2, 4, 5);
  scene.add(key);
  return true;
}

/**
 * The character's portrait, handed to `done` (null if WebGL isn't available for it). A cached one comes straight
 * away; a new one is drawn within a frame or two: a few per frame, so a screen full of cards (the Collection, a ×10
 * pull) never freezes the game. It stays a GPU picture (no PNG encoding, which took ~25 ms an icon on phones).
 */
export function brainrotIconInto(name: string, rarity: number, done: (img: Portrait | null) => void): void {
  const hit = cache.get(name);
  if (hit !== undefined) {
    done(hit);
    return;
  }
  let job = jobs.get(name);
  if (!job) {
    job = { name, rarity, drawn: false, waiting: [] };
    jobs.set(name, job);
  }
  job.waiting.push(done);
  pump();
}

/** Starts drawing portraits that will be wanted soon (a pull's results, while the machine spins). */
export function prefetchIcons(list: { name: string; rarity: number }[]): void {
  for (const o of list) brainrotIconInto(o.name, o.rarity, () => {});
}

type Job = { name: string; rarity: number; drawn: boolean; waiting: ((img: Portrait | null) => void)[] };
const jobs = new Map<string, Job>();
let pumping = false;

function pump(): void {
  if (pumping) return;
  pumping = true;
  requestAnimationFrame(work);
}

/** Draws waiting portraits for up to ~5 ms a frame (always at least one). */
function work(): void {
  pumping = false;
  const until = performance.now() + 5;
  let any = false;
  for (const job of jobs.values()) {
    if (job.drawn) continue;
    if (any && performance.now() > until) {
      pump();
      return;
    }
    any = true;
    draw(job);
  }
}

function finish(job: Job, img: Portrait | null): void {
  cache.set(job.name, img);
  jobs.delete(job.name);
  for (const f of job.waiting) f(img);
}

function draw(job: Job): void {
  job.drawn = true;
  if (!setup() || !renderer || !scene) {
    finish(job, null);
    return;
  }
  const rig = makeCharacter(job.rarity, job.name);
  rig.cloud.visible = false;
  rig.halo.visible = false;
  // A calm moment of every idle animation (the gymnast is upright, lids and doors are shut).
  rig.animate(2);
  rig.group.rotation.y = -0.45;
  scene.add(rig.group);
  rig.group.updateMatrixWorld(true);
  box.setFromObject(rig.figure);
  box.getSize(size);
  box.getCenter(center);
  // Back the camera off until the model's largest side fits the frame, with a little room around it.
  const span = Math.max(size.x, size.y, size.z) * 1.18;
  const dist = span / 2 / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  camera.position.set(center.x, center.y + span * 0.12, center.z + dist);
  camera.lookAt(center);
  renderer.render(scene, camera);
  scene.remove(rig.group);
  // The picture is copied off the canvas now (on the GPU), before the next portrait is drawn over it.
  const canvas = renderer.domElement;
  if (typeof createImageBitmap === 'function') {
    createImageBitmap(canvas).then(
      (bmp) => finish(job, bmp),
      () => finish(job, null),
    );
    return;
  }
  const copy = document.createElement('canvas');
  copy.width = copy.height = SIZE;
  copy.getContext('2d')?.drawImage(canvas, 0, 0);
  finish(job, copy);
}

/**
 * Behind the loading screen: sets up the portrait renderer, compiles its shaders for every character (in parallel)
 * and draws them all once so their shapes are on the GPU. A brainrot's first portrait otherwise cost 15-100 ms on
 * a mid-range phone (uploads and shader compiles), which stuttered a ×10 pull; after this each one is a few ms.
 */
export async function warmIcons(all: { name: string; rarity: number }[]): Promise<void> {
  if (!setup() || !renderer || !scene) return;
  // All in one spot in front of the camera (only what's in view gets drawn, and so uploaded).
  const rigs = all.map((o) => makeCharacter(o.rarity, o.name).group);
  for (const g of rigs) scene.add(g);
  camera.position.set(0, 1, 8);
  camera.lookAt(0, 1, 0);
  try {
    await renderer.compileAsync(scene, camera);
  } catch {
    // No parallel compiling: the draw below compiles them instead.
  }
  renderer.render(scene, camera);
  for (const g of rigs) scene.remove(g);
}
