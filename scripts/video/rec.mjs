// Records gameplay takes for the preview video from the dev build in a headless Edge. The page runs in slow motion
// (game time, CSS animations and timers all slowed by K) while frames are captured with their virtual time, so the
// takes play back smooth at real speed. Usage: node rec.mjs <outDir> <landscape|portrait|standard> [takes...]
// (standard is 4:3, for Y8's 760x570 screenshots; REC_PORT lets several recorders run side by side.)
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const [out, device = 'landscape', ...only] = process.argv.slice(2);
const want = (n) => !only.length || only.includes(n);
const portrait = device === 'portrait';
const [CW, CH, DPR] = portrait ? [540, 810, 2] : device === 'standard' ? [1140, 855, 1] : [1920, 1080, 1];
const K = 6;
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const PORT = +(process.env.REC_PORT ?? (portrait ? 9341 : 9340));
const profile = join(import.meta.dirname, `rec-profile-${device}${process.env.REC_PORT ? `-${PORT}` : ''}`);
rmSync(profile, { recursive: true, force: true });
mkdirSync(profile, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const edge = spawn(EDGE, [
  '--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, `--window-size=${CW},${CH}`,
  '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--mute-audio', '--no-first-run', 'about:blank',
]);
let targets;
for (let i = 0; i < 60; i++) {
  try {
    targets = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
    if (targets.some((t) => t.type === 'page')) break;
  } catch {}
  await sleep(200);
}
const ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r, { once: true }));
let id = 0;
const pending = new Map();
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pending.has(m.id)) {
    pending.get(m.id)(m);
    pending.delete(m.id);
  }
  if (m.method === 'Runtime.exceptionThrown') console.log('PAGE EXCEPTION', m.params.exceptionDetails.exception?.description?.slice(0, 200));
});
const send = (method, params = {}) =>
  new Promise((resolve, reject) => {
    const n = ++id;
    pending.set(n, (m) => (m.error ? reject(new Error(`${method}: ${m.error.message}`)) : resolve(m.result)));
    ws.send(JSON.stringify({ id: n, method, params }));
  });
