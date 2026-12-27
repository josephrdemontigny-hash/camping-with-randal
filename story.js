// Camping with Randal v4 - playable weekend story (top-down 3D-feel), opening drive and the grouse side quest
import * as THREE from './vendor/three.module.min.js';

const K = window.camp.core;
const { scene, camera, renderer, game, world, cam, chars, sun, hemi, fireLight, ITEM_TYPES } = K;
const $ = id => document.getElementById(id);
const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const rnd = (a, b) => a + (b - a) * Math.random();
const pick = arr => arr[Math.floor(Math.random() * arr.length)];
function angDiff(a, b) { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; }
const M = K.M;
const wait = ms => new Promise(r => setTimeout(r, ms));

// ------------------------------------------------------------------ state
const S = {
  active: false, mode: 'camp', started: false,
  phase: 0, beat: 0, flags: {},
  tod: 0, todTarget: 0, fireLit: false, fireAmt: 0, lanternOn: false,
  dlg: null, dlgQueue: [], afterDlg: null,
  busy: false, transition: null,
  props: {}, parked: { jeep: false, subaru: false }, parking: null,
  carried: null, trail: null, ending: false,
  grouse: { done: false, caught: false, cooked: false },
  drive: null, aim: null,
};
const PHASES = [
  { when: 'Friday afternoon', tod: 0.0 },
  { when: 'Friday night', tod: 1.0 },
  { when: 'Saturday', tod: 0.0 },
  { when: 'Saturday night', tod: 1.0 },
  { when: 'Sunday morning', tod: 0.08 },
];
const byKind = k => chars.find(c => c.kind === k);
let R = null;

// ------------------------------------------------------------------ lights
const lanternLight = new THREE.PointLight(0xffc070, 0, 7, 1.6); scene.add(lanternLight);
const headlamp = new THREE.SpotLight(0xfff1d0, 0, 11, 0.55, 0.6, 1.2); scene.add(headlamp); scene.add(headlamp.target);
const moon = new THREE.DirectionalLight(0x8fa6d8, 0); moon.position.set(-10, 20, -8); scene.add(moon);

// markers
const tapMarker = new THREE.Mesh(new THREE.RingGeometry(0.28, 0.42, 28), new THREE.MeshBasicMaterial({ color: 0xfff1c8, transparent: true, opacity: 0, depthWrite: false }));
tapMarker.rotation.x = -Math.PI / 2; tapMarker.position.y = 0.05; scene.add(tapMarker);
let tapMarkerT = 0;
const goalRing = new THREE.Mesh(new THREE.RingGeometry(0.82, 1.0, 36), new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.8, depthWrite: false }));
goalRing.rotation.x = -Math.PI / 2; goalRing.position.y = 0.045; goalRing.visible = false; scene.add(goalRing);
const hoverRing = new THREE.Mesh(new THREE.RingGeometry(0.8, 0.92, 36), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, depthWrite: false }));
hoverRing.rotation.x = -Math.PI / 2; hoverRing.position.y = 0.05; hoverRing.visible = false; scene.add(hoverRing);

// ------------------------------------------------------------------ dialogue
function say(lines, after) {
  const arr = Array.isArray(lines) ? lines : [lines];
  for (const l of arr) S.dlgQueue.push(typeof l === 'string' ? { who: 'Randal', text: l } : l);
  if (after) S.afterDlg = after;
  if (!S.dlg) nextDlg();
}
function nextDlg() {
  if (!S.dlgQueue.length) {
    S.dlg = null; $('dlg').classList.add('hidden');
    const a = S.afterDlg; S.afterDlg = null; if (a) a();
    updateObjective();
    return;
  }
  S.dlg = S.dlgQueue.shift();
  $('dlgWho').textContent = S.dlg.who;
  $('dlgTxt').textContent = S.dlg.text;
  $('dlg').classList.remove('hidden');
  $('bubble').classList.add('hidden');
}
$('dlg').addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); nextDlg(); });
const dlgOpen = () => !!S.dlg;

let bubbleT = 0, bubbleFor = null;
function bubble(c, text, who) {
  const b = $('bubble');
  b.innerHTML = ''; const bb = document.createElement('b'); bb.textContent = who || c.name; b.appendChild(bb);
  b.appendChild(document.createTextNode(text));
  b.classList.remove('hidden'); bubbleFor = c; bubbleT = 3.6;
}
function updateBubble() {
  const b = $('bubble'); if (b.classList.contains('hidden') || !bubbleFor) return;
  const c = bubbleFor;
  const v = new THREE.Vector3(c.x, c.kind === 'luna' ? 1.1 : 2.35, c.z).project(camera);
  b.style.left = ((v.x * 0.5 + 0.5) * window.innerWidth) + 'px';
  b.style.top = ((-v.y * 0.5 + 0.5) * window.innerHeight) + 'px';
}

let cardTimer = 0;
function showCard(title, sub, secs = 2.8) {
  $('cardTitle').textContent = title; $('cardSub').textContent = sub || '';
  $('card').classList.remove('hidden'); cardTimer = secs;
}
function fade(to, ms = 600) { const f = $('fade'); f.style.transitionDuration = ms + 'ms'; f.style.opacity = to; return wait(ms + 30); }

// ------------------------------------------------------------------ beats
function tentDone() {
  const has = t => game.items.some(i => i.type === t);
  return has('tent') && has('footprint') && (world.weather !== 'rain' || has('tarp'));
}
function campSetUp() { return S.flags.parked && tentDone(); }
function beatsFor(phase) {
  const rain = world.weather === 'rain';
  if (phase === 0) return [
    { id: 'park', text: 'Park the cars: tap a car, then tap a spot', done: () => S.flags.parked },
    { id: 'tent', text: rain ? "Pitch Randal's tent: tarp first (it's raining), then footprint, then tent. Gear is in the Subaru" : "Pitch Randal's tent: footprint, then tent. Gear is in the Subaru", done: tentDone },
    { id: 'wood', text: 'Gather firewood from the wood pile', done: () => S.flags.wood },
    { id: 'fire', text: 'Light the campfire', done: () => S.flags.fire },
    { id: 'dinner', text: 'Cook dinner at the picnic table', done: () => S.flags.dinner },
  ];
  if (phase === 1) return [
    { id: 'lantern', text: 'Light the lantern on the picnic table', done: () => S.flags.lantern },
    { id: 'smores', text: "S'mores and stories by the fire", done: () => S.flags.smores },
  ];
  if (phase === 2) return [
    { id: 'water', text: 'Fill the water jug at the tap', done: () => S.flags.water },
    { id: 'trail', text: 'Take Luna for a short trail walk', done: () => S.flags.trail },
  ];
  if (phase === 3) {
    const b = [];
    if (S.grouse.caught && !S.grouse.cooked) b.push({ id: 'cookgrouse', text: 'Cook the grouse over the fire', done: () => S.grouse.cooked });
    b.push({ id: 'stars', text: 'Stories and stars by the fire', done: () => S.flags.stars });
    return b;
  }
  return [
    { id: 'pack', text: 'Pack up the tent (tap the tent)', done: () => S.flags.packed },
    { id: 'load', text: "Load the gear into the Subaru", done: () => S.flags.loaded },
    { id: 'leave', text: 'Say goodbye and head home', done: () => S.flags.left },
  ];
}
function currentBeat() { return beatsFor(S.phase).find(b => !b.done()) || null; }
function updateObjective() {
  const el = $('objective');
  if (!S.started || S.mode !== 'camp' || S.ending) { el.classList.add('hidden'); return; }
  el.classList.remove('hidden');
  const b = currentBeat();
  $('objWhen').textContent = PHASES[S.phase].when + (world.weather === 'rain' ? ' · rain' : '');
  let goal = b ? b.text : 'Enjoy camp';
  if (S.phase === 2 && !S.grouse.done && campSetUp()) goal += "  ·  Optional: tap the Subaru to drive the logging road";
  $('objGoal').textContent = goal;
  updateGoalRing();
  checkPhaseAdvance();
}
function goalTarget() {
  const b = currentBeat(); if (!b) return null;
  const P = S.props;
  switch (b.id) {
    case 'park': return null;
    case 'tent': return game.vehicles.subaru;
    case 'wood': return P.wood;
    case 'fire': case 'smores': case 'stars': case 'cookgrouse': return { x: world.fire.x, z: world.fire.z, r: 1.1 };
    case 'dinner': return S.flags.food ? world.table : (P.cooler || world.table);
    case 'lantern': return P.lantern;
    case 'water': return P.tap;
    case 'trail': return P.trail;
    case 'pack': return game.items.find(i => i.type === 'tent');
    case 'load': case 'leave': return game.vehicles.subaru;
  }
  return null;
}
function updateGoalRing() {
  const t = S.mode === 'camp' && S.started && !S.ending && !game.placing ? goalTarget() : null;
  if (!t) { goalRing.visible = false; return; }
  goalRing.visible = true; goalRing.position.set(t.x, 0.045, t.z);
  goalRing.scale.setScalar(t.r || (t.kind ? 2.75 : 1.1));
}

let phaseAdvancing = false;
function checkPhaseAdvance() {
  if (phaseAdvancing || dlgOpen() || S.busy || S.mode !== 'camp' || !S.started || S.ending) return;
  if (currentBeat()) return;
  if (S.phase >= 4) return;
  phaseAdvancing = true;
  advancePhase();
}
async function advancePhase() {
  S.busy = true;
  await wait(900);
  const next = S.phase + 1;
  await fade(1, 900);
  S.phase = next;
  S.todTarget = PHASES[next].tod;
  S.tod = S.todTarget;
  if (next === 2) {
    // Saturday morning: weather may change
    if (!new URLSearchParams(location.search).get('weather')) {
      const r = Math.random(); K.applyWeather(r < 0.55 ? 'sunny' : r < 0.85 ? 'overcast' : 'rain'); K.setEmilyRain();
    }
    S.lanternOn = false;
  }
  if (next === 1 || next === 3) S.lanternOn = S.lanternOn;
  seatNight(next === 1 || next === 3);
  await fade(0, 900);
  const cards = { 1: ['Friday night', 'The stars come out over camp'], 2: ['Saturday morning', world.weather === 'rain' ? 'Rain on the tent fly' : 'Coffee and birdsong'], 3: ['Saturday night', 'One more fire'], 4: ['Sunday morning', 'Time to pack up'] };
  showCard(cards[next][0], cards[next][1]);
  S.busy = false; phaseAdvancing = false;
  const intro = {
    1: [{ who: 'Joseph', text: 'Sun\'s going down. Somebody said s\'mores, and I\'m choosing to believe them.' }, { who: 'Emily', text: 'Lantern first, so nobody trips over Luna.' }],
    2: [{ who: 'Randal', text: 'Morning! Who wants coffee? ...Everyone wants coffee.' }, { who: 'Luna', text: 'Woof. (Translation: walk. Now.)' }],
    3: [{ who: 'Emily', text: 'Last night of the trip. Let\'s make the fire count.' }],
    4: [{ who: 'Joseph', text: 'Sunday already? Rude.' }, { who: 'Randal', text: 'Let\'s pack up before the rain... or before lunch. Whichever comes first.' }],
  };
  say(intro[next]);
  updateObjective();
}
function seatNight(night) {
  // at night friends drift to the fire; handled in npc update
  S.nightGather = night;
}

