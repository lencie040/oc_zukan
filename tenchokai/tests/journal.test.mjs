import test from 'node:test';
import assert from 'node:assert/strict';
import { MAPS, ENEMIES, NODES, ITEMS, CHARACTERS } from '../js/data.js';
import * as J from '../js/journal.js';
import { chestSpots, chestCount, chestLoot, shower, shinyRoll, shinyLoot, SHINY } from '../js/wonders.js';
import { normalizeSave } from '../js/save.js';
import { cleanState, cleanEnemy } from '../js/guard.js';
import { specialAttack, BOSS_HINTS } from '../js/bosses.js';

const NOON = new Date(2026, 11, 22, 12).getTime();
const newSave = (lv = 5) => ({ cur: 1, chars: Object.fromEntries(CHARACTERS.map((c) => [c.id, { owned: c.id === 1, lv, exp: 0, stars: 0, kit: {} }])), bag: {}, silver: 0 });

test('おねがいは日付とレベルで決まり、そのレベルで行ける島のものだけが出る', () => {
  for (let lv = 1; lv <= 30; lv++) for (const day of ['2026-12-22', '2026-12-23', '2027-01-01']) {
    const asks = J.makeAsks(day, lv);
    assert.deepEqual(asks, J.makeAsks(day, lv));
    assert.deepEqual(asks.map((a) => a.kind).slice(0, 2), ['kill', 'gather']);
    for (const a of asks) {
      assert.ok(a.need > 0 && J.askText(a).length > 4);
      if (a.map) assert.ok(MAPS[a.map].zone !== 'safe' && MAPS[a.map].lv[0] <= lv + 1);
    }
    assert.ok(MAPS[asks[0].map].spawns.some((s) => s.type === asks[0].key));
    assert.ok(MAPS[asks[1].map].nodes.some((n) => NODES[n.type].item === asks[1].key && NODES[n.type].lv <= lv));
  }
});

test('おねがいは1日1回だけ作り直され、対象が合ったときだけ進む', () => {
  const s = newSave();
  assert.equal(J.openDay(s, 5, NOON), true);
  assert.equal(J.openDay(s, 9, NOON + 1000), false);
  const [kill] = s.log.asks;
  J.note(s, 'kill', kill.key === 'denden' ? 'kotorin' : 'denden', 50, NOON);
  assert.equal(kill.have, 0);
  assert.equal(J.note(s, 'kill', kill.key, kill.need - 1, NOON).asks.length, 0);
  assert.equal(J.note(s, 'kill', kill.key, 1, NOON).asks[0], kill);
  assert.equal(J.note(s, 'kill', kill.key, 1, NOON).asks.length, 0, '2度は知らせない');
  assert.equal(J.waiting(s) >= 1, true);
  assert.equal(J.openDay(s, 5, NOON + 864e5), true);
  assert.ok(s.log.asks.every((a) => a.have === 0 && !a.got));
});

test('実績のごほうびは一度だけ受け取れて、称号は受け取ったものだけ残る', () => {
  const s = newSave();
  const { done } = J.note(s, 'kill', 'kumopoko', 30, NOON);
  assert.deepEqual(done.map((a) => a.id), ['kill1']);
  assert.ok(J.claim(s, 'kill1')); assert.equal(J.claim(s, 'kill1'), null); assert.equal(J.claim(s, 'kill3'), null);
  assert.equal(s.log.title, 'kill1');
  assert.equal(J.normalizeLog({ ...s.log, title: 'kill3' }).title, '');
  assert.equal(new Set(J.ACHIEVEMENTS.map((a) => a.id)).size, J.ACHIEVEMENTS.length);
  assert.equal(new Set(J.ACHIEVEMENTS.map((a) => a.title)).size, J.ACHIEVEMENTS.length);
  for (const a of J.ACHIEVEMENTS) assert.ok(Number.isFinite(a.now(newSave())), a.id);
});

test('図鑑はすべての敵に説明とすみかがあり、たおした数で★がふえる', () => {
  for (const id of J.foes) { assert.ok(J.FOE_NOTES[id], id); assert.ok(J.habitat(id).length, id); }
  const s = newSave();
  assert.equal(J.familiarity(s, 'hyorin'), 0);
  for (const [n, stars] of [[9, 0], [1, 1], [40, 2], [150, 3]]) { J.note(s, 'kill', 'hyorin', n, NOON); assert.equal(J.familiarity(s, 'hyorin'), stars); }
  J.note(s, 'kill', 'fenix', 1, NOON);
  assert.equal(J.familiarity(s, 'fenix'), 1);
});

test('お守りは材料が実在し、身につけた1つだけが効く', () => {
  const base = () => ({ speed: 6, maxHp: 1000, atkF: 100, defR: 0.2, enRegen: 5, gatherBonus: 0 });
  for (const [id, c] of Object.entries(J.CHARMS)) {
    for (let lv = 0; lv < 3; lv++) {
      const step = J.charmCost(id, lv);
      for (const key of Object.keys(step.cost)) assert.ok(ITEMS[key], key);
      const st = J.wearCharm(base(), { charm: id, charms: { [id]: lv + 1, wind: 1 } });
      const changed = Object.keys(st).filter((k) => st[k] !== base()[k]);
      assert.equal(changed.length, 1, id);
      assert.ok(st.defR < 0.4 && c.text(c.by[lv]).includes('%'));
    }
    assert.equal(J.charmCost(id, 3), null);
  }
  assert.deepEqual(J.wearCharm(base(), { charm: 'wind', charms: {} }), base());
  assert.deepEqual(J.wearCharm(base(), { charm: 'constructor', charms: { constructor: 3 } }), base());
});

