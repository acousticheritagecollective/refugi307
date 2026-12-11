// "What was outside": when the visitor reaches one of the three exits onto Carrer Nou de la Rambla,
// archival photos of wartime Barcelona are projected onto the black opening at the end of the
// tunnel, as a looping slideshow with a slow Ken Burns zoom/pan and crossfades. The projection
// covers the whole arch, keeps running while the visitor stays at the exit, and fades away once
// they walk back inside.
import * as THREE from 'three';
import { clearance } from './world.js';

const ENTER_DIST = 3.0;       // m from the tunnel end to start the projection
const LEAVE_DIST = 6.5;       // m back inside to stop it
const MIN_WALKED = 3.0;       // don't fire at the very start (the visit begins at the east exit)
const HOLD = 7.0, FADE = 1.8; // seconds per slide, crossfade length
const ZOOM = 0.08;            // Ken Burns zoom amount over a slide's life
const PAN = 0.55;             // share of the hidden width revealed by the horizontal pan
const CH = 768;               // canvas height (width follows the opening's aspect)

// --- measure the real opening at the end of the tunnel from the 3D model ---------------------
function measureOpening(world, ex) {
  const nav = world.nav, shell = world.shell;
  const ray = new THREE.Raycaster();
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  let dx = ex.dx, dz = ex.dz;
  let cx = ex.x, cz = ex.z;
  // 1) centre line: midpoints of the walkable cross-section 0.4–3 m inside the end, fitted to a line
  for (let iter = 0; iter < 2; iter++) {
    const px = -dz, pz = dx; // perpendicular
    const mids = [];
    for (let s = 0.4; s <= 3.0; s += 0.2) {
      const bx = cx - dx * s, bz = cz - dz * s;
      let l = 0, r = 0;
      while (l < 2.5 && clearance(nav, bx - px * l, bz - pz * l) > 0.02) l += 0.02;
      while (r < 2.5 && clearance(nav, bx + px * r, bz + pz * r) > 0.02) r += 0.02;
      if (l + r > 0.3) mids.push([bx + px * (r - l) / 2, bz + pz * (r - l) / 2]);
    }
    if (mids.length < 3) break;
    let mx = 0, mz = 0; for (const [x, z] of mids) { mx += x; mz += z; } mx /= mids.length; mz /= mids.length;
    let a = 0, b = 0, c = 0; for (const [x, z] of mids) { a += (x - mx) ** 2; b += (x - mx) * (z - mz); c += (z - mz) ** 2; }
    const ang = 0.5 * Math.atan2(2 * b, a - c);
    let nx = Math.cos(ang), nz = Math.sin(ang);
    if (nx * dx + nz * dz < 0) { nx = -nx; nz = -nz; }
    dx = nx; dz = nz;
    // project the old end onto the new centre line
    const t = (cx - mx) * dx + (cz - mz) * dz;
    cx = mx + dx * t; cz = mz + dz * t;
  }
  // 2) where the vault ends along the centre line (vertical ray stops hitting the shell)
  const down = V(0, -1, 0);
  let s = -2.5, lastHit = -2.5;
  for (; s <= 3; s += 0.02) {
    ray.set(V(cx + dx * s, 6, cz + dz * s), down);
    if (ray.intersectObject(shell, false).length) lastHit = s; else if (s > lastHit + 0.3) break;
  }
  const ox = cx + dx * lastHit, oz = cz + dz * lastHit;
  // 3) width and height of the arch just inside the opening
  const ix = ox - dx * 0.12, iz = oz - dz * 0.12, px = -dz, pz = dx;
  const hitDist = (o, dir, fallback) => {
    ray.set(o, dir); ray.far = 4;
    const h = ray.intersectObject(shell, false)[0];
    return h ? h.distance : fallback;
  };
  let L = 0, R = 0;
  for (const y of [0.4, 0.9, 1.3]) {
    L = Math.max(L, hitDist(V(ix, y, iz), V(-px, 0, -pz), 0.8));
    R = Math.max(R, hitDist(V(ix, y, iz), V(px, 0, pz), 0.8));
  }
  const lat = (R - L) / 2;
  const top = 0.3 + hitDist(V(ix + px * lat, 0.3, iz + pz * lat), V(0, 1, 0), 1.9);
  const margin = 0.25;
  return {
    x: ox + px * lat + dx * 0.06, z: oz + pz * lat + dz * 0.06, // just beyond the opening
    dx, dz, width: L + R + margin * 2, height: top + margin + 0.08, bottom: -0.08,
  };
}

