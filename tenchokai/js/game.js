// ゲームの中身：キャラ・敵・戦闘・スキル・採取・成長・セーブ
import * as THREE from '../lib/three.module.min.js';
import {
  CHARACTERS, ELEMENTS, ELEMENT_CHART, ENEMIES, ITEMS, KIT_ITEMS, MAPS, TOWNS, START_MAP, IMG_BASE,
  AWAKEN, UNLOCK_BOND, RECIPES,
} from './data.js';
import {
  clamp, lerp, rand, uid, storage, blobTexture, glowTexture, starTexture, ringTexture, canvasTexture, angleDiff,
} from './util.js';
import { enemyTexture, fallbackCharTexture } from './sprites.js';
import { ZONE_LABEL } from './world.js';

export const MAX_LV = 30;
const SAVE_KEY = 'tenchokai_save_v1';

export const G = {
  scene: null, camera: null, world: null, net: null, ui: null,
  t: 0, pid: uid(),
  player: null,
  enemies: new Map(),
  remotes: new Map(),
  projectiles: [], effects: [], fields: [], telegraphs: [],
  floaters: [],
  save: null,
  charTex: new Map(),
  aim: { x: 0, z: 0 },
  hover: null,
  warping: false,
};

// ---------------------------------------------------------------------
//  セーブ
// ---------------------------------------------------------------------
export function newSave(name, starterId) {
  const chars = {};
  for (const c of CHARACTERS) chars[c.id] = { owned: c.id === starterId, lv: 1, exp: 0, stars: 0, kit: {} };
  return {
    v: 1, name, cur: starterId, chars,
    bag: { potion: 3 }, bank: {}, silver: 300,
    map: START_MAP, x: 0, z: 8,
    settings: { online: true, quality: 1, keys: 'albion' },
  };
}
export function loadSave() {
  const s = storage.get(SAVE_KEY, null);
  if (!s) return null;
  for (const c of CHARACTERS) if (!s.chars[c.id]) s.chars[c.id] = { owned: false, lv: 1, exp: 0, stars: 0, kit: {} };
  if (!MAPS[s.map]) s.map = START_MAP;
  s.settings = { online: true, quality: 1, keys: 'albion', ...(s.settings || {}) };
  return s;
}
export function writeSave() {
  const s = G.save, p = G.player;
  if (!s) return;
  if (p && G.world && !p.dead) { s.map = G.world.id; s.x = p.x; s.z = p.z; }
  storage.set(SAVE_KEY, s);
}
export function resetSave() { storage.del(SAVE_KEY); }

// ---------------------------------------------------------------------
//  キャラのステータス（スプシの値 → ゲームの性能）
// ---------------------------------------------------------------------
export function charById(id) { return CHARACTERS.find((c) => c.id === id); }
export function hasEl(els, e) { return els && els.includes(e); }

export function calcStats(ch, cs) {
  const s = ch.stats;
  const lvMul = 1 + 0.08 * (cs.lv - 1);
  const hpMul = 1 + 0.06 * (cs.lv - 1);
  const star = 1 + 0.06 * cs.stars;
  const els = ch.elements || [];
  const def = s.def * hpMul * star;
  const int = s.int * star;
  const com = s.com * star;
  return {
    maxHp: Math.round((200 + s.hp * 6) * hpMul * star),
    atkF: (0.6 + s.atk / 100) * lvMul * star,
    defR: def / (def + 100),
    speed: (4 + s.spd / 40) * (hasEl(els, '飛') ? 1.08 : 1),
    atkInterval: Math.max(0.55, 1.6 - s.spd / 250),
    maxEn: Math.round(60 + int * 0.8),
    enRegen: 2 + int / 40,
    cdr: int / (int + 400) + (hasEl(els, '光') ? 0.08 : 0),
    gatherBonus: com / (com + 150),
    sellBonus: com / 200,
    partyExp: com / (com + 200),
    hpRegenMul: hasEl(els, '水') ? 1.5 : 1,
  };
}

// スプシに kit が無いキャラ用：属性から自動でスキルを作る
export function kitOf(ch) {
  if (ch.kit) return ch.kit;
  const el = ch.elements?.[0];
  const ranged = (ch.stats.spd >= ch.stats.def);
  return {
    basic: ranged ? { kind: 'shot', range: 10, power: 20, speed: 22 } : { kind: 'melee', range: 2.8, power: 24, arc: 100 },
    q: { name: (ch.text?.active || 'アクティブ').match(/「(.+?)」/)?.[1] || 'アクティブ', cd: 8, en: 20, acts: [ranged ? { kind: 'barrage', range: 14, power: 28, count: 5, spread: 30, speed: 24 } : { kind: 'cone', range: 5, width: 4, power: 45 }] },
    e: { name: (ch.text?.special || 'スペシャル').match(/「(.+?)」/)?.[1] || 'スペシャル', cd: 18, en: 30, acts: [{ kind: 'circle', range: 10, radius: 3.5, power: 60, stun: el === '電' ? 1.5 : 0 }] },
    passive: { name: (ch.text?.passive || '').match(/「(.+?)」/)?.[1] || 'パッシブ', kind: 'none' },
  };
}

export const expNeed = (lv) => Math.round(60 * Math.pow(lv, 1.5));

// ---------------------------------------------------------------------
//  テクスチャ
// ---------------------------------------------------------------------
export function loadCharTextures() {
  const loader = new THREE.TextureLoader();
  return Promise.all(CHARACTERS.map((ch) => new Promise((res) => {
    const url = encodeURI(IMG_BASE + ch.img);
    loader.load(url, (tex) => {
      tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
      G.charTex.set(ch.id, { tex, aspect: tex.image.width / tex.image.height, url });
      res();
    }, undefined, () => {
      const tex = fallbackCharTexture(ch);
      G.charTex.set(ch.id, { tex, aspect: 256 / 384, url: null });
      res();
    });
  })));
}

// ---------------------------------------------------------------------
//  立て看板（キャラ・敵の見た目）
// ---------------------------------------------------------------------
const shadowGeo = new THREE.PlaneGeometry(1, 1);
export function makeBillboard(tex, height, aspect, ringColor) {
  const root = new THREE.Group();
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, alphaTest: 0.06 });
  const sprite = new THREE.Sprite(mat);
  sprite.center.set(0.5, 0.02);
  const w = height * aspect;
  sprite.scale.set(w, height, 1);
  root.add(sprite);
  const sh = new THREE.Mesh(shadowGeo, new THREE.MeshBasicMaterial({ map: blobTexture(), transparent: true, depthWrite: false, depthTest: false }));
  sh.rotation.x = -Math.PI / 2; sh.scale.set(Math.max(w, 1) * 0.9, Math.max(w, 1) * 0.5, 1); sh.position.y = 0.06; sh.renderOrder = -3;
  root.add(sh);
  let ring = null;
  if (ringColor) {
    ring = new THREE.Mesh(shadowGeo, new THREE.MeshBasicMaterial({ map: ringTexture(), color: ringColor, transparent: true, opacity: 0.85, depthWrite: false, depthTest: false }));
    ring.rotation.x = -Math.PI / 2; ring.scale.setScalar(Math.max(1.4, w * 0.9)); ring.position.y = 0.08; ring.renderOrder = -2;
    root.add(ring);
  }
  return { root, sprite, mat, w, h: height, ring, shadow: sh, face: 1, hurt: 0, lunge: 0, hop: 0 };
}

function animateBillboard(b, dt, moving, t, speed = 1) {
  b.hurt = Math.max(0, b.hurt - dt * 3);
  b.lunge = Math.max(0, b.lunge - dt * 5);
  const bob = moving ? Math.abs(Math.sin(t * 9 * speed)) * 0.16 : 0;
  const squash = moving ? Math.sin(t * 18 * speed) * 0.03 : Math.sin(t * 2.2) * 0.015;
  b.sprite.position.y = bob + b.hop;
  b.sprite.scale.set(b.w * b.face * (1 - squash * 0.6), b.h * (1 + squash), 1);
  b.mat.rotation = b.face * -b.lunge * 0.18;
  const r = 1, g = 1 - b.hurt * 0.55;
  b.mat.color.setRGB(r, g, g);
  if (b.ghost) { b.ghost.position.copy(b.sprite.position); b.ghost.scale.copy(b.sprite.scale); b.ghost.material.rotation = b.mat.rotation; }
}

// ---------------------------------------------------------------------
//  プレイヤー
// ---------------------------------------------------------------------
export function createPlayer(x, z) {
  const s = G.save;
  const ch = charById(s.cur);
  const cs = s.chars[ch.id];
  const st = calcStats(ch, cs);
  const tx = G.charTex.get(ch.id);
  const bb = makeBillboard(tx.tex, ch.height || 2.6, tx.aspect, '#6aa8ff');
  const p = {
    pid: G.pid, ch, cs, st, kit: kitOf(ch), bb,
    x, z, y: 0, hp: st.maxHp, en: st.maxEn, dead: false,
    moveTo: null, target: null, gatherNode: null, interact: null,
    cds: { basic: 0, q: 0, w: 0, e: 0, potion: 0 },
    buffs: {}, channel: null, queue: [], leap: null, lastCombat: -99, lastHealHit: -9,
    moving: false, dirX: 0, dirZ: 1,
  };
  // 木の陰に隠れても自分の位置がわかるように、うっすら透けて見える影絵を重ねる
  const ghost = new THREE.Sprite(new THREE.SpriteMaterial({ map: tx.tex, transparent: true, opacity: 0.3, depthTest: false, depthWrite: false, color: '#9fc4ff' }));
  ghost.center.set(0.5, 0.02); ghost.renderOrder = -1; // 本体より先に描くので、見えているときは本体で隠れる
  bb.root.add(ghost); bb.ghost = ghost;
  G.scene.add(bb.root);
  G.player = p;
  placeUnit(p);
  return p;
}