test('宝箱は同じ日なら同じ場所に出て、町には出ない', () => {
  for (const id of Object.keys(MAPS)) {
    const R = MAPS[id].radius, open = (x, z) => Math.hypot(x, z) < R * 0.9;
    const spots = chestSpots(id, '2026-12-22', open);
    assert.equal(spots.length, chestCount(id), id);
    assert.deepEqual(spots, chestSpots(id, '2026-12-22', open));
    if (spots.length) assert.notDeepEqual(spots, chestSpots(id, '2026-12-23', open));
    if (MAPS[id].zone === 'safe') { assert.equal(spots.length, 0); continue; }
    for (let i = 0; i < 40; i++) {
      const loot = chestLoot(id);
      assert.ok(loot.silver > 0);
      for (const [key, n] of Object.entries(loot.items)) assert.ok(ITEMS[key] && n > 0, key);
    }
  }
});

test('星降りの刻は20分ごとに3分つづく', () => {
  const start = 20 * 60e3 * 1000;
  assert.equal(shower(start).on, true); assert.equal(shower(start + 179e3).on, true); assert.equal(shower(start + 180e3).on, false);
  assert.equal(shower(start + 600e3).next, start + 1200e3);
});

test('きらめき個体はふつうの敵だけに出て、素材をたくさん落とす', () => {
  assert.equal(shinyRoll('nox', () => 0), false); assert.equal(shinyRoll('kumopoko', () => 0), true); assert.equal(shinyRoll('kumopoko', () => SHINY.rate), false);
  for (const id of J.foes.filter((t) => !ENEMIES[t].boss)) for (const key of Object.keys(shinyLoot(id, 'red'))) assert.ok(ITEMS[key], key);
});

test('日誌とお守りのセーブは往復しても同じで、こわれた値は直る', () => {
  const s = newSave(); J.openDay(s, 5, NOON); J.note(s, 'kill', 'kumopoko', 31, NOON); J.claim(s, 'kill1'); J.note(s, 'visit', 'fl_town', 1, NOON);
  s.log.chests.fl_meadow = [0, 1]; s.charms = { wind: 2 }; s.charm = 'wind';
  const back = normalizeSave(structuredClone(s), {});
  assert.deepEqual(back.log, s.log); assert.deepEqual([back.charms, back.charm], [s.charms, 'wind']);
  const bad = normalizeSave({ ...newSave(), log: { asks: [{ kind: 'kill', key: 'dragon', need: 1 }, 2, 3], counts: { kill: 'x', hack: 5 }, foes: { __proto__: 3, kumopoko: -1 }, done: { kill1: 9 }, title: 'kill1', chests: { atlantis: [1], fl_meadow: 'x' } }, charms: { wind: 99, gold: 3 }, charm: 'gold' }, {});
  assert.deepEqual(bad.log, { ...J.newLog() }); assert.deepEqual([bad.charms, bad.charm], [{ wind: 3 }, '']);
  assert.equal(normalizeSave(newSave(), {}).log, undefined, '前のセーブもそのまま読める');
});

test('通信で来た称号ときらめきは、知っている値だけを通す', () => {
  const state = { pid: 'a', n: 'x', c: 1, x: 0, z: 0, hp: 10, mhp: 10, lv: 1, stars: 0 };
  assert.equal(cleanState({ ...state, ti: 'kill1' }).ti, 'kill1');
  for (const ti of ['<b>', 5, 'constructor', '']) assert.equal(cleanState({ ...state, ti }).ti, undefined);
  const foe = { id: 'm:1', type: 'kumopoko', lv: 3, x: 0, z: 0, sx: 0, sz: 0, hp: 5, maxHp: 5 };
  const got = cleanEnemy({ ...foe, shiny: true });
  if (got) assert.equal(got.shiny, true);
  assert.equal(cleanEnemy({ ...foe, type: 'nox', shiny: true })?.shiny ?? false, false);
});

test('不死鳥の技は島の中だけに出て、よけ方の説明がある', () => {
  const arena = { walkable: (x, z) => Math.hypot(x, z) <= 15, collide: (x, z) => [x, z] };
  for (const [phase, move] of [[1, 'plume'], [2, 'dive'], [4, 'cross']]) {
    const ev = specialAttack({ type: 'fenix', phase, x: 0, z: 0, radius: 2 }, { x: 8, z: 0 }, 1, 0, 100, arena);
    assert.equal(ev.move, move); assert.ok(BOSS_HINTS[move]); assert.ok(ev.dl >= 1);
    for (const [x, z] of ev.pts || [[ev.x, ev.z]]) assert.ok(arena.walkable(x, z));
  }
  assert.ok(BOSS_HINTS.rebirth);
});
