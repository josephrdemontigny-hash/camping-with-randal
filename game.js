// Camping with Randal - cozy retro 3D camping sandbox
import * as THREE from './vendor/three.module.min.js';
import { mergeGeometries } from './vendor/BufferGeometryUtils.js';

// ---------------------------------------------------------------- utils
const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
let seed = (Math.random() * 1e9) | 0;
let rng = mulberry32(seed);
const rr = (a, b) => a + (b - a) * rng();
const ri = (a, b) => Math.floor(rr(a, b + 1));
const pick = arr => arr[Math.floor(rng() * arr.length)];
function angDiff(a, b) { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; }

const params = new URLSearchParams(location.search);

// ---------------------------------------------------------------- renderer (clean, full resolution)
const canvas = document.getElementById('gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
const camera = new THREE.OrthographicCamera(-10, 10, 10, -10, 0.5, 400);
let viewH = 20;

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  // fit the campsite: portrait fits the width, landscape fits the height
  const halfW = 13.6;
  viewH = camera.aspect < 1 ? (2 * halfW / camera.aspect) : 27;
  if (world.pad && world.pad.rx > 12 && typeof defaultDist === 'function' && typeof cam !== 'undefined') {
    const nd = defaultDist();
    const prev = cam.distTarget;
    const wasDefault = Math.abs(prev - (zoomLimits.min / 0.55)) < 0.6;
    zoomLimits.min = nd * 0.55;
    zoomLimits.max = nd * 2.1;
    if (wasDefault) { cam.distTarget = nd; cam.dist = nd; }
  }
  updateOrtho();
}
function updateOrtho() {
  const zh = viewH / 2 * (cam.dist / 24), zw = zh * camera.aspect;
  camera.left = -zw; camera.right = zw; camera.top = zh; camera.bottom = -zh; camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
window.addEventListener('orientationchange', () => setTimeout(resize, 250));

// ---------------------------------------------------------------- materials
const matCache = new Map();
function mat(color, o = {}) {
  const key = color + JSON.stringify(o);
  if (matCache.has(key)) return matCache.get(key);
  const m = new THREE.MeshLambertMaterial(Object.assign({ color, flatShading: false }, o));
  matCache.set(key, m);
  return m;
}
const VC_MAT = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: false });

const _c = new THREE.Color();
function paint(geo, color) {
  let g = geo;
  if (!g.index) {
    const n = g.attributes.position.count;
    const idx = n > 65535 ? new Uint32Array(n) : new Uint16Array(n);
    for (let i = 0; i < n; i++) idx[i] = i;
    g.setIndex(new THREE.BufferAttribute(idx, 1));
  }
  _c.set(color);
  const n = g.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { arr[i * 3] = _c.r; arr[i * 3 + 1] = _c.g; arr[i * 3 + 2] = _c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  g.deleteAttribute('uv');
  return g;
}
const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s = new THREE.Vector3();
function xf(geo, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  _e.set(rx, ry, rz); _q.setFromEuler(_e); _m4.compose(_v.set(x, y, z), _q, _s.set(sx, sy, sz));
  geo.applyMatrix4(_m4); return geo;
}
function P(geo, color, x, y, z, rx, ry, rz, sx, sy, sz) { return xf(paint(geo, color), x, y, z, rx, ry, rz, sx, sy, sz); }
function M(geo, color, x = 0, y = 0, z = 0, o = {}) {
  const m = new THREE.Mesh(geo, typeof color === 'object' && color.isMaterial ? color : mat(color, o.mat || {}));
  m.position.set(x, y, z);
  if (o.rx) m.rotation.x = o.rx; if (o.ry) m.rotation.y = o.ry; if (o.rz) m.rotation.z = o.rz;
  m.castShadow = o.cast !== false; m.receiveShadow = o.recv !== false;
  return m;
}
function mergeParts(parts) {
  if (!parts.length) return null;
  const g = mergeGeometries(parts, false);
  parts.forEach(p => p.dispose());
  const m = new THREE.Mesh(g, VC_MAT);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}

// ---------------------------------------------------------------- palette
const C = {
  gravel: 0x8d877c, gravelDark: 0x6f6a61, dirt: 0x7a6248, dirtDark: 0x5e4a35, grass: 0x6d8447, grassDark: 0x526a36, meadow: 0x7d9150,
  forestFloor: 0x4f4636, needle: 0x5a4a34,
  cedar: 0x2f5234, cedarDark: 0x24422a, fir: 0x2b4a3a, firDark: 0x1f3a2d, trunk: 0x5a4030, trunkDark: 0x46301f, bark: 0x6b5544,
  rock: 0x7d7a74, rockDark: 0x5f5d59, moss: 0x5d7a3a,
  water: 0x4f7f8c, waterDeep: 0x3c6675,
  steel: 0x4a4642, steelLight: 0x6a6560, concrete: 0xb3ada2, wood: 0x9a7048, woodDark: 0x6e4d30, plank: 0xa87a4c,
  logEnd: 0xc9a26e, metalBrown: 0x5a3e2a,
  jeep: 0x3a3d40, jeepDark: 0x2a2d30, subaru: 0x8e9296, subaruDark: 0x6e7276, black: 0x1c1c1e, tire: 0x232323, glass: 0x2e3a42,
  red: 0xb8322a, towRed: 0xc8281e,
  fly: 0x4e2e26, flyDark: 0x3d231d, cream: 0xdcc9a0, mesh: 0x2b2b2b, footprint: 0x4b4f45, tarp: 0x5d6b4a, tarpDark: 0x4c593c,
};

// ---------------------------------------------------------------- lights
const hemi = new THREE.HemisphereLight(0xdfe8f0, 0x5a4a36, 0.9);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff0d8, 1.6);
sun.position.set(14, 24, 10);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.radius = 3;
sun.shadow.camera.left = -58; sun.shadow.camera.right = 58; sun.shadow.camera.top = 58; sun.shadow.camera.bottom = -58;
sun.shadow.camera.near = 1; sun.shadow.camera.far = 140;
sun.shadow.bias = -0.0015; sun.shadow.normalBias = 0.03;
scene.add(sun); scene.add(sun.target);
const fireLight = new THREE.PointLight(0xff8a3a, 0, 14, 1.5);
scene.add(fireLight);

// ---------------------------------------------------------------- world state
const world = {
  site: null, weather: 'sunny', variation: 0,
  obstacles: [],
  water: [],
  pad: { x: 0, z: 0, rx: 7, rz: 6 },
  bounds: 15.2,
  anchors: [],
  fire: new THREE.Vector3(), table: { x: 0, z: 0, rot: 0 },
  roadZ: 17.2,
};
let siteGroup = new THREE.Group(); scene.add(siteGroup);
let fireFx = null;

const VARIATIONS = ['Forest gravel pad', 'Lakeside meadow', 'Riverside site', 'Dirt clearing', 'Mountain view'];

function groundTexture(kind) {
  const s = 128;
  const cv = document.createElement('canvas'); cv.width = cv.height = s;
  const g = cv.getContext('2d');
  const base = { gravel: '#8d877c', dirt: '#7a6248', grass: '#6b8246', forest: '#554b39' }[kind] || '#7a6248';
  g.fillStyle = base; g.fillRect(0, 0, s, s);
  const r = mulberry32(1234 + kind.length);
  for (let i = 0; i < 1400; i++) {
    const v = r();
    const shade = v < 0.5 ? 'rgba(0,0,0,' : 'rgba(255,240,210,';
    g.fillStyle = shade + (0.05 + r() * 0.16).toFixed(3) + ')';
    const sz = kind === 'gravel' ? 1 + Math.floor(r() * 2) : 1 + Math.floor(r() * 3);
    g.fillRect(Math.floor(r() * s), Math.floor(r() * s), sz, sz);
  }
  if (kind === 'grass') for (let i = 0; i < 300; i++) { g.fillStyle = 'rgba(40,70,25,0.25)'; g.fillRect(Math.floor(r() * s), Math.floor(r() * s), 1, 2 + Math.floor(r() * 2)); }
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
  t.colorSpace = THREE.SRGBColorSpace;
  t.repeat.set(34, 34);
  return t;
}

function cedarParts(parts, x, z, h, tint) {
  const trunkH = h * 0.35;
  parts.push(P(new THREE.CylinderGeometry(0.16, 0.3, trunkH + 0.5, 5), C.trunkDark, x, (trunkH + 0.5) / 2, z));
  const layers = 5;
  for (let i = 0; i < layers; i++) {
    const t = i / layers;
    const rad = (1.7 - t * 1.25) * (h / 9);
    const y = trunkH + t * (h - trunkH) * 0.95;
    const col = i % 2 ? tint : C.cedarDark;
    parts.push(P(new THREE.ConeGeometry(rad, h * 0.34, 6), col, x, y + h * 0.15, z, 0, i * 0.5, 0));
  }
}
function firParts(parts, x, z, h) {
  parts.push(P(new THREE.CylinderGeometry(0.14, 0.26, h * 0.3, 5), C.trunk, x, h * 0.15, z));
  for (let i = 0; i < 4; i++) {
    const t = i / 4;
    const rad = (1.9 - t * 1.3) * (h / 10);
    parts.push(P(new THREE.ConeGeometry(rad, h * 0.36, 7), i % 2 ? C.fir : C.firDark, x, h * 0.25 + t * h * 0.62 + h * 0.12, z, 0, i * 0.7, 0));
  }
}
function alderParts(parts, x, z, h) {
  parts.push(P(new THREE.CylinderGeometry(0.1, 0.18, h * 0.6, 5), 0x8a8478, x, h * 0.3, z));
  parts.push(P(new THREE.IcosahedronGeometry(h * 0.26, 0), 0x6f8a3e, x, h * 0.72, z, 0, 0, 0, 1, 0.85, 1));
  parts.push(P(new THREE.IcosahedronGeometry(h * 0.18, 0), 0x7f9a48, x + h * 0.12, h * 0.6, z + h * 0.05));
}
function boulderParts(parts, x, z, s, mossy) {
  parts.push(P(new THREE.DodecahedronGeometry(s, 0), C.rock, x, s * 0.55, z, rr(0, 1), rr(0, 3), rr(0, 1), 1, 0.75, 0.9));
  if (mossy) parts.push(P(new THREE.DodecahedronGeometry(s * 0.7, 0), C.moss, x + s * 0.1, s * 0.95, z, 0, 0, 0, 1, 0.3, 1));
}
function logParts(parts, x, z, len, r, rot) {
  parts.push(P(new THREE.CylinderGeometry(r, r * 1.05, len, 7), C.bark, x, r * 0.9, z, 0, rot, Math.PI / 2));
  const ex = Math.cos(rot) * len / 2, ez = -Math.sin(rot) * len / 2;
  parts.push(P(new THREE.CylinderGeometry(r * 0.92, r * 0.92, 0.03, 7), C.logEnd, x + ex, r * 0.9, z + ez, 0, rot, Math.PI / 2));
  parts.push(P(new THREE.CylinderGeometry(r * 0.92, r * 0.92, 0.03, 7), C.logEnd, x - ex, r * 0.9, z - ez, 0, rot, Math.PI / 2));
}
function stumpParts(parts, x, z, r, h) {
  parts.push(P(new THREE.CylinderGeometry(r * 0.95, r * 1.1, h, 8), C.bark, x, h / 2, z));
  parts.push(P(new THREE.CylinderGeometry(r * 0.9, r * 0.9, 0.04, 8), C.logEnd, x, h + 0.01, z));
}
function fernParts(parts, x, z) {
  for (let i = 0; i < 5; i++) {
    const a = i / 5 * TAU + rr(0, 0.5);
    parts.push(P(new THREE.ConeGeometry(0.12, 0.7, 3), 0x3f6b32, x + Math.cos(a) * 0.2, 0.25, z + Math.sin(a) * 0.2, Math.cos(a) * 0.9, 0, -Math.sin(a) * 0.9));
  }
}
function bushParts(parts, x, z, s) {
  parts.push(P(new THREE.IcosahedronGeometry(s, 0), 0x4b6a34, x, s * 0.6, z, 0, rr(0, 3), 0, 1, 0.7, 1));
}

function fireRingSteel(parts, x, z) {
  const R = 0.48, H = 0.42;
  parts.push(P(new THREE.CylinderGeometry(R, R, H, 14, 1, true, 0.55, TAU - 1.1), C.steel, x, H / 2 + 0.02, z));
  parts.push(P(new THREE.CylinderGeometry(R - 0.03, R - 0.03, H, 14, 1, true, 0.55, TAU - 1.1), 0x2e2a27, x, H / 2 + 0.02, z));
  parts.push(P(new THREE.CylinderGeometry(R - 0.02, R - 0.02, 0.03, 14), 0x3a3330, x, 0.03, z));
  parts.push(P(new THREE.TorusGeometry(R, 0.025, 4, 14), C.steelLight, x, H + 0.02, z, Math.PI / 2, 0, 0));
  for (let i = -2; i <= 2; i++) parts.push(P(new THREE.BoxGeometry(0.03, 0.025, R * 1.9), C.steelLight, x + i * 0.16, H + 0.06, z));
  parts.push(P(new THREE.BoxGeometry(R * 1.9, 0.025, 0.03), C.steelLight, x, H + 0.06, z - R * 0.9));
  parts.push(P(new THREE.BoxGeometry(R * 1.9, 0.025, 0.03), C.steelLight, x, H + 0.06, z + R * 0.9));
  parts.push(P(new THREE.CylinderGeometry(0.07, 0.07, 0.6, 5), 0x3a2a1e, x, 0.1, z - 0.05, 0, 0.5, Math.PI / 2));
  parts.push(P(new THREE.CylinderGeometry(0.06, 0.06, 0.55, 5), 0x4a3424, x + 0.05, 0.12, z + 0.08, 0, -0.6, Math.PI / 2));
}
function fireRingRocks(parts, x, z) {
  const n = 9;
  for (let i = 0; i < n; i++) {
    const a = i / n * TAU;
    parts.push(P(new THREE.DodecahedronGeometry(0.2, 0), i % 2 ? C.rock : C.rockDark, x + Math.cos(a) * 0.62, 0.12, z + Math.sin(a) * 0.62, rr(0, 1), rr(0, 3), 0, 1, 0.7, 1));
  }
  parts.push(P(new THREE.CylinderGeometry(0.5, 0.5, 0.03, 10), 0x3a3330, x, 0.02, z));
  parts.push(P(new THREE.CylinderGeometry(0.07, 0.07, 0.6, 5), 0x3a2a1e, x, 0.08, z, 0, 0.5, Math.PI / 2));
  parts.push(P(new THREE.CylinderGeometry(0.06, 0.06, 0.55, 5), 0x4a3424, x, 0.1, z + 0.1, 0, -0.6, Math.PI / 2));
}
function picnicTableParts(parts, x, z, rot) {
  const g = [];
  const add = (geo, col, px, py, pz, rx = 0, ry = 0, rz = 0) => g.push(P(geo, col, px, py, pz, rx, ry, rz));
  for (let i = -2; i <= 2; i++) add(new THREE.BoxGeometry(1.8, 0.05, 0.15), i % 2 ? C.plank : C.wood, 0, 0.76, i * 0.165);
  for (const s of [-1, 1]) for (let i = 0; i < 2; i++) add(new THREE.BoxGeometry(1.8, 0.045, 0.13), C.wood, 0, 0.45, s * (0.62 + i * 0.15));
  for (const sx of [-0.65, 0.65]) {
    for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.05, 0.86, 0.05), C.metalBrown, sx, 0.4, s * 0.36, s * 0.42, 0, 0);
    add(new THREE.BoxGeometry(0.05, 0.05, 1.55), C.metalBrown, sx, 0.43, 0);
    add(new THREE.BoxGeometry(0.05, 0.05, 0.8), C.metalBrown, sx, 0.73, 0);
  }
  const m = new THREE.Matrix4().makeRotationY(rot).setPosition(x, 0, z);
  g.forEach(p => { p.applyMatrix4(m); parts.push(p); });
}

function makeFireFx(x, z) {
  const g = new THREE.Group(); g.position.set(x, 0, z);
  const flames = [];
  const cols = [0xff7a1a, 0xffb13a, 0xffe08a];
  for (let i = 0; i < 5; i++) {
    const f = new THREE.Mesh(new THREE.ConeGeometry(0.16 - i * 0.02, 0.55 - i * 0.05, 5), new THREE.MeshBasicMaterial({ color: cols[i % 3] }));
    f.position.set((Math.random() - 0.5) * 0.2, 0.35, (Math.random() - 0.5) * 0.2);
    g.add(f); flames.push(f);
  }
  const smoke = [];
  for (let i = 0; i < 4; i++) {
    const s = new THREE.Mesh(new THREE.IcosahedronGeometry(0.16, 0), new THREE.MeshBasicMaterial({ color: 0xbdb8b0, transparent: true, opacity: 0.35, depthWrite: false }));
    g.add(s); smoke.push(s);
  }
  g.userData = { flames, smoke };
  return g;
}

