// ほかのプレイヤーから届いたデータの点検。P2Pなので、こわれた値や古い版の値が来ても
// 自分のゲームが止まらないように、数・文字・範囲をここで必ずそろえる。
import { CHARACTERS, ENEMIES } from './data.js';
import { titleOf } from './journal.js';

const WORLD = 400;      // 島の外まで含めた座標の上限
export const HIT_CAP = 5000; // 1回のダメージの上限
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const fin = (v) => typeof v === 'number' && Number.isFinite(v);
const num = (v, min, max, fallback = 0) => (fin(v) ? Math.min(max, Math.max(min, v)) : fallback);
const at = (d) => isObj(d) && fin(d.x) && fin(d.z) && Math.abs(d.x) <= WORLD && Math.abs(d.z) <= WORLD;
export const text = (v, max) => (typeof v === 'string' ? v : '').replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '').slice(0, max);
export const validPid = (pid) => typeof pid === 'string' && /^[a-z0-9]{1,12}$/.test(pid);

// 位置・HPなどの状態。直せない（位置がない）ものは null
export function cleanState(d) {
  if (!at(d) || !validPid(d.pid)) return null;
  const mhp = Math.round(num(d.mhp, 1, 1e6, 1));
  return {
    pid: d.pid, n: text(d.n, 12) || 'たびびと',
    c: CHARACTERS.some((ch) => ch.id === d.c) ? d.c : CHARACTERS[0].id,
    x: d.x, z: d.z, f: d.f < 0 ? -1 : 1, hp: Math.round(num(d.hp, 0, mhp, mhp)), mhp,
    lv: Math.floor(num(d.lv, 1, 99, 1)), stars: Math.floor(num(d.stars, 0, 99, 0)),
    ...(typeof d.ti === 'string' && titleOf(d.ti) && { ti: d.ti }),
    lift: num(d.lift, 0, 1.6), d: d.d ? 1 : 0, m: d.m ? 1 : 0,
  };
}

// 敵へのダメージと効果
export function cleanHit(v, fx) {
  const f = isObj(fx) ? fx : {}, out = {};
  if (f.stun > 0) out.stun = num(f.stun, 0, 4);
  if (f.blind > 0) out.blind = num(f.blind, 0, 4);
  if (f.slow > 0) out.slow = num(f.slow, 0, 1);
  if (f.burn > 0) out.burn = Math.round(num(f.burn, 0, 2000));
  return { v: Math.round(num(v, 0, HIT_CAP)), fx: out };
}

const CASTS = ['dash', 'float', 'train', 'ride', 'shot', 'barrage', 'melee', 'cone', 'blind', 'circle', 'beam', 'field'];
const LOOKS = ['star', 'eclipse'];
const ELS = ['氷', '電', '火', '草', '水', '飛', '光', '闇'];
// スキルの見た目（長すぎるビームや何千発もの弾で重くならないようにする）
export function cleanCast(d) {
  if (!at(d) || !CASTS.includes(d.k)) return null;
  const out = {
    k: d.k, x: d.x, z: d.z, dx: num(d.dx, -1, 1), dz: num(d.dz, -1, 1), r: num(d.r, 0.5, 40, 4),
    sp: num(d.sp, 1, 60, 22), w: num(d.w, 0.2, 12, 2), d: num(d.d, 0.1, 15, 1), ang: num(d.ang, 0.1, 6.3, 1.4),
    n: Math.floor(num(d.n, 1, 24, 1)), spr: num(d.spr, 0, 360),
  };
  if (d.k === 'train' || d.k === 'ride') { out.r = num(d.r, 1, 50, 50); out.d = num(d.d, 0.05, 3, 1.8); }
  if (LOOKS.includes(d.look)) out.look = d.look;
  if (ELS.includes(d.el)) out.el = d.el;
  if (d.k === 'field') {
    const b = isObj(d.buff) ? d.buff : {};
    out.buff = { speed: num(b.speed, 1, 2, 1), revive: num(b.revive, 0, 0.6) };
  }
  return out;
}

// 敵のくわしい情報（参加したとき・あらわれたとき）
export function cleanEnemy(s) {
  if (!at(s) || !Object.hasOwn(ENEMIES, s.type) || typeof s.id !== 'string' || !s.id || s.id.length > 80) return null;
  return {
    id: s.id, type: s.type, x: s.x, z: s.z, sx: num(s.sx, -WORLD, WORLD, s.x), sz: num(s.sz, -WORLD, WORLD, s.z),
    lv: Math.floor(num(s.lv, 1, 99, 1)), hp: num(s.hp, 0, 1e9, 1), dead: !!s.dead, summoned: !!s.summoned,
    blindT: num(s.blindT, 0, 4), respawn: num(s.respawn, 1, 3600, 25), respawnT: num(s.respawnT, 0, 3600),
    phase: Math.floor(num(s.phase, 0, 4)), weakened: !!s.weakened, shiny: s.shiny === true && !ENEMIES[s.type].boss, reborn: s.reborn === true,
  };
}

const ATTACKS = ['shot', 'fan', 'multi', 'circle', 'cone', 'rect'];
export function validAttack(ev) {
  if (!at(ev) && !(isObj(ev) && ev.k === 'multi')) return false;
  if (!ATTACKS.includes(ev.k) || !fin(ev.pw) || ev.pw < 0 || ev.pw > 1e5 || !(ev.dl > 0 && ev.dl < 20)) return false;
  for (const k of ['dx', 'dz', 'r', 'len', 'w', 'ang', 'sp', 'spr', 'sweep', 'interval', 'start', 'fromX', 'fromZ']) {
    if (ev[k] !== undefined && !fin(ev[k])) return false;
  }
  if (ev.move === 'dive' && !(fin(ev.fromX) && fin(ev.fromZ))) return false;
  if (ev.move === 'clock' && !(fin(ev.start) && ev.sweep > 0)) return false;
  if (ev.k === 'fan' && !(ev.n >= 1 && ev.n <= 40)) return false;
  if (ev.pulses !== undefined && !(ev.pulses >= 1 && ev.pulses <= 30)) return false;
  if (ev.k === 'multi') return Array.isArray(ev.pts) && ev.pts.length <= 40 && ev.pts.every((p) => Array.isArray(p) && fin(p[0]) && fin(p[1]));
  return ev.k === 'circle' || (fin(ev.dx) && fin(ev.dz));
}

export function validKill(d) {
  return at(d) && Object.hasOwn(ENEMIES, d.type) && typeof d.e === 'string' && Array.isArray(d.by) && d.lv >= 1 && d.lv <= 99;
}
