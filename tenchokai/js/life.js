// 生活の記録は全キャラで共有。成長と食事にはセーブ中も進む実時間を使う。
import { fish } from './fishing.js';
import { ranks } from './ranks.js';
export const crops = {
  carrot: { name: 'あかね人参', seconds: 40, price: 6 },
  berry: { name: '月いちご', seconds: 90, price: 12 },
  rice: { name: '雲米', seconds: 150, price: 18 },
};
export const meals = {
  stew: { name: '虹色ポトフ', price: 36, cost: { carrot: 2, herb: 1 }, effect: '採取のおまけ率 +25%' },
  tart: { name: '月いちごタルト', price: 60, cost: { berry: 2, rice: 1 }, effect: '移動速度 +15%' },
  sushi: { name: '雲海にぎり', price: 52, cost: { rice: 1 }, fish: true, effect: '攻撃力 +10%' },
  soup: { name: '漁師のスープ', price: 38, cost: { carrot: 1 }, fish: true, minFish:'D', effect: 'エナジー回復 +30%' },
};
export const provisions = Object.fromEntries(Object.entries({ ...fish, ...crops, ...meals })
  .map(([id, item]) => [id, { ...item, name: item.rank ? item.rank + '・' + item.name : item.name, icon: id }]));

export function lifeOf(save) {
  return save.life ??= { plots: [null, null, null], catches: {}, harvests: 0, cooked: {}, deliveries: {} };
}
export function mealOf(save, now = Date.now()) {
  const meal = save?.life?.meal;
  return meal?.until > now ? meal.id : null;
}

export function tend(life, index, action, now = Date.now()) {
  const plot = life.plots[index];
  if (plot === null && Object.hasOwn(crops, action)) {
    life.plots[index] = { id: action, ready: now + crops[action].seconds * 1000, watered: false };
    return { message: crops[action].name + 'を植えた！' };
  }
  if (!plot) return;
  if (now >= plot.ready && action === 'harvest') {
    life.plots[index] = null;
    life.harvests++;
    return { item: plot.id, message: crops[plot.id].name + ' ×2 を収穫！' };
  }
  if (now < plot.ready && !plot.watered && action === 'water') {
    plot.ready = now + Math.ceil((plot.ready - now) / 2);
    plot.watered = true;
    return { message: '水をあげた！ 残り時間が半分に' };
  }
}

export function recipe(id, selected) {
  const dish = meals[id];
  if (!dish.fish) return dish.cost;
  if (!Object.hasOwn(fish, selected)) return null;
  if (dish.minFish && ranks.indexOf(fish[selected].rank) < ranks.indexOf(dish.minFish)) return null;
  return { ...dish.cost, [selected]:1 };
}
