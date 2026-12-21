// 地図と足元の案内が、同じ橋・入口・星門を使うようにする。
import { MAPS, TOWNS } from './data.js';

const compass = { n:'北', e:'東', s:'南', w:'西' };

export function connections(id) {
  const map = MAPS[id];
  const links = map.exits.map(({ dir, to }) => ({ from:id, to, kind:'bridge', label:compass[dir] + 'の橋' }));
  for (const { kind, to } of map.portals || []) {
    links.push({ from:id, to, kind, label:kind === 'exit' ? '出口' : '入口' });
  }
  if (map.gate) {
    for (const to of Object.values(TOWNS)) {
      if (to !== id) links.push({ from:id, to, kind:'gate', label:'星門' });
    }
  }
  return links;
}

// 赤ゾーンへの進入回数が少ない道を優先し、その中で最短を選ぶ。
export function journey(start, goal) {
  if (!MAPS[start] || !MAPS[goal]) return null;
  const penalty = Object.keys(MAPS).length;
  const queue = [{ id:start, cost:0, steps:[] }], seen = new Set();
  while (queue.length) {
    queue.sort((a,b) => a.cost - b.cost);
    const { id, cost, steps } = queue.shift();
    if (id === goal) return steps;
    if (seen.has(id)) continue;
    seen.add(id);
    for (const link of connections(id)) {
      if (seen.has(link.to)) continue;
      const risk = MAPS[link.to].zone === 'red' ? penalty : 0;
      queue.push({ id:link.to, cost:cost + 1 + risk, steps:[...steps, link] });
    }
  }
  return null;
}

// 案内は進む方向を示すだけ。渡る操作はプレイヤーに任せる。
export function nextWaypoint(world, goal) {
  const step = journey(world.id, goal)?.[0];
  if (!step) return null;
  const { kind, to, label } = step;
  const name = label + ' → ' + MAPS[to].name;
  if (kind === 'bridge') {
    const e = world.exits.find(e => e.to === to);
    return { x:e.dx * e.end, z:e.dz * e.end, icon:'map', to, name };
  }
  const spot = kind === 'gate' ? world.gate : world.portals.find(p => p.to === to);
  return { x:spot.x, z:spot.z, icon:kind === 'dungeon' ? 'dungeon' : 'gate', to, name };
}
