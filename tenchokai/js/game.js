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
import {
  bindFx, addEffect, updateEffects, disposeObj, hdr, magicCircle, lightPillar, shockwave, flashDisc, sparkleBurst,
  poof, dust, slash, telegraphMaterial, impact,
} from './fx.js';
import { startDash, advanceDash, startTrain, trackEnd, SKY } from './dash.js';
import { trainFx } from './train.js';
import { rollRank, materialId, payment, usableCount } from './ranks.js';
import { mealOf } from './life.js';
import { specialAttack, turnHand } from './bosses.js';
import { audio } from './audio.js';
import { MAX_LV, normalizeSave } from './save.js';
import { remember, recall, prune } from './respite.js';
import { cleanState, cleanCast, cleanEnemy } from './guard.js';
import { note, openDay, wearCharm, familiarity, FAMILIAR_BONUS, familiarSteps, CHARMS, charmCost, charmLv, logOf } from './journal.js';
import { SHINY, shinyRoll, shinyLoot } from './wonders.js';

export { MAX_LV };
export const SIGHT_RADIUS = 2.85;
const SAVE_KEY = 'tenchokai_save_v1';

export const G = {
  scene: null, camera: null, world: null, net: null, ui: null,
  t: 0, pid: uid(),
  player: null,
  enemies: new Map(),
  remotes: new Map(),
  projectiles: [], trains: [], effects: [], fields: [], telegraphs: [],
  floaters: [],
  save: null,
  charTex: new Map(),
  aim: { x: 0, z: 0 },
  hover: null,
  warping: false,
  shake: () => {}, flash: () => {},
};
bindFx(G);
const NODE_REST = 50; // 採りつくした素材が戻るまでの秒数

// ---------------------------------------------------------------------
//  セーブ
// ---------------------------------------------------------------------
const reducedMotion = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
export function defaultSettings() {
  return {
    online: true, quality: 1, keys: 'albion', gfx: G.defaultGfx || 'high',
    bgm: 0.45, sfx: 0.8, mute: false, shake: true, numbers: true, reduceMotion: reducedMotion, guide: true,
  };
}
export function newSave(name, starterId, settings) {
  const chars = {};
  for (const c of CHARACTERS) chars[c.id] = { owned: c.id === starterId, lv: 1, exp: 0, stars: 0, kit: {} };
  return {
    v: 1, name, cur: starterId, chars,
    bag: { potion: 3 }, bank: {}, silver: 300,
    map: START_MAP, x: 0, z: 8,
    settings: { ...defaultSettings(), ...(settings || {}) },
    tut: {},
  };
}
export function loadSave() {
  const s = normalizeSave(storage.get(SAVE_KEY, null), defaultSettings());
  if (s) s.rest = prune(s.rest);
  return s;
}
// データを消したあとや、別のタブに引きついだあとは、古い内容で上書きしない
let saveLocked = false, saveFailed = false;
export function lockSave() { saveLocked = true; }
export function writeSave() {
  const s = G.save, p = G.player;
  if (!s || saveLocked) return;
  if (p && G.world && !p.dead) { s.map = G.world.id; s.x = p.x; s.z = p.z; s.hp = +(p.hp / p.st.maxHp).toFixed(3); }
  if (!G.loadingMap) rememberWorld();
  const ok = storage.set(SAVE_KEY, s);
  if (!ok && !saveFailed) G.ui?.toast('このブラウザでは進み具合を保存できません（プライベートモードや容量を確認してください）', 'danger');
  saveFailed = !ok;
}
export function resetSave() { lockSave(); storage.del(SAVE_KEY); }

// たおした敵と採りつくした素材の「お休み」を、マップごとに覚えておく・思い出す
export function rememberWorld() {
  if (!G.world || !G.save) return;
  remember(G.save.rest ??= {}, G.world.id, {
    enemies: G.enemies.values(), nodes: G.world.nodes, left: (n) => (n.respawnAt ? n.respawnAt - G.t : NODE_REST),
  });
}
export function restoreWorld() {
  const { foes, nodes } = recall(G.save.rest, G.world.id);
  for (const [id, wait] of foes) {
    const e = G.enemies.get(id);
    if (!e) continue;
    e.dead = true; e.hp = 0; e.dieT = 0; e.respawnT = Math.min(wait, e.respawn); e.bb.root.visible = false;
  }
  for (const [id, { charges, wait }] of nodes) {
    const n = G.world.nodes[id];
    if (!n) continue;
    n.charges = clamp(charges, 0, n.max);
    n.respawnAt = n.charges ? 0 : G.t + Math.min(wait, NODE_REST);
  }
}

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

// 自分のキャラだけは、身につけたお守りの力もたす
export const ownStats = (ch, cs) => wearCharm(calcStats(ch, cs), G.save);
export function refreshStats() {
  const p = G.player; if (!p) return;
  const frac = p.hp / p.st.maxHp;
  p.st = ownStats(p.ch, p.cs);
  p.hp = Math.min(p.st.maxHp, Math.max(p.dead ? 0 : 1, Math.round(p.st.maxHp * frac)));
  p.en = Math.min(p.en, p.st.maxEn);
}

// 天鳥日誌に書きとめて、かなったことがあれば知らせる
export function record(kind, key = '', n = 1) {
  if (!G.save) return;
  const { asks, done } = note(G.save, kind, key, n);
  if (asks.length || done.length) G.ui?.onJournal?.(asks, done);
}
export function refreshDay() { return openDay(G.save, G.player?.cs.lv || G.save.chars[G.save.cur].lv); }

export const expNeed = (lv) => Math.round(60 * Math.pow(lv, 1.5));

// ---------------------------------------------------------------------
//  テクスチャ
// ---------------------------------------------------------------------
export function loadCharTextures(onProgress) {
  const loader = new THREE.TextureLoader();
  let done = 0;
  const tick = () => { done++; onProgress?.(done / CHARACTERS.length); };
  return Promise.all(CHARACTERS.map((ch) => new Promise((res) => {
    const url = encodeURI(IMG_BASE + ch.img);
    loader.load(url, (tex) => {
      tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
      const tx = { tex, aspect: tex.image.width / tex.image.height, url };
      if (ch.facesLeft) {
        // Three.jsのスプライトは負のスケールだけでは反転しない。左右の表示を全員で共用する。
        tx.right = tex.clone();
        tx.right.repeat.x = -1; tx.right.offset.x = 1;
      }
      G.charTex.set(ch.id, tx);
      tick(); res();
    }, undefined, () => {
      const tex = fallbackCharTexture(ch);
      G.charTex.set(ch.id, { tex, aspect: 256 / 384, url: tex.image.toDataURL() });
      tick(); res();
    });
  })));
}

// ---------------------------------------------------------------------
//  立て看板（キャラ・敵の見た目）
// ---------------------------------------------------------------------
const shadowGeo = new THREE.PlaneGeometry(1, 1);
shadowGeo.userData.shared = true;
export function makeBillboard(tex, height, aspect, ringColor) {
  const root = new THREE.Group();
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, alphaTest: 0.06 });
  const sprite = new THREE.Sprite(mat);
  sprite.center.set(0.5, 0.02);
  const w = height * aspect;
  sprite.scale.set(w, height, 1);
  root.add(sprite);
  const sh = new THREE.Mesh(shadowGeo, new THREE.MeshBasicMaterial({ map: blobTexture(), transparent: true, depthWrite: false, depthTest: false }));
  const shBase = [Math.max(w, 1) * 0.95, Math.max(w, 1) * 0.55];
  sh.rotation.x = -Math.PI / 2; sh.scale.set(shBase[0], shBase[1], 1); sh.position.y = 0.06; sh.renderOrder = -3;
  root.add(sh);
  let ring = null;
  if (ringColor) {
    ring = new THREE.Mesh(shadowGeo, new THREE.MeshBasicMaterial({ map: ringTexture(), color: ringColor, transparent: true, opacity: 0.85, depthWrite: false, depthTest: false }));
    ring.rotation.x = -Math.PI / 2; ring.scale.setScalar(Math.max(1.4, w * 0.9)); ring.position.y = 0.08; ring.renderOrder = -2;
    root.add(ring);
  }
  return {
    root, sprite, mat, w, h: height, ring, shadow: sh, shBase, face: 1,
    stride: 0, gait: 0, hurt: 0, lunge: 0, hop: 0, pop: 0, land: 0, flash: 0, kx: 0, kz: 0, tilt: 0, down: 0, charge: 0, hl: 0,
  };
}

// テクスチャと板の形は共有なので、素材だけ片づける
function dropBillboard(b) {
  G.scene.remove(b.root);
  b.root.traverse((o) => o.material?.dispose());
}

const easeOutBack = (k) => { const c = 1.9; return 1 + (c + 1) * Math.pow(k - 1, 3) + c * Math.pow(k - 1, 2); };
function animateBillboard(b, dt, moving, t, speed = 1) {
  b.hurt = Math.max(0, b.hurt - dt * 3);
  b.flash = Math.max(0, b.flash - dt * 7);
  b.lunge = Math.max(0, b.lunge - dt * 5);
  b.land = Math.max(0, b.land - dt * 4);
  b.charge = Math.max(0, b.charge - dt);
  // 出てきたとき・着いたときの「ぽよん」
  let popS = 1;
  if (b.pop > 0) { b.pop = Math.max(0, b.pop - dt * 2.4); popS = easeOutBack(1 - b.pop); }
  // 足取りは速度の変化をまたいで連続させ、停止時はゆっくり戻す。
  const motion = G.save?.settings.reduceMotion ? 0 : 1;
  const player = !!b.ring;
  b.gait = lerp(b.gait, moving ? motion : 0, 1 - Math.exp(-dt * 18));
  b.stride += dt * 9 * speed * b.gait;
  const step = Math.sin(b.stride) * b.gait;
  const bob = Math.abs(step) * (player ? 0.045 : 0.18);
  b.tilt = lerp(b.tilt, step * (player ? 0.018 : 0.075), 1 - Math.exp(-dt * 12));
  const squash = Math.sin(b.stride * 2) * b.gait * (player ? 0.007 : 0.035)
    + Math.sin(t * 2.2) * (1 - b.gait) * (player ? 0.006 : 0.018) * motion;
  const landSq = Math.sin(b.land * Math.PI) * (player ? 0.055 : 0.2) * motion;
  // ノックバック（見た目だけ）
  const kd = Math.exp(-dt * 10); b.kx *= kd; b.kz *= kd;
  b.sprite.position.set(b.kx, bob + b.hop, b.kz);
  if (b.facingTextures) {
    b.mat.map = b.face > 0 ? b.facingTextures.right : b.facingTextures.tex;
    if (b.ghost) b.ghost.material.map = b.mat.map;
  }
  b.sprite.scale.set(b.w * b.face * (1 - squash * 0.6 + landSq) * popS, b.h * (1 + squash - landSq) * popS, 1);
  let rot = b.face * -b.lunge * 0.2 + b.tilt;
  if (b.charge > 0) rot += Math.sin(t * 46) * 0.05; // 攻撃をためてぷるぷる
  if (b.down > 0) { b.down = Math.min(1, b.down + dt * 4); rot = b.face * (Math.PI / 2) * easeOutBack(b.down) * 0.98; }
  b.mat.rotation = rot;
  // 色：当たると白く光ってから赤み、ためているときは赤く点滅、ねらうと少し明るく
  b.hl += ((b.hlT || 0) - b.hl) * Math.min(1, dt * 10);
  let r = 1 + b.flash * 1.4 + b.hl * 0.22;
  let g = 1 - b.hurt * 0.5 + b.flash * 1.4 + b.hl * 0.22;
  let bl = g;
  if (b.charge > 0) { const p = 0.5 + 0.5 * Math.sin(t * 22); g -= 0.4 * p; bl -= 0.4 * p; r += 0.25 * p; }
  b.mat.color.setRGB(r, g, bl);
  const hs = 1 / (1 + b.hop * 0.25);
  b.shadow.scale.set(b.shBase[0] * hs * popS, b.shBase[1] * hs * popS, 1);
  if (b.ghost) { b.ghost.position.copy(b.sprite.position); b.ghost.scale.copy(b.sprite.scale); b.ghost.material.rotation = b.mat.rotation; }
}

