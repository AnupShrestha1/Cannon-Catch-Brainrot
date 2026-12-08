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