// ------------------------------------------------------------------ camp props
let propsGroup = new THREE.Group(); scene.add(propsGroup);
function clearProps() { scene.remove(propsGroup); propsGroup = new THREE.Group(); scene.add(propsGroup); S.props = {}; }
function addProp(name, obj, x, z, r, rot = 0) {
  obj.position.set(x, 0, z); obj.rotation.y = rot; propsGroup.add(obj);
  obj.traverse(o => { o.userData.prop = name; });
  S.props[name] = { name, x, z, r, obj, rot };
  return S.props[name];
}
function freeSpotNear(cx, cz, r, minD = 0) {
  for (let rad = minD; rad < 14; rad += 0.6) {
    for (let a = 0; a < TAU; a += 0.4) {
      const x = cx + Math.cos(a) * rad, z = cz + Math.sin(a) * rad;
      if (Math.abs(x) > world.pad.rx - 0.5 || Math.abs(z) > world.pad.rz - 0.5) continue;
      if (K.inWater(x, z, 1)) continue;
      let ok = true;
      for (const o of world.obstacles) if (Math.hypot(x - o.x, z - o.z) < o.r + r + 0.5) { ok = false; break; }
      if (ok) for (const k of ['jeep', 'subaru']) { const v = game.vehicles[k]; if (v && Math.hypot(x - v.x, z - v.z) < r + 3.0) { ok = false; break; } }
      if (ok) for (const p of Object.values(S.props)) if (Math.hypot(x - p.x, z - p.z) < r + p.r + 0.8) { ok = false; break; }
      if (ok) for (const it of game.items) if (Math.hypot(x - it.x, z - it.z) < r + 1.6) { ok = false; break; }
      if (ok) return { x, z };
    }
  }
  return { x: cx, z: cz };
}
function buildWoodPile() {
  const g = new THREE.Group();
  for (let row = 0; row < 3; row++) for (let i = 0; i < 5 - row; i++) {
    const log = M(new THREE.CylinderGeometry(0.11, 0.12, 1.3, 7), row % 2 ? 0x8a6240 : 0x7a5536, (i - (4 - row) / 2) * 0.25, 0.12 + row * 0.21, 0, { rx: Math.PI / 2 });
    g.add(log);
    g.add(M(new THREE.CylinderGeometry(0.1, 0.1, 0.02, 7), 0xd2ad78, (i - (4 - row) / 2) * 0.25, 0.12 + row * 0.21, 0.66, { rx: Math.PI / 2 }));
  }
  for (let i = 0; i < 3; i++) { const b = M(new THREE.CylinderGeometry(0.04, 0.05, 1.6, 5), 0x6b4a30, 0.9, 0.05, (i - 1) * 0.2, { rz: Math.PI / 2, ry: 0.3 + i * 0.2 }); g.add(b); }
  return g;
}
function buildTap() {
  const g = new THREE.Group();
  g.add(M(new THREE.BoxGeometry(0.7, 0.12, 0.7), 0x9a958c, 0, 0.06, 0));
  g.add(M(new THREE.CylinderGeometry(0.07, 0.08, 1.0, 8), 0x2f6b3a, 0, 0.6, 0));
  g.add(M(new THREE.CylinderGeometry(0.05, 0.05, 0.32, 8), 0xb08d3a, 0, 1.02, 0.14, { rx: Math.PI / 2 }));
  g.add(M(new THREE.BoxGeometry(0.04, 0.14, 0.04), 0xb08d3a, 0, 1.14, 0));
  g.add(M(new THREE.CylinderGeometry(0.035, 0.035, 0.12, 6), 0xb08d3a, 0, 0.92, 0.28));
  return g;
}
function buildLantern() {
  const g = new THREE.Group();
  g.add(M(new THREE.CylinderGeometry(0.09, 0.1, 0.05, 10), 0x2d4a36, 0, 0.025, 0));
  const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.2, 10), new THREE.MeshBasicMaterial({ color: 0xffe2a0 }));
  glass.position.y = 0.15; g.add(glass); g.userData.glass = glass;
  g.add(M(new THREE.CylinderGeometry(0.11, 0.09, 0.06, 10), 0x2d4a36, 0, 0.28, 0));
  g.add(M(new THREE.TorusGeometry(0.06, 0.01, 4, 10, Math.PI), 0x333333, 0, 0.31, 0));
  return g;
}
function buildTrailSign() {
  const g = new THREE.Group();
  g.add(M(new THREE.BoxGeometry(0.12, 1.7, 0.12), 0x6e4d30, 0, 0.85, 0));
  g.add(M(new THREE.BoxGeometry(1.1, 0.32, 0.06), 0x8a6238, 0.25, 1.45, 0.08));
  g.add(M(new THREE.ConeGeometry(0.2, 0.32, 3), 0x8a6238, 0.92, 1.45, 0.08, { rz: -Math.PI / 2 }));
  return g;
}
function buildCoolerProp() {
  const g = ITEM_TYPES.cooler.build();
  return g;
}
let trailPts = [];
function placeProps() {
  clearProps();
  const pad = world.pad;
  // firewood pile near an edge
  let s = freeSpotNear(-pad.rx * 0.75, -pad.rz * 0.55, 0.9, 0);
  addProp('wood', buildWoodPile(), s.x, s.z, 0.85, rnd(0, TAU));
  // water tap near the entrance spur
  s = freeSpotNear(world.spurX + 4.2, pad.rz - 0.6, 0.6, 0);
  addProp('tap', buildTap(), s.x, s.z, 0.5);
  // cooler beside the picnic table
  const t = world.table;
  s = freeSpotNear(t.x + 1.9, t.z + 0.6, 0.5, 0);
  addProp('cooler', buildCoolerProp(), s.x, s.z, 0.45, t.rot);
  // lantern on the picnic table corner
  const lx = t.x + Math.cos(t.rot) * 0.6, lz = t.z - Math.sin(t.rot) * 0.6;
  const lan = addProp('lantern', buildLantern(), lx, lz, 0.3);
  lan.obj.position.y = 0.79; lan.onTable = true;
  // trail exit: a gap at the back or side of the site, away from water and road
  let best = null;
  for (const a of [-Math.PI / 2, Math.PI, Math.PI * 0.8, -Math.PI * 0.8, 0, Math.PI * 0.2, -Math.PI * 1.2]) {
    const x = Math.cos(a) * (pad.rx + 1.2), z = Math.sin(a) * (pad.rz + 1.2);
    if (K.inWater(x, z, 3)) continue;
    if (z > pad.rz - 1) continue;
    best = { x, z, a }; break;
  }
  if (!best) best = { x: 0, z: -pad.rz - 1.2, a: -Math.PI / 2 };
  const tx = best.x, tz = best.z;
  addProp('trail', buildTrailSign(), tx + Math.cos(best.a + 1.2) * 1.2, tz + Math.sin(best.a + 1.2) * 1.2, 0.3, -best.a);
  // trail path leading out
  trailPts = [];
  const pathMesh = [];
  for (let i = 0; i <= 10; i++) {
    const d = i * 1.3;
    const x = tx + Math.cos(best.a) * d + Math.sin(d * 0.5) * 0.8 * Math.sin(best.a);
    const z = tz + Math.sin(best.a) * d;
    if (K.inWater(x, z, 0.5)) break;
    trailPts.push({ x, z });
  }
  for (let i = 0; i < trailPts.length - 1; i++) {
    const a = trailPts[i], b = trailPts[i + 1];
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    const seg = new THREE.Mesh(new THREE.PlaneGeometry(1.3, len + 0.2), new THREE.MeshLambertMaterial({ color: 0x6e5a40 }));
    seg.rotation.x = -Math.PI / 2; seg.rotation.z = -Math.atan2(b.x - a.x, b.z - a.z);
    seg.position.set((a.x + b.x) / 2, 0.02, (a.z + b.z) / 2); propsGroup.add(seg);
  }
  void pathMesh;
}

// ------------------------------------------------------------------ walkability & pathing
function walkBlocked(x, z) {
  if (K.inWater(x, z, 0.3)) return true;
  if (Math.abs(x) > world.bounds + 4 || z > world.roadZ + 1.5) return true;
  for (const o of world.obstacles) {
    if (o.kind === 'tree') { if (Math.hypot(x - o.x, z - o.z) < 0.55) return true; continue; }
    if (Math.hypot(x - o.x, z - o.z) < o.r + 0.3) return true;
  }
  for (const k of ['jeep', 'subaru']) { const v = game.vehicles[k]; if (v && K.circleObb(x, z, 0.32, v)) return true; }
  for (const it of game.items) {
    const T = ITEM_TYPES[it.type];
    if (T.flat || it.type === 'tablecloth' || it.type === 'tarp') continue;
    if (K.circleObb(x, z, 0.28, { x: it.x, z: it.z, rot: it.rot, hw: T.hw, hd: T.hd })) return true;
  }
  for (const p of Object.values(S.props)) if (!p.onTable && Math.hypot(x - p.x, z - p.z) < p.r * 0.8 + 0.25) return true;
  return false;
}
const CELL = 0.5;
function nearestFree(x, z) {
  if (!walkBlocked(x, z)) return { x, z };
  for (let r = CELL; r < 6; r += CELL) for (let a = 0; a < TAU; a += 0.35) {
    const nx = x + Math.cos(a) * r, nz = z + Math.sin(a) * r;
    if (!walkBlocked(nx, nz)) return { x: nx, z: nz };
  }
  return { x, z };
}
function findPath(sx, sz, tx, tz) {
  const start = { x: sx, z: sz };
  const goal = nearestFree(tx, tz);
  const key = (i, j) => i + ',' + j;
  const si = Math.round(sx / CELL), sj = Math.round(sz / CELL);
  const gi = Math.round(goal.x / CELL), gj = Math.round(goal.z / CELL);
  const open = [{ i: si, j: sj, g: 0, f: 0 }];
  const came = new Map(), gScore = new Map([[key(si, sj), 0]]);
  const closed = new Set();
  let found = null, iter = 0;
  while (open.length && iter++ < 6000) {
    let bi = 0; for (let k = 1; k < open.length; k++) if (open[k].f < open[bi].f) bi = k;
    const cur = open.splice(bi, 1)[0];
    const ck = key(cur.i, cur.j);
    if (closed.has(ck)) continue;
    closed.add(ck);
    if (Math.abs(cur.i - gi) <= 1 && Math.abs(cur.j - gj) <= 1) { found = cur; break; }
    for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
      if (!di && !dj) continue;
      const ni = cur.i + di, nj = cur.j + dj, nk = key(ni, nj);
      if (closed.has(nk)) continue;
      const x = ni * CELL, z = nj * CELL;
      if (walkBlocked(x, z) && !(ni === gi && nj === gj)) continue;
      if (di && dj && (walkBlocked((cur.i + di) * CELL, cur.j * CELL) || walkBlocked(cur.i * CELL, (cur.j + dj) * CELL))) continue;
      const g = cur.g + (di && dj ? 1.414 : 1);
      if (gScore.has(nk) && gScore.get(nk) >= g) continue;
      gScore.set(nk, g); came.set(nk, cur);
      open.push({ i: ni, j: nj, g, f: g + Math.hypot(ni - gi, nj - gj) });
    }
  }
  const pts = [];
  if (found) {
    let c = found;
    while (c) { pts.push({ x: c.i * CELL, z: c.j * CELL }); c = came.get(key(c.i, c.j)); }
    pts.reverse(); pts.shift();
  }
  pts.push(goal);
  // smooth
  const out = []; let from = start;
  let idx = 0;
  const clear = (a, b) => { const d = Math.hypot(b.x - a.x, b.z - a.z); const n = Math.ceil(d / 0.25); for (let k = 1; k <= n; k++) { const x = lerp(a.x, b.x, k / n), z = lerp(a.z, b.z, k / n); if (walkBlocked(x, z)) return false; } return true; };
  while (idx < pts.length) {
    let far = idx;
    for (let k = pts.length - 1; k > idx; k--) if (clear(from, pts[k])) { far = k; break; }
    out.push(pts[far]); from = pts[far]; idx = far + 1;
  }
  return out;
}
function approachPoint(tx, tz, r) {
  let best = null, bd = Infinity;
  for (let a = 0; a < TAU; a += 0.3) {
    const x = tx + Math.cos(a) * r, z = tz + Math.sin(a) * r;
    if (walkBlocked(x, z)) continue;
    const d = Math.hypot(x - R.x, z - R.z);
    if (d < bd) { bd = d; best = { x, z }; }
  }
  return best || nearestFree(tx, tz);
}

