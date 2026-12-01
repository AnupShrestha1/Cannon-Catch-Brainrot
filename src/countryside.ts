// The countryside around the town, laid out to read from the air on the way down: patchwork crop fields with
// ploughed rows and hedges, dirt roads leading out of town, a winding river with a bridge, a lake, a few farms
// (a red barn, a farmhouse, a silo) and hay bales. Everything is seeded so the land looks the same every load,
// and merged into a handful of meshes so it stays cheap. scenery.ts carves the river and lake into the ground
// (`carve`) and keeps trees and props off all of this (`occupied`).
import * as THREE from 'three';
import { LANE_X, TOWN } from './layout';

/** Small seeded random generator (mulberry32). */
function seeded(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const smooth = (t: number) => {
  const k = Math.min(1, Math.max(0, t));
  return k * k * (3 - 2 * k);
};

/** How far the land reaches (the ground plane is 1000 across). */
const EDGE = 480;

// ---------------------------------------------------------------- the river and the lake

/** The river runs north–south beyond the pond side of town: its middle at a given z, and its half-width. */
const RIVER_HALF = 6;
function riverX(z: number): number {
  return TOWN.maxX + 88 + Math.sin(z * 0.011) * 26 + Math.sin(z * 0.029 + 1) * 9;
}

/** The lake, off the far corner of the plots, with a wobbly shore. */
const LAKE = { x: TOWN.minX - 80, z: TOWN.maxZ + 55, r: 26 };
function lakeRadius(angle: number): number {
  return LAKE.r * (1 + 0.13 * Math.sin(angle * 3) + 0.07 * Math.sin(angle * 5 + 1));
}

/** Distance from a point to the nearest water's edge (negative in the water). */
export function waterDist(x: number, z: number): number {
  const river = Math.abs(x - riverX(z)) - RIVER_HALF;
  const dx = x - LAKE.x;
  const dz = z - LAKE.z;
  const lake = Math.hypot(dx, dz) - lakeRadius(Math.atan2(dz, dx));
  return Math.min(river, lake);
}

/** The ground's height with the riverbed and lakebed dug in: flat banks at the edge, easing back into the hills. */
export function carve(x: number, z: number, h: number): number {
  const d = waterDist(x, z);
  if (d < 0) return -1.4;
  if (d < 3) return Math.min(h, 0);
  return h * smooth((d - 3) / 22);
}

// ---------------------------------------------------------------- roads

/** A road: a function from a distance along it to a point, and how far it goes. */
interface Road {
  at(s: number): [number, number];
  length: number;
}
const ROAD_HALF = 1.9;
const ramp = (s: number, over: number) => Math.min(1, s / over);
const ROADS: Road[] = [
  // Out past the fountain, the way the lane points.
  { at: (s) => [LANE_X + Math.sin(s * 0.018) * 18 * ramp(s, 60), TOWN.maxZ + 2 + s], length: EDGE - TOWN.maxZ },
  // Out behind the hub, past the windmill.
  { at: (s) => [-2 + Math.sin(s * 0.02) * 16 * ramp(s, 50), TOWN.minZ - 2 - s], length: EDGE + TOWN.minZ },
  // Off the machines' side.
  { at: (s) => [TOWN.minX - 2 - s, 40 + Math.sin(s * 0.017) * 20 * ramp(s, 60)], length: EDGE + TOWN.minX },
  // Off the shop's side, over the river on a bridge.
  { at: (s) => [TOWN.maxX + 2 + s, -10 + Math.sin(s * 0.022) * 12 * ramp(s, 60)], length: EDGE - TOWN.maxX },
];

/** Distance to the nearest road's middle (sampled every 4 m; only used for keeping things off the roads). */
const ROAD_SAMPLES: [number, number][] = ROADS.flatMap((r) => {
  const pts: [number, number][] = [];
  for (let s = 0; s <= r.length; s += 4) pts.push(r.at(s));
  return pts;
});
/** The samples bucketed in ROAD_CELL squares, so a lookup only checks the nearby ones. */
const ROAD_CELL = 32;
const roadCell = (x: number, z: number) => `${Math.floor(x / ROAD_CELL)},${Math.floor(z / ROAD_CELL)}`;
const ROAD_GRID = new Map<string, [number, number][]>();
for (const p of ROAD_SAMPLES) {
  const key = roadCell(p[0], p[1]);
  const list = ROAD_GRID.get(key) ?? [];
  list.push(p);
  ROAD_GRID.set(key, list);
}
/** Exact up to ROAD_CELL metres; anything further reads as ROAD_CELL (far enough for every use). */
function roadDist(x: number, z: number): number {
  let best = ROAD_CELL * ROAD_CELL;
  const cx = Math.floor(x / ROAD_CELL);
  const cz = Math.floor(z / ROAD_CELL);
  for (let i = -1; i <= 1; i++) {
    for (let j = -1; j <= 1; j++) {
      const list = ROAD_GRID.get(`${cx + i},${cz + j}`);
      if (!list) continue;
      for (const [px, pz] of list) {
        const d = (px - x) * (px - x) + (pz - z) * (pz - z);
        if (d < best) best = d;
      }
    }
  }
  return Math.sqrt(best);
}

// ---------------------------------------------------------------- fields and farms

interface Field {
  x: number;
  z: number;
  hw: number;
  hd: number;
  angle: number;
  color: number;
  /** Which edges (+x, -x, +z, -z) have a hedge. */
  hedges: boolean[];
}
interface Farm {
  x: number;
  z: number;
  angle: number;
}

const WHEAT = 0xe9c95a;
const CROPS = [WHEAT, WHEAT, 0xa8743f, 0x9bd651, 0xb48be0, 0xf2d43a, 0xbfe07a, 0x7fbf4a, 0xd98e3f];

const layoutRand = seeded(77001);
const range = (a: number, b: number) => a + layoutRand() * (b - a);

/** Distance from a point to the town's rectangle (0 inside it). */
function fromTown(x: number, z: number): number {
  return Math.hypot(Math.max(TOWN.minX - x, 0, x - TOWN.maxX), Math.max(TOWN.minZ - z, 0, z - TOWN.maxZ));
}
/** Spots that must stay clear of fields and farms: the pond and the windmill (as scenery.ts places them). */
const KEEP_OUT = [
  { x: TOWN.maxX + 18, z: 46, r: 12 },
  { x: -30, z: TOWN.minZ - 22, r: 10 },
];
function freeFor(x: number, z: number, r: number, placed: { x: number; z: number; r: number }[]): boolean {
  if (fromTown(x, z) < r + 14) return false;
  if (Math.abs(x) > EDGE - r || Math.abs(z) > EDGE - r) return false;
  if (waterDist(x, z) < r + 5) return false;
  if (roadDist(x, z) < r + ROAD_HALF + 2) return false;
  for (const k of [...KEEP_OUT, ...placed]) if (Math.hypot(x - k.x, z - k.z) < r + k.r + 2) return false;
  return true;
}

const FIELDS: Field[] = [];
const FARMS: Farm[] = [];
const taken: { x: number; z: number; r: number }[] = [];
for (let tries = 0; tries < 400 && FIELDS.length < 34; tries++) {
  // Mostly in a ring a little way out, where they're seen on the way down.
  const a = layoutRand() * Math.PI * 2;
  const dist = range(30, 230);
  const x = -14 + Math.cos(a) * (dist + 60);
  const z = 44 + Math.sin(a) * (dist + 80);
  const hw = range(9, 20);
  const hd = range(7, 15);
  const r = Math.hypot(hw, hd);
  if (!freeFor(x, z, r, taken)) continue;
  FIELDS.push({
    x,
    z,
    hw,
    hd,
    angle: 0.15 + range(-0.2, 0.2) + (layoutRand() < 0.3 ? Math.PI / 2 : 0),
    color: CROPS[Math.floor(layoutRand() * CROPS.length)],
    hedges: [0, 1, 2, 3].map(() => layoutRand() < 0.55),
  });
  taken.push({ x, z, r });
}
// Farms sit beside some of the fields.
for (const f of FIELDS) {
  if (FARMS.length >= 7) break;
  const side = layoutRand() < 0.5 ? 1 : -1;
  const out = f.hw + 9;
  const x = f.x + Math.cos(f.angle) * out * side;
  const z = f.z - Math.sin(f.angle) * out * side;
  if (!freeFor(x, z, 7, taken)) continue;
  FARMS.push({ x, z, angle: f.angle });
  taken.push({ x, z, r: 7 });
}

/** Where a point sits in a field's own frame. */
function inField(f: Field, x: number, z: number, margin: number): boolean {
  const dx = x - f.x;
  const dz = z - f.z;
  const c = Math.cos(f.angle);
  const s = Math.sin(f.angle);
  const lx = dx * c - dz * s;
  const lz = dx * s + dz * c;
  return Math.abs(lx) < f.hw + margin && Math.abs(lz) < f.hd + margin;
}

/** Whether a prop would land on the countryside's things: water, a road, a field or a farm. */
export function occupied(x: number, z: number): boolean {
  if (waterDist(x, z) < 2.5) return true;
  if (roadDist(x, z) < ROAD_HALF + 1.5) return true;
  for (const f of FIELDS) if (Math.abs(x - f.x) < 50 && inField(f, x, z, 1.5)) return true;
  for (const farm of FARMS) if (Math.hypot(x - farm.x, z - farm.z) < 8) return true;
  return false;
}

/** Spots for little woods, between the fields. */
export function groveSpots(count: number): [number, number][] {
  const rand = seeded(5150);
  const out: [number, number][] = [];
  for (let tries = 0; tries < 300 && out.length < count; tries++) {
    const x = range2(rand, -260, 240);
    const z = range2(rand, -220, 330);
    if (fromTown(x, z) < 40 || occupied(x, z) || out.some(([ox, oz]) => Math.hypot(ox - x, oz - z) < 40)) continue;
    out.push([x, z]);
  }
  return out;
}
const range2 = (rand: () => number, a: number, b: number) => a + rand() * (b - a);

// ---------------------------------------------------------------- building it

/** Joins geometries (position, normal, uv) into one, each moved by its matrix. */
function merge(parts: [THREE.BufferGeometry, THREE.Matrix4][]): THREE.BufferGeometry {
  const flat = parts.map(([g, m]) => (g.index ? g.toNonIndexed() : g.clone()).applyMatrix4(m));
  const out = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'uv']) {
    const size = flat[0].getAttribute(name).itemSize;
    const merged = new Float32Array(flat.reduce((n, p) => n + p.getAttribute(name).array.length, 0));
    let offset = 0;
    for (const p of flat) {
      merged.set(p.getAttribute(name).array as Float32Array, offset);
      offset += p.getAttribute(name).array.length;
    }
    out.setAttribute(name, new THREE.BufferAttribute(merged, size));
  }
  return out;
}

