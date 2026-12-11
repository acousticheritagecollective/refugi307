// Procedural, tileable textures for Refugi 307, generated on <canvas> at load time.
// Visual references: hand-picked sandstone/clay vaults (warm ochre), lower walls lined with
// thin Catalan brick (red brick and whitewashed brick), compacted dusty floor.
import * as THREE from 'three';

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Tileable value-noise fBm field of size n x n (values ~0..1)
function fbm(n, seed, baseCells = 4, octaves = 5, gain = 0.5) {
  const r = rng(seed);
  const out = new Float32Array(n * n);
  let amp = 1, total = 0;
  for (let o = 0; o < octaves; o++) {
    const L = baseCells << o;
    const lat = new Float32Array(L * L);
    for (let i = 0; i < lat.length; i++) lat[i] = r();
    const cell = n / L;
    for (let y = 0; y < n; y++) {
      const gy = y / cell, y0 = Math.floor(gy), fy = gy - y0;
      const sy = fy * fy * (3 - 2 * fy);
      const ya = (y0 % L) * L, yb = ((y0 + 1) % L) * L;
      for (let x = 0; x < n; x++) {
        const gx = x / cell, x0 = Math.floor(gx), fx = gx - x0;
        const sx = fx * fx * (3 - 2 * fx);
        const xa = x0 % L, xb = (x0 + 1) % L;
        const a = lat[ya + xa], b = lat[ya + xb], c = lat[yb + xa], d = lat[yb + xb];
        out[y * n + x] += amp * (a + (b - a) * sx + (c - a + (a - b - c + d) * sx) * sy);
      }
    }
    total += amp;
    amp *= gain;
  }
  for (let i = 0; i < out.length; i++) out[i] /= total;
  return out;
}

function toTexture(canvas, srgb) {
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.needsUpdate = true;
  return t;
}

function canvasPair(n) {
  const c = document.createElement('canvas'); c.width = c.height = n;
  const h = document.createElement('canvas'); h.width = h.height = n;
  return [c, h];
}

const mix = (a, b, t) => a + (b - a) * t;
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

// Hand-excavated rock (sandstone / clay "sauló"), with pick marks
export function rockTextures(n = 512) {
  const [c, h] = canvasPair(n);
  const base = fbm(n, 11, 4, 6, 0.55);
  const fine = fbm(n, 23, 32, 3, 0.5);
  const ridge = fbm(n, 37, 8, 4, 0.5);
  // pick marks: short gouges in a height buffer
  const marks = new Float32Array(n * n);
  const r = rng(99);
  for (let k = 0; k < 420; k++) {
    const cx = r() * n, cy = r() * n;
    const ang = (r() - 0.5) * 1.4 + (r() < 0.5 ? 0.6 : -0.6);
    const len = 10 + r() * 22, wid = 3 + r() * 5, depth = 0.25 + r() * 0.35;
    const ca = Math.cos(ang), sa = Math.sin(ang);
    const R = Math.ceil(len + wid);
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
      const u = dx * ca + dy * sa, v = -dx * sa + dy * ca;
      if (Math.abs(u) > len || Math.abs(v) > wid) continue;
      const fall = (1 - (u / len) ** 2) * (1 - (v / wid) ** 2);
      const px = ((Math.floor(cx + dx) % n) + n) % n, py = ((Math.floor(cy + dy) % n) + n) % n;
      marks[py * n + px] = Math.max(marks[py * n + px], fall * depth);
    }
  }
  const ci = c.getContext('2d').createImageData(n, n);
  const hi = h.getContext('2d').createImageData(n, n);
  for (let i = 0; i < n * n; i++) {
    const rid = 1 - Math.abs(ridge[i] * 2 - 1);
    const H = clamp01(0.5 * base[i] + 0.25 * rid + 0.15 * fine[i] - 0.2 * marks[i] + 0.1);
    // ochre sandstone palette
    const t = clamp01(base[i] * 1.3 - 0.15);
    let R = mix(108, 186, t), G = mix(88, 158, t), B = mix(62, 112, t);
    const shade = 0.78 + 0.35 * H + (fine[i] - 0.5) * 0.18;
    R *= shade; G *= shade; B *= shade;
    // occasional reddish / pale clay veins
    const vein = clamp01((ridge[i] - 0.62) * 6);
    R = mix(R, 170, vein * 0.35); G = mix(G, 112, vein * 0.35); B = mix(B, 70, vein * 0.35);
    ci.data[i * 4] = R; ci.data[i * 4 + 1] = G; ci.data[i * 4 + 2] = B; ci.data[i * 4 + 3] = 255;
    const hv = H * 255;
    hi.data[i * 4] = hi.data[i * 4 + 1] = hi.data[i * 4 + 2] = hv; hi.data[i * 4 + 3] = 255;
  }
  c.getContext('2d').putImageData(ci, 0, 0);
  h.getContext('2d').putImageData(hi, 0, 0);
  return { map: toTexture(c, true), height: toTexture(h, false) };
}

