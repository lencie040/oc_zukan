// 起動・カメラ・操作・マップ読み込み・オンライン同期
import * as THREE from '../lib/three.module.min.js';
import { MAPS, TOWNS, START_MAP, CHARACTERS } from './data.js';
import { buildWorld } from './world.js';
import {
  G, newSave, loadSave, writeSave, loadCharTextures, createPlayer, createEnemy, clearEnemies, clearTransient,
  updateGame, castSlot, usePotion, nearestEnemy, upsertRemote, removeRemote, clearRemotes, remoteCast,
  applyEnemyDamage, applyGather, enemySnapshotFull, enemySnapshots, applyEnemySnapshots, replaceEnemies,
  spawnEnemyAttack, onEnemyKilled, charById,
} from './game.js';
import { Net } from './net.js';
import { createUI, showTitle } from './ui.js';

const params = new URLSearchParams(location.search);

// ---------------- レンダラー ----------------
const canvas = document.getElementById('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: params.has('test') });
renderer.outputColorSpace = THREE.SRGBColorSpace;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(42, innerWidth / innerHeight, 0.5, 2600);
G.scene = scene; G.camera = camera;

function applyQuality() {
  const q = G.save?.settings.quality ?? 1;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q >= 1 ? 1.75 : 1));
  renderer.setSize(innerWidth, innerHeight, false);
}
function onResize() { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); applyQuality(); }
addEventListener('resize', onResize);

// ---------------- オンライン ----------------
let ui = null;
const net = new Net({
  status: (t) => ui?.status(t),
  modeChanged: () => {},
  remoteCount: () => G.remotes.size,
  onBecomeHost: () => {
    // それまで受け取っていた敵の状態をそのまま引き継いで、自分が動かす
    for (const e of G.enemies.values()) { e.state = e.dead ? 'idle' : 'chase'; e.target = null; e.windup = 0; e.respawnT = e.respawnT || e.respawn; }
    clearRemotes(); // 残っている人はつなぎ直してくる
  },
  onBecomeClient: () => { net.toHost({ t: 'hello', ...myState() }); },
  onLeave: (pid) => removeRemote(pid),
  onHostData: (d, pid, conn) => {
    if (!pid) return;
    switch (d.t) {
      case 'hello':
        upsertRemote({ ...d, pid });
        net.sendTo(conn, {
          t: 'welcome',
          enemies: [...G.enemies.values()].map(enemySnapshotFull),
          nodes: G.world.nodes.map((n) => n.charges),
          players: [myState(), ...[...G.remotes.values()].filter((r) => r.pid !== pid).map(remoteState)],
        });
        break;
      case 'st': upsertRemote({ ...d, pid }); break;
      case 'cast': remoteCast({ ...d, from: pid }); net.broadcast({ ...d, from: pid }, conn); break;
      case 'dmg': applyEnemyDamage(G.enemies.get(d.e), Number(d.v) || 0, d.fx || {}, pid); break;
      case 'gather': applyGather(d.n); break;
      case 'chat': {
        const name = G.remotes.get(pid)?.name || '???';
        const m = String(d.m || '').slice(0, 80);
        ui.chat(name, m); net.broadcast({ t: 'chat', n: name, m }, conn);
        break;
      }
      default: break;
    }
  },
  onClientData: (d) => {
    switch (d.t) {
      case 'welcome':
        replaceEnemies(d.enemies || []);
        (d.nodes || []).forEach((c, i) => { if (G.world.nodes[i]) G.world.nodes[i].charges = c; });
        for (const s of d.players || []) upsertRemote(s);
        break;
      case 'ps': {
        const seen = new Set();
        for (const s of d.p) { if (s.pid !== G.pid) { upsertRemote(s); seen.add(s.pid); } }
        for (const pid of [...G.remotes.keys()]) if (!seen.has(pid)) removeRemote(pid);
        break;
      }
      case 'es': applyEnemySnapshots(d.e); break;
      case 'eatk': spawnEnemyAttack(d); break;
      case 'kill': onEnemyKilled(d); break;
      case 'spawn': {
        const s = d.e;
        let e = G.enemies.get(s.id);
        if (!e) e = createEnemy({ id: s.id, type: s.type, x: s.x, z: s.z, lv: s.lv, summoned: s.summoned, respawn: s.respawn });
        e.dead = false; e.hp = s.hp; e.x = e.tx = s.x; e.z = e.tz = s.z; e.bb.root.visible = true; e.bb.mat.opacity = 1; e.bb.sprite.position.y = 0;
        break;
      }
      case 'node': if (G.world.nodes[d.n]) G.world.nodes[d.n].charges = d.c; break;
      case 'cast': if (d.from !== G.pid) remoteCast(d); break;
      case 'chat': ui.chat(d.n, d.m); break;
      case 'leave': removeRemote(d.pid); break;
      default: break;
    }
  },
});
G.net = net;

