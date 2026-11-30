// Pickups that aren't gems: the jetpack that now and then floats in the sky on the way up (fly into it and it
// straps on and thrusts you higher, free), and the boosters standing on the ground in town (walk into one and
// it offers its boost for watching an ad).
import * as THREE from 'three';
import { LANE_X } from './layout';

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

/** A booster on the ground: a glowing ring, a column of light, and its icon floating in a bubble above. */
export interface BoosterRig {
  group: THREE.Group;
  bubble: THREE.Object3D;
}

export function makeBooster(icon: string, color: number): BoosterRig {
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
  const bubble = new THREE.Group();
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: badgeTexture(icon, color), transparent: true, depthWrite: false }));
  sprite.scale.setScalar(1.5);
  bubble.add(sprite);
  bubble.position.y = 2;
  group.add(disc, ring, beam, bubble);
  return { group, bubble };
}

/** The booster's badge: its icon on a disc of its colour, with a white rim and an ink outline. */
const badges = new Map<string, THREE.Texture>();
function badgeTexture(icon: string, color: number): THREE.Texture {
  const key = `${icon}${color}`;
  const hit = badges.get(key);
  if (hit) return hit;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const g = canvas.getContext('2d')!;
  const css = `#${color.toString(16).padStart(6, '0')}`;
  g.beginPath();
  g.arc(128, 128, 118, 0, Math.PI * 2);
  g.fillStyle = '#1d1640';
  g.fill();
  g.beginPath();
  g.arc(128, 128, 106, 0, Math.PI * 2);
  g.fillStyle = '#ffffff';
  g.fill();
  const grad = g.createLinearGradient(0, 30, 0, 226);
  grad.addColorStop(0, '#ffffff');
  grad.addColorStop(0.15, css);
  grad.addColorStop(1, css);
  g.beginPath();
  g.arc(128, 128, 94, 0, Math.PI * 2);
  g.fillStyle = grad;
  g.fill();
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = '120px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';
  g.fillText(icon, 128, 138);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  badges.set(key, tex);
  return tex;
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