// ------------------------------------------------------------------ Randal movement
const player = { path: [], onArrive: null, speed: 2.6, face: null };
function walkTo(x, z, onArrive, face) {
  player.path = findPath(R.x, R.z, x, z);
  player.onArrive = onArrive || null; player.face = face || null;
  R.state = 'walk';
}
function walkNear(t, r, onArrive) {
  const p = approachPoint(t.x, t.z, r);
  walkTo(p.x, p.z, onArrive, { x: t.x, z: t.z });
}
function stopWalking() { player.path = []; player.onArrive = null; }
function updatePlayer(dt, time) {
  if (!R || !R.visible) return;
  const moving = player.path.length > 0;
  if (moving) {
    const t = player.path[0];
    const dx = t.x - R.x, dz = t.z - R.z, d = Math.hypot(dx, dz);
    if (d < 0.12) {
      player.path.shift();
      if (!player.path.length) {
        R.state = 'idle';
        if (player.face) R.rot = Math.atan2(player.face.x - R.x, player.face.z - R.z);
        const cb = player.onArrive; player.onArrive = null; player.face = null;
        if (cb) cb();
      }
    } else {
      const sp = Math.min(d, player.speed * dt);
      R.x += dx / d * sp; R.z += dz / d * sp;
      R.rot += angDiff(R.rot, Math.atan2(dx, dz)) * Math.min(1, dt * 10);
      R.walkPhase += dt * player.speed * 6;
    }
  }
  // pose
  const u = R.mesh.userData, m = R.mesh;
  m.position.set(R.x, 0, R.z); m.rotation.set(0, R.rot, 0);
  const swing = moving ? Math.sin(R.walkPhase) * 0.55 : 0;
  u.legs[0].rotation.x = swing; u.legs[1].rotation.x = -swing;
  if (R.state === 'build') { const k = Math.sin(time * 7); u.arms[0].rotation.x = -1.2 + k * 0.5; u.arms[1].rotation.x = -1.2 - k * 0.5; }
  else if (S.carried === 'wood') { u.arms[0].rotation.x = -1.3; u.arms[1].rotation.x = -1.3; }
  else if (S.aim && S.aim.active) { u.arms[0].rotation.x = -1.45; u.arms[1].rotation.x = -1.45; }
  else { u.arms[0].rotation.x = -swing * 0.7; u.arms[1].rotation.x = swing * 0.7; }
  u.hips.position.y = lerp(u.hips.position.y, u.hipY, Math.min(1, dt * 8));
  if (carryMesh) { carryMesh.visible = S.carried === 'wood' && R.visible; }
}
let carryMesh = null;
function ensureCarry() {
  if (carryMesh || !R) return;
  carryMesh = new THREE.Group();
  for (let i = 0; i < 3; i++) carryMesh.add(M(new THREE.CylinderGeometry(0.06, 0.07, 0.7, 6), 0x8a6240, 0, (i - 1) * 0.1, 0, { rz: Math.PI / 2 }));
  carryMesh.position.set(0, 0.95, 0.42);
  R.mesh.add(carryMesh); carryMesh.visible = false;
}

// ------------------------------------------------------------------ NPCs
const npc = { stick: null, stickT: 8, lunaFollow: true };
function updateNPCs(dt, time) {
  for (const c of chars) {
    if (c === R || !c.visible) continue;
    if (c.kind === 'luna') { updateLuna(c, dt, time); continue; }
    if (c.holdUntil && time < c.holdUntil) { K.updateChar(c, dt, time); continue; }
    if (S.nightGather && c.state !== 'sit' && !c.state.startsWith('walk') && Math.hypot(c.x - world.fire.x, c.z - world.fire.z) > 2.6) {
      const a = c.kind === 'joseph' ? 0.6 : 2.4;
      const p = nearestFree(world.fire.x + Math.cos(a) * 1.9, world.fire.z + Math.sin(a) * 1.9);
      c.target = p; c.state = 'walkToFire';
    }
    if (S.trail && c.state !== 'idle') { /* friends stay at camp */ }
    K.updateChar(c, dt, time);
  }
}
function updateLuna(c, dt, time) {
  const u = c.mesh.userData;
  let tx = null, tz = null, sp = 2.2;
  if (npc.stick) {
    tx = npc.stick.x; tz = npc.stick.z; sp = 3.4;
    if (Math.hypot(c.x - tx, c.z - tz) < 0.4) {
      if (!npc.stick.back) { npc.stick.back = true; propsGroup.remove(npc.stick.mesh); }
      npc.stick = null; npc.stickT = rnd(14, 26);
    }
  } else if (npc.lunaFollow && R && R.visible) {
    const d = Math.hypot(c.x - R.x, c.z - R.z);
    if (d > 2.0) { tx = R.x - Math.sin(R.rot) * 1.3 + 0.6; tz = R.z - Math.cos(R.rot) * 1.3; sp = d > 5 ? 3.6 : 2.6; }
  }
  let moving = false;
  if (tx !== null) {
    const dx = tx - c.x, dz = tz - c.z, d = Math.hypot(dx, dz);
    if (d > 0.1) {
      let vx = dx / d, vz = dz / d;
      if (walkBlocked(c.x + vx * 0.5, c.z + vz * 0.5)) { const lx = -vz; vz = vx; vx = lx; }
      if (!walkBlocked(c.x + vx * sp * dt, c.z + vz * sp * dt)) { c.x += vx * sp * dt; c.z += vz * sp * dt; }
      c.rot += angDiff(c.rot, Math.atan2(vx, vz)) * Math.min(1, dt * 8);
      c.walkPhase += dt * sp * 6; moving = true;
    }
  } else {
    npc.stickT -= dt;
    if (npc.stickT <= 0 && !S.trail && S.mode === 'camp') throwStick();
  }
  const m = c.mesh;
  m.position.set(c.x, 0, c.z); m.rotation.set(0, c.rot, 0);
  const swing = moving ? Math.sin(c.walkPhase) * 0.6 : 0;
  u.legs.forEach((l, i) => { l.rotation.x = swing * (i % 3 === 0 ? 1 : -1); });
  u.tail.rotation.y = Math.sin(time * (moving ? 10 : 5)) * 0.45;
  u.body.position.y = lerp(u.body.position.y, 0.46, Math.min(1, dt * 6));
  if (!moving && R) c.rot += angDiff(c.rot, Math.atan2(R.x - c.x, R.z - c.z)) * Math.min(0.05, dt * 2);
}
function throwStick() {
  if (!R) return;
  const a = rnd(0, TAU), d = rnd(4, 7);
  const p = nearestFree(R.x + Math.cos(a) * d, R.z + Math.sin(a) * d);
  const mesh = M(new THREE.CylinderGeometry(0.035, 0.045, 0.6, 5), 0x7a5536, p.x, 0.05, p.z, { rz: Math.PI / 2, ry: rnd(0, 3) });
  propsGroup.add(mesh);
  npc.stick = { x: p.x, z: p.z, mesh };
  const L = byKind('luna'); if (L) bubble(L, 'Stick! STICK!', 'Luna');
}

// ------------------------------------------------------------------ interactions
function pickProp(cx, cy) {
  const rc = new THREE.Raycaster();
  rc.setFromCamera(new THREE.Vector2(cx / window.innerWidth * 2 - 1, -(cy / window.innerHeight) * 2 + 1), camera);
  const hits = rc.intersectObjects(propsGroup.children, true);
  for (const h of hits) { let o = h.object; while (o && !o.userData.prop) o = o.parent; if (o) return S.props[o.userData.prop]; }
  return null;
}
function faceChar(c, x, z) { c.rot = Math.atan2(x - c.x, z - c.z); }

const NPC_LINES = {
  joseph: ["Did you see the size of that cedar? I'm naming it Gerald.", "I brought the good coffee. You're welcome, everyone.", "If anyone asks, I chopped all this wood. Nobody will ask.", "Trail later? Emily wants photos of moss. Again."],
  emily: ["Hold still, the light is perfect.", "Luna blinked in every photo. Every. Single. One.", "I'm getting a shot of the lake... or the trees... or Luna's ears.", "Canon says hi."],
  luna: ["Woof!", "*tail wag intensifies*", "Awoo? (Is that food?)", "*sniff sniff*"],
};
function talkTo(c) {
  walkNear({ x: c.x, z: c.z }, c.kind === 'luna' ? 1.1 : 1.3, () => {
    faceChar(R, c.x, c.z); faceChar(c, R.x, R.z);
    if (c.kind !== 'luna') { c.state = 'idle'; c.timer = 4; c.holdUntil = performance.now() / 1000 + 4; }
    let line = pick(NPC_LINES[c.kind]);
    if (c.kind === 'emily' && world.weather === 'rain') line = "Good thing I brought the rain shell. Also, moody forest photos!";
    if (c.kind === 'luna' && S.grouse.caught && !S.grouse.cooked) line = "*staring at the cooler where the grouse is* ...woof.";
    bubble(c, line);
    if (c.kind === 'emily') { c.state = 'photo'; c.timer = 3; }
  });
}

function interactSubaru() {
  walkNear(game.vehicles.subaru, 3.1, () => openSubaruChoice());
}
function openSubaruChoice() {
  const box = $('choice'); box.innerHTML = '';
  const h = document.createElement('h2'); h.textContent = "Randal's Subaru"; box.appendChild(h);
  const gear = document.createElement('button'); gear.textContent = 'Camp gear'; gear.className = 'primary';
  gear.onclick = () => { box.classList.add('hidden'); K.openMenu(); refreshDriveOption(); };
  box.appendChild(gear);
  if (S.phase === 2 && !S.grouse.done) {
    const d = document.createElement('button'); d.textContent = 'Drive the logging road';
    const unlocked = campSetUp();
    if (!unlocked) { d.disabled = true; const hint = document.createElement('div'); hint.className = 'hint'; hint.textContent = 'Set up camp first.'; box.appendChild(d); box.appendChild(hint); }
    else { d.onclick = () => { box.classList.add('hidden'); startGrouseDrive(); }; box.appendChild(d); }
  } else if (S.phase < 2 && !S.grouse.done) {
    const d = document.createElement('button'); d.textContent = 'Drive the logging road'; d.disabled = true; box.appendChild(d);
    const hint = document.createElement('div'); hint.className = 'hint'; hint.textContent = campSetUp() ? 'Maybe tomorrow (Saturday).' : 'Set up camp first.'; box.appendChild(hint);
  }
  if (S.phase === 4 && S.flags.packed && !S.flags.loaded) {
    const l = document.createElement('button'); l.textContent = 'Load the gear'; l.onclick = () => { box.classList.add('hidden'); loadGear(); }; box.appendChild(l);
  }
  if (S.phase === 4 && S.flags.loaded && !S.flags.left) {
    const l = document.createElement('button'); l.textContent = 'Head home'; l.className = 'primary'; l.onclick = () => { box.classList.add('hidden'); leaveCamp(); }; box.appendChild(l);
  }
  const close = document.createElement('button'); close.textContent = 'Close'; close.onclick = () => box.classList.add('hidden'); box.appendChild(close);
  box.classList.remove('hidden');
}
function refreshDriveOption() {}

