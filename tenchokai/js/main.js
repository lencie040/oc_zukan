// 起動・カメラ・操作・マップ読み込み・オンライン同期
import * as THREE from '../lib/three.module.min.js';
import { initIcons } from './icons.js';
import { MAPS, TOWNS, START_MAP, ITEMS, KIT_ITEMS } from './data.js';
import { musicFor } from './score.js';
import { text, validPid, cleanCast, cleanHit, validAttack, validKill } from './guard.js';
import { keyOf, isShortcut, typing } from './keys.js';
import { buildWorld } from './world.js';
import {
  G, newSave, loadSave, writeSave, lockSave, rememberWorld, restoreWorld, loadCharTextures, createPlayer, createEnemy, clearEnemies, clearTransient,
  updateGame, castSlot, record, refreshDay, setShiny, usePotion, nearestEnemy, upsertRemote, removeRemote, clearRemotes, remoteCast,
  applyEnemyDamage, applyGather, setNode, applySpawn, enemySnapshotFull, enemySnapshots, applyEnemySnapshots, replaceEnemies,
  spawnEnemyAttack, onEnemyKilled, charById,
} from './game.js';
import { placeTreasure, clearTreasure, updateTreasure, chestList } from './treasure.js';
import { shinyRoll } from './wonders.js';
import { PvPSession } from './pvp-session.js';
import { Net } from './net.js';
import { createUI, showTitle } from './ui.js';
import { PostFX } from './post.js';
import { audio } from './audio.js';
import { canvasTexture } from './util.js';

const params = new URLSearchParams(location.search);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------------- レンダラー ----------------
const canvas = document.getElementById('view');
// 続けられなくなったときの案内（よみこみ画面を使いまわす）
function fatal(title, message) {
  const el = document.getElementById('loading');
  el.className = 'show failed';
  el.innerHTML = '<div class="lbox" role="alert"><small>TENCHOKAI ONLINE</small><b></b><span></span><button class="btn">読みこみ直す</button></div>';
  el.querySelector('b').textContent = title;
  el.querySelector('span').textContent = message;
  el.querySelector('button').onclick = () => location.reload();
}
function makeRenderer() {
  try {
    return new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: params.has('test') });
  } catch (err) {
    fatal('3D画面をひらけませんでした', 'ブラウザの設定でハードウェアアクセラレーションをオンにするか、別のブラウザでためしてください。');
    throw err;
  }
}
const renderer = makeRenderer();
canvas.addEventListener('webglcontextlost', (ev) => {
  ev.preventDefault();
  writeSave();
  fatal('画面の描画が止まりました', '進み具合は保存しました。もどらないときは読みこみ直してください。');
});
canvas.addEventListener('webglcontextrestored', () => { document.getElementById('loading').className = 'hide'; });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(42, innerWidth / innerHeight, 0.5, 2600);
G.scene = scene; G.camera = camera;
let post = null;

// 画質：high（影＋光のにじみ）/ mid（影）/ low（軽い）。スマホは mid から
G.defaultGfx = (matchMedia('(pointer: coarse)').matches || Math.min(innerWidth, innerHeight) < 600) ? 'mid' : 'high';
function gfx() { return G.save?.settings.gfx || G.pendingSave?.settings?.gfx || G.defaultGfx; }
const density = () => (gfx() === 'low' ? 0.5 : 1);

let resScale = 1; // 重い端末では描く細かさだけを下げて、遊ぶ速さを保つ
function applyQuality() {
  const q = gfx();
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q === 'low' ? 1 : 1.5) * resScale);
  renderer.setSize(innerWidth, innerHeight, false);
  renderer.shadowMap.enabled = q !== 'low';
  if (q === 'high') {
    if (!post) post = new PostFX(renderer);
    const s = renderer.getDrawingBufferSize(new THREE.Vector2());
    post.setSize(s.x, s.y);
    if (G.world) post.setMood(G.world.theme);
  } else if (post) { post.dispose(); post = null; }
}
function onResize() { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); applyQuality(); }
addEventListener('resize', onResize);
function render() {
  if (post) post.render(scene, camera);
  else { renderer.setRenderTarget(null); renderer.render(scene, camera); }
}
const pxScale = () => renderer.domElement.height / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));

