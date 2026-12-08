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
