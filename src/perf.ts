// Frame-time savers for phones (the town is about 4,000 objects, most of which never move).
//
// three.js rebuilds every object's matrix and multiplies it into its world matrix every frame. Here an object's
// matrix is rebuilt (and its world matrix flagged for update) only when its position, rotation or scale actually
// changed since the last time. Nothing is frozen: anything that moves still updates the same frame it moves, and a
// moved parent still carries its children along (three passes that down as `force`).
import * as THREE from 'three';

const compose = THREE.Object3D.prototype.updateMatrix;
const KEY = Symbol('lastTRS');

type Tracked = THREE.Object3D & { [KEY]?: Float64Array };

THREE.Object3D.prototype.updateMatrix = function (this: Tracked) {
  const p = this.position;
  const q = this.quaternion;
  const s = this.scale;
  let c = this[KEY];
  if (
    c &&
    c[0] === p.x && c[1] === p.y && c[2] === p.z &&
    c[3] === q.x && c[4] === q.y && c[5] === q.z && c[6] === q.w &&
    c[7] === s.x && c[8] === s.y && c[9] === s.z
  ) {
    return;
  }
  if (!c) c = this[KEY] = new Float64Array(10);
  c[0] = p.x; c[1] = p.y; c[2] = p.z;
  c[3] = q.x; c[4] = q.y; c[5] = q.z; c[6] = q.w;
  c[7] = s.x; c[8] = s.y; c[9] = s.z;
  compose.call(this);
};

// three.js walks every branch of the scene each frame to refresh world matrices, even hidden ones: brainrots too
// far away to be drawn, and plots the culler below has parked out of view. Here a hidden branch is skipped whole
// and brought up to date the moment it's shown again. (Nothing reads a hidden object's matrix: shadows and drawing
// skip hidden things, and getWorldPosition works its own matrices out.)
const STALE = Symbol('stale');
type Node = THREE.Object3D & { [STALE]?: boolean };

THREE.Object3D.prototype.updateMatrixWorld = function (this: Node, force?: boolean) {
  if (!this.visible || (force !== true && this.matrixWorldAutoUpdate === false)) {
    this[STALE] = true;
    return;
  }
  if (this[STALE]) {
    this[STALE] = false;
    force = true;
  }
  if (this.matrixAutoUpdate) this.updateMatrix();
  if (this.matrixWorldNeedsUpdate || force) {
    if (this.parent === null) this.matrixWorld.copy(this.matrix);
    else this.matrixWorld.multiplyMatrices(this.parent.matrixWorld, this.matrix);
    this.matrixWorldNeedsUpdate = false;
    force = true;
  }
  const children = this.children;
  for (let i = 0, l = children.length; i < l; i++) children[i].updateMatrixWorld(force);
};

/**
 * Whole groups (a plot's showcase: hundreds of objects) skipped when they're out of view: one sphere test per
 * group instead of one per object, and their world matrices left alone until they're back in view.
 */
export class GroupCuller {
  private spheres = new WeakMap<THREE.Object3D, { sphere: THREE.Sphere; at: number }>();
  private frustum = new THREE.Frustum();
  private m = new THREE.Matrix4();
  private box = new THREE.Box3();

  update(camera: THREE.Camera, groups: THREE.Object3D[], now: number): void {
    camera.updateMatrixWorld();
    this.m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.m);
    for (const g of groups) {
      let c = this.spheres.get(g);
      // The bounds are measured now and then (a plot can grow a floor or get new brainrots).
      if (!c || now - c.at > 3) {
        g.updateMatrixWorld(true);
        const sphere = this.box.setFromObject(g).getBoundingSphere(c?.sphere ?? new THREE.Sphere());
        sphere.radius += 2;
        c = { sphere, at: now };
        this.spheres.set(g, c);
      }
      const show = this.frustum.intersectsSphere(c.sphere);
      if (show === g.visible) continue;
      g.visible = show;
      g.matrixWorldAutoUpdate = show;
      if (show) g.updateMatrixWorld(true);
    }
  }
}

/**
 * Frees the GPU memory of a branch taken out of the scene for good (a bot's plot when its owner leaves, an old
 * railing): its shapes, materials and their pictures, except any still used by something in `scene`. Without it
 * every bot coming and going left its whole plot behind on the GPU, growing all session. Done a moment later, in
 * idle time, so it never lengthens a frame.
 */
export function disposeBranch(root: THREE.Object3D, scene: THREE.Object3D): void {
  const later = (window as { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
  if (later) later(() => freeNow(root, scene), { timeout: 2000 });
  else setTimeout(() => freeNow(root, scene), 300);
}

function freeNow(root: THREE.Object3D, scene: THREE.Object3D): void {
  // What the branch holds...
  const geos = new Set<THREE.BufferGeometry>();
  const mats = new Set<THREE.Material>();
  const texs = new Set<THREE.Texture>();
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.geometry) geos.add(m.geometry);
    for (const mat of materialsOf(m)) {
      mats.add(mat);
      for (const t of texturesOf(mat)) texs.add(t);
    }
  });
  // ...minus anything the scene still uses (a plain membership check per object, so the scan stays cheap).
  scene.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.geometry) geos.delete(m.geometry);
    for (const mat of materialsOf(m)) {
      if (!mats.delete(mat) && !texs.size) continue;
      for (const t of texturesOf(mat)) texs.delete(t);
    }
  });
  for (const g of geos) g.dispose();
  for (const t of texs) t.dispose();
  for (const mat of mats) mat.dispose();
}