export function refreshPlayerChar() {
  const p = G.player; if (!p) return;
  const keep = { x: p.x, z: p.z, hpFrac: p.hp / p.st.maxHp };
  G.scene.remove(p.bb.root);
  createPlayer(keep.x, keep.z);
  G.player.hp = Math.round(G.player.st.maxHp * clamp(keep.hpFrac, 0.05, 1));
}

function placeUnit(u) {
  u.y = G.world ? G.world.heightAt(u.x, u.z) : 0;
  u.bb.root.position.set(u.x, u.y, u.z);
}

export function moveSpeedOf(p) {
  let sp = p.st.speed;
  if (p.buffs.speed && p.buffs.speed.t > 0) sp *= p.buffs.speed.mul;
  if (p.buffs.slow && p.buffs.slow.t > 0) sp *= (1 - p.buffs.slow.mul);
  return sp;
}
const canAct = (p) => !p.dead && !(p.buffs.stun?.t > 0) && !p.channel && !p.leap;
const canMove = (p) => !p.dead && !(p.buffs.stun?.t > 0) && !(p.buffs.root?.t > 0) && !p.leap && !(p.channel && p.channel.kind !== 'gather');

function tryMove(u, dx, dz, r = 0.45) {
  const w = G.world;
  let nx = u.x + dx, nz = u.z + dz;
  if (!w.walkable(nx, nz)) {
    if (w.walkable(u.x + dx, u.z)) { nz = u.z; }
    else if (w.walkable(u.x, u.z + dz)) { nx = u.x; }
    else return false;
  }
  [nx, nz] = w.collide(nx, nz, r);
  if (!w.walkable(nx, nz)) return false;
  u.x = nx; u.z = nz;
  return true;
}

// キー入力による直接移動（矢印/WASD）
export function updatePlayer(dt, input) {
  const p = G.player; if (!p) return;
  for (const k in p.cds) p.cds[k] = Math.max(0, p.cds[k] - dt);
  for (const k in p.buffs) { const b = p.buffs[k]; if (b && b.t > 0) b.t -= dt; }

  if (p.dead) { animateBillboard(p.bb, dt, false, G.t); return; }

  // 回復
  const outCombat = G.t - p.lastCombat > 5;
  p.hp = Math.min(p.st.maxHp, p.hp + p.st.maxHp * (outCombat ? 0.04 : 0.003) * p.st.hpRegenMul * dt);
  p.en = Math.min(p.st.maxEn, p.en + p.st.enRegen * (outCombat ? 2.5 : 1) * dt);

  // ジャンプ（リープ）
  if (p.leap) {
    const L = p.leap;
    L.t += dt;
    const k = Math.min(1, L.t / L.dur);
    const step = L.dist * (k - L.k);
    L.k = k;
    tryMove(p, L.dx * step, L.dz * step);
    p.bb.hop = Math.sin(k * Math.PI) * 1.4;
    if (k >= 1) { p.leap = null; p.bb.hop = 0; }
  }

  // チャネル（雷・採取）
  if (p.channel) {
    const c = p.channel;
    c.t += dt;
    if (c.kind === 'beam') beamTick(p, c, dt);
    if (c.kind === 'gather') {
      if (input.moved || p.moveTo) { p.channel = null; G.ui.toast('採取を中断'); }
      else if (c.t >= c.dur) finishGather(p, c.node);
    }
    if (p.channel && c.t >= c.dur) { p.channel = null; if (c.onEnd) c.onEnd(); }
  }
  if (!p.channel && p.queue.length && canAct(p)) {
    const q = p.queue.shift(); castSlot(q.slot, true);
  }

  // 移動
  let mvx = 0, mvz = 0;
  if (canMove(p)) {
    if (input.dx || input.dz) {
      p.moveTo = null; p.target = null; p.gatherNode = null; p.interact = null;
      const l = Math.hypot(input.dx, input.dz);
      mvx = input.dx / l; mvz = input.dz / l;
    } else {
      let goal = p.moveTo;
      let stopAt = 0.25;
      if (p.target) {
        if (G.enemies.get(p.target.id) !== p.target) p.target = G.enemies.get(p.target.id) || null; // 敵リストが入れ替わったとき
        const e = p.target;
        if (!e || e.dead) p.target = null;
        else {
          const range = p.kit.basic.range + e.radius;
          if (Math.hypot(e.x - p.x, e.z - p.z) > range * 0.95) { goal = { x: e.x, z: e.z }; stopAt = range * 0.9; }
          else goal = null;
        }
      } else if (p.gatherNode) {
        const n = p.gatherNode;
        if (Math.hypot(n.x - p.x, n.z - p.z) > 2.4) { goal = n; stopAt = 2.0; }
        else { goal = null; startGather(p, n); p.gatherNode = null; }
      } else if (p.interact) {
        const it = p.interact;
        if (Math.hypot(it.x - p.x, it.z - p.z) > it.r * 0.8) { goal = it; stopAt = it.r * 0.6; }
        else { goal = null; G.ui.openInteract(it); p.interact = null; }
      }
      if (goal) {
        const dx = goal.x - p.x, dz = goal.z - p.z, d = Math.hypot(dx, dz);
        if (d > stopAt) { mvx = dx / d; mvz = dz / d; } else if (goal === p.moveTo) p.moveTo = null;
      }
    }
  }
  p.moving = !!(mvx || mvz);
  if (p.moving) {
    const sp = moveSpeedOf(p) * dt;
    const before = [p.x, p.z];
    tryMove(p, mvx * sp, mvz * sp);
    if (p.moveTo && Math.hypot(p.x - before[0], p.z - before[1]) < sp * 0.05) p.moveTo = null; // 引っかかったら止まる
    p.dirX = mvx; p.dirZ = mvz;
    if (Math.abs(mvx) > 0.2) p.bb.face = mvx > 0 ? 1 : -1;
  }

  // 通常攻撃
  if (p.target && canAct(p) && p.cds.basic <= 0) {
    const e = p.target;
    const d = Math.hypot(e.x - p.x, e.z - p.z);
    if (d <= p.kit.basic.range + e.radius) basicAttack(p, e);
  }

  placeUnit(p);
  animateBillboard(p.bb, dt, p.moving, G.t, moveSpeedOf(p) / 5.5);
  p.bb.ring.material.color.set(p.buffs.revive ? '#ffd36e' : '#6aa8ff');
  checkWarp(p);
}

function checkWarp(p) {
  const w = G.world;
  if (G.warping) return;
  for (const ex of w.exits) {
    const along = p.x * ex.dx + p.z * ex.dz;
    const across = p.x * ex.px + p.z * ex.pz;
    if (along > ex.warpAt && Math.abs(across) < ex.width) { G.ui.warp(ex.to, { via: 'exit', from: w.id }); return; }
  }
  for (const po of w.portals) {
    if (Math.hypot(po.x - p.x, po.z - p.z) < po.r) { G.ui.warp(po.to, { via: 'portal', from: w.id }); return; }
  }
}

// ---------------------------------------------------------------------
//  攻撃・スキル
// ---------------------------------------------------------------------
function aimDir(p, tx, tz) {
  let dx = tx - p.x, dz = tz - p.z;
  const d = Math.hypot(dx, dz);
  if (d < 0.01) { dx = p.dirX; dz = p.dirZ; return { dx, dz, d: 0 }; }
  return { dx: dx / d, dz: dz / d, d };
}

function basicAttack(p, e) {
  const b = p.kit.basic;
  p.cds.basic = p.st.atkInterval;
  p.bb.face = e.x >= p.x ? 1 : -1;
  p.bb.lunge = 1;
  const a = aimDir(p, e.x, e.z);
  p.dirX = a.dx; p.dirZ = a.dz;
  p.lastCombat = G.t;
  if (b.kind === 'shot') {
    spawnProjectile({ x: p.x, z: p.z, dx: a.dx, dz: a.dz, speed: b.speed || 22, range: b.range + 4, power: b.power, mine: true, homing: e, el: p.ch.elements, look: b.look, src: p });
    emitCast({ k: 'shot', x: p.x, z: p.z, dx: a.dx, dz: a.dz, sp: b.speed || 22, r: b.range + 4, look: b.look, el: p.ch.elements?.[0] });
  } else {
    hitEnemy(e, b.power, {});
    meleeFx(p.x, p.z, a.dx, a.dz, b.range, p.ch.elements?.[0]);
    emitCast({ k: 'melee', x: p.x, z: p.z, dx: a.dx, dz: a.dz, r: b.range, el: p.ch.elements?.[0] });
  }
}

