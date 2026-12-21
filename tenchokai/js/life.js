// 生活の記録は全キャラで共有。成長と食事にはセーブ中も進む実時間を使う。
export const waters = {
  'フルリーア国': ['cloudFin', 'iceFin'],
  'レー国': ['moonFin', 'roseFin'],
  'バボ国': ['jadeFin', 'boltFin'],
};
export const crops = {
  carrot: { name: 'あかね人参', seconds: 40, price: 6 },
  berry: { name: '月いちご', seconds: 90, price: 12 },
  rice: { name: '雲米', seconds: 150, price: 18 },
};
export const meals = {
  stew: { name: '虹色ポトフ', price: 36, cost: { carrot: 2, herb: 1 }, effect: '採取のおまけ率 +25%' },
  tart: { name: '月いちごタルト', price: 60, cost: { berry: 2, rice: 1 }, effect: '移動速度 +15%' },
  sushi: { name: '雲海にぎり', price: 52, cost: { rice: 1 }, fish: true, effect: '攻撃力 +10%' },
  soup: { name: '漁師のスープ', price: 38, cost: { carrot: 1 }, fish: true, effect: 'エナジー回復 +30%' },
};
export const fish = {
  cloudFin: { name: 'わたぐもアユ', price: 10, size: 24 },
  iceFin: { name: '氷羽トビウオ', price: 26, size: 43 },
  moonFin: { name: '月光キンギョ', price: 10, size: 19 },
  roseFin: { name: '宵バラタイ', price: 26, size: 55 },
  jadeFin: { name: '翠のコイ', price: 10, size: 36 },
  boltFin: { name: '雷鳴カジキ', price: 26, size: 140 },
};
export const provisions = Object.fromEntries(Object.entries({ ...fish, ...crops, ...meals })
  .map(([id, item]) => [id, { name: item.name, price: item.price, icon: id }]));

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

export function catchFish(life, country, random = Math.random) {
  const id = waters[country][random() < 0.72 ? 0 : 1];
  const cm = Math.round(fish[id].size * (0.6 + random() * 0.8));
  const entry = life.catches[id] ??= { count: 0, best: 0 };
  const badge = !entry.count ? '初発見！' : cm > entry.best ? '新記録！' : '';
  entry.count++;
  entry.best = Math.max(entry.best, cm);
  return { id, message: badge + fish[id].name + '　' + cm + 'cm' };
}

export function recipe(id, selected) {
  const dish = meals[id];
  if (!dish.fish) return dish.cost;
  return Object.hasOwn(fish, selected) ? { ...dish.cost, [selected]: 1 } : null;
}