// ---------------- オンライン ----------------
let ui = null;
const pvp = G.pvp = new PvPSession();
const seconds = () => performance.now() / 1000;
const validPvp = (s) => !!s && Array.isArray(s.guards) && Array.isArray(s.pairs) && s.pairs.every((d) => d && validPid(d.from) && validPid(d.to));
const net = new Net({
  localPid: G.pid,
  status: (t) => ui?.status(t),
  modeChanged: (m) => { clearRemotes(); pvp.reset(m); ui?.netMode?.(m); },
  remoteCount: () => G.remotes.size,
  onBecomeHost: () => {
    // それまで受け取っていた敵の状態をそのまま引き継いで、自分が動かす
    for (const e of G.enemies.values()) { e.state = e.dead ? 'idle' : 'chase'; e.target = null; e.windup = 0; e.respawnT = e.dead ? e.respawnT || e.respawn : 0; }
  },
  onBecomeClient: () => { net.toHost({ t: 'hello', ...myState() }); },
  onLeave: (pid) => removeRemote(pid),
  onHostData: (d, pid, conn) => {
    if (!pid || !G.world || !G.player) return;
    switch (d.t) {
      case 'hello':
        upsertRemote({ ...d, pid });
        pvp.room.join(pid, seconds());
        net.sendTo(conn, {
          t: 'welcome', pvp: pvp.room.snapshot(seconds()),
          enemies: [...G.enemies.values()].map(enemySnapshotFull),
          nodes: G.world.nodes.map((n) => n.charges),
          players: [myState(), ...[...G.remotes.values()].filter((r) => r.pid !== pid).map(remoteState)],
        });
        break;
      case 'st':
        if (!G.remotes.has(pid)) pvp.room.join(pid, seconds());
        upsertRemote({ ...d, pid });
        break;
      case 'pvp':
        pvp.room.request(pid, d, seconds());
        if (d.action === 'accept') syncT = 0;
        break;
      case 'cast': {
        const cast = cleanCast(d);
        if (!cast) break;
        remoteCast({ ...cast, from: pid }); net.broadcast({ t: 'cast', ...cast, from: pid }, conn);
        break;
      }
      case 'dmg': { const hit = cleanHit(d.v, d.fx); applyEnemyDamage(G.enemies.get(d.e), hit.v, hit.fx, pid); break; }
      case 'gather': applyGather(d.n); break;
      case 'chat': {
        const name = G.remotes.get(pid)?.name || '???';
        const m = text(d.m, 80).trim();
        if (!m) break;
        ui.chat(name, m); net.broadcast({ t: 'chat', n: name, m }, conn);
        break;
      }
      default: break;
    }
  },
  onClientData: (d) => {
    if (!d || !G.world || !G.player) return;
    switch (d.t) {
      case 'welcome':
        replaceEnemies(d.enemies || []);
        if (Array.isArray(d.nodes)) d.nodes.forEach((c, i) => setNode(i, c));
        if (Array.isArray(d.players)) for (const s of d.players) upsertRemote(s);
        if (validPvp(d.pvp)) pvp.sync(d.pvp);
        break;
      case 'pvpEvent': pvp.receive(d); break;
      case 'ps': {
        if (!Array.isArray(d.p)) break;
        const seen = new Set();
        for (const s of d.p) { if (s && s.pid !== G.pid) { upsertRemote(s); seen.add(s.pid); } }
        for (const pid of [...G.remotes.keys()]) if (!seen.has(pid)) removeRemote(pid);
        if (validPvp(d.pvp)) pvp.sync(d.pvp);
        break;
      }
      case 'es': applyEnemySnapshots(d.e); break;
      case 'eatk': if (validAttack(d)) spawnEnemyAttack(d); break;
      case 'kill': if (validKill(d)) onEnemyKilled(d); break;
      case 'spawn': applySpawn(d.e); break;
      case 'node': setNode(d.n, d.c); break;
      case 'cast': if (d.from !== G.pid) remoteCast(d); break;
      case 'chat': { const m = text(d.m, 80).trim(); if (m) ui.chat(text(d.n, 12) || '???', m); break; }
      case 'leave': removeRemote(d.pid); break;
      default: break;
    }
  },
});
G.net = net;

