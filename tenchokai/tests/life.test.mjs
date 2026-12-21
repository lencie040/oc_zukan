import test from 'node:test';
import assert from 'node:assert/strict';
import { lifeOf, mealOf, tend, waters, catchFish, recipe, meals, provisions } from '../js/life.js';
import { ITEMS, TOWNS } from '../js/data.js';

test('旧セーブへの追加とオフライン成長・水やり・二重収穫防止', () => {
  const save = { silver: 300, bag: { potion: 3 } };
  const life = lifeOf(save);
  tend(life, 0, 'carrot', 1000);
  assert.equal(tend(life, 0, 'rice', 1000), undefined);
  tend(life, 0, 'water', 3000);
  assert.equal(life.plots[0].ready, 22000);
  assert.equal(tend(life, 0, 'water', 5000), undefined);
  const restored = lifeOf(JSON.parse(JSON.stringify(save)));
  assert.equal(tend(restored, 0, 'harvest', 21999), undefined);
  assert.equal(tend(restored, 0, 'harvest', 22000).item, 'carrot');
  assert.equal(tend(restored, 0, 'harvest', 23000), undefined);
  assert.equal(restored.harvests, 1);
  assert.deepEqual(save.bag, { potion: 3 });
});

test('各国で2種類を発見し、匹数と最大サイズを保存', () => {
  const life = lifeOf({});
  for (const country of Object.keys(TOWNS)) {
    for (const chance of [0.1, 0.95]) {
      const rolls = [chance,0.9,chance,0.2];
      const { id } = catchFish(life,country,()=>rolls.shift());
      assert.ok(waters[country].includes(id));
      const best = life.catches[id].best;
      catchFish(life,country,()=>rolls.shift());
      assert.deepEqual(life.catches[id], { best, count: 2 });
    }
  }
  assert.equal(Object.keys(life.catches).length, 6);
});

test('料理の材料と効果の期限', () => {
  for (const id in provisions) assert.ok(ITEMS[id].price > 0);
  for (const id in meals) {
    for (const key in recipe(id,'roseFin')) assert.ok(ITEMS[key]);
  }
  assert.equal(recipe('sushi','carrot'),null);
  assert.deepEqual(recipe('sushi','moonFin'),{ rice:1, moonFin:1 });
  const s = {};
  assert.equal(mealOf(s),null);
  lifeOf(s).meal = { id:'sushi', until:600000 };
  assert.equal(mealOf(s,599999),'sushi');
  assert.equal(mealOf(s,600000),null);
});