function materialsOf(m: THREE.Mesh): THREE.Material[] {
  if (!m.material) return [];
  return Array.isArray(m.material) ? m.material : [m.material];
}

/** The pictures a material can hold (the slots this game's materials use). */
const MAP_SLOTS = ['map', 'alphaMap', 'emissiveMap', 'gradientMap', 'normalMap', 'bumpMap', 'specularMap', 'aoMap', 'lightMap', 'envMap', 'matcap'] as const;

function texturesOf(mat: THREE.Material): THREE.Texture[] {
  const out: THREE.Texture[] = [];
  const slots = mat as unknown as Record<string, THREE.Texture | null | undefined>;
  for (const k of MAP_SLOTS) {
    const t = slots[k];
    if (t && t.isTexture) out.push(t);
  }
  return out;
}

/**
 * Behind the loading screen: draws one stand-in for every shader the scene uses (with each material's own shape
 * and settings) into a single pixel. Phones without parallel shader compiling (most Android GPUs) only finish
 * building a shader the first time it draws, so the first look at a new part of town (the gacha machines, a bot's
 * plot) used to stall a frame by 50-100 ms. The stand-ins share the real shapes and materials: nothing new is
 * made on the GPU, and the scene itself is left as it was.
 */
export function warmShaders(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): void {
  const LAYER = 31;
  const seen = new Set<string>();
  const stands: THREE.Object3D[] = [];
  scene.traverse((o) => {
    const any = o as THREE.Object3D & {
      isMesh?: boolean; isInstancedMesh?: boolean; isSkinnedMesh?: boolean; isBatchedMesh?: boolean;
      isPoints?: boolean; isLine?: boolean; isLineSegments?: boolean; isSprite?: boolean;
      geometry?: THREE.BufferGeometry; material?: THREE.Material | THREE.Material[];
    };
    if (!any.material || any.isSkinnedMesh || any.isBatchedMesh) return;
    if (!(any.isMesh || any.isPoints || any.isLine || any.isSprite)) return;
    for (const m of Array.isArray(any.material) ? any.material : [any.material]) {
      const program = (renderer.properties.get(m) as { currentProgram?: { cacheKey: string } }).currentProgram;
      if (!program) continue;
      // Some GPUs build a variant per blend/depth setting, so those count as different too.
      const key = `${program.cacheKey}|${m.blending}|${m.transparent}|${m.depthTest}|${m.depthWrite}|${m.side}|${!!any.isInstancedMesh}`;
      if (seen.has(key)) continue;
      seen.add(key);
      let stand: THREE.Object3D;
      if (any.isInstancedMesh) {
        const inst = new THREE.InstancedMesh(any.geometry, m, 1);
        const real = o as THREE.InstancedMesh;
        if (real.instanceColor) inst.instanceColor = real.instanceColor;
        stand = inst;
      } else if (any.isSprite) stand = new THREE.Sprite(m as THREE.SpriteMaterial);
      else if (any.isPoints) stand = new THREE.Points(any.geometry, m);
      else if (any.isLineSegments) stand = new THREE.LineSegments(any.geometry, m);
      else if (any.isLine) stand = new THREE.Line(any.geometry, m);
      else stand = new THREE.Mesh(any.geometry, m);
      stand.frustumCulled = false;
      stand.layers.set(LAYER);
      stands.push(stand);
    }
  });
  if (!stands.length) return;
  // Only the stand-ins and the lights are on the warm-up layer, so the lighting (and so every shader) matches.
  const lights: THREE.Object3D[] = [];
  scene.traverse((o) => {
    if ((o as THREE.Light).isLight && o.layers.test(camera.layers) && !o.layers.isEnabled(LAYER)) {
      o.layers.enable(LAYER);
      lights.push(o);
    }
  });
  const view = camera.clone();
  view.layers.set(LAYER);
  for (const s of stands) scene.add(s);
  const shadows = renderer.shadowMap.autoUpdate;
  const shadowsDue = renderer.shadowMap.needsUpdate;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = false;
  const viewport = renderer.getViewport(new THREE.Vector4());
  renderer.setViewport(0, 0, 1, 1);
  try {
    renderer.render(scene, view);
  } finally {
    renderer.setViewport(viewport);
    renderer.shadowMap.autoUpdate = shadows;
    renderer.shadowMap.needsUpdate = shadowsDue;
    for (const s of stands) {
      scene.remove(s);
      // Instanced stand-ins hold their own (one-entry) matrix buffer on the GPU; the colours are the real mesh's.
      const inst = s as THREE.InstancedMesh;
      if (inst.isInstancedMesh) {
        inst.instanceColor = null;
        inst.dispose();
      }
    }
    for (const l of lights) l.layers.disable(LAYER);
  }
}
