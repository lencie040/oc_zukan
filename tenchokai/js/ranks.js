// 採取・素材ドロップ・魚のヒット時に共通の確率表を使う。
export const ranks = ['E','D','C','B','A'];
export const rates = {
  blue:   { E:74, D:25, C:1 },
  yellow: { E:45, D:35, C:19, B:1 },
  red:    { D:45, C:35, B:19, A:1 },
};
export function rankText(zone) {
  const keys = Object.keys(rates[zone]);
  return keys[0] + '〜' + keys.at(-1) + '（' + keys.at(-1) + 'は' + rates[zone][keys.at(-1)] + '%）';
}
export function rollRank(zone, random = Math.random) {
  let roll = random() * 100;
  for (const [rank, weight] of Object.entries(rates[zone])) {
    roll -= weight;
    if (roll < 0) return rank;
  }
  return Object.keys(rates[zone]).at(-1);
}

// 旧セーブのIDはそのままEとして読む。魚は魚種ごとにランクが決まる。
export const materialId = (base, rank) => rank === 'E' ? base : base + '_' + rank;
export function registerMaterials(items, nodes) {
  const factors = [1, 1.5, 2.5, 5, 12];
  for (const base of new Set(Object.values(nodes).map(n => n.item))) {
    const item = items[base];
    ranks.forEach((rank,i) => {
      items[materialId(base, rank)] = {
        ...item, base, rank, label:item.name, name: rank + '・' + item.name, price: Math.round(item.price * factors[i]),
      };
    });
  }
}
function acceptable(items, key) {
  const item = items[key];
  if (!item?.base) return [key];
  return ranks.slice(ranks.indexOf(item.rank)).map(rank => materialId(item.base,rank));
}
export function usableCount(items, save, key, inTown) {
  return acceptable(items,key).reduce((sum,k) => sum + (save.bag[k] || 0) + (inTown ? save.bank[k] || 0 : 0), 0);
}
// 高い条件から割り当て、各条件には低ランクから使う。全てそろうまでは在庫を変更しない。
export function payment(items, save, cost, inTown) {
  const plan = { bag:{}, bank:{} };
  const priority = k => ranks.indexOf(items[k]?.rank);
  for (const key of Object.keys(cost).sort((a,b) => priority(b)-priority(a))) {
    let left = cost[key];
    for (const id of acceptable(items,key)) {
      for (const where of inTown ? ['bag','bank'] : ['bag']) {
        const reserved = plan[where][id] || 0;
        const take = Math.min(left, (save[where][id] || 0) - reserved);
        if (take > 0) plan[where][id] = reserved + take;
        left -= take;
      }
      if (!left) break;
    }
    if (left) return null;
  }
  return plan;
}