function interactJeep() {
  walkNear(game.vehicles.jeep, 3.1, () => say({ who: 'Joseph', text: pick(["That's the Trailhawk. Dark grey, not light grey. People mix that up.", "Jeep's packed with Emily's camera bags. And snacks. Mostly camera bags."]) }));
}
function interactWood() {
  const b = currentBeat();
  walkNear(S.props.wood, 1.4, () => {
    if (b && b.id === 'wood') {
      R.state = 'build';
      setTimeout(() => { R.state = 'idle'; S.carried = 'wood'; S.flags.wood = true; say({ who: 'Randal', text: 'Armful of fir. Dry enough, even with this weather. To the fire pit!' }); updateObjective(); }, 900);
    } else say({ who: 'Randal', text: 'Plenty of wood left for tonight.' });
  });
}
function interactFire() {
  const b = currentBeat();
  walkNear({ x: world.fire.x, z: world.fire.z }, 1.35, () => {
    faceChar(R, world.fire.x, world.fire.z);
    if (b && b.id === 'fire') {
      if (S.carried !== 'wood') { say({ who: 'Randal', text: 'Need firewood first. There\'s a pile at the edge of camp.' }); return; }
      R.state = 'build';
      setTimeout(() => {
        R.state = 'idle'; S.carried = null; S.fireLit = true; S.flags.fire = true;
        say([{ who: 'Randal', text: 'Kindling, a match, a little patience... there she goes.' }, { who: 'Joseph', text: 'Fire\'s going! I supervised.' }], () => updateObjective());
      }, 1400);
      return;
    }
    if (b && b.id === 'smores') {
      S.flags.smores = true;
      say([{ who: 'Randal', text: 'S\'mores time. Graham, chocolate, marshmallow. The holy trinity.' }, { who: 'Joseph', text: 'Mine\'s on fire. It\'s fine. It\'s flavour.' }, { who: 'Emily', text: 'Golden brown. I\'m not sharing my technique.' }, { who: 'Luna', text: '*lies down as close to the fire as the humans allow*' }, { who: 'Joseph', text: 'Okay, story time. Remember the campsite with the raccoon that opened the cooler?' }, { who: 'Emily', text: 'The raccoon had better fine motor skills than you, Joseph.' }], () => updateObjective());
      return;
    }
    if (b && b.id === 'cookgrouse') {
      S.grouse.cooked = true;
      say([{ who: 'Randal', text: 'Grouse over the coals, with a bit of butter. This is the good stuff.' }, { who: 'Joseph', text: 'You actually got one! I figured the grouse would hear that orange jacket coming.' }, { who: 'Emily', text: 'Hold on, let me photograph it before anyone eats it. Okay, now eat it.' }, { who: 'Luna', text: '*sits bolt upright, nose twitching, extremely interested*' }, { who: 'Randal', text: 'One little piece for Luna. Just one. ...Okay, two.' }], () => updateObjective());
      return;
    }
    if (b && b.id === 'stars') {
      S.flags.stars = true;
      say([{ who: 'Emily', text: 'Look up. No city glow out here at all.' }, { who: 'Joseph', text: 'That one\'s the Big Dipper. Or a satellite. One of those.' }, { who: 'Randal', text: 'Good weekend, good friends, good dog.' }, { who: 'Luna', text: '*happy sigh*' }], () => updateObjective());
      return;
    }
    if (!S.fireLit) say({ who: 'Randal', text: 'Cold fire pit. We\'ll get it going later.' });
    else say({ who: 'Randal', text: pick(['Nice and warm.', 'Crackling away. Best sound in the woods.']) });
  });
}
function interactCooler() {
  const b = currentBeat();
  walkNear(S.props.cooler, 1.1, () => {
    if (b && b.id === 'dinner' && !S.flags.food) { S.flags.food = true; S.carried = null; say({ who: 'Randal', text: 'Sausages, peppers, and Emily\'s potato salad. Dinner is officially possible.' }, () => updateObjective()); }
    else say({ who: 'Emily', text: pick(['Hands off the cheese, Randal.', 'There\'s cold drinks in there. And Luna\'s treats, don\'t mix them up.']) });
  });
}
function interactTable() {
  const b = currentBeat();
  walkNear(world.table, 1.9, () => {
    if (b && b.id === 'dinner') {
      if (!S.flags.food) { say({ who: 'Randal', text: 'Dinner\'s still in the cooler. Grab it first.' }); return; }
      R.state = 'build';
      setTimeout(() => {
        R.state = 'idle'; S.flags.dinner = true;
        say([{ who: 'Randal', text: 'Dinner\'s up! Sausages and peppers, camp style.' }, { who: 'Joseph', text: 'Finally. I was about to eat a pinecone.' }, { who: 'Emily', text: 'Save some for Luna. She\'s already doing the eyes.' }], () => updateObjective());
      }, 1500);
      return;
    }
    say({ who: 'Randal', text: 'The picnic table. Site of many snacks.' });
  });
}
function interactLantern() {
  const b = currentBeat();
  walkNear(world.table, 1.9, () => {
    if (!S.lanternOn) { S.lanternOn = true; if (b && b.id === 'lantern') S.flags.lantern = true; say({ who: 'Randal', text: 'Lantern\'s lit. Cozy.' }, () => updateObjective()); }
    else { S.lanternOn = false; K.toast('Lantern off'); }
  });
}
function interactTap() {
  const b = currentBeat();
  walkNear(S.props.tap, 1.1, () => {
    if (b && b.id === 'water') {
      R.state = 'build';
      setTimeout(() => { R.state = 'idle'; S.flags.water = true; say([{ who: 'Randal', text: 'Cold, clean water. BC campgrounds know what they\'re doing.' }, { who: 'Luna', text: '*drinks loudly from the puddle under the tap*' }], () => updateObjective()); }, 1200);
    } else say({ who: 'Randal', text: 'The water tap. Squeaky handle, great water.' });
  });
}
function interactTrail() {
  const b = currentBeat();
  walkNear(S.props.trail, 1.2, () => {
    if (b && b.id === 'trail') startTrail();
    else say({ who: 'Randal', text: 'The trail can wait.' });
  });
}
async function startTrail() {
  S.busy = true; stopWalking();
  say({ who: 'Luna', text: 'WOOF! (Trail! Trail! Trail!)' });
  while (dlgOpen()) await wait(150);
  const L = byKind('luna');
  npc.lunaFollow = true;
  const pts = trailPts.slice(1);
  for (const p of pts) { walkTo(p.x, p.z); while (player.path.length) await wait(80); }
  await wait(600);
  bubble(L, 'Awoo! (Best. Walk. Ever.)', 'Luna');
  say([{ who: 'Randal', text: 'Look at that. Ferns, moss, and one very happy husky.' }, { who: 'Luna', text: '*rolls in something questionable*' }]);
  while (dlgOpen()) await wait(150);
  for (const p of pts.slice().reverse()) { walkTo(p.x, p.z); while (player.path.length) await wait(80); }
  walkTo(S.props.trail.x, S.props.trail.z + 1.5); while (player.path.length) await wait(80);
  S.flags.trail = true; S.busy = false;
  say({ who: 'Joseph', text: 'Welcome back! Luna looks like she found every puddle on the trail.' }, () => updateObjective());
}
function interactTent(it) {
  const b = currentBeat();
  walkNear(it, 1.9, () => {
    if (b && b.id === 'pack') {
      R.state = 'build';
      setTimeout(() => {
        R.state = 'idle';
        for (const t of ['tent', 'footprint', 'tarp']) { const x = game.items.find(i => i.type === t); if (x) K.removeItem(x); }
        S.flags.packed = true;
        say({ who: 'Randal', text: 'Tent down, shaken out, and rolled up. Mostly rolled up.' }, () => updateObjective());
      }, 1500);
    } else say({ who: 'Randal', text: 'My little tent. Best sleep of the week.' });
  });
}
function loadGear() {
  for (const it of [...game.items]) K.removeItem(it);
  S.flags.loaded = true;
  say([{ who: 'Randal', text: 'Everything back in the Subaru. Chairs, cooler, the mugs... where\'s the hatchet? Oh, here.' }], () => updateObjective());
}
async function leaveCamp() {
  S.flags.left = true; S.ending = true; S.busy = true;
  say([{ who: 'Joseph', text: 'Great weekend, Randal. Same time next month?' }, { who: 'Emily', text: 'I got the shot of Luna. Totally worth it.' }, { who: 'Luna', text: 'Woof! (Shotgun!)' }, { who: 'Randal', text: 'Already planning the next one. Drive safe, everyone.' }]);
  while (dlgOpen()) await wait(150);
  await fade(1, 1200);
  $('endText').textContent = S.grouse.caught ? 'Randal heads home with good stories, a happy dog, and a grouse dinner to remember.' : 'Randal heads home with good stories, a happy dog, and plans for the next trip.';
  $('endcard').classList.remove('hidden');
  updateObjective();
}
$('btnAgain').onclick = () => { $('endcard').classList.add('hidden'); restart(); };

function interactItem(it) {
  if (it.type === 'tent' || it.type === 'footprint' || it.type === 'tarp') return interactTent(game.items.find(i => i.type === 'tent') || it);
  if (it.type === 'speaker') { walkNear(it, 1.0, () => { K.audio.init(); const on = K.audio.toggleMusic(); K.toast(on ? 'Speaker on: soft music' : 'Speaker off'); }); return; }
  walkNear(it, Math.max(ITEM_TYPES[it.type].hw, ITEM_TYPES[it.type].hd) + 0.8, () => {
    K.select({ kind: 'item', ref: it });
    K.toast(ITEM_TYPES[it.type].name);
  });
}

// ------------------------------------------------------------------ parking
function startParking() {
  game.phase = 'park';
  S.parking = null;
  $('btnDone').classList.remove('hidden');
  updateParkUI();
}
function updateParkUI() {
  const sel = S.parking;
  $('btnRotL').classList.toggle('hidden', !sel);
  $('btnRotR').classList.toggle('hidden', !sel);
}
function selectParkVehicle(v) {
  S.parking = v; K.select({ kind: 'vehicle', ref: v });
  v.lastGood = { x: v.x, z: v.z, rot: v.rot };
  K.toast((v.kind === 'jeep' ? 'Jeep' : 'Subaru') + ' selected. Tap a spot to move it, use Turn to rotate');
  updateParkUI();
}
function moveParkVehicle(x, z) {
  const v = S.parking; if (!v) return;
  if (K.vehicleValid(v, x, z, v.rot)) { v.x = x; v.z = z; K.syncVehicle(v); tapMark(x, z); }
  else K.toast("That spot doesn't work");
}
function finishPark() {
  for (const k of ['jeep', 'subaru']) { const v = game.vehicles[k]; if (!v.arrived) { K.toast('The Jeep is still pulling in'); return; } if (!K.vehicleValid(v, v.x, v.z, v.rot)) { K.toast('Move the cars so they are not overlapping'); return; } }
  const sub = game.vehicles.subaru;
  S.parking = null; K.select(null);
  game.phase = 'story';
  $('btnDone').classList.add('hidden'); updateParkUI();
  S.flags.parked = true;
  // Randal steps out beside the Subaru
  const p = approachPoint(sub.x, sub.z, 3.0); R.x = p.x; R.z = p.z;
  const rain = world.weather === 'rain';
  say([{ who: 'Randal', text: 'Parked. Level enough.' }, { who: 'Joseph', text: rain ? 'And of course it\'s raining. Tarp first, buddy.' : 'Nice spot. Tent time?' }, { who: 'Randal', text: rain ? 'Tarp, footprint, tent. The gear\'s in the Subaru.' : 'Footprint, then tent. The gear\'s in the Subaru.' }], () => updateObjective());
  updateObjective();
}
$('btnDone').onclick = () => { if (S.active && game.phase === 'park') finishPark(); };

// ------------------------------------------------------------------ placement
function onPlaceTap(info) {
  const p = game.placing; if (!p) return;
  if (!ITEM_TYPES[p.type].onTable && info.g) { p.x = info.g.x; p.z = info.g.z; K.updateGhost(); K.updateUI(); tapMark(info.g.x, info.g.z); }
}
function onPlaced(it, moved) {
  R.state = 'build'; setTimeout(() => { if (R.state === 'build') R.state = 'idle'; }, 1500);
  if (S.phase === 0 && !moved) {
    const rain = world.weather === 'rain';
    if (it.type === 'tarp' && rain) K.toast('Tarp up. Now the footprint.');
    if (it.type === 'tent' && tentDone()) say([{ who: 'Randal', text: 'Tent\'s up. Not bad, if I do say so myself.' }, { who: 'Emily', text: 'Very straight. I\'m taking a picture for proof.' }], () => updateObjective());
    else if (it.type === 'tent' && rain && !game.items.some(i => i.type === 'tarp')) K.toast('Next time, tarp first when it rains. Still cozy.');
  }
  updateObjective();
}
// gear order hints: keep it gentle, just hints
const menuGrid = $('menuGrid');
menuGrid.addEventListener('click', () => { setTimeout(() => updateObjective(), 50); }, true);