function clearSite() {
  scene.remove(siteGroup);
  siteGroup.traverse(o => { if (o.isMesh && o.geometry) o.geometry.dispose(); });
  siteGroup = new THREE.Group(); scene.add(siteGroup);
  world.obstacles = []; world.water = []; world.anchors = [];
}

function inWater(x, z, pad = 0) {
  for (const w of world.water) {
    if (w.type === 'half') {
      if (w.axis === 'x' ? (x - w.at) * w.side > -pad : (z - w.at) * w.side > -pad) return true;
    }
  }
  return false;
}

function generateSite(variation, weather) {
  clearSite();
  world.variation = variation; world.weather = weather;
  const parts = [];
  const decor = [];
  const v = variation;

  const groundKind = v === 1 ? 'grass' : v === 0 ? 'forest' : v === 3 ? 'dirt' : 'forest';
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(260, 260), new THREE.MeshLambertMaterial({ map: groundTexture(groundKind) }));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true;
  siteGroup.add(ground);

  const padKind = v === 1 ? 'grass' : (v === 3 || v === 4) ? 'dirt' : 'gravel';
  const padRx = rr(14.6, 15.8), padRz = rr(12.6, 13.6);
  world.bounds = Math.max(padRx, padRz) + 5.5;
  world.pad = { x: 0, z: 0, rx: padRx, rz: padRz };
  const padShape = new THREE.Shape();
  const segs = 22;
  for (let i = 0; i <= segs; i++) {
    const a = i / segs * TAU;
    const k = 1 + 0.08 * Math.sin(a * 3 + v) + 0.05 * Math.cos(a * 5 + seed % 7);
    const px = Math.cos(a) * padRx * k, pz = Math.sin(a) * padRz * k;
    if (i === 0) padShape.moveTo(px, pz); else padShape.lineTo(px, pz);
  }
  const padMesh = new THREE.Mesh(new THREE.ShapeGeometry(padShape, 4), new THREE.MeshLambertMaterial({ map: groundTexture(padKind), color: padKind === 'gravel' ? 0xffffff : 0xe8dcc8 }));
  padMesh.rotation.x = -Math.PI / 2; padMesh.position.y = 0.015; padMesh.receiveShadow = true;
  siteGroup.add(padMesh);

  const roadZ = Math.max(21.5, padRz + 8.2); world.roadZ = roadZ;
  const road = new THREE.Mesh(new THREE.PlaneGeometry(120, 4.2), new THREE.MeshLambertMaterial({ map: groundTexture('gravel'), color: 0xd8d0c4 }));
  road.rotation.x = -Math.PI / 2; road.position.set(0, 0.01, roadZ); road.receiveShadow = true; siteGroup.add(road);
  const spurX = rr(-2.5, 2.5);
  const spur = new THREE.Mesh(new THREE.PlaneGeometry(3.6, roadZ - padRz + 1.5), new THREE.MeshLambertMaterial({ map: groundTexture('gravel'), color: 0xd8d0c4 }));
  spur.rotation.x = -Math.PI / 2; spur.position.set(spurX, 0.012, (roadZ + padRz - 1) / 2 + 0.3); spur.receiveShadow = true; siteGroup.add(spur);
  world.spurX = spurX;

  const fx = rr(-2.4, 0.6), fz = rr(-2.6, -0.4);
  world.fire.set(fx, 0, fz);
  const fireType = rng() < 0.55 ? 'steel' : 'rocks';
  world.fireType = fireType;
  if (fireType === 'steel') fireRingSteel(parts, fx, fz); else fireRingRocks(parts, fx, fz);
  world.obstacles.push({ x: fx, z: fz, r: 0.75, kind: 'fire' });
  let tx = 3, tz = 2, tries = 0;
  do { const a = rr(0, TAU); tx = fx + Math.cos(a) * rr(7.6, 9.2); tz = fz + Math.sin(a) * rr(6.6, 8.0); tries++; }
  while ((Math.abs(tx) > padRx - 2.6 || Math.abs(tz) > padRz - 2.6) && tries < 40);
  const trot = Math.atan2(fx - tx, fz - tz) + Math.PI / 2;
  world.table = { x: tx, z: tz, rot: trot };
  if (rng() < 0.7) parts.push(P(new THREE.BoxGeometry(3.3, 0.06, 3.1), C.concrete, tx, 0.03, tz, 0, trot, 0));
  picnicTableParts(parts, tx, tz, trot);
  world.obstacles.push({ x: tx, z: tz, r: 1.25, kind: 'table' });

  parts.push(P(new THREE.BoxGeometry(0.12, 1.2, 0.12), C.woodDark, spurX + 2.2, 0.6, padRz + 0.6));
  parts.push(P(new THREE.BoxGeometry(0.4, 0.3, 0.06), 0xd8c9a0, spurX + 2.2, 1.15, padRz + 0.6));

  const treeSpots = [];
  const scatterTrees = (count, rMin, rMax, kinds, hMin, hMax) => {
    let n = 0, guard = 0;
    while (n < count && guard++ < count * 20) {
      const a = rr(0, TAU), r = rr(rMin, rMax);
      const x = Math.cos(a) * r, z = Math.sin(a) * r * 0.9;
      if (Math.abs(x) < padRx + 0.8 && Math.abs(z) < padRz + 0.8) continue;
      if (z > roadZ - 2.6 && z < roadZ + 2.6) continue;
      if (Math.abs(x - spurX) < 2.6 && z > padRz && z < roadZ) continue;
      if (inWater(x, z, 0.8)) continue;
      let ok = true;
      for (const t of treeSpots) if (Math.hypot(t.x - x, t.z - z) < 1.6) { ok = false; break; }
      if (!ok) continue;
      treeSpots.push({ x, z, kind: pick(kinds), h: rr(hMin, hMax) }); n++;
    }
  };

  if (v === 1) {
    const shore = -padRz - rr(2.5, 4);
    world.water.push({ type: 'half', axis: 'z', at: shore, side: -1 });
    const lake = new THREE.Mesh(new THREE.PlaneGeometry(260, 130), new THREE.MeshLambertMaterial({ color: C.water }));
    lake.rotation.x = -Math.PI / 2; lake.position.set(0, 0.02, shore - 65); siteGroup.add(lake);
    for (let i = 0; i < 26; i++) { const x = rr(-22, 22); boulderParts(decor, x, shore + rr(-0.3, 0.8), rr(0.2, 0.5), false); }
    for (let i = 0; i < 60; i++) { const x = rr(-24, 24), z = rr(shore + 1, 24); if (Math.abs(x) < padRx && Math.abs(z) < padRz) continue; if (z > roadZ - 2 && z < roadZ + 2) continue; bushParts(decor, x, z, rr(0.15, 0.3)); }
    scatterTrees(34, 14, 40, ['fir', 'cedar', 'alder'], 7, 12);
    scatterTrees(6, padRx + 2, 13, ['alder', 'fir'], 6, 9);
  } else if (v === 2) {
    const bank = -padRx - rr(2.5, 4);
    world.water.push({ type: 'half', axis: 'x', at: bank, side: -1 });
    const river = new THREE.Mesh(new THREE.PlaneGeometry(60, 260), new THREE.MeshLambertMaterial({ color: 0x5b8f96 }));
    river.rotation.x = -Math.PI / 2; river.position.set(bank - 30, 0.02, 0); siteGroup.add(river);
    for (let i = 0; i < 22; i++) { const z = rr(-24, 24); const x = bank + rr(-1.2, 1.0); const s = rr(0.35, 0.9); boulderParts(decor, x, z, s, rng() < 0.4); if (x > bank + 0.3) world.obstacles.push({ x, z, r: s, kind: 'rock' }); }
    for (let i = 0; i < 5; i++) { const x = rr(bank + 1.5, bank + 4), z = rr(-8, 8); if (Math.abs(z) < padRz && Math.abs(x) < padRx) continue; const s = rr(0.4, 0.8); boulderParts(decor, x, z, s, true); world.obstacles.push({ x, z, r: s, kind: 'rock' }); }
    scatterTrees(60, padRx + 2.5, 40, ['cedar', 'fir', 'cedar'], 8, 14);
  } else if (v === 3) {
    for (let i = 0; i < 4; i++) {
      const a = rr(0, TAU); const x = Math.cos(a) * rr(padRx - 1.2, padRx + 1.5), z = Math.sin(a) * rr(padRz - 1.0, padRz + 1.2);
      if (z > padRz - 0.5 && Math.abs(x - spurX) < 2.5) continue;
      if (Math.hypot(x - tx, z - tz) < 2.2 || Math.hypot(x - fx, z - fz) < 2) continue;
      const r = rr(0.45, 0.7);
      stumpParts(decor, x, z, r, rr(0.45, 0.6)); world.obstacles.push({ x, z, r: r + 0.05, kind: 'stump' });
    }
    for (let i = 0; i < 3; i++) {
      const x = rr(-padRx - 6, padRx + 6), z = pick([-1, 1]) * rr(padRz + 1.5, padRz + 6);
      if (z > roadZ - 3) continue;
      logParts(decor, x, z, rr(4, 7), rr(0.35, 0.5), rr(0, Math.PI));
    }
    scatterTrees(50, padRx + 3, 40, ['fir', 'cedar', 'fir'], 8, 13);
  } else if (v === 4) {
    for (let i = 0; i < 14; i++) {
      const a = -Math.PI * 0.15 + i * (Math.PI * 1.3 / 13) + rr(-0.05, 0.05), rad = rr(30, 36);
      const x = Math.cos(a) * rad, h = rr(16, 26), z = -Math.sin(a) * rad;
      decor.push(P(new THREE.ConeGeometry(rr(16, 22), h, 5), 0x5d6a78, x, h / 2 - 1, z, 0, rr(0, 1), 0));
      decor.push(P(new THREE.ConeGeometry(rr(5, 8), h * 0.35, 5), 0xe8eef2, x, h - h * 0.17 - 1, z, 0, rr(0, 1), 0));
    }
    scatterTrees(40, padRx + 3, 40, ['fir', 'fir', 'cedar'], 7, 12);
    for (let i = 0; i < 8; i++) { const a = rr(0, TAU); bushParts(decor, Math.cos(a) * rr(padRx + 1, padRx + 6), Math.sin(a) * rr(padRz + 1, padRz + 5), rr(0.3, 0.6)); }
  } else {
    scatterTrees(80, padRx + 1.8, 42, ['cedar', 'cedar', 'fir'], 9, 15);
    for (let i = 0; i < 14; i++) { const a = rr(0, TAU); const x = Math.cos(a) * rr(padRx + 0.6, padRx + 4), z = Math.sin(a) * rr(padRz + 0.6, padRz + 4); if (z > roadZ - 3) continue; fernParts(decor, x, z); }
    if (rng() < 0.8) { const a = rr(0, TAU); const x = Math.cos(a) * (padRx + 1.2), z = Math.sin(a) * (padRz + 1.0); if (z < roadZ - 3) logParts(decor, x, z, rr(3, 5), 0.3, rr(0, Math.PI)); }
  }
  for (let i = 0; i < 14; i++) { const x = rr(-40, 40), z = roadZ + rr(3.2, 12); treeSpots.push({ x, z, kind: pick(['fir', 'cedar']), h: rr(8, 13) }); }

  world.trees = [];
  for (const t of treeSpots) {
    const tp = [];
    if (t.kind === 'cedar') cedarParts(tp, t.x, t.z, t.h, C.cedar);
    else if (t.kind === 'alder') alderParts(tp, t.x, t.z, t.h);
    else firParts(tp, t.x, t.z, t.h);
    const tm = mergeParts(tp);
    if (tm) { siteGroup.add(tm); world.trees.push({ mesh: tm, x: t.x, z: t.z, h: t.h }); }
    world.obstacles.push({ x: t.x, z: t.z, r: 0.45, kind: 'tree' });
    world.anchors.push({ x: t.x, z: t.z });
  }

  const mergedA = mergeParts(parts); if (mergedA) siteGroup.add(mergedA);
  const mergedB = mergeParts(decor); if (mergedB) siteGroup.add(mergedB);

  fireFx = makeFireFx(fx, fz); siteGroup.add(fireFx);
  fireLight.position.set(fx, 1.0, fz);

  applyWeather(weather);
}

const SKY = {
  sunny: { top: 0x7fb0d8, fog: 0xb9cfe0, sun: 1.7, hemi: 0.95, sunCol: 0xfff0d8 },
  overcast: { top: 0x9aa3a8, fog: 0xa9b0b2, sun: 0.9, hemi: 1.0, sunCol: 0xe8e8e4 },
  rain: { top: 0x6d767c, fog: 0x7f888c, sun: 0.6, hemi: 0.85, sunCol: 0xd8dcde },
};
let rain = null;
function makeRain() {
  const N = 900;
  const pos = new Float32Array(N * 6);
  for (let i = 0; i < N; i++) {
    const x = (Math.random() - 0.5) * 50, y = Math.random() * 18, z = (Math.random() - 0.5) * 50;
    pos.set([x, y, z, x + 0.05, y - 0.45, z], i * 6);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const m = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xc8d4dc, transparent: true, opacity: 0.55 }));
  m.frustumCulled = false;
  return m;
}
function applyWeather(w) {
  world.weather = w;
  const s = SKY[w];
  scene.background = new THREE.Color(s.top);
  scene.fog = new THREE.Fog(s.fog, 75, 170);
  sun.intensity = s.sun; hemi.intensity = s.hemi; sun.color.set(s.sunCol);
  if (w === 'rain' && !rain) { rain = makeRain(); scene.add(rain); }
  if (rain) rain.visible = w === 'rain';
  if (typeof audio !== 'undefined') audio.setWeather(w);
}
function updateTreeVisibility() {
  if (!world.trees) return;
  const fx = Math.sin(cam.yaw), fz = Math.cos(cam.yaw);
  for (const t of world.trees) {
    const dx = t.x - cam.focus.x, dz = t.z - cam.focus.z;
    const along = dx * fx + dz * fz;
    const side = Math.abs(dx * fz - dz * fx);
    const corridor = camera.aspect < 1 ? 10.5 : 15;
    t.mesh.visible = !(along > 4.0 && side < corridor && Math.hypot(dx, dz) < 30);
    if (Math.hypot(dx, dz) >= 30 && along > 0) t.mesh.visible = true;
  }
}
function updateRain(dt) {
  if (!rain || !rain.visible) return;
  const p = rain.geometry.attributes.position;
  for (let i = 0; i < p.count; i += 2) {
    let y = p.getY(i) - dt * 14;
    if (y < 0) y += 18;
    p.setY(i, y); p.setY(i + 1, y - 0.45);
  }
  p.needsUpdate = true;
}