// ---------------------------------------------------------------------
//  プレイヤー
// ---------------------------------------------------------------------
export function createPlayer(x, z) {
  const s = G.save;
  const ch = charById(s.cur);
  const cs = s.chars[ch.id];
  const st = ownStats(ch, cs);
  const tx = G.charTex.get(ch.id);
  const bb = makeBillboard(tx.tex, ch.height || 2.6, tx.aspect, '#6aa8ff');
  if (tx.right) bb.facingTextures = tx;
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
  dropBillboard(p.bb);
  createPlayer(keep.x, keep.z);
  G.player.hp = Math.round(G.player.st.maxHp * clamp(keep.hpFrac, 0.05, 1));
}

function placeUnit(u) {
  u.y = G.world ? G.world.heightAt(u.x, u.z) : 0;
  u.bb.root.position.set(u.x, u.y, u.z);
}

export function moveSpeedOf(p) {
  let sp = p.st.speed;
  if (mealOf(G.save) === 'tart') sp *= 1.15;
  if (p.buffs.speed && p.buffs.speed.t > 0) sp *= p.buffs.speed.mul;
  if (p.buffs.slow && p.buffs.slow.t > 0) sp *= (1 - p.buffs.slow.mul);
  return sp;
}
const canAct = (p) => !p.dead && !(p.buffs.stun?.t > 0) && !(p.buffs.blind?.t > 0) && !p.channel && !p.leap;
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

  const depth = p.buffs.depth;
  if (depth && depth.t <= 1e-8) {
    if (--depth.stacks > 0) depth.t += p.kit.passive.decay;
    else delete p.buffs.depth;
  }

  if (p.dead) { animateBillboard(p.bb, dt, false, G.t); return; }

  const floating = p.buffs.float;
  if (floating) {
    if (floating.t <= 1e-8) {
      delete p.buffs.float;
      p.bb.hop = 0; p.bb.land = 1;
      shockwave(p.x, p.y, p.z, 1.5, '#ffe778');
    } else {
      const k = Math.min(1, (floating.dur - floating.t) / 0.2, floating.t / 0.2);
      p.bb.hop = 1.6 * Math.sin(k * Math.PI / 2);
      if (!G.save.settings.reduceMotion && (floating.spark -= dt) <= 0) {
        floating.spark = 0.14;
        sparkleBurst(p.x, p.y + p.bb.hop, p.z, '#ffe778', 3, 1.5, 0.35, 0.32);
      }
    }
  }

  // 回復
  const outCombat = G.t - p.lastCombat > 5;
  p.hp = Math.min(p.st.maxHp, p.hp + p.st.maxHp * (outCombat ? 0.04 : 0.003) * p.st.hpRegenMul * dt);
  p.en = Math.min(p.st.maxEn, p.en + p.st.enRegen * (mealOf(G.save) === 'soup' ? 1.3 : 1) * (outCombat ? 2.5 : 1) * dt);

  // 翼風で押されている間も壁と島のふちに沿って止まる。
  if (p.gust) {
    const g = p.gust;
    const dist = 6 * (g.t ** 2 - Math.max(0, g.t - dt) ** 2) / 0.4 ** 2;
    tryMove(p, g.dx * dist, g.dz * dist);
    g.t -= dt;
    if (g.t <= 0) p.gust = null;
  }

  // ジャンプ（リープ）
  if (p.leap) {
    const L = p.leap;
    L.t += dt;
    const k = Math.min(1, L.t / L.dur);
    const step = L.dist * (k - L.k);
    L.k = k;
    tryMove(p, L.dx * step, L.dz * step);
    p.bb.hop = Math.sin(k * Math.PI) * 1.4;
    if (k >= 1) { p.leap = null; p.bb.hop = 0; p.bb.land = 1; dust(p.x, p.y, p.z); dust(p.x + 0.4, p.y, p.z - 0.3); }
  }

  // チャネル（雷・突進・採取）
  if (p.channel) {
    const c = p.channel;
    c.t += dt;
    if (c.kind === 'beam') beamTick(p, c, dt);
    if (c.kind === 'dash') {
      if (p.buffs.stun?.t > 0 || p.gust) p.channel = null;
      else {
        const moving = advanceDash(c, c.t, G.world, G.enemies.values(), e => hitEnemy(e, c.act.power, {}));
        p.x = c.x; p.z = c.z;
        if (!G.save.settings.reduceMotion) sparkleBurst(p.x, p.y + p.bb.hop + 0.8, p.z, '#a6ed78', 3, 2.5, 0.24, 0.45);
        if (!moving) {
          p.channel = null;
          shockwave(p.x, G.world.heightAt(p.x, p.z), p.z, 1.8, '#a6ed78');
        }
      }
    }
    if (c.kind === 'ride') {
      const moving = advanceDash(c, c.t, SKY, G.enemies.values(), e => hitEnemy(e, c.act.power, {}));
      p.x = c.x; p.z = c.z;
      p.bb.hop = 1.6 * Math.max(0, Math.min(1, c.t / 0.15, (c.dur - c.t) / 0.15));
      if (!moving) {
        p.channel = null; p.bb.hop = 0; p.bb.land = 1;
        const y = G.world.heightAt(p.x, p.z);
        shockwave(p.x, y, p.z, 2.2, '#fff3a0'); dust(p.x, y, p.z);
      }
    }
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
        if (p.target.pid) p.target = G.pvp.canAttack(p.target.pid) ? G.remotes.get(p.target.pid) : null;
        else if (G.enemies.get(p.target.id) !== p.target) p.target = G.enemies.get(p.target.id) || null; // 敵リストが入れ替わったとき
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
    const moved = Math.hypot(p.x - before[0], p.z - before[1]);
    if (p.moveTo && moved < sp * 0.05) p.moveTo = null; // 引っかかったら止まる
    p.dirX = mvx; p.dirZ = mvz;
    if (Math.abs(mvx) > 0.2) p.bb.face = mvx > 0 ? 1 : -1;
    // 足もとの小さな土けむり
    p.stepT = (p.stepT || 0) - dt;
    if (p.stepT <= 0 && moved > 0 && !G.save.settings.reduceMotion) { p.stepT = 0.32; if (!G.world.theme.dark) dust(p.x - p.dirX * 0.4, p.y, p.z - p.dirZ * 0.4); }
    p.walked = (p.walked || 0) + moved;
    if (p.walked > 8) G.ui.tut?.('move');
  }

  // 通常攻撃
  if (p.target && canAct(p) && p.cds.basic <= 0) {
    const e = p.target;
    const d = Math.hypot(e.x - p.x, e.z - p.z);
    if (d <= p.kit.basic.range + e.radius) basicAttack(p, e);
  }

  placeUnit(p);
  animateBillboard(p.bb, dt, p.moving, G.t, moveSpeedOf(p) / 5.5);
  p.bb.ring.material.color.set(p.buffs.float ? '#ffe778' : p.buffs.revive ? '#ffd36e' : G.world.theme.dark ? '#ffe2a2' : '#476ed5');
  const { id, def } = G.world;
  if (def.sight && !G.warping && !G.save.sights?.[id] && Math.hypot(p.x, p.z) <= SIGHT_RADIUS) {
    (G.save.sights ??= {})[id] = true;
    writeSave();
    sparkleBurst(p.x, p.y + 0.6, p.z, '#ffdc78', 16, 3, 0.8);
    audio.sfx('unlock');
    G.ui.onSight(def.sight);
    record('sight');
  }
  checkWarp(p);
}