const run = async (expr, wait = true) => {
  const r = await send('Runtime.evaluate', { expression: `(async () => { ${expr} })()`, awaitPromise: wait, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? JSON.stringify(r.exceptionDetails));
  return r.result?.value;
};

await send('Page.enable');
await send('Runtime.enable');
await send('Animation.enable');
await send('Emulation.setDeviceMetricsOverride', { width: CW, height: CH, deviceScaleFactor: DPR, mobile: portrait });
if (portrait) await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
// Slow motion: DevTools slows the page's timeline (frames and CSS animations) by K. The page's clock is made to read
// that same timeline, and timers are stretched by K, so the game, the interface and timers all agree. __v() is the
// virtual (timeline) time in ms.
await send('Page.addScriptToEvaluateOnNewDocument', {
  source: `(() => {
    const st = window.setTimeout.bind(window), si = window.setInterval.bind(window), real = performance.now.bind(performance);
    window.__k = 1;
    window.__v = () => document.timeline.currentTime ?? real();
    performance.now = () => window.__v();
    window.__setK = (k) => { window.__k = k; };
    window.setTimeout = (fn, ms, ...a) => st(fn, (ms || 0) * window.__k, ...a);
    window.setInterval = (fn, ms, ...a) => si(fn, (ms || 0) * window.__k, ...a);
    window.__wait = (ms) => new Promise((r) => window.setTimeout(r, ms));
  })();`,
});
await send('Page.navigate', { url: `http://localhost:${process.env.GAME_PORT ?? 5174}/?nosave${portrait ? '&phone' : ''}` });
for (let i = 0; i < 60; i++) {
  await sleep(1000);
  const ready = await send('Runtime.evaluate', { expression: '!!(window.game && window.game.save)', returnByValue: true }).catch(() => null);
  if (ready?.result?.value) break;
}
await sleep(3000);

const setK = async (k) => {
  await run(`window.__setK(${k});`);
  await send('Animation.setPlaybackRate', { playbackRate: 1 / k });
};

// A progressed player: high cannon (reaches the Storm Layer), lots of gems and coins, a full showcase.
console.log(
  await run(`
  const g = window.game, s = g.save;
  document.querySelectorAll('#modalButtons button').forEach((b) => b.click());
  Object.assign(s, { flightNo: 30, best: 1200, bestSinceRebirth: 1200, rebirths: ${process.env.REBIRTHS ?? 3}, cannon: 9, steering: 5, magnet: 5, chute: 3, coins: 2.4e6, gems: 9000, pulls: 60 });
  s.pads = [
    ['Ginnasta Gelatina', 2, 9], ['Bollitore Bradipo', 2, 7], ['Lampadino Lumachino', 1, 10], ['Spazzolino Struzzo', 1, 8],
  ].map(([name, rarity, level]) => ({ name, rarity, cash: 0, level, xp: 0 }));
  g.hasHint = () => true;
  g.base.sync(s);
  // Bots can be hidden for shots where one would walk into frame.
  const pose = g.remote.pose.bind(g.remote);
  g.remote.pose = (a, p, t, dt) => { pose(a, p, t, dt); if (window.__hideBots) a.rig.group.visible = false; };
  const css = document.createElement('style');
  css.textContent = '#tuneBtn, #coach, #prompt, #hand, #coachArrow, #feed, body > div:not([id]), body > iframe { display: none !important; }';
  document.head.append(css);
  await window.__wait(1500);
  return JSON.stringify({ state: g.state, w: innerWidth, h: innerHeight, mobile: document.body.classList.contains('mobile') });
`),
);

/** Captures frames until `stop` (page expression) is true or `maxV` virtual seconds pass. */
async function take(name, action, stop, maxV) {
  const dir = join(out, device, name);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  await setK(K);
  const v0 = await run(`return window.__v();`);
  if (action) run(action, false).catch((e) => console.log('action error', e.message));
  const frames = [];
  for (let i = 0; ; i++) {
    const [v, done] = await run(`return [window.__v(), !!(${stop})];`);
    const t = (v - v0) / 1000;
    const shot = await send('Page.captureScreenshot', { format: 'jpeg', quality: 92 });
    const file = `f${String(i).padStart(5, '0')}.jpg`;
    writeFileSync(join(dir, file), Buffer.from(shot.data, 'base64'));
    frames.push([file, t]);
    if (done || t > maxV) break;
  }
  writeFileSync(join(dir, 'frames.json'), JSON.stringify(frames));
  await setK(1);
  console.log(`${name}: ${frames.length} frames, ${frames.at(-1)[1].toFixed(2)} s`);
}

const g = 'const g = window.game, s = g.save;';
const firePress = `{ const c = document.getElementById('game'); const ev = (t) => new PointerEvent(t, { pointerId: 7, pointerType: ${portrait ? "'touch'" : "'mouse'"}, clientX: innerWidth / 2, clientY: innerHeight / 3, bubbles: true, cancelable: true, isPrimary: true, button: 0 }); window.__ev = ev; c.dispatchEvent(ev('pointerdown')); }`;
const fireRelease = `window.dispatchEvent(window.__ev('pointerup'));`;

// 0. One whole flight in a single unbroken shot (only when asked for by name): into the cannon, a PERFECT launch, gems on
// the way up, the fall, a bullseye parachute and the landing. For portals that want uncut gameplay (Y8).
if (only.includes('full')) {
  await run(`${g} if (g.state === 'aim') g.exitCannon(); await window.__wait(800);
    g.px = 2.2; g.pz = 7.2; g.camYaw = 0.35; g.facing = Math.PI; g.camPitch = 0.3; g.lastOrbitAt = g.time; await window.__wait(900);`);
  await take(
    'full',
    `${g} await window.__wait(150); g.startBoarding(); while (g.state !== 'aim') await window.__wait(30);
     await window.__wait(250); ${firePress}
     while (!(g.chargeT > 0.5 && g.charge > 0.80 && g.charge < 0.84)) await window.__wait(8);
     ${fireRelease}
     while (g.state !== 'ascent') await window.__wait(20);
     while (g.state === 'ascent') {
       const ahead = g.gems.filter((x) => x.state === 'floating' && x.y > g.py + 2 && x.y < g.py + 26).sort((a, b) => a.y - b.y)[0];
       const dx = ahead ? ahead.x - g.px : 0;
       g.input.steerButtons.left = dx < -0.4; g.input.steerButtons.right = dx > 0.4;
       await window.__wait(40);
     }
     g.input.steerButtons.left = g.input.steerButtons.right = false;
     const late = g.chuteLate();
     while (!(g.chute === 'closed' && g.secondsToImpact() < late + 0.27)) await window.__wait(5);
     g.input.requestChute();
     while (g.state !== 'home') await window.__wait(30);
     window.__homeAt = window.__v();`,
    `window.__homeAt && window.__v() - window.__homeAt > 1200`,
    40,
  );
}

// 1. Walking up and diving into the cannon.
if (want('enter')) {
  await run(`${g} if (g.state === 'aim') g.exitCannon(); await window.__wait(800);
    window.__hideBots = true;
    g.px = 2.2; g.pz = 7.2; g.camYaw = 0.35; g.facing = Math.PI; g.camPitch = 0.3; g.lastOrbitAt = g.time; await window.__wait(900);`);
  await take('enter', `${g} await window.__wait(250); g.startBoarding();`, `window.game.state === 'aim' && (window.__aimAt = window.__aimAt || window.__v()) && window.__v() - window.__aimAt > 700`, 6);
}

// 2. Charging (one full swing of the meter) and a PERFECT launch.
if (want('launch')) {
  await run(`${g} if (g.state !== 'aim') { g.startBoarding(); while (g.state !== 'aim') await window.__wait(100); } await window.__wait(600);`);
  await take(
    'launch',
    `${g} await window.__wait(350); ${firePress}
     while (!(g.chargeT > 1.4 && g.charge > 0.80 && g.charge < 0.84)) await window.__wait(8);
     ${fireRelease} window.__launchAt = window.__v();`,
    `window.__launchAt && window.__v() - window.__launchAt > 1500`,
    6,
  );
  await run(`window.__hideBots = false;`);
}

// 3. The climb: steering into gems, through Cloud Kingdom into the Storm Layer.
if (want('climb')) {
  await take(
    'climb',
    `${g} window.__steer = true;
     (async () => { while (window.__steer) {
       const ahead = g.gems.filter((x) => x.state === 'floating' && x.y > g.py + 2 && x.y < g.py + 26).sort((a, b) => a.y - b.y)[0];
       const dx = ahead ? ahead.x - g.px : 0;
       g.input.steerButtons.left = dx < -0.4; g.input.steerButtons.right = dx > 0.4;
       await window.__wait(40); } })();`,
    `window.game.state === 'fall'`,
    24,
  );
  await run(`window.__steer = false; window.game.input.steerButtons.left = window.game.input.steerButtons.right = false;`);
}

// 4. The fall: the gauge drops into the gold, the parachute opens on the bullseye.
if (want('chute')) {
  await run(`${g} while (!(g.state === 'fall' && g.secondsToImpact() < 4.2)) await window.__wait(30);`);
  await take(
    'chute',
    `${g} const late = g.chuteLate();
     while (!(g.chute === 'closed' && g.secondsToImpact() < late + 0.27)) await window.__wait(5);
     g.input.requestChute(); window.__chuteAt = window.__v();`,
    `window.game.state === 'home' || (window.__chuteAt && window.__v() - window.__chuteAt > 3200)`,
    8,
  );
}

// 5. A ×10 pull at the COSMIC machine, the capsule and the card reveal.
if (want('pull')) {
  await run(`${g} if (g.state === 'aim') g.exitCannon();
    while (g.state !== 'home') { document.querySelectorAll('#revealDone, #againBtn').forEach((b) => b.click()); await window.__wait(150); }
    s.gems = 9000; const m = g.hub.machines[4].group.position;
    g.px = m.x + 3.6; g.pz = m.z - 1.35; g.camYaw = Math.PI / 2 + 0.42; g.facing = -Math.PI / 2; g.camPitch = 0.36; g.lastOrbitAt = g.time;
    await window.__wait(1200);`);
  await take(
    'pull',
    `${g} await window.__wait(300); g.pullMachine(4, 10);
     while (!document.getElementById('cardReveal') || document.getElementById('cardReveal').classList.contains('hidden')) await window.__wait(30);
     window.__revealAt = window.__v(); await window.__wait(900); document.getElementById('flipAllBtn').click();`,
    `window.__revealAt && window.__v() - window.__revealAt > 5600`,
    14,
  );
  await run(`document.getElementById('revealDone').click(); await window.__wait(600); document.querySelectorAll('#modalButtons button').forEach((b) => b.click());`);
}

// 6. The showcase: brainrots on their pedestals piling up coins, the camera turning slowly round the base.
if (want('showcase')) {
  await run(`${g} for (const p of s.pads) if (p) p.cash = 0; g.base.sync(s);
    window.__hideBots = true;
    if (g.state === 'aim') g.exitCannon();
    while (g.state !== 'home') await window.__wait(100);
    await window.__wait(600);
    g.px = -5; g.pz = 11; g.camYaw = Math.PI + 0.62; g.facing = g.camYaw; g.camPitch = 0.02; g.lastOrbitAt = g.time;
    await window.__wait(1500);`);
  await take(
    'showcase',
    `${g} const y0 = g.camYaw; const t0 = window.__v();
     (async () => { while (window.__v() - t0 < 5000) { g.camYaw = y0 - (window.__v() - t0) / 1000 * 0.12; g.lastOrbitAt = g.time;
       for (const p of s.pads) if (p) p.cash += 40 + Math.random() * 60; await window.__wait(30); } })();`,
    'false',
    4.6,
  );
}

// 7. The main menu: the logo, the player and their best brainrots by the cannon.
if (want('menu')) {
  await run(`${g} window.__hideBots = false; if (g.state === 'aim') g.exitCannon(); await window.__wait(500); g.openMenu(true); await window.__wait(2500);`);
  await take('menu', null, 'false', 4);
  await run(`document.querySelector('#menu button')?.click(); await window.__wait(800);`);
}

// 8. A big flight (run with REBIRTHS=5 so every zone is open): the Storm Layer, the Edge of Space and Outer Space.
if (want('high')) {
  await run(`${g} s.cannon = 38;
    if (g.state !== 'aim') { g.startBoarding(); while (g.state !== 'aim') await window.__wait(100); }
    await window.__wait(600); ${firePress}
    while (!(g.chargeT > 1.4 && g.charge > 0.80 && g.charge < 0.84)) await window.__wait(8);
    ${fireRelease}
    window.__steer = true;
    (async () => { while (window.__steer) {
      const ahead = g.gems.filter((x) => x.state === 'floating' && x.y > g.py + 2 && x.y < g.py + 26).sort((a, b) => a.y - b.y)[0];
      const dx = ahead ? ahead.x - g.px : 0;
      g.input.steerButtons.left = dx < -0.4; g.input.steerButtons.right = dx > 0.4;
      await window.__wait(40); } })();
    for (let i = 0; i < 200 && g.state !== 'ascent'; i++) await window.__wait(50);
    while (g.py < 370 && g.state === 'ascent') await window.__wait(50);
    return JSON.stringify({ state: g.state, py: Math.round(g.py) });`).then(console.log);
  await take('high', null, `window.game.state !== 'ascent' || window.game.py > 1080`, 16);
  await run(`window.__steer = false; window.game.input.steerButtons.left = window.game.input.steerButtons.right = false;
    const g = window.game; while (g.state !== 'home') { document.querySelectorAll('#revealDone, #againBtn').forEach((b) => b.click()); g.input.requestChute?.(); await window.__wait(200); }
    await window.__wait(800); document.querySelectorAll('#modalButtons button').forEach((b) => b.click());`);
}

// 9. Merging four Epics in the cauldron into a Legendary.
if (want('merge')) {
  await run(`${g} window.__hideBots = true; while (g.state !== 'home') await window.__wait(100);
    s.inventory.push(...['Pizzarotto Pellicano', 'Ninja Macchiatino', 'Trombetta Tucano', 'Ninja Macchiatino'].map((name) => ({ name, rarity: 3 })));
    const face = Math.atan2(2.8, -2.4);
    g.px = 6.9; g.pz = -4.5; g.facing = face; g.camYaw = face + Math.PI + 0.35; g.camPitch = 0.3; g.lastOrbitAt = g.time;
    await window.__wait(1400);`);
  await take(
    'merge',
    `${g} await window.__wait(300); g.mergeAll(3);
     while (!document.getElementById('cardReveal') || document.getElementById('cardReveal').classList.contains('hidden')) await window.__wait(30);
     window.__revealAt = window.__v(); await window.__wait(700); document.getElementById('flipAllBtn')?.click();`,
    `window.__revealAt && window.__v() - window.__revealAt > 3800`,
    9,
  );
  await run(`window.__revealAt = 0; document.getElementById('revealDone')?.click(); await window.__wait(600); document.querySelectorAll('#modalButtons button').forEach((b) => b.click());`);
}

// 10. A rebirth at the station: the pillar of light, the banner and fireworks.
if (want('rebirth')) {
  await run(`${g} window.__hideBots = true; while (g.state !== 'home') await window.__wait(100);
    s.cannon = 45; g.px = -9; g.pz = -6.4; g.facing = Math.PI; g.camYaw = 0.3; g.camPitch = 0.22; g.lastOrbitAt = g.time;
    await window.__wait(1400);`);
  await take('rebirth', `${g} await window.__wait(300); g.doRebirth();`, 'false', 4.5);
}

ws.close();
edge.kill();
process.exit(0);
