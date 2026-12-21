import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { CHARACTERS, TOWNS, UNLOCK_BOND } from '../js/data.js';
import { startDash, advanceDash } from '../js/dash.js';
import { PvPRoom } from '../js/pvp.js';

const ch = CHARACTERS.find(c => c.id === 4);
const act = ch.kit.q.acts[0];
const field = { walkable: () => true, collide: (x, z) => [x, z] };

test('ドギミゴの出発地・解放費用とスキルはキャラ表のID4に対応する', () => {
  assert.equal(ch.name, '緑青の精霊 ドギミゴ');
  assert.equal(TOWNS[ch.country], 'fl_town');
  assert.equal(ch.cost * 1000, 1700);
  assert.equal(UNLOCK_BOND[ch.rank], 0);
  assert.deepEqual(ch.elements, ['草']);
  assert.equal(Object.values(ch.stats).reduce((a, b) => a + b), 270);
  assert.deepEqual(ch.kit.passive, { name: 'ごみごーみ', kind: 'healOnResource', amount: 45 });
  assert.deepEqual(ch.kit.e.acts, [{ kind: 'float', dur: 2 }]);
  assert.equal(ch.kit.w, undefined);
  assert.ok(existsSync(new URL('../../天鳥界/' + ch.img, import.meta.url)));
});

test('おきみこは15m先まで突進し、進路上の生きた敵にそれぞれ1回だけ当たる', () => {
  const targets = [{ x: 2, z: 0 }, { x: 7, z: 1 }, { x: 6, z: 3 }, { x: 8, z: 0, dead: true }, { x: 17, z: 0 }];
  for (const times of [[0.5], [0.05, 0.09, 0.12, 0.25, 0.45, 0.5]]) {
    const dash = startDash(act, { x: 0, z: 0 }, 1, 0);
    const hits = [];
    for (const t of times) advanceDash(dash, t, field, targets, e => hits.push(e));
    assert.equal(dash.x, 15);
    assert.deepEqual(hits, targets.slice(0, 2));
  }
});

test('短いフレームでも長いフレームでも島の端や障害物の先に突進しない', () => {
  for (const world of [{ ...field, walkable: (x, z) => z > -4 }, { ...field, collide: (x, z) => [x, z <= -4 ? -3.5 : z] }]) {
    const dash = startDash(act, { x: 0, z: 0 }, 0, -1);
    for (const t of [0.05, 0.5]) advanceDash(dash, t, world, [{ x: 0, z: -9 }], () => assert.fail('壁の向こうに命中'));
    assert.ok(dash.stopped && dash.z > -4 && dash.z <= -3.5);
  }
});

test('PvPの突進は選択した相手への接触時だけ命中し、横移動で回避できる', () => {
  for (const dodge of [true, false]) {
    const p = { ch, kit: ch.kit, x: 0, z: 0, st: { atkF: 1, cdr: 0 } };
    const actors = { a: p, b: { x: 10, z: 0 }, c: { x: 5, z: 0 } };
    const hits = [];
    const room = new PvPRoom('yellow', id => actors[id], event => hits.push(event), field);
    for (const id of Object.keys(actors)) room.join(id, 0);
    room.request('a', { action: 'attack', slot: 'q', to: 'b' }, 6);
    room.tick(6.2);
    assert.equal(hits.length, 0);
    if (dodge) actors.b.z = 4;
    room.tick(6.4);
    room.tick(6.6);
    assert.deepEqual(hits.map(h => [h.to, h.power]), dodge ? [] : [['b', 30]]);
  }
});