export function slotInfo(slot) {
  const p = G.player; if (!p) return null;
  const sk = p.kit[slot];
  if (!sk) return null;
  const cdMax = sk.cd * (1 - p.st.cdr);
  let ready = p.cds[slot] <= 0 && p.en >= (sk.en || 0);
  let count = null;
  if (sk.item) { count = p.cs.kit[sk.item] || 0; if (!count) ready = false; }
  return { sk, cd: p.cds[slot], cdMax, ready, count };
}

export function castSlot(slot, free = false) {
  const p = G.player;
  if (!p || p.dead) return;
  const sk = p.kit[slot];
  if (!sk) { G.ui.toast('このキャラはそのスキルを持っていません'); return; }
  if (!free) {
    if (!canAct(p)) return;
    if (p.cds[slot] > 0) return;
    if (sk.item && !(p.cs.kit[sk.item] > 0)) { G.ui.toast(`「${KIT_ITEMS[sk.item]?.name || sk.item}」を持っていません`); return; }
    if (p.en < (sk.en || 0)) { G.ui.toast('エナジーが足りない'); return; }
    p.en -= sk.en || 0;
    p.cds[slot] = sk.cd * (1 - p.st.cdr);
    if (sk.item) p.cs.kit[sk.item] -= 1;
  }
  // 照準：マウス位置。タッチ時はターゲットか正面
  let tx = G.aim.x, tz = G.aim.z;
  if (G.touchMode) {
    const t = p.target || nearestEnemy(p.x, p.z, 22);
    if (t) { tx = t.x; tz = t.z; } else { tx = p.x + p.dirX * 5; tz = p.z + p.dirZ * 5; }
  }
  const a = aimDir(p, tx, tz);
  p.dirX = a.dx; p.dirZ = a.dz;
  if (Math.abs(a.dx) > 0.1) p.bb.face = a.dx > 0 ? 1 : -1;
  p.bb.lunge = 1;
  p.moveTo = null;
  G.ui.skillName(sk.name, p.ch.elements?.[0]);
  for (const act of sk.acts) runAct(p, act, a, tx, tz);
  // パッシブ「もう一回」
  const ps = p.kit.passive;
  if (!free && ps && ps.kind === 'recast' && ps.slot === slot && Math.random() < ps.chance) {
    p.queue.push({ slot });
    G.ui.skillName(ps.name + '！ もう一回！', p.ch.elements?.[1] || p.ch.elements?.[0]);
  }
}

function runAct(p, act, a, tx, tz) {
  const el = p.ch.elements;
  const e0 = el?.[0];
  switch (act.kind) {
    case 'shot':
      spawnProjectile({ x: p.x, z: p.z, dx: a.dx, dz: a.dz, speed: act.speed || 24, range: act.range, power: act.power, mine: true, el, look: act.look, src: p });
      emitCast({ k: 'shot', x: p.x, z: p.z, dx: a.dx, dz: a.dz, sp: act.speed || 24, r: act.range, look: act.look, el: e0 });
      break;
    case 'barrage': {
      const n = act.count, spr = (act.spread * Math.PI) / 180;
      const base = Math.atan2(a.dz, a.dx);
      for (let i = 0; i < n; i++) {
        const ang = base + (n === 1 ? 0 : -spr / 2 + (spr * i) / (n - 1)) + rand(-0.03, 0.03);
        const dx = Math.cos(ang), dz = Math.sin(ang);
        spawnProjectile({ x: p.x, z: p.z, dx, dz, speed: act.speed * rand(0.9, 1.1), range: act.range, power: act.power, mine: true, el, look: act.look, src: p, delay: i * 0.03 });
      }
      emitCast({ k: 'barrage', x: p.x, z: p.z, dx: a.dx, dz: a.dz, n, spr: act.spread, sp: act.speed, r: act.range, look: act.look, el: e0 });
      break;
    }
    case 'leap': {
      const dir = Math.sign(act.dist);
      p.leap = { dx: a.dx * dir, dz: a.dz * dir, dist: Math.abs(act.dist), dur: 0.38, t: 0, k: 0 };
      break;
    }
    case 'beam': {
      p.channel = { kind: 'beam', t: 0, dur: act.dur, act, dx: a.dx, dz: a.dz, nextTick: 0, fx: beamFx(p, a.dx, a.dz, act.range, act.width, act.dur) };
      if (act.selfRoot) p.buffs.root = { t: act.dur };
      emitCast({ k: 'beam', x: p.x, z: p.z, dx: a.dx, dz: a.dz, r: act.range, w: act.width, d: act.dur, el: e0 });
      break;
    }
    case 'cone': {
      const half = Math.atan((act.width / 2) / act.range) + 0.18;
      for (const e of G.enemies.values()) {
        if (e.dead) continue;
        const dx = e.x - p.x, dz = e.z - p.z, d = Math.hypot(dx, dz);
        if (d > act.range + e.radius) continue;
        const ang = Math.abs(angleDiff(Math.atan2(a.dz, a.dx), Math.atan2(dz, dx)));
        if (d < e.radius || ang < half) hitEnemy(e, act.power || 0, { stun: act.stun });
      }
      coneFx(p.x, p.z, a.dx, a.dz, act.range, half * 2, e0);
      emitCast({ k: 'cone', x: p.x, z: p.z, dx: a.dx, dz: a.dz, r: act.range, ang: half * 2, el: e0 });
      break;
    }
    case 'circle': {
      let cx = tx, cz = tz;
      const d = Math.hypot(cx - p.x, cz - p.z);
      if (d > act.range) { cx = p.x + a.dx * act.range; cz = p.z + a.dz * act.range; }
      for (const e of G.enemies.values()) {
        if (!e.dead && Math.hypot(e.x - cx, e.z - cz) < act.radius + e.radius) hitEnemy(e, act.power, { stun: act.stun });
      }
      burstFx(cx, cz, act.radius, e0);
      emitCast({ k: 'circle', x: cx, z: cz, r: act.radius, el: e0 });
      break;
    }
    case 'field': {
      const f = { x: p.x, z: p.z, r: act.radius, t: act.dur, buff: act.buff, owner: G.pid, used: false };
      addField(f);
      emitCast({ k: 'field', x: p.x, z: p.z, r: act.radius, d: act.dur, buff: act.buff });
      break;
    }
    case 'grant': {
      const cur = p.cs.kit[act.item] || 0;
      p.cs.kit[act.item] = Math.min(act.max || 1, cur + 1);
      G.ui.log(`専用武器「${KIT_ITEMS[act.item]?.name || act.item}」を手にいれた！（W）`, '#ffd36e');
      floater(p.x, p.y + 2.6, p.z, KIT_ITEMS[act.item]?.icon || '★', '#ffd36e', true);
      break;
    }
    default: break;
  }
}

function beamTick(p, c) {
  const act = c.act;
  if (c.t >= c.nextTick) {
    c.nextTick += act.tick;
    for (const e of G.enemies.values()) {
      if (e.dead) continue;
      const rx = e.x - p.x, rz = e.z - p.z;
      const along = rx * c.dx + rz * c.dz, across = Math.abs(rx * -c.dz + rz * c.dx);
      if (along > -0.5 && along < act.range + e.radius && across < act.width / 2 + e.radius) hitEnemy(e, act.power, {});
    }
  }
}

function nearestEnemy(x, z, maxD) {
  let best = null, bd = maxD;
  for (const e of G.enemies.values()) {
    if (e.dead) continue;
    const d = Math.hypot(e.x - x, e.z - z);
    if (d < bd) { bd = d; best = e; }
  }
  return best;
}
export { nearestEnemy };

export function elemMult(atkEls, defEls) {
  let m = 1;
  for (const a of atkEls || []) {
    if (!a) continue;
    for (const d of defEls || []) {
      if (a === d) m *= 0.85;
      else if (ELEMENT_CHART[a]?.[d]) m *= ELEMENT_CHART[a][d];
    }
    break; // 攻撃は第1属性だけ
  }
  return clamp(m, 0.5, 2.25);
}

// 自分の攻撃が敵に当たった
export function hitEnemy(e, power, fx) {
  const p = G.player;
  if (!p || e.dead) return;
  const els = p.ch.elements || [];
  const mult = elemMult(els, e.def.el);
  let dmg = Math.round(power * p.st.atkF * mult * (1 - e.defR) * rand(0.9, 1.1));
  if (power > 0) dmg = Math.max(1, dmg);
  const f = { ...fx };
  if (hasEl(els, '氷')) f.slow = 0.25;
  if (hasEl(els, '電') && Math.random() < 0.12) f.stun = Math.max(f.stun || 0, 0.6);
  if (hasEl(els, '火')) f.burn = Math.round(power * 0.1 * p.st.atkF);
  p.lastCombat = G.t;
  if (dmg > 0) floater(e.x, e.y + e.h, e.z, String(dmg), mult > 1.2 ? '#ffd36e' : mult < 0.95 ? '#c0c0d8' : '#ffffff', mult > 1.2);
  if (f.stun) floater(e.x, e.y + e.h + 0.6, e.z, 'スタン', '#ffd93b');
  e.bb.hurt = 1;
  hitSpark(e.x, e.y + e.h * 0.5, e.z, els[0]);
  // パッシブ「攻撃ヒット時に回復」
  const ps = p.kit.passive;
  if (ps && ps.kind === 'healOnHit' && G.t - p.lastHealHit >= (ps.icd || 0)) {
    p.lastHealHit = G.t;
    healPlayer(ps.amount, true);
  }
  if (hasEl(els, '草') && dmg > 0) healPlayer(Math.max(1, Math.round(dmg * 0.04)), false);
  if (G.net.authority) applyEnemyDamage(e, dmg, f, G.pid);
  else { e.hp = Math.max(1, e.hp - dmg); e.hpShowT = 4; G.net.toHost({ t: 'dmg', e: e.id, v: dmg, fx: f }); }
}

