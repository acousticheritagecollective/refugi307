// Builds the walkable Refugi 307 from the glTF survey model.
// The model contains only vaults (normals facing down) and walls — no floor — so the floor is
// generated from the vault footprint, which also gives the walkable grid used for collisions,
// light placement and the minimap.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { rockTextures, brickTextures, floorTextures, maskTexture, glowTexture } from './textures.js';

// Model is ~3.0 m to the crown and ~2.4 m wide; the real shelter is 2.10 m high and 1.5–2 m wide
// with ~400 m of galleries. These factors bring the model to those dimensions.
export const SCALE_XZ = 0.9;
export const SCALE_Y = 0.72;
const CELL = 0.1; // walkable grid resolution (m)

export async function loadModel(source) {
  const loader = new GLTFLoader();
  return new Promise((resolve, reject) => {
    if (typeof source === 'string' && source.trim().startsWith('{')) loader.parse(source, '', resolve, reject);
    else loader.load(source, resolve, undefined, reject);
  });
}

function bakeGeometries(gltf) {
  const root = gltf.scene;
  root.scale.multiply(new THREE.Vector3(SCALE_XZ, SCALE_Y, SCALE_XZ));
  root.updateMatrixWorld(true);
  const geos = [];
  root.traverse((o) => {
    if (!o.isMesh) return;
    let g = o.geometry.clone();
    g.applyMatrix4(o.matrixWorld);
    g = g.index ? g.toNonIndexed() : g;
    for (const k of Object.keys(g.attributes)) if (k !== 'position') g.deleteAttribute(k);
    g.computeVertexNormals();
    geos.push(g);
  });
  const merged = mergeGeometries(geos, false);
  merged.computeBoundingBox();
  const bb = merged.boundingBox;
  const c = new THREE.Vector3((bb.min.x + bb.max.x) / 2, bb.min.y, (bb.min.z + bb.max.z) / 2);
  merged.translate(-c.x, -c.y, -c.z);
  merged.computeBoundingBox();
  return merged;
}

// smooth the faceted vault while keeping real corners (junctions, wall ends) crisp
function smoothShell(geo) {
  const g = toCreasedNormals(geo, THREE.MathUtils.degToRad(38));
  g.computeBoundingBox();
  return g;
}

// --- footprint / walkable grid -------------------------------------------------------------
function rasterTri(grid, W, H, ox, oz, ax, az, bx, bz, cx, cz) {
  const x0 = Math.max(0, Math.floor((Math.min(ax, bx, cx) - ox) / CELL));
  const x1 = Math.min(W - 1, Math.ceil((Math.max(ax, bx, cx) - ox) / CELL));
  const z0 = Math.max(0, Math.floor((Math.min(az, bz, cz) - oz) / CELL));
  const z1 = Math.min(H - 1, Math.ceil((Math.max(az, bz, cz) - oz) / CELL));
  const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
  if (Math.abs(d) < 1e-9) return;
  for (let j = z0; j <= z1; j++) {
    const pz = oz + (j + 0.5) * CELL;
    for (let i = x0; i <= x1; i++) {
      const px = ox + (i + 0.5) * CELL;
      const l1 = ((bz - cz) * (px - cx) + (cx - bx) * (pz - cz)) / d;
      const l2 = ((cz - az) * (px - cx) + (ax - cx) * (pz - cz)) / d;
      if (l1 >= -0.02 && l2 >= -0.02 && l1 + l2 <= 1.02) grid[j * W + i] = 1;
    }
  }
}

function rasterLine(grid, W, H, ox, oz, ax, az, bx, bz) {
  const n = Math.ceil(Math.hypot(bx - ax, bz - az) / (CELL * 0.5)) + 1;
  for (let k = 0; k <= n; k++) {
    const t = k / n;
    const i = Math.floor((ax + (bx - ax) * t - ox) / CELL), j = Math.floor((az + (bz - az) * t - oz) / CELL);
    if (i >= 0 && j >= 0 && i < W && j < H) grid[j * W + i] = 0;
  }
}