// ------------------------------------------------------------------ input
const ptrs = new Map();
let down = null;
function tapMark(x, z) { tapMarker.position.set(x, 0.05, z); tapMarkerT = 0.7; }
function pointerDown(e) {
  ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (S.mode === 'drive') { drivePointer(e, true); return; }
  down = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
}
function pointerMove(e) {
  if (S.mode === 'drive') return;
  if (down && down.id === e.pointerId && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 10) down.moved = true;
}
function pointerUp(e) {
  ptrs.delete(e.pointerId);
  if (S.mode === 'drive') { drivePointer(e, false); return; }
  if (!down || down.id !== e.pointerId) return;
  const d = down; down = null;
  if (d.moved) return;
  campTap(e.clientX, e.clientY);
}
function ownsPointer(e) { return true; }
function campTap(cx, cy) {
  if (!S.started || S.busy || S.ending) return;
  if (!$('choice').classList.contains('hidden')) { $('choice').classList.add('hidden'); return; }
  if (!$('menu').classList.contains('hidden')) return;
  if (dlgOpen()) { nextDlg(); return; }
  const prop = pickProp(cx, cy);
  const hit = K.pickAt(cx, cy);
  const g = K.groundAt(cx, cy);
  if (game.phase === 'park') {
    if (hit && hit.kind === 'vehicle') { selectParkVehicle(hit.ref); return; }
    if (S.parking && g) { moveParkVehicle(g.x, g.z); return; }
    if (g) tapMark(g.x, g.z);
    K.toast('Tap a car to select it');
    return;
  }
  if (game.selected && game.selected.kind === 'item' && !(hit && hit.kind === 'item')) K.select(null);
  if (prop) {
    hover(prop.x, prop.z, prop.r + 0.4);
    if (prop.name === 'wood') return interactWood();
    if (prop.name === 'tap') return interactTap();
    if (prop.name === 'cooler') return interactCooler();
    if (prop.name === 'lantern') return interactLantern();
    if (prop.name === 'trail') return interactTrail();
  }
  if (hit && hit.kind === 'char') {
    const c = hit.ref;
    hover(c.x, c.z, 0.8);
    if (c === R) { bubble(R, pick(['Ready when you are.', 'Good day for camping.', '*adjusts sunglasses*']), 'Randal'); return; }
    return talkTo(c);
  }
  if (hit && hit.kind === 'vehicle') {
    hover(hit.ref.x, hit.ref.z, 3);
    return hit.ref.kind === 'subaru' ? interactSubaru() : interactJeep();
  }
  if (hit && hit.kind === 'item') { hover(hit.ref.x, hit.ref.z, 1); return interactItem(hit.ref); }
  if (g) {
    // tapping near the fire pit or table counts as interacting with them
    if (Math.hypot(g.x - world.fire.x, g.z - world.fire.z) < 1.2) { hover(world.fire.x, world.fire.z, 1.1); return interactFire(); }
    const t = world.table;
    if (Math.hypot(g.x - t.x, g.z - t.z) < 1.7) {
      hover(t.x, t.z, 1.8);
      const lan = S.props.lantern;
      if (lan && Math.hypot(g.x - lan.x, g.z - lan.z) < 0.6) return interactLantern();
      return interactTable();
    }
    const p = nearestFree(g.x, g.z);
    tapMark(p.x, p.z);
    walkTo(p.x, p.z);
  }
}
let hoverT = 0;
function hover(x, z, r) { hoverRing.visible = true; hoverRing.position.set(x, 0.05, z); hoverRing.scale.setScalar(r); hoverT = 1.2; }

// ------------------------------------------------------------------ camera
function viewHNow() { return camera.aspect < 1 ? (2 * 13.6 / camera.aspect) : 27; }
function followDist(halfH) { return halfH * 48 / viewHNow(); }
function updateFollowCam(dt, snap) {
  if (!R) return;
  cam.pitch = 1.02;
  cam.yawTarget = Math.PI * 0.1; cam.yaw += angDiff(cam.yaw, cam.yawTarget) * Math.min(1, dt * 3);
  const halfH = (camera.aspect < 1 ? 8.6 : 7.2) * (game.placing ? 1.35 : 1);
  const want = followDist(halfH);
  cam.dist += (want - cam.dist) * (snap ? 1 : Math.min(1, dt * 3));
  cam.distTarget = cam.dist;
  const k = snap ? 1 : 1 - Math.exp(-dt * 3.5);
  cam.focus.x = lerp(cam.focus.x, R.x, k);
  cam.focus.z = lerp(cam.focus.z, R.z + 0.6, k);
  cam.focus.y = 0;
  const zh = viewHNow() / 2 * (cam.dist / 24), zw = zh * camera.aspect;
  camera.left = -zw; camera.right = zw; camera.top = zh; camera.bottom = -zh; camera.updateProjectionMatrix();
  const d = 60, cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
  camera.position.set(cam.focus.x + Math.sin(cam.yaw) * cp * d, cam.focus.y + sp * d, cam.focus.z + Math.cos(cam.yaw) * cp * d);
  camera.lookAt(cam.focus);
  camera.updateMatrixWorld();
}

// ------------------------------------------------------------------ lighting
const SKYC = {
  sunny: new THREE.Color(0x7fb0d8), overcast: new THREE.Color(0x9aa3a8), rain: new THREE.Color(0x6d767c),
};
function updateLight(dt, time) {
  S.tod += (S.todTarget - S.tod) * Math.min(1, dt * 0.8);
  const t = S.tod;
  const dusk = Math.sin(Math.PI * clamp(t, 0, 1)) * (t < 0.5 ? 1 : 0.6);
  const night = clamp((t - 0.35) / 0.6, 0, 1);
  const w = world.weather;
  const base = SKYC[w] || SKYC.sunny;
  const sky = base.clone().lerp(new THREE.Color(w === 'sunny' ? 0xd8804e : 0x6a5a62), dusk * 0.8).lerp(new THREE.Color(0x16203c), night);
  scene.background.copy(sky);
  if (scene.fog) { scene.fog.color.copy(sky); scene.fog.near = lerp(75, 30, night); scene.fog.far = lerp(170, 90, night); }
  const daySun = w === 'sunny' ? 1.7 : w === 'overcast' ? 0.9 : 0.6;
  const dayHemi = w === 'sunny' ? 0.95 : w === 'overcast' ? 1.0 : 0.85;
  sun.intensity = lerp(daySun, 0.42, night);
  sun.color.set(w === 'sunny' ? 0xfff0d8 : 0xe0e0dc).lerp(new THREE.Color(0xff9050), dusk * 0.8).lerp(new THREE.Color(0x8090c0), night);
  hemi.intensity = lerp(dayHemi, 0.62, night);
  moon.intensity = night * 0.35;
  // fire
  S.fireAmt += ((S.fireLit ? 1 : 0) - S.fireAmt) * Math.min(1, dt * 2);
  const fl = 0.8 + Math.sin(time * 13) * 0.1 + Math.sin(time * 7.3) * 0.08 + Math.random() * 0.06;
  fireLight.intensity = S.fireAmt * (2.2 + night * 7) * fl;
  fireLight.position.set(world.fire.x, 1.0, world.fire.z);
  const fx = K.getFireFx();
  if (fx) {
    fx.userData.flames.forEach((f, i) => {
      f.visible = S.fireAmt > 0.05;
      f.scale.set(S.fireAmt * (1 + Math.sin(time * 11 + i) * 0.15), S.fireAmt * fl * (1 + Math.sin(time * 9 + i * 2) * 0.2), S.fireAmt * (1 + Math.cos(time * 10 + i) * 0.15));
      f.rotation.y = time * (1 + i * 0.3);
    });
    fx.userData.smoke.forEach((s, i) => {
      const tt = (time * 0.35 + i / 4) % 1;
      s.visible = S.fireAmt > 0.2;
      s.position.set(Math.sin(time * 0.7 + i) * 0.2 + tt * 0.6, 0.7 + tt * 2.4, Math.cos(time * 0.5 + i) * 0.15);
      s.scale.setScalar(0.6 + tt * 1.6);
      s.material.opacity = 0.35 * (1 - tt);
    });
  }
  // lantern
  const lan = S.props.lantern;
  const lanWant = S.lanternOn ? (0.6 + night * 2.6) : 0;
  lanternLight.intensity += (lanWant - lanternLight.intensity) * Math.min(1, dt * 3);
  if (lan) {
    lanternLight.position.set(lan.x, 1.2, lan.z);
    const gl = lan.obj.userData.glass; if (gl) gl.material.color.set(S.lanternOn ? 0xffd27a : 0xbfc4b8);
  }
  // headlamp on Randal at night
  if (R) {
    headlamp.intensity += ((night > 0.5 && R.visible ? 3.2 : 0) - headlamp.intensity) * Math.min(1, dt * 3);
    headlamp.position.set(R.x, 1.7, R.z);
    headlamp.target.position.set(R.x + Math.sin(R.rot) * 5, 0, R.z + Math.cos(R.rot) * 5);
  }
  renderer.toneMappingExposure = 1;
}