function healPlayer(v, show) {
  const p = G.player;
  const before = p.hp;
  p.hp = Math.min(p.st.maxHp, p.hp + v);
  if (show && p.hp > before) floater(p.x, p.y + p.bb.h + 0.3, p.z, '+' + Math.round(p.hp - before), '#7cf0a8');
}

// 敵の攻撃が自分に当たった
export function damagePlayer(power, els, src) {
  const p = G.player;
  if (!p || p.dead || G.warping) return;
  const mult = elemMult(els, p.ch.elements);
  const dmg = Math.max(1, Math.round(power * mult * (1 - p.st.defR) * rand(0.9, 1.1)));
  p.hp -= dmg;
  p.lastCombat = G.t;
  p.bb.hurt = 1;
  floater(p.x, p.y + p.bb.h, p.z, '-' + dmg, '#ff6b81', dmg > p.st.maxHp * 0.15);
  if (p.channel?.kind === 'gather') { p.channel = null; G.ui.toast('採取を中断'); }
  if (els?.includes('氷') && src !== 'self') p.buffs.slow = { t: 1.2, mul: 0.25 };
  if (p.hp <= 0) playerDown();
}

function playerDown() {
  const p = G.player;
  if (p.buffs.revive) {
    const frac = p.buffs.revive.p;
    p.buffs.revive = null;
    p.hp = Math.round(p.st.maxHp * frac);
    floater(p.x, p.y + p.bb.h + 0.5, p.z, '復活予約！', '#ffd36e', true);
    burstFx(p.x, p.z, 3, '光');
    G.ui.log('復活予約で立ち上がった！', '#ffd36e');
    return;
  }
  p.hp = 0; p.dead = true; p.target = null; p.moveTo = null; p.channel = null;
  p.bb.mat.opacity = 0.45;
  const zone = G.world.def.zone;
  let lost = '';
  if (zone === 'red') {
    const bag = G.save.bag;
    const parts = [];
    for (const k of Object.keys(bag)) {
      if (k.startsWith('potion')) continue;
      const n = Math.floor(bag[k] / 2);
      if (n > 0) { bag[k] -= n; parts.push(`${ITEMS[k].icon}${n}`); }
    }
    if (parts.length) lost = '赤ゾーンで倒れたので、バッグの素材を半分落とした… ' + parts.join(' ');
  }
  G.ui.showDeath(lost);
  if (lost) G.ui.log(lost, '#ff6b81');
}

export function revivePlayer() {
  const p = G.player;
  p.dead = false; p.hp = p.st.maxHp; p.en = p.st.maxEn; p.bb.mat.opacity = 1; p.buffs = {};
  const town = TOWNS[G.world.def.country] || START_MAP;
  G.ui.warp(town, { via: 'respawn', from: G.world.id });
}

export function usePotion() {
  const p = G.player; if (!p || p.dead) return;
  if (p.cds.potion > 0) return;
  const bag = G.save.bag;
  const id = (bag.potion2 > 0 && p.hp / p.st.maxHp < 0.45) ? 'potion2' : bag.potion > 0 ? 'potion' : bag.potion2 > 0 ? 'potion2' : null;
  if (!id) { G.ui.toast('回復薬がない（工房で作れます）'); return; }
  bag[id]--;
  p.cds.potion = 12;
  healPlayer(Math.round(p.st.maxHp * ITEMS[id].use.heal), true);
  burstFx(p.x, p.z, 1.5, '草');
}

// ---------------------------------------------------------------------
//  フィールド（なにするのです！？）
// ---------------------------------------------------------------------
export function addField(f) {
  const g = new THREE.Group();
  const y = G.world.heightAt(f.x, f.z);
  g.position.set(f.x, y + 0.1, f.z);
  const disc = new THREE.Mesh(new THREE.CircleGeometry(f.r, 40), new THREE.MeshBasicMaterial({ color: '#ffd9ec', transparent: true, opacity: 0.28, depthWrite: false, depthTest: false }));
  disc.rotation.x = -Math.PI / 2; disc.renderOrder = -2;
  const ring = new THREE.Mesh(new THREE.RingGeometry(f.r - 0.25, f.r, 48), new THREE.MeshBasicMaterial({ color: '#ffd36e', transparent: true, opacity: 0.9, depthWrite: false, depthTest: false }));
  ring.rotation.x = -Math.PI / 2; ring.renderOrder = -2;
  g.add(disc, ring);
  const sparks = [];
  for (let i = 0; i < 14; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: starTexture(), color: i % 2 ? '#ffd36e' : '#ff9cc8', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    s.scale.setScalar(0.5); g.add(s); sparks.push({ s, a: Math.random() * 6.28, r: Math.random() * f.r, h: Math.random() * 3 });
  }
  G.scene.add(g);
  f.obj = g; f.sparks = sparks; f.max = f.t;
  G.fields.push(f);
}
function updateFields(dt) {
  const p = G.player;
  for (let i = G.fields.length - 1; i >= 0; i--) {
    const f = G.fields[i];
    f.t -= dt;
    for (const s of f.sparks) { s.h = (s.h + dt * 1.3) % 3; s.a += dt * 0.6; s.s.position.set(Math.cos(s.a) * s.r, s.h, Math.sin(s.a) * s.r); s.s.material.opacity = 1 - s.h / 3; }
    f.obj.children[1].rotation.z += dt;
    if (p && !p.dead && Math.hypot(p.x - f.x, p.z - f.z) < f.r) {
      p.buffs.speed = { t: 0.4, mul: f.buff.speed || 1 };
      // 復活予約：時間切れなし・1つまで（重ねられない）。1つのフィールドからは1回だけもらえる
      if (f.buff.revive && !p.buffs.revive && !f.granted) {
        f.granted = true;
        p.buffs.revive = { t: Infinity, p: f.buff.revive };
        floater(p.x, p.y + p.bb.h + 0.4, p.z, `復活予約 ${Math.round(f.buff.revive * 100)}%`, '#ffd36e');
      }
    }
    if (f.t <= 0) { G.scene.remove(f.obj); disposeObj(f.obj); G.fields.splice(i, 1); }
  }
}