function myState() {
  const p = G.player;
  return { pid: G.pid, n: G.save.name, c: p.ch.id, x: +p.x.toFixed(2), z: +p.z.toFixed(2), f: p.bb.face, hp: Math.round(p.hp), mhp: p.st.maxHp, lv: p.cs.lv, d: p.dead ? 1 : 0, m: p.moving ? 1 : 0 };
}
function remoteState(r) {
  return { pid: r.pid, n: r.name, c: r.c, x: +r.x.toFixed(2), z: +r.z.toFixed(2), f: r.bb.face, hp: r.hp, mhp: r.mhp, lv: r.lv, d: r.dead ? 1 : 0 };
}
let syncT = 0;
function netSync(dt) {
  syncT -= dt;
  if (syncT > 0 || G.warping || !G.player) return;
  syncT = 0.1;
  if (net.mode === 'client') net.toHost({ t: 'st', ...myState() });
  else if (net.mode === 'host' && net.conns.size) {
    // （10回に1回はハートビートを兼ねる）
    net.broadcast({ t: 'ps', p: [myState(), ...[...G.remotes.values()].map(remoteState)] });
    net.broadcast({ t: 'es', e: enemySnapshots() });
  }
}

// バックグラウンドのタブがホストだと敵が止まるので、ホストを譲る
let hiddenT = null;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) hiddenT = setTimeout(() => net.handoff(), 4000);
  else clearTimeout(hiddenT);
});

// ---------------- マップ読み込み ----------------
async function loadMap(id, opts = {}) {
  G.warping = true;
  ui?.fade(true);
  await new Promise((r) => setTimeout(r, opts.instant ? 0 : 280));
  net.leave();
  clearRemotes(); clearEnemies(); clearTransient();
  if (G.world) { scene.remove(G.world.group); G.world.dispose(); }
  const w = buildWorld(id, G.save.settings.quality);
  G.world = w;
  scene.add(w.group);
  scene.fog = new THREE.Fog(w.fog, 70, w.theme.dark ? 420 : 620);
  for (const sp of w.spawnList) createEnemy(sp);

  // 到着地点
  let x = 0, z = 8;
  if (opts.via === 'exit') { const ex = w.exits.find((e) => e.to === opts.from); if (ex) { x = ex.inner.x; z = ex.inner.z; } }
  else if (opts.via === 'portal') { const po = w.portals.find((p) => p.to === opts.from); if (po) { const d = Math.hypot(po.x, po.z) || 1; x = po.x - po.x / d * 5; z = po.z - po.z / d * 5; } }
  else if (opts.via === 'gate' && w.gate) { x = w.gate.x; z = w.gate.z + 3.5; }
  else if (opts.via === 'load') { x = G.save.x; z = G.save.z; }
  if (!w.walkable(x, z)) { x = 0; z = 8; }
  [x, z] = w.collide(x, z, 0.6);

  if (!G.player) createPlayer(x, z);
  else {
    const p = G.player;
    p.x = x; p.z = z; p.moveTo = null; p.target = null; p.gatherNode = null; p.interact = null; p.channel = null; p.leap = null; p.queue = [];
  }
  camFollow.set(x, w.heightAt(x, z), z);
  G.save.map = id;
  writeSave();
  ui.onMapLoaded(w);
  net.enabled = G.save.settings.online;
  net.join(id);
  ui.fade(false);
  G.warping = false;
}