// Two-pass chamfer distance transform (in metres) to the nearest non-walkable cell
function distanceField(walk, W, H) {
  const INF = 1e9, a = CELL, b = CELL * Math.SQRT2;
  const d = new Float32Array(W * H);
  for (let i = 0; i < d.length; i++) d[i] = walk[i] ? INF : 0;
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const k = j * W + i; let v = d[k]; if (!v) continue;
    if (i > 0) v = Math.min(v, d[k - 1] + a);
    if (j > 0) {
      v = Math.min(v, d[k - W] + a);
      if (i > 0) v = Math.min(v, d[k - W - 1] + b);
      if (i < W - 1) v = Math.min(v, d[k - W + 1] + b);
    }
    d[k] = v;
  }
  for (let j = H - 1; j >= 0; j--) for (let i = W - 1; i >= 0; i--) {
    const k = j * W + i; let v = d[k]; if (!v) continue;
    if (i < W - 1) v = Math.min(v, d[k + 1] + a);
    if (j < H - 1) {
      v = Math.min(v, d[k + W] + a);
      if (i < W - 1) v = Math.min(v, d[k + W + 1] + b);
      if (i > 0) v = Math.min(v, d[k + W - 1] + b);
    }
    d[k] = v;
  }
  return d;
}

function buildNav(geo) {
  const pos = geo.attributes.position.array;
  const bb = geo.boundingBox;
  const ox = bb.min.x - 1, oz = bb.min.z - 1;
  const W = Math.ceil((bb.max.x - bb.min.x + 2) / CELL), H = Math.ceil((bb.max.z - bb.min.z + 2) / CELL);
  const grid = new Uint8Array(W * H);
  const floorPos = [];
  const tri = new THREE.Triangle(), n = new THREE.Vector3();
  const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3();
  const walls = [];
  for (let i = 0; i < pos.length; i += 9) {
    A.fromArray(pos, i); B.fromArray(pos, i + 3); C.fromArray(pos, i + 6);
    tri.set(A, B, C); tri.getNormal(n);
    if (n.y < -0.3) {
      // vault triangle → floor footprint
      rasterTri(grid, W, H, ox, oz, A.x, A.z, B.x, B.z, C.x, C.z);
      floorPos.push(A.x, 0, A.z, C.x, 0, C.z, B.x, 0, B.z); // reversed winding → faces up
    } else if (Math.abs(n.y) < 0.35 && Math.min(A.y, B.y, C.y) < 1.0) {
      walls.push(A.x, A.z, B.x, B.z, C.x, C.z);
    }
  }
  // walls block movement even where vault overhangs
  for (let i = 0; i < walls.length; i += 6) {
    const p = [[walls[i], walls[i + 1]], [walls[i + 2], walls[i + 3]], [walls[i + 4], walls[i + 5]]];
    let best = [0, 1], bd = -1;
    for (const [a, b] of [[0, 1], [1, 2], [0, 2]]) {
      const dd = Math.hypot(p[a][0] - p[b][0], p[a][1] - p[b][1]);
      if (dd > bd) { bd = dd; best = [a, b]; }
    }
    if (bd > 0.05) rasterLine(grid, W, H, ox, oz, p[best[0]][0], p[best[0]][1], p[best[1]][0], p[best[1]][1]);
  }
  const dist = distanceField(grid, W, H);
  const floorGeo = new THREE.BufferGeometry();
  floorGeo.setAttribute('position', new THREE.Float32BufferAttribute(floorPos, 3));
  floorGeo.computeVertexNormals();
  return { W, H, ox, oz, cell: CELL, grid, dist, floorGeo };
}

// coarse grid for geodesic (walking) distances, used to switch lights on/off realistically
function buildCoarse(nav, f = 5) {
  const W = Math.ceil(nav.W / f), H = Math.ceil(nav.H / f);
  const walk = new Uint8Array(W * H);
  for (let j = 0; j < nav.H; j++) for (let i = 0; i < nav.W; i++)
    if (nav.dist[j * nav.W + i] > 0.15) walk[((j / f) | 0) * W + ((i / f) | 0)] = 1;
  return { W, H, f, size: nav.cell * f, walk, dist: new Float32Array(W * H), queue: new Int32Array(W * H) };
}