// ---------------------------------------------------------------- vehicles
function wheel(g, x, z, r, w) {
  const tire = M(new THREE.CylinderGeometry(r, r, w, 16), 0x1b1b1d, x, r, z, { rz: Math.PI / 2 });
  g.add(tire);
  const side = Math.sign(z) || 1;
  const rim = M(new THREE.CylinderGeometry(r * 0.62, r * 0.62, w * 0.55, 12), 0x3c4044, x, r, z + side * w * 0.18, { rz: Math.PI / 2 });
  g.add(rim);
  const hub = M(new THREE.CylinderGeometry(r * 0.2, r * 0.2, w * 0.62, 8), 0x8a8e92, x, r, z + side * w * 0.2, { rz: Math.PI / 2 });
  g.add(hub);
  for (let i = 0; i < 5; i++) {
    const a = i / 5 * TAU;
    const spoke = M(new THREE.BoxGeometry(r * 0.12, r * 0.5, w * 0.2), 0x9aa0a4, x + Math.cos(a) * r * 0.32, r + Math.sin(a) * r * 0.32, z + side * w * 0.28);
    spoke.rotation.z = a - Math.PI / 2;
    g.add(spoke);
  }
}
function bodyFromProfile(points, width, bevel) {
  const sh = new THREE.Shape();
  points.forEach((p, i) => i ? sh.lineTo(p[0], p[1]) : sh.moveTo(p[0], p[1]));
  sh.closePath();
  const geo = new THREE.ExtrudeGeometry(sh, { depth: width, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 8 });
  geo.translate(0, 0, -width / 2);
  return geo;
}
function archPoints(cx, r, yBase) {
  const pts = [];
  const steps = 8;
  for (let i = 0; i <= steps; i++) {
    const a = Math.PI - i / steps * Math.PI;
    pts.push([cx + Math.cos(a) * r, Math.max(yBase, yBase + Math.sin(a) * r)]);
  }
  return pts;
}
function buildJeep() { // dark grey Jeep Cherokee Trailhawk, faces +x
  const g = new THREE.Group();
  const grey = C.jeep, clad = 0x1c1d1f;
  const yb = 0.5;
  const pts = [];
  pts.push([-2.28, yb]);
  pts.push(...archPoints(-1.42, 0.56, yb));
  pts.push(...archPoints(1.42, 0.56, yb));
  pts.push([2.30, yb], [2.38, 0.78], [2.30, 1.02], [2.05, 1.12], [1.35, 1.18], [1.05, 1.24]);
  pts.push([0.62, 1.68], [0.15, 1.78], [-1.15, 1.80], [-1.72, 1.74], [-2.05, 1.52], [-2.28, 1.18], [-2.36, 0.78]);
  g.add(M(bodyFromProfile(pts, 1.72, 0.07), grey, 0, 0, 0));
  // black lower cladding and rocker
  const low = [];
  low.push([-2.32, 0.34], [2.34, 0.34], [2.40, 0.52], [2.30, 0.62], [-2.30, 0.62], [-2.40, 0.50]);
  g.add(M(bodyFromProfile(low, 1.86, 0.03), clad, 0, 0, 0));
  // black fender flares
  for (const x of [-1.42, 1.42]) for (const s of [-1, 1]) {
    const flare = M(new THREE.TorusGeometry(0.58, 0.07, 6, 12, Math.PI), clad, x, 0.5, s * 0.98);
    g.add(flare);
  }
  // windows: raked windshield, side glass, rear hatch glass
  const glass = 0x1a242c;
  const ws = M(new THREE.BoxGeometry(0.05, 0.62, 1.52), glass, 0.84, 1.46, 0, { rz: -0.72 });
  g.add(ws);
  const rear = M(new THREE.BoxGeometry(0.05, 0.5, 1.46), glass, -1.92, 1.48, 0, { rz: 0.38 });
  g.add(rear);
  for (const s of [-1, 1]) {
    const side = prism([[-1.62, 1.28], [0.55, 1.28], [0.28, 1.68], [-1.48, 1.70]], 0.04);
    g.add(M(side, glass, 0, 0, s * 0.88));
  }
  // seven-slot grille
  g.add(M(new THREE.BoxGeometry(0.06, 0.40, 0.92), 0x111214, 2.36, 0.92, 0));
  for (let i = 0; i < 7; i++) g.add(M(new THREE.BoxGeometry(0.03, 0.34, 0.045), 0x3a3d40, 2.40, 0.92, -0.36 + i * 0.12));
  // slim headlights
  for (const s of [-1, 1]) g.add(M(new THREE.BoxGeometry(0.06, 0.12, 0.42), 0xd5dde2, 2.34, 1.02, s * 0.66));
  // black hood decal
  g.add(M(new THREE.BoxGeometry(0.85, 0.02, 0.72), 0x141516, 1.62, 1.20, 0));
  // bumpers
  g.add(M(new THREE.BoxGeometry(0.22, 0.28, 1.78), clad, 2.32, 0.52, 0));
  g.add(M(new THREE.BoxGeometry(0.18, 0.26, 1.76), clad, -2.32, 0.50, 0));
  for (const s of [-1, 1]) g.add(M(new THREE.TorusGeometry(0.09, 0.032, 5, 10), C.towRed, 2.46, 0.46, s * 0.52, { ry: Math.PI / 2 }));
  for (const s of [-1, 1]) g.add(M(new THREE.BoxGeometry(0.05, 0.28, 0.22), 0x7a1c1a, -2.34, 1.05, s * 0.74));
  // black roof rails
  for (const s of [-1, 1]) {
    g.add(M(new THREE.BoxGeometry(2.15, 0.05, 0.06), 0x111214, -0.55, 1.90, s * 0.62));
    for (const x of [-1.45, 0.35]) g.add(M(new THREE.BoxGeometry(0.07, 0.1, 0.07), 0x111214, x, 1.84, s * 0.62));
  }
  for (const s of [-1, 1]) g.add(M(new THREE.BoxGeometry(0.18, 0.12, 0.2), grey, 0.78, 1.28, s * 1.02));
  for (const x of [-1.42, 1.42]) for (const s of [-1, 1]) wheel(g, x, s * 0.86, 0.42, 0.30);
  g.userData.len = 4.8; g.userData.wid = 2.05;
  return g;
}
function buildSubaru() { // lighter grey Subaru Forester, faces +x
  const g = new THREE.Group();
  const col = C.subaru, clad = 0x1a1b1d;
  const yb = 0.48;
  const pts = [];
  pts.push([-2.22, yb]);
  pts.push(...archPoints(-1.38, 0.52, yb));
  pts.push(...archPoints(1.40, 0.52, yb));
  pts.push([2.24, yb], [2.32, 0.76], [2.24, 1.06], [1.95, 1.16], [1.25, 1.22], [0.95, 1.28]);
  pts.push([0.48, 1.78], [-0.1, 1.90], [-1.35, 1.92], [-1.85, 1.84], [-2.12, 1.55], [-2.26, 1.15], [-2.30, 0.76]);
  g.add(M(bodyFromProfile(pts, 1.70, 0.08), col, 0, 0, 0));
  const low = [];
  low.push([-2.26, 0.32], [2.28, 0.32], [2.34, 0.50], [2.22, 0.60], [-2.22, 0.60], [-2.32, 0.48]);
  g.add(M(bodyFromProfile(low, 1.84, 0.03), clad, 0, 0, 0));
  for (const x of [-1.38, 1.40]) for (const s of [-1, 1]) {
    g.add(M(new THREE.TorusGeometry(0.54, 0.055, 6, 12, Math.PI), clad, x, 0.48, s * 0.96));
  }
  const glass = 0x1a242c;
  g.add(M(new THREE.BoxGeometry(0.05, 0.66, 1.5), glass, 0.72, 1.54, 0, { rz: -0.62 }));
  g.add(M(new THREE.BoxGeometry(0.05, 0.58, 1.46), glass, -1.98, 1.52, 0, { rz: 0.28 }));
  for (const s of [-1, 1]) {
    const side = prism([[-1.78, 1.32], [0.42, 1.32], [0.12, 1.80], [-1.62, 1.82]], 0.04);
    g.add(M(side, glass, 0, 0, s * 0.87));
  }
  // hexagonal grille
  const hex = new THREE.CylinderGeometry(0.28, 0.28, 0.06, 6);
  const hg = M(hex, 0x2a2d30, 2.30, 0.92, 0, { rz: Math.PI / 2 });
  hg.scale.set(1, 1, 1.7);
  g.add(hg);
  for (const s of [-1, 1]) g.add(M(new THREE.BoxGeometry(0.06, 0.14, 0.40), 0xd5dde2, 2.28, 1.06, s * 0.68));
  g.add(M(new THREE.BoxGeometry(0.2, 0.28, 1.76), clad, 2.26, 0.50, 0));
  g.add(M(new THREE.BoxGeometry(0.18, 0.26, 1.74), clad, -2.24, 0.48, 0));
  for (const s of [-1, 1]) g.add(M(new THREE.BoxGeometry(0.05, 0.42, 0.18), 0x7a1c1a, -2.26, 1.12, s * 0.78));
  for (const s of [-1, 1]) {
    g.add(M(new THREE.BoxGeometry(2.3, 0.045, 0.055), 0x2a2c2e, -0.55, 2.02, s * 0.62));
    for (const x of [-1.5, 0.4]) g.add(M(new THREE.BoxGeometry(0.07, 0.1, 0.07), 0x2a2c2e, x, 1.95, s * 0.62));
  }
  for (const s of [-1, 1]) g.add(M(new THREE.BoxGeometry(0.16, 0.12, 0.2), col, 0.7, 1.32, s * 1.0));
  for (const x of [-1.38, 1.40]) for (const s of [-1, 1]) wheel(g, x, s * 0.84, 0.40, 0.28);
  g.userData.len = 4.7; g.userData.wid = 2.0;
  return g;
}

// ---------------------------------------------------------------- placeable items
// Each builder returns a Group. Footprints are half extents (hw along local x, hd along local z).
function prism(points, depth) { // extrude a 2D polygon (x,y) along z, centred
  const sh = new THREE.Shape();
  points.forEach((p, i) => i ? sh.lineTo(p[0], p[1]) : sh.moveTo(p[0], p[1]));
  sh.closePath();
  const g = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: false });
  g.translate(0, 0, -depth / 2);
  return g;
}
function buildTent() {
  const g = new THREE.Group();
  const L = 2.2, W = 1.35, H = 1.05;
  // rainfly: A-frame ridge along x, slightly curved sides via two panels
  const fly = prism([[-W / 2 - 0.05, 0.08], [W / 2 + 0.05, 0.08], [0.0, H]], L);
  g.add(M(fly, C.fly, 0, 0, 0));
  // darker lower skirt band
  g.add(M(new THREE.BoxGeometry(L + 0.02, 0.1, W + 0.12), C.flyDark, 0, 0.1, 0));
  // front: cream inner triangle with big mesh door panel (front = +x)
  const inner = prism([[-W / 2 + 0.06, 0.06], [W / 2 - 0.06, 0.06], [0, H - 0.08]], 0.03);
  inner.rotateY(Math.PI / 2);
  g.add(M(inner, C.cream, L / 2 + 0.005, 0, 0));
  const door = prism([[-W / 2 + 0.2, 0.08], [W / 2 - 0.2, 0.08], [0, H - 0.22]], 0.03);
  door.rotateY(Math.PI / 2);
  g.add(M(door, 0x3b3d3a, L / 2 + 0.03, 0, 0));
  // mesh grid lines
  for (let i = -2; i <= 2; i++) g.add(M(new THREE.BoxGeometry(0.01, H - 0.35 - Math.abs(i) * 0.12, 0.012), 0x6a6c66, L / 2 + 0.05, (H - 0.3) / 2, i * 0.18, { cast: false }));
  // fly front vestibule edges (brown trim around the door)
  for (const s of [-1, 1]) {
    const trim = M(new THREE.BoxGeometry(0.03, Math.hypot(W / 2, H), 0.1), C.flyDark, L / 2 + 0.03, H / 2 + 0.04, s * W / 4);
    trim.rotation.x = s * Math.atan2(W / 2, H);
    g.add(trim);
  }
  // back end cream triangle
  const back = prism([[-W / 2 + 0.08, 0.06], [W / 2 - 0.08, 0.06], [0, H - 0.1]], 0.03);
  back.rotateY(Math.PI / 2);
  g.add(M(back, C.cream, -L / 2 - 0.005, 0, 0));
  // guy lines
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const line = M(new THREE.CylinderGeometry(0.008, 0.008, 0.5, 3), 0xd8d0b0, sx * (L / 2 + 0.2), 0.12, sz * (W / 2 + 0.18), { cast: false });
    line.rotation.z = sx * 1.0; line.rotation.x = -sz * 0.8;
    g.add(line);
  }
  return g;
}
function buildFootprint() {
  const g = new THREE.Group();
  g.add(M(new THREE.BoxGeometry(2.4, 0.025, 1.55), C.footprint, 0, 0.012, 0, { cast: false }));
  g.add(M(new THREE.BoxGeometry(2.3, 0.026, 0.04), 0x6a6e60, 0, 0.013, 0.7, { cast: false }));
  return g;
}
function buildTarp() {
  const g = new THREE.Group();
  const W = 3.0, D = 2.8, H = 2.1;
  // ridge pole line along x, tarp slopes down both sides
  for (const s of [-1, 1]) {
    const panel = M(new THREE.BoxGeometry(W, 0.03, D / 2 + 0.15), s > 0 ? C.tarp : C.tarpDark, 0, H - 0.38, s * (D / 4), { cast: true });
    panel.rotation.x = s * 0.42;
    g.add(panel);
  }
  g.add(M(new THREE.CylinderGeometry(0.015, 0.015, W + 0.8, 4), 0xd8d0b0, 0, H, 0, { rz: Math.PI / 2, cast: false }));
  for (const s of [-1, 1]) {
    g.add(M(new THREE.CylinderGeometry(0.04, 0.05, H, 5), C.woodDark, s * (W / 2 + 0.25), H / 2, 0));
    for (const sz of [-1, 1]) {
      const gl = M(new THREE.CylinderGeometry(0.008, 0.008, 1.3, 3), 0xd8d0b0, s * (W / 2 + 0.55), 0.75, sz * (D / 2 - 0.1), { cast: false });
      gl.rotation.z = s * 0.75; gl.rotation.x = -sz * 0.5;
      g.add(gl);
      g.add(M(new THREE.CylinderGeometry(0.02, 0.02, 0.2, 4), 0x888888, s * (W / 2 + 0.95), 0.08, sz * (D / 2 + 0.25), { cast: false }));
    }
  }
  return g;
}
function campChair(fabric, frame, low, wide) {
  const g = new THREE.Group();
  const seatH = low ? 0.28 : 0.44;
  const w = wide || 0.55;
  g.add(M(new THREE.BoxGeometry(w * 0.85, 0.04, w * 0.8), fabric, 0, seatH, 0.02));
  const back = M(new THREE.BoxGeometry(w * 0.85, low ? 0.42 : 0.55, 0.04), fabric, -w * 0.36, seatH + (low ? 0.2 : 0.27), 0);
  back.rotation.z = -0.18; g.add(back);
  const legH = seatH + 0.02;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const leg = M(new THREE.CylinderGeometry(0.015, 0.015, legH * 1.25, 4), frame, sx * w * 0.3, legH / 2, sz * w * 0.36);
    leg.rotation.z = sx * 0.25; leg.rotation.x = -sz * 0.2;
    g.add(leg);
  }
  for (const sz of [-1, 1]) g.add(M(new THREE.CylinderGeometry(0.014, 0.014, (low ? 0.42 : 0.55) + seatH, 4), frame, -w * 0.42, (seatH + (low ? 0.42 : 0.55)) / 2, sz * w * 0.4, { rz: -0.12 }));
  return g;
}
function buildSideTable() {
  const g = new THREE.Group();
  for (let i = -1; i <= 1; i++) g.add(M(new THREE.BoxGeometry(0.6, 0.025, 0.13), C.wood, 0, 0.42, i * 0.14));
  for (const sx of [-1, 1]) {
    g.add(M(new THREE.BoxGeometry(0.03, 0.58, 0.03), C.woodDark, sx * 0.22, 0.21, 0, { rz: 0.35 }));
    g.add(M(new THREE.BoxGeometry(0.03, 0.58, 0.03), C.woodDark, sx * 0.22, 0.21, 0, { rz: -0.35 }));
  }
  return g;
}
function buildCooler() {
  const g = new THREE.Group();
  g.add(M(new THREE.BoxGeometry(0.62, 0.36, 0.38), 0xc8322a, 0, 0.18, 0));
  g.add(M(new THREE.BoxGeometry(0.66, 0.09, 0.42), 0xf0ece2, 0, 0.405, 0));
  for (const s of [-1, 1]) g.add(M(new THREE.BoxGeometry(0.04, 0.08, 0.1), 0xf0ece2, s * 0.32, 0.3, 0));
  return g;
}
function buildWaterJug() {
  const g = new THREE.Group();
  g.add(M(new THREE.BoxGeometry(0.32, 0.42, 0.26), 0x2d62b8, 0, 0.21, 0));
  g.add(M(new THREE.CylinderGeometry(0.05, 0.05, 0.06, 8), 0xf0f0f0, 0.0, 0.45, 0));
  g.add(M(new THREE.BoxGeometry(0.1, 0.05, 0.05), 0xe8e8e8, 0.19, 0.08, 0)); // spout
  g.add(M(new THREE.TorusGeometry(0.08, 0.015, 4, 8), 0xeeeeee, 0, 0.46, 0, { rx: Math.PI / 2 }));
  return g;
}
function checkerTexture() {
  const cv = document.createElement('canvas'); cv.width = cv.height = 32;
  const c = cv.getContext('2d');
  for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { c.fillStyle = (x + y) % 2 ? '#f2ece0' : '#b8302a'; c.fillRect(x * 8, y * 8, 8, 8); }
  const t = new THREE.CanvasTexture(cv); t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function buildTablecloth() {
  const g = new THREE.Group();
  const m = new THREE.MeshLambertMaterial({ map: checkerTexture() });
  const top = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.02, 0.86), m); top.position.y = 0.8; top.receiveShadow = true; g.add(top);
  for (const s of [-1, 1]) { const d = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.16, 0.02), m); d.position.set(0, 0.72, s * 0.43); g.add(d); }
  for (const s of [-1, 1]) { const d = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.16, 0.86), m); d.position.set(s * 0.65, 0.72, 0); g.add(d); }
  return g;
}
function buildPot() {
  const g = new THREE.Group();
  g.add(M(new THREE.CylinderGeometry(0.15, 0.14, 0.18, 10), 0x1e1e20, 0, 0.09, 0));
  g.add(M(new THREE.CylinderGeometry(0.155, 0.155, 0.02, 10), 0x2c2c30, 0, 0.19, 0));
  g.add(M(new THREE.TorusGeometry(0.07, 0.012, 4, 8), 0x111111, 0, 0.22, 0, { rx: Math.PI / 2 }));
  return g;
}
function buildMugs() {
  const g = new THREE.Group();
  const spots = [[-0.08, 0], [0.08, 0.03], [0.0, -0.09]];
  for (const [x, z] of spots) {
    g.add(M(new THREE.CylinderGeometry(0.045, 0.04, 0.08, 8), 0x2a5aa8, x, 0.04, z));
    g.add(M(new THREE.CylinderGeometry(0.046, 0.046, 0.012, 8), 0xe8eef4, x, 0.078, z));
    g.add(M(new THREE.TorusGeometry(0.025, 0.007, 3, 6), 0x2a5aa8, x + 0.05, 0.04, z));
  }
  return g;
}
function buildOsprey() {
  const g = new THREE.Group();
  g.add(M(new THREE.BoxGeometry(0.34, 0.72, 0.28), 0x2a9a9a, 0, 0.38, 0));
  g.add(M(new THREE.BoxGeometry(0.36, 0.22, 0.3), 0x8a8f92, 0, 0.82, 0));
  g.add(M(new THREE.BoxGeometry(0.3, 0.3, 0.04), 0x6f7478, 0, 0.45, -0.16));
  for (const s of [-1, 1]) g.add(M(new THREE.BoxGeometry(0.08, 0.2, 0.16), 0x3fb0a8, s * 0.2, 0.2, 0.02));
  for (const s of [-1, 1]) g.add(M(new THREE.BoxGeometry(0.06, 0.5, 0.03), 0x3a3a3a, s * 0.1, 0.45, -0.17));
  return g;
}
function buildDaypack() {
  const g = new THREE.Group();
  g.add(M(new THREE.BoxGeometry(0.3, 0.46, 0.18), 0x1d1d20, 0, 0.23, 0));
  g.add(M(new THREE.BoxGeometry(0.24, 0.2, 0.06), 0x2a2a2e, 0, 0.16, 0.11));
  return g;
}
function buildTote() {
  const g = new THREE.Group();
  g.add(M(new THREE.BoxGeometry(0.45, 0.36, 0.24), 0x2a55b0, 0, 0.18, 0));
  for (const s of [-1, 1]) g.add(M(new THREE.TorusGeometry(0.1, 0.015, 3, 8, Math.PI), 0xf0e0a0, s * 0.1, 0.36, 0));
  g.add(M(new THREE.BoxGeometry(0.46, 0.03, 0.25), 0xf2c230, 0, 0.35, 0));
  return g;
}
function splitWood(g, x, y, z, ry) {
  const w = M(new THREE.CylinderGeometry(0.07, 0.08, 0.4, 3), 0xb98a55, x, y, z);
  w.rotation.z = Math.PI / 2; w.rotation.x = ry; g.add(w);
}
function buildFirewoodBundle() {
  const g = new THREE.Group();
  for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) splitWood(g, 0, 0.07 + j * 0.12, (i - 1) * 0.13, 0);
  g.add(M(new THREE.TorusGeometry(0.2, 0.012, 3, 10), 0xd8c89a, 0, 0.13, 0, { ry: Math.PI / 2 }));
  return g;
}
function buildWoodCarrier() {
  const g = new THREE.Group();
  // wire basket
  for (const sx of [-1, 1]) {
    g.add(M(new THREE.TorusGeometry(0.24, 0.012, 3, 10, Math.PI), 0x222222, sx * 0.2, 0.26, 0, { ry: Math.PI / 2, rz: Math.PI }));
  }
  for (let k = 0; k < 4; k++) g.add(M(new THREE.CylinderGeometry(0.008, 0.008, 0.44, 3), 0x222222, 0, 0.04 + (k % 2) * 0.2, (k < 2 ? -1 : 1) * 0.22, { rz: Math.PI / 2 }));
  for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) splitWood(g, 0, 0.08 + j * 0.12, (i - 1.5) * 0.12, 0);
  g.add(M(new THREE.TorusGeometry(0.25, 0.012, 3, 10, Math.PI), 0x222222, 0, 0.3, 0, { ry: Math.PI / 2 }));
  return g;
}
function buildKindling() {
  const g = new THREE.Group();
  for (let i = 0; i < 9; i++) {
    const k = M(new THREE.BoxGeometry(0.36, 0.025, 0.03), i % 2 ? 0xc9a26e : 0xb08a58, rr(-0.05, 0.05), 0.02 + (i % 3) * 0.025, (i - 4) * 0.035);
    k.rotation.y = rr(-0.5, 0.5); g.add(k);
  }
  return g;
}
function buildHatchet() {
  const g = new THREE.Group();
  g.add(M(new THREE.BoxGeometry(0.4, 0.03, 0.035), 0xc9a26e, 0, 0.02, 0, { ry: 0.3 }));
  const head = M(new THREE.BoxGeometry(0.08, 0.035, 0.14), 0x555a5e, 0.17, 0.025, -0.05, { ry: 0.3 }); g.add(head);
  g.add(M(new THREE.BoxGeometry(0.12, 0.03, 0.03), 0xc8281e, -0.12, 0.02, 0.04, { ry: 0.3 }));
  return g;
}
function buildStumpTable() {
  const g = new THREE.Group();
  g.add(M(new THREE.CylinderGeometry(0.26, 0.3, 0.5, 9), C.bark, 0, 0.25, 0));
  g.add(M(new THREE.CylinderGeometry(0.25, 0.25, 0.03, 9), C.logEnd, 0, 0.51, 0));
  return g;
}
function buildLogRound() {
  const g = new THREE.Group();
  g.add(M(new THREE.CylinderGeometry(0.24, 0.25, 0.42, 9), C.bark, 0, 0.21, 0));
  g.add(M(new THREE.CylinderGeometry(0.23, 0.23, 0.03, 9), C.logEnd, 0, 0.43, 0));
  return g;
}
function buildSpeaker() {
  const g = new THREE.Group();
  const s = M(new THREE.CylinderGeometry(0.07, 0.07, 0.2, 10), 0x2a62c8, 0, 0.07, 0); s.rotation.z = Math.PI / 2; g.add(s);
  for (const x of [-0.1, 0.1]) { const e = M(new THREE.CylinderGeometry(0.06, 0.06, 0.01, 10), 0x1a1a1c, x, 0.07, 0); e.rotation.z = Math.PI / 2; g.add(e); }
  return g;
}
function buildTieOut() {
  const g = new THREE.Group();
  g.add(M(new THREE.CylinderGeometry(0.025, 0.03, 0.35, 5), 0x777777, 0, 0.17, 0));
  g.add(M(new THREE.TorusGeometry(0.04, 0.01, 3, 8), 0x999999, 0, 0.36, 0));
  const rope = M(new THREE.CylinderGeometry(0.012, 0.012, 1.6, 4), 0xc8b890, 0.8, 0.05, 0, { rz: Math.PI / 2, cast: false }); g.add(rope);
  g.add(M(new THREE.TorusGeometry(0.03, 0.008, 3, 6), 0xaaaaaa, 1.6, 0.03, 0, { rx: Math.PI / 2 }));
  return g;
}

