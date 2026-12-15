// Stages a cover scene from the game's own models in a headless Edge (dev server), previews it and exports it as
// a .glb for Blender. Usage: node scripts/cover/export.mjs <outDir> [hero|island|probe]  (GAME_PORT defaults to 5175)
//   hero:   the town from above, the player shot high out of the cannon, posed and framed by env settings (see
//           make-hero.sh); no preview (too big for a software GPU), and STAGE_ONLY=1 prints counts and where the
//           player and cannon land in the frame instead of exporting
//   island: the title-screen island, the player bursting out of the cannon into a trail of gems
//   probe:  lists the game scene's top-level objects
// Outline shells (back faces in ink) are exported with the material name INK, and the Mythic and Celestial shaders
// (rainbow, nebula) as MYTHIC and CELESTIAL, so render.py can rebuild them.
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const out = process.argv[2] ?? 'cover-out';
const which = process.argv[3] ?? 'hero';
mkdirSync(out, { recursive: true });
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const PORT = 9350;
const profile = join(import.meta.dirname, 'rec-profile-cover');
rmSync(profile, { recursive: true, force: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const edge = spawn(EDGE, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, '--window-size=1280,720',
  '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--mute-audio', '--no-first-run', 'about:blank']);
let targets;
for (let i = 0; i < 60; i++) {
  try { targets = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json(); if (targets.some((t) => t.type === 'page')) break; } catch {}
  await sleep(200);
}
const ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r, { once: true }));
let id = 0;
const pending = new Map();
ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } });
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const n = ++id; pending.set(n, (m) => (m.error ? reject(new Error(`${method}: ${m.error.message}`)) : resolve(m.result)));
  ws.send(JSON.stringify({ id: n, method, params }));
});
const run = async (expr) => {
  const r = await send('Runtime.evaluate', { expression: `(async () => { ${expr} })()`, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? JSON.stringify(r.exceptionDetails));
  return r.result?.value;
};
await send('Page.enable');
await send('Page.navigate', { url: `http://localhost:${process.env.GAME_PORT ?? 5175}/?nosave` });
for (let i = 0; i < 90; i++) {
  await sleep(1000);
  const ok = await send('Runtime.evaluate', { expression: '!!(window.game && window.game.save && window.game.env)', returnByValue: true }).catch(() => null);
  if (ok?.result?.value) break;
}

if (which === 'probe') {
  // Lists the game scene's top-level objects (type, name, size, position), to pick what the town cover hides.
  console.log(JSON.stringify(await run(`
    const THREE = await import('/node_modules/.vite/deps/three.js');
    const g = window.game;
    return g.scene.children.map((o, i) => {
      const b = new THREE.Box3().setFromObject(o); const sz = b.getSize(new THREE.Vector3());
      return [i, o.type, o.name, o === g.player?.group ? 'PLAYER' : '', sz.toArray().map((v) => +v.toFixed(1)).join('x'), o.position.toArray().map((v) => +v.toFixed(1)).join(','), o.visible];
    });
  `)));
  edge.kill(); ws.close(); process.exit(0);
}
const result = await run(`
  const THREE = await import('/node_modules/.vite/deps/three.js');
  const { MenuScene } = await import('/src/menuScene.ts');
  const { makePlayer, makeGem, makeCloud, DEFAULT_OUTFIT } = await import('/src/world.ts');
  const { makeCharacter } = await import('/src/characters.ts');
  const { ZONES } = await import('/src/config.ts');
  const { GLTFExporter } = await import('/node_modules/three/examples/jsm/exporters/GLTFExporter.js');
  const g = window.game;
  // Stop the game's frame loop: in a software GPU each frame of the town takes ages and starves the export.
  window.requestAnimationFrame = () => 0;
  await new Promise((r) => setTimeout(r, 1500));
  let s, cam;
  if (${JSON.stringify(which)} === 'hero') {
    // The town seen from above, the player shot high out of its cannon, caught mid-air by a phone camera close by.
    s = g.scene;
    g.player.group.visible = false;
    g.env.shadow.visible = false;
    for (const o of s.children) {
      const b = new THREE.Box3().setFromObject(o);
      const size = b.getSize(new THREE.Vector3());
      // The sky dome (Blender draws its own sky), and the clouds and stars high above (out of a downward shot).
      if (size.x > 1200 || o.isPoints || b.min.y > 15) o.visible = false;
      // Only the town around the cannon: the far hills and mountains are out of a downward shot anyway.
      if (!b.intersectsBox(new THREE.Box3(new THREE.Vector3(-80, -20, -80), new THREE.Vector3(80, 40, 80)))) o.visible = false;
    }
    // glTF instancing loses per-instance colours (the trees came out white): near the cannon, expand each coloured
    // instanced mesh into plain meshes, one material per colour.
    const near = new THREE.Box3(new THREE.Vector3(-80, -20, -80), new THREE.Vector3(80, 40, 80));
    for (const im of s.children.slice()) {
      const list = [];
      im.traverse((o) => { if (o.isInstancedMesh && o.instanceColor && o.visible) list.push(o); });
      for (const o of list) {
        const mats = new Map(); const col = new THREE.Color(); const mtx = new THREE.Matrix4();
        o.updateMatrixWorld(true);
        for (let i = 0; i < o.count; i++) {
          o.getMatrixAt(i, mtx); mtx.premultiply(o.matrixWorld);
          const pos = new THREE.Vector3().setFromMatrixPosition(mtx);
          if (!near.containsPoint(pos)) continue;
          o.getColorAt(i, col);
          const key = col.getHexString();
          if (!mats.has(key)) { const m = o.material.clone(); m.onBeforeCompile = () => {}; m.color.multiply(col); mats.set(key, m); }
          const mesh = new THREE.Mesh(o.geometry, mats.get(key));
          mtx.decompose(mesh.position, mesh.quaternion, mesh.scale);
          s.add(mesh);
        }
        o.visible = false;
      }
    }
    g.env.cannon.name = 'CoverCannon';
    // Clear the plaza around the cannon: pads, pedestals and buttons there read as stray circles from above.
    const inCannon = new Set(); g.env.cannon.traverse((o) => inCannon.add(o));
    const strays = [];
    s.traverseVisible((o) => {
      if (!o.isMesh || inCannon.has(o)) return;
      const b = new THREE.Box3().setFromObject(o);
      const size = b.getSize(new THREE.Vector3());
      const c = b.getCenter(new THREE.Vector3());
      const r = Math.hypot(c.x, c.z);
      // Small props near the cannon, and flat pads and discs a bit further out.
      if (Math.max(size.x, size.z) < 6 && (r < 12 || (size.y < 0.5 && r < 25))) strays.push(o);
    });
    for (const o of strays) o.visible = false;
    // No gems: hide every gem in the world with its glowing ring.
    const gems = []; s.traverse((o) => { if (o.isMesh && o.geometry.type === 'OctahedronGeometry') gems.push(o.parent); });
    for (const gm of gems) gm.visible = false;
    const barrel = g.env.barrel;
    barrel.rotation.x = (${JSON.stringify(+(process.env.BX ?? -0.15))}); barrel.rotation.z = (${JSON.stringify(+(process.env.BZ ?? 0.35))});
    s.updateMatrixWorld(true);
    const muzzle = barrel.localToWorld(new THREE.Vector3(0, 3.2, 0));
    const aim = barrel.localToWorld(new THREE.Vector3(0, 4.2, 0)).sub(muzzle).normalize();
    // The player, high above the muzzle.
    const p = makePlayer({ ...DEFAULT_OUTFIT, face: ${JSON.stringify(process.env.FACE ?? 'wow')} });
    p.helmet.visible = true; p.cap.visible = false;
    p.group.scale.setScalar(1.3);
    const at = muzzle.clone().addScaledVector(aim, (${JSON.stringify(+(process.env.OUT ?? 14))}));
    const camPos = at.clone().add(new THREE.Vector3(${JSON.stringify(+(process.env.CX ?? 0.25))}, (${JSON.stringify(+(process.env.CY ?? 1))}), (${JSON.stringify(+(process.env.CZ ?? 0.35))})).normalize().multiplyScalar(${JSON.stringify(+(process.env.DIST ?? 5.5))}));
    // Facing the camera, the body upright in the frame (tilted by (${JSON.stringify(+(process.env.TURN ?? 0.5))})), leaning back by (${JSON.stringify(+(process.env.PITCH ?? 0))}).
    const toCam = camPos.clone().sub(at).normalize();
    const worldUp = new THREE.Vector3(0, 1, 0);
    let bodyUp = worldUp.clone().addScaledVector(toCam, -worldUp.dot(toCam));
    if (bodyUp.lengthSq() < 1e-4) bodyUp = new THREE.Vector3(0, 0, -1).addScaledVector(toCam, toCam.z);
    bodyUp.normalize().applyAxisAngle(toCam, (${JSON.stringify(+(process.env.TURN ?? 0.5))}));
    const zAxis = toCam.clone().negate();
    const xAxis = new THREE.Vector3().crossVectors(bodyUp, zAxis).normalize();
    const yAxis = new THREE.Vector3().crossVectors(zAxis, xAxis);
    p.group.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(xAxis, yAxis, zAxis))
      .multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(${JSON.stringify(+(process.env.PITCH ?? 0))}, (${JSON.stringify(+(process.env.YAW ?? 0.35))}), 0)));
    // Pose: crouched in mid-air, knees up, both hands pressed to the small of the back, like an old man after a
    // long day, while being fired across the sky.
    p.legs[0].rotation.set(${JSON.stringify(+(process.env.LEGS ?? 1.25))}, 0, 0.22); p.legs[1].rotation.set(${JSON.stringify(+(process.env.LEGS ?? 1.25))}, 0, -0.22);
    p.arms[0].rotation.set(-(${JSON.stringify(+(process.env.ARMX ?? 0.75))}), 0, (${JSON.stringify(+(process.env.ARMZ ?? 0.35))})); p.arms[1].rotation.set(-(${JSON.stringify(+(process.env.ARMX ?? 0.75))}), 0, -(${JSON.stringify(+(process.env.ARMZ ?? 0.35))}));
    // Centre the figure (its origin is at the feet) on the shot.
    p.group.position.copy(at);
    p.group.updateMatrixWorld(true);
    // Only what's shown: the hidden cap and parachute would pull the box off the figure.
    const shown = new THREE.Box3();
    p.group.traverseVisible((o) => { if (o.isMesh) shown.union(new THREE.Box3().setFromObject(o)); });
    const centre = shown.getCenter(new THREE.Vector3());
    p.group.position.add(at.clone().sub(centre));
    p.group.name = 'CoverPlayer';
    s.add(p.group);
    // A puff of smoke at the muzzle and confetti along the way.
    for (const [x, z, k] of [[0.5, 0.3, 0.38], [-0.5, 0.1, 0.34], [0, -0.5, 0.32]]) {
      const c = makeCloud(k, 5); c.position.copy(muzzle).add(new THREE.Vector3(x, 0.2, z)); s.add(c);
    }
    const confettiColors = [0xff4d6d, 0xffd23f, 0x3ddc84, 0x4cc9f0, 0xb388ff, 0xff8c42];
    const bit = new THREE.BoxGeometry(0.22, 0.22, 0.05);
    const side = new THREE.Vector3().crossVectors(aim, new THREE.Vector3(0, 0, 1)).normalize();
    const lift = new THREE.Vector3().crossVectors(side, aim).normalize();
    for (let i = 0; i < 90; i++) {
      const r = (n) => Math.sin(i * 12.9898 + n * 78.233) * 43758.5453 % 1;
      const t = 0.4 + Math.abs(r(1)) * (${JSON.stringify(+(process.env.OUT ?? 14))} - 1.2);
      const spread = 0.3 + t * 0.12;
      const m = new THREE.Mesh(bit, new THREE.MeshLambertMaterial({ color: confettiColors[i % confettiColors.length] }));
      m.position.copy(muzzle).addScaledVector(aim, t).addScaledVector(side, r(2) * spread).addScaledVector(lift, r(3) * spread);
      m.rotation.set(r(4) * 3, r(5) * 3, r(6) * 3);
      s.add(m);
    }
    cam = new THREE.PerspectiveCamera(${JSON.stringify(+(process.env.FOV ?? 50))}, 1, 0.1, 2000);
    cam.position.copy(camPos);
    cam.up.copy(bodyUp.clone().applyAxisAngle(toCam, -(${JSON.stringify(+(process.env.TURN ?? 0.5))})));
    // Aimed a little past the player toward the cannon, so it shows (small and soft) below them.
    cam.lookAt(at.clone().lerp(muzzle, (${JSON.stringify(+(process.env.LOOKF ?? 0.22))})));
    window.__focus = camPos.distanceTo(at);
    cam.updateMatrixWorld(true); cam.updateProjectionMatrix();
    window.__proj = { at: at.clone().project(cam).toArray(), player: new THREE.Box3().setFromObject(p.group).getCenter(new THREE.Vector3()).project(cam).toArray(), muzzle: muzzle.clone().project(cam).toArray(), cannonBase: new THREE.Vector3(0,0,0).project(cam).toArray() };
    window.__proj.playerAfter = at.clone().project(cam).toArray();
    window.__dbg = { muzzle: muzzle.toArray(), aim: aim.toArray(), at: at.toArray(), camPos: camPos.toArray(), barrelPos: barrel.getWorldPosition(new THREE.Vector3()).toArray(), barrelKids: barrel.children.map((c) => c.type + ':' + (c.geometry?.type ?? c.children.length)), cannonPos: g.env.cannon.position.toArray(), cannonScale: g.env.cannon.scale.x, gunRot: g.env.cannon.rotation.toArray() };
  } else {
    const outfit = { ...g.save.profile.outfit, shirt: '#ff7a2f', hat: 'cap' };
    const ms = new MenuScene(g.env.cannon, outfit, [
      { name: 'Galattico Gufo', rarity: 6 },
      { name: 'Razzo Rinoceronte', rarity: 5 },
    ]);
    ms.update(0.6);
    s = ms.scene;
    // The standing player becomes a flyer bursting out of the muzzle.
    ms.player.group.visible = false;
    const fly = makePlayer(outfit);
    fly.helmet.visible = true; fly.cap.visible = false;
    fly.arms[0].rotation.z = -2.6; fly.arms[1].rotation.z = 2.6; fly.arms[0].rotation.x = 0.2; fly.arms[1].rotation.x = -0.2;
    fly.legs[0].rotation.x = 0.5; fly.legs[1].rotation.x = -0.35;
    fly.group.scale.setScalar(1.35);
    fly.group.position.set(1.0, 5.2, -1.3);
    fly.group.rotation.set(-0.15, Math.PI + 0.35, -0.28);
    s.add(fly.group);
    // Two more brainrots in front.
    for (const [name, r, x, z, turn] of [['Lavatrice Leone', 4, 0.2, 2.3, 0.15], ['Trombetta Tucano', 3, -3.3, 0.6, 0.6]]) {
      const pet = makeCharacter(r, name); pet.cloud.visible = false; pet.halo.visible = false;
      pet.group.position.set(x, 0, z); pet.group.scale.multiplyScalar(1.2); pet.group.rotation.y = turn; pet.animate(0.8);
      s.add(pet.group);
    }
    // A trail of gems the flyer is grabbing.
    const gemColors = [ZONES[0].gemColor, ZONES[1].gemColor, 0xffd23f, ZONES[2].gemColor, ZONES[3].gemColor, ZONES[1].gemColor, 0xffd23f];
    [[-0.9,7.4,-0.8],[0.4,8.6,-1.6],[2.6,7.4,-1.0],[3.4,5.6,-1.6],[-1.6,6.0,-1.8],[1.6,9.4,-2.2],[-0.4,9.2,-2.6]].forEach(([x,y,z],i) => {
      const rig = makeGem(gemColors[i], gemColors[i] === 0xffd23f);
      rig.group.scale.multiplyScalar(gemColors[i] === 0xffd23f ? 0.5 : 0.38);
      rig.group.position.set(x, y, z); rig.gem.rotation.y = i * 0.9; rig.gem.rotation.z = (i % 3 - 1) * 0.3;
      s.add(rig.group);
    });
    // Smoke puffs at the muzzle.
    for (const [x,y,z,k] of [[1.95,3.3,-2.0,0.55],[1.5,3.7,-1.7,0.42],[2.4,3.6,-2.3,0.4]]) {
      const c = makeCloud(k, 4); c.position.set(x,y,z); s.add(c);
    }
    // Hide the menu's orbiting gems (the trail replaces them).
    for (const gm of ms.gems) gm.rig.group.visible = false;
    // Camera: a low three-quarter view, subject on the right two thirds.
    cam = new THREE.PerspectiveCamera(34, 16 / 9, 0.1, 400);
    cam.position.set(-3.4, 2.3, 16.0);
    cam.lookAt(-1.9, 4.5, 0);
  }
  cam.name = 'CoverCam';
  s.add(cam);
  if (${JSON.stringify(!!process.env.STAGE_ONLY)}) {
    let meshes = 0, verts = 0, inst = 0, maxV = [0, ''];
    s.traverseVisible((o) => {
      if (!o.isMesh) return;
      meshes++;
      const v = (o.geometry.attributes.position?.count ?? 0) * (o.isInstancedMesh ? o.count : 1);
      verts += v; if (o.isInstancedMesh) inst++;
      if (v > maxV[0]) maxV = [v, o.geometry.type + ' ' + (o.isInstancedMesh ? 'inst' + o.count : '')];
    });
    return { preview: '', glb: '', focus: JSON.stringify({ meshes, verts, inst, maxV, proj: window.__proj }) };
  }
  // Tag what Blender must rebuild.
  s.traverse((o) => {
    if (!o.isMesh || Array.isArray(o.material)) return;
    const m = o.material;
    const key = m.customProgramCacheKey?.();
    const big = new THREE.Box3().setFromObject(o).getSize(new THREE.Vector3());
    if (m.side === THREE.BackSide) m.name = 'INK';
    // Ground: the plaza, grass and paths stay matte in Blender (glossy, they mirror the sun in a white glare).
    else if (Math.max(big.x, big.z) > 15 && big.y < 3 && !m.name) m.name = 'GROUND';
    // glTF has no flat shading: split the faces so the facets survive, and tag it so Blender keeps it matte.
    else if (m.flatShading && key !== 'mythic-rainbow' && key !== 'celestial-nebula') {
      o.geometry = o.geometry.toNonIndexed();
      o.geometry.computeVertexNormals();
      m.name = 'FLAT';
    }
    else if (key === 'mythic-rainbow') m.name = 'MYTHIC';
    else if (key === 'celestial-nebula') m.name = 'CELESTIAL';
  });
  if (${JSON.stringify(process.env.STOP_AT ?? '')} === 'tagged') return { preview: '', glb: '', focus: 'tagged ok' };
  // Preview through the game's renderer.
  const r = g.renderer;
  const size = r.getSize(new THREE.Vector2());
  const [pw, ph] = ${JSON.stringify(which)} === 'hero' ? [900, 900] : [1280, 720];
  cam.aspect = pw / ph; cam.updateProjectionMatrix();
  r.setPixelRatio(1); r.setSize(pw, ph, false);
  // (The town is too big to render in a software GPU in reasonable time: no preview for it, Blender previews instead.)
  let preview = '', tRender = 0;
  if (${JSON.stringify(which)} !== 'hero') {
    const t0 = performance.now();
    r.render(s, cam);
    tRender = performance.now() - t0;
    preview = r.domElement.toDataURL('image/png');
  }
  if (${JSON.stringify(process.env.STOP_AT ?? '')} === 'preview') return { preview: '', glb: '', focus: 'preview ok' };
  // Export (no sky texture: Blender makes its own).
  const bg = s.background; s.background = null; s.fog = null;
  const lights = []; s.traverse((o) => { if (o.isLight) lights.push(o); });
  lights.forEach((l) => l.parent.remove(l));
  const t1 = performance.now();
  const glb = await Promise.race([
    new GLTFExporter().parseAsync(s, { binary: true, onlyVisible: true }),
    new Promise((_, no) => setTimeout(() => no(new Error('export timed out after 90 s (render took ' + Math.round(tRender) + ' ms)')), 90000)),
  ]);
  console.log('export ms', performance.now() - t1);
  if (${JSON.stringify(process.env.STOP_AT ?? '')} === 'exported') return { preview: '', glb: '', focus: 'glb bytes ' + glb.byteLength + ' in ms ' + Math.round(performance.now() - t1) };
  const bytes = new Uint8Array(glb);
  let bin = ''; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  // Too big for one DevTools message: kept on the page and read back in pieces.
  window.__glb = btoa(bin);
  return { preview, glb: window.__glb.length, focus: window.__focus };
`);
if (process.env.STAGE_ONLY || process.env.STOP_AT) { console.log(result.focus); edge.kill(); ws.close(); process.exit(0); }
const CHUNK = 4_000_000;
let glb64 = '';
for (let i = 0; i < result.glb; i += CHUNK) glb64 += await run(`return window.__glb.slice(${i}, ${i + CHUNK});`);
result.glb = glb64;
if (result.preview) writeFileSync(join(out, 'preview.png'), Buffer.from(result.preview.split(',')[1], 'base64'));
writeFileSync(join(out, 'cover.glb'), Buffer.from(result.glb, 'base64'));
console.log('wrote', join(out, 'cover.glb'), Math.round(result.glb.length * 0.75 / 1024), 'KB', 'focus', result.focus);
edge.kill();
ws.close();
process.exit(0);