export function geodesicFrom(nav, coarse, x, z, maxD) {
  const { W, H, walk, dist, queue, size } = coarse;
  dist.fill(1e9);
  const i0 = Math.floor((x - nav.ox) / size), j0 = Math.floor((z - nav.oz) / size);
  if (i0 < 0 || j0 < 0 || i0 >= W || j0 >= H) return;
  let qh = 0, qt = 0;
  const s = j0 * W + i0; dist[s] = 0; queue[qt++] = s;
  // BFS with 8-neighbourhood (good enough as a walking-distance estimate)
  const nb = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [-1, 1, 1.414], [1, -1, 1.414], [-1, -1, 1.414]];
  while (qh < qt) {
    const k = queue[qh++], i = k % W, j = (k / W) | 0, d0 = dist[k];
    if (d0 > maxD) continue;
    for (const [di, dj, c] of nb) {
      const ii = i + di, jj = j + dj;
      if (ii < 0 || jj < 0 || ii >= W || jj >= H) continue;
      const kk = jj * W + ii;
      if (!walk[kk]) continue;
      const nd = d0 + c * size;
      if (nd < dist[kk] - 1e-4) { dist[kk] = nd; queue[qt++] = kk; if (qt >= queue.length) qt = queue.length - 1; }
    }
  }
}

export function coarseIndex(nav, coarse, x, z) {
  const i = Math.floor((x - nav.ox) / coarse.size), j = Math.floor((z - nav.oz) / coarse.size);
  if (i < 0 || j < 0 || i >= coarse.W || j >= coarse.H) return -1;
  return j * coarse.W + i;
}

export function clearance(nav, x, z) {
  const i = Math.floor((x - nav.ox) / nav.cell), j = Math.floor((z - nav.oz) / nav.cell);
  if (i < 0 || j < 0 || i >= nav.W || j >= nav.H) return 0;
  return nav.dist[j * nav.W + i];
}

// --- bulbs ---------------------------------------------------------------------------------
function placeBulbs(nav, vaultMesh, spacing = 7.5) {
  const { W, H, dist } = nav;
  const cand = [];
  for (let j = 2; j < H - 2; j += 2) for (let i = 2; i < W - 2; i += 2) {
    const v = dist[j * W + i];
    if (v < 0.55) continue;
    let ridge = true;
    for (let dj = -2; dj <= 2 && ridge; dj++) for (let di = -2; di <= 2; di++) {
      if (dist[(j + dj) * W + i + di] > v + 1e-4) { ridge = false; break; }
    }
    // accept "ridge lines" too: max across at least one axis
    if (!ridge) {
      const l = dist[j * W + i - 2], r = dist[j * W + i + 2], u = dist[(j - 2) * W + i], d = dist[(j + 2) * W + i];
      ridge = (v >= l && v >= r) || (v >= u && v >= d);
    }
    if (ridge) cand.push([nav.ox + (i + 0.5) * nav.cell, nav.oz + (j + 0.5) * nav.cell, v]);
  }
  // deterministic shuffle
  let s = 12345; const rnd = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  for (let i = cand.length - 1; i > 0; i--) { const k = Math.floor(rnd() * (i + 1)); [cand[i], cand[k]] = [cand[k], cand[i]]; }
  const chosen = [];
  const hash = new Map(); const hs = spacing;
  const key = (x, z) => `${Math.floor(x / hs)},${Math.floor(z / hs)}`;
  for (const c of cand) {
    let ok = true;
    const gx = Math.floor(c[0] / hs), gz = Math.floor(c[1] / hs);
    for (let a = -1; a <= 1 && ok; a++) for (let b = -1; b <= 1 && ok; b++) {
      const arr = hash.get(`${gx + a},${gz + b}`);
      if (arr) for (const o of arr) if (Math.hypot(o[0] - c[0], o[1] - c[1]) < spacing) { ok = false; break; }
    }
    if (!ok) continue;
    chosen.push(c);
    const k = key(c[0], c[1]); if (!hash.has(k)) hash.set(k, []); hash.get(k).push(c);
  }
  // crown height above each bulb
  const ray = new THREE.Raycaster(); const down = new THREE.Vector3(0, -1, 0);
  const out = [];
  for (const [x, z] of chosen) {
    ray.set(new THREE.Vector3(x, 10, z), down);
    const hit = ray.intersectObject(vaultMesh, false)[0];
    const top = hit ? hit.point.y : 2.1;
    out.push(new THREE.Vector3(x, top, z));
  }
  return out;
}