const ITEM_TYPES = {
  tarp:       { name: 'Tarp', build: buildTarp, hw: 1.95, hd: 1.6, tall: true },
  footprint:  { name: 'Tent footprint', build: buildFootprint, hw: 1.2, hd: 0.78, flat: true },
  tent:       { name: "Randal's tent", build: buildTent, hw: 1.15, hd: 0.72 },
  chairRed:   { name: 'Red low camp chair', build: () => campChair(0xc8322a, 0x2a2a2a, true), hw: 0.36, hd: 0.36, seat: true },
  chairBlue:  { name: 'Blue folding chair', build: () => campChair(0x2a5aa8, 0x9a9a9a, false), hw: 0.36, hd: 0.36, seat: true },
  chairGrey:  { name: 'Grey Outbound chair', build: () => campChair(0x8a8d90, 0x333333, false), hw: 0.36, hd: 0.36, seat: true },
  chairOrange:{ name: 'Orange-frame chair', build: () => campChair(0x3a3a3a, 0xe0702a, false), hw: 0.36, hd: 0.36, seat: true },
  sideTable:  { name: 'Folding wood table', build: buildSideTable, hw: 0.34, hd: 0.26 },
  cooler:     { name: 'Red cooler', build: buildCooler, hw: 0.35, hd: 0.23 },
  waterJug:   { name: 'Blue water jug', build: buildWaterJug, hw: 0.2, hd: 0.17 },
  tablecloth: { name: 'Checkered tablecloth', build: buildTablecloth, hw: 0.65, hd: 0.43, onTable: true },
  pot:        { name: 'Black camp pot', build: buildPot, hw: 0.17, hd: 0.17 },
  mugs:       { name: 'Blue enamel mugs', build: buildMugs, hw: 0.18, hd: 0.16 },
  osprey:     { name: 'Teal Osprey 65L', build: buildOsprey, hw: 0.24, hd: 0.2 },
  daypack:    { name: 'Black daypack', build: buildDaypack, hw: 0.18, hd: 0.13 },
  tote:       { name: 'Blue tote bag', build: buildTote, hw: 0.25, hd: 0.15 },
  firewood:   { name: 'Firewood bundle', build: buildFirewoodBundle, hw: 0.23, hd: 0.22 },
  carrier:    { name: 'Wire wood carrier', build: buildWoodCarrier, hw: 0.25, hd: 0.28 },
  kindling:   { name: 'Kindling pile', build: buildKindling, hw: 0.22, hd: 0.18, flat: true },
  hatchet:    { name: 'Hatchet', build: buildHatchet, hw: 0.22, hd: 0.1, flat: true },
  stump:      { name: 'Stump side table', build: buildStumpTable, hw: 0.31, hd: 0.31, seat: true },
  logRound:   { name: 'Log round', build: buildLogRound, hw: 0.26, hd: 0.26, seat: true },
  speaker:    { name: 'Bluetooth speaker', build: buildSpeaker, hw: 0.12, hd: 0.09 },
  tieOut:     { name: 'Dog tie-out line', build: buildTieOut, hw: 0.2, hd: 0.15, flat: true },
};
const MENU_ORDER = ['tarp', 'footprint', 'tent', 'chairRed', 'chairBlue', 'chairGrey', 'chairOrange', 'sideTable', 'cooler', 'waterJug', 'tablecloth', 'pot', 'mugs', 'osprey', 'daypack', 'tote', 'firewood', 'carrier', 'kindling', 'hatchet', 'stump', 'logRound', 'speaker', 'tieOut'];

// ---------------------------------------------------------------- characters
function limb(parent, geo, color, x, y, z) { const m = M(geo, color, x, y, z); parent.add(m); return m; }
function buildPerson(cfg) {
  const g = new THREE.Group();
  const s = cfg.scale;
  const hipY = 0.82 * s;
  const hips = new THREE.Group(); hips.position.y = hipY; g.add(hips);
  const legLen = 0.78 * s, legW = cfg.stocky ? 0.17 : 0.13;
  const legs = [];
  for (const sx of [-1, 1]) {
    const pivot = new THREE.Group(); pivot.position.set(sx * legW * 0.75 * s * 1.1, 0, 0); hips.add(pivot);
    limb(pivot, new THREE.BoxGeometry(legW * s * 1.15, legLen, legW * s * 1.2), cfg.pants, 0, -legLen / 2, 0);
    limb(pivot, new THREE.BoxGeometry(legW * s * 1.25, 0.12 * s, legW * s * 1.9), cfg.shoes, 0, -legLen + 0.05 * s, 0.04 * s);
    if (cfg.cargo) limb(pivot, new THREE.BoxGeometry(legW * s * 1.3, 0.16 * s, legW * s * 1.35), cfg.pants, 0, -legLen * 0.45, 0);
    legs.push(pivot);
  }
  const torsoH = (cfg.stocky ? 0.62 : 0.6) * s, torsoW = (cfg.stocky ? 0.52 : cfg.petite ? 0.36 : 0.42) * s, torsoD = (cfg.stocky ? 0.34 : 0.26) * s;
  const torso = new THREE.Group(); hips.add(torso);
  limb(torso, new THREE.BoxGeometry(torsoW, torsoH, torsoD), cfg.jacket, 0, torsoH / 2, 0);
  if (cfg.puffer) { // quilted look: horizontal bands
    for (let i = 0; i < 4; i++) limb(torso, new THREE.BoxGeometry(torsoW + 0.015, 0.025 * s, torsoD + 0.015), cfg.jacketDark, 0, 0.1 * s + i * 0.13 * s, 0);
    limb(torso, new THREE.BoxGeometry(torsoW * 0.5, 0.12 * s, torsoD * 0.6), cfg.hood, 0, torsoH + 0.02 * s, -0.06 * s); // dark hoodie at neck
  }
  if (cfg.hoodDown) limb(torso, new THREE.BoxGeometry(torsoW * 0.7, 0.14 * s, 0.12 * s), cfg.jacket, 0, torsoH - 0.02 * s, -torsoD / 2 - 0.04 * s);
  if (cfg.stripes) for (const sx of [-1, 1]) for (let k = 0; k < 2; k++) limb(torso, new THREE.BoxGeometry(0.005, 0.001, 0.001), cfg.jacket, 0, 0, 0); // replaced below
  const arms = [];
  for (const sx of [-1, 1]) {
    const pivot = new THREE.Group(); pivot.position.set(sx * (torsoW / 2 + 0.06 * s), torsoH - 0.06 * s, 0); torso.add(pivot);
    const armLen = 0.62 * s;
    limb(pivot, new THREE.BoxGeometry(0.12 * s * (cfg.stocky ? 1.25 : 1), armLen, 0.13 * s * (cfg.stocky ? 1.2 : 1)), cfg.rain ? cfg.rainCol : cfg.jacket, 0, -armLen / 2, 0);
    if (cfg.stripes) { // two white stripes on each sleeve
      limb(pivot, new THREE.BoxGeometry(0.125 * s, 0.025 * s, 0.135 * s), 0xf0f0ee, 0, -armLen * 0.55, 0);
      limb(pivot, new THREE.BoxGeometry(0.125 * s, 0.025 * s, 0.135 * s), 0xf0f0ee, 0, -armLen * 0.66, 0);
    }
    limb(pivot, new THREE.BoxGeometry(0.09 * s, 0.09 * s, 0.09 * s), cfg.skin, 0, -armLen - 0.03 * s, 0);
    arms.push(pivot);
  }
  if (cfg.watch) limb(arms[0], new THREE.BoxGeometry(0.1 * s, 0.03 * s, 0.1 * s), 0x111111, 0, -0.56 * s, 0);
  // head
  const headG = new THREE.Group(); headG.position.y = torsoH + 0.05 * s; torso.add(headG);
  const hs = 0.24 * s;
  limb(headG, new THREE.BoxGeometry(hs * 0.95, hs, hs * 0.9), cfg.skin, 0, hs * 0.5, 0);
  if (cfg.beard) {
    limb(headG, new THREE.BoxGeometry(hs * 1.0, hs * 0.55, hs * 0.5), cfg.beard, 0, hs * 0.2, hs * 0.28);
    limb(headG, new THREE.BoxGeometry(hs * 1.02, hs * 0.35, hs * 0.95), cfg.beard, 0, hs * 0.12, 0.0);
  }
  // eyes / sunglasses
  if (cfg.sunglasses) {
    for (const sx of [-1, 1]) limb(headG, new THREE.CylinderGeometry(hs * 0.2, hs * 0.2, 0.02, 8), 0x9fb6c4, sx * hs * 0.24, hs * 0.58, hs * 0.46, );
    headG.children[headG.children.length - 1].rotation.x = Math.PI / 2;
    headG.children[headG.children.length - 2].rotation.x = Math.PI / 2;
  } else {
    for (const sx of [-1, 1]) limb(headG, new THREE.BoxGeometry(hs * 0.12, hs * 0.1, 0.02), 0x2a2018, sx * hs * 0.22, hs * 0.58, hs * 0.46);
  }
  // hair / hats
  if (cfg.hair) limb(headG, new THREE.BoxGeometry(hs * 1.0, hs * 0.3, hs * 0.95), cfg.hair, 0, hs * 0.95, -hs * 0.02);
  if (cfg.messyHair) {
    limb(headG, new THREE.BoxGeometry(hs * 0.4, hs * 0.22, hs * 0.3), cfg.hair, hs * 0.25, hs * 1.12, hs * 0.1);
    limb(headG, new THREE.BoxGeometry(hs * 0.3, hs * 0.2, hs * 0.3), cfg.hair, -hs * 0.3, hs * 1.1, -hs * 0.1);
  }
  if (cfg.ponytail) {
    limb(headG, new THREE.BoxGeometry(hs * 0.3, hs * 0.7, hs * 0.3), cfg.hair, 0, hs * 0.55, -hs * 0.6);
    limb(headG, new THREE.BoxGeometry(hs * 0.22, hs * 0.4, hs * 0.22), cfg.hair, 0, hs * 0.1, -hs * 0.66);
  }
  if (cfg.cap) {
    limb(headG, new THREE.CylinderGeometry(hs * 0.56, hs * 0.58, hs * 0.36, cfg.capPanels || 8), cfg.cap, 0, hs * 1.08, 0);
    limb(headG, new THREE.BoxGeometry(hs * 0.9, hs * 0.06, hs * 0.5), cfg.capBrim || cfg.cap, 0, hs * 0.92, hs * 0.62);
  }
  let rainHood = null, rainShell = null;
  if (cfg.canRain) {
    rainShell = limb(torso, new THREE.BoxGeometry(torsoW + 0.05 * s, torsoH + 0.06 * s, torsoD + 0.06 * s), cfg.rainCol, 0, torsoH / 2, 0);
    rainHood = new THREE.Group(); rainHood.position.y = torsoH + 0.05 * s; torso.add(rainHood);
    limb(rainHood, new THREE.BoxGeometry(hs * 1.2, hs * 1.2, hs * 1.15), cfg.rainCol, 0, hs * 0.55, -hs * 0.08);
    limb(rainHood, new THREE.BoxGeometry(hs * 0.8, hs * 0.75, 0.02), cfg.skin, 0, hs * 0.5, hs * 0.5);
    rainShell.visible = false; rainHood.visible = false;
  }
  let cameraProp = null;
  if (cfg.camera) {
    cameraProp = new THREE.Group();
    limb(cameraProp, new THREE.BoxGeometry(0.16 * s, 0.1 * s, 0.08 * s), 0x151515, 0, 0, 0);
    const lens = limb(cameraProp, new THREE.CylinderGeometry(0.04 * s, 0.045 * s, 0.08 * s, 8), 0x222222, 0, 0, 0.07 * s); lens.rotation.x = Math.PI / 2;
    cameraProp.position.set(0, torsoH * 0.55, torsoD / 2 + 0.08 * s);
    torso.add(cameraProp);
    // strap
    limb(torso, new THREE.BoxGeometry(0.03 * s, torsoH * 0.8, 0.01), 0x111111, -torsoW * 0.2, torsoH * 0.6, torsoD / 2 + 0.01).rotation.z = 0.5;
  }
  g.userData = { legs, arms, torso, hips, headG, hipY, scale: s, rainHood, rainShell, cameraProp, name: cfg.name };
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; } });
  return g;
}
function buildLuna() {
  const g = new THREE.Group();
  const white = 0xf2f0ea, grey = 0xd8d6d0;
  const body = new THREE.Group(); body.position.y = 0.46; g.add(body);
  limb(body, new THREE.BoxGeometry(0.26, 0.28, 0.62), white, 0, 0, 0);
  limb(body, new THREE.BoxGeometry(0.27, 0.16, 0.3), grey, 0, 0.08, -0.12);
  const legs = [];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const p = new THREE.Group(); p.position.set(sx * 0.09, -0.1, sz * 0.22); body.add(p);
    limb(p, new THREE.BoxGeometry(0.07, 0.36, 0.08), white, 0, -0.18, 0);
    legs.push(p);
  }
  const head = new THREE.Group(); head.position.set(0, 0.2, 0.34); body.add(head);
  limb(head, new THREE.BoxGeometry(0.22, 0.2, 0.22), white, 0, 0, 0);
  limb(head, new THREE.BoxGeometry(0.1, 0.09, 0.14), white, 0, -0.04, 0.16);
  limb(head, new THREE.BoxGeometry(0.05, 0.04, 0.03), 0x1a1a1a, 0, -0.03, 0.235);
  for (const sx of [-1, 1]) {
    const ear = limb(head, new THREE.ConeGeometry(0.05, 0.13, 4), white, sx * 0.07, 0.15, -0.02);
    limb(head, new THREE.ConeGeometry(0.03, 0.08, 4), 0xe8c8c0, sx * 0.07, 0.14, 0.0);
  }
  // eyes: dog's own left is +x when facing +z. Left eye blue, right eye brown.
  limb(head, new THREE.BoxGeometry(0.045, 0.04, 0.02), 0x4aa3e0, 0.06, 0.03, 0.112);   // left (blue)
  limb(head, new THREE.BoxGeometry(0.045, 0.04, 0.02), 0x6b4423, -0.06, 0.03, 0.112);  // right (brown)
  limb(body, new THREE.BoxGeometry(0.28, 0.07, 0.1), 0x3f8f3a, 0, 0.12, 0.27); // green collar
  const tail = new THREE.Group(); tail.position.set(0, 0.1, -0.31); body.add(tail);
  const tm = limb(tail, new THREE.BoxGeometry(0.09, 0.09, 0.34), 0xe8e6e0, 0, 0.1, -0.1); tm.rotation.x = -0.8;
  g.userData = { legs, body, head, tail, name: 'Luna' };
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return g;
}

