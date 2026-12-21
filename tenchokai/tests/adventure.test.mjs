// node --test tests/adventure.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { CHARACTERS, TOWNS, MAPS, NODES, RECIPES, AWAKEN } from '../js/data.js';
import { specialAttack, turnHand } from '../js/bosses.js';

test('ばぼちゃんは村からLv1の敵と工房用の素材にたどり着ける', () => {
  const town = TOWNS[CHARACTERS.find(c => c.id === 2).country];
  const north = id => MAPS[id].exits.find(exit => exit.dir === 'n').to;
  const south = id => MAPS[id].exits.find(exit => exit.dir === 's').to;
  const meadow = north(town);
  assert.equal(south(meadow), town);
  assert.equal(north(meadow), 'bb_valley');
  assert.equal(south('bb_valley'), meadow);
  const { zone, lv, spawns, nodes } = MAPS[meadow];
  assert.equal(zone, 'blue');
  assert.deepEqual(lv, [1, 5]);
  assert.ok(spawns.some(s => s.south && s.lv[0] === 1 && s.lv[1] <= 3));
  const available = nodes.filter(n => NODES[n.type].lv === 1).map(n => NODES[n.type].item);
  for (const item of Object.keys({ ...RECIPES[0].cost, ...AWAKEN[0].cost })) assert.ok(available.includes(item));
});

const boss = (type, phase) => ({ type, phase, x: 0, z: 0, radius: 2 });
const arena = { walkable: (x, z) => Math.hypot(x, z) <= 15, collide: (x, z) => [x, z] };

test('翼風の後の急降下は予告時の位置に着地し、場外には降りない', () => {
  const target = { x: 0, z: 6 };
  const attack = phase => specialAttack(boss('oogumo', phase), target, 0, 1, 100, arena);
  assert.equal(attack(1).move, 'gust');
  const dive = attack(2);
  target.z = 20;
  assert.equal(dive.move, 'dive');
  assert.equal(dive.z, 6);
  assert.equal(attack(2), null);
});

test('時計の針は予告後に狙った位置を通り、時計回りに半周する', () => {
  const hand = specialAttack(boss('nox', 2), { x: 0, z: 7 }, 0, 1, 100, arena);
  const start = turnHand(hand, -1);
  turnHand(hand, hand.sweep / 3);
  assert.ok(Math.abs(hand.dx) < 1e-8 && hand.dz > 0.99);
  assert.equal(turnHand(hand, hand.sweep + 1), start + Math.PI);
});

test('雷の床は3回発動し、島の端では場外の円を除く', () => {
  const storm = x => specialAttack(boss('raishoking', 1), { x, z: 2 }, 0, 1, 100, arena);
  const full = storm(0);
  assert.equal(full.pulses, 3);
  assert.equal(full.pts.length, 3);
  assert.equal(storm(12).pts.length, 2);
  assert.ok(storm(12).pts.every(pt => arena.walkable(...pt)));
});
