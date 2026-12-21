import test from 'node:test';
import assert from 'node:assert/strict';
import { lifeOf, mealOf, tend, recipe, meals, provisions } from '../js/life.js';
import { waters, fish, hookFish, recordCatch } from '../js/fishing.js';
import { ITEMS, MAPS } from '../js/data.js';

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

test('川・湾・海岸の全魚種が釣れ、旧手帳の匹数と最大サイズも引き継ぐ', () => {
  const life = lifeOf({});
  life.catches.cloudFin = { count:1, best:50 };
  for (const [id,map] of Object.entries(MAPS)) {
    if (!map.water) { assert.equal(hookFish(id,map.zone),null); continue; }
    const found = new Set();
    for (let i=0; i<100; i++) for (const variant of [.1,.5,.9]) {
      const rolls = [(i+.5)/100, variant];
      found.add(hookFish(id,map.zone,()=>rolls.shift()));
    }
    assert.deepEqual(found,new Set(waters[id]));
    for (const key of found) {
      recordCatch(life,key,()=>.9);
      const best = life.catches[key].best;
      recordCatch(life,key,()=>.2);
      assert.deepEqual(life.catches[key],key==='cloudFin' ? {best:50,count:3} : {best,count:2});
      assert.equal(ITEMS[key].rank,fish[key].rank);
    }
  }
  assert.equal(Object.keys(life.catches).length,33);
});

test('料理の材料と効果の期限', () => {
  for (const id in provisions) assert.ok(ITEMS[id].price > 0);
  for (const id in meals) {
    for (const key in recipe(id,'roseFin')) assert.ok(ITEMS[key]);
  }
  assert.equal(recipe('sushi','carrot'),null);
  assert.equal(recipe('soup','moonFin'),null);
  assert.deepEqual(recipe('soup','jadeFin'),{carrot:1,jadeFin:1});
  assert.deepEqual(recipe('sushi','moonFin'),{ rice:1, moonFin:1 });
  const s = {};
  assert.equal(mealOf(s),null);
  lifeOf(s).meal = { id:'sushi', until:600000 };
  assert.equal(mealOf(s,599999),'sushi');
  assert.equal(mealOf(s,600000),null);
});