// ------------------------------------------------------------------ driving scene
const drive = { scene: null, cam: null, car: null, randal: null, kind: 'arrival', s: 0, lat: 0, speed: 0, steer: 0, state: 'drive', roadLen: 0, grouse: null, pullShown: false, dust: [], done: false, pullT: 0, heading: 0, siteTurn: null };
function roadX(s) { return Math.sin(s * 0.028) * 7 + Math.sin(s * 0.011 + 1) * 5; }
function roadDX(s) { return Math.cos(s * 0.028) * 7 * 0.028 + Math.cos(s * 0.011 + 1) * 5 * 0.011; }
function makeTextSign(lines, w, h, bg = '#6b4a2a', fg = '#f4e6c4') {
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = Math.round(256 * h / w);
  const c = cv.getContext('2d');
  c.fillStyle = bg; c.fillRect(0, 0, cv.width, cv.height);
  c.strokeStyle = fg; c.lineWidth = 6; c.strokeRect(8, 8, cv.width - 16, cv.height - 16);
  c.fillStyle = fg; c.textAlign = 'center'; c.textBaseline = 'middle';
  const fs = Math.min(cv.height / (lines.length + 0.6), 70);
  c.font = 'bold ' + Math.round(fs) + 'px -apple-system, Helvetica, Arial, sans-serif';
  lines.forEach((l, i) => c.fillText(l, cv.width / 2, cv.height * (i + 1) / (lines.length + 1)));
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshLambertMaterial({ map: tex }));
  return m;
}
function driveTree(g, x, z, kind, h) {
  const trunk = M(new THREE.CylinderGeometry(0.18, 0.28, h * 0.35, 6), 0x4e3626, x, h * 0.17, z); g.add(trunk);
  if (kind === 'cedar') {
    for (let i = 0; i < 4; i++) { const c = M(new THREE.ConeGeometry(1.9 - i * 0.35, h * 0.34, 7), i % 2 ? 0x2f5234 : 0x294a2e, x, h * (0.3 + i * 0.18), z); c.scale.z = 1; g.add(c); }
  } else {
    for (let i = 0; i < 5; i++) g.add(M(new THREE.ConeGeometry(1.7 - i * 0.27, h * 0.26, 7), i % 2 ? 0x2b4a3a : 0x24402f, x, h * (0.3 + i * 0.14), z));
  }
}
function buildDriveScene(kind) {
  const sc = new THREE.Scene();
  sc.background = new THREE.Color(world.weather === 'sunny' ? 0x86b4d8 : 0x9aa3a8);
  sc.fog = new THREE.Fog(sc.background.clone(), 45, 120);
  sc.add(new THREE.HemisphereLight(0xdfe8f0, 0x4a4030, 1.0));
  const dl = new THREE.DirectionalLight(0xfff0d8, 1.6); dl.position.set(12, 26, 18); dl.castShadow = true;
  dl.shadow.mapSize.set(1024, 1024); dl.shadow.camera.left = -30; dl.shadow.camera.right = 30; dl.shadow.camera.top = 30; dl.shadow.camera.bottom = -30;
  sc.add(dl); sc.add(dl.target); drive.sun = dl;
  const len = kind === 'arrival' ? 170 : 150;
  drive.roadLen = len;
  // forest floor
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(300, len + 200), new THREE.MeshLambertMaterial({ color: 0x46502f }));
  floor.rotation.x = -Math.PI / 2; floor.position.set(0, -0.02, -len / 2); floor.receiveShadow = true; sc.add(floor);
  // road ribbon
  const N = Math.ceil(len / 2) + 20;
  const pos = [], idx = [], uv = [];
  for (let i = 0; i <= N; i++) {
    const s = -20 + i * 2;
    const cx = roadX(s), dx = roadDX(s);
    const nx = 1 / Math.hypot(1, dx), nz = -dx / Math.hypot(1, dx);
    const hw = 3.1;
    pos.push(cx - nx * hw, 0.0, -s, cx + nx * hw, 0.0, -s);
    uv.push(0, s / 4, 1, s / 4);
    if (i < N) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  const rg = new THREE.BufferGeometry();
  rg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); rg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); rg.setIndex(idx); rg.computeVertexNormals();
  const road = new THREE.Mesh(rg, new THREE.MeshLambertMaterial({ color: 0x9a9082, side: THREE.DoubleSide }));
  road.receiveShadow = true; sc.add(road);
  // tire tracks
  for (const off of [-0.9, 0.9]) {
    const tp = [], ti = [];
    for (let i = 0; i <= N; i++) {
      const s = -20 + i * 2; const cx = roadX(s), dx = roadDX(s); const nx = 1 / Math.hypot(1, dx);
      tp.push(cx + nx * (off - 0.22), 0.012, -s, cx + nx * (off + 0.22), 0.012, -s);
      if (i < N) { const a = i * 2; ti.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
    const tg = new THREE.BufferGeometry(); tg.setAttribute('position', new THREE.Float32BufferAttribute(tp, 3)); tg.setIndex(ti); tg.computeVertexNormals();
    sc.add(new THREE.Mesh(tg, new THREE.MeshLambertMaterial({ color: 0x7e756a, side: THREE.DoubleSide })));
  }
  const sidePoint = (s, off) => { const cx = roadX(s), dx = roadDX(s); const n = Math.hypot(1, dx); return { x: cx + off / n, z: -s, nx: 1 / n }; };
  // potholes
  for (let i = 0; i < len / 9; i++) {
    const s = rnd(0, len); const p = sidePoint(s, rnd(-2.2, 2.2));
    const ph = new THREE.Mesh(new THREE.CircleGeometry(rnd(0.3, 0.65), 9), new THREE.MeshLambertMaterial({ color: 0x5e564c }));
    ph.rotation.x = -Math.PI / 2; ph.scale.y = 0.7; ph.position.set(p.x, 0.018, p.z); sc.add(ph);
  }
  // trees
  for (let s = -15; s < len + 30; s += rnd(1.6, 3.2)) {
    for (const side of [-1, 1]) {
      const off = side * rnd(5.2, 26);
      const p = sidePoint(s + rnd(-1, 1), off);
      driveTree(sc, p.x, p.z, Math.random() < 0.5 ? 'cedar' : 'fir', rnd(8, 15));
    }
  }
  // ferns and bushes near road
  for (let i = 0; i < len / 2; i++) {
    const s = rnd(-10, len + 10); const p = sidePoint(s, (Math.random() < 0.5 ? -1 : 1) * rnd(3.6, 6));
    const f = M(new THREE.SphereGeometry(rnd(0.3, 0.6), 6, 4), Math.random() < 0.5 ? 0x4f7a36 : 0x5d7a3a, p.x, 0.2, p.z); f.scale.y = 0.5; sc.add(f);
  }
  // km markers
  for (let s = 12, km = kind === 'arrival' ? 3 : 17; s < len; s += 34, km++) {
    const p = sidePoint(s, 4.0);
    sc.add(M(new THREE.BoxGeometry(0.1, 1.3, 0.1), 0xd8d2c4, p.x, 0.65, p.z));
    const sign = makeTextSign([km + ' km'], 0.6, 0.4, '#f0efe8', '#222222'); sign.position.set(p.x, 1.2, p.z + 0.06); sc.add(sign);
  }
  drive.sites = [];
  if (kind === 'arrival') {
    // campground sign
    const p = sidePoint(22, 5.2);
    sc.add(M(new THREE.BoxGeometry(0.18, 2.6, 0.18), 0x5a3e28, p.x - 1.6, 1.3, p.z));
    sc.add(M(new THREE.BoxGeometry(0.18, 2.6, 0.18), 0x5a3e28, p.x + 1.6, 1.3, p.z));
    const sign = makeTextSign(['CEDAR BEND', 'CAMPGROUND'], 3.6, 1.3); sign.position.set(p.x, 2.2, p.z + 0.1); sc.add(sign);
    // numbered pull-ins
    const defs = [{ s: 52, n: 7, side: 1, taken: 'car' }, { s: 74, n: 8, side: -1, taken: 'tent' }, { s: 96, n: 9, side: 1, taken: 'car' }, { s: 118, n: 10, side: -1, taken: null }];
    for (const d of defs) {
      const p = sidePoint(d.s, d.side * 8.5);
      const pad = new THREE.Mesh(new THREE.CircleGeometry(4.6, 18), new THREE.MeshLambertMaterial({ color: 0x8d8474 }));
      pad.rotation.x = -Math.PI / 2; pad.scale.y = 0.75; pad.position.set(p.x, 0.005, p.z); sc.add(pad);
      const sp = sidePoint(d.s, d.side * 4.6);
      const spur = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 5.2), new THREE.MeshLambertMaterial({ color: 0x948a7a }));
      spur.rotation.x = -Math.PI / 2; spur.rotation.z = Math.PI / 2; spur.position.set(sp.x, 0.006, sp.z); sc.add(spur);
      const post = sidePoint(d.s + 2.6 * d.side * 0 , d.side * 3.9);
      sc.add(M(new THREE.BoxGeometry(0.12, 1.2, 0.12), 0x6e4d30, post.x + (d.side > 0 ? 1.8 : -1.8), 0.6, post.z));
      const num = makeTextSign([String(d.n)], 0.5, 0.4, '#7a5536', '#f4e6c4'); num.position.set(post.x + (d.side > 0 ? 1.8 : -1.8), 1.1, post.z + 0.07); sc.add(num);
      if (d.taken === 'car') {
        const car = (d.n === 7 ? K.buildSubaru() : K.buildSubaru()).clone();
        car.traverse(o => { if (o.isMesh) { o.castShadow = true; } });
        car.position.set(p.x, 0, p.z + 0.5); car.rotation.y = d.side > 0 ? -Math.PI / 2 : Math.PI / 2; sc.add(car);
        tintObject(car, d.n === 7 ? 0x3a4a6a : 0x7a2e2a);
        const tent = ITEM_TYPES.tent.build(); tent.position.set(p.x + d.side * 1.2, 0, p.z - 2.4); tent.rotation.y = 0.4; sc.add(tent);
      } else if (d.taken === 'tent') {
        const tent = ITEM_TYPES.tent.build(); tent.position.set(p.x, 0, p.z - 1); sc.add(tent);
        const tent2 = ITEM_TYPES.tarp.build(); tent2.position.set(p.x - 1, 0, p.z + 2.2); sc.add(tent2);
      } else {
        drive.openSite = { s: d.s, side: d.side, x: p.x, z: p.z };
        const free = makeTextSign(['OPEN'], 0.9, 0.35, '#2f6b3a', '#f4f4e8'); free.position.set(post.x + (d.side > 0 ? 1.8 : -1.8), 0.7, post.z + 0.08); sc.add(free);
      }
    }
  } else {
    // grouse quest: a few pullouts, no campsites
    for (const s of [40, 95]) { const p = sidePoint(s, 6.5); const pad = new THREE.Mesh(new THREE.CircleGeometry(3.2, 14), new THREE.MeshLambertMaterial({ color: 0x8d8474 })); pad.rotation.x = -Math.PI / 2; pad.position.set(p.x, 0.005, p.z); sc.add(pad); }
  }
  // the Subaru
  const car = K.buildSubaru();
  car.traverse(o => { if (o.isMesh) o.castShadow = true; });
  sc.add(car); drive.car = car;
  // dust
  drive.dust = [];
  for (let i = 0; i < 26; i++) {
    const d = new THREE.Mesh(new THREE.IcosahedronGeometry(0.35, 0), new THREE.MeshBasicMaterial({ color: 0xcfc3ad, transparent: true, opacity: 0, depthWrite: false }));
    d.visible = false; sc.add(d); drive.dust.push({ m: d, life: 0 });
  }
  drive.scene = sc;
  const dcam = new THREE.OrthographicCamera(-10, 10, 10, -10, 0.5, 400); drive.cam = dcam;
}
function tintObject(obj, color) {
  obj.traverse(o => {
    if (o.isMesh && o.material && o.material.color) {
      const c = o.material.color;
      // recolour only the light grey body panels
      if (Math.abs(c.r - c.g) < 0.03 && Math.abs(c.g - c.b) < 0.04 && c.r > 0.2 && c.r < 0.75) { o.material = o.material.clone(); o.material.color.set(color); }
    }
  });
}
function startDrive(kind) {
  buildDriveScene(kind);
  S.mode = 'drive';
  Object.assign(drive, { kind, s: 0, lat: 0, speed: 0, steer: 0, state: 'drive', pullShown: false, done: false, pullT: 0, grouse: null });
  $('driveui').classList.remove('hidden');
  $('card').classList.add('hidden'); cardTimer = 0; $('topbtns').classList.add('hidden');
  $('btnPull').classList.add('hidden');
  $('btnSkip').classList.toggle('hidden', kind !== 'arrival');
  $('driveBanner').innerHTML = kind === 'arrival' ? 'Friday afternoon<small>Driving to find a campsite</small>' : 'Grouse on the FSR<small>Cruising the logging road</small>';
  $('objective').classList.add('hidden');
  $('dlg').classList.add('hidden');
  updateDriveCam(true);
}
function drivePointer(e, isDown) {
  if (drive.state !== 'drive' && drive.state !== 'back') { drive.steer = 0; return; }
  if (e.target && e.target.closest && e.target.closest('button')) return;
  if (isDown) drive.steer = e.clientX < window.innerWidth / 2 ? -1 : 1;
  else drive.steer = 0;
  drive.steerId = isDown ? e.pointerId : null;
}
function carPose() {
  const s = drive.s;
  const cx = roadX(s), dx = roadDX(s);
  const n = Math.hypot(1, dx);
  return { x: cx + drive.lat / n, z: -s, heading: Math.atan2(-dx, -1) };
}
function updateDrive(dt, time) {
  const D = drive;
  if (D.state === 'drive' || D.state === 'back') {
    const target = D.kind === 'arrival' ? 4.2 : 5.0;
    D.speed += (target - D.speed) * Math.min(1, dt * 1.5);
    D.s += D.speed * dt;
    // steering: gentle, auto-centres on the road
    D.lat += D.steer * 1.6 * dt;
    if (!D.steer) D.lat += (0 - D.lat) * Math.min(1, dt * 0.9);
    D.lat = clamp(D.lat, -1.9, 1.9);
    if (D.kind === 'arrival') {
      const os = D.openSite;
      if (os && !D.pullShown && D.s > os.s - 26) { D.pullShown = true; $('btnPull').textContent = 'Pull in'; $('btnPull').classList.remove('hidden'); $('driveBanner').innerHTML = 'Site 10 is open!<small>Tap Pull in</small>'; }
      if (os && D.pullShown && D.s > os.s + 7) { beginPullIn(); }
    } else {
      if (!D.grouse && D.s > 62) spawnGrouse();
      if (D.grouse && !D.pullShown && D.s > D.grouse.s - 20) { D.pullShown = true; $('btnPull').textContent = 'Pull over'; $('btnPull').classList.remove('hidden'); $('driveBanner').innerHTML = 'A grouse by the road!<small>Tap Pull over</small>'; }
      if (D.grouse && D.s > D.grouse.s + 9) { beginPullOver(); }
    }
  } else if (D.state === 'pull') {
    D.pullT += dt;
    const k = clamp(D.pullT / 3.2, 0, 1);
    D.speed = lerp(4, 0.6, k);
    if (D.kind === 'arrival') {
      const os = D.openSite;
      D.s += D.speed * dt * 0.8;
      const want = os.side * 5.0 * k;
      D.lat = lerp(D.lat, want, Math.min(1, dt * 2));
      D.turnYaw = os.side * -Math.PI / 2 * Math.sin(Math.min(1, k * 1.3) * Math.PI / 2) * 0.9;
    } else {
      D.s += D.speed * dt;
      D.lat = lerp(D.lat, 1.7, Math.min(1, dt * 2));
    }
    if (k >= 1) { D.state = 'stopped'; onDriveStopped(); }
  } else if (D.state === 'returning') {
    D.speed = 5; D.s -= D.speed * dt; D.lat += (0 - D.lat) * dt;
    if (D.s < 30) finishGrouseReturn();
  }
  const pose = carPose();
  D.car.position.set(pose.x, 0, pose.z);
  const head = pose.heading + (D.state === 'pull' && D.kind === 'arrival' ? (D.turnYaw || 0) : 0);
  D.car.rotation.set(0, head - Math.PI / 2 + (D.state === 'returning' ? Math.PI : 0), 0);
  // bob over potholes
  D.car.position.y = Math.abs(Math.sin(D.s * 1.7)) * 0.03;
  // dust
  if (D.speed > 1 && Math.random() < 0.6) {
    const d = D.dust.find(d => d.life <= 0);
    if (d) { d.life = 1.2; d.m.visible = true; d.m.position.set(pose.x + rnd(-0.6, 0.6), 0.3, pose.z + 2.6); }
  }
  for (const d of D.dust) if (d.life > 0) { d.life -= dt; d.m.material.opacity = Math.max(0, d.life * 0.35); d.m.scale.setScalar(1 + (1.2 - d.life) * 1.2); d.m.position.y += dt * 0.4; if (d.life <= 0) d.m.visible = false; }
  if (D.grouse) updateGrouseBird(D.grouse, dt, time);
  if (D.randal) { /* standing */ }
  updateDriveCam(false, dt);
  if (S.aim && S.aim.active) updateAim(dt, time);
}
function updateDriveCam(snap, dt = 0.016) {
  const c = drive.cam; if (!c) return;
  const pose = carPose();
  const aspect = window.innerWidth / window.innerHeight;
  const halfH = aspect < 1 ? Math.max(10, 8.2 / aspect) : 8.5;
  c.left = -halfH * aspect; c.right = halfH * aspect; c.top = halfH; c.bottom = -halfH; c.updateProjectionMatrix();
  let fx = pose.x, fz = pose.z - 3.5, pitch = 1.0;
  if (S.aim && S.aim.active && drive.grouse) {
    const g = drive.grouse;
    fx = lerp(pose.x, g.x, 0.55); fz = lerp(pose.z, g.z, 0.55);
    const hh = aspect < 1 ? Math.max(6.5, 5.2 / aspect) : 5.5;
    c.left = -hh * aspect; c.right = hh * aspect; c.top = hh; c.bottom = -hh; c.updateProjectionMatrix();
  }
  if (drive.focusX === undefined || snap) { drive.focusX = fx; drive.focusZ = fz; }
  drive.focusX = lerp(drive.focusX, fx, snap ? 1 : Math.min(1, dt * 4));
  drive.focusZ = lerp(drive.focusZ, fz, snap ? 1 : Math.min(1, dt * 4));
  const yaw = 0.08, d = 60;
  c.position.set(drive.focusX + Math.sin(yaw) * Math.cos(pitch) * d, Math.sin(pitch) * d, drive.focusZ + Math.cos(yaw) * Math.cos(pitch) * d);
  c.lookAt(drive.focusX, 0, drive.focusZ);
  if (drive.sun) { drive.sun.position.set(drive.focusX + 12, 26, drive.focusZ + 18); drive.sun.target.position.set(drive.focusX, 0, drive.focusZ); }
}
function renderDrive() { if (drive.scene) renderer.render(drive.scene, drive.cam); }

