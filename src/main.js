import * as THREE from 'three';
import { buildWorld, geodesicFrom, clearance, toPlan } from './world.js';
import { ShelterAudio } from './audio.js';
import { buildSpaces, updateSpaces } from './spaces.js';
import { ExitProjections } from './slides.js';
import { STRINGS, initialLang, applyLang } from './i18n.js';

const $ = (s) => document.querySelector(s);
const ui = {
  intro: $('#intro'), enter: $('#enter'), status: $('#status'), hud: $('#hud'),
  listen: $('#listen'), listenLabel: $('#listen .label'), caption: $('#caption'),
  map: $('#minimap'), hint: $('#hint'), canvas: $('#scene'), stick: $('#stick'), knob: $('#stick .knob'),
};

// ---------- assets (embedded via assets.js for file://, else fetched from ./assets) ----------
function b64ToBuf(b64) {
  const bin = atob(b64); const u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return u.buffer;
}
async function getAssets() {
  const E = window.R307_ASSETS;
  if (E) return {
    model: E.gltf, ir: b64ToBuf(E.ir), steps: b64ToBuf(E.steps),
    voices: { en: b64ToBuf(E.voice), ca: b64ToBuf(E.voiceCa) },
    stepsMeta: E.stepsMeta, cues: { en: E.cues, ca: E.cuesCa }, spaces: E.spaces, exits: E.exits,
  };
  const j = async (u) => (await fetch(u)).json();
  return {
    model: 'assets/refugi307.gltf', ir: 'assets/ir_tunel03_stereo.wav', steps: 'assets/steps.wav',
    voices: { en: 'assets/narration.mp3', ca: 'assets/narration_ca.mp3' }, stepsMeta: await j('assets/steps.json'),
    cues: { en: await j('assets/narration_cues.json'), ca: await j('assets/narration_ca_cues.json') },
    spaces: await j('assets/spaces.json'), exits: await j('assets/exits.json'),
  };
}

// ---------- renderer / scene ----------
const renderer = new THREE.WebGLRenderer({ canvas: ui.canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x030201);
scene.fog = new THREE.FogExp2(0x060403, 0.055);
const camera = new THREE.PerspectiveCamera(72, innerWidth / innerHeight, 0.05, 120);
camera.rotation.order = 'YXZ';
scene.add(new THREE.HemisphereLight(0x4a3a2c, 0x120c08, 0.12));
const carry = new THREE.PointLight(0xffc48a, 0.7, 6, 2); // faint ambient bounce around the visitor
scene.add(carry);

const POOL = matchMedia('(pointer: coarse)').matches ? 6 : 10;
const pool = [];
for (let i = 0; i < POOL; i++) {
  const l = new THREE.PointLight(0xffb878, 0, 12, 2);
  l.userData = { lamp: -1, cur: 0 };
  scene.add(l); pool.push(l);
}
const LAMP_CD = 4.2;

addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  drawMapBase();
});

// ---------- state ----------
const audio = new ShelterAudio();
let world = null, assets = null, cues = [], cuesByLang = {}, signs = null, projections = null, signsAllowed = true;
const player = { x: 0, z: 0, yaw: 0, pitch: 0, vx: 0, vz: 0, traveled: 0, phase: 0, stepIdx: 0, idle: 0 };
const EYE = 1.6, RADIUS = 0.32;
let running = false, locked = false, started = false;
const keys = {};
const touchMove = { x: 0, y: 0, id: null, ox: 0, oy: 0 };
let lookTouch = null;

// ---------- language ----------
let lang = initialLang();
let enterState = 'loading', statusKey = 'preparing', statusExtra = '';
const T = (k) => STRINGS[lang][k] ?? STRINGS.en[k] ?? k;
function setStatus(k, extra = '') { statusKey = k; statusExtra = extra; ui.status.textContent = T(k) + extra; }
function setEnter(k) { enterState = k; ui.enter.querySelector('.label').textContent = T(k); }
function setLang(l) {
  if (!STRINGS[l]) return;
  const changed = l !== lang; lang = l;
  applyLang(lang);
  setStatus(statusKey, statusExtra); setEnter(enterState);
  ui.listenLabel.textContent = T(audio.voice.playing ? 'mute' : 'listen');
  cues = cuesByLang[lang] || [];
  lastCue = -1;
  if (changed && audio.ready) { audio.setLanguage(lang); setListen(false); }
}
document.querySelectorAll('.lang button').forEach((b) => b.addEventListener('click', (e) => {
  e.stopPropagation(); b.blur(); setLang(b.dataset.lang);
}));
applyLang(lang); setStatus('preparing'); setEnter('loading');