function myState() {
  const p = G.player;
  return { pid: G.pid, n: G.save.name, c: p.ch.id, x: +p.x.toFixed(2), z: +p.z.toFixed(2), f: p.bb.face, hp: Math.round(p.hp), mhp: p.st.maxHp, lv: p.cs.lv, stars: p.cs.stars, ti: G.save.log?.title || '', lift: p.buffs.float || p.channel?.kind === 'ride' ? +p.bb.hop.toFixed(2) : 0, d: p.dead ? 1 : 0, m: p.moving ? 1 : 0 };
}
function remoteState(r) {
  return { pid: r.pid, n: r.name, c: r.c, x: +r.x.toFixed(2), z: +r.z.toFixed(2), f: r.bb.face, hp: r.hp, mhp: r.mhp, lv: r.lv, stars: r.stars, ti: r.ti || '', lift: r.bb.hop, d: r.dead ? 1 : 0 };
}
let syncT = 0;
function netSync(dt) {
  syncT -= dt;
  if (syncT > 0 || G.warping || !G.player) return;
  syncT = 0.1;
  if (net.mode === 'client') net.toHost({ t: 'st', ...myState() });
  else if (net.mode === 'host' && net.conns.size) {
    net.broadcast({ t: 'ps', pvp: pvp.state, p: [myState(), ...[...G.remotes.values()].map(remoteState)] });
    net.broadcast({ t: 'es', e: enemySnapshots() });
  }
}

// うらに回ったとき：進み具合を保存して音を止める。ホストのままだと敵が止まるので、部屋も空ける。
document.addEventListener('visibilitychange', () => {
  if (document.hidden) writeSave();
  net.setHidden(document.hidden);
  audio.setHidden(document.hidden);
});

// ---------------- マップ読み込み ----------------

async function loadMap(id, opts = {}) {
  if (G.loadingMap || !Object.hasOwn(MAPS, id)) return;
  G.loadingMap = true;
  G.warping = true;
  const def = MAPS[id];
  if (!opts.instant) {
    ui?.fade(true, def);
    if (opts.via !== 'stay') audio.sfx('warp');
    await wait(G.save?.settings.reduceMotion ? 220 : 480);
  }
  rememberWorld();
  net.leave();
  clearRemotes(); clearEnemies(); clearTransient(); clearTreasure();
  if (G.world) { scene.remove(G.world.group); G.world.dispose(); }
  const w = buildWorld(id, density(), { shadows: gfx() !== 'low', reduceMotion: G.save.settings.reduceMotion });
  G.world = w;
  scene.add(w.group);
  post?.setMood(w.theme);
  scene.fog = new THREE.Fog(w.fog, 70, w.theme.dark ? 420 : 620);
  for (const sp of w.spawnList) setShiny(createEnemy(sp), shinyRoll(sp.type));
  restoreWorld(); // 少し前にたおした敵や採った素材は、まだ休んでいる

  // 到着地点
  let x = 0, z = 8;
  if (opts.via === 'exit') { const ex = w.exits.find((e) => e.to === opts.from); if (ex) { x = ex.inner.x; z = ex.inner.z; } }
  else if (opts.via === 'portal') { const po = w.portals.find((p) => p.to === opts.from); if (po) { const d = Math.hypot(po.x, po.z) || 1; x = po.x - po.x / d * 5; z = po.z - po.z / d * 5; } }
  else if (opts.via === 'gate' && w.gate) { x = w.gate.x; z = w.gate.z + 3.5; }
  else if (opts.via === 'load') { x = G.save.x; z = G.save.z; }
  else if (opts.via === 'stay' && G.player) { x = G.player.x; z = G.player.z; }
  if (!w.walkable(x, z)) { x = 0; z = 8; }
  [x, z] = w.collide(x, z, 0.6);

  if (!G.player) {
    const p = createPlayer(x, z);
    if (opts.via === 'load' && G.save.hp > 0) p.hp = Math.max(1, Math.round(p.st.maxHp * Math.min(1, G.save.hp)));
  }
  else {
    const p = G.player;
    p.x = x; p.z = z; p.moveTo = null; p.target = null; p.gatherNode = null; p.interact = null; p.channel = null; p.leap = null; p.gust = null; p.queue = []; p.bb.hop = 0;
    G.scene.add(p.bb.root); // タイトル→ゲームのときなどに外れていても戻す
  }
  camFollow.set(x, w.heightAt(x, z), z);
  if (refreshDay()) dayT = 0;
  placeTreasure();
  G.save.map = id;
  writeSave();
  if (opts.via !== 'stay') ui.onMapLoaded(w);
  else ui.onMapLoaded(w, true);
  audio.music(musicFor(def));
  record('visit', id);
  net.enabled = G.save.settings.online;
  net.join(id);
  G.player.bb.pop = opts.via === 'stay' ? 0 : 1; // 着地のぽよん
  ui.fade(false);
  G.warping = false;
  G.loadingMap = false;
}

