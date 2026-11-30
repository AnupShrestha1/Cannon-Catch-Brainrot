// Pickups that aren't gems: the jetpack that now and then floats in the sky on the way up (fly into it and it
// straps on and thrusts you higher, free), and the boosters standing on the ground in town (walk into one and
// it offers its boost for watching an ad).
import * as THREE from 'three';
import { LANE_X } from './layout';
import { makeGem } from './world';
import type { BoostId } from './config';

const mat = (color: number, extra: THREE.MeshLambertMaterialParameters = {}) => new THREE.MeshLambertMaterial({ color, ...extra });

/** A jetpack: two silver tanks with red nose cones and fins, a strap plate, and a flame under each tank. */
export interface JetpackRig {
  group: THREE.Group;
  /** The two flames: scale them to throttle. */
  flames: THREE.Object3D[];
}

export function makeJetpack(): JetpackRig {
  const group = new THREE.Group();
  const flames: THREE.Object3D[] = [];
  const silver = mat(0xdfe6ee);
  const red = mat(0xff4d5e);
  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.62, 0.12), mat(0x3a3f5c));
  plate.position.z = -0.08;
  group.add(plate);
  for (const side of [-1, 1]) {
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.72, 16), silver);
    tank.position.set(side * 0.2, 0, 0.1);
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.26, 16), red);
    nose.position.set(side * 0.2, 0.49, 0.1);
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.175, 0.03, 6, 20), red);
    band.rotation.x = Math.PI / 2;
    band.position.set(side * 0.2, 0.12, 0.1);
    const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 0.12, 12), mat(0x5a6078));
    nozzle.position.set(side * 0.2, -0.42, 0.1);
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.26, 0.2), red);
    fin.position.set(side * 0.38, -0.26, 0.1);
    group.add(tank, nose, band, nozzle, fin);
    // The flame: a bright core inside an orange cone, pointing down.
    const flame = new THREE.Group();
    const outer = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.6, 12), new THREE.MeshBasicMaterial({ color: 0xff8a1f, transparent: true, opacity: 0.85 }));
    const inner = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.38, 10), new THREE.MeshBasicMaterial({ color: 0xfff1a8 }));
    outer.rotation.x = inner.rotation.x = Math.PI;
    outer.position.y = -0.3;
    inner.position.y = -0.2;
    flame.add(outer, inner);
    flame.position.set(side * 0.2, -0.48, 0.1);
    group.add(flame);
    flames.push(flame);
  }
  return { group, flames };
}

/** The jetpack floating in the sky: the pack itself, slowly turning inside a golden glow so it's spotted from afar. */
export function makeJetpackPickup(): { group: THREE.Group; pack: JetpackRig } {
  const group = new THREE.Group();
  const pack = makeJetpack();
  pack.group.scale.setScalar(1.7);
  for (const f of pack.flames) f.visible = false;
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: 0xffd23f, transparent: true, depthWrite: false, opacity: 0.85 }));
  glow.scale.setScalar(4.2);
  group.add(glow, pack.group);
  return { group, pack };
}

let glow: THREE.Texture | null = null;
function glowTexture(): THREE.Texture {
  if (glow) return glow;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const g = canvas.getContext('2d')!;
  const grad = g.createRadialGradient(64, 64, 4, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.35, 'rgba(255,255,255,0.55)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  glow = new THREE.CanvasTexture(canvas);
  return glow;
}

/** A booster on the ground: a glowing ring, a column of light, and the boost's own object turning above it. */
export interface BoosterRig {
  group: THREE.Group;
  /** The object that floats and turns: a clover, a gem, a coin or a jetpack. */
  bubble: THREE.Object3D;
}

export function makeBooster(id: BoostId, color: number): BoosterRig {
  const group = new THREE.Group();
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.0, 0.09, 8, 40), mat(color, { emissive: color, emissiveIntensity: 0.6 }));
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.06;
  const disc = new THREE.Mesh(new THREE.CircleGeometry(1.0, 40), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.28, depthWrite: false }));
  disc.rotation.x = -Math.PI / 2;
  disc.position.y = 0.04;
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.85, 0.95, 3.2, 24, 1, true),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide }),
  );
  beam.position.y = 1.6;
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color, transparent: true, depthWrite: false, opacity: 0.6 }));
  glow.scale.setScalar(2.6);
  const bubble = new THREE.Group();
  bubble.add(glow, boostModel(id));
  bubble.position.y = 2;
  group.add(disc, ring, beam, bubble);
  return { group, bubble };
}