// ---------------------------------------------------------------- audio (soft, low, nothing chirpy)
const audio = {
  ctx: null, master: null, muted: false, weather: 'sunny', rainGain: null, musicOn: false, musicTimer: 0, started: false,
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain(); this.master.gain.value = this.muted ? 0 : 0.5;
    this.master.connect(this.ctx.destination);
    // noise buffer
    const len = this.ctx.sampleRate * 2;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.noise = buf;
    // fire crackle bed
    const fire = this.ctx.createBufferSource(); fire.buffer = buf; fire.loop = true;
    const fl = this.ctx.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = 700;
    this.fireGain = this.ctx.createGain(); this.fireGain.gain.value = 0.05;
    fire.connect(fl); fl.connect(this.fireGain); this.fireGain.connect(this.master); fire.start();
    // rain
    const rn = this.ctx.createBufferSource(); rn.buffer = buf; rn.loop = true;
    const rl = this.ctx.createBiquadFilter(); rl.type = 'lowpass'; rl.frequency.value = 900;
    const rh = this.ctx.createBiquadFilter(); rh.type = 'highpass'; rh.frequency.value = 200;
    this.rainGain = this.ctx.createGain(); this.rainGain.gain.value = 0;
    rn.connect(rh); rh.connect(rl); rl.connect(this.rainGain); this.rainGain.connect(this.master); rn.start();
    this.setWeather(this.weather);
    this.started = true;
  },
  setWeather(w) {
    this.weather = w;
    if (this.rainGain) this.rainGain.gain.setTargetAtTime(w === 'rain' ? 0.16 : 0, this.ctx.currentTime, 0.5);
  },
  setMuted(m) { this.muted = m; if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 0.5, this.ctx.currentTime, 0.05); },
  crackle() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const s = this.ctx.createBufferSource(); s.buffer = this.noise;
    const f = this.ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 500 + Math.random() * 900; f.Q.value = 1.2;
    const g = this.ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.12 + Math.random() * 0.1, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.06 + Math.random() * 0.05);
    s.connect(f); f.connect(g); g.connect(this.master); s.start(t, Math.random()); s.stop(t + 0.15);
  },
  bird() { // low, soft coo: two gentle notes around 300-450 Hz
    if (!this.ctx || this.weather === 'rain') return;
    const t = this.ctx.currentTime;
    for (let i = 0; i < 2; i++) {
      const o = this.ctx.createOscillator(); o.type = 'sine';
      const base = 300 + Math.random() * 120;
      const st = t + i * 0.32;
      o.frequency.setValueAtTime(base, st); o.frequency.linearRampToValueAtTime(base * 0.85, st + 0.25);
      const g = this.ctx.createGain(); g.gain.setValueAtTime(0.0001, st); g.gain.linearRampToValueAtTime(0.05, st + 0.08); g.gain.linearRampToValueAtTime(0.0001, st + 0.28);
      o.connect(g); g.connect(this.master); o.start(st); o.stop(st + 0.3);
    }
  },
  note(freq, t, dur, vol) {
    const o = this.ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = freq;
    const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1200;
    const g = this.ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.05); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(f); f.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.05);
  },
  toggleMusic() {
    this.musicOn = !this.musicOn;
    if (this.musicOn) this.musicTimer = 0;
    return this.musicOn;
  },
  update(dt) {
    if (!this.ctx) return;
    this.crackleT = (this.crackleT || 0) - dt;
    if (this.crackleT <= 0) { this.crackle(); this.crackleT = 0.08 + Math.random() * 0.35; }
    this.birdT = (this.birdT || 3) - dt;
    if (this.birdT <= 0) { this.bird(); this.birdT = 5 + Math.random() * 9; }
    if (this.musicOn) {
      this.musicTimer -= dt;
      if (this.musicTimer <= 0) {
        const scale = [196, 220, 247, 294, 330, 392];
        const t = this.ctx.currentTime;
        this.note(scale[Math.floor(Math.random() * scale.length)], t, 1.2, 0.06);
        if (Math.random() < 0.4) this.note(98, t, 2.0, 0.05);
        this.musicTimer = 0.6 + Math.random() * 0.5;
      }
    }
  },
};

// ---------------------------------------------------------------- game state
const game = {
  phase: 'park',          // park | setup | sandbox
  setupStep: 0,           // index into setup sequence
  setupSeq: [],
  vehicles: {},
  items: [],              // placed items {id, type, x, z, rot, mesh, group}
  selected: null,         // {kind:'vehicle'|'item', ref}
  placing: null,          // ghost {type, x, z, rot, mesh, valid, movingId}
  nextId: 1,
  started: false,
};
const itemsGroup = new THREE.Group(); scene.add(itemsGroup);
const vehiclesGroup = new THREE.Group(); scene.add(vehiclesGroup);
const charsGroup = new THREE.Group(); scene.add(charsGroup);

// selection ring & rotate handle
const selRing = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.0, 24), new THREE.MeshBasicMaterial({ color: 0xffe08a, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false }));
selRing.rotation.x = -Math.PI / 2; selRing.position.y = 0.04; selRing.visible = false; scene.add(selRing);
const rotHandle = new THREE.Group();
{
  const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.16, 12), new THREE.MeshBasicMaterial({ color: 0xf2c27a }));
  rotHandle.add(knob);
  const arrow = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.07, 4, 10, Math.PI * 1.5), new THREE.MeshBasicMaterial({ color: 0x3a2416 }));
  arrow.rotation.x = Math.PI / 2; arrow.position.y = 0.07; rotHandle.add(arrow);
  rotHandle.visible = false; scene.add(rotHandle);
}

function makeVehicle(kind) {
  const mesh = kind === 'jeep' ? buildJeep() : buildSubaru();
  const grp = new THREE.Group(); grp.add(mesh);
  grp.userData = { kind, pick: 'vehicle' };
  mesh.traverse(o => { o.userData.owner = grp; });
  vehiclesGroup.add(grp);
  return { kind, group: grp, x: 0, z: 0, rot: 0, hw: mesh.userData.len / 2, hd: mesh.userData.wid / 2, arrived: false, path: null };
}
function syncVehicle(v) { v.group.position.set(v.x, 0, v.z); v.group.rotation.set(0, v.rot, 0); }

// ---------------------------------------------------------------- collision
function obbCorners(x, z, rot, hw, hd) {
  const c = Math.cos(rot), s = Math.sin(rot);
  const pts = [];
  for (const [a, b] of [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]]) pts.push([x + a * c + b * s, z - a * s + b * c]);
  return pts;
}
function obbOverlap(A, B, margin = 0) {
  const ca = obbCorners(A.x, A.z, A.rot, A.hw + margin, A.hd + margin), cb = obbCorners(B.x, B.z, B.rot, B.hw, B.hd);
  for (const poly of [ca, cb]) {
    for (let i = 0; i < 2; i++) {
      const p1 = poly[i], p2 = poly[i + 1];
      const ax = -(p2[1] - p1[1]), az = p2[0] - p1[0];
      let aMin = Infinity, aMax = -Infinity, bMin = Infinity, bMax = -Infinity;
      for (const p of ca) { const d = p[0] * ax + p[1] * az; aMin = Math.min(aMin, d); aMax = Math.max(aMax, d); }
      for (const p of cb) { const d = p[0] * ax + p[1] * az; bMin = Math.min(bMin, d); bMax = Math.max(bMax, d); }
      if (aMax < bMin || bMax < aMin) return false;
    }
  }
  return true;
}
function circleObb(cx, cz, r, B) {
  // transform circle into box space
  const c = Math.cos(-B.rot), s = Math.sin(-B.rot);
  const dx = cx - B.x, dz = cz - B.z;
  const lx = dx * Math.cos(B.rot) - dz * Math.sin(B.rot) * -1; // rotate by -rot
  const px = dx * Math.cos(B.rot) + dz * Math.sin(B.rot);
  const pz = -dx * Math.sin(B.rot) + dz * Math.cos(B.rot);
  const qx = clamp(px, -B.hw, B.hw), qz = clamp(pz, -B.hd, B.hd);
  return Math.hypot(px - qx, pz - qz) < r;
}
function allowedOverlap(typeA, itemB) {
  const pair = [typeA, itemB.type];
  const shelter = t => t === 'tarp';
  if (shelter(typeA) && (itemB.type === 'tent' || itemB.type === 'footprint')) return true;
  if (shelter(itemB.type) && (typeA === 'tent' || typeA === 'footprint')) return true;
  if ((typeA === 'tent' && itemB.type === 'footprint') || (typeA === 'footprint' && itemB.type === 'tent')) return true;
  return false;
}
function placementValid(type, x, z, rot, ignoreId) {
  const T = ITEM_TYPES[type];
  if (T.onTable) {
    // tablecloth goes on the picnic table
    if (Math.hypot(x - world.table.x, z - world.table.z) > 0.6) return false;
    return true;
  }
  const box = { x, z, rot, hw: T.hw, hd: T.hd };
  const B = world.bounds;
  for (const [cx, cz] of obbCorners(x, z, rot, T.hw, T.hd)) {
    if (Math.abs(cx) > B || cz > world.roadZ - 2.4 || cz < -B - 1) return false;
    if (inWater(cx, cz, 0.2)) return false;
  }
  for (const o of world.obstacles) {
    if (o.kind === 'table' && type === 'tablecloth') continue;
    if (circleObb(o.x, o.z, o.r * 0.9, box)) return false;
  }
  for (const k of ['jeep', 'subaru']) {
    const v = game.vehicles[k]; if (!v) continue;
    if (obbOverlap(box, v, 0.05)) return false;
  }
  for (const it of game.items) {
    if (it.id === ignoreId) continue;
    if (it.type === 'tablecloth') continue;
    if (allowedOverlap(type, it)) continue;
    const TI = ITEM_TYPES[it.type];
    if (obbOverlap(box, { x: it.x, z: it.z, rot: it.rot, hw: TI.hw, hd: TI.hd }, -0.04)) return false;
  }
  return true;
}
function vehicleValid(v, x, z, rot) {
  const box = { x, z, rot, hw: v.hw, hd: v.hd };
  for (const [cx, cz] of obbCorners(x, z, rot, v.hw, v.hd)) {
    if (Math.abs(cx) > world.bounds + 1 || cz > world.roadZ + 1.6 || cz < -world.bounds - 1) return false;
    if (inWater(cx, cz, 0.2)) return false;
  }
  for (const o of world.obstacles) if (circleObb(o.x, o.z, o.r * 0.9, box)) return false;
  const other = game.vehicles[v.kind === 'jeep' ? 'subaru' : 'jeep'];
  if (other && obbOverlap(box, other, 0.05)) return false;
  for (const it of game.items) { const TI = ITEM_TYPES[it.type]; if (it.type !== 'tablecloth' && obbOverlap(box, { x: it.x, z: it.z, rot: it.rot, hw: TI.hw, hd: TI.hd })) return false; }
  return true;
}

