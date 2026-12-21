import test from 'node:test';
import assert from 'node:assert/strict';
import { TOWNS, MAPS, ENEMIES, ITEMS, NODES, THEMES } from '../js/data.js';
import { layout, renderAtlas } from '../js/atlas.js';
import { journey, nextWaypoint } from '../js/travel.js';

const routes = [
  ['fl_meadow', 'fl_mill', 'fl_glacier', 'fl_bells'],
  ['ray_garden', 'ray_lotus', 'ray_spires', 'ray_sky'],
  ['bb_meadow', 'bb_farm', 'bb_wilds', 'bb_plant'],
];

test('3か国の町から国内の全マップへ行けて、橋とダンジョンに帰り道がある', () => {
  const opposite = { n: 's', s: 'n', e: 'w', w: 'e' };
  assert.deepEqual(new Set(Object.keys(TOWNS)), new Set(['フルリーア国', 'レー国', 'バボ国']));
  const visited = new Set();
  for (const [country, town] of Object.entries(TOWNS)) {
    const ids = new Set([town]);
    for (const id of ids) {
      const m = MAPS[id];
      assert.equal(m.country, country);
      visited.add(id);
      assert.equal(new Set(m.exits.map(e => e.dir)).size, m.exits.length);
      for (const { to, dir } of m.exits) {
        assert.ok(MAPS[to].exits.some(e => e.to === id && e.dir === opposite[dir]), id);
        ids.add(to);
      }
      for (const p of m.portals || []) {
        assert.ok(MAPS[p.to].portals.some(q => q.to === id), id);
        ids.add(p.to);
      }
    }
    assert.equal(new Set([...ids].map(id => String(layout[id]))).size, ids.size, country);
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

test('全島の位置と橋の方角が一致し、地図に名前と採取物が描かれる', () => {
  for (const [id,m] of Object.entries(MAPS)) {
    const [x,y] = layout[id];
    for (const e of m.exits) {
      const [u,v] = layout[e.to];
      assert.ok({ n:v<y, s:v>y, e:u>x, w:u<x }[e.dir], id);
    }
    const html = renderAtlas({ here:'fl_town', selected:id, stamps:{}, directions:() => '' });
    assert.match(html, new RegExp('data-island="' + id + '"'));
    assert.ok(html.includes(m.name));
    assert.ok(!html.includes('undefined'), id);
    for (const n of m.nodes) assert.ok(html.includes(ITEMS[NODES[n.type].item].label));
  }
});

test('全ての出発地と目的地で橋・星門・ダンジョンの入口と出口がつながる', () => {
  for (const [start,m] of Object.entries(MAPS)) {
    for (const [goal,dest] of Object.entries(MAPS)) {
      const route = journey(start,goal);
      assert.ok(route);
      let at = start;
      for (const s of route) {
        assert.equal(s.from, at);
        const map = MAPS[at];
        if (s.kind === 'gate') assert.ok(map.gate && MAPS[s.to].gate);
        else if (s.kind === 'bridge') assert.ok(map.exits.some(e => e.to === s.to));
        else assert.ok(map.portals.some(p => p.kind === s.kind && p.to === s.to));
        at = s.to;
      }
      assert.equal(at, goal);
      assert.equal(new Set([start,...route.map(s => s.to)]).size, route.length + 1);
      assert.equal(route.filter(s => s.kind === 'gate').length, m.country === dest.country ? 0 : 1);
    }
  }
});

test('赤ゾーンを避け、経由地に着くと次の橋や星門を案内する', () => {
  assert.deepEqual(journey('fl_mill','fl_forest').map(s => s.to), ['fl_meadow','fl_forest']);
  const gate = nextWaypoint({id:'bb_village',gate:{x:2,z:3}}, 'ray_hall');
  assert.deepEqual([gate.to,gate.x,gate.z], ['ray_capital',2,3]);
  const bridge = nextWaypoint({id:'ray_capital',exits:[{to:'ray_garden',dx:1,dz:0,end:80}]}, 'ray_hall');
  assert.deepEqual([bridge.to,bridge.x,bridge.z], ['ray_garden',80,0]);
  assert.equal(nextWaypoint({id:'ray_woods',portals:MAPS.ray_woods.portals}, 'ray_hall').icon, 'dungeon');
  assert.equal(nextWaypoint({id:'ray_hall'}, 'ray_hall'), null);
  assert.equal(journey('fl_town','unknown'), null);
});