/** Light and darker stripes: the rows of a field. */
function rowsTexture(): THREE.Texture {
  const canvas = document.createElement('canvas');
  canvas.width = 4;
  canvas.height = 16;
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, 4, 16);
  g.fillStyle = '#c9c9c9';
  g.fillRect(0, 10, 4, 6);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** A gable roof: a triangular prism `w` wide, `h` tall and `len` long, its base at y = 0. */
function roofGeo(w: number, h: number, len: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-w / 2, 0);
  shape.lineTo(w / 2, 0);
  shape.lineTo(0, h);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: len, bevelEnabled: false });
  geo.translate(0, 0, -len / 2);
  return geo;
}

export function addCountryside(scene: THREE.Scene, groundHeight: (x: number, z: number) => number): void {
  const rand = seeded(99173);
  const lambert = (color: number, extra: THREE.MeshLambertMaterialParameters = {}) =>
    new THREE.MeshLambertMaterial({ color, flatShading: true, ...extra });
  // Drawn just above the ground, and pulled forward so the ground never shows through.
  const decal = { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 };

  // Water: the river (a ribbon down its bed) and the lake.
  const water = lambert(0x4fb0ea, { emissive: 0x0b3a66, side: THREE.DoubleSide });
  {
    const pos: number[] = [];
    const w = RIVER_HALF + 2;
    for (let z = -EDGE; z < EDGE; z += 5) {
      const a = riverX(z);
      const b = riverX(z + 5);
      pos.push(a - w, -0.3, z, b - w, -0.3, z + 5, a + w, -0.3, z, a + w, -0.3, z, b - w, -0.3, z + 5, b + w, -0.3, z + 5);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.computeVertexNormals();
    scene.add(new THREE.Mesh(geo, water));
  }
  {
    const shape = new THREE.Shape();
    for (let i = 0; i <= 48; i++) {
      const a = (i / 48) * Math.PI * 2;
      const r = lakeRadius(a) + 2;
      if (i === 0) shape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else shape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    // Drawn in x/y; turned flat, its y becomes z, matching the carved shore.
    const geo = new THREE.ShapeGeometry(shape).rotateX(Math.PI / 2);
    const lake = new THREE.Mesh(geo, lambert(0x4fb0ea, { emissive: 0x0b3a66, side: THREE.DoubleSide }));
    lake.position.set(LAKE.x, -0.3, LAKE.z);
    scene.add(lake);
  }

  // Roads: a dirt ribbon following the ground, with a gap where the bridge carries the road over the river.
  const bridges: [number, number, number][] = [];
  {
    const pos: number[] = [];
    for (const road of ROADS) {
      let wet = false;
      for (let s = 0; s < road.length; s += 3) {
        const [ax, az] = road.at(s);
        const [bx, bz] = road.at(s + 3);
        const overWater = waterDist(ax, az) < 3 || waterDist(bx, bz) < 3;
        if (overWater && !wet) {
          // Note where the crossing starts; the bridge goes over the middle of it.
          let e = s;
          while (e < road.length && waterDist(...road.at(e)) < 3) e += 1;
          const [cx, cz] = road.at((s + e) / 2);
          const [nx, nz] = road.at((s + e) / 2 + 1);
          bridges.push([cx, cz, Math.atan2(nx - cx, nz - cz)]);
        }
        wet = overWater;
        if (overWater) continue;
        const len = Math.hypot(bx - ax, bz - az) || 1;
        const ox = ((bz - az) / len) * ROAD_HALF;
        const oz = (-(bx - ax) / len) * ROAD_HALF;
        const y = (x: number, z: number) => groundHeight(x, z) + 0.12;
        const p = [
          [ax + ox, az + oz],
          [ax - ox, az - oz],
          [bx + ox, bz + oz],
          [bx - ox, bz - oz],
        ].map(([x, z]) => [x, y(x, z), z]);
        pos.push(...p[0], ...p[2], ...p[1], ...p[1], ...p[2], ...p[3]);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, lambert(0xcfa45f, { ...decal, side: THREE.DoubleSide }));
    mesh.receiveShadow = true;
    scene.add(mesh);
  }
  // The bridge: a wooden deck with rails, on two stone piers.
  for (const [x, z, angle] of bridges) {
    const bridge = new THREE.Group();
    const span = RIVER_HALF * 2 + 9;
    const deck = new THREE.Mesh(new THREE.BoxGeometry(ROAD_HALF * 2 + 0.6, 0.35, span), lambert(0x9a6a3c));
    deck.position.y = 0.55;
    bridge.add(deck);
    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, span), lambert(0x6e4526));
      rail.position.set(side * (ROAD_HALF + 0.2), 1.45, 0);
      bridge.add(rail);
      for (let k = -2; k <= 2; k++) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.9, 0.22), lambert(0x6e4526));
        post.position.set(side * (ROAD_HALF + 0.2), 1.05, (k * span) / 5);
        bridge.add(post);
      }
      const pier = new THREE.Mesh(new THREE.BoxGeometry(ROAD_HALF * 2, 1.6, 1.2), lambert(0xa9a39a));
      pier.position.set(0, -0.3, side * (RIVER_HALF - 1));
      bridge.add(pier);
    }
    bridge.position.set(x, 0, z);
    bridge.rotation.y = angle;
    scene.add(bridge);
  }

  // Fields: each a patch of rows in its crop's colour, following the ground, all in one mesh.
  {
    const pos: number[] = [];
    const uv: number[] = [];
    const col: number[] = [];
    const c = new THREE.Color();
    for (const f of FIELDS) {
      c.setHex(f.color);
      const cos = Math.cos(f.angle);
      const sin = Math.sin(f.angle);
      const nx = Math.max(2, Math.ceil((f.hw * 2) / 4));
      const nz = Math.max(2, Math.ceil((f.hd * 2) / 4));
      const corner = (i: number, j: number) => {
        const lx = -f.hw + (i / nx) * f.hw * 2;
        const lz = -f.hd + (j / nz) * f.hd * 2;
        // Local to world: the inverse of inField's turn.
        const x = f.x + lx * cos + lz * sin;
        const z = f.z - lx * sin + lz * cos;
        return { p: [x, groundHeight(x, z) + 0.2, z], t: [lx / 3, lz / 3] };
      };
      for (let i = 0; i < nx; i++) {
        for (let j = 0; j < nz; j++) {
          const a = corner(i, j);
          const b = corner(i + 1, j);
          const d = corner(i, j + 1);
          const e = corner(i + 1, j + 1);
          for (const v of [a, d, b, b, d, e]) {
            pos.push(...v.p);
            uv.push(v.t[0], v.t[1]);
            col.push(c.r, c.g, c.b);
          }
        }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(
      geo,
      new THREE.MeshLambertMaterial({ vertexColors: true, map: rowsTexture(), side: THREE.DoubleSide, ...decal }),
    );
    mesh.receiveShadow = true;
    scene.add(mesh);
  }

  // Hedges along some field edges, in short pieces so they follow the ground; hay bales on the wheat.
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  {
    const pieces: [number, number, number, number][] = [];
    for (const f of FIELDS) {
      const cos = Math.cos(f.angle);
      const sin = Math.sin(f.angle);
      const edges: [number, number, number, number][] = [
        [f.hw + 1, 0, f.hd, 0],
        [-f.hw - 1, 0, f.hd, 0],
        [0, f.hd + 1, f.hw, Math.PI / 2],
        [0, -f.hd - 1, f.hw, Math.PI / 2],
      ];
      edges.forEach(([lx0, lz0, half, turn], k) => {
        if (!f.hedges[k]) return;
        const n = Math.max(1, Math.round((half * 2) / 5));
        for (let i = 0; i < n; i++) {
          const t = -half + ((i + 0.5) / n) * half * 2;
          const lx = turn ? lx0 + t : lx0;
          const lz = turn ? lz0 : lz0 + t;
          pieces.push([f.x + lx * cos + lz * sin, f.z - lx * sin + lz * cos, f.angle + turn, (half * 2) / n]);
        }
      });
    }
    const hedges = new THREE.InstancedMesh(new THREE.BoxGeometry(1.3, 1.3, 1, 1, 1, 1), lambert(0x3f8f45), pieces.length);
    pieces.forEach(([x, z, a, len], i) => {
      q.setFromAxisAngle(up, a);
      m.compose(new THREE.Vector3(x, groundHeight(x, z) + 0.5, z), q, new THREE.Vector3(1, 1, len + 0.3));
      hedges.setMatrixAt(i, m);
    });
    hedges.castShadow = true;
    scene.add(hedges);

    const bales: [number, number, number][] = [];
    for (const f of FIELDS) {
      if (f.color !== WHEAT) continue;
      const cos = Math.cos(f.angle);
      const sin = Math.sin(f.angle);
      for (let k = 0; k < 7; k++) {
        const lx = (rand() * 2 - 1) * (f.hw - 2);
        const lz = (rand() * 2 - 1) * (f.hd - 2);
        bales.push([f.x + lx * cos + lz * sin, f.z - lx * sin + lz * cos, rand() * Math.PI]);
      }
    }
    const baleGeo = new THREE.CylinderGeometry(0.85, 0.85, 1.3, 12).rotateZ(Math.PI / 2);
    const hay = new THREE.InstancedMesh(baleGeo, lambert(0xf0d27a), bales.length);
    bales.forEach(([x, z, a], i) => {
      q.setFromAxisAngle(up, a);
      m.compose(new THREE.Vector3(x, groundHeight(x, z) + 0.95, z), q, new THREE.Vector3(1, 1, 1));
      hay.setMatrixAt(i, m);
    });
    hay.castShadow = true;
    scene.add(hay);
  }

  // Farms: a red barn with a dark roof, a cream farmhouse with a red roof, and a silo, all merged by colour.
  {
    const parts = new Map<number, [THREE.BufferGeometry, THREE.Matrix4][]>();
    const add = (color: number, geo: THREE.BufferGeometry, x: number, y: number, z: number, farm: Farm, turn = 0) => {
      const local = new THREE.Vector3(x, 0, z).applyAxisAngle(up, farm.angle);
      const at = new THREE.Vector3(farm.x + local.x, groundHeight(farm.x, farm.z) - 0.1 + y, farm.z + local.z);
      q.setFromAxisAngle(up, farm.angle + turn);
      const list = parts.get(color) ?? [];
      list.push([geo, new THREE.Matrix4().compose(at, q, new THREE.Vector3(1, 1, 1))]);
      parts.set(color, list);
    };
    const barnWalls = new THREE.BoxGeometry(5.4, 3.6, 7.5).translate(0, 1.8, 0);
    const barnRoof = roofGeo(6.4, 2.6, 8.1);
    const barnDoor = new THREE.BoxGeometry(2.2, 2.4, 0.2).translate(0, 1.2, 0);
    const houseWalls = new THREE.BoxGeometry(3.8, 2.6, 3.4).translate(0, 1.3, 0);
    const houseRoof = roofGeo(4.6, 1.8, 3.8);
    const siloBody = new THREE.CylinderGeometry(1.25, 1.25, 7, 12).translate(0, 3.5, 0);
    const siloTop = new THREE.SphereGeometry(1.3, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 7, 0);
    for (const farm of FARMS) {
      add(0xc9473d, barnWalls, 0, 0, 0, farm);
      add(0x5a4648, barnRoof, 0, 3.6, 0, farm);
      add(0xf6efe2, barnDoor, 0, 0, 3.8, farm);
      add(0xf3e6c8, houseWalls, -6, 0, 2.5, farm);
      add(0xd0573f, houseRoof, -6, 2.6, 2.5, farm, Math.PI / 2);
      add(0xd9dde2, siloBody, 4.4, 0, -2.6, farm);
      add(0x9fb4c8, siloTop, 4.4, 0, -2.6, farm);
    }
    for (const [color, list] of parts) {
      const mesh = new THREE.Mesh(merge(list), lambert(color));
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      scene.add(mesh);
    }
  }
}