// ---------------------------------------------------------------- items
function addItem(type, x, z, rot) {
  const T = ITEM_TYPES[type];
  const mesh = T.build();
  const grp = new THREE.Group(); grp.add(mesh);
  if (T.onTable) { x = world.table.x; z = world.table.z; rot = world.table.rot; }
  grp.position.set(x, 0, z); grp.rotation.y = rot;
  grp.userData = { pick: 'item' };
  itemsGroup.add(grp);
  const it = { id: game.nextId++, type, x, z, rot, group: grp };
  grp.userData.item = it;
  mesh.traverse(o => { o.userData.owner = grp; });
  game.items.push(it);
  return it;
}
function removeItem(it) {
  itemsGroup.remove(it.group);
  game.items = game.items.filter(i => i !== it);
  if (game.selected && game.selected.ref === it) select(null);
}
function hiddenBehindCars(x, z) {
  const yaw = cam.yaw;
  const cx = Math.sin(yaw), cz = Math.cos(yaw); // toward camera
  const lx = Math.cos(yaw), lz = -Math.sin(yaw);
  const depth = x * cx + z * cz;
  for (const k of ['jeep', 'subaru']) {
    const v = game.vehicles[k]; if (!v) continue;
    const vd = v.x * cx + v.z * cz;
    if (vd < depth + 0.4) continue; // car is not closer to the camera
    const lat = Math.abs((x - v.x) * lx + (z - v.z) * lz);
    if (lat < 3.4) return true;
  }
  return false;
}
function findSetupSpot(type) {
  const T = ITEM_TYPES[type];
  let best = null, bestScore = -Infinity;
  const rx = world.pad.rx - 1.2, rz = world.pad.rz - 1.2;
  for (let x = -rx; x <= rx; x += 0.7) {
    for (let z = -rz; z <= rz; z += 0.7) {
      if ((x * x) / (rx * rx) + (z * z) / (rz * rz) > 1) continue;
      for (const rot of [0, Math.PI / 2, 0.5]) {
        if (!placementValid(type, x, z, rot, null)) continue;
        let score = 0;
        const df = Math.hypot(x - world.fire.x, z - world.fire.z);
        const dtb = Math.hypot(x - world.table.x, z - world.table.z);
        if (df < 3.2 || dtb < 3.0) score -= 8;
        score += Math.min(df, 8) * 0.15;
        let carD = 99;
        for (const k of ['jeep', 'subaru']) {
          const v = game.vehicles[k]; if (!v) continue;
          carD = Math.min(carD, Math.hypot(x - v.x, z - v.z));
        }
        score += Math.min(carD, 9) * 0.55;
        if (carD < 4.2) score -= 6;
        if (hiddenBehindCars(x, z)) score -= 14;
        // prefer the far side of the pad from the entrance, and a little toward the camera so the tent reads clearly
        score += -z * 0.12;
        const towardCam = x * Math.sin(cam.yaw) + z * Math.cos(cam.yaw);
        score += towardCam * 0.18;
        // keep some open ground, not jammed on the rim
        const rim = Math.sqrt((x * x) / (rx * rx) + (z * z) / (rz * rz));
        if (rim > 0.86) score -= 2;
        if (score > bestScore) { bestScore = score; best = { x, z, rot }; }
      }
    }
  }
  return best || findFreeSpot(type, null);
}
function findFreeSpot(type, near) {
  const T = ITEM_TYPES[type];
  if (T.onTable) return { x: world.table.x, z: world.table.z, rot: world.table.rot };
  const cx = near ? near.x : 0, cz = near ? near.z : 0;
  for (let r = 0; r < 9; r += 0.5) {
    for (let a = 0; a < TAU; a += 0.35) {
      const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
      for (const rot of [0, Math.PI / 2, 0.6]) if (placementValid(type, x, z, rot, null)) return { x, z, rot };
    }
  }
  return { x: 0, z: 3, rot: 0 };
}

// ghost
const ghostMats = {
  ok: new THREE.MeshLambertMaterial({ color: 0x7dff8a, transparent: true, opacity: 0.6, depthWrite: false }),
  bad: new THREE.MeshLambertMaterial({ color: 0xff5a4a, transparent: true, opacity: 0.6, depthWrite: false }),
};
function startPlacing(type, movingItem) {
  cancelPlacing(false);
  const T = ITEM_TYPES[type];
  const mesh = T.build();
  mesh.traverse(o => { if (o.isMesh) { o.material = ghostMats.ok; o.castShadow = false; } });
  const grp = new THREE.Group(); grp.add(mesh); scene.add(grp);
  let spot;
  if (movingItem) { spot = { x: movingItem.x, z: movingItem.z, rot: movingItem.rot }; movingItem.group.visible = false; }
  else {
    spot = (game.phase === 'setup' && (type === 'tarp' || type === 'footprint' || type === 'tent')) ? findSetupSpot(type) : findFreeSpot(type, null);
    const under = type === 'tent' ? game.items.find(i => i.type === 'footprint') : type === 'footprint' ? game.items.find(i => i.type === 'tarp') : null;
    if (under && placementValid(type, under.x, under.z, under.rot, null)) spot = { x: under.x, z: under.z, rot: under.rot };
  }
  game.placing = { type, x: spot.x, z: spot.z, rot: spot.rot, group: grp, movingId: movingItem ? movingItem.id : null, valid: true };
  select(null);
  updateGhost();
  updateUI();
}
function updateGhost() {
  const p = game.placing; if (!p) return;
  p.group.position.set(p.x, 0, p.z); p.group.rotation.y = p.rot;
  p.valid = placementValid(p.type, p.x, p.z, p.rot, p.movingId);
  p.group.traverse(o => { if (o.isMesh) o.material = p.valid ? ghostMats.ok : ghostMats.bad; });
  $('btnPlace').disabled = !p.valid;
}
function cancelPlacing(restore = true) {
  const p = game.placing; if (!p) return;
  scene.remove(p.group);
  if (restore && p.movingId) { const it = game.items.find(i => i.id === p.movingId); if (it) it.group.visible = true; }
  game.placing = null;
}
function confirmPlacing() {
  const p = game.placing; if (!p || !p.valid) { toast("That spot doesn't work"); return; }
  let it;
  if (p.movingId) {
    it = game.items.find(i => i.id === p.movingId);
    it.x = p.x; it.z = p.z; it.rot = p.rot; it.group.position.set(p.x, 0, p.z); it.group.rotation.y = p.rot; it.group.visible = true;
    scene.remove(p.group); game.placing = null;
    if (window.story && window.story.active) { window.story.onPlaced(it, true); select(null); }
    else select({ kind: 'item', ref: it });
  } else {
    it = addItem(p.type, p.x, p.z, p.rot);
    scene.remove(p.group); game.placing = null;
    if (game.phase === 'setup') onSetupPlaced(it);
    else if (window.story && window.story.active) { window.story.onPlaced(it, false); select(null); }
    else select({ kind: 'item', ref: it });
  }
  audio.init();
  updateUI();
}

// ---------------------------------------------------------------- phases
function setupSequence() { return world.weather === 'rain' ? ['tarp', 'footprint', 'tent'] : ['footprint', 'tent']; }
const STEP_TEXT = { tarp: 'Randal: set up the tarp', footprint: 'Randal: lay the tent footprint', tent: "Randal: pitch his tent" };
function beginSetup() {
  game.phase = 'setup';
  game.setupSeq = setupSequence(); game.setupStep = 0;
  select(null);
  startPlacing(game.setupSeq[0]);
  if (world.weather === 'rain') toast("It's raining, so the tarp goes up first");
  spawnCampers();
}
function onSetupPlaced(it) {
  randalBuild(it);
  game.setupStep++;
  if (game.setupStep < game.setupSeq.length) {
    setTimeout(() => { if (game.phase === 'setup' && !game.placing) startPlacing(game.setupSeq[game.setupStep]); }, 1400);
  } else {
    setTimeout(() => {
      game.phase = 'sandbox';
      toast("Camp's set up! Tap Randal's Subaru for gear");
      updateUI();
    }, 1600);
  }
}
function finishParking() {
  if (game.phase !== 'park') return;
  for (const k of ['jeep', 'subaru']) { const v = game.vehicles[k]; if (!v.arrived) { toast('The vehicles are still driving in'); return; } if (!vehicleValid(v, v.x, v.z, v.rot)) { toast('Move the vehicles so they are not overlapping'); return; } }
  select(null);
  beginSetup();
  updateUI();
}

// ---------------------------------------------------------------- UI helpers
const $ = id => document.getElementById(id);
let toastTimer = 0;
function toast(msg, ms = 2600) {
  const t = $('toast'); t.textContent = msg; t.classList.remove('hidden');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.add('hidden'), ms);
}
function show(id, on) { $(id).classList.toggle('hidden', !on); }
function updateUI() {
  const p = game.placing, s = game.selected;
  const prompt = $('prompt'), sub = $('promptSub');
  let title = '', subT = '';
  if (game.phase === 'park') { title = 'Park the vehicles'; subT = 'Drag each vehicle to park it, then tap Done'; }
  else if (game.phase === 'setup') { const st = game.setupSeq[Math.min(game.setupStep, game.setupSeq.length - 1)]; title = STEP_TEXT[st]; subT = 'Drag to position, rotate, then tap Place'; }
  else { title = VARIATIONS[world.variation]; subT = "Tap Randal's Subaru for gear"; }
  prompt.firstChild.nodeValue = title; sub.textContent = subT;

  const rotatable = !!p || (!!s && !(s.kind === 'item' && ITEM_TYPES[s.ref.type].onTable));
  show('btnRotL', rotatable); show('btnRotR', rotatable);
  show('btnPlace', !!p); show('btnCancel', !!p && (game.phase === 'sandbox' || game.phase === 'story'));
  show('btnPickup', !p && !!s && s.kind === 'item'); show('btnDelete', !p && !!s && s.kind === 'item');
  show('btnGear', !p && !!s && s.kind === 'vehicle' && s.ref.kind === 'subaru' && game.phase === 'sandbox');
  show('btnDone', game.phase === 'park');
  rotHandle.visible = rotatable && !(p && ITEM_TYPES[p.type].onTable);

  // selection ring
  let ringTarget = null, ringR = 1;
  if (p) { ringTarget = p; ringR = Math.max(ITEM_TYPES[p.type].hw, ITEM_TYPES[p.type].hd) + 0.35; }
  else if (s) { ringTarget = s.ref; ringR = s.kind === 'vehicle' ? 2.7 : Math.max(ITEM_TYPES[s.ref.type].hw, ITEM_TYPES[s.ref.type].hd) + 0.3; }
  if (ringTarget) { selRing.visible = true; selRing.position.set(ringTarget.x, 0.04, ringTarget.z); selRing.scale.setScalar(ringR); }
  else selRing.visible = false;
  if (rotHandle.visible && ringTarget) {
    const hr = ringR + 0.55;
    const a = ringTarget.rot;
    rotHandle.position.set(ringTarget.x + Math.cos(a) * hr, 0.25, ringTarget.z - Math.sin(a) * hr);
  }
}
function select(s) { game.selected = s; updateUI(); }

// ---------------------------------------------------------------- menu
function buildMenu() {
  const grid = $('menuGrid'); grid.innerHTML = '';
  for (const type of MENU_ORDER) {
    const b = document.createElement('button'); b.dataset.type = type;
    const cv = document.createElement('canvas'); cv.width = 48; cv.height = 48;
    b.appendChild(cv);
    const lab = document.createElement('span'); lab.textContent = ITEM_TYPES[type].name; b.appendChild(lab);
    b.addEventListener('click', () => {
      closeMenu();
      if (type === 'tarp' || type === 'tent' || type === 'footprint') { /* allowed in sandbox */ }
      startPlacing(type);
    });
    grid.appendChild(b);
    renderIcon(cv, type);
  }
}
// tiny icon renderer: draw item from a side-ish view into 2d canvas using an offscreen three render
let iconRenderer = null, iconScene = null, iconCam = null;
function renderIcon(cv, type) {
  if (!iconRenderer) {
    iconRenderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    iconRenderer.setSize(96, 96, false); iconRenderer.outputColorSpace = THREE.SRGBColorSpace;
    iconScene = new THREE.Scene();
    iconScene.add(new THREE.HemisphereLight(0xffffff, 0x665544, 1.2));
    const dl = new THREE.DirectionalLight(0xffffff, 1.4); dl.position.set(3, 5, 4); iconScene.add(dl);
    iconCam = new THREE.PerspectiveCamera(35, 1, 0.01, 50);
  }
  const obj = ITEM_TYPES[type].build();
  iconScene.add(obj);
  const box = new THREE.Box3().setFromObject(obj); const size = box.getSize(new THREE.Vector3()); const ctr = box.getCenter(new THREE.Vector3());
  const r = Math.max(size.x, size.y, size.z) * 1.35 + 0.1;
  iconCam.position.set(ctr.x + r * 0.8, ctr.y + r * 0.75, ctr.z + r * 0.9); iconCam.lookAt(ctr);
  iconRenderer.render(iconScene, iconCam);
  cv.getContext('2d').drawImage(iconRenderer.domElement, 0, 0);
  iconScene.remove(obj);
}
function openMenu() { $('menu').classList.remove('hidden'); $('toast').classList.add('hidden'); refreshMenuMarks(); }
function closeMenu() { $('menu').classList.add('hidden'); }
function refreshMenuMarks() {
  for (const b of $('menuGrid').children) b.classList.toggle('placed', game.items.some(i => i.type === b.dataset.type));
}

// ---------------------------------------------------------------- campers
const chars = [];
function makeChar(kind) {
  let mesh;
  if (kind === 'randal') mesh = buildPerson({ name: 'Randal', scale: 1.0, stocky: true, skin: 0xe8b894, beard: 0xc98a55, cap: 0x1f1f22, capBrim: 0x1f1f22, sunglasses: true, jacket: 0xe0602e, jacketDark: 0xc44e22, hood: 0x2a2a2e, puffer: true, pants: 0x6b6b45, shoes: 0x6b4a2e });
  else if (kind === 'joseph') mesh = buildPerson({ name: 'Joseph', scale: 1.1, skin: 0xecc09a, beard: 0xa8643a, hair: 0xb0703f, messyHair: true, cap: 0xc2a878, capBrim: 0xb09868, capPanels: 5, jacket: 0xc2a578, hoodDown: true, pants: 0x2f3440, shoes: 0x3a2a20 });
  else if (kind === 'emily') mesh = buildPerson({ name: 'Emily', scale: 0.9, petite: true, skin: 0xd9a77f, hair: 0x141214, ponytail: true, jacket: 0x3a3a3e, stripes: true, pants: 0x2c2e33, cargo: true, shoes: 0x151515, watch: true, camera: true, canRain: true, rainCol: 0x141416 });
  else mesh = buildLuna();
  mesh.userData.kind = kind;
  mesh.traverse(o => { o.userData.owner = mesh; });
  charsGroup.add(mesh);
  mesh.scale.setScalar(kind === 'luna' ? 1.2 : 1.25);
  const c = { kind, mesh, x: 0, z: 0, rot: 0, state: 'idle', timer: rr(1, 3), target: null, speed: kind === 'luna' ? 1.6 : 1.15, walkPhase: rr(0, 6), sitOn: null, task: null, name: mesh.userData.name, visible: false };
  mesh.visible = false;
  chars.push(c);
  return c;
}
function spawnCampers() {
  if (chars.length && chars[0].visible) return;
  if (!chars.length) { makeChar('randal'); makeChar('joseph'); makeChar('emily'); makeChar('luna'); }
  const spots = { jeep: game.vehicles.jeep, subaru: game.vehicles.subaru };
  const place = (c, v, side) => {
    const a = v.rot + Math.PI / 2 * side;
    c.x = v.x + Math.cos(a) * 1.6; c.z = v.z - Math.sin(a) * 1.6;
    c.mesh.visible = true; c.visible = true; c.state = 'idle'; c.timer = rr(0.5, 2);
  };
  const byKind = k => chars.find(c => c.kind === k);
  place(byKind('joseph'), spots.jeep, 1);
  place(byKind('emily'), spots.jeep, -1);
  place(byKind('randal'), spots.subaru, 1);
  place(byKind('luna'), spots.jeep, -1); const l = byKind('luna'); l.x += 0.8;
  setEmilyRain();
}
function setEmilyRain() {
  const e = chars.find(c => c.kind === 'emily'); if (!e) return;
  const on = world.weather === 'rain';
  const u = e.mesh.userData;
  if (u.rainShell) { u.rainShell.visible = on; u.rainHood.visible = on; }
}
function removeCampers() { for (const c of chars) { c.mesh.visible = false; c.visible = false; c.sitOn = null; c.task = null; } }

function blockedForWalker(x, z, c) {
  for (const o of world.obstacles) if (o.kind !== 'tree' || true) { if (Math.hypot(x - o.x, z - o.z) < o.r + 0.25 && o.kind !== 'tree') return true; }
  for (const k of ['jeep', 'subaru']) { const v = game.vehicles[k]; if (v && circleObb(x, z, 0.3, v)) return true; }
  for (const it of game.items) {
    const T = ITEM_TYPES[it.type];
    if (T.flat || it.type === 'tablecloth' || it.type === 'tarp') continue;
    if (c && c.sitOn === it) continue;
    if (circleObb(x, z, 0.25, { x: it.x, z: it.z, rot: it.rot, hw: T.hw, hd: T.hd })) return true;
  }
  if (inWater(x, z, 0.3)) return true;
  return false;
}
function randomSitePoint() {
  for (let i = 0; i < 20; i++) {
    const x = rr(-world.pad.rx - 1, world.pad.rx + 1), z = rr(-world.pad.rz - 1, world.pad.rz + 1);
    if (!blockedForWalker(x, z)) return { x, z };
  }
  return { x: 0, z: 3 };
}
function tieOut() { return game.items.find(i => i.type === 'tieOut'); }
const TIE_RADIUS = 3.2;

