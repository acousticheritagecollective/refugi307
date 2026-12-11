// In-world signs for the 10 spaces of the MUHBA plan ("Plànol del Refugi 307").
// Positions were obtained by registering the plan image onto the model footprint
// (see assets/spaces.json, model coordinates in metres). Each sign is snapped to the
// nearest walkable point and fades in when the visitor walks close to it.
import * as THREE from 'three';
import { clearance, coarseIndex } from './world.js';

const BONE = '#ece6da', ORANGE = '#f0552d';
const SIGN_W = 1.6;           // metres
const SIGN_Y = 1.72;          // height of the sign centre
const SHOW_NEAR = 5.5, HIDE_FAR = 8.5; // walking distance (m) for fade in / out

function snap(nav, x, z, minClear = 0.45, maxR = 7) {
  if (clearance(nav, x, z) >= minClear) return [x, z];
  let best = null, bd = Infinity;
  const steps = Math.ceil(maxR / nav.cell);
  for (let dj = -steps; dj <= steps; dj += 1) for (let di = -steps; di <= steps; di += 1) {
    const px = x + di * nav.cell, pz = z + dj * nav.cell;
    const d2 = di * di + dj * dj;
    if (d2 >= bd || d2 > steps * steps) continue;
    if (clearance(nav, px, pz) >= minClear) { bd = d2; best = [px, pz]; }
  }
  return best || [x, z];
}

function wrapLines(ctx, text, maxW) {
  const words = text.split(' '); const lines = []; let cur = '';
  for (const w of words) {
    const t = cur ? cur + ' ' + w : w;
    if (ctx.measureText(t).width > maxW && cur) { lines.push(cur); cur = w; } else cur = t;
  }
  if (cur) lines.push(cur);
  return lines;
}

function drawSign(sp) {
  const W = 1024, H = 320;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  // translucent plate with orange edge, like the shelter's corten & stencil signage
  const grd = g.createLinearGradient(0, 0, W, 0);
  grd.addColorStop(0, 'rgba(10,6,4,0.82)'); grd.addColorStop(1, 'rgba(10,6,4,0.55)');
  g.fillStyle = grd; g.fillRect(0, 0, W, H);
  g.fillStyle = ORANGE; g.fillRect(0, 0, 10, H);
  g.strokeStyle = 'rgba(236,230,218,0.25)'; g.lineWidth = 2; g.strokeRect(1, 1, W - 2, H - 2);
  // number disc
  const cx = 120, cy = H / 2;
  g.fillStyle = ORANGE; g.beginPath(); g.arc(cx, cy, 78, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#0b0806'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = `700 ${sp.n >= 10 ? 88 : 108}px "Stardos Stencil", Impact, serif`;
  g.fillText(String(sp.n), cx, cy + 6);
  // English name (stencil), auto-fit up to 2 lines
  g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  const x0 = 236, maxW = W - x0 - 36;
  let size = 92, lines;
  for (; size >= 48; size -= 4) {
    g.font = `700 ${size}px "Stardos Stencil", Impact, serif`;
    lines = wrapLines(g, sp.en.toUpperCase(), maxW);
    if (lines.length <= 2) break;
  }
  const lh = size * 0.98;
  const subSize = 30;
  const blockH = lines.length * lh + subSize + 18;
  let y = (H - blockH) / 2 + size * 0.82;
  g.fillStyle = BONE;
  for (const l of lines) { g.fillText(l, x0, y); y += lh; }
  // original Catalan name from the plan
  g.font = `400 ${subSize}px "IBM Plex Mono", monospace`;
  g.fillStyle = 'rgba(236,230,218,0.62)';
  let sub = sp.ca;
  while (g.measureText(sub).width > maxW && sub.length > 4) sub = sub.slice(0, -2);
  if (sub !== sp.ca) sub = sub.trimEnd() + '…';
  g.fillText(sub, x0, y - lh + size * 0.18 + subSize + 14);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return { tex: t, aspect: H / W };
}

export async function buildSpaces(scene, world, list) {
  try {
    await Promise.all([
      document.fonts.load('700 80px "Stardos Stencil"'),
      document.fonts.load('400 30px "IBM Plex Mono"'),
    ]);
  } catch (e) { /* fall back to system fonts */ }
  const signs = [];
  for (const sp of list) {
    const [x, z] = snap(world.nav, sp.x, sp.z);
    const { tex, aspect } = drawSign(sp);
    const mat = new THREE.MeshBasicMaterial({
      map: tex, transparent: true, opacity: 0, depthTest: false, depthWrite: false, fog: false, toneMapped: false, side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(SIGN_W, SIGN_W * aspect), mat);
    mesh.position.set(x, SIGN_Y, z);
    mesh.renderOrder = 10; mesh.visible = false;
    scene.add(mesh);
    signs.push({ ...sp, x, z, mesh, cell: coarseIndex(world.nav, world.coarse, x, z), cur: 0 });
  }
  return signs;
}

// call every frame after the geodesic field around the visitor has been updated
export function updateSpaces(signs, world, camera, dt, enabled = true) {
  const C = world.coarse;
  for (const s of signs) {
    const eu = Math.hypot(s.x - camera.position.x, s.z - camera.position.z);
    const geo = s.cell >= 0 ? C.dist[s.cell] : 1e9;
    const d = Math.max(eu, Math.min(geo, 1e9));
    let target = enabled ? 1 - smooth(SHOW_NEAR, HIDE_FAR, d) : 0;
    target *= 0.35 + 0.65 * smooth(0.35, 1.3, eu); // soften when standing right under it
    s.cur += (target - s.cur) * Math.min(1, dt * 3.5);
    const m = s.mesh;
    m.visible = s.cur > 0.01;
    if (!m.visible) continue;
    m.material.opacity = s.cur;
    m.rotation.y = Math.atan2(camera.position.x - s.x, camera.position.z - s.z);
    m.position.y = SIGN_Y + (1 - s.cur) * -0.08;
  }
}

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