export class ExitProjections {
  constructor(scene, world, exits) {
    this.exits = exits.map((e) => ({ ...e, open: measureOpening(world, e) }));
    this.slides = [];
    this.loading = null;
    this.active = -1;   // index of the exit currently projecting (-2 = fading out)
    this.fade = 0;
    this.t = 0;
    this.idx = 0;
    this.motion = [];

    this.canvas = document.createElement('canvas');
    this.ctx = this.canvas.getContext('2d');
    this.tex = null;
    this.mat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, toneMapped: false, fog: false });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.mat);
    this.mesh.visible = false;
    this.mesh.renderOrder = 2;
    scene.add(this.mesh);
    // cold light spilling from the projection onto the tunnel walls and floor
    this.spill = new THREE.PointLight(0xdfe7ff, 0, 6, 2);
    scene.add(this.spill);
  }

  // slides: on http(s) the JPGs load directly; from disk they come embedded in slides.js.
  // Loaded once the visitor enters, to keep the first load light.
  load() {
    if (this.loading) return this.loading;
    this.loading = new Promise(async (resolve) => {
      if (location.protocol.startsWith('http')) {
        try {
          const list = await (await fetch('assets/slides/slides.json')).json();
          this.slides = list.map((e) => ({ src: 'assets/slides/' + e.file, img: null, mean: e.mean ?? 0.45 }));
          this.order = shuffle([...this.slides.keys()]);
          return resolve();
        } catch (e) { /* fall back to the embedded copy */ }
      }
      const done = () => {
        const list = window.R307_SLIDES || [];
        this.slides = list.map((s) => ({ src: s.data || s, img: null, mean: s.mean ?? 0.45 }));
        this.order = shuffle([...this.slides.keys()]);
        resolve();
      };
      if (window.R307_SLIDES) return done();
      const sc = document.createElement('script');
      sc.src = 'slides.js'; sc.async = true;
      sc.onload = done; sc.onerror = () => { console.warn('slides.js not found'); done(); };
      document.head.appendChild(sc);
    });
    return this.loading;
  }

  slideAt(k) { const n = this.order.length; return this.slides[this.order[((k % n) + n) % n]]; }

  async ensureDecoded(k) {
    if (!this.slides.length) return;
    const s = this.slideAt(k);
    if (s.img || s.pending) return;
    s.pending = true;
    const img = new Image(); img.src = s.src;
    try { await img.decode(); } catch (e) { /* drawn once loaded */ }
    s.img = img; s.pending = false;
  }

  motionFor(k) {
    if (!this.motion[k]) this.motion[k] = { zin: Math.random() < 0.7, dir: Math.random() < 0.5 ? 1 : -1, vy: (Math.random() - 0.5) * 0.6 };
    return this.motion[k];
  }

  // cover the whole canvas (no black borders), slow zoom + pan across the part that doesn't fit
  drawSlide(s, k, p, alpha) {
    if (!s || !s.img || !s.img.naturalWidth) return;
    const { width: CW, height: Hc } = this.canvas;
    const iw = s.img.naturalWidth, ih = s.img.naturalHeight;
    const mo = this.motionFor(k);
    const z = 1 + ZOOM * (mo.zin ? p : 1 - p);
    const sc = Math.max(CW / iw, Hc / ih) * z;
    const w = iw * sc, h = ih * sc;
    const sx = w - CW, sy = h - Hc;                // hidden overflow (always >= 0)
    const u = mo.dir > 0 ? p : 1 - p;
    const fx = 0.5 + (u - 0.5) * PAN;              // 0..1 position within the overflow
    const fy = 0.5 + (p - 0.5) * mo.vy * 0.5;
    this.ctx.globalAlpha = alpha;
    this.ctx.drawImage(s.img, -sx * fx, -sy * fy, w, h);
  }

  setupFor(i) {
    const o = this.exits[i].open;
    const H = CH, W = Math.max(256, Math.round(CH * o.width / o.height));
    if (this.canvas.width !== W || this.canvas.height !== H || !this.tex) {
      this.canvas.width = W; this.canvas.height = H;
      this.tex?.dispose();
      this.tex = new THREE.CanvasTexture(this.canvas);
      this.tex.colorSpace = THREE.SRGBColorSpace;
      this.tex.minFilter = THREE.LinearFilter; this.tex.generateMipmaps = false;
      this.mat.map = this.tex; this.mat.needsUpdate = true;
    }
    this.mesh.geometry.dispose();
    this.mesh.geometry = new THREE.PlaneGeometry(o.width, o.height);
    this.mesh.position.set(o.x, o.bottom + o.height / 2, o.z);
    this.mesh.rotation.set(0, Math.atan2(-o.dx, -o.dz), 0); // faces back into the tunnel
    this.spill.position.set(o.x - o.dx * 0.7, 1.1, o.z - o.dz * 0.7);
  }

  start(i) {
    this.active = i;
    this.setupFor(i);
    if (this.fade < 0.01) { this.t = 0; this.idx += 1; }
    this.load().then(() => { this.ensureDecoded(this.idx); this.ensureDecoded(this.idx + 1); });
  }

  update(dt, player, signsEnabledCb) {
    if (!this.exits.length) return;
    let near = -1, nd = Infinity;
    this.exits.forEach((e, i) => { const d = Math.hypot(player.x - e.open.x, player.z - e.open.z); if (d < nd) { nd = d; near = i; } });
    if (this.active < 0) {
      if (nd < ENTER_DIST && player.traveled > MIN_WALKED) this.start(near);
    } else {
      const o = this.exits[this.active].open;
      if (Math.hypot(player.x - o.x, player.z - o.z) > LEAVE_DIST) this.active = -2;
    }
    const target = this.active >= 0 && this.slides.length ? 1 : 0;
    this.fade += (target - this.fade) * Math.min(1, dt * (target ? 1.2 : 1.6));
    if (this.active === -2 && this.fade < 0.01) { this.active = -1; this.fade = 0; }
    this.mesh.visible = this.fade > 0.005 && !!this.tex;
    signsEnabledCb?.(this.fade < 0.05);
    if (!this.mesh.visible) { this.spill.intensity = 0; return; }

    this.t += dt;
    const per = HOLD + FADE;
    if (this.t >= per) { this.t -= per; this.idx++; this.ensureDecoded(this.idx + 1); this.ensureDecoded(this.idx + 2); }
    const cur = this.slideAt(this.idx), nxt = this.slideAt(this.idx + 1);
    // each slide lives FADE (in) + HOLD + FADE (out); its motion runs continuously over that span
    const life = per + FADE;
    const pc = (this.t + FADE) / life, pn = Math.max(0, this.t - HOLD) / life;
    const x = Math.max(0, (this.t - HOLD) / FADE);
    const xf = x * x * (3 - 2 * x);
    const c = this.ctx;
    c.globalAlpha = 1; c.fillStyle = '#000'; c.fillRect(0, 0, this.canvas.width, this.canvas.height);
    this.drawSlide(cur, this.idx, pc, 1);
    if (xf > 0) this.drawSlide(nxt, this.idx + 1, pn, xf);
    c.globalAlpha = 1;
    this.tex.needsUpdate = true;

    const flicker = 0.95 + 0.03 * Math.sin(performance.now() * 0.047) + 0.02 * Math.random();
    this.mat.opacity = this.fade;
    this.mat.color.setScalar(0.9 * flicker);
    const mean = (cur?.mean ?? 0.4) * (1 - xf) + (nxt?.mean ?? 0.4) * xf;
    this.spill.intensity = this.fade * flicker * (0.6 + 2.2 * mean);
  }
}

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) { const k = (Math.random() * (i + 1)) | 0; [a[i], a[k]] = [a[k], a[i]]; }
  return a;
}