function chooseActivity(c) {
  c.sitOn = null;
  const r = Math.random();
  if (c.kind === 'luna') {
    const tie = tieOut();
    if (r < 0.3) { c.state = 'lie'; c.timer = rr(4, 9); return; }
    if (r < 0.5) { c.state = 'sniff'; c.timer = rr(2, 4); return; }
    let p;
    if (tie) { const a = rr(0, TAU), d = rr(0.3, TIE_RADIUS - 0.4); p = { x: tie.x + Math.cos(a) * d, z: tie.z + Math.sin(a) * d }; }
    else if (r < 0.75) { const o = chars.find(o => o.kind !== 'luna' && o.visible); p = o ? { x: o.x + rr(-1, 1), z: o.z + rr(-1, 1) } : randomSitePoint(); }
    else p = randomSitePoint();
    c.target = p; c.state = 'walk'; return;
  }
  // people
  const seats = game.items.filter(i => ITEM_TYPES[i.type].seat && !chars.some(o => o !== c && o.sitOn === i));
  if (seats.length && r < 0.3) {
    const s = pick(seats); c.sitOn = s; c.target = { x: s.x, z: s.z }; c.state = 'walkToSit'; return;
  }
  if (r < 0.55) { const a = rr(0, TAU); c.target = { x: world.fire.x + Math.cos(a) * 1.6, z: world.fire.z + Math.sin(a) * 1.6 }; c.state = 'walkToFire'; return; }
  if (c.kind === 'emily' && r < 0.72) { c.target = randomSitePoint(); c.state = 'walkToPhoto'; return; }
  c.target = randomSitePoint(); c.state = 'walk';
}
function randalBuild(it) {
  const c = chars.find(c => c.kind === 'randal'); if (!c || !c.visible) return;
  const T = ITEM_TYPES[it.type];
  const a = it.rot + Math.PI / 2;
  c.sitOn = null;
  c.target = { x: it.x + Math.cos(a) * (T.hd + 0.6), z: it.z - Math.sin(a) * (T.hd + 0.6) };
  c.state = 'walkToBuild'; c.task = it; c.buildFacing = Math.atan2(it.x - c.target.x, it.z - c.target.z);
}
function faceTowards(c, x, z) { return Math.atan2(x - c.x, z - c.z); }

function updateChar(c, dt, time) {
  if (!c.visible) return;
  const u = c.mesh.userData;
  const moving = c.state.startsWith('walk');
  if (moving && c.target) {
    const dx = c.target.x - c.x, dz = c.target.z - c.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.15) {
      if (c.state === 'walkToSit' && c.sitOn) { c.state = 'sit'; c.timer = rr(6, 14); c.x = c.sitOn.x; c.z = c.sitOn.z; c.rot = c.sitOn.rot + (Math.random() < 0.5 ? 0 : 0); }
      else if (c.state === 'walkToFire') { c.state = 'fire'; c.timer = rr(5, 12); c.rot = faceTowards(c, world.fire.x, world.fire.z); }
      else if (c.state === 'walkToPhoto') { c.state = 'photo'; c.timer = 3.2; }
      else if (c.state === 'walkToBuild') { c.state = 'build'; c.timer = 2.4; if (c.task) c.rot = faceTowards(c, c.task.x, c.task.z); }
      else { c.state = 'idle'; c.timer = rr(1.5, 4); }
    } else {
      let vx = dx / d, vz = dz / d;
      // simple obstacle avoidance: probe ahead
      const px = c.x + vx * 0.6, pz = c.z + vz * 0.6;
      if (blockedForWalker(px, pz, c) && c.state !== 'walkToSit') {
        const lx = -vz, lz = vx;
        if (!blockedForWalker(c.x + lx * 0.6, c.z + lz * 0.6, c)) { vx = lx; vz = lz; }
        else { vx = -lx; vz = -lz; }
        c.stuck = (c.stuck || 0) + dt;
        if (c.stuck > 2.5) { c.stuck = 0; c.state = 'idle'; c.timer = 1; }
      }
      const sp = c.speed * (c.kind === 'luna' && c.state === 'walk' ? 1.1 : 1);
      c.x += vx * sp * dt; c.z += vz * sp * dt;
      const want = Math.atan2(vx, vz);
      c.rot += angDiff(c.rot, want) * Math.min(1, dt * 8);
      c.walkPhase += dt * sp * 7;
    }
  } else {
    c.timer -= dt;
    if (c.state === 'build' && c.timer <= 0) { c.task = null; c.state = 'idle'; c.timer = rr(1, 3); }
    else if (c.timer <= 0 && !(c.kind === 'randal' && c.task)) chooseActivity(c);
    if (c.state === 'sit' && c.sitOn && !game.items.includes(c.sitOn)) { c.sitOn = null; c.state = 'idle'; c.timer = 0.5; }
  }
  // tie-out constraint for Luna
  if (c.kind === 'luna') {
    const tie = tieOut();
    if (tie) { const dx = c.x - tie.x, dz = c.z - tie.z, d = Math.hypot(dx, dz); if (d > TIE_RADIUS) { c.x = tie.x + dx / d * TIE_RADIUS; c.z = tie.z + dz / d * TIE_RADIUS; } }
  }
  // apply pose
  const m = c.mesh;
  m.position.set(c.x, 0, c.z); m.rotation.set(0, c.rot, 0);
  const swing = moving ? Math.sin(c.walkPhase) * 0.55 : 0;
  if (c.kind === 'luna') {
    u.legs.forEach((l, i) => { l.rotation.x = swing * (i % 3 === 0 ? 1 : -1); });
    u.tail.rotation.y = Math.sin(time * 6) * 0.4;
    const lying = c.state === 'lie';
    u.body.position.y = lerp(u.body.position.y, lying ? 0.2 : 0.46, Math.min(1, dt * 6));
    u.body.rotation.x = 0;
    u.head.rotation.x = c.state === 'sniff' ? 0.6 + Math.sin(time * 5) * 0.1 : 0;
    if (lying) u.legs.forEach(l => { l.rotation.x = -1.3; });
    m.position.y = 0;
  } else {
    u.legs[0].rotation.x = swing; u.legs[1].rotation.x = -swing;
    u.arms[0].rotation.x = -swing * 0.7; u.arms[1].rotation.x = swing * 0.7;
    u.arms[0].rotation.z = 0.05; u.arms[1].rotation.z = -0.05;
    let bodyY = 0, legBend = 0;
    if (c.state === 'sit') { bodyY = -0.36 * u.scale; u.legs[0].rotation.x = -1.45; u.legs[1].rotation.x = -1.45; }
    if (c.state === 'build') { const k = Math.sin(time * 7); u.arms[0].rotation.x = -1.2 + k * 0.5; u.arms[1].rotation.x = -1.2 - k * 0.5; bodyY = -0.15 + Math.abs(k) * 0.05; }
    if (c.state === 'photo') { u.arms[0].rotation.x = -1.5; u.arms[1].rotation.x = -1.5; if (u.cameraProp) u.cameraProp.position.y = u.torso.children ? 0.95 * u.scale : 0; }
    else if (u.cameraProp) u.cameraProp.position.y = 0.33 * u.scale;
    u.hips.position.y = lerp(u.hips.position.y, u.hipY + bodyY, Math.min(1, dt * 8));
    // idle breathing
    if (!moving) u.torso.rotation.x = Math.sin(time * 1.5 + c.walkPhase) * 0.015;
    if (c.state === 'fire') u.headG.rotation.x = 0.15;
    else u.headG.rotation.x = 0;
  }
}

// ---------------------------------------------------------------- camera
const cam = { yaw: Math.PI * 0.22, yawTarget: Math.PI * 0.22, dist: 24, distTarget: 24, pitch: 0.78, focus: new THREE.Vector3(0, 0, 1.0) };
const zoomLimits = { min: 16, max: 48 };
// Distance at which the pad (plus a thin ring) fills most of the screen.
function defaultDist() {
  const yaw = Math.PI * 0.22;
  const sp = Math.sin(cam.pitch);
  const rx = world.pad.rx * 1.06 + 0.8, rz = world.pad.rz * 1.06 + 0.8;
  let maxX = 0.1, maxY = 0.1;
  for (let i = 0; i < 64; i++) {
    const a = i / 64 * TAU;
    const x = Math.cos(a) * rx, z = Math.sin(a) * rz - cam.focus.z;
    const sx = x * Math.cos(yaw) - z * Math.sin(yaw);
    const sy = -(x * Math.sin(yaw) + z * Math.cos(yaw)) * sp;
    maxX = Math.max(maxX, Math.abs(sx));
    maxY = Math.max(maxY, Math.abs(sy));
  }
  const halfH = viewH / 2;
  const halfW = halfH * camera.aspect;
  const need = Math.max(maxY / (halfH * 0.94), maxX / (halfW * 0.94));
  return 24 * need;
}
function updateCamera(dt) {
  const dy = angDiff(cam.yaw, cam.yawTarget);
  cam.yaw += dy * Math.min(1, dt * 6);
  cam.dist += (cam.distTarget - cam.dist) * Math.min(1, dt * 8);
  // fit: portrait needs more distance
  updateOrtho();
  const d = 60;
  const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
  camera.position.set(cam.focus.x + Math.sin(cam.yaw) * cp * d, cam.focus.y + sp * d, cam.focus.z + Math.cos(cam.yaw) * cp * d);
  camera.lookAt(cam.focus);
  camera.updateMatrixWorld();
}
function rotateView(dir) { cam.yawTarget += dir * Math.PI / 2; }

// ---------------------------------------------------------------- picking
const raycaster = new THREE.Raycaster();
const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
function ndcOf(cx, cy) { return new THREE.Vector2(cx / window.innerWidth * 2 - 1, -(cy / window.innerHeight) * 2 + 1); }
function groundAt(cx, cy) {
  raycaster.setFromCamera(ndcOf(cx, cy), camera);
  const hit = new THREE.Vector3();
  raycaster.ray.intersectPlane(groundPlane, hit);
  return hit;
}
function pickAt(cx, cy) {
  raycaster.setFromCamera(ndcOf(cx, cy), camera);
  const objs = [];
  if (rotHandle.visible) objs.push(rotHandle);
  objs.push(vehiclesGroup, itemsGroup, charsGroup);
  const hits = raycaster.intersectObjects(objs, true);
  for (const h of hits) {
    let o = h.object;
    if (o === rotHandle.children[0] || o === rotHandle.children[1] || o.parent === rotHandle) return { kind: 'handle' };
    while (o && !o.userData.owner && !o.userData.pick && !o.userData.kind) o = o.parent;
    if (!o) continue;
    const root = o.userData.owner || o;
    if (root.userData.pick === 'vehicle') { const v = game.vehicles[root.userData.kind]; return { kind: 'vehicle', ref: v }; }
    if (root.userData.pick === 'item') { if (!root.visible) continue; return { kind: 'item', ref: root.userData.item }; }
    if (root.userData.kind && chars.includes(chars.find(c => c.mesh === root))) return { kind: 'char', ref: chars.find(c => c.mesh === root) };
  }
  return null;
}

// ---------------------------------------------------------------- input
const pointers = new Map();
let gesture = null; // {type:'drag'|'rotate'|'pinch'|'none', ...}
let downInfo = null;
function handleTarget() {
  const p = game.placing;
  if (p) return p;
  return game.selected ? game.selected.ref : null;
}
canvas.addEventListener('pointerdown', e => {
  e.preventDefault();
  audio.init();
  canvas.setPointerCapture && canvas.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (window.story && window.story.active && !game.placing) { window.story.pointerDown(e); return; }
  if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    gesture = { type: 'pinch', d0: Math.hypot(a.x - b.x, a.y - b.y), dist0: cam.distTarget, ang0: Math.atan2(b.y - a.y, b.x - a.x), turned: false };
    downInfo = null;
    return;
  }
  if (pointers.size > 2) return;
  const hit = pickAt(e.clientX, e.clientY);
  const g = groundAt(e.clientX, e.clientY);
  downInfo = { x: e.clientX, y: e.clientY, hit, g, moved: false, t: performance.now() };
  gesture = { type: 'pending' };
  if (hit && hit.kind === 'handle') {
    const t = handleTarget();
    if (t) { gesture = { type: 'rotate', startAng: Math.atan2(g.z - t.z, g.x - t.x), startRot: t.rot, target: t }; downInfo.moved = true; }
  }
});
canvas.addEventListener('pointermove', e => {
  if (window.story && window.story.active && !game.placing && window.story.ownsPointer(e)) { window.story.pointerMove(e); return; }
  if (!pointers.has(e.pointerId)) return;
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (gesture && gesture.type === 'pinch' && pointers.size >= 2) {
    const [a, b] = [...pointers.values()];
    const d = Math.hypot(a.x - b.x, a.y - b.y);
    cam.distTarget = clamp(gesture.dist0 * gesture.d0 / Math.max(1, d), zoomLimits.min, zoomLimits.max);
    const ang = Math.atan2(b.y - a.y, b.x - a.x);
    const da = angDiff(gesture.ang0, ang);
    if (!gesture.turned && Math.abs(da) > 0.5) { rotateView(da > 0 ? -1 : 1); gesture.turned = true; }
    return;
  }
  if (!downInfo) return;
  const dx = e.clientX - downInfo.x, dy = e.clientY - downInfo.y;
  if (!downInfo.moved && Math.hypot(dx, dy) > 7) {
    downInfo.moved = true;
    const hit = downInfo.hit;
    const p = game.placing;
    if (p) {
      gesture = { type: 'dragGhost', ox: p.x - downInfo.g.x, oz: p.z - downInfo.g.z };
    } else if (hit && hit.kind === 'vehicle' && (game.phase === 'park' || game.phase === 'sandbox')) {
      select({ kind: 'vehicle', ref: hit.ref });
      const vv = hit.ref;
      if (vehicleValid(vv, vv.x, vv.z, vv.rot)) vv.lastGood = { x: vv.x, z: vv.z, rot: vv.rot };
      gesture = { type: 'dragVehicle', v: vv, ox: vv.x - downInfo.g.x, oz: vv.z - downInfo.g.z };
    } else if (hit && hit.kind === 'item' && game.phase === 'sandbox') {
      select({ kind: 'item', ref: hit.ref });
      gesture = { type: 'dragItem', it: hit.ref, ox: hit.ref.x - downInfo.g.x, oz: hit.ref.z - downInfo.g.z, startX: hit.ref.x, startZ: hit.ref.z };
    } else gesture = { type: 'none' };
  }
  if (!downInfo.moved) return;
  const g = groundAt(e.clientX, e.clientY);
  if (!g) return;
  if (gesture.type === 'rotate') {
    const t = gesture.target;
    const ang = Math.atan2(g.z - t.z, g.x - t.x);
    let rot = gesture.startRot - (ang - gesture.startAng);
    t.rot = rot; applyRot(t);
  } else if (gesture.type === 'dragGhost') {
    const p = game.placing; if (!p) return;
    if (ITEM_TYPES[p.type].onTable) return;
    p.x = g.x + gesture.ox; p.z = g.z + gesture.oz; updateGhost(); updateUI();
  } else if (gesture.type === 'dragVehicle') {
    const v = gesture.v; if (!v.arrived) return;
    v.x = g.x + gesture.ox; v.z = g.z + gesture.oz; syncVehicle(v); tintVehicle(v); updateUI();
  } else if (gesture.type === 'dragItem') {
    const it = gesture.it;
    if (ITEM_TYPES[it.type].onTable) return;
    const nx = g.x + gesture.ox, nz = g.z + gesture.oz;
    if (placementValid(it.type, nx, nz, it.rot, it.id)) { it.x = nx; it.z = nz; it.group.position.set(nx, 0, nz); }
    updateUI();
  }
});
function endPointer(e) {
  if (window.story && window.story.active && window.story.ownsPointer(e)) { window.story.pointerUp(e); pointers.delete(e.pointerId); return; }
  if (!pointers.has(e.pointerId)) return;
  pointers.delete(e.pointerId);
  if (gesture && gesture.type === 'pinch') { if (pointers.size === 0) gesture = null; return; }
  if (downInfo && !downInfo.moved) onTap(downInfo);
  if (gesture && gesture.type === 'dragVehicle') {
    const v = gesture.v;
    if (!vehicleValid(v, v.x, v.z, v.rot)) {
      toast('That spot overlaps something');
      if (v.lastGood) { v.x = v.lastGood.x; v.z = v.lastGood.z; v.rot = v.lastGood.rot; syncVehicle(v); }
    } else v.lastGood = { x: v.x, z: v.z, rot: v.rot };
    untintVehicle(v);
  }
  if (gesture && gesture.type === 'rotate' && gesture.target && gesture.target.kind && game.vehicles[gesture.target.kind] === gesture.target) snapVehicleIfInvalid(gesture.target);
  downInfo = null; gesture = null;
}
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);
canvas.addEventListener('wheel', e => { e.preventDefault(); cam.distTarget = clamp(cam.distTarget * (e.deltaY > 0 ? 1.08 : 0.92), zoomLimits.min, zoomLimits.max); }, { passive: false });
canvas.addEventListener('contextmenu', e => e.preventDefault());