// ---------------- カメラ ----------------
const camFollow = new THREE.Vector3(), eye = new THREE.Vector3();
let camDist = 26, camDistT = 26;
const PITCH = THREE.MathUtils.degToRad(55);
let shake = 0;
G.shake = (a) => {
  if (G.save?.settings.shake === false || G.save?.settings.reduceMotion) return;
  shake = Math.min(1.4, shake + a);
};
function updateCamera(dt) {
  const p = G.player;
  if (!p) return;
  camDist += (camDistT - camDist) * (1 - Math.exp(-dt * 10));
  // 先読みや追従遅延を入れず、同じフレームのキャラ座標に固定。
  camFollow.set(p.x, p.y, p.z);
  shake *= Math.exp(-dt * 6);
  if (shake < 0.002) shake = 0;
  const t = performance.now() / 1000;
  const sx = (Math.sin(t * 61) + Math.sin(t * 23.7) * 0.6) * shake * 0.32;
  const sy = (Math.sin(t * 47) + Math.sin(t * 31.3) * 0.6) * shake * 0.32;
  const d = p.dead ? camDist * 0.8 : camDist;
  // スプライトの原点は足元。カメラの上方向に体の中心までずらす。
  const center = p.bb.h * (0.5 - p.bb.sprite.center.y);
  const sin = Math.sin(PITCH), cos = Math.cos(PITCH);
  camera.position.set(p.x + sx, p.y + sin * d + cos * center + sy, p.z + cos * d - sin * center);
  camera.rotation.set(-PITCH, 0, 0);
}