function checkWarp(p) {
  const w = G.world;
  if (G.warping || p.channel?.kind === 'ride') return;
  // 赤ゾーンへの橋に乗ったら、渡る前に注意を出す
  const br = w.onBridge(p.x, p.z);
  const key = br ? w.id + '>' + br.to : null;
  if (br && MAPS[br.to]?.zone === 'red' && G.warnBridge !== key) G.ui.warnRed?.(MAPS[br.to]);
  G.warnBridge = key;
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
  if (e.pid) G.pvp.attack('basic');
  p.bb.face = e.x >= p.x ? 1 : -1;
  p.bb.lunge = 1;
  const a = aimDir(p, e.x, e.z);
  p.dirX = a.dx; p.dirZ = a.dz;
  p.lastCombat = G.t;
  if (b.kind === 'shot') {
    spawnProjectile({ x: p.x, z: p.z, dx: a.dx, dz: a.dz, speed: b.speed || 22, range: b.range + 4, power: b.power, mine: !e.pid, homing: e, el: p.ch.elements, look: b.look, src: p });
    emitCast({ k: 'shot', x: p.x, z: p.z, dx: a.dx, dz: a.dz, sp: b.speed || 22, r: b.range + 4, look: b.look, el: p.ch.elements?.[0] });
    audio.sfx('shoot', p.ch.elements?.[0]);
  } else {
    if (!e.pid) hitEnemy(e, b.power, {});
    meleeFx(p.x, p.z, a.dx, a.dz, b.range, p.ch.elements?.[0]);
    emitCast({ k: 'melee', x: p.x, z: p.z, dx: a.dx, dz: a.dz, r: b.range, el: p.ch.elements?.[0] });
    audio.sfx('swing');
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
  const fail = (msg, quiet) => { G.ui.slotFail?.(slot); if (msg) G.ui.toast(msg, 'warn'); if (!quiet) audio.sfx('error'); return false; };
  if (!sk) return fail('このキャラはそのスキルを持っていません');
  // 照準：マウス位置。タッチ時はターゲットか正面
  let tx = G.aim.x, tz = G.aim.z;
  if (G.touchMode || p.target?.pid) {
    const t = p.target || nearestEnemy(p.x, p.z, 22);
    if (t) { tx = t.x; tz = t.z; } else { tx = p.x + p.dirX * 5; tz = p.z + p.dirZ * 5; }
  }
  const a = aimDir(p, tx, tz);
  if (!free) {
    if (!canAct(p)) return fail(null, true);
    if (p.cds[slot] > 0) return fail(null, true);
    if (sk.item && !(p.cs.kit[sk.item] > 0)) {
      const get = Object.entries(p.kit).find(([, s]) => s?.acts?.some((a) => a.kind === 'grant' && a.item === sk.item));
      return fail(`「${KIT_ITEMS[sk.item]?.name || sk.item}」を持っていません${get ? `（スペシャル「${get[1].name}」で手にはいります）` : ''}`);
    }
    if (sk.acts.some((o) => o.kind === 'ride' && !trackEnd(G.world, p.x, p.z, a.dx, a.dz, o.range))) return fail('この先には列車から降りられる場所がない');
    if (p.en < (sk.en || 0)) return fail(`エナジーが足りない（あと${Math.ceil((sk.en || 0) - p.en)}）`);
    p.en -= sk.en || 0;
    p.cds[slot] = sk.cd * (1 - p.st.cdr);
    if (sk.item) p.cs.kit[sk.item] -= 1;
    G.ui.tut?.('cast');
  }
  const ecol = ELEMENTS[p.ch.elements?.[0]]?.color || '#ffffff';
  magicCircle(p.x, p.y, p.z, ecol, 2.0 + (sk.en || 0) / 25);
  audio.sfx('cast', p.ch.elements?.[0]);
  p.dirX = a.dx; p.dirZ = a.dz;
  if (Math.abs(a.dx) > 0.1) p.bb.face = a.dx > 0 ? 1 : -1;
  p.bb.lunge = 1;
  p.moveTo = null;
  G.ui.skillName(sk.name, p.ch.elements?.[0], slot);
  if (p.target?.pid) G.pvp.attack(slot, free);
  for (const act of sk.acts) runAct(p, act, a, tx, tz);
  // アクティブ使用時のパッシブ
  const ps = p.kit.passive;
  if (!free && ps?.kind === 'depth' && slot === 'q') {
    const stacks = Math.min(ps.max, (p.buffs.depth?.stacks || 0) + 1);
    p.buffs.depth = { stacks, t: ps.decay };
  }
  if (!free && ps && ps.kind === 'recast' && ps.slot === slot && Math.random() < ps.chance) {
    p.queue.push({ slot });
    G.ui.skillName(ps.name + '！ もう一回！', p.ch.elements?.[1] || p.ch.elements?.[0]);
  }
  return true;
}

function runAct(p, act, a, tx, tz) {
  const el = p.ch.elements;
  const e0 = el?.[0];
  switch (act.kind) {
    case 'dash':
      p.channel = startDash(act, p, a.dx, a.dz);
      p.gatherNode = p.interact = null;
      emitCast({ k: 'dash', x: p.x, z: p.z, dx: a.dx, dz: a.dz });
      audio.sfx('leap');
      break;
    case 'train':
      G.trains.push(startTrain(act, p, a.dx, a.dz));
      runTrain({ x: p.x, z: p.z, dx: a.dx, dz: a.dz, r: act.range, d: act.dur });
      emitCast({ k: 'train', x: p.x, z: p.z, dx: a.dx, dz: a.dz, r: act.range, d: act.dur });
      audio.sfx('train');
      break;
    case 'ride': {
      const c = startTrain(act, p, a.dx, a.dz, trackEnd(G.world, p.x, p.z, a.dx, a.dz, act.range));
      p.channel = c;
      p.gatherNode = p.interact = p.gust = null;
      runTrain({ x: p.x, z: p.z, dx: a.dx, dz: a.dz, r: c.act.range, d: c.dur }, () => (p.channel === c ? p : null));
      emitCast({ k: 'ride', x: p.x, z: p.z, dx: a.dx, dz: a.dz, r: c.act.range, d: c.dur });
      audio.sfx('train');
      break;
    }
    case 'float':
      p.buffs.float = { t: act.dur, dur: act.dur, spark: 0 };
      shockwave(p.x, p.y, p.z, 2.3, '#ffe778');
      emitCast({ k: 'float', x: p.x, z: p.z });
      audio.sfx('field');
      break;
    case 'shot':
      spawnProjectile({ x: p.x, z: p.z, dx: a.dx, dz: a.dz, speed: act.speed || 24, range: act.range, power: act.power, mine: true, el, look: act.look, radius: act.radius, src: p });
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
      dust(p.x, p.y, p.z); audio.sfx('leap');
      break;
    }
    case 'beam': {
      p.channel = { kind: 'beam', t: 0, dur: act.dur, act, dx: a.dx, dz: a.dz, nextTick: 0, fx: beamFx(p, a.dx, a.dz, act.range, act.width, act.dur) };
      if (act.selfRoot) p.buffs.root = { t: act.dur };
      emitCast({ k: 'beam', x: p.x, z: p.z, dx: a.dx, dz: a.dz, r: act.range, w: act.width, d: act.dur, el: e0 });
      audio.sfx('beam'); G.shake(0.15);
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
      audio.sfx('swing'); if (act.stun) audio.sfx('stun');
      G.shake(0.12);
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
      audio.sfx('boom'); G.shake(0.2);
      break;
    }
    case 'blind': {
      for (const e of G.enemies.values()) {
        if (e.dead || Math.hypot(e.x - p.x, e.z - p.z) > act.radius) continue;
        const fx = { blind: act.dur };
        if (G.net.authority) applyEnemyDamage(e, 0, fx, G.pid);
        else G.net.toHost({ t: 'dmg', e: e.id, v: 0, fx });
        p.lastCombat = G.t;
      }
      eclipseFx(p.x, p.z, act.radius);
      emitCast({ k: 'blind', x: p.x, z: p.z, r: act.radius });
      break;
    }
    case 'field': {
      const f = { x: p.x, z: p.z, r: act.radius, t: act.dur, buff: act.buff, owner: G.pid, used: false };
      addField(f);
      emitCast({ k: 'field', x: p.x, z: p.z, r: act.radius, d: act.dur, buff: act.buff });
      audio.sfx('field');
      break;
    }
    case 'grant': {
      const cur = p.cs.kit[act.item] || 0;
      p.cs.kit[act.item] = Math.min(act.max || 1, cur + 1);
      const wKey = G.save.settings.keys === 'wasd' ? '2' : 'W';
      G.ui.log(`専用武器「${KIT_ITEMS[act.item]?.name || act.item}」を手にいれた！（${wKey}で使える）`, '#ffd36e');
      floater(p.x, p.y + 2.6, p.z, '', '#ffd36e', true, 'loot', KIT_ITEMS[act.item]?.icon);
      sparkleBurst(p.x, p.y + 1.6, p.z, '#ffd36e', 12, 5, 0.7);
      audio.sfx('grant');
      G.ui.slotReady?.('w');
      break;
    }
    default: break;
  }
}