// opening
$('btnSkip').onclick = () => { if (S.mode === 'drive' && drive.kind === 'arrival') arriveAtCamp(true); };
$('btnPull').onclick = () => {
  if (S.mode !== 'drive' || drive.state !== 'drive') return;
  if (drive.kind === 'arrival') beginPullIn(); else beginPullOver();
};
function beginPullIn() { if (drive.state !== 'drive') return; drive.state = 'pull'; drive.pullT = 0; $('btnPull').classList.add('hidden'); }
async function arriveAtCamp(skipped) {
  if (drive.done) return; drive.done = true;
  await fade(1, skipped ? 500 : 800);
  S.mode = 'camp';
  $('driveui').classList.add('hidden');
  $('topbtns').classList.remove('hidden');
  setupCampArrival();
  await fade(0, 800);
  showCard('Friday afternoon', K.VARIATIONS[world.variation] + (world.weather === 'rain' ? ' · raining' : ''));
  startParking();
  say([{ who: 'Randal', text: 'Site 10. Ours for the weekend!' }, { who: 'Joseph', text: 'We beat you here. Park wherever looks level.' }, { who: 'Emily', text: 'Luna already picked the shadiest spot.' }], () => updateObjective());
}
function onDriveStopped() {
  if (drive.kind === 'arrival') arriveAtCamp(false);
  else grouseStopped();
}

// ------------------------------------------------------------------ grouse quest
function buildGrouse() {
  const g = new THREE.Group();
  const body = M(new THREE.SphereGeometry(0.2, 10, 8), 0x8a6a4a, 0, 0.24, 0); body.scale.set(1, 0.9, 1.35); g.add(body);
  g.add(M(new THREE.SphereGeometry(0.11, 8, 6), 0x9a7a58, 0, 0.4, 0.2));
  g.add(M(new THREE.ConeGeometry(0.03, 0.08, 5), 0x3a3028, 0, 0.39, 0.32, { rx: Math.PI / 2 }));
  const tail = M(new THREE.BoxGeometry(0.16, 0.03, 0.26), 0x5e4a38, 0, 0.27, -0.3); tail.rotation.x = 0.3; g.add(tail);
  g.add(M(new THREE.BoxGeometry(0.17, 0.035, 0.05), 0x2e2822, 0, 0.25, -0.42));
  for (const s of [-1, 1]) {
    g.add(M(new THREE.BoxGeometry(0.05, 0.02, 0.07), 0xc0392b, s * 0.06, 0.47, 0.2)); // red eyebrow combs
    g.add(M(new THREE.SphereGeometry(0.018, 5, 4), 0x111111, s * 0.09, 0.42, 0.24));
    g.add(M(new THREE.BoxGeometry(0.12, 0.1, 0.22), 0x7a5c40, s * 0.17, 0.24, -0.02));
  }
  g.userData.body = body;
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  g.scale.setScalar(1.5);
  return g;
}
function startGrouseDrive() {
  stopWalking();
  fade(1, 500).then(() => {
    startDrive('grouse');
    fade(0, 600);
  });
}
function spawnGrouse() {
  const s = drive.s + 26;
  const side = Math.random() < 0.5 ? -1 : 1;
  const cx = roadX(s), dx = roadDX(s), n = Math.hypot(1, dx);
  const off = side * 4.6;
  const g = buildGrouse();
  const x = cx + off / n, z = -s;
  g.position.set(x, 0, z);
  drive.scene.add(g);
  drive.grouse = { mesh: g, x, z, s, side, state: 'idle', t: 0, baseX: x, baseZ: z, misses: 0, fly: null };
}
function updateGrouseBird(G, dt, time) {
  if (G.state === 'still') { G.mesh.rotation.z = lerp(G.mesh.rotation.z, Math.PI / 2 * 0.9, Math.min(1, dt * 5)); return; }
  if (G.state === 'fly' && G.fly) {
    G.fly.t += dt / 1.1;
    const k = clamp(G.fly.t, 0, 1);
    G.x = lerp(G.fly.x0, G.fly.x1, k); G.z = lerp(G.fly.z0, G.fly.z1, k);
    G.mesh.position.set(G.x, Math.sin(k * Math.PI) * 1.6, G.z);
    G.mesh.rotation.y = Math.atan2(G.fly.x1 - G.fly.x0, G.fly.z1 - G.fly.z0);
    G.mesh.userData.body.scale.x = 1 + Math.sin(time * 30) * 0.25;
    if (k >= 1) { G.state = 'idle'; G.mesh.position.y = 0; G.baseX = G.x; G.baseZ = G.z; }
    return;
  }
  // bob and walk a little
  G.t += dt;
  const bob = Math.max(0, Math.sin(time * 5)) * 0.04;
  const wx = Math.sin(G.t * 0.6) * 0.5, wz = Math.sin(G.t * 0.37) * 0.6;
  G.x = G.baseX + wx; G.z = G.baseZ + wz;
  G.mesh.position.set(G.x, bob, G.z);
  G.mesh.rotation.y = Math.atan2(Math.cos(G.t * 0.6) * 0.5 * 0.6, Math.cos(G.t * 0.37) * 0.6 * 0.37);
}
function beginPullOver() { if (drive.state !== 'drive') return; drive.state = 'pull'; drive.pullT = 0; $('btnPull').classList.add('hidden'); }
function grouseStopped() {
  // Randal gets out with his .22
  const r = K.buildPerson({ name: 'Randal', scale: 1.0, stocky: true, skin: 0xe8b894, beard: 0xc98a55, cap: 0x1f1f22, capBrim: 0x1f1f22, sunglasses: true, jacket: 0xe0602e, jacketDark: 0xc44e22, hood: 0x2a2a2e, puffer: true, pants: 0x6b6b45, shoes: 0x6b4a2e });
  r.scale.setScalar(1.25);
  const pose = carPose();
  const side = drive.grouse ? drive.grouse.side : 1;
  r.position.set(pose.x + side * 1.8, 0, pose.z + 0.4);
  drive.scene.add(r); drive.randal = r;
  const rifle = new THREE.Group();
  rifle.add(M(new THREE.BoxGeometry(0.05, 0.06, 0.9), 0x2a2a2c, 0, 0, 0.2));
  rifle.add(M(new THREE.BoxGeometry(0.06, 0.1, 0.3), 0x6b4a2e, 0, -0.03, -0.3));
  rifle.position.set(0, 1.25, 0.1);
  r.add(rifle);
  r.userData.arms[0].rotation.x = -1.3; r.userData.arms[1].rotation.x = -1.3;
  const G = drive.grouse;
  r.rotation.y = Math.atan2(G.x - r.position.x, G.z - r.position.z);
  S.aim = { active: true, shots: 0, over: false };
  $('driveui').classList.add('hidden');
  $('aimui').classList.remove('hidden');
  $('aimBanner').textContent = 'Tap the grouse to take the shot';
}
function updateAim(dt, time) {}
function aimTap(cx, cy) {
  const A = S.aim; if (!A || !A.active || A.over) return;
  const G = drive.grouse;
  const rc = new THREE.Raycaster();
  rc.setFromCamera(new THREE.Vector2(cx / window.innerWidth * 2 - 1, -(cy / window.innerHeight) * 2 + 1), drive.cam);
  const hits = rc.intersectObject(G.mesh, true);
  const gp = new THREE.Vector3(G.x, 0.3, G.z).project(drive.cam);
  const sx = (gp.x * 0.5 + 0.5) * window.innerWidth, sy = (-gp.y * 0.5 + 0.5) * window.innerHeight;
  const near = Math.hypot(cx - sx, cy - sy) < 44;
  if (G.state === 'fly') return;
  if (hits.length || near) grouseHit(); else grouseMiss();
}
function featherPuff(x, y, z) {
  const feathers = [];
  for (let i = 0; i < 12; i++) {
    const f = new THREE.Mesh(new THREE.PlaneGeometry(0.08, 0.18), new THREE.MeshBasicMaterial({ color: i % 2 ? 0xb89a78 : 0x8a6e52, side: THREE.DoubleSide, transparent: true }));
    f.position.set(x, y, z); drive.scene.add(f);
    feathers.push({ f, v: new THREE.Vector3(rnd(-1.2, 1.2), rnd(1, 2.2), rnd(-1.2, 1.2)), life: 1.6 });
  }
  const tick = () => {
    let alive = false;
    for (const p of feathers) { if (p.life <= 0) continue; alive = true; p.life -= 0.033; p.v.y -= 0.06; p.f.position.addScaledVector(p.v, 0.033); p.f.rotation.x += 0.2; p.f.rotation.z += 0.15; p.f.material.opacity = Math.max(0, p.life / 1.6); if (p.life <= 0) drive.scene.remove(p.f); }
    if (alive) setTimeout(tick, 33);
  };
  tick();
}
async function grouseHit() {
  const A = S.aim; A.over = true;
  const G = drive.grouse;
  featherPuff(G.x, 0.4, G.z);
  G.state = 'still';
  $('aimBanner').textContent = 'Nice shot!';
  await wait(1600);
  S.aim.active = false;
  $('aimui').classList.add('hidden');
  S.mode = 'camp';
  // back to camp through dialogue
  await fade(1, 700);
  S.grouse.caught = true; S.grouse.done = true;
  returnToCampAfterGrouse();
  await fade(0, 700);
  say([{ who: 'Randal', text: 'Got him! Clean shot, and a fine dinner for tonight.' }, { who: 'Randal', text: 'Into the cooler he goes. Back to camp.' }, { who: 'Joseph', text: 'Well look who came back a hunter. Luna, no sniffing the cooler.' }], () => updateObjective());
}
async function grouseMiss() {
  const A = S.aim; const G = drive.grouse;
  A.shots++;
  G.fly = { t: 0, x0: G.x, z0: G.z, x1: G.baseX + rnd(-2.5, 2.5) + G.side * 1.5, z1: G.baseZ + rnd(-4, -1.5) };
  G.state = 'fly';
  if (A.shots >= 2) {
    $('aimBanner').textContent = 'Off it goes into the bush...';
    await wait(1300);
    A.over = true; S.aim.active = false;
    $('aimui').classList.add('hidden');
    S.mode = 'camp';
    S.grouse.done = true;
    await fade(1, 700);
    returnToCampAfterGrouse();
    await fade(0, 700);
    say([{ who: 'Randal', text: 'Flushed into the salal. Not today, but what a nice drive.' }, { who: 'Emily', text: 'Did you at least get a photo? No? I did, of you missing.' }], () => updateObjective());
  } else {
    $('aimBanner').textContent = 'Missed! It fluttered off and landed. Try once more';
  }
}
function finishGrouseReturn() {}
function returnToCampAfterGrouse() {
  S.mode = 'camp';
  drive.state = 'done';
  $('topbtns').classList.remove('hidden');
  if (drive.randal) { drive.scene.remove(drive.randal); drive.randal = null; }
  updateFollowCam(0.016, true);
  updateObjective();
}
// aim taps come through drive pointer up
const origDrivePointer = drivePointer;
drivePointer = function (e, isDown) {
  if (S.aim && S.aim.active) { if (!isDown) aimTap(e.clientX, e.clientY); return; }
  if (!isDown) drive.steer = 0;
  origDrivePointer(e, isDown);
};