// ---------- loading ----------
(async function boot() {
  try {
    assets = await getAssets();
    cuesByLang = { en: splitCues(assets.cues.en || []), ca: splitCues(assets.cues.ca || []) };
    cues = cuesByLang[lang];
    world = await buildWorld(scene, assets.model, (s) => setStatus(s));
    player.x = world.start.x; player.z = world.start.z; player.yaw = world.start.yaw;
    setStatus('placing');
    signs = await buildSpaces(scene, world, assets.spaces || []);
    projections = new ExitProjections(scene, world, assets.exits || []);
    drawMapBase();
    setStatus('ready');
    ui.enter.disabled = false;
    setEnter('enter');
    document.body.classList.add('ready');
  } catch (e) {
    console.error(e);
    setStatus('failed', e.message);
  }
})();

// split long sentences into readable caption chunks with proportional timing
function splitCues(raw) {
  const out = [];
  for (const [t0, t1, text] of raw) {
    const parts = []; let cur = '';
    for (const w of text.split(/(?<=,)\s+|\s+(?=including|com ara)|(?<=:)\s+/)) {
      if ((cur + ' ' + w).trim().length > 115 && cur) { parts.push(cur.trim()); cur = w; } else cur = (cur + ' ' + w).trim();
    }
    if (cur) parts.push(cur);
    const total = parts.reduce((a, p) => a + p.length, 0);
    let t = t0;
    for (const p of parts) { const d = (t1 - t0) * (p.length / total); out.push([t, t + d, p]); t += d; }
  }
  return out;
}

// ---------- enter / pause ----------
const isTouch = matchMedia('(pointer: coarse)').matches;
ui.enter.addEventListener('click', async () => {
  if (!world) return;
  if (!audio.ready) {
    setEnter('opening');
    await audio.init(assets, lang);
    audio.onVoiceEnd = () => setListen(false);
  }
  await audio.resume();
  projections?.load(); // archival photos for the exits, loaded in the background
  started = true;
  ui.intro.classList.add('hidden'); ui.hud.classList.remove('hidden');
  setEnter('resume');
  if (!isTouch) ui.canvas.requestPointerLock?.();
  running = true;
  setTimeout(() => ui.hint.classList.add('fade'), 9000);
});

document.addEventListener('pointerlockchange', () => {
  locked = document.pointerLockElement === ui.canvas;
  if (!locked && started && !isTouch) pause();
});
function pause() {
  running = false;
  ui.intro.classList.remove('hidden');
  document.body.classList.add('paused');
}
ui.canvas.addEventListener('click', () => { if (started && !locked && !isTouch) ui.canvas.requestPointerLock?.(); });
$('#pausebtn')?.addEventListener('click', pause);

// ---------- Listen / Mute ----------
function setListen(on) {
  ui.listen.classList.toggle('on', on);
  ui.listen.setAttribute('aria-pressed', on);
  ui.listenLabel.textContent = T(on ? 'mute' : 'listen');
  if (!on) ui.caption.classList.remove('show');
}
ui.listen.addEventListener('click', (e) => {
  e.stopPropagation();
  ui.listen.blur(); // so the Space bar shortcut doesn't also re-trigger the focused button
  if (!audio.ready) return;
  if (audio.voice.playing) { audio.mute(); setListen(false); } else { audio.listen(); setListen(true); }
});

// ---------- input ----------
addEventListener('keydown', (e) => {
  keys[e.code] = true;
  if (!started) return;
  if (e.code === 'KeyL' || e.code === 'Space') { ui.listen.click(); e.preventDefault(); }
  if (e.code === 'KeyM') ui.map.classList.toggle('hidden');
});
addEventListener('keyup', (e) => (keys[e.code] = false));
addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
document.addEventListener('mousemove', (e) => {
  if (!locked) return;
  player.yaw -= e.movementX * 0.0022;
  player.pitch = Math.max(-1.3, Math.min(1.3, player.pitch - e.movementY * 0.0022));
});