function applyRot(t) {
  if (t.group) t.group.rotation.y = t.rot;
  if (game.placing && t === game.placing) updateGhost();
  if (t.kind && game.vehicles[t.kind] === t) { syncVehicle(t); }
  updateUI();
}
function tintVehicle(v) {
  const ok = vehicleValid(v, v.x, v.z, v.rot);
  v.group.traverse(o => { if (o.isMesh) { if (!o.userData.origMat) o.userData.origMat = o.material; o.material = ok ? o.userData.origMat : ghostMats.bad; } });
}
function untintVehicle(v) { v.group.traverse(o => { if (o.isMesh && o.userData.origMat) o.material = o.userData.origMat; }); }

let nameTimer = 0;
function showName(c) {
  const tag = $('nametag');
  tag.textContent = c.name; tag.classList.remove('hidden');
  tag.userData = c;
  clearTimeout(nameTimer); nameTimer = setTimeout(() => tag.classList.add('hidden'), 2200);
}
function updateNameTag() {
  const tag = $('nametag'); if (tag.classList.contains('hidden') || !tag.userData) return;
  const c = tag.userData;
  const v = new THREE.Vector3(c.x, c.kind === 'luna' ? 0.9 : 2.1 * (c.mesh.userData.scale || 1), c.z).project(camera);
  tag.style.left = ((v.x * 0.5 + 0.5) * window.innerWidth) + 'px';
  tag.style.top = ((-v.y * 0.5 + 0.5) * window.innerHeight) + 'px';
}

function onTap(info) {
  const hit = info.hit;
  const p = game.placing;
  if (hit && hit.kind === 'char') { showName(hit.ref); return; }
  if (p && window.story && window.story.active) { window.story.onPlaceTap(info); return; }
  if (p) {
    // tap to move ghost there
    if (!ITEM_TYPES[p.type].onTable && info.g) { p.x = info.g.x; p.z = info.g.z; updateGhost(); updateUI(); }
    return;
  }
  if (hit && hit.kind === 'vehicle') {
    const v = hit.ref;
    if (game.phase === 'sandbox' && v.kind === 'subaru') { select({ kind: 'vehicle', ref: v }); openMenu(); return; }
    if (game.phase === 'park' || game.phase === 'sandbox') { select({ kind: 'vehicle', ref: v }); return; }
    return;
  }
  if (hit && hit.kind === 'item') {
    if (game.phase !== 'sandbox') return;
    if (hit.ref.type === 'speaker') { audio.init(); const on = audio.toggleMusic(); toast(on ? 'Speaker on: soft music' : 'Speaker off'); }
    select({ kind: 'item', ref: hit.ref });
    return;
  }
  select(null);
}

// ---------------------------------------------------------------- buttons
function snapVehicleIfInvalid(v) {
  if (vehicleValid(v, v.x, v.z, v.rot)) { v.lastGood = { x: v.x, z: v.z, rot: v.rot }; untintVehicle(v); return; }
  toast('That turn overlaps something');
  if (v.lastGood) { v.x = v.lastGood.x; v.z = v.lastGood.z; v.rot = v.lastGood.rot; syncVehicle(v); }
  untintVehicle(v);
}
function rotateCurrent(delta) {
  const t = handleTarget(); if (!t) return;
  const isVeh = t.kind && game.vehicles[t.kind] === t;
  if (isVeh && vehicleValid(t, t.x, t.z, t.rot)) t.lastGood = { x: t.x, z: t.z, rot: t.rot };
  t.rot += delta; applyRot(t);
  if (isVeh) snapVehicleIfInvalid(t);
}
$('btnRotL').onclick = () => rotateCurrent(Math.PI / 12);
$('btnRotR').onclick = () => rotateCurrent(-Math.PI / 12);
$('btnPlace').onclick = () => confirmPlacing();
$('btnCancel').onclick = () => { cancelPlacing(true); updateUI(); };
$('btnPickup').onclick = () => { const s = game.selected; if (s && s.kind === 'item') startPlacing(s.ref.type, s.ref); };
$('btnDelete').onclick = () => { const s = game.selected; if (s && s.kind === 'item') { removeItem(s.ref); toast('Put back in the Subaru'); updateUI(); } };
$('btnGear').onclick = () => openMenu();
$('btnDone').onclick = () => finishParking();
$('btnMenuClose').onclick = () => closeMenu();
$('btnCamL').onclick = () => rotateView(1);
$('btnCamR').onclick = () => rotateView(-1);
$('btnMute').onclick = () => { audio.init(); audio.setMuted(!audio.muted); $('btnMute').textContent = audio.muted ? 'Muted' : 'Sound on'; };
$('btnNew').onclick = () => { if (window.story && window.story.active) window.story.restart(); else newGame(); };
$('tip').onclick = () => $('tip').classList.add('hidden');
$('btnStart').onclick = () => { $('start').classList.add('hidden'); audio.init(); game.started = true; if (window.story) window.story.begin(); };

// ---------------------------------------------------------------- new game / vehicles arrival
function pickWeather() {
  if (params.get('weather')) return params.get('weather');
  const r = Math.random(); return r < 0.45 ? 'sunny' : r < 0.75 ? 'overcast' : 'rain';
}
function newGame(variation, weather) {
  cancelPlacing(false);
  closeMenu();
  for (const it of [...game.items]) removeItem(it);
  select(null);
  seed = (Math.random() * 1e9) | 0; rng = mulberry32(seed);
  const v = variation !== undefined ? variation : (params.get('site') !== null ? +params.get('site') % 5 : Math.floor(Math.random() * 5));
  const w = weather || pickWeather();
  generateSite(v, w);
  setEmilyRain();
  // vehicles
  for (const k of ['jeep', 'subaru']) if (game.vehicles[k]) vehiclesGroup.remove(game.vehicles[k].group);
  game.vehicles.jeep = makeVehicle('jeep');
  game.vehicles.subaru = makeVehicle('subaru');
  const rz = world.roadZ;
  const J = game.vehicles.jeep, S = game.vehicles.subaru;
  J.x = -30; J.z = rz; J.rot = 0; J.arrived = false;
  S.x = -38; S.z = rz; S.rot = 0; S.arrived = false;
  // park them side by side at the pad edge by the entrance, clear of the fire pit and table
  const spots = arrivalSpots();
  J.path = [{ x: world.spurX - 0.2, z: rz }, { x: world.spurX, z: world.pad.rz + 0.6, via: true }, spots.jeep];
  S.path = [{ x: world.spurX + 0.2, z: rz }, { x: world.spurX, z: world.pad.rz + 0.6, via: true }, spots.subaru];
  J.parkRot = spots.rot; S.parkRot = spots.rot;
  // make sure default spots are valid-ish: search
  syncVehicle(J); syncVehicle(S);
  game.phase = 'park'; game.setupStep = 0;
  removeCampers();
  cam.yawTarget = Math.PI * 0.22;
  cam.distTarget = defaultDist();
  cam.dist = cam.distTarget;
  zoomLimits.min = cam.distTarget * 0.55;
  zoomLimits.max = cam.distTarget * 2.1;
  $('tip').classList.remove('hidden');
  $('tip').textContent = 'Drag a vehicle to move it. Use the round handle or the turn buttons to rotate it. Pinch to zoom, arrows to turn the view.';
  updateUI();
}
function updateArrivals(dt) {
  for (const k of ['jeep', 'subaru']) {
    const v = game.vehicles[k]; if (!v || v.arrived) continue;
    const tgt = v.path[0];
    const dx = tgt.x - v.x, dz = tgt.z - v.z, d = Math.hypot(dx, dz);
    if (d < 0.2) {
      v.path.shift();
      if (!v.path.length) {
        v.arrived = true;
        if (v.parkRot !== undefined) { v.rot = v.parkRot; syncVehicle(v); }
        v.lastGood = { x: v.x, z: v.z, rot: v.rot };
        if (k === 'jeep') select({ kind: 'vehicle', ref: v });
      }
      continue;
    }
    const sp = 7;
    v.x += dx / d * Math.min(d, sp * dt); v.z += dz / d * Math.min(d, sp * dt);
    const want = Math.atan2(dx, dz) - Math.PI / 2; // model faces +x, so rot = heading - 90deg
    v.rot += angDiff(v.rot, want) * Math.min(1, dt * 5);
    syncVehicle(v);
  }
}
function arrivalSpots() {
  const rot = Math.PI / 2; // nose toward the site, length along z
  const z0 = world.pad.rz - 3.6;
  const base = world.spurX;
  const cand = [];
  for (const gap of [4.2, 5.0, 3.6]) {
    cand.push({ jeep: { x: base - gap, z: z0 }, subaru: { x: base + gap, z: z0 } });
    cand.push({ jeep: { x: base - gap - 1.5, z: z0 }, subaru: { x: base + gap - 1.5, z: z0 } });
    cand.push({ jeep: { x: base - gap + 1.5, z: z0 }, subaru: { x: base + gap + 1.5, z: z0 } });
  }
  const J = game.vehicles.jeep, S = game.vehicles.subaru;
  for (const c of cand) {
    const jok = vehicleValid(J, c.jeep.x, c.jeep.z, rot);
    // check subaru against jeep at its candidate spot
    const sx = J.x, sz = J.z, sr = J.rot;
    J.x = c.jeep.x; J.z = c.jeep.z; J.rot = rot;
    const sok = vehicleValid(S, c.subaru.x, c.subaru.z, rot);
    J.x = sx; J.z = sz; J.rot = sr;
    if (jok && sok) return { jeep: c.jeep, subaru: c.subaru, rot };
  }
  return { jeep: { x: base - 4.2, z: z0 }, subaru: { x: base + 4.2, z: z0 }, rot };
}

function settleDefaultSpots() {
  // after arrival, nudge vehicles apart if overlapping
  const J = game.vehicles.jeep, S = game.vehicles.subaru;
  for (const v of [J, S]) {
    if (vehicleValid(v, v.x, v.z, v.rot)) { v.lastGood = { x: v.x, z: v.z, rot: v.rot }; continue; }
    outer: for (let r = 0.5; r < 6; r += 0.5) for (let a = 0; a < TAU; a += 0.4) {
      const x = v.x + Math.cos(a) * r, z = v.z + Math.sin(a) * r;
      if (vehicleValid(v, x, z, v.rot)) { v.x = x; v.z = z; syncVehicle(v); break outer; }
    }
  }
}

// ---------------------------------------------------------------- day cycle (slow drift toward dusk and back)
let dayT = 0;
function updateDay(dt, time) {
  dayT += dt;
  const dusk = 0.5 - 0.5 * Math.cos(dayT / 240 * TAU); // 0 day -> 1 dusk over ~4 min, cycles slowly
  const w = SKY[world.weather];
  const duskAmt = dusk * (world.weather === 'sunny' ? 1 : 0.6);
  sun.intensity = lerp(w.sun, w.sun * 0.35, duskAmt);
  sun.color.set(w.sunCol).lerp(new THREE.Color(0xffa060), duskAmt * 0.8);
  hemi.intensity = lerp(w.hemi, w.hemi * 0.55, duskAmt);
  const sky = new THREE.Color(w.top).lerp(new THREE.Color(world.weather === 'sunny' ? 0xd88a5a : 0x6a5a62), duskAmt * 0.85);
  scene.background.copy(sky);
  if (scene.fog) scene.fog.color.copy(sky).lerp(new THREE.Color(w.fog), 0.5);
  renderer.toneMappingExposure = 1;
  // fire flicker
  const fl = 0.8 + Math.sin(time * 13) * 0.1 + Math.sin(time * 7.3) * 0.08 + Math.random() * 0.06;
  fireLight.intensity = (1.2 + duskAmt * 5) * fl;
  if (fireFx) {
    fireFx.userData.flames.forEach((f, i) => {
      f.scale.set(1 + Math.sin(time * 11 + i) * 0.15, fl * (1 + Math.sin(time * 9 + i * 2) * 0.2), 1 + Math.cos(time * 10 + i) * 0.15);
      f.rotation.y = time * (1 + i * 0.3);
    });
    fireFx.userData.smoke.forEach((s, i) => {
      const t = (time * 0.35 + i / 4) % 1;
      s.position.set(Math.sin(time * 0.7 + i) * 0.2 + t * 0.6, 0.7 + t * 2.4, Math.cos(time * 0.5 + i) * 0.15);
      s.scale.setScalar(0.6 + t * 1.6);
      s.material.opacity = 0.35 * (1 - t);
    });
  }
}

// ---------------------------------------------------------------- main loop
const clock = new THREE.Clock();
let elapsed = 0;
let settled = false;
function frame() {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, clock.getDelta());
  elapsed += dt;
  updateArrivals(dt);
  if (!settled && game.vehicles.jeep && game.vehicles.jeep.arrived && game.vehicles.subaru.arrived) { settled = true; settleDefaultSpots(); }
  if (game.vehicles.jeep && (!game.vehicles.jeep.arrived || !game.vehicles.subaru.arrived)) settled = false;
  const st = window.story && window.story.active ? window.story : null;
  if (st) st.update(dt, elapsed);
  else for (const c of chars) updateChar(c, dt, elapsed);
  if (st && st.mode === 'drive') { st.renderDrive(); }
  else {
    if (!st) updateCamera(dt);
    updateTreeVisibility();
    updateRain(dt);
    if (st) st.updateLight(dt, elapsed); else updateDay(dt, elapsed);
    updateNameTag();
    if (rotHandle.visible) rotHandle.rotation.y = elapsed * 0.8;
    renderer.render(scene, camera);
  }
  audio.update(dt);
}

// ---------------------------------------------------------------- boot
resize();
buildMenu();
newGame();
$('loading').classList.add('hidden');
frame();

if ('serviceWorker' in navigator && !params.has('nosw')) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}

// ---------------------------------------------------------------- debug / test API
window.camp = {
  game, world, cam, chars,
  screenOf(x, y, z) { const v = new THREE.Vector3(x, y, z).project(camera); return { x: (v.x * 0.5 + 0.5) * window.innerWidth, y: (-v.y * 0.5 + 0.5) * window.innerHeight }; },
  newGame,
  placeVehicle(kind, x, z, rot) { const v = game.vehicles[kind]; v.x = x; v.z = z; if (rot !== undefined) v.rot = rot; v.path = []; v.arrived = true; syncVehicle(v); return vehicleValid(v, v.x, v.z, v.rot); },
  finishParking,
  setGhost(x, z, rot) { const p = game.placing; if (!p) return null; p.x = x; p.z = z; if (rot !== undefined) p.rot = rot; updateGhost(); updateUI(); return p.valid; },
  autoPlace() { const p = game.placing; if (!p) return null; const s = findFreeSpot(p.type, null); p.x = s.x; p.z = s.z; p.rot = s.rot; updateGhost(); updateUI(); confirmPlacing(); return game.items[game.items.length - 1]; },
  confirmPlacing,
  startPlacing,
  rotateCurrent,
  openMenu,
  core: { THREE, scene, camera, renderer, game, world, cam, chars, sun, hemi, fireLight, itemsGroup, vehiclesGroup, charsGroup,
    ITEM_TYPES, VARIATIONS, C, M, mat, addItem, removeItem, startPlacing, cancelPlacing, confirmPlacing, placementValid, vehicleValid,
    syncVehicle, openMenu, closeMenu, updateUI, updateGhost, select, blockedForWalker, circleObb, obbOverlap, toast, show, spawnCampers,
    setEmilyRain, applyWeather, pickAt, groundAt, newGame, buildFireFx: makeFireFx, inWater, findFreeSpot, rotateCurrent, audio,
    getFireFx: () => fireFx, siteGroup: () => siteGroup, updateChar, buildPerson, buildLuna, buildSubaru, resize },
  state() { return { phase: game.phase, weather: world.weather, variation: world.variation, setupStep: game.setupStep, placing: game.placing ? game.placing.type : null, items: game.items.map(i => ({ id: i.id, type: i.type, x: +i.x.toFixed(2), z: +i.z.toFixed(2), rot: +i.rot.toFixed(2) })), vehicles: Object.fromEntries(Object.entries(game.vehicles).map(([k, v]) => [k, { x: +v.x.toFixed(2), z: +v.z.toFixed(2), rot: +v.rot.toFixed(2), arrived: v.arrived }])) }; },
};