// ---------------------------------------------------------------------
//  弾
// ---------------------------------------------------------------------
// 弾の絵（属性の色で塗って、ふちを線画にする）
function bulletTexture(kind, color) {
  return canvasTexture('bullet:' + kind + color, 96, 96, (g) => {
    g.translate(48, 48);
    const gl = g.createRadialGradient(0, 0, 0, 0, 0, 46);
    gl.addColorStop(0, color + 'aa'); gl.addColorStop(1, color + '00');
    g.fillStyle = gl; g.beginPath(); g.arc(0, 0, 46, 0, Math.PI * 2); g.fill();
    g.beginPath();
    if (kind === 'star') {
      for (let i = 0; i < 10; i++) { const r = i % 2 ? 11 : 27, a = -Math.PI / 2 + i * Math.PI / 5; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
      g.closePath();
    } else g.arc(0, 0, 19, 0, Math.PI * 2);
    const f = g.createRadialGradient(-6, -8, 2, 0, 0, 28);
    f.addColorStop(0, '#ffffff'); f.addColorStop(0.45, color); f.addColorStop(1, color);
    g.fillStyle = f; g.fill();
    g.lineWidth = 3.5; g.strokeStyle = '#4a3f7a'; g.stroke();
  });
}

export function spawnProjectile(o) {
  const el = Array.isArray(o.el) ? o.el[0] : o.el;
  const enemy = o.team === 'enemy';
  const color = enemy ? '#ff6b8a' : (ELEMENTS[el]?.color || '#ffffff');
  const mat = new THREE.SpriteMaterial({ map: bulletTexture(o.look === 'star' ? 'star' : 'orb', color), transparent: true, depthWrite: false });
  const s = new THREE.Sprite(mat);
  const size = o.size || (o.look === 'star' ? 1.1 : 0.9);
  s.scale.setScalar(size);
  const g = new THREE.Group(); g.add(s);
  const y0 = (G.world.heightAt(o.x, o.z) || 0) + 1.1;
  g.position.set(o.x, y0, o.z);
  g.visible = !(o.delay > 0);
  G.scene.add(g);
  G.projectiles.push({ ...o, obj: g, sprite: s, traveled: 0, y: y0, delay: o.delay || 0 });
}
function updateProjectiles(dt) {
  const p = G.player;
  for (let i = G.projectiles.length - 1; i >= 0; i--) {
    const pr = G.projectiles[i];
    if (pr.delay > 0) { pr.delay -= dt; if (pr.delay <= 0) pr.obj.visible = true; else continue; }
    if (pr.homing && !pr.homing.dead && G.enemies.has(pr.homing.id)) {
      const dx = pr.homing.x - pr.x, dz = pr.homing.z - pr.z, d = Math.hypot(dx, dz) || 1;
      pr.dx = lerp(pr.dx, dx / d, Math.min(1, dt * 10)); pr.dz = lerp(pr.dz, dz / d, Math.min(1, dt * 10));
      const l = Math.hypot(pr.dx, pr.dz) || 1; pr.dx /= l; pr.dz /= l;
    }
    const step = pr.speed * dt;
    pr.x += pr.dx * step; pr.z += pr.dz * step; pr.traveled += step;
    const gy = G.world.heightAt(pr.x, pr.z) + 1.1;
    pr.y = lerp(pr.y, gy, Math.min(1, dt * 8));
    pr.obj.position.set(pr.x, pr.y, pr.z);
    pr.sprite.material.rotation += dt * 8;
    let dead = pr.traveled > pr.range;
    if (!dead && pr.mine) {
      for (const e of G.enemies.values()) {
        if (e.dead) continue;
        if (Math.hypot(e.x - pr.x, e.z - pr.z) < e.radius + 0.35) { hitEnemy(e, pr.power, pr.fx || {}); dead = true; break; }
      }
    }
    if (!dead && pr.team === 'enemy' && p && !p.dead) {
      if (Math.hypot(p.x - pr.x, p.z - pr.z) < 0.75) { damagePlayer(pr.power, pr.el); hitSpark(p.x, p.y + 1, p.z, pr.el?.[0]); dead = true; }
    }
    if (dead) { G.scene.remove(pr.obj); pr.obj.children.forEach((c) => c.material.dispose()); G.projectiles.splice(i, 1); }
  }
}

// ---------------------------------------------------------------------
//  見た目の演出
// ---------------------------------------------------------------------
function disposeObj(o) {
  o.traverse((c) => { if (c.geometry && c.geometry !== shadowGeo) c.geometry.dispose(); if (c.material) c.material.dispose(); });
}
function addEffect(obj, life, update) {
  G.scene.add(obj);
  G.effects.push({ obj, life, max: life, update });
}
function updateEffects(dt) {
  for (let i = G.effects.length - 1; i >= 0; i--) {
    const f = G.effects[i];
    f.life -= dt;
    if (f.update) f.update(f, dt, 1 - f.life / f.max);
    if (f.life <= 0) { G.scene.remove(f.obj); disposeObj(f.obj); G.effects.splice(i, 1); }
  }
}
export function hitSpark(x, y, z, el) {
  const color = ELEMENTS[el]?.color || '#ffffff';
  const g = new THREE.Group(); g.position.set(x, y, z);
  const parts = [];
  for (let i = 0; i < 6; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: bulletTexture('star', color), transparent: true, depthWrite: false }));
    s.scale.setScalar(0.6); g.add(s);
    parts.push({ s, vx: rand(-3, 3), vy: rand(1, 4), vz: rand(-3, 3) });
  }
  addEffect(g, 0.4, (f, dt, k) => { for (const q of parts) { q.s.position.x += q.vx * dt; q.s.position.y += q.vy * dt; q.s.position.z += q.vz * dt; q.s.material.opacity = 1 - k; } });
}
export function burstFx(x, z, r, el) {
  const color = ELEMENTS[el]?.color || '#ffffff';
  const y = G.world.heightAt(x, z) + 0.15;
  const m = new THREE.Mesh(new THREE.RingGeometry(0.6, 1, 40), new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending }));
  m.rotation.x = -Math.PI / 2; m.position.set(x, y, z); m.renderOrder = -1;
  addEffect(m, 0.45, (f, dt, k) => { m.scale.setScalar(r * (0.3 + k * 0.9)); m.material.opacity = 1 - k; });
}
export function meleeFx(x, z, dx, dz, r, el) {
  coneFx(x, z, dx, dz, r, 1.6, el, 0.22);
}
export function coneFx(x, z, dx, dz, r, ang, el, life = 0.35) {
  const color = ELEMENTS[el]?.color || '#ffffff';
  const g = new THREE.Group(); g.position.set(x, G.world.heightAt(x, z) + 0.2, z); g.rotation.y = -Math.atan2(dz, dx);
  const m = new THREE.Mesh(new THREE.CircleGeometry(r, 24, -ang / 2, ang), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.7, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
  m.rotation.x = -Math.PI / 2; m.renderOrder = -1; g.add(m);
  addEffect(g, life, (f, dt, k) => { m.material.opacity = 0.7 * (1 - k); m.scale.setScalar(0.6 + k * 0.5); });
}
const boltTex = [0, 1, 2, 3].map((v) => canvasTexture('bolt' + v, 256, 64, (g, w, h) => {
  for (const [lw, c] of [[10, 'rgba(255,220,80,0.5)'], [4, '#fffbe0']]) {
    g.strokeStyle = c; g.lineWidth = lw; g.beginPath();
    let y = h / 2; g.moveTo(0, y);
    for (let x = 0; x <= w; x += 16) { y = h / 2 + (Math.sin(x * 0.7 + v * 3) * 0.5 + (((x * 7 + v * 13) % 11) / 11 - 0.5)) * h * 0.7; g.lineTo(x, y); }
    g.stroke();
  }
}));
export function beamFx(src, dx, dz, len, width, dur, remote) {
  const g = new THREE.Group();
  const m = new THREE.Mesh(new THREE.PlaneGeometry(len, width * 1.4), new THREE.MeshBasicMaterial({ map: boltTex[0], transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  m.geometry.translate(len / 2, 0, 0);
  m.rotation.x = -Math.PI / 2;
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(len, width), new THREE.MeshBasicMaterial({ color: '#ffd93b', transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, side: THREE.DoubleSide }));
  glow.geometry.translate(len / 2, 0, 0); glow.rotation.x = -Math.PI / 2; glow.renderOrder = -1;
  g.add(glow, m);
  g.rotation.y = -Math.atan2(dz, dx);
  let k2 = 0;
  addEffect(g, dur, (f) => {
    const s = remote ? src : G.player;
    if (s) { const y = G.world.heightAt(s.x, s.z); g.position.set(s.x, y + 0.9, s.z); }
    k2++; if (k2 % 3 === 0) m.material.map = boltTex[(k2 / 3) % 4 | 0];
    m.material.opacity = 0.7 + Math.random() * 0.3;
  });
  return g;
}
export function floater(x, y, z, text, color = '#fff', big = false) {
  G.floaters.push({ x, y, z, text, color, big, t: 0 });
}

// ---------------------------------------------------------------------
//  敵
// ---------------------------------------------------------------------
export function enemyStats(type, lv) {
  const d = ENEMIES[type];
  const defV = 5 + 2 * lv;
  return {
    maxHp: Math.round(60 * d.hp * (1 + 0.25 * (lv - 1))),
    power: (12 + 4 * lv) * d.atk,
    defR: defV / (defV + 100),
    exp: Math.round((8 + 4 * lv) * d.exp),
  };
}

export function createEnemy(sp) {
  const def = ENEMIES[sp.type];
  const st = enemyStats(sp.type, sp.lv);
  const tex = enemyTexture(sp.type, def);
  const bb = makeBillboard(tex, def.size * 1.6, 1, null);
  const e = {
    id: sp.id, type: sp.type, def, lv: sp.lv, boss: !!def.boss,
    x: sp.x, z: sp.z, y: 0, sx: sp.x, sz: sp.z, tx: sp.x, tz: sp.z,
    hp: st.maxHp, maxHp: st.maxHp, power: st.power, defR: st.defR, exp: st.exp,
    radius: def.size * 0.55, h: def.size * 1.6,
    state: 'idle', target: null, atkCd: rand(0.5, 1.5), wanderT: rand(1, 4), wx: sp.x, wz: sp.z,
    respawn: sp.respawn || 25, respawnT: 0, dead: false, slowT: 0, stunT: 0, contrib: new Set(),
    hpShowT: 0, bb, phase: 0, summoned: sp.summoned || false, burnT: 0, burn: 0,
  };
  G.scene.add(bb.root);
  e.y = G.world.heightAt(e.x, e.z);
  bb.root.position.set(e.x, e.y, e.z);
  G.enemies.set(e.id, e);
  return e;
}

export function clearEnemies() {
  for (const e of G.enemies.values()) { G.scene.remove(e.bb.root); e.bb.mat.dispose(); }
  G.enemies.clear();
}

function playersForAI() {
  const list = [];
  const p = G.player;
  if (p && !p.dead && !G.warping) list.push({ pid: G.pid, x: p.x, z: p.z });
  for (const r of G.remotes.values()) if (!r.dead) list.push({ pid: r.pid, x: r.x, z: r.z });
  return list;
}

// ホスト（またはソロ）だけが敵を動かす
function simulateEnemies(dt) {
  const players = playersForAI();
  for (const e of G.enemies.values()) {
    if (e.dead) {
      e.respawnT -= dt;
      if (e.respawnT <= 0 && !e.summoned) respawnEnemy(e);
      continue;
    }
    if (e.burnT > 0) { e.burnT -= dt; e.burnAcc = (e.burnAcc || 0) + dt; if (e.burnAcc >= 1) { e.burnAcc = 0; applyEnemyDamage(e, e.burn, {}, null); if (e.dead) continue; } }
    e.slowT = Math.max(0, e.slowT - dt);
    if (e.stunT > 0) { e.stunT -= dt; continue; }
    e.atkCd -= dt;
    const leash = e.boss ? 45 : 32;
    let tgt = e.target ? players.find((q) => q.pid === e.target) : null;
    if (e.state === 'return') {
      if (moveEnemyToward(e, e.sx, e.sz, dt, 1.6) < 1) { e.state = 'idle'; e.hp = e.maxHp; e.contrib.clear(); }
      continue;
    }
    if (!tgt) {
      e.target = null;
      // 近くのプレイヤーを見つける
      let best = null, bd = e.def.aggro;
      for (const q of players) { const d = Math.hypot(q.x - e.x, q.z - e.z); if (d < bd) { bd = d; best = q; } }
      if (best) { e.target = best.pid; tgt = best; e.state = 'chase'; }
    }
    if (!tgt) {
      if (e.state === 'chase') { e.state = 'return'; continue; }
      // うろうろ
      e.wanderT -= dt;
      if (e.wanderT <= 0) { e.wanderT = rand(3, 7); const a = rand(0, 6.28), r = rand(0, 6); e.wx = e.sx + Math.cos(a) * r; e.wz = e.sz + Math.sin(a) * r; }
      moveEnemyToward(e, e.wx, e.wz, dt, 0.35);
      continue;
    }
    if (Math.hypot(e.x - e.sx, e.z - e.sz) > leash) { e.state = 'return'; e.target = null; continue; }
    const d = Math.hypot(tgt.x - e.x, tgt.z - e.z);
    const range = e.def.range;
    if (e.windup) continue;
    if (d > range * 0.9) moveEnemyToward(e, tgt.x, tgt.z, dt, 1);
    if (d <= range && e.atkCd <= 0) enemyAttack(e, tgt);
  }
}

function moveEnemyToward(e, x, z, dt, mul) {
  const dx = x - e.x, dz = z - e.z, d = Math.hypot(dx, dz);
  if (d < 0.2) return d;
  const sp = e.def.spd * mul * (e.slowT > 0 ? 0.75 : 1) * dt;
  tryMove(e, dx / d * Math.min(sp, d), dz / d * Math.min(sp, d), e.radius * 0.8);
  e.moving = true;
  if (Math.abs(dx) > 0.1) e.bb.face = dx > 0 ? -1 : 1;
  return d;
}

function enemyAttack(e, tgt) {
  const dx = tgt.x - e.x, dz = tgt.z - e.z, d = Math.hypot(dx, dz) || 1;
  const nx = dx / d, nz = dz / d;
  const el = e.def.el;
  const pw = e.power;
  let ev;
  switch (e.def.ai) {
    case 'melee': ev = { k: 'cone', x: e.x, z: e.z, dx: nx, dz: nz, r: e.def.range + 0.8, ang: 1.4, dl: 0.6, pw }; e.atkCd = rand(1.5, 2.2); break;
    case 'shot': ev = { k: 'shot', x: e.x, z: e.z, dx: nx, dz: nz, sp: 13, r: e.def.range + 5, pw, dl: 0.3 }; e.atkCd = rand(1.8, 2.6); break;
    case 'lob': ev = { k: 'circle', x: tgt.x, z: tgt.z, r: e.def.range > 4 ? 2.6 : 3.2, dl: 1.0, pw: pw * 1.2 }; if (e.def.range <= 4) { ev.x = e.x; ev.z = e.z; } e.atkCd = rand(2.2, 3); break;
    case 'line': ev = { k: 'rect', x: e.x, z: e.z, dx: nx, dz: nz, len: e.def.range + 2, w: 1.8, dl: 0.8, pw: pw * 1.2 }; e.atkCd = rand(2.2, 3); break;
    case 'boss': ev = bossAttack(e, tgt, nx, nz); break;
    default: return;
  }
  if (!ev) return;
  ev.e = e.id; ev.el = el;
  e.windup = (ev.dl || 0.3) * 0.8;
  e.bb.lunge = 1;
  G.net.broadcast({ t: 'eatk', ...ev });
  spawnEnemyAttack(ev);
}

function bossAttack(e, tgt, nx, nz) {
  const pw = e.power;
  const enraged = e.hp < e.maxHp * 0.4;
  e.phase = (e.phase + 1) % 5;
  e.atkCd = enraged ? 1.5 : 2.2;
  const d = Math.hypot(tgt.x - e.x, tgt.z - e.z);
  if (d < 4 && e.phase % 2 === 0) return { k: 'circle', x: e.x, z: e.z, r: 5.5, dl: 1.1, pw: pw * 1.4 };
  switch (e.phase) {
    case 0: return { k: 'fan', x: e.x, z: e.z, dx: nx, dz: nz, n: enraged ? 9 : 7, spr: 70, sp: 12, r: 18, pw, dl: 0.5 };
    case 1: {
      // 全員の足元に範囲攻撃
      const ps = playersForAI().filter((q) => Math.hypot(q.x - e.x, q.z - e.z) < 30).map((q) => [q.x, q.z]);
      return { k: 'multi', pts: ps, r: 3.4, dl: 1.3, pw: pw * 1.3 };
    }
    case 2: return { k: 'rect', x: e.x, z: e.z, dx: nx, dz: nz, len: 16, w: 3, dl: 1.0, pw: pw * 1.5 };
    case 3: {
      // 手下を呼ぶ
      let n = 0;
      for (const o of G.enemies.values()) if (o.summoned && !o.dead) n++;
      if (n < 4 && e.def.summon) {
        for (let i = 0; i < 2; i++) {
          const a = rand(0, 6.28);
          const sp = { id: e.id + ':s' + Math.random().toString(36).slice(2, 6), type: e.def.summon, x: e.x + Math.cos(a) * 4, z: e.z + Math.sin(a) * 4, lv: Math.max(1, e.lv - 2), summoned: true };
          const m = createEnemy(sp);
          m.state = 'chase'; m.target = tgt.pid;
          G.net.broadcast({ t: 'spawn', e: enemySnapshotFull(m) });
        }
        G.ui.log(`${e.def.name}が仲間を呼んだ！`, '#ff9cc8');
      }
      return { k: 'circle', x: e.x, z: e.z, r: 5.5, dl: 1.1, pw: pw * 1.2 };
    }
    default: return { k: 'cone', x: e.x, z: e.z, dx: nx, dz: nz, r: 7, ang: 1.8, dl: 0.9, pw: pw * 1.3 };
  }
}

// 予兆（赤い範囲）を出して、時間がきたら自分に当たったか判定
export function spawnEnemyAttack(ev) {
  const e = G.enemies.get(ev.e);
  if (e) { e.bb.lunge = 1; if (ev.dx !== undefined && Math.abs(ev.dx) > 0.1) e.bb.face = ev.dx > 0 ? -1 : 1; }
  if (ev.k === 'shot' || ev.k === 'fan') {
    const fire = () => {
      const n = ev.k === 'fan' ? ev.n : 1;
      const base = Math.atan2(ev.dz, ev.dx), spr = ((ev.spr || 0) * Math.PI) / 180;
      const src = G.enemies.get(ev.e) || ev;
      for (let i = 0; i < n; i++) {
        const a = base + (n === 1 ? 0 : -spr / 2 + (spr * i) / (n - 1));
        spawnProjectile({ x: src.x, z: src.z, dx: Math.cos(a), dz: Math.sin(a), speed: ev.sp, range: ev.r, power: ev.pw, team: 'enemy', el: ev.el, size: ev.k === 'fan' ? 1.2 : 0.9 });
      }
      if (e) e.windup = 0;
    };
    G.telegraphs.push({ t: ev.dl, fire, obj: null });
    return;
  }
  const shapes = ev.k === 'multi' ? ev.pts.map(([x, z]) => ({ k: 'circle', x, z, r: ev.r })) : [ev];
  for (const sh of shapes) {
    const obj = telegraphMesh(sh);
    G.scene.add(obj);
    G.telegraphs.push({
      t: ev.dl, max: ev.dl, obj, sh,
      fire: () => {
        if (e) e.windup = 0;
        const p = G.player;
        if (p && !p.dead && inShape(sh, p.x, p.z, 0.4)) damagePlayer(ev.pw, ev.el);
        burstFx(sh.x, sh.z, sh.r || 2, ev.el?.[0]);
      },
    });
  }
}

function inShape(sh, x, z, pad) {
  const rx = x - sh.x, rz = z - sh.z;
  if (sh.k === 'circle') return Math.hypot(rx, rz) < sh.r + pad;
  if (sh.k === 'cone') {
    const d = Math.hypot(rx, rz);
    if (d > sh.r + pad) return false;
    if (d < 0.8) return true;
    return Math.abs(angleDiff(Math.atan2(sh.dz, sh.dx), Math.atan2(rz, rx))) < sh.ang / 2 + 0.1;
  }
  if (sh.k === 'rect') {
    const along = rx * sh.dx + rz * sh.dz, across = Math.abs(rx * -sh.dz + rz * sh.dx);
    return along > -0.5 && along < sh.len + pad && across < sh.w / 2 + pad;
  }
  return false;
}

function telegraphMesh(sh) {
  const g = new THREE.Group();
  g.position.set(sh.x, G.world.heightAt(sh.x, sh.z) + 0.12, sh.z);
  let geo;
  if (sh.k === 'circle') geo = new THREE.CircleGeometry(sh.r, 40);
  else if (sh.k === 'cone') geo = new THREE.CircleGeometry(sh.r, 24, -sh.ang / 2, sh.ang);
  else { geo = new THREE.PlaneGeometry(sh.len, sh.w); geo.translate(sh.len / 2, 0, 0); }
  const base = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: '#ff5d73', transparent: true, opacity: 0.22, depthWrite: false, depthTest: false, side: THREE.DoubleSide }));
  const fill = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: '#ff5d73', transparent: true, opacity: 0.35, depthWrite: false, depthTest: false, side: THREE.DoubleSide }));
  for (const m of [base, fill]) { m.rotation.x = -Math.PI / 2; m.renderOrder = -1; }
  fill.scale.setScalar(0.01);
  g.add(base, fill);
  if (sh.k !== 'circle') g.rotation.y = -Math.atan2(sh.dz, sh.dx);
  g.userData.fill = fill;
  return g;
}
function updateTelegraphs(dt) {
  for (let i = G.telegraphs.length - 1; i >= 0; i--) {
    const tg = G.telegraphs[i];
    tg.t -= dt;
    if (tg.obj) {
      const k = clamp(1 - tg.t / tg.max, 0, 1);
      const f = tg.obj.userData.fill;
      if (tg.sh.k === 'rect') f.scale.set(k, 1, 1); else f.scale.setScalar(Math.max(0.01, k));
    }
    if (tg.t <= 0) {
      tg.fire();
      if (tg.obj) { G.scene.remove(tg.obj); disposeObj(tg.obj); }
      G.telegraphs.splice(i, 1);
    }
  }
}