// ---------------- 地面の目印（クリック地点・ターゲット・ホバー） ----------------
const reticleTex = canvasTexture('reticle', 256, 256, (c) => {
  c.translate(128, 128);
  c.strokeStyle = '#ffffff'; c.lineWidth = 10;
  for (let i = 0; i < 4; i++) { c.beginPath(); c.arc(0, 0, 100, i * Math.PI / 2 + 0.22, (i + 1) * Math.PI / 2 - 0.22); c.stroke(); }
  c.fillStyle = '#ffffff';
  for (let i = 0; i < 4; i++) { c.save(); c.rotate(i * Math.PI / 2 + Math.PI / 4); c.beginPath(); c.moveTo(0, -112); c.lineTo(-14, -84); c.lineTo(14, -84); c.closePath(); c.fill(); c.restore(); }
  c.lineWidth = 3; c.globalAlpha = 0.5; c.beginPath(); c.arc(0, 0, 78, 0, Math.PI * 2); c.stroke();
});
const clickTex = canvasTexture('clickmark', 128, 128, (c) => {
  c.translate(64, 64);
  c.strokeStyle = '#ffffff'; c.lineWidth = 8; c.beginPath(); c.arc(0, 0, 48, 0, Math.PI * 2); c.stroke();
  c.lineWidth = 4; c.globalAlpha = 0.6; c.beginPath(); c.arc(0, 0, 30, 0, Math.PI * 2); c.stroke();
  c.globalAlpha = 1; c.fillStyle = '#ffffff'; c.beginPath(); c.arc(0, 0, 9, 0, Math.PI * 2); c.fill();
});
function groundDecal(tex, color) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: tex, color, transparent: true, depthTest: false, depthWrite: false }));
  m.rotation.x = -Math.PI / 2; m.renderOrder = -1; m.visible = false; scene.add(m);
  return m;
}
const marker = groundDecal(clickTex, '#ffffff');
const targetRing = groundDecal(reticleTex, '#ff5d73');
const hoverRing = groundDecal(reticleTex, '#ffffff');
let markerT = 0;
function clickMarker(g) { marker.position.set(g.x, g.y + 0.1, g.z); marker.visible = true; markerT = 0.55; }
function updateMarkers(dt) {
  if (markerT > 0) {
    markerT -= dt;
    const k = 1 - markerT / 0.55;
    marker.scale.setScalar(0.6 + Math.sin(Math.min(1, k * 2.2) * Math.PI * 0.5) * 1.0);
    marker.material.opacity = Math.min(1, markerT * 3);
    if (markerT <= 0) marker.visible = false;
  }
  const p = G.player, w = G.world;
  const t = performance.now() / 1000;
  const tg = p && !p.dead && p.target && !p.target.dead ? p.target : null;
  targetRing.visible = !!tg;
  if (tg) {
    targetRing.position.set(tg.x, tg.y + 0.1, tg.z);
    targetRing.scale.setScalar(Math.max(2.2, tg.radius * 3.2) * (1 + Math.sin(t * 6) * 0.04));
    targetRing.rotation.z = t * 0.8;
  }
  const h = G.hover;
  let hv = null, hr = 2, hc = '#ffffff';
  if (h && w && !G.warping) {
    if ((h.kind === 'enemy' || h.kind === 'player') && h.obj !== tg) { hv = h.obj; hr = Math.max(2.2, h.obj.radius * 3.2); }
    else if (h.kind === 'node') { hv = h.obj; hr = 2.6; hc = '#bff3df'; }
    else if (h.kind === 'npc' || h.kind === 'gate' || h.kind === 'chest') { hv = h.obj; hr = h.kind === 'gate' ? 6 : 3.6; hc = '#ffe6a8'; }
  }
  hoverRing.visible = !!hv;
  if (hv) {
    hoverRing.position.set(hv.x, w.heightAt(hv.x, hv.z) + 0.12, hv.z);
    hoverRing.scale.setScalar(hr);
    hoverRing.rotation.z = -t * 0.6;
    hoverRing.material.color.set(hc);
    hoverRing.material.opacity = 0.75;
  }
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
  camUp.setFromMatrixColumn(camera.matrixWorld, 1);
  const groups = G.world.def.zone === 'safe' ? [G.enemies] : [G.enemies, G.remotes];
  for (const group of groups) for (const e of group.values()) {
    if (e.dead) continue;
    const y = e.y + (e.pid ? e.bb.hop : 0);
    const top = screenOf(e.x + camUp.x * e.h, y + camUp.y * e.h, e.z + camUp.z * e.h), bot = screenOf(e.x, y, e.z);
    if (!top || !bot) continue;
    const hh = Math.max(24, bot[1] - top[1]);
    const cx = (top[0] + bot[0]) / 2, cy = (top[1] + bot[1]) / 2;
    // タッチは指が太いので少し広めに
    const pad = G.touchMode ? 1.35 : 1;
    const dx = (mx - cx) / (hh * 0.45 * pad), dy = (my - cy) / (hh * 0.6 * pad);
    const d = dx * dx + dy * dy;
    if (d < 1 && d < bd) { bd = d; best = { kind: e.pid ? 'player' : 'enemy', obj: e }; }
  }
  if (best) return best;
  const w = G.world;
  const pts = [
    ...w.nodes.map((n) => ({ kind: 'node', obj: n, h: 1.2, r: 34 })),
    ...chestList().map((n) => ({ kind: 'chest', obj: n, h: 0.8, r: 44 })),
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

function clickAt() {
  const p = G.player;
  if (!p || p.dead || G.warping) return;
  const h = findHover();
  p.interact = null; p.gatherNode = null;
  if (h?.kind === 'player') {
    if (pvp.select(h.obj.pid)) audio.sfx('target');
    else ui.openPanel('pvp');
    return;
  }
  if (h?.kind === 'enemy') { if (p.target !== h.obj) audio.sfx('target'); p.target = h.obj; p.moveTo = null; return; }
  if (h?.kind === 'node') { p.target = null; p.moveTo = null; p.gatherNode = h.obj; audio.sfx('tap'); return; }
  if (h?.kind === 'npc' || h?.kind === 'gate' || h?.kind === 'chest') { p.target = null; p.moveTo = null; p.interact = h.obj; audio.sfx('tap'); return; }
  const g = groundPoint(true);
  if (g) { p.moveTo = { x: g.x, z: g.z }; p.target = null; clickMarker(g); }
}

// 2本指でズーム（スマホ）
const pointers = new Map();
let pinchD = 0;
function pinchDist() { const [a, b] = [...pointers.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]); }
canvas.addEventListener('pointermove', (ev) => {
  if (pointers.has(ev.pointerId)) pointers.set(ev.pointerId, [ev.clientX, ev.clientY]);
  if (pointers.size === 2) {
    const d = pinchDist();
    if (pinchD > 0) camDistT = THREE.MathUtils.clamp(camDistT * (pinchD / d), 12, 46);
    pinchD = d;
    return;
  }
  mouse.set((ev.clientX / innerWidth) * 2 - 1, -(ev.clientY / innerHeight) * 2 + 1);
  mouseScreen = [ev.clientX, ev.clientY];
});
canvas.addEventListener('pointerdown', (ev) => {
  audio.unlock();
  G.touchMode = ev.pointerType === 'touch';
  pointers.set(ev.pointerId, [ev.clientX, ev.clientY]);
  if (pointers.size >= 2) { pinchD = pinchDist(); mouseDown = false; if (G.player) G.player.moveTo = null; return; }
  mouse.set((ev.clientX / innerWidth) * 2 - 1, -(ev.clientY / innerHeight) * 2 + 1);
  mouseScreen = [ev.clientX, ev.clientY];
  if (ui.isPanelOpen() && innerWidth < 760) ui.closePanel();
  if (ev.button === 2) return;
  mouseDown = true;
  clickAt();
});
const endPointer = (ev) => { pointers.delete(ev.pointerId); if (pointers.size < 2) pinchD = 0; mouseDown = false; };
addEventListener('pointerup', endPointer);
addEventListener('pointercancel', endPointer);
canvas.addEventListener('contextmenu', (ev) => ev.preventDefault());
canvas.addEventListener('wheel', (ev) => { camDistT = THREE.MathUtils.clamp(camDistT + Math.sign(ev.deltaY) * 2.5, 12, 46); ev.preventDefault(); }, { passive: false });

const chatInput = document.getElementById('chatinput');
addEventListener('keydown', (ev) => {
  audio.unlock();
  if (document.body.classList.contains('in-title')) return;
  if (ev.key === 'Meta' || ev.key === 'Control') keys.clear(); // 押している間は keyup が届かないことがある
  if (ev.defaultPrevented || isShortcut(ev)) return;
  if (ui?.modalOpen()) { if (ev.key === 'Escape') ui.closeModal(); return; }
  // ボタンや選択欄を選んでいるときは、チャットや戦闘より画面の操作を優先。
  const onControl = ev.target.closest?.('button, a, select, [role="button"]');
  if (onControl && (ev.key === 'Enter' || ev.key === ' ')) return;
  if (ev.key === 'Tab' && (G.player?.dead || ui?.helpOpen() || ev.target.closest?.('#panel.show'))) return;
  if (ev.target.tagName === 'SELECT' && ev.key !== 'Escape') return;
  if (typing(ev)) {
    if (ev.target === chatInput && ev.key === 'Enter' && !ev.isComposing) {
      const m = chatInput.value.trim().slice(0, 80);
      chatInput.value = ''; chatInput.blur(); ui.chatMode(false);
      if (m) sendChat(m);
    } else if (ev.key === 'Escape') { ev.target.blur(); ui.chatMode(false); }
    return;
  }
  if (!G.player) return;
  const k = keyOf(ev);
  if (ui.helpOpen()) { if (k === 'Escape' || k === '?' || k === 'h') ui.toggleHelp(false); return; }
  if (G.player.dead) return;
  keys.add(k);
  if (ev.repeat && k !== 'ArrowUp' && k !== 'ArrowDown' && k !== 'ArrowLeft' && k !== 'ArrowRight') return;
  const wasd = G.save.settings.keys === 'wasd';
  if (k === 'Enter') { ui.chatMode(true); ev.preventDefault(); return; }
  if (k === 'Escape') { if (ui.isPanelOpen()) ui.closePanel(); else G.player.target = null; return; }
  if (k === 'Tab') { ev.preventDefault(); targetNearest(); return; }
  if (k === '?' || k === 'h') { ui.toggleHelp(); return; }
  if (!wasd) {
    if (k === 'q') ui.pressSlot('q'); else if (k === 'w') ui.pressSlot('w'); else if (k === 'e') ui.pressSlot('e'); else if (k === '1') ui.pressSlot('potion');
  } else {
    if (k === '1') ui.pressSlot('q'); else if (k === '2') ui.pressSlot('w'); else if (k === '3') ui.pressSlot('e'); else if (k === '4') ui.pressSlot('potion');
  }
  if (k === 'c') ui.togglePanel('charaView');
  if (k === 'b' || k === 'i') ui.togglePanel('bag');
  if (k === 'p') ui.togglePanel('pvp');
  if (k === 'm') ui.togglePanel('map');
  if (k === 'l') ui.togglePanel('life');
  if (k === 'j') ui.togglePanel('journal');
  if (k === 'f') interactNearest();
  if (k === ' ') { G.player.moveTo = null; G.player.target = null; ev.preventDefault(); }
});
addEventListener('keyup', (ev) => { keys.delete(keyOf(ev)); if (ev.key === 'Meta') keys.clear(); });
addEventListener('blur', () => { keys.clear(); pointers.clear(); pinchD = 0; mouseDown = false; });
// マウスや指で押したボタンに選択を残さない（次のEnterやSpaceで、もう一度押してしまうため）
document.addEventListener('click', (ev) => {
  if (ev.detail > 0 && !document.body.classList.contains('in-title')) ev.target.closest?.('button')?.blur();
});

function targetNearest() {
  const p = G.player; if (!p) return;
  const e = nearestEnemy(p.x, p.z, 20);
  if (e) { if (p.target !== e) audio.sfx('target'); p.target = e; p.moveTo = null; }
  else ui.toast('近くに敵がいません');
}
function interactables() {
  const w = G.world;
  return [...chestList(), ...w.npcs, ...(w.gate ? [{ ...w.gate, kind: 'gate', label: '星門' }] : [])];
}
function nearestInteract() {
  const p = G.player;
  let best = null, bd = 1e9;
  for (const it of interactables()) { const d = Math.hypot(it.x - p.x, it.z - p.z); if (d < it.r + 1 && d < bd) { bd = d; best = it; } }
  return best;
}
function interactNearest() { const best = nearestInteract(); if (best) ui.openInteract(best); }
function sendChat(m) {
  ui.chat(G.save.name, m, true);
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

// ボスが近いとボスの曲に
let bossT = 0;
function bossCheck(dt) {
  bossT -= dt;
  if (bossT > 0) return;
  bossT = 0.5;
  const p = G.player;
  let boss = null;
  for (const e of G.enemies.values()) if (e.boss && !e.dead && Math.hypot(e.x - p.x, e.z - p.z) < 28) boss = e;
  G.nearBoss = boss;
  audio.music(boss ? 'boss' : musicFor(G.world.def));
}

// ---------------- ループ ----------------
let last = performance.now();
let running = false;

let slowT = 0;
function easeLoad(dt) {
  // 27コマ/秒を下回る状態が4秒つづいたら、1段ずつ細かさを下げる（読みこみ直後のひっかかりは数えない）
  if (dt > 0.2 || G.warping || document.hidden) { slowT = 0; return; }
  slowT = Math.max(0, slowT + (dt > 1 / 27 ? dt : -dt * 2));
  if (slowT < 4 || resScale < 0.6) return;
  slowT = 0; resScale *= 0.82;
  applyQuality();
}
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.25, (now - last) / 1000);
  last = now;
  if (!running) return;
  easeLoad(dt);
  tick(dt);
}
function tick(dt) {
  const input = readInput();
  if (G.player && !G.warping) {
    // 押しっぱなしで移動先を更新（Albion式）
    if (mouseDown && G.player.moveTo) { const g = groundPoint(false); if (g) G.player.moveTo = { x: g.x, z: g.z }; }
    const g = groundPoint(false); if (g) { G.aim.x = g.x; G.aim.z = g.z; }
    G.hover = findHover();
    canvas.dataset.cur = (G.hover?.kind === 'enemy' || (G.hover?.kind === 'player' && pvp.canAttack(G.hover.obj.pid))) ? 'enemy' : G.hover ? 'use' : '';
    // 描画が重い端末でも遊ぶ速さが変わらないよう、長いコマは分けて進める
    const parts = Math.max(1, Math.ceil(dt / 0.05));
    for (let i = 0; i < parts && !G.warping; i++) updateGame(dt / parts, input);
    // 決闘の開始を最初の攻撃より先に全員へ届ける。
    const duel = pvp.duel;
    pvp.tick();
    if (duel?.active !== pvp.duel?.active) syncT = 0;
    netSync(dt);
    updateTreasure(dt);
    if ((dayT -= dt) <= 0) { dayT = 20; if (refreshDay()) { placeTreasure(); ui.onNewDay(); } }
    ui.setPrompt(G.player.dead ? null : nearestInteract());
    bossCheck(dt);
  }
  if (G.world) G.world.update(dt, G.t);
  updateMarkers(dt);
  updateCamera(dt);
  if (G.world) {
    G.world.followSun(camFollow.x, camFollow.y, camFollow.z);
    camera.updateMatrixWorld();
    G.world.setView(camFollow.x, camFollow.y, camFollow.z, pxScale(), eye.set(camFollow.x, camFollow.y + 1.3, camFollow.z).applyMatrix4(camera.matrixWorldInverse));
  }
  render();
  ui.update(dt);
  autosaveT -= dt;
  if (autosaveT <= 0) { autosaveT = 10; writeSave(); }
}
let autosaveT = 10, dayT = 20;
addEventListener('beforeunload', () => { writeSave(); net.leave(); });
// スマホでは beforeunload が来ないことがある
addEventListener('pagehide', () => { writeSave(); net.leave(); });
addEventListener('pageshow', (ev) => { if (ev.persisted && running && G.world) net.join(G.world.id); });

