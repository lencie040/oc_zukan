// 空のふしぎ：空の宝箱・星降りの刻・きらめき個体。いつ・どこで起きるかを決める計算だけを置く。
import { MAPS, NODES, ENEMIES } from './data.js';
import { materialId, ranks, rollRank } from './ranks.js';
import { seeded } from './journal.js';

export const chestCount = (id) => { const m = MAPS[id]; return m.zone === 'safe' ? 0 : m.dungeon ? 1 : 2; };
// 宝箱の場所。日付と島の名前だけで決まるので、友だちとも場所を教えあえる
export function chestSpots(id, day, open) {
  const r = seeded(`chest|${day}|${id}`), R = MAPS[id].radius, spots = [];
  for (let i = 0; i < 600 && spots.length < chestCount(id); i++) {
    const a = r() * Math.PI * 2, d = R * (0.4 + 0.5 * Math.sqrt(r())), x = Math.cos(a) * d, z = Math.sin(a) * d;
    if (!open(x, z) || spots.some((s) => Math.hypot(s.x - x, s.z - z) < R * 0.6)) continue;
    spots.push({ x, z });
  }
  return spots;
}
const better = (zone, random) => { // 2回ひいて、よいほうのランク
  const a = rollRank(zone, random), b = rollRank(zone, random);
  return ranks.indexOf(a) > ranks.indexOf(b) ? a : b;
};
export function chestLoot(id, random = Math.random) {
  const m = MAPS[id], lv = m.lv[1], items = {};
  const pool = m.nodes.length ? m.nodes.map((n) => NODES[n.type].item)
    : [...new Set(m.spawns.flatMap((s) => Object.keys(ENEMIES[s.type].drops)))];
  for (let i = 0; i < 2; i++) {
    const key = materialId(pool[Math.floor(random() * pool.length)], better(m.zone, random));
    items[key] = (items[key] || 0) + 2 + Math.floor(random() * 3);
  }
  const drink = lv >= 8 ? 'potion2' : 'potion';
  if (random() < 0.5) items[drink] = 1;
  if (m.zone !== 'blue' && random() < 0.06) items.bond = 1;
  return { silver: Math.round((40 + lv * 16) * (0.8 + random() * 0.6)), items };
}

// 星降りの刻：20分ごとに3分間。時計で決まるので、だれの空にも同時に降る
const EVERY = 20 * 60 * 1000, LAST = 3 * 60 * 1000;
export function shower(now = Date.now()) {
  const t = ((now % EVERY) + EVERY) % EVERY;
  return { on: t < LAST, left: t < LAST ? LAST - t : 0, next: now - t + EVERY };
}

// きらめき個体：まれに金色で出てくる。体力が高く、たくさん落とす
export const SHINY = { rate: 0.012, hp: 2.5, exp: 3, silver: 8, size: 1.28 };
export const shinyRoll = (type, random = Math.random) => !ENEMIES[type].boss && ENEMIES[type].exp > 0 && random() < SHINY.rate;
export function shinyLoot(type, zone, random = Math.random) {
  const out = {};
  for (const key of [...Object.keys(ENEMIES[type].drops), 'starshard']) {
    const id = materialId(key, better(zone, random));
    out[id] = (out[id] || 0) + 2;
  }
  return out;
}