// ホスト側：敵にダメージを入れる
export function applyEnemyDamage(e, v, fx, pid) {
  if (!e || e.dead) return;
  e.hp -= v;
  e.hpShowT = 5;
  if (pid) e.contrib.add(pid);
  if (fx?.slow) e.slowT = 1.5;
  if (fx?.stun) e.stunT = Math.max(e.stunT, e.boss ? fx.stun * 0.5 : fx.stun);
  if (fx?.burn) { e.burnT = 3; e.burn = fx.burn; }
  if (!e.target && pid) { e.target = pid; e.state = 'chase'; }
  if (e.hp <= 0) {
    e.hp = 0;
    const ev = { t: 'kill', e: e.id, by: [...e.contrib], type: e.type, lv: e.lv, x: e.x, z: e.z };
    G.net.broadcast(ev);
    onEnemyKilled(ev);
  }
}

function respawnEnemy(e) {
  e.dead = false; e.hp = e.maxHp; e.x = e.sx; e.z = e.sz; e.state = 'idle'; e.target = null; e.contrib.clear();
  e.bb.root.visible = true; e.bb.mat.opacity = 1; e.stunT = 0; e.slowT = 0; e.windup = 0;
  G.net.broadcast({ t: 'spawn', e: enemySnapshotFull(e) });
}