// --- material ------------------------------------------------------------------------------
function shelterMaterial(tex, nav, distTex) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, metalness: 0, side: THREE.DoubleSide });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, {
      tRock: { value: tex.rock.map }, tRockH: { value: tex.rock.height },
      tBrick: { value: tex.brick.map }, tBrickH: { value: tex.brick.height },
      tFloor: { value: tex.floor.map }, tFloorH: { value: tex.floor.height },
      tMask: { value: tex.mask }, tDist: { value: distTex },
      uDistBox: { value: new THREE.Vector4(nav.ox, nav.oz, nav.W * nav.cell, nav.H * nav.cell) },
      uBump: { value: 1.25 },
    });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWP; varying vec3 vWN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWP = (modelMatrix * vec4(transformed,1.0)).xyz;\nvWN = normalize(mat3(modelMatrix) * objectNormal);');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vWP; varying vec3 vWN;
uniform sampler2D tRock, tRockH, tBrick, tBrickH, tFloor, tFloorH, tMask, tDist;
uniform vec4 uDistBox; uniform float uBump;
float gHeight; float gRough;
vec3 perturbN(vec3 surf_pos, vec3 surf_norm, vec2 dHdxy, float faceDir) {
  vec3 vSigmaX = normalize(dFdx(surf_pos)); vec3 vSigmaY = normalize(dFdy(surf_pos));
  vec3 R1 = cross(vSigmaY, surf_norm); vec3 R2 = cross(surf_norm, vSigmaX);
  float fDet = dot(vSigmaX, R1) * faceDir;
  vec3 vGrad = sign(fDet) * (dHdxy.x * R1 + dHdxy.y * R2);
  return normalize(abs(fDet) * surf_norm - vGrad);
}`)
      .replace('#include <map_fragment>', `