// ------------------------------------------------------------------ setup / arrival at camp
function setupCampArrival() {
  game.phase = 'story';
  spawnAll();
  const sub = game.vehicles.subaru;
  // Subaru parked at the entrance
  sub.x = world.spurX; sub.z = world.pad.rz + 1.2; sub.rot = Math.PI / 2; sub.path = []; sub.arrived = true; K.syncVehicle(sub);
  sub.lastGood = { x: sub.x, z: sub.z, rot: sub.rot };
  // Jeep already there, parked on the pad
  const jeep = game.vehicles.jeep;
  const spots = [];
  for (const dx of [-5, -6.5, 5, 6.5, -4]) spots.push({ x: world.spurX + dx, z: world.pad.rz - 3.8 });
  jeep.rot = Math.PI / 2; jeep.path = []; jeep.arrived = true;
  let placed = false;
  for (const s of spots) { if (K.vehicleValid(jeep, s.x, s.z, jeep.rot)) { jeep.x = s.x; jeep.z = s.z; placed = true; break; } }
  if (!placed) { jeep.x = world.spurX - 5; jeep.z = world.pad.rz - 3.8; }
  K.syncVehicle(jeep);
  jeep.lastGood = { x: jeep.x, z: jeep.z, rot: jeep.rot };
  placeProps();
  // characters
  const p = approachPoint(sub.x, sub.z, 3.2);
  R.x = p.x; R.z = p.z; R.rot = Math.PI;
  const J = byKind('joseph'), E = byKind('emily'), L = byKind('luna');
  const jp = approachPoint(jeep.x, jeep.z, 3.0); J.x = jp.x; J.z = jp.z;
  E.x = world.table.x + 1.5; E.z = world.table.z + 1.6;
  L.x = R.x + 1.2; L.z = R.z + 0.6;
  for (const c of chars) { c.mesh.visible = true; c.visible = true; c.state = 'idle'; c.timer = rnd(1, 3); c.sitOn = null; }
  K.setEmilyRain();
  ensureCarry();
  updateFollowCam(0.016, true);
}
function spawnAll() {
  if (!chars.length) K.spawnCampers();
  if (!chars.some(c => c.visible)) K.spawnCampers();
  R = byKind('randal');
}

function resetStory() {
  Object.assign(S, { phase: 0, beat: 0, flags: {}, tod: 0, todTarget: 0, fireLit: false, fireAmt: 0, lanternOn: false, dlg: null, busy: false, carried: null, ending: false, nightGather: false });
  S.dlgQueue = []; S.afterDlg = null;
  S.grouse = { done: false, caught: false, cooked: false };
  S.aim = null; S.parking = null;
  S.trail = null;
  phaseAdvancing = false;
  stopWalking();
  $('endcard').classList.add('hidden'); $('choice').classList.add('hidden'); $('dlg').classList.add('hidden'); $('aimui').classList.add('hidden');
  K.closeMenu();
  if (game.placing) K.cancelPlacing(false);
}

function begin() {
  S.active = true; S.started = true;
  resetStory();
  $('tip').classList.add('hidden');
  $('camctl').classList.add('hidden');
  $('btnDone').classList.add('hidden');
  game.phase = 'story';
  // hide everyone during the drive
  for (const c of chars) { c.mesh.visible = false; }
  startDrive('arrival');
  fade(0, 400);
}
function restart() {
  K.newGame();
  begin();
}

// ------------------------------------------------------------------ main update
function update(dt, time) {
  if (!game.placing && game.phase !== 'park') { $('btnRotL').classList.add('hidden'); $('btnRotR').classList.add('hidden'); }
  if (S.mode === 'drive') { updateDrive(dt, time); return; }
  if (!R) spawnAll();
  updatePlayer(dt, time);
  if (S.started) updateNPCs(dt, time);
  updateFollowCam(dt);
  // markers
  if (tapMarkerT > 0) { tapMarkerT -= dt; tapMarker.material.opacity = Math.max(0, tapMarkerT / 0.7) * 0.9; tapMarker.scale.setScalar(1 + (0.7 - tapMarkerT) * 0.8); }
  else tapMarker.material.opacity = 0;
  if (hoverT > 0) { hoverT -= dt; if (hoverT <= 0) hoverRing.visible = false; }
  if (goalRing.visible) goalRing.material.opacity = 0.55 + Math.sin(time * 3) * 0.25;
  if (bubbleT > 0) { bubbleT -= dt; if (bubbleT <= 0) $('bubble').classList.add('hidden'); }
  updateBubble();
  if (cardTimer > 0) { cardTimer -= dt; if (cardTimer <= 0) $('card').classList.add('hidden'); }
  // placement buttons: keep rotate visible
  if (game.placing && game.phase !== 'story') game.phase = 'story';
}

// ------------------------------------------------------------------ debug
function debugState() {
  const b = currentBeat();
  return { mode: S.mode, phase: S.phase, when: PHASES[S.phase].when, beat: b ? b.id : null, flags: { ...S.flags }, dlg: S.dlg ? S.dlg.text : null, queue: S.dlgQueue.length, weather: world.weather, tod: +S.tod.toFixed(2), fireLit: S.fireLit, grouse: { ...S.grouse }, drive: S.mode === 'drive' ? { kind: drive.kind, s: +drive.s.toFixed(1), state: drive.state, pull: drive.pullShown } : null, aim: S.aim ? { active: S.aim.active, shots: S.aim.shots } : null, randal: R ? { x: +R.x.toFixed(2), z: +R.z.toFixed(2), visible: R.visible } : null, ending: S.ending, items: game.items.map(i => i.type) };
}
async function debugDoBeat() {
  // finish dialogue first
  let guard = 0;
  while ((dlgOpen() || S.busy || phaseAdvancing) && guard++ < 200) { if (dlgOpen()) nextDlg(); await wait(100); }
  if (S.mode === 'drive') return debugState();
  const b = currentBeat(); if (!b) { await wait(300); return debugState(); }
  switch (b.id) {
    case 'park': finishPark(); break;
    case 'tent': {
      const seq = world.weather === 'rain' ? ['tarp', 'footprint', 'tent'] : ['footprint', 'tent'];
      for (const t of seq) { if (game.items.some(i => i.type === t)) continue; K.startPlacing(t); const under = game.items.find(i => i.type === 'footprint') || game.items.find(i => i.type === 'tarp'); if (under) K.core; game.placing.x = under ? under.x : game.placing.x; if (under) { game.placing.z = under.z; game.placing.rot = under.rot; } K.updateGhost(); if (!game.placing.valid) { const s = K.findFreeSpot(t, null); game.placing.x = s.x; game.placing.z = s.z; game.placing.rot = s.rot; K.updateGhost(); } K.confirmPlacing(); }
      break;
    }
    case 'wood': S.carried = 'wood'; S.flags.wood = true; break;
    case 'fire': S.carried = null; S.fireLit = true; S.flags.fire = true; break;
    case 'dinner': S.flags.food = true; S.flags.dinner = true; break;
    case 'lantern': S.lanternOn = true; S.flags.lantern = true; break;
    case 'smores': S.flags.smores = true; break;
    case 'water': S.flags.water = true; break;
    case 'trail': S.flags.trail = true; break;
    case 'cookgrouse': S.grouse.cooked = true; break;
    case 'stars': S.flags.stars = true; break;
    case 'pack': for (const t of ['tent', 'footprint', 'tarp']) { const x = game.items.find(i => i.type === t); if (x) K.removeItem(x); } S.flags.packed = true; break;
    case 'load': loadGear(); break;
    case 'leave': S.flags.left = true; break;
  }
  // wood flag: gathering sets carried; mark wood done
  if (b.id === 'wood') S.flags.wood = true;
  updateObjective();
  await wait(200);
  return debugState();
}

window.story = {
  get active() { return S.active; },
  get mode() { return S.mode; },
  begin, restart, update, updateLight, renderDrive,
  pointerDown, pointerMove, pointerUp, ownsPointer,
  onPlaceTap, onPlaced,
  S, drive,
  debug: {
    state: debugState, doBeat: debugDoBeat, nextDlg,
    skipDrive() { if (S.mode === 'drive') arriveAtCamp(true); },
    pull() { $('btnPull').onclick(); },
    startGrouse: startGrouseDrive,
    grouseScreen() { const G = drive.grouse; if (!G) return null; const v = new THREE.Vector3(G.x, 0.3, G.z).project(drive.cam); return { x: (v.x * 0.5 + 0.5) * window.innerWidth, y: (-v.y * 0.5 + 0.5) * window.innerHeight }; },
    shoot(hit) { if (hit) grouseHit(); else grouseMiss(); },
    walkTo(x, z) { walkTo(x, z); },
    tap: campTap,
    subaruChoice: openSubaruChoice,
    screenOf(x, y, z) { const c = S.mode === 'drive' ? drive.cam : camera; const v = new THREE.Vector3(x, y, z).project(c); return { x: (v.x * 0.5 + 0.5) * window.innerWidth, y: (-v.y * 0.5 + 0.5) * window.innerHeight }; },
    props() { return Object.fromEntries(Object.entries(S.props).map(([k, p]) => [k, { x: +p.x.toFixed(2), z: +p.z.toFixed(2) }])); },
  },
};

// iOS: prevent pinch zoom / gesture scrolling
document.addEventListener('gesturestart', e => e.preventDefault());
document.addEventListener('gesturechange', e => e.preventDefault());
document.addEventListener('touchmove', e => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });
let lastTouch = 0;
document.addEventListener('touchend', e => { const now = Date.now(); if (now - lastTouch < 320) e.preventDefault(); lastTouch = now; }, { passive: false });

// hide old sandbox controls
$('tip').classList.add('hidden');
$('camctl').classList.add('hidden');
$('btnDone').classList.add('hidden');