// touch: left half = joystick, right half = look
ui.canvas.addEventListener('touchstart', (e) => {
  if (!running) return;
  for (const t of e.changedTouches) {
    if (t.clientX < innerWidth * 0.45 && touchMove.id === null) {
      touchMove.id = t.identifier; touchMove.ox = t.clientX; touchMove.oy = t.clientY;
      ui.stick.style.left = t.clientX + 'px'; ui.stick.style.top = t.clientY + 'px'; ui.stick.classList.add('show');
    } else if (!lookTouch) lookTouch = { id: t.identifier, x: t.clientX, y: t.clientY };
  }
  e.preventDefault();
}, { passive: false });
ui.canvas.addEventListener('touchmove', (e) => {
  for (const t of e.changedTouches) {
    if (t.identifier === touchMove.id) {
      let dx = t.clientX - touchMove.ox, dy = t.clientY - touchMove.oy;
      const m = Math.hypot(dx, dy), R = 55;
      if (m > R) { dx *= R / m; dy *= R / m; }
      touchMove.x = dx / R; touchMove.y = dy / R;
      ui.knob.style.transform = `translate(${dx}px, ${dy}px)`;
    } else if (lookTouch && t.identifier === lookTouch.id) {
      player.yaw -= (t.clientX - lookTouch.x) * 0.005;
      player.pitch = Math.max(-1.3, Math.min(1.3, player.pitch - (t.clientY - lookTouch.y) * 0.005));
      lookTouch.x = t.clientX; lookTouch.y = t.clientY;
    }
  }
  e.preventDefault();
}, { passive: false });
const endTouch = (e) => {
  for (const t of e.changedTouches) {
    if (t.identifier === touchMove.id) {
      touchMove.id = null; touchMove.x = touchMove.y = 0; ui.stick.classList.remove('show'); ui.knob.style.transform = '';
    } else if (lookTouch && t.identifier === lookTouch.id) lookTouch = null;
  }
};
ui.canvas.addEventListener('touchend', endTouch); ui.canvas.addEventListener('touchcancel', endTouch);

// ---------- movement ----------
function canStand(x, z) { return clearance(world.nav, x, z) >= RADIUS; }
function updatePlayer(dt) {
  let fx = 0, fz = 0;
  if (keys.KeyW || keys.ArrowUp) fz -= 1;
  if (keys.KeyS || keys.ArrowDown) fz += 1;
  if (keys.KeyA || keys.ArrowLeft) fx -= 1;
  if (keys.KeyD || keys.ArrowRight) fx += 1;
  fx += touchMove.x; fz += touchMove.y;
  const m = Math.hypot(fx, fz); if (m > 1) { fx /= m; fz /= m; }
  const run = keys.ShiftLeft || keys.ShiftRight || Math.hypot(touchMove.x, touchMove.y) > 0.95;
  const speed = run ? 2.5 : 1.35;
  const c = Math.cos(player.yaw), s = Math.sin(player.yaw);
  const tx = (fx * c + fz * s) * speed, tz = (-fx * s + fz * c) * speed;
  const k = Math.min(1, dt * 7);
  player.vx += (tx - player.vx) * k; player.vz += (tz - player.vz) * k;

  const ox = player.x, oz = player.z;
  let nx = player.x + player.vx * dt, nz = player.z + player.vz * dt;
  if (canStand(nx, nz)) { player.x = nx; player.z = nz; }
  else if (canStand(nx, player.z)) { player.x = nx; player.vz *= 0.5; }
  else if (canStand(player.x, nz)) { player.z = nz; player.vx *= 0.5; }
  else { player.vx *= 0.2; player.vz *= 0.2; }
  const moved = Math.hypot(player.x - ox, player.z - oz);

  // footsteps locked to stride length; head bob follows the same phase
  const stride = run ? 0.92 : 0.72;
  if (moved > 0.0005) {
    player.traveled += moved; player.idle = 0;
    const idx = Math.floor(player.traveled / stride);
    if (idx !== player.stepIdx) { player.stepIdx = idx; audio.step(run ? 1 : 0.85); }
  } else {
    player.idle += dt;
    // settle step when stopping mid-stride
    const frac = (player.traveled / stride) % 1;
    if (player.idle > 0.12 && player.idle - dt <= 0.12 && frac > 0.35) {
      audio.step(0.5); player.traveled = Math.ceil(player.traveled / stride) * stride; player.stepIdx = Math.floor(player.traveled / stride);
    }
  }
  const sp = Math.hypot(player.vx, player.vz);
  const phase = (player.traveled / stride) * Math.PI;
  const bob = (Math.abs(Math.sin(phase)) - 1) * 0.028 * Math.min(1, sp / 1.3);
  camera.position.set(player.x, EYE + bob, player.z);
  camera.rotation.set(player.pitch, player.yaw, Math.sin(phase) * 0.004 * Math.min(1, sp));
  carry.position.set(player.x, 1.5, player.z);
}

