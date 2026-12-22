import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { CHARACTERS, TOWNS, UNLOCK_BOND } from '../js/data.js';
import { startTrain, trackEnd, advanceDash, SKY } from '../js/dash.js';
import { PvPRoom, resists } from '../js/pvp.js';
import { cleanCast } from '../js/guard.js';

const ch = CHARACTERS.find(c => c.id === 5), stunner = CHARACTERS.find(c => c.id === 2);
const [train] = ch.kit.q.acts, [ride] = ch.kit.e.acts;
const field = { walkable: () => true, collide: (x, z) => [x, z] };
const st = { atkF: 1, cdr: 0, atkInterval: 1 };

test('ミルキキシェーの出発地・解放費用とスキルはキャラ表のID5に対応する', () => {
  assert.equal(ch.name, 'ちいさな車掌 ミルキキシェー');
  assert.equal(TOWNS[ch.country], 'ray_capital');
  assert.equal(Math.round(ch.cost * 1000), 4400);
  assert.equal(UNLOCK_BOND[ch.rank], 2);
  assert.deepEqual(ch.elements, ['光', '飛']);
  assert.equal(Object.values(ch.stats).reduce((a, b) => a + b), 337);
  assert.deepEqual([train.kind, train.range, train.power, ride.kind, ride.range, ride.power], ['train', 50, 30, 'ride', 50, 50]);
  assert.equal(ch.kit.w, undefined);
  assert.ok(existsSync(new URL('../../天鳥界/' + ch.img, import.meta.url)));
});

test('夢の列車は50m先まで走り、線路の上の生きた敵みんなに1回ずつ当たる', () => {
  const targets = [{ x: 3, z: 0 }, { x: 30, z: 1.5 }, { x: 20, z: 4 }, { x: 25, z: 0, dead: true }, { x: 49, z: -1 }, { x: 54, z: 0 }];
  for (const times of [[1.8], Array.from({ length: 41 }, (_, i) => (i + 1) * 0.045)]) {
    const run = startTrain(train, { x: 0, z: 0 }, 1, 0), hits = [];
    let moving = true;
    for (const t of times) moving = advanceDash(run, t, SKY, targets, e => hits.push(e));
    assert.ok(Math.abs(run.x - 50) < 1e-6 && !moving);
    assert.deepEqual(hits, [targets[0], targets[1], targets[4]]);
  }
});

test('乗った列車は海や木をこえ、安全に降りられるいちばん遠い場所で止まる', () => {
  const end = (world) => trackEnd({ ...field, ...world }, 0, 0, 1, 0, 50);
  assert.equal(end({}), 50);
  assert.equal(end({ walkable: x => x < 30 }), 29.5);
  assert.equal(end({ walkable: x => x < 10 || x > 40 }), 50);
  assert.equal(end({ collide: (x, z) => [x > 45 ? x + 1 : x, z] }), 45);
  assert.ok(end({ portals: [{ x: 50, z: 0, r: 2 }] }) <= 47);
  assert.ok(end({ exits: [{ dx: 1, dz: 0, px: 0, pz: 1, warpAt: 40, width: 7 }] }) <= 38);
  assert.equal(end({ walkable: () => false }), 0);
  const c = startTrain(ride, { x: 0, z: 0 }, 1, 0, 25);
  assert.equal(c.kind, 'ride');
  assert.ok(Math.abs(c.dur - ride.dur / 2) < 1e-9);
});

test('PvPの列車は選んだ相手に届いた時だけ当たり、横へよければ当たらない', () => {
  for (const [slot, power] of [['q', 60], ['e', 100]]) for (const dodge of [false, true]) {
    const actors = { a: { ch, kit: ch.kit, st, x: 0, z: 0 }, b: { x: 40, z: 0 }, c: { x: 10, z: 0 } }, hits = [];
    const room = new PvPRoom('yellow', id => actors[id], e => hits.push(e), field);
    for (const id of Object.keys(actors)) room.join(id, 0);
    room.request('a', { action: 'attack', slot, to: 'b' }, 6);
    room.tick(6.5);
    assert.equal(hits.length, 0);
    if (dodge) actors.b.z = 6;
    for (let t = 6.6; t < 8.2; t += 0.1) room.tick(t);
    assert.deepEqual(hits.map(h => [h.to, h.power]), dodge ? [] : [['b', power]]);
  }
});

test('「ふあぁぁ...」はスタンだけを受けつけず、ダメージと暗闇は受ける', () => {
  assert.equal(resists(ch.kit, 'stun'), true);
  assert.equal(resists(ch.kit, 'blind'), false);
  for (const c of CHARACTERS) if (c.id !== 5) assert.equal(resists(c.kit, 'stun'), false);
  for (const target of [ch, stunner]) {
    const actors = { a: { ch: stunner, kit: stunner.kit, st, x: 0, z: 0 }, b: { ch: target, kit: target.kit, st, x: 2, z: 0 } }, hits = [];
    const room = new PvPRoom('red', id => actors[id], e => hits.push(e), field);
    room.join('a', 0); room.join('b', 0);
    room.request('a', { action: 'attack', slot: 'e', to: 'b' }, 6);
    room.tick(6);
    room.request('b', { action: 'attack', slot: 'basic', to: 'a' }, 6.5);
    for (let t = 6.5; t < 7.5; t += 0.1) room.tick(t);
    assert.ok(hits[0].power > 0);
    assert.equal(hits.some(h => h.to === 'a'), target === ch);
  }
});

test('ほかの人の列車は50mまでの長さと時間にそろえて受け取る', () => {
  const c = cleanCast({ k: 'train', x: 0, z: 0, dx: 1, dz: 0, r: 9999, d: 1e9 });
  assert.deepEqual([c.r, c.d], [50, 3]);
  assert.equal(cleanCast({ k: 'beam', x: 0, z: 0, dx: 1, dz: 0, r: 9999 }).r, 40);
});
