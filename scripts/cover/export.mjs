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
    s = new THREE.Scene();
    s.add(new THREE.HemisphereLight(0xdcefff, 0x8a7a5a, 1.0));
    const key = new THREE.DirectionalLight(0xfff0d2, 1.9);
    key.position.set(-4, 6, 8);
    s.add(key);
    // The player, helmet on, grinning, flying up and reaching for the gem with their right arm (screen left).
    const p = makePlayer({ ...DEFAULT_OUTFIT, face: 'grin' });
    p.helmet.visible = true; p.cap.visible = false;
    p.arms[1].rotation.set(-0.85, 0, 2.75);
    p.arms[0].rotation.set(0.3, 0, -1.1);
    p.legs[0].rotation.x = 0.55; p.legs[1].rotation.x = -0.3;
    p.group.rotation.set(-0.12, Math.PI + 0.3, -0.14);
    p.group.position.set(0.35, -0.75, 0);
    s.add(p.group);
    // The big gem they're reaching for, and a few small ones further off.
    const big = makeGem(ZONES[0].gemColor, false);
    big.group.scale.multiplyScalar(0.42);
    big.group.position.set(-1.05, 1.9, 0.25);
    big.gem.rotation.set(0.15, 0.5, 0.25);
    s.add(big.group);
    for (const [x, y, z, k, c] of [[-0.55, 0.35, -1.4, 0.2, ZONES[0].gemColor], [1.55, 2.25, -1.8, 0.22, 0xffd23f], [-2.1, 1.0, -2.4, 0.18, ZONES[1].gemColor]]) {
      const gem = makeGem(c, c === 0xffd23f);
      gem.group.scale.multiplyScalar(k);
      gem.group.position.set(x, y, z);
      gem.gem.rotation.set(0.2, x, 0.3);
      s.add(gem.group);
    }
    // A Celestial owl peeking in at the bottom left.
    const owl = makeCharacter(6, 'Galattico Gufo');
    owl.cloud.visible = false; owl.halo.visible = false;
    owl.group.scale.multiplyScalar(0.95);
    owl.group.position.set(-1.15, -0.55, 0.85);
    owl.group.rotation.y = 0.55;
    owl.animate(0.4);
    s.add(owl.group);
    // Clouds billowing up at the bottom right.
    for (const [x, y, z, k] of [[1.45, -0.55, -1.0, 0.6], [2.3, 0.05, -2.0, 0.8], [0.6, -1.0, -0.9, 0.55], [2.6, 1.0, -3.0, 0.6]]) {
      const c = makeCloud(k, 6); c.position.set(x, y, z); s.add(c);
    }
    cam = new THREE.PerspectiveCamera(40, 1, 0.1, 400);
    cam.position.set(0.1, 1.0, 3.6);
    cam.lookAt(-0.25, 1.15, 0);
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