// Thin Catalan brick (~24 x 5 cm faces), 1 texture = 1 m x 1 m
export function brickTextures(n = 512) {
  const [c, h] = canvasPair(n);
  const cx = c.getContext('2d'), hx = h.getContext('2d');
  const r = rng(7);
  const noise = fbm(n, 5, 16, 4, 0.55);
  const courses = 16, perRow = 4;
  const ch = n / courses, bw = n / perRow, mortar = 5;
  // mortar
  cx.fillStyle = 'rgb(150,138,120)'; cx.fillRect(0, 0, n, n);
  hx.fillStyle = 'rgb(40,40,40)'; hx.fillRect(0, 0, n, n);
  for (let row = 0; row < courses; row++) {
    const off = (row % 2) * bw * 0.5 + (r() - 0.5) * 6;
    for (let k = -1; k <= perRow; k++) {
      const x0 = k * bw + off + mortar * 0.5, y0 = row * ch + mortar * 0.5;
      const w = bw - mortar + (r() - 0.5) * 4, hh = ch - mortar;
      const tone = r();
      let R, G, B;
      if (tone < 0.12) { R = 92; G = 46; B = 32; }          // dark / sooty
      else if (tone < 0.22) { R = 186; G = 122; B = 84; }   // pale
      else { R = mix(132, 176, r()); G = mix(58, 86, r()); B = mix(36, 52, r()); }
      const draw = (xx) => {
        cx.fillStyle = `rgb(${R | 0},${G | 0},${B | 0})`;
        cx.fillRect(xx, y0, w, hh);
        const hv = 170 + r() * 60;
        hx.fillStyle = `rgb(${hv | 0},${hv | 0},${hv | 0})`;
        hx.fillRect(xx, y0, w, hh);
      };
      draw(x0);
      if (x0 + w > n) draw(x0 - n);
      if (x0 < 0) draw(x0 + n);
    }
  }
  // grime + chipped edges via noise
  const ci = cx.getImageData(0, 0, n, n), hi = hx.getImageData(0, 0, n, n);
  for (let i = 0; i < n * n; i++) {
    const g = 0.78 + noise[i] * 0.4;
    ci.data[i * 4] *= g; ci.data[i * 4 + 1] *= g; ci.data[i * 4 + 2] *= g;
    hi.data[i * 4] = hi.data[i * 4 + 1] = hi.data[i * 4 + 2] = clamp01(hi.data[i * 4] / 255 * (0.8 + noise[i] * 0.35)) * 255;
  }
  cx.putImageData(ci, 0, 0); hx.putImageData(hi, 0, 0);
  return { map: toTexture(c, true), height: toTexture(h, false) };
}

// Compacted dusty floor, 1 texture = 2 m
export function floorTextures(n = 512) {
  const [c, h] = canvasPair(n);
  const a = fbm(n, 41, 4, 6, 0.55), b = fbm(n, 43, 64, 2, 0.5);
  const r = rng(3);
  const ci = c.getContext('2d').createImageData(n, n), hi = h.getContext('2d').createImageData(n, n);
  for (let i = 0; i < n * n; i++) {
    const t = clamp01(a[i] * 1.4 - 0.2);
    let R = mix(88, 140, t), G = mix(72, 116, t), B = mix(54, 86, t);
    const s = 0.85 + (b[i] - 0.5) * 0.5;
    ci.data[i * 4] = R * s; ci.data[i * 4 + 1] = G * s; ci.data[i * 4 + 2] = B * s; ci.data[i * 4 + 3] = 255;
    const hv = clamp01(0.6 * a[i] + 0.4 * b[i]) * 255;
    hi.data[i * 4] = hi.data[i * 4 + 1] = hi.data[i * 4 + 2] = hv; hi.data[i * 4 + 3] = 255;
  }
  // pebbles
  for (let k = 0; k < 900; k++) {
    const x = (r() * n) | 0, y = (r() * n) | 0, rad = 1 + r() * 2.5;
    for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
      if (dx * dx + dy * dy > rad * rad) continue;
      const i = (((y + dy + n) % n) * n + ((x + dx + n) % n));
      const v = 120 + r() * 60;
      ci.data[i * 4] = v; ci.data[i * 4 + 1] = v * 0.86; ci.data[i * 4 + 2] = v * 0.7;
      hi.data[i * 4] = hi.data[i * 4 + 1] = hi.data[i * 4 + 2] = 230;
    }
  }
  c.getContext('2d').putImageData(ci, 0, 0); h.getContext('2d').putImageData(hi, 0, 0);
  return { map: toTexture(c, true), height: toTexture(h, false) };
}

// Low-frequency tileable mask noise (R) used to vary lining, whitewash and grime by zone
export function maskTexture(n = 256) {
  const c = document.createElement('canvas'); c.width = c.height = n;
  const a = fbm(n, 77, 3, 4, 0.5), b = fbm(n, 78, 5, 3, 0.5), d = fbm(n, 79, 8, 3, 0.5);
  const ci = c.getContext('2d').createImageData(n, n);
  for (let i = 0; i < n * n; i++) {
    ci.data[i * 4] = a[i] * 255; ci.data[i * 4 + 1] = b[i] * 255; ci.data[i * 4 + 2] = d[i] * 255; ci.data[i * 4 + 3] = 255;
  }
  c.getContext('2d').putImageData(ci, 0, 0);
  return toTexture(c, false);
}

export function glowTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, 'rgba(255,236,200,1)');
  grd.addColorStop(0.12, 'rgba(255,200,130,0.85)');
  grd.addColorStop(0.35, 'rgba(255,150,70,0.22)');
  grd.addColorStop(1, 'rgba(255,120,40,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