// ---------- lights: nearest lamps by walking distance ----------
let geoTimer = 0;
function updateLights(dt) {
  geoTimer -= dt;
  const C = world.coarse;
  if (geoTimer <= 0) { geodesicFrom(world.nav, C, player.x, player.z, 26); geoTimer = 0.2; }
  const ranked = [];
  world.lampCells.forEach((cell, i) => {
    if (cell < 0) return;
    const p = world.lamps[i];
    const g = Math.max(C.dist[cell], Math.hypot(p.x - player.x, p.z - player.z));
    if (g < 22) ranked.push([g, i]);
  });
  ranked.sort((a, b) => a[0] - b[0]);
  const want = new Map(ranked.slice(0, POOL).map(([g, i]) => [i, g]));
  // keep lights that still point to a wanted lamp
  const free = [];
  for (const l of pool) {
    if (want.has(l.userData.lamp)) continue;
    if (l.userData.cur > 0.02) { l.userData.cur *= Math.max(0, 1 - dt * 8); l.intensity = l.userData.cur * LAMP_CD; continue; }
    free.push(l);
  }
  for (const [i] of want) {
    if (pool.some((l) => l.userData.lamp === i)) continue;
    const l = free.pop(); if (!l) break;
    l.userData.lamp = i; l.userData.cur = 0; l.position.copy(world.lamps[i]);
  }
  for (const l of pool) {
    const g = want.get(l.userData.lamp);
    if (g === undefined) continue;
    const target = 1 - smooth(14, 21, g);
    l.userData.cur += (target - l.userData.cur) * Math.min(1, dt * 6);
    // gentle flicker of old wiring
    const fl = 1 + Math.sin(performance.now() * 0.013 + l.userData.lamp * 7.1) * 0.015;
    l.intensity = l.userData.cur * LAMP_CD * fl;
  }
}
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// ---------- minimap ----------
let mapBase = null;
function drawMapBase() {
  if (!world) return;
  const cv = ui.map, dpr = Math.min(devicePixelRatio, 2);
  const w = cv.clientWidth || 260, h = cv.clientHeight || 120;
  cv.width = w * dpr; cv.height = h * dpr;
  const nav = world.nav, rot = world.planRot;
  let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
  const pts = [];
  for (let j = 0; j < nav.H; j += 3) for (let i = 0; i < nav.W; i += 3) if (nav.grid[j * nav.W + i]) {
    const [u, v] = toPlan(rot, nav.ox + i * nav.cell, nav.oz + j * nav.cell);
    pts.push(u, v); minU = Math.min(minU, u); maxU = Math.max(maxU, u); minV = Math.min(minV, v); maxV = Math.max(maxV, v);
  }
  const pad = 8 * dpr;
  const sc = Math.min((cv.width - 2 * pad) / (maxU - minU), (cv.height - 2 * pad) / (maxV - minV));
  const offU = pad + ((cv.width - 2 * pad) - (maxU - minU) * sc) / 2, offV = pad + ((cv.height - 2 * pad) - (maxV - minV) * sc) / 2;
  const off = document.createElement('canvas'); off.width = cv.width; off.height = cv.height;
  const g = off.getContext('2d');
  g.fillStyle = 'rgba(236,230,218,0.8)';
  const r = Math.max(1, nav.cell * 3 * sc);
  for (let k = 0; k < pts.length; k += 2) g.fillRect(offU + (pts[k] - minU) * sc, offV + (pts[k + 1] - minV) * sc, r, r);
  if (signs) {
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `700 ${7 * dpr}px "IBM Plex Mono", monospace`;
    for (const s of signs) {
      const [su, sv] = toPlan(rot, s.x, s.z);
      const px = offU + (su - minU) * sc, py = offV + (sv - minV) * sc;
      g.fillStyle = 'rgba(11,8,6,0.9)'; g.beginPath(); g.arc(px, py, 5.2 * dpr, 0, Math.PI * 2); g.fill();
      g.strokeStyle = '#f0552d'; g.lineWidth = 1 * dpr; g.stroke();
      g.fillStyle = '#ece6da'; g.fillText(String(s.n), px, py + 0.5 * dpr);
    }
  }
  mapBase = { img: off, sc, minU, minV, offU, offV, dpr };
}
function drawMap() {
  if (!mapBase || ui.map.classList.contains('hidden')) return;
  const g = ui.map.getContext('2d'), M = mapBase;
  g.clearRect(0, 0, ui.map.width, ui.map.height);
  g.drawImage(M.img, 0, 0);
  const [u, v] = toPlan(world.planRot, player.x, player.z);
  const x = M.offU + (u - M.minU) * M.sc, y = M.offV + (v - M.minV) * M.sc;
  // heading in plan space
  const dx = -Math.sin(player.yaw), dz = -Math.cos(player.yaw);
  const c = Math.cos(world.planRot.angle), s = Math.sin(world.planRot.angle);
  const hu = dx * c - dz * s, hv = dx * s + dz * c;
  const a = Math.atan2(hv, hu);
  g.save(); g.translate(x, y); g.rotate(a);
  g.fillStyle = 'rgba(240,85,45,0.28)';
  g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, 22 * M.dpr, -0.5, 0.5); g.closePath(); g.fill();
  g.fillStyle = '#f0552d'; g.beginPath(); g.arc(0, 0, 3.2 * M.dpr, 0, Math.PI * 2); g.fill();
  g.restore();
}

