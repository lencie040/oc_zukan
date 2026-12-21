import test from 'node:test';
import assert from 'node:assert/strict';
import { TOWNS, MAPS, ENEMIES, ITEMS, NODES, THEMES } from '../js/data.js';

const routes = [
  ['fl_meadow', 'fl_mill', 'fl_glacier', 'fl_bells'],
  ['ray_garden', 'ray_lotus', 'ray_spires', 'ray_sky'],
  ['bb_meadow', 'bb_farm', 'bb_wilds', 'bb_plant'],
];

test('3か国の町から国内の全マップへ行けて、橋とダンジョンに帰り道がある', () => {
  const delta = { n: [0,-1], s: [0,1], e: [1,0], w: [-1,0] };
  const opposite = { n: 's', s: 'n', e: 'w', w: 'e' };
  assert.deepEqual(new Set(Object.keys(TOWNS)), new Set(['フルリーア国', 'レー国', 'バボ国']));
  const visited = new Set();
  for (const [country, town] of Object.entries(TOWNS)) {
    const positions = new Map([[town, [0,0]]]);
    // ワールドマップではダンジョンは入口の左上に表示する。
    for (const [id, [x,z]] of positions) {
      const m = MAPS[id];
      assert.equal(m.country, country);
      visited.add(id);
      assert.equal(new Set(m.exits.map(e => e.dir)).size, m.exits.length);
      for (const { to, dir } of m.exits) {
        assert.ok(MAPS[to].exits.some(e => e.to === id && e.dir === opposite[dir]), id);
        const [dx,dz] = delta[dir], pos = [x+dx, z+dz];
        if (positions.has(to)) assert.deepEqual(positions.get(to), pos, to);
        else positions.set(to, pos);
      }
      for (const p of m.portals || []) {
        assert.ok(MAPS[p.to].portals.some(q => q.to === id), id);
        if (p.kind === 'dungeon') positions.set(p.to, [x-1, z-1]);
      }
    }
    assert.equal(new Set([...positions.values()].map(String)).size, positions.size, country);
  }
  assert.deepEqual(visited, new Set(Object.keys(MAPS)));
});

test('草原・花畑の東から特産地、既存の赤ゾーン、奥地の順で北へ進める', () => {
  const bridge = (id, dir) => MAPS[id].exits.find(e => e.dir === dir)?.to;
  const sights = new Set();
  for (const [early, farm, red, summit] of routes) {
    assert.equal(bridge(early, 'e'), farm);
    assert.equal(bridge(farm, 'n'), red);
    assert.equal(bridge(red, 'n'), summit);
    assert.equal(MAPS[farm].zone, 'yellow');
    assert.equal(MAPS[summit].zone, 'red');
    for (const id of [farm, summit]) {
      const m = MAPS[id], n = NODES[m.specialty];
      assert.ok(m.sight && THEMES[m.theme]);
      sights.add(m.sight);
      assert.ok(m.nodes.some(o => o.type === m.specialty && o.n > 0));
      assert.ok(ITEMS[n.item] && n.lv <= m.lv[0]);
      for (const spawn of m.spawns) {
        assert.ok(ENEMIES[spawn.type]);
        assert.ok(spawn.lv[0] >= m.lv[0] && spawn.lv[1] <= m.lv[1]);
      }
    }
  }
  assert.equal(sights.size, 6);
});