export function onEnemyKilled(ev) {
  const e = G.enemies.get(ev.e);
  if (e) {
    e.dead = true; e.hp = 0; e.respawnT = e.respawn; e.target = null;
    e.dieT = 0.6;
    burstFx(e.x, e.z, e.radius * 3, e.def.el[0]);
    if (G.player?.target === e) G.player.target = null;
  }
  if (!ev.by.includes(G.pid)) return;
  // 報酬（倒すのに関わった人それぞれがもらう）
  const p = G.player;
  const st = enemyStats(ev.type, ev.lv);
  const def = ENEMIES[ev.type];
  let exp = st.exp;
  if (p.cs.lv - ev.lv > 5) exp = Math.round(exp * 0.3);
  const near = [...G.remotes.values()].some((r) => Math.hypot(r.x - p.x, r.z - p.z) < 22);
  if (near) exp = Math.round(exp * (1 + p.st.partyExp));
  gainExp(exp);
  const silver = Math.round(ev.lv * rand(2, 5) * (def.boss ? 12 : 1));
  G.save.silver += silver;
  const got = [];
  for (const [item, ch] of Object.entries(def.drops || {})) {
    if (Math.random() < ch) { const n = def.boss ? 1 + Math.floor(Math.random() * 2) : 1; addItem(item, n); got.push(`${ITEMS[item].icon}${ITEMS[item].name}×${n}`); }
  }
  if (Math.random() < 0.06 && !def.boss) { addItem('potion', 1); got.push('🧪回復薬'); }
  if (hasEl(p.ch.elements, '闇')) healPlayer(Math.round(p.st.maxHp * 0.05), true);
  floater(ev.x, (G.world.heightAt(ev.x, ev.z)) + 2.5, ev.z, `+${exp}EXP`, '#c9b6ff');
  G.ui.log(`${def.name} Lv${ev.lv} をたおした　+${exp}EXP +${silver}シルバー ${got.join(' ')}`, def.boss ? '#ffd36e' : '#ffffff');
  if (def.boss) G.ui.banner(`${def.name} 撃破！`, '絆の結晶を手にいれた');
}

export function gainExp(v) {
  const p = G.player, cs = p.cs;
  if (cs.lv >= MAX_LV) return;
  cs.exp += v;
  let up = false;
  while (cs.lv < MAX_LV && cs.exp >= expNeed(cs.lv)) { cs.exp -= expNeed(cs.lv); cs.lv++; up = true; }
  if (up) {
    const frac = p.hp / p.st.maxHp;
    p.st = calcStats(p.ch, cs);
    p.hp = Math.max(p.hp, Math.round(p.st.maxHp * frac));
    p.hp = p.st.maxHp; p.en = p.st.maxEn;
    floater(p.x, p.y + p.bb.h + 0.8, p.z, `LEVEL UP! Lv${cs.lv}`, '#ffd36e', true);
    burstFx(p.x, p.z, 4, '光');
    G.ui.log(`${p.ch.short} が Lv${cs.lv} になった！`, '#ffd36e');
    writeSave();
  }
}

// ---------------------------------------------------------------------
//  素材・採取
// ---------------------------------------------------------------------
export function addItem(id, n = 1, where = 'bag') {
  const b = G.save[where];
  b[id] = (b[id] || 0) + n;
  if (b[id] <= 0) delete b[id];
}
export function countItem(id, inTown) {
  return (G.save.bag[id] || 0) + (inTown ? (G.save.bank[id] || 0) : 0);
}
// 素材を使う（町ならバッグ→倉庫の順で消費）
export function spendItems(cost, inTown) {
  for (const [k, v] of Object.entries(cost)) if (countItem(k, inTown) < v) return false;
  for (const [k, v] of Object.entries(cost)) {
    let left = v;
    const fromBag = Math.min(left, G.save.bag[k] || 0);
    addItem(k, -fromBag, 'bag'); left -= fromBag;
    if (left > 0) addItem(k, -left, 'bank');
  }
  return true;
}

function startGather(p, n) {
  if (n.charges <= 0) { G.ui.toast('もう採れない（しばらくすると戻る）'); return; }
  if (p.cs.lv < n.def.lv) { G.ui.toast(`${n.def.name}は Lv${n.def.lv} 以上で採取できます`); return; }
  p.channel = { kind: 'gather', t: 0, dur: 1.8, node: n };
  p.bb.face = n.x >= p.x ? 1 : -1;
}
function finishGather(p, n) {
  p.channel = null;
  if (n.charges <= 0) return;
  let amt = 1;
  if (Math.random() < p.st.gatherBonus) amt++;
  if (Math.random() < 0.2) amt++;
  addItem(n.def.item, amt);
  const it = ITEMS[n.def.item];
  floater(n.x, G.world.heightAt(n.x, n.z) + 2, n.z, `${it.icon}+${amt}`, '#ffffff', true);
  G.ui.log(`${it.icon}${it.name} を ${amt}個 採取した`, '#bff3df');
  if (G.net.authority) applyGather(n.id);
  else { n.charges--; G.net.toHost({ t: 'gather', n: n.id }); }
  // まだ残っていたら続けて採取
  if (n.charges > 0) p.gatherNode = n;
}
export function applyGather(id) {
  const n = G.world.nodes[id];
  if (!n || n.charges <= 0) return;
  n.charges--;
  if (n.charges <= 0) n.respawnAt = G.t + 50;
  G.net.broadcast({ t: 'node', n: id, c: n.charges });
}
function updateNodes() {
  if (!G.net.authority) return;
  for (const n of G.world.nodes) {
    if (n.charges <= 0 && n.respawnAt && G.t > n.respawnAt) { n.charges = n.max; n.respawnAt = 0; G.net.broadcast({ t: 'node', n: n.id, c: n.charges }); }
  }
}

// ---------------------------------------------------------------------
//  他のプレイヤー
// ---------------------------------------------------------------------
export function upsertRemote(s) {
  if (s.pid === G.pid) return;
  let r = G.remotes.get(s.pid);
  const ch = charById(s.c) || CHARACTERS[0];
  if (!r || r.c !== s.c) {
    if (r) G.scene.remove(r.bb.root);
    const tx = G.charTex.get(ch.id);
    const bb = makeBillboard(tx.tex, ch.height || 2.6, tx.aspect, '#5fd38a');
    G.scene.add(bb.root);
    r = { pid: s.pid, c: s.c, ch, bb, x: s.x, z: s.z, tx: s.x, tz: s.z, name: s.n || '???', lv: s.lv, hp: s.hp, mhp: s.mhp, dead: false, seen: G.t };
    G.remotes.set(s.pid, r);
    if (s.n) G.ui.log(`${s.n} さん（${ch.short}）がやってきた`, '#7cf0a8');
  }
  r.tx = s.x; r.tz = s.z; r.hp = s.hp; r.mhp = s.mhp; r.lv = s.lv; r.name = s.n || r.name; r.dead = !!s.d; r.mv = s.m; r.f = s.f; r.seen = G.t;
}
export function removeRemote(pid, quiet) {
  const r = G.remotes.get(pid);
  if (!r) return;
  G.scene.remove(r.bb.root);
  G.remotes.delete(pid);
  if (!quiet) G.ui.log(`${r.name} さんが去った`, '#aaa');
}
export function clearRemotes() { for (const pid of [...G.remotes.keys()]) removeRemote(pid, true); }

