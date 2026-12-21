import test from 'node:test';
import assert from 'node:assert/strict';
import { MAPS, ITEMS, NODES, RECIPES, AWAKEN, CHARACTERS } from '../js/data.js';
import { rates, rollRank, materialId, payment, usableCount } from '../js/ranks.js';
import { fish, waters, startReel, advanceReel, holdReel, lineColor } from '../js/fishing.js';
import { songs, musicFor, scoreStep } from '../js/score.js';
import { skillIcon } from '../js/icons.js';

test('青・黄・赤のランク範囲と最高ランク1%が素材と魚で共通', () => {
  const allowed = { blue:'EDC', yellow:'EDCB', red:'DCBA' };
  for (const [zone,letters] of Object.entries(allowed)) {
    const draws = {};
    for (let i=0;i<10000;i++) {
      const r = rollRank(zone,()=>(i+.5)/10000);
      draws[r] = (draws[r] || 0)+1;
    }
    assert.equal(Object.keys(draws).join(''),letters);
    assert.equal(draws[letters.at(-1)],100);
    for (const [rank, weight] of Object.entries(rates[zone])) assert.equal(draws[rank],weight*100);
  }
  for (const [map,ids] of Object.entries(waters)) {
    assert.equal([...new Set(ids.map(id=>fish[id].rank))].join(''),allowed[MAPS[map].zone]);
  }
  for (const {item} of Object.values(NODES)) for (const rank of 'EDCBA') {
    const key = materialId(item,rank);
    assert.equal(ITEMS[key].rank,rank);
    assert.equal(ITEMS[key].base,item);
    assert.ok(ITEMS[key].price>0);
  }
});

test('旧在庫はE。最低条件に合わせて倉庫とバッグの低ランクから割り当て、二重に使わない', () => {
  const save = {bag:{herb_C:2,herb_A:1},bank:{herb:2,herb_D:1}};
  assert.equal(usableCount(ITEMS,save,'herb_D',true),4);
  assert.equal(usableCount(ITEMS,save,'herb_A',true),1);
  assert.equal(usableCount(ITEMS,save,'herb',false),3);
  assert.deepEqual(payment(ITEMS,save,{herb:3,herb_C:2},true),{bag:{herb_C:2},bank:{herb:2,herb_D:1}});
  assert.equal(payment(ITEMS,save,{herb:4,herb_C:3},true),null);
  assert.equal(payment(ITEMS,save,{herb_D:4},false),null);
  assert.equal(save.bag.herb_A,1);
  for (const {cost} of [...AWAKEN,...RECIPES]) for (const id in cost) assert.ok(ITEMS[id],id);
});

test('B以上は白→黄→赤、緩めると赤→黄→白。白に戻るまで巻けない', () => {
  assert.equal(startReel('C',0),null);
  const r=startReel('B',0);
  assert.equal(lineColor(r),'white');
  holdReel(r,true,0);
  advanceReel(r,1100);
  assert.equal(lineColor(r),'yellow');
  holdReel(r,false,2100);
  assert.equal(lineColor(r),'red');
  const distance=r.distance;
  assert.equal(holdReel(r,true,2400),false);
  assert.ok(r.distance>distance);
  assert.equal(lineColor(r),'yellow');
  assert.equal(holdReel(r,true,3000),true);
  assert.equal(lineColor(r),'white');
  advanceReel(r,5000);
  assert.equal(r.result,'land');
});

test('長押しのまま・放置はどちらも失敗。交互操作ならAもBもフレーム速度によらず成功', () => {
  for (const rank of ['B','A']) {
    const pulled=startReel(rank,0), idle=startReel(rank,0);
    holdReel(pulled,true,0);
    advanceReel(pulled,10000);
    assert.equal(pulled.result,'snap');
    advanceReel(idle,10000);
    assert.equal(idle.result,'escape');
    for (const delta of [16,200,1900]) {
      const r=startReel(rank,0);
      let t=0;
      for (let cycle=0;cycle<5 && !r.result;cycle++) {
        assert.ok(holdReel(r,true,t));
        for (let ms=delta;ms<1850;ms+=delta) advanceReel(r,t+ms);
        holdReel(r,false,t+1850);
        t+=3450;
      }
      assert.equal(r.result,'land');
      advanceReel(r,99999);
      assert.equal(r.result,'land');
    }
  }
});

test('全マップのBGMとボス曲を32小節演奏でき、曲ごとに展開が変わる', () => {
  assert.deepEqual(new Set([...Object.values(MAPS).map(musicFor),'boss']),new Set(Object.keys(songs)));
  for (const song of Object.values(songs)) {
    const notes=Array.from({length:256},(_,i)=>scoreStep(song,i));
    assert.ok(notes.flat().every(n=>Number.isFinite(n.midi) && n.length>0 && n.gain>0));
    assert.notDeepEqual(notes.slice(0,64),notes.slice(128,192));
    assert.deepEqual(notes[0],scoreStep(song,256));
  }
});

test('ルチノー・ビヨンドの羽根と専用武器の絵を区別する', () => {
  const ch = CHARACTERS.find(c=>c.id===3);
  assert.equal(skillIcon(ch,ch.kit,'e'),'lutinoFeather');
  assert.equal(skillIcon(ch,ch.kit,'w'),'otogi');
});