// 同じセーブを2つのタブで進めると、あとから保存した方で上書きされてしまう。新しく開いた方だけで遊ぶ。
const TAB_KEY = 'tenchokai_tab';
const sharedTabs = params.has('test') || params.has('peerhost'); // 動作テストでは複数タブを使う
function claimTab() {
  if (sharedTabs) return;
  try { localStorage.setItem(TAB_KEY, G.pid + ':' + Date.now()); } catch { /* 保存できない環境 */ }
}
addEventListener('storage', (ev) => {
  if (sharedTabs || ev.key !== TAB_KEY || !running || !ev.newValue || ev.newValue.startsWith(G.pid + ':')) return;
  writeSave(); lockSave();
  running = false;
  net.leave(); audio.setHidden(true);
  fatal('別のタブで開きました', 'こちらで続けるときは、読みこみ直してください。');
});

// ---------------- 起動 ----------------
function mapFailed(err) {
  console.error(err);
  running = false;
  fatal('島をよみこめませんでした', '進み具合は残っています。通信を確かめて、読みこみ直してください。');
}
const api = {
  loadMap: (id, opts) => loadMap(id, opts).catch(mapFailed),
  setOnline: (on) => { net.enabled = on; if (G.world) net.join(G.world.id); if (!on) ui.status('オフライン'); },
  applyQuality: (reload) => { resScale = 1; applyQuality(); if (reload && G.world && G.player) loadMap(G.world.id, { via: 'stay' }).catch(mapFailed); },
  targetNearest: () => targetNearest(),
  interact: () => interactNearest(),
  zoom: (d) => { camDistT = THREE.MathUtils.clamp(camDistT + d, 12, 46); },
};