// 夢の列車：絵は train.js。自分が出した列車だけが敵に当たる
function runTrain(c, rider) {
  trainFx({ x: c.x, z: c.z, dx: c.dx, dz: c.dz, range: c.r, dur: c.d, heightAt: G.world.heightAt, still: G.save.settings.reduceMotion, rider });
}
function updateTrains(dt) {
  for (let i = G.trains.length - 1; i >= 0; i--) {
    const c = G.trains[i];
    c.t += dt;
    if (!advanceDash(c, c.t, SKY, G.enemies.values(), e => hitEnemy(e, c.act.power, {}))) G.trains.splice(i, 1);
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
  const atk = p.st.atkF * (mealOf(G.save) === 'sushi' ? 1.1 : 1) * (1 + (p.buffs.depth?.stacks || 0) / 10);
  const known = e.def.exp ? 1 + FAMILIAR_BONUS * familiarity(G.save, e.type) : 1; // 図鑑でくわしくなった敵には少し強く
  let dmg = Math.round(power * atk * mult * known * (1 - e.defR) * rand(0.9, 1.1));
  if (power > 0) dmg = Math.max(1, dmg);
  const f = { ...fx };
  if (hasEl(els, '氷')) f.slow = 0.25;
  if (e.type !== 'jadeCore' && hasEl(els, '電') && Math.random() < 0.12) f.stun = Math.max(f.stun || 0, 0.6);
  if (hasEl(els, '火')) f.burn = Math.round(power * 0.1 * p.st.atkF);
  p.lastCombat = G.t;
  const weak = mult > 1.2, resist = mult < 0.95;
  if (dmg > 0) floater(e.x, e.y + e.h, e.z, String(dmg), weak ? '#ffd36e' : resist ? '#c0c0d8' : '#ffffff', weak, weak ? 'crit' : resist ? 'resist' : 'dmg');
  if (f.stun && e.type !== 'jadeCore') floater(e.x, e.y + e.h + 0.6, e.z, 'スタン！', '#ffd93b', false, 'info');
  e.bb.hurt = 1; e.bb.flash = 1;
  // 当たった方向へ少しはじかれる（見た目だけ）
  const kd = Math.hypot(e.x - p.x, e.z - p.z) || 1;
  e.bb.kx = (e.x - p.x) / kd * (weak ? 0.45 : 0.28); e.bb.kz = (e.z - p.z) / kd * (weak ? 0.45 : 0.28);
  impact(e.x, e.y + e.h * .5, e.z, els[0], weak);
  hitSpark(e.x, e.y + e.h * 0.5, e.z, els[0], weak);
  audio.sfx(weak ? 'crit' : 'hit', els[0]);
  if (weak) G.shake(0.08);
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
  if (show && p.hp > before) floater(p.x, p.y + p.bb.h + 0.3, p.z, '+' + Math.round(p.hp - before), '#7cf0a8', false, 'heal');
}

// 敵の攻撃が自分に当たった
export function damagePlayer(power, els, src) {
  const p = G.player;
  if (!p || p.dead || G.warping || !(power >= 0)) return 0;
  // 浮黄身だけではスロー・吹き飛ばし・対人戦のスタンや暗闇を防げない。
  if (els?.includes('氷') && src !== 'self') p.buffs.slow = { t: 1.2, mul: 0.25 };
  if (p.buffs.float?.t > 0) {
    p.lastCombat = G.t;
    floater(p.x, p.y + p.bb.h + p.bb.hop, p.z, '無効', '#ffe778', false, 'info');
    return 0;
  }
  const mult = elemMult(els, p.ch.elements);
  const dmg = Math.max(1, Math.round(power * mult * (1 - p.st.defR) * rand(0.9, 1.1)));
  p.hp -= dmg;
  p.lastCombat = G.t;
  p.bb.hurt = 1; p.bb.flash = 0.6;
  const big = dmg > p.st.maxHp * 0.15;
  floater(p.x, p.y + p.bb.h, p.z, '-' + dmg, '#ff6b81', big, 'hurt');
  const frac = dmg / p.st.maxHp;
  G.shake(0.18 + Math.min(0.8, frac * 3));
  G.flash('#ff3d64', Math.min(0.35, 0.08 + frac * 1.2));
  audio.sfx('hurt');
  G.ui.hpHit?.();
  if (p.channel?.kind === 'gather') { p.channel = null; G.ui.toast('採取を中断', 'warn'); }
  if (p.hp <= 0) playerDown(src?.opponent);
  return dmg;
}

function playerDown(opponent) {
  const p = G.player;
  if (p.buffs.revive) {
    const frac = p.buffs.revive.p;
    p.buffs.revive = null;
    p.hp = Math.round(p.st.maxHp * frac);
    floater(p.x, p.y + p.bb.h + 0.5, p.z, '復活予約！', '#ffd36e', true, 'info');
    burstFx(p.x, p.z, 3, '光');
    lightPillar(p.x, p.y, p.z, '#ffd36e', 12, 1.3);
    G.flash('#fff3c0', 0.35);
    audio.sfx('revive');
    G.ui.log('復活予約で立ち上がった！', '#ffd36e');
    return;
  }
  p.hp = 0; p.dead = true; p.target = null; p.moveTo = null; p.channel = null; p.gatherNode = null; p.interact = null;
  p.gust = null; p.leap = null; p.queue = []; p.bb.hop = 0;
  p.bb.mat.opacity = 0.85; p.bb.down = 0.001;
  poof(p.x, p.y + 0.3, p.z, '#ffffff', 6, 1.4);
  G.shake(0.6);
  audio.sfx('death');
  const zone = G.world.def.zone;
  let lost = '';
  if (zone === 'red') {
    const bag = G.save.bag;
    const parts = [];
    for (const k of Object.keys(bag)) {
      if (k.startsWith('potion')) continue;
      const n = Math.floor(bag[k] / 2);
      if (n > 0) { bag[k] -= n; parts.push(`${ITEMS[k].name}×${n}`); }
    }
    if (parts.length) lost = '赤ゾーンで倒れたので、バッグの素材を半分落とした… ' + parts.join('、');
  }
  // 倒れた時点で保存する。ここで読みこみ直しても、町から・失った素材はそのまま。
  G.save.map = TOWNS[G.world.def.country] || START_MAP; G.save.x = 0; G.save.z = 8; G.save.hp = 1;
  writeSave();
  G.ui.showDeath(opponent ? ('PvP　' + opponent + ' に敗北。' + lost) : lost);
  if (lost) G.ui.log(lost, '#ff6b81');
}

export function revivePlayer() {
  const p = G.player;
  p.dead = false; p.hp = p.st.maxHp; p.en = p.st.maxEn; p.bb.mat.opacity = 1; p.buffs = {}; p.bb.down = 0;
  const town = TOWNS[G.world.def.country] || START_MAP;
  audio.sfx('revive');
  G.ui.warp(town, { via: 'respawn', from: G.world.id });
}

export function usePotion() {
  const p = G.player; if (!p || p.dead) return;
  if (p.cds.potion > 0) return;
  if (p.hp >= p.st.maxHp - 0.5) { G.ui.toast('HPは満タンです'); G.ui.slotFail?.('potion'); return; }
  const bag = G.save.bag;
  const id = (bag.potion2 > 0 && p.hp / p.st.maxHp < 0.45) ? 'potion2' : bag.potion > 0 ? 'potion' : bag.potion2 > 0 ? 'potion2' : null;
  if (!id) { G.ui.toast('回復薬がない（町の工房で作れます・ショップでも買えます）', 'warn'); G.ui.slotFail?.('potion'); audio.sfx('error'); return; }
  bag[id]--;
  if (!bag[id]) delete bag[id];
  p.cds.potion = 12;
  healPlayer(Math.round(p.st.maxHp * ITEMS[id].use.heal), true);
  burstFx(p.x, p.z, 1.5, '草');
  sparkleBurst(p.x, p.y + 1.2, p.z, '#7cf0a8', 10, 3.5, 0.7, 0.45);
  audio.sfx('potion');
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
  const ring = new THREE.Mesh(new THREE.RingGeometry(f.r - 0.25, f.r, 48), new THREE.MeshBasicMaterial({ color: hdr('#ffd36e', 1.5), transparent: true, opacity: 0.9, depthWrite: false, depthTest: false }));
  ring.rotation.x = -Math.PI / 2; ring.renderOrder = -2;
  g.add(disc, ring);
  const sparks = [];
  for (let i = 0; i < 14; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: starTexture(), color: hdr(i % 2 ? '#ffd36e' : '#ff9cc8', 1.5), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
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
    if (p && !p.dead && (f.owner === G.pid || !G.pvp.hostile(f.owner)) && Math.hypot(p.x - f.x, p.z - f.z) < f.r) {
      p.buffs.speed = { t: 0.4, mul: f.buff.speed || 1 };
      // 復活予約：時間切れなし・1つまで（重ねられない）。1つのフィールドからは1回だけもらえる
      if (f.buff.revive && !p.buffs.revive && !f.granted) {
        f.granted = true;
        p.buffs.revive = { t: Infinity, p: f.buff.revive };
        floater(p.x, p.y + p.bb.h + 0.4, p.z, `復活予約 ${Math.round(f.buff.revive * 100)}%`, '#ffd36e', false, 'info');
        sparkleBurst(p.x, p.y + 1.4, p.z, '#ffd36e', 8, 3, 0.6, 0.4);
      }
    }
    if (f.t <= 0) { G.scene.remove(f.obj); disposeObj(f.obj); G.fields.splice(i, 1); }
  }
}

// ---------------------------------------------------------------------
//  弾
// ---------------------------------------------------------------------
// 弾の絵（属性の色で塗って、ふちを線画にする）
function eclipseFx(x, z, radius) {
  const tex = canvasTexture('fx:eclipse', 512, 512, (g) => {
    g.translate(256, 256);
    const haze = g.createRadialGradient(0, 0, 35, 0, 0, 256);
    haze.addColorStop(0, '#28175522'); haze.addColorStop(0.84, '#401c84bc'); haze.addColorStop(1, '#995cff55');
    g.fillStyle = haze; g.beginPath(); g.arc(0, 0, 256, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#efd6ff'; g.lineWidth = 3;
    for (const r of [205, 212, 252]) { g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.stroke(); }
    g.fillStyle = '#fff2bd';
    for (let i = 0; i < 24; i++) {
      g.rotate(Math.PI / 12); g.beginPath();
      g.moveTo(0, 198); g.lineTo(7, 230); g.lineTo(0, 252); g.lineTo(-7, 230); g.fill();
      g.beginPath(); g.arc(0, 144, 60, 0, Math.PI * 2); g.stroke();
    }
  });
  const m = new THREE.Mesh(shadowGeo, new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: false }));
  m.position.set(x, G.world.heightAt(x, z) + 0.1, z);
  m.rotation.x = -Math.PI / 2; m.renderOrder = -4;
  addEffect(m, 1.15, (f, dt, k) => {
    m.scale.setScalar(radius * 2 * (1 - Math.pow(1 - k, 12)));
    m.material.opacity = 1 - k * k;
  });
  sparkleBurst(x, m.position.y + 1, z, '#d8acff', 22, 8, 0.8, 0.55);
}

