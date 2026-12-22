// セーブデータの点検。こわれた・古い・手で書きかえられたデータでも、遊べる形に直して読みこむ。
// 正しい値には手を加えない。画面にも保存場所にもさわらないので、そのままテストできる。
import { CHARACTERS, ITEMS, MAPS, START_MAP, AWAKEN } from './data.js';
import { crops, meals } from './life.js';
import { fish } from './fishing.js';
import { normalizeLog, normalizeCharms } from './journal.js';

export const MAX_LV = 30;
const MAX_COUNT = 1e9;
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const num = (v, min, max, fallback) => (Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback);
const int = (v, min, max, fallback) => Math.floor(num(v, min, max, fallback));

function stock(raw) {
  const out = {};
  if (isObj(raw)) for (const [id, n] of Object.entries(raw)) {
    const count = int(n, 0, MAX_COUNT, 0);
    if (Object.hasOwn(ITEMS, id) && count > 0) out[id] = count;
  }
  return out;
}

function life(raw) {
  const s = isObj(raw) ? raw : {};
  const catches = {}, plots = [];
  for (const [id, r] of Object.entries(isObj(s.catches) ? s.catches : {})) {
    if (Object.hasOwn(fish, id) && isObj(r)) catches[id] = { ...r, count: int(r.count, 0, MAX_COUNT, 0), best: num(r.best, 0, MAX_COUNT, 0) };
  }
  for (let i = 0; i < 3; i++) {
    const p = Array.isArray(s.plots) ? s.plots[i] : null;
    plots.push(isObj(p) && Object.hasOwn(crops, p.id) && Number.isFinite(p.ready) ? { ...p, watered: !!p.watered } : null);
  }
  const out = {
    ...s, plots, catches, harvests: int(s.harvests, 0, MAX_COUNT, 0),
    cooked: isObj(s.cooked) ? s.cooked : {}, deliveries: isObj(s.deliveries) ? s.deliveries : {},
  };
  if (!isObj(s.meal) || !Object.hasOwn(meals, s.meal.id) || !Number.isFinite(s.meal.until)) delete out.meal;
  return out;
}

const RANGE = { bgm: [0, 1], sfx: [0, 1] };
const CHOICE = { keys: ['albion', 'wasd'], gfx: ['high', 'mid', 'low'] };
function settings(raw, defaults) {
  const s = isObj(raw) ? raw : {}, out = { ...s };
  for (const [k, d] of Object.entries(defaults)) {
    const v = s[k];
    if (RANGE[k]) out[k] = num(v, ...RANGE[k], d);
    else if (CHOICE[k]) out[k] = CHOICE[k].includes(v) ? v : d;
    else out[k] = typeof v === typeof d ? v : d;
  }
  // gfx が無かったころの「軽い画質」を引きつぐ
  if (s.gfx === undefined && Number.isFinite(s.quality) && s.quality < 1) out.gfx = 'low';
  return out;
}

export function normalizeSave(raw, defaults) {
  if (!isObj(raw) || !isObj(raw.chars)) return null;
  const s = { ...raw, chars: { ...raw.chars } };
  for (const c of CHARACTERS) {
    const o = isObj(raw.chars[c.id]) ? raw.chars[c.id] : {};
    const kit = {};
    for (const [id, n] of Object.entries(isObj(o.kit) ? o.kit : {})) kit[id] = int(n, 0, 99, 0);
    s.chars[c.id] = { ...o, owned: !!o.owned, lv: int(o.lv, 1, MAX_LV, 1), exp: num(o.exp, 0, MAX_COUNT, 0), stars: int(o.stars, 0, AWAKEN.length, 0), kit };
  }
  // 今のキャラは必ず「持っているキャラ」にする
  if (!s.chars[s.cur]?.owned || !CHARACTERS.some((c) => c.id === s.cur)) {
    const first = CHARACTERS.find((c) => s.chars[c.id].owned) || CHARACTERS[0];
    s.cur = first.id;
    s.chars[first.id].owned = true;
  }
  s.name = typeof raw.name === 'string' && raw.name.trim() ? raw.name.slice(0, 12) : 'たびびと';
  s.bag = stock(raw.bag); s.bank = stock(raw.bank);
  s.silver = int(raw.silver, 0, MAX_COUNT, 0);
  const placed = Object.hasOwn(MAPS, raw.map) && Number.isFinite(raw.x) && Number.isFinite(raw.z);
  if (!placed) { s.map = Object.hasOwn(MAPS, raw.map) ? raw.map : START_MAP; s.x = 0; s.z = 8; }
  s.settings = settings(raw.settings, defaults);
  if (raw.life !== undefined) s.life = life(raw.life);
  if (raw.log !== undefined) s.log = normalizeLog(raw.log);
  if (raw.charms !== undefined || raw.charm !== undefined) Object.assign(s, normalizeCharms(raw));
  if (!isObj(raw.sights)) delete s.sights;
  if (isObj(raw.pvp)) s.pvp = { wins: int(raw.pvp.wins, 0, MAX_COUNT, 0), losses: int(raw.pvp.losses, 0, MAX_COUNT, 0) };
  else delete s.pvp;
  // 前のバージョンから遊んでいる人には、チュートリアルを最初から出さない
  if (!isObj(raw.tut)) s.tut = { move: 1, warp: 1, kill: 1, cast: 1, gather: 1, craft: 1 };
  return s;
}