async function boot() {
  onResize();
  ui = createUI(api);
  G.ui = ui;
  G.flash = (c, a) => ui.flash(c, a);
  const save = loadSave();
  G.pendingSave = save;
  applyQuality();
  // 看板の文字がきれいに描けるよう、フォントを少し待つ
  try { await Promise.race([document.fonts?.load('800 62px "M PLUS Rounded 1c"'), wait(2500)]); } catch { /* */ }
  await Promise.all([
    loadCharTextures((k) => ui.loadingProgress(k)),
    initIcons(['chest', 'comet', 'fire', 'paw', 'medal', 'journal', 'fishing', 'spark', 'chara', 'craft', 'shop', 'bank', 'gate', 'dungeon', 'crown', 'warning',
      ...Object.values(ITEMS).map(it => it.icon), ...Object.values(KIT_ITEMS).map(it => it.icon)]),
  ]);
  if (params.has('autostart')) {
    ui.hideLoading();
    return start({ name: params.get('name') || 'テスト', starter: Number(params.get('char') || 1), online: !params.has('offline') }, save && !params.has('fresh') ? save : null, true);
  }
  ui.hideLoading();
  showTitle(save, (o) => start(o, save).catch(mapFailed));
}
async function start(o, save, instant) {
  audio.unlock();
  if (save) { save.name = o.name; save.settings.online = o.online; G.save = save; }
  else {
    G.save = newSave(o.name, o.starter, G.pendingSave?.settings);
    G.save.settings.online = o.online;
    const ch = charById(o.starter);
    G.save.map = TOWNS[ch?.country] || START_MAP;
  }
  if (params.get('map') && MAPS[params.get('map')]) { G.save.map = params.get('map'); G.save.x = 0; G.save.z = 8; }
  applyQuality();
  audio.applySettings(G.save.settings);
  await loadMap(G.save.map, { via: 'load', instant: !!instant });
  claimTab();
  running = true;
  ui.startGame();
  window.__G = G; // デバッグ用
}
requestAnimationFrame(frame);
boot().catch(mapFailed);

// テスト用：描画ループを止めて1コマずつ進める
window.__step = (n = 1, dt = 1 / 30) => { for (let i = 0; i < n; i++) tick(dt); };
window.__pause = () => { running = false; };
window.__resume = () => { running = true; };
window.__cam = (d) => { camDist = camDistT = d; };
window.__api = { castSlot, usePotion, loadMap: (id, o) => loadMap(id, o || {}) };
