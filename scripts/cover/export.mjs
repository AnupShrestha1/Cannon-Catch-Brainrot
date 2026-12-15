// Stages a cover scene from the game's own models in a headless Edge (dev server), previews it and exports it as
// a .glb for Blender. Usage: node scripts/cover/export.mjs <outDir> [hero|island]  (GAME_PORT defaults to 5175)
//   hero:   a close-up of the player in their helmet, grinning and reaching for a big gem, a Celestial peeking in
//   island: the title-screen island, the player bursting out of the cannon into a trail of gems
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

const result = await run(`
  const THREE = await import('/node_modules/.vite/deps/three.js');
  const { MenuScene } = await import('/src/menuScene.ts');
  const { makePlayer, makeGem, makeCloud, DEFAULT_OUTFIT } = await import('/src/world.ts');
  const { makeCharacter } = await import('/src/characters.ts');
  const { ZONES } = await import('/src/config.ts');
  const { GLTFExporter } = await import('/node_modules/three/examples/jsm/exporters/GLTFExporter.js');
  const g = window.game;
  let s, cam;
  if (${JSON.stringify(which)} === 'hero') {
    // Seen from above: the player shooting up out of the cannon toward the camera, the island and its cannon below.
    const ms = new MenuScene(g.env.cannon, DEFAULT_OUTFIT, []);
    ms.update(0.6);
    s = ms.scene;
    ms.player.group.visible = false;
    for (const gm of ms.gems) gm.rig.group.visible = false;
    // The menu's cloud sea is random; a fixed one, a little lower and patchier, so the sky shows between.
    for (const c of ms.clouds) c.group.visible = false;
    for (let i = 0; i < 22; i++) {
      const c = makeCloud(2.6 + 1.6 * Math.abs(Math.sin(i * 2.3)), 6);
      c.position.set(-34 + (i % 11) * 6.6 + 2 * Math.sin(i * 1.7), -10 - 2 * Math.abs(Math.cos(i * 1.3)), i < 11 ? -38 : -24 + 3 * Math.sin(i));
      s.add(c);
    }
    const gun = s.children.find((o) => o.isGroup && Math.abs(o.scale.x - 0.78) < 1e-3);
    const barrel = gun.children[gun.children.length - 1];
    barrel.rotation.set(${JSON.stringify(+(process.env.BX ?? 0.45))}, 0, ${JSON.stringify(+(process.env.BZ ?? 0.25))});
    s.updateMatrixWorld(true);
    const muzzle = barrel.localToWorld(new THREE.Vector3(0, 3.2, 0));
    const aim = barrel.localToWorld(new THREE.Vector3(0, 4.2, 0)).sub(muzzle).normalize();
    const look = muzzle.clone().addScaledVector(aim, ${JSON.stringify(+(process.env.LOOK ?? 2.6))});
    const camPos = look.clone().add(new THREE.Vector3(${JSON.stringify(+(process.env.CX ?? -1.0))}, ${JSON.stringify(+(process.env.CY ?? 7.5))}, ${JSON.stringify(+(process.env.CZ ?? 5.5))}));
    // The player, head first along the shot, turned to face the camera: grinning, arms flung up.
    const p = makePlayer({ ...DEFAULT_OUTFIT, face: 'grin' });
    p.helmet.visible = true; p.cap.visible = false;
    // Superhero pose: one arm punched forward along the flight, the other flung out, legs kicking.
    p.arms[0].rotation.set(0.2, 0, -2.95);
    p.arms[1].rotation.set(-0.5, 0, 1.9);
    p.legs[0].rotation.set(0.5, 0, 0.18); p.legs[1].rotation.set(-0.35, 0, -0.22);
    p.group.scale.setScalar(1.6);
    const toCam = camPos.clone().sub(look).normalize();
    const face = toCam.clone().addScaledVector(aim, -toCam.dot(aim)).normalize().applyAxisAngle(aim, ${JSON.stringify(+(process.env.TURN ?? 0.3))});
    const zAxis = face.clone().negate();
    const xAxis = new THREE.Vector3().crossVectors(aim, zAxis).normalize();
    p.group.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(xAxis, aim, zAxis));
    p.group.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), ${JSON.stringify(+(process.env.PITCH ?? 0))}));
    p.group.position.copy(muzzle).addScaledVector(aim, ${JSON.stringify(+(process.env.OUT ?? 2.6))});
    s.add(p.group);
    // Gems scattered around the shot, one big one just ahead.
    const big = makeGem(ZONES[0].gemColor, false);
    big.group.scale.multiplyScalar(0.7);
    big.group.position.copy(muzzle).addScaledVector(aim, ${JSON.stringify(+(process.env.OUT ?? 2.6))} + 3.6).add(new THREE.Vector3(-1.4, 0, 0.4));
    big.gem.rotation.set(0.5, 0.5, 0.25);
    s.add(big.group);
    for (const [t, x, y, z, k, c] of [[4.2, 1.8, 0, -0.4, 0.4, 0xffd23f], [6.4, 0.9, 0, -1.2, 0.35, 0xffd23f], [2.4, -2.0, 0, 0.6, 0.3, ZONES[1].gemColor], [5.6, -2.6, 0, -1.0, 0.28, ZONES[2].gemColor], [1.4, 2.2, 0, 0.8, 0.26, ZONES[0].gemColor]]) {
      const gem = makeGem(c, c === 0xffd23f);
      gem.group.scale.multiplyScalar(k);
      gem.group.position.copy(muzzle).addScaledVector(aim, t).add(new THREE.Vector3(x, y, z));
      gem.gem.rotation.set(0.4, x, 0.3);
      s.add(gem.group);
    }
    // A puff of smoke at the muzzle and a thin trail up to the player's feet.
    // A spray of confetti from the muzzle along the shot, widening as it goes.
    const confettiColors = [0xff4d6d, 0xffd23f, 0x3ddc84, 0x4cc9f0, 0xb388ff, 0xff8c42];
    const bit = new THREE.BoxGeometry(0.24, 0.24, 0.05);
    const side = new THREE.Vector3().crossVectors(aim, new THREE.Vector3(0, 1, 0)).normalize();
    const lift = new THREE.Vector3().crossVectors(side, aim).normalize();
    for (let i = 0; i < 70; i++) {
      const r = (n) => Math.sin(i * 12.9898 + n * 78.233) * 43758.5453 % 1;
      const t = 0.2 + Math.abs(r(1)) * (${JSON.stringify(+(process.env.OUT ?? 2.6))} - 0.6);
      const spread = 0.25 + t * 0.32;
      const m = new THREE.Mesh(bit, new THREE.MeshLambertMaterial({ color: confettiColors[i % confettiColors.length] }));
      m.position.copy(muzzle).addScaledVector(aim, t).addScaledVector(side, r(2) * spread).addScaledVector(lift, r(3) * spread);
      m.rotation.set(r(4) * 3, r(5) * 3, r(6) * 3);
      s.add(m);
    }
    for (const [t, x, z, k] of [[0.2, 0.5, 0.2, 0.42], [0.1, -0.5, 0.1, 0.38], [0.3, 0, -0.5, 0.36]]) {
      const c = makeCloud(k, 5);
      c.position.copy(muzzle).addScaledVector(aim, t).add(new THREE.Vector3(x, 0, z));
      s.add(c);
    }
    cam = new THREE.PerspectiveCamera(${JSON.stringify(+(process.env.FOV ?? 48))}, 1, 0.1, 400);
    cam.position.copy(camPos);
    cam.lookAt(look);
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
  // Tag what Blender must rebuild.
  s.traverse((o) => {
    if (!o.isMesh || Array.isArray(o.material)) return;
    const m = o.material;
    const key = m.customProgramCacheKey?.();
    if (m.side === THREE.BackSide) m.name = 'INK';
    // glTF has no flat shading: split the faces so the facets survive, and tag it so Blender keeps it matte.
    else if (m.flatShading && key !== 'mythic-rainbow' && key !== 'celestial-nebula') {
      o.geometry = o.geometry.toNonIndexed();
      o.geometry.computeVertexNormals();
      m.name = 'FLAT';
    }
    else if (key === 'mythic-rainbow') m.name = 'MYTHIC';
    else if (key === 'celestial-nebula') m.name = 'CELESTIAL';
  });
  // Preview through the game's renderer.
  const r = g.renderer;
  const size = r.getSize(new THREE.Vector2());
  const [pw, ph] = ${JSON.stringify(which)} === 'hero' ? [900, 900] : [1280, 720];
  cam.aspect = pw / ph; cam.updateProjectionMatrix();
  r.setPixelRatio(1); r.setSize(pw, ph, false);
  r.render(s, cam);
  const preview = r.domElement.toDataURL('image/png');
  // Export (no sky texture: Blender makes its own).
  const bg = s.background; s.background = null; s.fog = null;
  const lights = []; s.traverse((o) => { if (o.isLight) lights.push(o); });
  lights.forEach((l) => l.parent.remove(l));
  const glb = await new GLTFExporter().parseAsync(s, { binary: true, onlyVisible: true });
  const bytes = new Uint8Array(glb);
  let bin = ''; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return { preview, glb: btoa(bin) };
`);
writeFileSync(join(out, 'preview.png'), Buffer.from(result.preview.split(',')[1], 'base64'));
writeFileSync(join(out, 'cover.glb'), Buffer.from(result.glb, 'base64'));
console.log('wrote', join(out, 'cover.glb'), Math.round(result.glb.length * 0.75 / 1024), 'KB');
edge.kill();
ws.close();
process.exit(0);