// ---------- captions ----------
let lastCue = -1;
function updateCaption() {
  if (!audio.ready || !audio.voice.playing) return;
  const t = audio.voicePosition;
  let idx = -1;
  for (let i = 0; i < cues.length; i++) if (t >= cues[i][0] && t < cues[i][1] + 0.35) { idx = i; break; }
  if (idx !== lastCue) {
    lastCue = idx;
    if (idx >= 0) { ui.caption.textContent = cues[idx][2]; ui.caption.classList.add('show'); }
    else ui.caption.classList.remove('show');
  }
}

// ---------- loop ----------
const clock = new THREE.Clock();
let introT = 0;
function frame() {
  const dt = Math.min(0.05, clock.getDelta());
  if (world) {
    if (running) {
      updatePlayer(dt);
    } else if (!started) {
      // slow look-around behind the title screen
      introT += dt;
      camera.position.set(world.start.x, EYE, world.start.z);
      camera.rotation.set(-0.04 + Math.sin(introT * 0.2) * 0.04, world.start.yaw + Math.sin(introT * 0.12) * 0.35, 0);
      player.x = world.start.x; player.z = world.start.z;
    }
    updateLights(dt);
    // signs stay hidden on the title screen and until the visitor takes the first steps
    if (projections && started) projections.update(dt, player, (ok) => (signsAllowed = ok));
    if (signs) updateSpaces(signs, world, camera, dt, started && player.traveled > 0.6 && signsAllowed);
    drawMap();
    updateCaption();
  }
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// for debugging / screenshots
window.__r307 = { THREE,
  player, camera, get world() { return world; }, get signs() { return signs; }, get projections() { return projections; }, audio, setRunning: (v) => (running = v),
  // headless test helper: walk with given keys for `sec` seconds of simulated time
  simulate(sec, codes = ['KeyW']) { codes.forEach((c) => (keys[c] = true)); for (let t = 0; t < sec; t += 1 / 30) updatePlayer(1 / 30); codes.forEach((c) => (keys[c] = false)); return { x: player.x, z: player.z, traveled: player.traveled, steps: player.stepIdx }; },
};