/** The boost as an object: a four-leaf clover, a big gem, a gold coin, or the jetpack. About a metre across. */
function boostModel(id: BoostId): THREE.Object3D {
  if (id === 'gems') {
    const gem = makeGem(0x3fb6ff, true);
    gem.group.scale.setScalar(0.85);
    return gem.group;
  }
  if (id === 'height') {
    const pack = makeJetpack();
    pack.group.scale.setScalar(1.1);
    for (const f of pack.flames) f.scale.set(0.7, 0.6, 0.7);
    return pack.group;
  }
  if (id === 'coins') {
    // A gold coin standing on its edge: a thick disc, a raised rim on each face, and a star in the middle.
    const coin = new THREE.Group();
    const gold = mat(0xffc21a, { emissive: 0x7a4a00, emissiveIntensity: 0.35 });
    const deep = mat(0xe09000, { emissive: 0x5a3400, emissiveIntensity: 0.3 });
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.16, 36), gold);
    body.rotation.x = Math.PI / 2;
    coin.add(body);
    for (const side of [-1, 1]) {
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.54, 0.05, 8, 36), deep);
      rim.position.z = side * 0.085;
      const star = new THREE.Mesh(starGeometry(0.3, 0.13, 0.06), deep);
      star.position.z = side * 0.08;
      if (side < 0) star.rotation.y = Math.PI;
      coin.add(rim, star);
    }
    return coin;
  }
  // The clover: four heart-shaped leaves round a centre, on a curved stem.
  const clover = new THREE.Group();
  const leafMat = mat(0x3ccf5a, { emissive: 0x0e5a1e, emissiveIntensity: 0.35 });
  const lobe = new THREE.SphereGeometry(0.22, 16, 12);
  for (let i = 0; i < 4; i++) {
    const leaf = new THREE.Group();
    for (const side of [-1, 1]) {
      const half = new THREE.Mesh(lobe, leafMat);
      half.scale.set(1, 1, 0.35);
      half.position.set(side * 0.13, 0.28, 0);
      leaf.add(half);
    }
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.3, 12), leafMat);
    tip.scale.z = 0.35;
    tip.rotation.z = Math.PI;
    tip.position.y = 0.1;
    leaf.add(tip);
    leaf.rotation.z = (i * Math.PI) / 2;
    clover.add(leaf);
  }
  const middle = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 8), mat(0x2fa84a));
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.55, 8), mat(0x2fa84a));
  stem.position.set(0.08, -0.5, 0);
  stem.rotation.z = 0.3;
  clover.add(middle, stem);
  return clover;
}

/** A flat five-pointed star, `depth` thick, facing +z. */
function starGeometry(outer: number, inner: number, depth: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? inner : outer;
    const a = Math.PI / 2 + (i * Math.PI) / 5;
    if (i === 0) shape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else shape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false });
  geo.translate(0, 0, -depth / 2);
  return geo;
}

/**
 * Where boosters can stand: open ground down the middle of the lane and in the hub, away from the cannon, the
 * machines, the shop, the cauldron and the plots.
 */
export const BOOSTER_SPOTS: [number, number][] = [
  [LANE_X, 22],
  [LANE_X, 34],
  [LANE_X, 46],
  [LANE_X, 58],
  [LANE_X, 70],
  [-5, 4],
  [5, -3],
  [-17, 0],
  [1, -15],
];