function bulletTexture(kind, color) {
  return canvasTexture('bullet:' + kind + color, 96, 96, (g) => {
    g.translate(48, 48);
    const gl = g.createRadialGradient(0, 0, 0, 0, 0, 46);
    gl.addColorStop(0, color + 'aa'); gl.addColorStop(1, color + '00');
    g.fillStyle = gl; g.beginPath(); g.arc(0, 0, 46, 0, Math.PI * 2); g.fill();
    g.beginPath();
    if (kind === 'eclipse') {
      const core = g.createRadialGradient(-8, -9, 3, 0, 0, 30);
      core.addColorStop(0, '#c68eff'); core.addColorStop(0.5, '#542b98'); core.addColorStop(1, '#160f43');
      g.arc(0, 0, 29, 0, 2 * Math.PI); g.fillStyle = core; g.fill();
      g.lineWidth = 2; g.strokeStyle = '#ffe6ad'; g.stroke();
      g.beginPath(); g.arc(0, 0, 22, 0.3, Math.PI * 1.4);
      g.quadraticCurveTo(-11, 13, 21, 6); g.fillStyle = '#fff4d7'; g.fill();
      g.beginPath(); g.ellipse(0, 0, 39, 13, -0.5, 0, Math.PI * 2); g.stroke();
      return;
    }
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

const trailMatBase = new THREE.SpriteMaterial({ map: glowTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
export function spawnProjectile(o) {
  const el = Array.isArray(o.el) ? o.el[0] : o.el;
  const enemy = o.team === 'enemy';
  const color = enemy ? '#ff6b8a' : (ELEMENTS[el]?.color || '#ffffff');
  const mat = new THREE.SpriteMaterial({ map: bulletTexture(o.look === 'star' || o.look === 'eclipse' ? o.look : 'orb', color), color: hdr('#ffffff', enemy ? 1.05 : 1.3), transparent: true, depthWrite: false });
  const s = new THREE.Sprite(mat);
  const size = o.size || (o.look === 'eclipse' ? 4 : o.look === 'star' ? 1.1 : 0.9);
  s.scale.setScalar(size);
  const halo = new THREE.Sprite(trailMatBase.clone());
  halo.material.color = hdr(color, 1.4); halo.material.opacity = 0.55;
  halo.scale.setScalar(size * 2.4);
  const g = new THREE.Group(); g.add(halo, s);
  const y0 = (G.world.heightAt(o.x, o.z) || 0) + 1.1;
  g.position.set(o.x, y0, o.z);
  g.visible = !(o.delay > 0);
  G.scene.add(g);
  // 尾（すこし前の位置にうすい光を残す）
  const tg = new THREE.Group();
  const trail = [];
  for (let i = 0; i < 5; i++) {
    const t = new THREE.Sprite(trailMatBase.clone());
    t.material.color = hdr(color, 1.2); t.material.opacity = 0.45 * (1 - i / 5);
    t.scale.setScalar(size * (1.1 - i * 0.16)); t.visible = false;
    tg.add(t); trail.push(t);
  }
  G.scene.add(tg);
  G.projectiles.push({ ...o, obj: g, sprite: s, traveled: 0, y: y0, delay: o.delay || 0, tg, trail, hist: [], color });
}
function removeProjectile(pr) {
  G.scene.remove(pr.obj); G.scene.remove(pr.tg);
  pr.obj.children.forEach((c) => c.material.dispose());
  pr.tg.children.forEach((c) => c.material.dispose());
}
function updateProjectiles(dt) {
  const p = G.player;
  for (let i = G.projectiles.length - 1; i >= 0; i--) {
    const pr = G.projectiles[i];
    if (pr.delay > 0) { pr.delay -= dt; if (pr.delay <= 0) pr.obj.visible = true; else continue; }
    if (pr.homing && !pr.homing.dead && (pr.homing.pid ? G.remotes.has(pr.homing.pid) : G.enemies.has(pr.homing.id))) {
      const dx = pr.homing.x - pr.x, dz = pr.homing.z - pr.z, d = Math.hypot(dx, dz) || 1;
      pr.dx = lerp(pr.dx, dx / d, Math.min(1, dt * 10)); pr.dz = lerp(pr.dz, dz / d, Math.min(1, dt * 10));
      const l = Math.hypot(pr.dx, pr.dz) || 1; pr.dx /= l; pr.dz /= l;
    }
    const step = Math.min(pr.speed * dt, pr.range - pr.traveled);
    pr.x += pr.dx * step; pr.z += pr.dz * step; pr.traveled += step;
    const gy = G.world.heightAt(pr.x, pr.z) + 1.1;
    pr.y = lerp(pr.y, gy, Math.min(1, dt * 8));
    pr.obj.position.set(pr.x, pr.y, pr.z);
    pr.sprite.material.rotation += dt * 8;
    pr.hist.unshift(pr.x, pr.y, pr.z);
    if (pr.hist.length > 33) pr.hist.length = 33;
    pr.trail.forEach((t, k) => {
      const j = (k + 1) * 6;
      if (pr.hist.length > j + 2) { t.visible = true; t.position.set(pr.hist[j], pr.hist[j + 1], pr.hist[j + 2]); }
    });
    let dead = false;
    if (!dead && pr.mine) {
      for (const e of G.enemies.values()) {
        if (e.dead) continue;
        if (Math.hypot(e.x - pr.x, e.z - pr.z) < e.radius + (pr.radius ?? 0.35)) { hitEnemy(e, pr.power, pr.fx || {}); dead = true; break; }
      }
    }
    if (!dead && pr.team === 'enemy' && p && !p.dead) {
      if (Math.hypot(p.x - pr.x, p.z - pr.z) < 0.75) { damagePlayer(pr.power, pr.el); hitSpark(p.x, p.y + 1, p.z, pr.el?.[0]); dead = true; }
    }
    if (dead || pr.traveled >= pr.range) {
      if (!dead) sparkleBurst(pr.x, pr.y, pr.z, pr.color, 4, 2, 0.3, 0.35); // 消えるときも小さくはじける
      removeProjectile(pr);
      G.projectiles.splice(i, 1);
    }
  }
}

// ---------------------------------------------------------------------
//  見た目の演出（部品は fx.js）
// ---------------------------------------------------------------------
export function hitSpark(x, y, z, el, big = false) {
  const color = ELEMENTS[el]?.color || '#ffffff';
  sparkleBurst(x, y, z, color, big ? 12 : 7, big ? 6 : 4.5, big ? 0.5 : 0.38, big ? 0.6 : 0.45);
  // 当たった瞬間の光
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: hdr(color, 2), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  s.position.set(x, y, z);
  addEffect(s, 0.16, (f, dt, k) => { s.scale.setScalar((big ? 3.2 : 2.2) * (0.5 + k)); s.material.opacity = 1 - k; });
}
export function burstFx(x, z, r, el) {
  const color = ELEMENTS[el]?.color || '#ffffff';
  const y = G.world.heightAt(x, z);
  shockwave(x, y, z, r * 1.1, color, 0.5);
  flashDisc(x, y, z, r, color, 0.32);
  sparkleBurst(x, y + 0.6, z, color, Math.round(6 + r * 2), 3 + r, 0.55, 0.5);
}
export function meleeFx(x, z, dx, dz, r, el) {
  const color = ELEMENTS[el]?.color || '#ffffff';
  slash(x, G.world.heightAt(x, z), z, dx, dz, Math.max(2.2, r), color);
}
export function coneFx(x, z, dx, dz, r, ang, el, life = 0.38) {
  const color = ELEMENTS[el]?.color || '#ffffff';
  const g = new THREE.Group(); g.position.set(x, G.world.heightAt(x, z) + 0.2, z); g.rotation.y = -Math.atan2(dz, dx);
  const m = new THREE.Mesh(new THREE.CircleGeometry(r, 24, -ang / 2, ang), new THREE.MeshBasicMaterial({ color: hdr(color, 1.3), transparent: true, opacity: 0.7, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
  m.rotation.x = -Math.PI / 2; m.renderOrder = -1; g.add(m);
  addEffect(g, life, (f, dt, k) => { m.material.opacity = 0.75 * (1 - k); m.scale.setScalar(0.5 + Math.sqrt(k) * 0.6); });
  slash(x, G.world.heightAt(x, z), z, dx, dz, r * 0.9, color, 0.3);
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
  const m = new THREE.Mesh(new THREE.PlaneGeometry(len, width * 1.4), new THREE.MeshBasicMaterial({ map: boltTex[0], color: hdr('#ffffff', 1.6), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  m.geometry.translate(len / 2, 0, 0);
  m.rotation.x = -Math.PI / 2;
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(len, width), new THREE.MeshBasicMaterial({ color: hdr('#ffd93b', 1.3), transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, side: THREE.DoubleSide }));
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
// 浮かぶ文字（ダメージ・回復・おしらせ）。kind で動き方と見た目を変える（描くのは ui.js）
export function floater(x, y, z, text, color = '#fff', big = false, kind = 'info', icon = null) {
  if (G.save?.settings.numbers === false && (kind === 'dmg' || kind === 'resist' || kind === 'crit')) return;
  G.floaters.push({ x, y, z, text, icon, color, big, kind, t: 0, vx: rand(-0.7, 0.7), life: big ? 1.5 : kind === 'dmg' || kind === 'resist' ? 0.85 : 1.15 });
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
    respawn: sp.respawn || 25, respawnT: 0, dead: false, blindT: 0, slowT: 0, stunT: 0, contrib: new Set(),
    baseHp: st.maxHp, shiny: false, reborn: false, tex, hpShowT: 0, bb, phase: 0, summoned: sp.summoned || false, burnT: 0, burn: 0,
  };
  G.scene.add(bb.root);
  e.y = G.world.heightAt(e.x, e.z);
  bb.root.position.set(e.x, e.y, e.z);
  bb.pop = sp.summoned ? 1 : 0;
  if (sp.summoned) poof(e.x, e.y + 0.4, e.z, '#ffffff', 5, 1.2);
  G.enemies.set(e.id, e);
  if (sp.shiny) setShiny(e, true);
  return e;
}
// きらめき個体：金色で大きく、体力が高い。見た目と体力は全員同じになるよう、ホストが決めて伝える
export function setShiny(e, on) {
  if (e.shiny === on) return;
  const k = on ? SHINY.size : 1 / SHINY.size, b = e.bb;
  e.shiny = on;
  const full = e.hp >= e.maxHp;
  e.maxHp = Math.round(e.baseHp * (on ? SHINY.hp : 1));
  if (full) e.hp = e.maxHp;
  b.mat.map = on ? enemyTexture(e.type, e.def, true) : e.tex;
  b.w *= k; b.h *= k; e.h *= k;
}

export function clearEnemies() {
  for (const e of G.enemies.values()) removeEnemy(e);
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
    e.blindT = Math.max(0, e.blindT - dt);
    e.slowT = Math.max(0, e.slowT - dt);
    if (e.stunT > 0) { e.stunT -= dt; continue; }
    if (e.type === 'jadeCore') continue;
    e.atkCd -= dt;
    const leash = e.boss ? 45 : 32;
    let tgt = e.target ? players.find((q) => q.pid === e.target) : null;
    if (e.state === 'return') {
      if (e.boss && (e.phase || e.weakened || e.windup || G.enemies.has(coreId(e)))) resetBoss(e);
      // 帰り道では回復する。岩などに引っかかったら、少し待ってから持ち場へ戻す。
      e.hp = Math.min(e.maxHp, e.hp + e.maxHp * 0.25 * dt);
      e.returnT = (e.returnT || 0) + dt;
      const home = moveEnemyToward(e, e.sx, e.sz, dt, 1.6) < 1;
      if (!home && e.returnT > 12) { e.x = e.sx; e.z = e.sz; e.bb.pop = 1; }
      if (home || e.returnT > 12) { e.returnT = 0; e.state = 'idle'; e.hp = e.maxHp; e.contrib.clear(); }
      continue;
    }
    if (!tgt) {
      e.target = null;
      // 近くのプレイヤーを見つける
      let best = null, bd = e.def.aggro;
      for (const q of players) { const d = Math.hypot(q.x - e.x, q.z - e.z); if (d < bd) { bd = d; best = q; } }
      if (best) {
        // 気づいた！（自分がねらわれたときだけ「！」を出す）
        if (best.pid === G.pid && e.state === 'idle') { floater(e.x, e.y + e.h + 0.4, e.z, '！', '#ffd93b', true, 'alert'); audio.sfx('alert'); }
        e.target = best.pid; tgt = best; e.state = 'chase';
      }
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
    if (e.blindT <= 0 && d <= range && e.atkCd <= 0) enemyAttack(e, tgt);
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
  const nx = (dx || dz) ? dx / d : 1, nz = dz / d;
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

const coreId = boss => boss.id + ':core';

function removeEnemy(e) {
  if (G.player?.target === e) G.player.target = null;
  G.scene.remove(e.bb.root);
  dropBillboard(e.bb);
  G.enemies.delete(e.id);
}

function resetBoss(e) {
  e.phase = 0;
  e.reborn = false;
  e.weakened = false;
  e.windup = 0;
  e.bb.hop = 0;
  const core = G.enemies.get(coreId(e));
  if (core) removeEnemy(core);
  // 呼ばれた手下も一緒に帰る（ボスだけ仕切り直して手下が増えつづけるのを防ぐ）
  for (const o of G.enemies.values()) {
    if (!o.summoned || o.dead || !o.id.startsWith(e.id + ':s')) continue;
    poof(o.x, o.y + 0.4, o.z, '#ffffff', 5, 1.1);
    removeEnemy(o);
  }
  for (const tg of G.telegraphs) if (tg.owner === e) tg.cancelled = true;
}

function summonCore(e, nx, nz) {
  if (e.weakened || G.enemies.has(coreId(e))) return;
  // 優先して手前の横に置き、岩や場外に重なるときは別方向を試す。
  for (let i = 0; i < 8; i++) {
    const a = Math.atan2(nz, nx) + (i + 1) * Math.PI / 4;
    const x = e.x + Math.cos(a) * 5, z = e.z + Math.sin(a) * 5;
    if (!G.world.walkable(x, z) || G.world.obstacles.some(o => Math.hypot(o.x-x, o.z-z) < o.r + 1.3)) continue;
    const core = createEnemy({ id: coreId(e), type: 'jadeCore', x, z, lv: e.lv, summoned: true });
    G.net.broadcast({ t: 'spawn', e: enemySnapshotFull(core) });
    break;
  }
}

function bossAttack(e, tgt, nx, nz) {
  const pw = e.power * (e.weakened ? 0.7 : 1);
  const enraged = e.hp < e.maxHp * 0.4;
  e.phase = (e.phase + 1) % 5;
  e.atkCd = enraged ? 1.5 : 2.2;
  const d = Math.hypot(tgt.x - e.x, tgt.z - e.z);
  if (e.type === 'raishoking' && e.phase === 1) summonCore(e, nx, nz);
  const special = specialAttack(e, tgt, nx, nz, pw, G.world);
  if (special) {
    e.atkCd = special.dl + (special.sweep || 0) + ((special.pulses || 1) - 1) * (special.interval || 0) + (enraged ? 0.45 : 0.85);
    return special;
  }
  if (d < 4 && e.phase % 2 === 0) return { k: 'circle', x: e.x, z: e.z, r: 5.5, dl: 1.1, pw: pw * 1.4 };
  switch (e.phase) {
    case 0:
      // 仮面公の「拾参時」。時計の目盛りのように13方向へ、等間隔に放つ。
      if (e.type === 'nox') return { k: 'fan', x: e.x, z: e.z, dx: nx, dz: nz, n: 13, spr: 360 * 12 / 13, sp: enraged ? 12 : 9, r: 18, pw, dl: 0.85 };
      return { k: 'fan', x: e.x, z: e.z, dx: nx, dz: nz, n: enraged ? 9 : 7, spr: 70, sp: 12, r: 18, pw, dl: 0.5 };
    case 1: {
      // 全員の足元に範囲攻撃
      const ps = playersForAI().filter((q) => Math.hypot(q.x - e.x, q.z - e.z) < 30).map((q) => [q.x, q.z]);
      return { k: 'multi', pts: ps, r: 3.4, dl: 1.3, pw: pw * 1.3 };
    }
    case 2: return { k: 'rect', x: e.x, z: e.z, dx: nx, dz: nz, len: 16, w: 3, dl: 1.0, pw: pw * 1.5 };
    case 3: {
      // 手下を呼ぶ
      let n = 0;
      for (const o of G.enemies.values()) if (o.summoned && o.type !== 'jadeCore' && !o.dead) n++;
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
  if (e) { e.bb.lunge = 1; e.bb.charge = ev.dl || 0.3; if (ev.dx !== undefined && Math.abs(ev.dx) > 0.1) e.bb.face = ev.dx > 0 ? -1 : 1; }
  const bossAtk = !!e?.boss;
  if (ev.move === 'rebirth' && e) {
    for (const tg of G.telegraphs) if (tg.owner === e) tg.cancelled = true; // 前の攻撃は消して、炎の輪だけに集中できるようにする
    e.reborn = true; e.bb.flash = 1;
    lightPillar(e.x, G.world.heightAt(e.x, e.z), e.z, '#ff9a3d', 20, 2.4);
    G.ui.log(`${e.def.name}が灰の中からよみがえる！ 炎の輪から離れよう`, '#ffb36e', 'fire');
    G.flash('#ffb067', 0.35); audio.sfx('boss');
  }
  if (ev.move && !e) return;
  if (ev.move) e.windup = ev.dl + (ev.sweep || 0);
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
    G.telegraphs.push({ t: ev.dl, fire, obj: null, owner: e });
    return;
  }
  const shapes = ev.k === 'multi' ? ev.pts.map(([x, z]) => ({ k: 'circle', x, z, r: ev.r })) : [ev];
  for (const sh of shapes) {
    const obj = telegraphMesh(sh);
    G.scene.add(obj);
    const tg = {
      t: ev.dl, max: ev.dl, obj, sh, owner: e, move: ev.move, pulses: ev.pulses,
      fire: () => {
        if (e) e.windup = 0;
        if (ev.move === 'clock') return; // 回転中に一度だけ判定
        if (ev.move === 'dive') {
          e.x = e.tx = sh.x; e.z = e.tz = sh.z;
          e.bb.hop = 0; e.bb.land = 1; placeUnit(e);
          shockwave(sh.x, e.y, sh.z, sh.r, '#acf2ff');
        }
        const p = G.player;
        if (p && !p.dead && inShape(sh, p.x, p.z, 0.4)) {
          damagePlayer(ev.pw, ev.el);
          if (ev.move === 'gust' && !p.dead) {
            p.moveTo = null;
            p.gust = { dx: ev.dx, dz: ev.dz, t: 0.4 };
          }
        }
        if (ev.move === 'plume' || ev.move === 'cross') lightPillar(sh.x, G.world.heightAt(sh.x, sh.z), sh.z, '#ff8a3d', 6, 0.3);
        if (ev.move === 'storm') lightPillar(sh.x, G.world.heightAt(sh.x, sh.z), sh.z, '#ffe358', 11, 0.34);
        if (sh.k === 'rect') {
          // 直線攻撃は線にそって光る
          for (let s = 1; s < sh.len; s += 2.5) burstFx(sh.x + sh.dx * s, sh.z + sh.dz * s, sh.w * 0.6, ev.el?.[0]);
        } else burstFx(sh.x, sh.z, sh.r || 2, ev.el?.[0]);
        if (bossAtk && p && Math.hypot(p.x - sh.x, p.z - sh.z) < 18 && (!ev.move || sh === shapes[0])) {
          G.shake(0.35); audio.sfx('boom');
        }
      },
    };
    if (ev.pulses > 1) tg.interval = ev.interval || 1;
    if (ev.move === 'storm') {
      obj.userData.mat.uniforms.uColor.value.set('#ff9324');
    }
    G.telegraphs.push(tg);
  }
}

export function inShape(sh, x, z, pad) {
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
  if (sh.k === 'circle') geo = new THREE.CircleGeometry(sh.r, 48);
  else if (sh.k === 'cone') geo = new THREE.CircleGeometry(sh.r, 28, -sh.ang / 2, sh.ang);
  else { geo = new THREE.PlaneGeometry(sh.len, sh.w); geo.translate(sh.len / 2, 0, 0); }
  const mat = telegraphMaterial(sh.k === 'rect' ? 'rect' : 'circle', sh.k === 'rect' ? [sh.len, sh.w] : [sh.r, 0]);
  const m = new THREE.Mesh(geo, mat);
  m.rotation.x = -Math.PI / 2; m.renderOrder = -1;
  g.add(m);
  if (sh.move === 'clock') {
    // 金の長針を危険範囲と一緒に回転させる。
    const tex = canvasTexture('clockHand', 1024, 128, ctx => {
      ctx.beginPath();
      for (const [x,y] of [[0,64],[160,38],[730,55],[825,8],[1015,64],[825,120],[730,73],[160,90]]) ctx.lineTo(x,y);
      ctx.closePath();
      ctx.fillStyle = '#ffdf83'; ctx.fill();
      ctx.strokeStyle = '#602744'; ctx.lineWidth = 6; ctx.stroke();
      ctx.beginPath(); ctx.arc(835,64,27,0,2*Math.PI);
      ctx.fillStyle = '#943358'; ctx.fill(); ctx.stroke();
    });
    const hand = new THREE.Mesh(geo.clone(), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false }));
    hand.rotation.x = -Math.PI / 2;
    g.add(hand);
  }
  if (sh.k !== 'circle') g.rotation.y = -Math.atan2(sh.dz, sh.dx);
  g.userData.mat = mat;
  return g;
}
function updateTelegraphs(dt) {
  for (let i = G.telegraphs.length - 1; i >= 0; i--) {
    const tg = G.telegraphs[i];
    tg.t -= dt;
    if (tg.obj) {
      const k = clamp(1 - tg.t / tg.max, 0, 1);
      const u = tg.obj.userData.mat.uniforms;
      u.uProg.value = k; u.uTime.value = G.save?.settings.reduceMotion ? 0 : G.t;
    }
    const e = tg.owner;
    // 予告を出した敵がたおれたら、その攻撃も消える
    const cancelled = tg.cancelled || (e && (e.dead || (e.boss && e.state === 'return') || G.enemies.get(e.id) !== e));
    if (!cancelled) {
      if (tg.move === 'dive') {
        const k = clamp(1 - tg.t / tg.max, 0, 1);
        const glide = Math.pow(k, 4);
        e.bb.hop = G.save.settings.reduceMotion ? 0 : Math.sin(k * Math.PI) * 5;
        e.x = e.tx = lerp(tg.sh.fromX, tg.sh.x, glide);
        e.z = e.tz = lerp(tg.sh.fromZ, tg.sh.z, glide);
        placeUnit(e);
      }
      if (tg.t > 0) continue;
      if (tg.move === 'clock') {
        const sh = tg.sh, p = G.player;
        tg.obj.rotation.y = -turnHand(sh, -tg.t);
        if (!tg.hit && p && !p.dead && inShape(sh, p.x, p.z, 0.4)) {
          damagePlayer(sh.pw, sh.el);
          tg.hit = true;
        }
        if (-tg.t < sh.sweep) continue;
      }
      tg.fire();
      if (tg.pulses > 1) {
        tg.pulses--;
        tg.t += tg.interval; tg.max = tg.interval;
        continue;
      }
    }
    if (cancelled && tg.move === 'dive') e.bb.hop = 0;
    if (tg.obj) { G.scene.remove(tg.obj); disposeObj(tg.obj); }
    G.telegraphs.splice(i, 1);
  }
}

// ホスト側：敵にダメージを入れる
export function applyEnemyDamage(e, v, fx, pid) {
  if (!e || e.dead || !(v >= 0)) return;
  e.hp -= v;
  e.hpShowT = 5;
  if (pid) e.contrib.add(pid);
  if (e.type === 'jadeCore') fx = { burn: fx?.burn };
  if (fx?.blind) e.blindT = Math.max(e.blindT, Math.min(4, fx.blind));
  if (fx?.slow) e.slowT = 1.5;
  if (fx?.stun) e.stunT = Math.max(e.stunT, e.boss ? fx.stun * 0.5 : fx.stun);
  if (fx?.burn) { e.burnT = 3; e.burn = fx.burn; }
  if (e.type !== 'jadeCore' && !e.target && pid && e.state !== 'return') { e.target = pid; e.state = 'chase'; }
  if (e.hp <= 0 && e.type === 'fenix' && !e.reborn) return rebirth(e);
  if (e.hp <= 0) {
    e.hp = 0;
    const ev = { t: 'kill', e: e.id, by: [...e.contrib], type: e.type, lv: e.lv, x: e.x, z: e.z, ...(e.shiny && { shiny: 1 }) };
    G.net.broadcast(ev);
    onEnemyKilled(ev);
  }
}

// 不死鳥は一度だけ、灰の中からよみがえる。炎の輪から離れる時間をつくる
function rebirth(e) {
  e.reborn = true; e.phase = 0;
  e.hp = Math.round(e.maxHp * 0.35);
  e.burnT = e.stunT = e.blindT = 0; e.atkCd = 3.6;
  const ev = { move: 'rebirth', k: 'circle', x: e.x, z: e.z, r: 8.5, dl: 2.4, pw: e.power * 1.9, e: e.id, el: e.def.el };
  G.net.broadcast({ t: 'eatk', ...ev });
  spawnEnemyAttack(ev);
}

function respawnEnemy(e) {
  if (e.boss) resetBoss(e);
  setShiny(e, shinyRoll(e.type));
  e.dead = false; e.hp = e.maxHp; e.x = e.sx; e.z = e.sz; e.state = 'idle'; e.target = null; e.contrib.clear();
  e.bb.root.visible = true; e.bb.mat.opacity = 1; e.stunT = 0; e.blindT = 0; e.slowT = 0; e.windup = 0;
  resetEnemyLook(e);
  G.net.broadcast({ t: 'spawn', e: enemySnapshotFull(e) });
}

export function onEnemyKilled(ev) {
  const e = G.enemies.get(ev.e);
  if (e) {
    if (e.boss) resetBoss(e);
    e.dead = true; e.hp = 0; e.respawnT = e.respawn; e.target = null;
    e.dieT = 0.6;
    e.bb.flash = 1;
    const y0 = G.world.heightAt(e.x, e.z);
    poof(e.x, y0 + e.h * 0.4, e.z, '#ffffff', e.boss ? 16 : 7, e.radius * 1.6);
    sparkleBurst(e.x, y0 + e.h * 0.5, e.z, ELEMENTS[e.def.el[0]]?.color || '#fff', e.boss ? 40 : 14, 5, 0.8);
    if (e.boss) { shockwave(e.x, y0 + 0.2, e.z, 14, '#ffd36e', 1.1); lightPillar(e.x, y0, e.z, '#ffe9a8', 22, 2.2); }
    if (G.player?.target === e) G.player.target = null;
    const p = G.player;
    if (p && Math.hypot(p.x - e.x, p.z - e.z) < 30) audio.sfx('kill');
  }
  if (ev.type === 'jadeCore') {
    const king = [...G.enemies.values()].find(o => o.type === 'raishoking' && coreId(o) === ev.e);
    if (king && !king.dead) {
      king.weakened = true;
      for (const tg of G.telegraphs) if (tg.owner === king && tg.move === 'storm') tg.cancelled = true;
      G.ui.log('翠晶を破壊！ 雷の床が消え、雷晶キングの攻撃力が30%下がった！', '#8ff0c4');
      shockwave(ev.x, G.world.heightAt(ev.x, ev.z), ev.z, 5, '#77ffcb');
    }
    return;
  }
  if (!ev.by.includes(G.pid)) return;
  const shiny = ev.shiny === 1 && !ENEMIES[ev.type].boss;
  // 報酬（倒すのに関わった人それぞれがもらう）
  const p = G.player;
  const st = enemyStats(ev.type, ev.lv);
  const def = ENEMIES[ev.type];
  let exp = Math.round(st.exp * (shiny ? SHINY.exp : 1) * (1 + (p.st.expUp || 0)));
  if (p.cs.lv - ev.lv > 5) exp = Math.round(exp * 0.3);
  const near = [...G.remotes.values()].some((r) => Math.hypot(r.x - p.x, r.z - p.z) < 22);
  if (near) exp = Math.round(exp * (1 + p.st.partyExp));
  gainExp(exp);
  const silver = Math.round(ev.lv * rand(2, 5) * (def.boss ? 12 : shiny ? SHINY.silver : 1) * (1 + (p.st.silverUp || 0)));
  G.save.silver += silver;
  const got = [], gotIcons = [];
  for (const [item, ch] of Object.entries(def.drops || {})) {
    if (Math.random() < ch) {
      const n = def.boss ? 1 + Math.floor(Math.random() * 2) : 1;
      const id = ITEMS[item].base ? materialId(item, rollRank(G.world.def.zone)) : item;
      if (ITEMS[id].base) gainResource(id, n);
      else addItem(id, n);
      got.push(`${ITEMS[id].name}×${n}`);
      gotIcons.push(ITEMS[id].icon);
    }
  }
  if (shiny) for (const [id, n] of Object.entries(shinyLoot(ev.type, G.world.def.zone))) {
    gainResource(id, n); got.push(`${ITEMS[id].name}×${n}`); gotIcons.push(ITEMS[id].icon);
  }
  if (Math.random() < 0.06 && !def.boss) { addItem('potion', 1); got.push('回復薬'); gotIcons.push('potion'); }
  if (hasEl(p.ch.elements, '闇')) healPlayer(Math.round(p.st.maxHp * 0.05), true);
  const gy = G.world.heightAt(ev.x, ev.z);
  floater(ev.x, gy + 2.5, ev.z, `+${exp} EXP`, '#c9b6ff', false, 'exp');
  // 手に入れたものがバッグへ飛んでいく
  G.ui.fly?.(ev.x, gy + 1.2, ev.z, 'silver', 'silver');
  gotIcons.forEach((ic, i) => setTimeout(() => G.ui.fly?.(ev.x, gy + 1.2, ev.z, ic, 'bag'), 120 + i * 110));
  if (gotIcons.length) setTimeout(() => audio.sfx('pickup'), 200);
  else audio.sfx('coin');
  G.ui.log(`${def.name} Lv${ev.lv} をたおした　+${exp}EXP +${silver}シルバー ${got.join(' ')}`, def.boss ? '#ffd36e' : '#ffffff');
  G.ui.tut?.('kill');
  const before = familiarity(G.save, ev.type);
  record('kill', ev.type);
  if (def.boss) record('boss', ev.type);
  if (shiny) {
    record('shiny', ev.type);
    G.ui.banner(`きらめく${def.name}をたおした！`, '素材をたくさん落とした', 'gold');
    lightPillar(ev.x, gy, ev.z, '#ffe28a', 14, 1.6); G.flash('#fff1b8', 0.3); audio.sfx('unlock');
  }
  const stars = familiarity(G.save, ev.type);
  if (stars > before) {
    G.ui.toast(`${def.name}にくわしくなった！ ${'★'.repeat(stars)}　与えるダメージ +${Math.round(stars * FAMILIAR_BONUS * 100)}%`, 'good');
    G.ui.log(`いきもの図鑑：${def.name} ${'★'.repeat(stars)}（${familiarSteps(ev.type)[stars - 1]}体）`, '#ffe08a', 'paw');
  }
  if (def.boss) {
    G.ui.banner(`${def.name} 撃破！`, '絆の結晶を手にいれた', 'gold');
    G.flash('#fff4d0', 0.55);
    G.shake(0.6);
    audio.sfx('levelup');
  }
}

// 敵の見た目をもとにもどす（復活・再出現のとき）
export function resetEnemyLook(e) {
  const b = e.bb;
  b.root.visible = true; b.mat.opacity = 1; b.shadow.material.opacity = 1;
  b.sprite.position.set(0, 0, 0); b.mat.rotation = 0; b.flash = 0; b.hurt = 0; b.charge = 0;
  b.pop = 1;
  poof(e.x, G.world.heightAt(e.x, e.z) + 0.4, e.z, '#ffffff', 5, 1.1);
}

export function gainExp(v) {
  const p = G.player, cs = p.cs;
  if (cs.lv >= MAX_LV) return;
  cs.exp += v;
  let up = false;
  while (cs.lv < MAX_LV && cs.exp >= expNeed(cs.lv)) { cs.exp -= expNeed(cs.lv); cs.lv++; up = true; }
  if (up) {
    const frac = p.hp / p.st.maxHp;
    p.st = ownStats(p.ch, cs);
    p.hp = Math.max(p.hp, Math.round(p.st.maxHp * frac));
    p.hp = p.st.maxHp; p.en = p.st.maxEn;
    floater(p.x, p.y + p.bb.h + 0.8, p.z, `LEVEL UP!`, '#ffd36e', true, 'level');
    lightPillar(p.x, p.y, p.z, '#ffd36e', 16, 1.8);
    shockwave(p.x, p.y + 0.15, p.z, 6, '#ffe9a8', 0.8);
    sparkleBurst(p.x, p.y + 1.2, p.z, '#ffe08a', 28, 4.5, 1.1);
    p.bb.pop = 0.6;
    G.flash('#fff1c4', 0.35);
    audio.sfx('levelup');
    G.ui.levelUp?.(cs.lv);
    record('level');
    G.ui.log(`${p.ch.short} が Lv${cs.lv} になった！　HP・エネルギー全回復`, '#ffd36e');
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
// 採取のボーナス分も含めて入手1回につき1度。倉庫の出し入れや売買では発動させない。
export function gainResource(id, n = 1) {
  addItem(id, n);
  const p = G.player, ps = p?.kit.passive;
  if (n > 0 && ps?.kind === 'healOnResource' && !p.dead) healPlayer(ps.amount, true);
}
export function countItem(id, inTown) {
  return usableCount(ITEMS, G.save, id, inTown);
}
export function spendItems(cost, inTown) {
  const plan = payment(ITEMS, G.save, cost, inTown);
  if (!plan) return false;
  for (const [where, entries] of Object.entries(plan)) {
    for (const [id, amount] of Object.entries(entries)) addItem(id, -amount, where);
  }
  return true;
}

function startGather(p, n) {
  if (n.charges <= 0) { G.ui.toast('もう採れない（しばらくすると戻る）', 'warn'); audio.sfx('error'); return; }
  if (p.cs.lv < n.def.lv) { G.ui.toast(`${n.def.name}は Lv${n.def.lv} 以上で採取できます`, 'warn'); audio.sfx('error'); return; }
  p.channel = { kind: 'gather', t: 0, dur: 1.8, node: n };
  p.bb.face = n.x >= p.x ? 1 : -1;
}
function finishGather(p, n) {
  p.channel = null;
  if (n.charges <= 0) return;
  let amt = 1;
  if (Math.random() < p.st.gatherBonus + (mealOf(G.save) === 'stew' ? 0.25 : 0)) amt++;
  if (Math.random() < 0.2) amt++;
  const id = materialId(n.def.item, rollRank(G.world.def.zone));
  gainResource(id, amt);
  const it = ITEMS[id];
  const ny = G.world.heightAt(n.x, n.z);
  floater(n.x, ny + 2, n.z, `${it.rank} +${amt}`, '#ffffff', true, 'loot', it.icon);
  sparkleBurst(n.x, ny + 1, n.z, '#bff3df', 12, 3.5, 0.7);
  audio.sfx('gather');
  G.ui.fly?.(n.x, ny + 1, n.z, it.icon, 'bag');
  G.ui.tut?.('gather');
  record('gather', n.def.item, amt);
  G.ui.log(`${it.name} を ${amt}個 採取した`, '#bff3df', it.icon);
  if (G.net.authority) applyGather(n.id);
  else { setNode(n.id, n.charges - 1); G.net.toHost({ t: 'gather', n: n.id }); }
  // まだ残っていたら続けて採取
  if (n.charges > 0) p.gatherNode = n;
}
// 残り回数を入れる。0になったら戻る時刻も決めておく（ホストを引きついだときにも使う）
export function setNode(id, charges) {
  const n = Number.isInteger(id) ? G.world.nodes[id] : null;
  if (!n || !Number.isFinite(charges)) return;
  n.charges = clamp(Math.floor(charges), 0, n.max);
  if (n.charges > 0) n.respawnAt = 0;
  else n.respawnAt ||= G.t + NODE_REST;
}
export function applyGather(id) {
  const n = Number.isInteger(id) ? G.world.nodes[id] : null;
  if (!n || n.charges <= 0) return;
  setNode(id, n.charges - 1);
  G.net.broadcast({ t: 'node', n: id, c: n.charges });
}
function updateNodes() {
  if (!G.net.authority) return;
  for (const n of G.world.nodes) {
    if (n.charges <= 0 && n.respawnAt && G.t > n.respawnAt) { setNode(n.id, n.max); G.net.broadcast({ t: 'node', n: n.id, c: n.charges }); }
  }
}

// ---------------------------------------------------------------------
//  他のプレイヤー
// ---------------------------------------------------------------------
const MAX_REMOTES = 40;
export function upsertRemote(raw) {
  const s = cleanState(raw);
  if (!s || s.pid === G.pid || (!G.remotes.has(s.pid) && G.remotes.size >= MAX_REMOTES)) return;
  let r = G.remotes.get(s.pid);
  const ch = charById(s.c) || CHARACTERS[0];
  if (!r || r.c !== s.c) {
    if (r) dropBillboard(r.bb);
    const tx = G.charTex.get(ch.id);
    const bb = makeBillboard(tx.tex, ch.height || 2.6, tx.aspect, '#5fd38a');
    G.scene.add(bb.root);
    bb.pop = 1;
    if (G.world) poof(s.x, G.world.heightAt(s.x, s.z) + 0.4, s.z, '#ffffff', 6, 1.3);
    r = { pid: s.pid, c: s.c, ch, bb, x: s.x, z: s.z, tx: s.x, tz: s.z, name: s.n || '???', lv: s.lv, hp: s.hp, mhp: s.mhp, dead: false, seen: G.t };
    if (tx.right) bb.facingTextures = tx;
    r.h = bb.h; r.radius = 0.65; r.y = G.world.heightAt(s.x, s.z);
    r.kit = kitOf(ch);
    G.remotes.set(s.pid, r);
    if (s.n) G.ui.log(`${s.n} さん（${ch.short}）がやってきた`, '#7cf0a8');
  }
  const lv = Math.max(1, Math.min(MAX_LV, s.lv | 0)), stars = Math.max(0, Math.min(AWAKEN.length, s.stars | 0));
  if (!r.st || lv !== r.lv || stars !== r.stars) r.st = calcStats(ch, { lv, stars });
  r.lv = lv; r.stars = stars;
  r.tx = s.x; r.tz = s.z; r.hp = s.hp; r.maxHp = r.mhp = s.mhp; r.name = s.n || r.name; r.ti = s.ti || ''; r.dead = !!s.d; r.mv = s.m; r.f = s.f; r.seen = G.t;
  r.bb.hop = clamp(Number(s.lift) || 0, 0, 1.6);
  r.def = { name: r.name, el: ch.elements };
}
export function removeRemote(pid, quiet) {
  const r = G.remotes.get(pid);
  if (!r) return;
  dropBillboard(r.bb);
  G.remotes.delete(pid);
  G.pvp?.room?.leave(pid);
  if (G.player?.target?.pid === pid) G.player.target = null;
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
    r.bb.ring.material.color.set(r.bb.hop > 0 && r.kit.e?.acts[0].kind === 'float' ? '#ffe778' : G.pvp.canAttack(r.pid) ? '#ff4766' : '#5fd38a');
    r.bb.mat.opacity = r.dead ? 0.4 : 1;
    animateBillboard(r.bb, dt, moving, G.t + r.x, 1);
    if (G.net.authority && G.t - r.seen > 8) removeRemote(r.pid);
  }
}

// 他の人のスキル（見た目だけ。フィールドは自分にも効く）
export function remoteCast(raw) {
  const c = cleanCast(raw);
  if (!c) return;
  c.from = raw.from;
  const r = G.remotes.get(c.from);
  if (r) { r.bb.lunge = 1; if (Math.abs(c.dx || 0) > 0.1) r.bb.face = c.dx > 0 ? 1 : -1; }
  switch (c.k) {
    case 'dash': sparkleBurst(c.x, G.world.heightAt(c.x, c.z) + 0.8, c.z, '#a6ed78', 12, 4, 0.42, 0.48); break;
    case 'train': runTrain(c); break;
    case 'ride': runTrain(c, () => G.remotes.get(c.from)); break;
    case 'float': shockwave(c.x, G.world.heightAt(c.x, c.z), c.z, 2.3, '#ffe778'); break;
    case 'shot': spawnProjectile({ x: c.x, z: c.z, dx: c.dx, dz: c.dz, speed: c.sp, range: c.r, power: 0, mine: false, el: c.el, look: c.look }); break;
    case 'barrage': {
      const base = Math.atan2(c.dz, c.dx), spr = (c.spr * Math.PI) / 180;
      for (let i = 0; i < c.n; i++) { const a = base - spr / 2 + (spr * i) / Math.max(1, c.n - 1); spawnProjectile({ x: c.x, z: c.z, dx: Math.cos(a), dz: Math.sin(a), speed: c.sp, range: c.r, power: 0, mine: false, el: c.el, look: c.look, delay: i * 0.03 }); }
      break;
    }
    case 'melee': meleeFx(c.x, c.z, c.dx, c.dz, c.r, c.el); break;
    case 'cone': coneFx(c.x, c.z, c.dx, c.dz, c.r, c.ang, c.el); break;
    case 'blind': eclipseFx(c.x, c.z, c.r); break;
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
  return { id: e.id, type: e.type, lv: e.lv, x: +e.x.toFixed(2), z: +e.z.toFixed(2), sx: e.sx, sz: e.sz, hp: Math.round(e.hp), dead: e.dead, blindT: e.blindT, summoned: e.summoned, respawn: e.respawn, respawnT: e.dead ? +e.respawnT.toFixed(1) : 0, weakened: e.weakened, phase: e.phase, shiny: e.shiny, reborn: e.reborn };
}
export function enemySnapshots() {
  const out = [];
  for (const e of G.enemies.values()) out.push([e.id, +e.x.toFixed(2), +e.z.toFixed(2), Math.round(e.hp), e.dead ? 1 : 0, e.stunT > 0 ? 1 : 0, e.bb.face, +e.blindT.toFixed(2), ...(e.boss ? [e.phase, !!e.weakened, e.state === 'return'] : [])]);
  return out;
}
export function applyEnemySnapshots(rows) {
  if (!Array.isArray(rows)) return;
  const list = rows.filter((r) => Array.isArray(r) && typeof r[0] === 'string' && [r[1], r[2], r[3]].every(Number.isFinite));
  const ids = new Set(list.map((r) => r[0]));
  for (const [id, e] of G.enemies) if (!ids.has(id)) removeEnemy(e);
  for (const [id, x, z, hp, dead, stun, face, blindT = 0, phase, weakened, returning] of list) {
    const e = G.enemies.get(id);
    if (!e) continue;
    e.tx = x; e.tz = z;
    if (e.boss) {
      if (returning && e.state !== 'return') resetBoss(e);
      e.phase = phase || 0; e.weakened = !!weakened;
      e.state = returning ? 'return' : 'idle';
    }
    if (!e.dead && dead) { e.dead = true; e.dieT = 0.6; e.respawnT = e.respawn; }
    if (e.dead && !dead) { e.dead = false; e.x = x; e.z = z; resetEnemyLook(e); }
    if (hp < e.hp - 0.5) e.hpShowT = 4;
    e.hp = hp; e.stunned = !!stun; e.blindT = blindT; e.bb.face = face;
  }
}
// ホストから届いた「敵があらわれた」
export function applySpawn(raw) {
  const s = cleanEnemy(raw);
  if (!s) return;
  const e = G.enemies.get(s.id) || createEnemy(s);
  if (e.type !== s.type) return;
  setShiny(e, s.shiny);
  e.dead = false; e.hp = s.hp; e.x = e.tx = s.x; e.z = e.tz = s.z; e.stunned = false; e.blindT = 0; e.dieT = 0; e.respawnT = 0;
  resetEnemyLook(e);
}
export function replaceEnemies(rows) {
  if (!Array.isArray(rows)) return;
  clearEnemies();
  for (const raw of rows.slice(0, 200)) {
    const s = cleanEnemy(raw);
    if (!s) continue;
    const e = createEnemy({ id: s.id, type: s.type, x: s.x, z: s.z, lv: s.lv, summoned: s.summoned, respawn: s.respawn, shiny: s.shiny });
    e.reborn = s.reborn;
    e.phase = s.phase || 0; e.weakened = !!s.weakened;
    e.sx = s.sx; e.sz = s.sz; e.hp = s.hp; e.dead = s.dead; e.blindT = s.blindT; e.respawnT = s.dead ? s.respawnT || s.respawn : 0;
    if (e.dead) e.bb.root.visible = false;
  }
}

const blindColor = new THREE.Color('#7747bd');
function updateEnemyVisuals(dt) {
  const auth = G.net.authority;
  for (const e of G.enemies.values()) {
    if (!auth && !e.dead) {
      const ox = e.x, oz = e.z;
      const k = Math.min(1, dt * 8);
      e.x = lerp(e.x, e.tx, k); e.z = lerp(e.z, e.tz, k);
      e.moving = Math.hypot(e.x - ox, e.z - oz) > dt * 0.3;
    }
    e.windup = Math.max(0, (e.windup || 0) - dt);
    e.hpShowT = Math.max(0, e.hpShowT - dt);
    if (e.dead) {
      if (!auth) e.respawnT = Math.max(0, e.respawnT - dt);
      if (e.dieT > 0) {
        // やられた：白く光って、ぺしゃんとつぶれながら消える
        e.dieT -= dt;
        const k = 1 - Math.max(0, e.dieT / 0.6);
        const b = e.bb;
        b.flash = Math.max(0, b.flash - dt * 4);
        const c = 1 + b.flash * 1.5;
        b.mat.color.setRGB(c, c, c);
        b.mat.opacity = Math.max(0, 1 - k * k);
        b.sprite.scale.set(b.w * b.face * (1 + k * 0.5), b.h * Math.max(0.05, 1 - k * 0.85), 1);
        b.mat.rotation = 0;
        b.shadow.material.opacity = 1 - k;
        if (e.dieT <= 0) b.root.visible = false;
      }
      if (e.summoned && auth && e.dieT <= 0) removeEnemy(e);
      continue;
    }
    e.y = G.world.heightAt(e.x, e.z);
    e.bb.root.position.set(e.x, e.y, e.z);
    e.bb.hlT = G.hover?.obj === e || G.player?.target === e ? 1 : 0;
    animateBillboard(e.bb, dt, e.moving, G.t + e.sx, 0.8);
    if (e.blindT > 0) e.bb.mat.color.multiplyScalar(0.65).lerp(blindColor, 0.4);
    if (e.stunT > 0 || e.stunned) e.bb.mat.rotation = Math.sin(G.t * 20) * 0.08;
    if (e.shiny && !G.save.settings.reduceMotion && (e.glitT = (e.glitT || 0) - dt) <= 0) {
      e.glitT = 0.32;
      sparkleBurst(e.x + rand(-0.6, 0.6), e.y + rand(0.3, 1) * e.h, e.z, '#ffe27a', 2, 1.1, 0.7, 0.5);
    }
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
  updateTrains(dt);
  updateTelegraphs(dt);
  updateFields(dt);
  updateEffects(dt);
  updateNodes();
  for (let i = G.floaters.length - 1; i >= 0; i--) { const f = G.floaters[i]; f.t += dt; if (f.t > (f.life || 1)) G.floaters.splice(i, 1); }
}

export function clearTransient() {
  for (const pr of G.projectiles) removeProjectile(pr);
  for (const f of [...G.effects, ...G.fields]) { G.scene.remove(f.obj); disposeObj(f.obj); }
  for (const t of G.telegraphs) if (t.obj) { G.scene.remove(t.obj); disposeObj(t.obj); }
  G.projectiles = []; G.trains = []; G.effects = []; G.fields = []; G.telegraphs = []; G.floaters = [];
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
  if (G.player && G.player.ch.id === ch.id) { G.player.st = ownStats(ch, cs); }
  writeSave();
  return null;
}
export function tryCraft(r) {
  if (!spendItems(r.cost, true)) return '素材が足りません';
  addItem(r.out, r.n);
  G.ui.tut?.('craft');
  record('craft');
  writeSave();
  return null;
}
// お守りを作る・強くする。はじめて作ったときは、そのまま身につける
export function tryCharm(id) {
  const lv = charmLv(G.save, id), step = Object.hasOwn(CHARMS, id) ? charmCost(id, lv) : null;
  if (!step) return 'これ以上強くできません';
  if (G.save.silver < step.silver) return 'シルバーが足りません';
  if (!spendItems(step.cost, true)) return '素材が足りません';
  G.save.silver -= step.silver;
  (G.save.charms ??= {})[id] = lv + 1;
  G.save.charm ||= id;
  refreshStats();
  record('charm');
  writeSave();
  return null;
}
export function wear(id) {
  if (id && !charmLv(G.save, id)) return;
  G.save.charm = id;
  refreshStats(); writeSave();
}
export { RECIPES, ZONE_LABEL };