vec3 N = normalize(vWN); N = gl_FrontFacing ? N : -N;
vec3 bw = pow(abs(N), vec3(4.0)); bw /= (bw.x + bw.y + bw.z);
float h = vWP.y;
vec4 mk = texture2D(tMask, vWP.xz / 41.0);
vec4 mk2 = texture2D(tMask, vWP.xz / 9.0 + 0.37);
// rough rock (triplanar)
float rs = 1.0 / 1.5;
vec3 rock = texture2D(tRock, vWP.zy * rs).rgb * bw.x + texture2D(tRock, vWP.xz * rs).rgb * bw.y + texture2D(tRock, vWP.xy * rs).rgb * bw.z;
float rockH = texture2D(tRockH, vWP.zy * rs).r * bw.x + texture2D(tRockH, vWP.xz * rs).r * bw.y + texture2D(tRockH, vWP.xy * rs).r * bw.z;
// close-range detail (dominant projection only)
vec2 duvR = (bw.x > bw.z ? vWP.zy : vWP.xy) * rs * 4.3;
duvR = bw.y > max(bw.x, bw.z) ? vWP.xz * rs * 4.3 : duvR;
float det = texture2D(tRockH, duvR + 0.21).r;
rock *= 0.82 + 0.36 * det;
rockH = rockH * 0.7 + det * 0.3;
// whitewashed / pale-lime vault zones
float washR = smoothstep(0.52, 0.66, mk.g) * (0.55 + 0.45 * mk2.b);
rock = mix(rock, vec3(0.62, 0.58, 0.5) * (0.75 + 0.35 * rockH), washR * 0.8);
// brick lining on lower walls
vec2 bwx = bw.xz / max(bw.x + bw.z, 1e-3);
vec3 brick = texture2D(tBrick, vWP.zy).rgb * bwx.x + texture2D(tBrick, vWP.xy).rgb * bwx.y;
float brickH = texture2D(tBrickH, vWP.zy).r * bwx.x + texture2D(tBrickH, vWP.xy).r * bwx.y;
float washB = smoothstep(0.42, 0.58, mk.b) * smoothstep(0.25, 0.6, mk2.r + 0.3 * brickH);
brick = mix(brick, vec3(0.74, 0.71, 0.64) * (0.7 + 0.4 * brickH), washB * 0.92);
float along = vWP.x * 0.7 + vWP.z * 0.7;
float bt = 1.05 + 0.55 * texture2D(tMask, vec2(along / 6.0, 0.5)).r;
bt = floor(bt / 0.0625) * 0.0625;
float lined = step(0.3, mk.r);
float isWall = 1.0 - smoothstep(0.6, 0.85, abs(N.y));
float brickMask = isWall * lined * (1.0 - smoothstep(bt - 0.01, bt + 0.01, h));
// floor
vec3 flo = texture2D(tFloor, vWP.xz * 0.5).rgb;
float floH = texture2D(tFloorH, vWP.xz * 0.5).r;
float isFloor = smoothstep(0.55, 0.8, N.y) * (1.0 - step(0.05, h));
vec2 duv = (vWP.xz - uDistBox.xy) / uDistBox.zw;
float wd = texture2D(tDist, duv).r * 2.0;   // metres to wall (0..2)
flo *= mix(0.55, 1.0, smoothstep(0.0, 0.45, wd));
vec3 col = mix(rock, brick, brickMask);
gHeight = mix(rockH, brickH, brickMask);
col = mix(col, flo, isFloor); gHeight = mix(gHeight, floH * 0.5, isFloor);
// grime at the foot of walls and soot towards the crown
col *= mix(0.6, 1.0, smoothstep(0.0, 0.35, h)) * mix(1.0, 0.82, smoothstep(1.7, 2.15, h) * (1.0 - washR));
gRough = mix(0.95, 0.82, brickMask);
diffuseColor.rgb *= col;
`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = gRough;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
vec2 dHdxy = vec2(dFdx(gHeight), dFdy(gHeight)) * uBump;
normal = perturbN(-vViewPosition, normal, dHdxy, faceDirection);`);
  };
  return m;
}

export async function buildWorld(scene, modelSource, onStatus = () => {}) {
  onStatus('Loading survey model…');
  const gltf = await loadModel(modelSource);
  onStatus('Building galleries…');
  const geo = bakeGeometries(gltf);
  const nav = buildNav(geo);
  const coarse = buildCoarse(nav);

  // distance-to-wall texture for floor occlusion
  const dt = new Uint8Array(nav.W * nav.H);
  for (let i = 0; i < dt.length; i++) dt[i] = Math.min(255, (nav.dist[i] / 2) * 255);
  const distTex = new THREE.DataTexture(dt, nav.W, nav.H, THREE.RedFormat, THREE.UnsignedByteType);
  distTex.magFilter = THREE.LinearFilter; distTex.minFilter = THREE.LinearFilter; distTex.needsUpdate = true;

  onStatus('Texturing brick and rock…');
  await new Promise((r) => setTimeout(r, 0));
  const tex = { rock: rockTextures(), brick: brickTextures(), floor: floorTextures(), mask: maskTexture() };
  const mat = shelterMaterial(tex, nav, distTex);

  const shell = new THREE.Mesh(smoothShell(geo), mat);
  const floor = new THREE.Mesh(nav.floorGeo, mat);
  scene.add(shell, floor);

  onStatus('Hanging the lamps…');
  const bulbs = placeBulbs(nav, shell);
  const bulbGroup = new THREE.Group();
  const glow = glowTexture();
  const sockGeo = new THREE.CylinderGeometry(0.007, 0.007, 1, 5);
  const sockMat = new THREE.MeshStandardMaterial({ color: 0x1a1612, roughness: 0.6 });
  const bulbGeo = new THREE.SphereGeometry(0.032, 12, 8);
  const bulbMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 2.3, 1.4), toneMapped: true });
  const spriteMat = new THREE.SpriteMaterial({ map: glow, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.9 });
  const lampPos = [];
  for (const b of bulbs) {
    const drop = 0.16;
    const p = new THREE.Vector3(b.x, b.y - drop, b.z);
    lampPos.push(p);
    const cord = new THREE.Mesh(sockGeo, sockMat); cord.scale.y = drop; cord.position.set(b.x, b.y - drop / 2, b.z);
    const bulb = new THREE.Mesh(bulbGeo, bulbMat); bulb.position.copy(p);
    const sp = new THREE.Sprite(spriteMat); sp.position.copy(p); sp.scale.setScalar(0.45);
    bulbGroup.add(cord, bulb, sp);
  }
  scene.add(bulbGroup);
  const lampCells = lampPos.map((p) => coarseIndex(nav, coarse, p.x, p.z));

  // start: east entrance ("Inici de la visita"), the leftmost point when the plan is drawn
  // as in the MUHBA plan (main axis rotated to horizontal)
  const planRot = computePlanRotation(nav);
  const start = findStart(nav, planRot);

  return { nav, coarse, lamps: lampPos, lampCells, start, planRot, shell };
}