// ---------------- カメラ ----------------
const camFollow = new THREE.Vector3();
let camDist = 24;
const PITCH = THREE.MathUtils.degToRad(55);
function updateCamera(dt) {
  const p = G.player;
  if (!p) return;
  const k = 1 - Math.exp(-dt * 8);
  camFollow.x += (p.x - camFollow.x) * k;
  camFollow.z += (p.z - camFollow.z) * k;
  camFollow.y += (p.y - camFollow.y) * k;
  camera.position.set(camFollow.x, camFollow.y + Math.sin(PITCH) * camDist, camFollow.z + Math.cos(PITCH) * camDist);
  camera.lookAt(camFollow.x, camFollow.y + 1, camFollow.z);
}

// ---------------- 操作 ----------------
const keys = new Set();
const mouse = new THREE.Vector2();
let mouseScreen = [innerWidth / 2, innerHeight / 2];
let mouseDown = false;
const ray = new THREE.Raycaster();
const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const hitV = new THREE.Vector3();

function groundPoint(exact) {
  ray.setFromCamera(mouse, camera);
  if (exact && G.world) {
    const hit = ray.intersectObject(G.world.ground, false)[0];
    if (hit) return hit.point;
  }
  plane.constant = -(G.player?.y || 0);
  return ray.ray.intersectPlane(plane, hitV) ? hitV.clone() : null;
}

const pv = new THREE.Vector3();
const camUp = new THREE.Vector3();
function screenOf(x, y, z) {
  pv.set(x, y, z).project(camera);
  if (pv.z > 1) return null;
  return [(pv.x * 0.5 + 0.5) * innerWidth, (-pv.y * 0.5 + 0.5) * innerHeight];
}
function findHover() {
  const [mx, my] = mouseScreen;
  let best = null, bd = 1e9;
  for (const e of G.enemies.values()) {
    if (e.dead) continue;
    camUp.setFromMatrixColumn(camera.matrixWorld, 1);
    const top = screenOf(e.x + camUp.x * e.h, e.y + camUp.y * e.h, e.z + camUp.z * e.h), bot = screenOf(e.x, e.y, e.z);
    if (!top || !bot) continue;
    const hh = Math.max(20, bot[1] - top[1]);
    const cx = (top[0] + bot[0]) / 2, cy = (top[1] + bot[1]) / 2;
    const dx = (mx - cx) / (hh * 0.45), dy = (my - cy) / (hh * 0.6);
    const d = dx * dx + dy * dy;
    if (d < 1 && d < bd) { bd = d; best = { kind: 'enemy', obj: e }; }
  }
  if (best) return best;
  const w = G.world;
  const pts = [
    ...w.nodes.map((n) => ({ kind: 'node', obj: n, h: 1.2, r: 34 })),
    ...w.npcs.map((n) => ({ kind: 'npc', obj: n, h: 2.5, r: 60 })),
    ...(w.gate ? [{ kind: 'gate', obj: { ...w.gate, kind: 'gate', label: '星門' }, h: 3.5, r: 70 }] : []),
  ];
  for (const it of pts) {
    const s = screenOf(it.obj.x, w.heightAt(it.obj.x, it.obj.z) + it.h, it.obj.z);
    if (!s) continue;
    const d = Math.hypot(mx - s[0], my - s[1]);
    if (d < it.r && d < bd) { bd = d; best = it; }
  }
  return best;
}

function clickAt(ev) {
  const p = G.player;
  if (!p || p.dead || G.warping) return;
  const h = findHover();
  p.interact = null; p.gatherNode = null;
  if (h?.kind === 'enemy') { p.target = h.obj; p.moveTo = null; return; }
  if (h?.kind === 'node') { p.target = null; p.moveTo = null; p.gatherNode = h.obj; return; }
  if (h?.kind === 'npc' || h?.kind === 'gate') { p.target = null; p.moveTo = null; p.interact = h.obj; return; }
  const g = groundPoint(true);
  if (g) { p.moveTo = { x: g.x, z: g.z }; p.target = null; clickMarker(g); }
}
let markerT = 0;
const marker = new THREE.Mesh(new THREE.RingGeometry(0.35, 0.55, 24), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, depthTest: false, depthWrite: false }));
marker.rotation.x = -Math.PI / 2; marker.renderOrder = -1; marker.visible = false; scene.add(marker);
function clickMarker(g) { marker.position.set(g.x, g.y + 0.1, g.z); marker.visible = true; markerT = 0.5; }