function updateRemotes(dt) {
  for (const r of G.remotes.values()) {
    const k = Math.min(1, dt * 10);
    const ox = r.x, oz = r.z;
    r.x = lerp(r.x, r.tx, k); r.z = lerp(r.z, r.tz, k);
    if (Math.hypot(r.tx - r.x, r.tz - r.z) > 12) { r.x = r.tx; r.z = r.tz; }
    const moving = Math.hypot(r.x - ox, r.z - oz) > dt * 0.5;
    if (r.f) r.bb.face = r.f;
    r.y = G.world.heightAt(r.x, r.z);
    r.bb.root.position.set(r.x, r.y, r.z);
    r.bb.mat.opacity = r.dead ? 0.4 : 1;
    animateBillboard(r.bb, dt, moving, G.t + r.x, 1);
    if (G.net.authority && G.t - r.seen > 8) removeRemote(r.pid);
  }
}

// 他の人のスキル（見た目だけ。フィールドは自分にも効く）
export function remoteCast(c) {
  const r = G.remotes.get(c.from);
  if (r) { r.bb.lunge = 1; if (Math.abs(c.dx || 0) > 0.1) r.bb.face = c.dx > 0 ? 1 : -1; }
  switch (c.k) {
    case 'shot': spawnProjectile({ x: c.x, z: c.z, dx: c.dx, dz: c.dz, speed: c.sp, range: c.r, power: 0, mine: false, el: c.el, look: c.look }); break;
    case 'barrage': {
      const base = Math.atan2(c.dz, c.dx), spr = (c.spr * Math.PI) / 180;
      for (let i = 0; i < c.n; i++) { const a = base - spr / 2 + (spr * i) / Math.max(1, c.n - 1); spawnProjectile({ x: c.x, z: c.z, dx: Math.cos(a), dz: Math.sin(a), speed: c.sp, range: c.r, power: 0, mine: false, el: c.el, look: c.look, delay: i * 0.03 }); }
      break;
    }
    case 'melee': meleeFx(c.x, c.z, c.dx, c.dz, c.r, c.el); break;
    case 'cone': coneFx(c.x, c.z, c.dx, c.dz, c.r, c.ang, c.el); break;
    case 'circle': burstFx(c.x, c.z, c.r, c.el); break;
    case 'beam': if (r) beamFx(r, c.dx, c.dz, c.r, c.w, c.d, true); break;
    case 'field': addField({ x: c.x, z: c.z, r: c.r, t: c.d, buff: c.buff, owner: c.from }); break;
    default: break;
  }
}

function emitCast(c) {
  if (G.net.mode === 'host') G.net.broadcast({ t: 'cast', from: G.pid, ...c });
  else if (G.net.mode === 'client') G.net.toHost({ t: 'cast', ...c });
}

// ---------------------------------------------------------------------
//  ネットワーク用のスナップショット
// ---------------------------------------------------------------------
export function enemySnapshotFull(e) {
  return { id: e.id, type: e.type, lv: e.lv, x: +e.x.toFixed(2), z: +e.z.toFixed(2), sx: e.sx, sz: e.sz, hp: Math.round(e.hp), dead: e.dead, summoned: e.summoned, respawn: e.respawn };
}
export function enemySnapshots() {
  const out = [];
  for (const e of G.enemies.values()) out.push([e.id, +e.x.toFixed(2), +e.z.toFixed(2), Math.round(e.hp), e.dead ? 1 : 0, e.stunT > 0 ? 1 : 0, e.bb.face]);
  return out;
}
export function applyEnemySnapshots(list) {
  const ids = new Set(list.map((r) => r[0]));
  for (const [id, e] of G.enemies) if (!ids.has(id)) { G.scene.remove(e.bb.root); G.enemies.delete(id); }
  for (const [id, x, z, hp, dead, stun, face] of list) {
    const e = G.enemies.get(id);
    if (!e) continue;
    e.tx = x; e.tz = z;
    if (!e.dead && dead) { e.dead = true; e.dieT = 0.6; }
    if (e.dead && !dead) { e.dead = false; e.x = x; e.z = z; e.bb.root.visible = true; e.bb.mat.opacity = 1; }
    if (hp < e.hp - 0.5) e.hpShowT = 4;
    e.hp = hp; e.stunned = !!stun; e.bb.face = face;
  }
}
export function replaceEnemies(list) {
  clearEnemies();
  for (const s of list) {
    const e = createEnemy({ id: s.id, type: s.type, x: s.x, z: s.z, lv: s.lv, summoned: s.summoned, respawn: s.respawn });
    e.sx = s.sx; e.sz = s.sz; e.hp = s.hp; e.dead = s.dead;
    if (e.dead) e.bb.root.visible = false;
  }
}

function updateEnemyVisuals(dt) {
  const auth = G.net.authority;
  for (const e of G.enemies.values()) {
    if (!auth && !e.dead) {
      const ox = e.x, oz = e.z;
      const k = Math.min(1, dt * 8);
      e.x = lerp(e.x, e.tx, k); e.z = lerp(e.z, e.tz, k);
      e.moving = Math.hypot(e.x - ox, e.z - oz) > dt * 0.3;
    }
    if (auth) e.windup = Math.max(0, (e.windup || 0) - dt);
    e.hpShowT = Math.max(0, e.hpShowT - dt);
    if (e.dead) {
      if (e.dieT > 0) { e.dieT -= dt; e.bb.mat.opacity = Math.max(0, e.dieT / 0.6); e.bb.sprite.position.y += dt * 1.5; if (e.dieT <= 0) e.bb.root.visible = false; }
      if (e.summoned && auth && e.dieT <= 0) { G.scene.remove(e.bb.root); G.enemies.delete(e.id); }
      continue;
    }
    e.y = G.world.heightAt(e.x, e.z);
    e.bb.root.position.set(e.x, e.y, e.z);
    animateBillboard(e.bb, dt, e.moving, G.t + e.sx, 0.8);
    if (e.stunT > 0 || e.stunned) e.bb.mat.rotation = Math.sin(G.t * 20) * 0.08;
    e.moving = false;
  }
}

// ---------------------------------------------------------------------
export function updateGame(dt, input) {
  G.t += dt;
  updatePlayer(dt, input);
  if (G.net.authority) simulateEnemies(dt);
  updateEnemyVisuals(dt);
  updateRemotes(dt);
  updateProjectiles(dt);
  updateTelegraphs(dt);
  updateFields(dt);
  updateEffects(dt);
  updateNodes();
  for (let i = G.floaters.length - 1; i >= 0; i--) { const f = G.floaters[i]; f.t += dt; if (f.t > (f.big ? 1.6 : 1.0)) G.floaters.splice(i, 1); }
}

export function clearTransient() {
  for (const pr of G.projectiles) G.scene.remove(pr.obj);
  for (const f of G.effects) G.scene.remove(f.obj);
  for (const f of G.fields) G.scene.remove(f.obj);
  for (const t of G.telegraphs) if (t.obj) G.scene.remove(t.obj);
  G.projectiles = []; G.effects = []; G.fields = []; G.telegraphs = []; G.floaters = [];
}

// ---------------------------------------------------------------------
//  キャラ所：解放・覚醒
// ---------------------------------------------------------------------
export function unlockCost(ch) {
  return { silver: Math.round(ch.cost * 1000), bond: UNLOCK_BOND[ch.rank] ?? 1 };
}
export function tryUnlock(ch) {
  const c = unlockCost(ch);
  if (G.save.silver < c.silver) return 'シルバーが足りません';
  if (countItem('bond', true) < c.bond) return '絆の結晶が足りません（ダンジョンのボスが落とします）';
  G.save.silver -= c.silver;
  if (c.bond) spendItems({ bond: c.bond }, true);
  G.save.chars[ch.id].owned = true;
  writeSave();
  return null;
}
export function tryAwaken(ch) {
  const cs = G.save.chars[ch.id];
  const step = AWAKEN[cs.stars];
  if (!step) return 'これ以上覚醒できません';
  if (G.save.silver < step.silver) return 'シルバーが足りません';
  if (!spendItems(step.cost, true)) return '素材が足りません';
  G.save.silver -= step.silver;
  cs.stars++;
  if (G.player && G.player.ch.id === ch.id) { G.player.st = calcStats(ch, cs); }
  writeSave();
  return null;
}
export function tryCraft(r) {
  if (!spendItems(r.cost, true)) return '素材が足りません';
  addItem(r.out, r.n);
  writeSave();
  return null;
}
export { RECIPES, ZONE_LABEL };