// rotation (radians) that turns the model top view (x right, z down) into the MUHBA plan layout
function computePlanRotation(nav) {
  let sx = 0, sz = 0, n = 0;
  const pts = [];
  for (let j = 0; j < nav.H; j += 4) for (let i = 0; i < nav.W; i += 4) if (nav.dist[j * nav.W + i] > 0.2) {
    const x = nav.ox + i * nav.cell, z = nav.oz + j * nav.cell; pts.push([x, z]); sx += x; sz += z; n++;
  }
  const mx = sx / n, mz = sz / n; let cxx = 0, czz = 0, cxz = 0;
  for (const [x, z] of pts) { cxx += (x - mx) ** 2; czz += (z - mz) ** 2; cxz += (x - mx) * (z - mz); }
  const ang = 0.5 * Math.atan2(2 * cxz, cxx - czz); // main axis angle
  // Of the two directions along the main axis, take the one that reproduces the MUHBA plan
  // (comb of side galleries top-left, "Inici de la visita / Entrada est" on the left).
  // Verified offline against the plan: a ~135° counter-clockwise turn of the top view.
  const HINT = -2.361;
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const cands = [-ang, -ang + Math.PI];
  const best = Math.abs(wrap(cands[0] - HINT)) < Math.abs(wrap(cands[1] - HINT)) ? cands[0] : cands[1];
  return { angle: best, cx: mx, cz: mz };
}

export function toPlan(rot, x, z) {
  const c = Math.cos(rot.angle), s = Math.sin(rot.angle);
  return [(x - rot.cx) * c - (z - rot.cz) * s, (x - rot.cx) * s + (z - rot.cz) * c];
}

function findStart(nav, rot) {
  let best = null, bu = Infinity;
  for (let j = 0; j < nav.H; j += 2) for (let i = 0; i < nav.W; i += 2) {
    const d = nav.dist[j * nav.W + i]; if (d < 0.6) continue;
    const x = nav.ox + (i + 0.5) * nav.cell, z = nav.oz + (j + 0.5) * nav.cell;
    const [u] = toPlan(rot, x, z);
    if (u < bu) { bu = u; best = [x, z]; }
  }
  // look direction: towards the mean of walkable cells 3–7 m away
  let ax = 0, az = 0, n = 0;
  for (let j = 0; j < nav.H; j += 2) for (let i = 0; i < nav.W; i += 2) {
    if (nav.dist[j * nav.W + i] < 0.4) continue;
    const x = nav.ox + (i + 0.5) * nav.cell, z = nav.oz + (j + 0.5) * nav.cell;
    const d = Math.hypot(x - best[0], z - best[1]);
    if (d > 3 && d < 7) { ax += x; az += z; n++; }
  }
  const yaw = n ? Math.atan2(-(ax / n - best[0]), -(az / n - best[1])) : 0;
  return { x: best[0], z: best[1], yaw };
}