canvas.addEventListener('pointermove', (ev) => {
  mouse.set((ev.clientX / innerWidth) * 2 - 1, -(ev.clientY / innerHeight) * 2 + 1);
  mouseScreen = [ev.clientX, ev.clientY];
});
canvas.addEventListener('pointerdown', (ev) => {
  G.touchMode = ev.pointerType === 'touch';
  mouse.set((ev.clientX / innerWidth) * 2 - 1, -(ev.clientY / innerHeight) * 2 + 1);
  mouseScreen = [ev.clientX, ev.clientY];
  if (ui.isPanelOpen() && innerWidth < 760) ui.closePanel();
  mouseDown = true;
  clickAt(ev);
});
addEventListener('pointerup', () => { mouseDown = false; });
canvas.addEventListener('contextmenu', (ev) => ev.preventDefault());
canvas.addEventListener('wheel', (ev) => { camDist = THREE.MathUtils.clamp(camDist + Math.sign(ev.deltaY) * 2, 12, 44); ev.preventDefault(); }, { passive: false });

const chatInput = document.getElementById('chatinput');
addEventListener('keydown', (ev) => {
  if (document.getElementById('title').classList.contains('show')) return;
  if (ev.target.tagName === 'INPUT') {
    if (ev.target === chatInput && ev.key === 'Enter') {
      const m = chatInput.value.trim().slice(0, 80);
      chatInput.value = ''; chatInput.blur(); chatInput.classList.remove('show');
      if (m) sendChat(m);
    } else if (ev.key === 'Escape') { ev.target.blur(); chatInput.classList.remove('show'); }
    return;
  }
  const k = ev.key.length === 1 ? ev.key.toLowerCase() : ev.key;
  keys.add(k);
  const wasd = G.save.settings.keys === 'wasd';
  if (k === 'Enter') { chatInput.classList.add('show'); chatInput.focus(); ev.preventDefault(); return; }
  if (k === 'Escape') { ui.closePanel(); G.player.target = null; return; }
  if (k === 'Tab') { ev.preventDefault(); targetNearest(); return; }
  if (!wasd) {
    if (k === 'q') castSlot('q'); else if (k === 'w') castSlot('w'); else if (k === 'e') castSlot('e'); else if (k === '1') usePotion();
  } else {
    if (k === '1') castSlot('q'); else if (k === '2') castSlot('w'); else if (k === '3') castSlot('e'); else if (k === '4') usePotion();
  }
  if (k === 'c') ui.togglePanel('charaView');
  if (k === 'b' || k === 'i') ui.togglePanel('bag');
  if (k === 'm') ui.togglePanel('map');
  if (k === 'f') interactNearest();
  if (k === ' ') { G.player.moveTo = null; G.player.target = null; ev.preventDefault(); }
});
addEventListener('keyup', (ev) => keys.delete(ev.key.length === 1 ? ev.key.toLowerCase() : ev.key));
addEventListener('blur', () => keys.clear());

function targetNearest() {
  const p = G.player; if (!p) return;
  const e = nearestEnemy(p.x, p.z, 20);
  if (e) { p.target = e; p.moveTo = null; }
}
function interactNearest() {
  const p = G.player, w = G.world;
  const list = [...w.npcs, ...(w.gate ? [{ ...w.gate, kind: 'gate', label: '星門' }] : [])];
  let best = null, bd = 1e9;
  for (const it of list) { const d = Math.hypot(it.x - p.x, it.z - p.z); if (d < it.r + 1 && d < bd) { bd = d; best = it; } }
  if (best) ui.openInteract(best);
}
function sendChat(m) {
  ui.chat(G.save.name, m);
  if (net.mode === 'client') net.toHost({ t: 'chat', m });
  else if (net.mode === 'host') net.broadcast({ t: 'chat', n: G.save.name, m });
}

function readInput() {
  const wasd = G.save.settings.keys === 'wasd';
  let dx = 0, dz = 0;
  if (keys.has('ArrowLeft') || (wasd && keys.has('a'))) dx -= 1;
  if (keys.has('ArrowRight') || (wasd && keys.has('d'))) dx += 1;
  if (keys.has('ArrowUp') || (wasd && keys.has('w'))) dz -= 1;
  if (keys.has('ArrowDown') || (wasd && keys.has('s'))) dz += 1;
  return { dx, dz, moved: !!(dx || dz) };
}

// ---------------- ループ ----------------
let last = performance.now();
let running = false;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!running) return;
  tick(dt);
}
function tick(dt) {
  const input = readInput();
  if (G.player && !G.warping) {
    // 押しっぱなしで移動先を更新（Albion式）
    if (mouseDown && G.player.moveTo && !G.touchMode) { const g = groundPoint(false); if (g) G.player.moveTo = { x: g.x, z: g.z }; }
    const g = groundPoint(false); if (g) { G.aim.x = g.x; G.aim.z = g.z; }
    G.hover = findHover();
    canvas.style.cursor = G.hover?.kind === 'enemy' ? 'crosshair' : G.hover ? 'pointer' : 'default';
    updateGame(dt, input);
    netSync(dt);
  }
  if (G.world) G.world.update(dt, G.t);
  if (markerT > 0) { markerT -= dt; marker.scale.setScalar(1 + (0.5 - markerT) * 2); marker.material.opacity = markerT * 2; if (markerT <= 0) marker.visible = false; }
  updateCamera(dt);
  renderer.render(scene, camera);
  ui.update(dt);
  autosaveT -= dt;
  if (autosaveT <= 0) { autosaveT = 10; writeSave(); }
}
let autosaveT = 10;
addEventListener('beforeunload', () => { writeSave(); net.leave(); });

// ---------------- 起動 ----------------
const api = {
  loadMap: (id, opts) => loadMap(id, opts),
  setOnline: (on) => { net.enabled = on; if (G.world) net.join(G.world.id); if (!on) ui.status('オフライン'); },
  applyQuality: () => applyQuality(),
  targetNearest: () => targetNearest(),
};

async function boot() {
  onResize();
  await loadCharTextures();
  document.getElementById('loading').classList.remove('show');
  ui = createUI(api);
  G.ui = ui;
  const save = loadSave();
  if (params.has('autostart')) return start({ name: params.get('name') || 'テスト', starter: Number(params.get('char') || 1), online: !params.has('offline') }, save && !params.has('fresh') ? save : null);
  showTitle(save, (o) => start(o, save));
}
async function start(o, save) {
  if (save) { save.name = o.name; save.settings.online = o.online; G.save = save; }
  else {
    G.save = newSave(o.name, o.starter);
    G.save.settings.online = o.online;
    const ch = charById(o.starter);
    G.save.map = TOWNS[ch?.country] || START_MAP;
  }
  if (params.get('map') && MAPS[params.get('map')]) { G.save.map = params.get('map'); G.save.x = 0; G.save.z = 8; }
  applyQuality();
  running = true;
  await loadMap(G.save.map, { via: 'load', instant: true });
  ui.buildSkillbar();
  ui.updateHUD();
  ui.log('天鳥界へようこそ！ 地面をクリックで移動、敵をクリックで攻撃。島の端の橋から隣のマップへ行けます。', '#cfe4ff');
  ui.log(G.save.settings.keys === 'wasd' ? 'スキル：1・2・3　回復薬：4　Enter：チャット' : 'スキル：Q・W・E　回復薬：1　Enter：チャット', '#cfe4ff');
  window.__G = G; // デバッグ用
}
requestAnimationFrame(frame);
boot();

// テスト用：描画ループを止めて1コマずつ進める
window.__step = (n = 1, dt = 1 / 30) => { for (let i = 0; i < n; i++) tick(dt); };
window.__pause = () => { running = false; };
window.__resume = () => { running = true; };
window.__cam = (d) => { camDist = d; };
window.__api = { castSlot, usePotion, loadMap: (id, o) => loadMap(id, o || {}) };
