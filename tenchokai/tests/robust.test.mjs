import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeSave } from '../js/save.js';
import { remember, recall, prune } from '../js/respite.js';
import { cleanState, cleanHit, cleanCast, cleanEnemy, validAttack, validKill, HIT_CAP } from '../js/guard.js';
import { keyOf, isShortcut, typing } from '../js/keys.js';
import { CHARACTERS, MAPS, START_MAP } from '../js/data.js';
import { createBroker } from './fake-peer.mjs';

const defaults = { online: true, quality: 1, keys: 'albion', gfx: 'high', bgm: 0.45, sfx: 0.8, mute: false };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

test('正しいセーブは中身を変えずに読みこむ', () => {
  const chars = Object.fromEntries(CHARACTERS.map((c) => [c.id, { owned: c.id === 2, lv: 12, exp: 34, stars: 3, kit: { otogi: 2 } }]));
  const save = {
    v: 1, name: 'たびびと', cur: 2, chars, bag: { potion: 3, herb_C: 2 }, bank: { bond: 1 }, silver: 4321, map: 'bb_village', x: 1.5, z: -3,
    settings: { ...defaults, bgm: 0, gfx: 'mid' }, tut: { move: 1 }, sights: { fl_mill: true }, pvp: { wins: 2, losses: 1 },
    life: { plots: [{ id: 'rice', ready: 9, watered: true }, null, null], catches: {}, harvests: 4, cooked: { stew: 1 }, deliveries: {}, meal: { id: 'stew', until: 50 } },
  };
  assert.deepEqual(normalizeSave(structuredClone(save), defaults), save);
});

test('こわれたセーブでも遊べる形に直り、直せないものは null', () => {
  for (const bad of [null, 3, 'x', [], {}, { chars: 5 }]) assert.equal(normalizeSave(bad, defaults), null);
  const s = normalizeSave({
    name: 9, cur: 99, chars: { 1: { owned: true, lv: 'x', stars: 50, exp: null }, 2: null }, bag: { potion: -4, nothing: 3, herb: 2.7, ice: NaN }, bank: 'x',
    silver: Infinity, map: 'atlantis', x: 'a', settings: { bgm: 9, keys: 'dvorak', mute: 'yes', quality: 0.5 }, life: { plots: [{ id: 'gold', ready: 1 }], meal: { id: 'air' } }, sights: 4, pvp: 1,
  }, defaults);
  assert.equal(s.cur, 1); assert.equal(s.chars[1].lv, 1); assert.equal(s.chars[1].stars, 5);
  for (const c of CHARACTERS) assert.ok(s.chars[c.id].kit);
  assert.deepEqual(s.bag, { herb: 2 }); assert.deepEqual(s.bank, {}); assert.equal(s.silver, 0);
  assert.deepEqual([s.map, s.x, s.z], [START_MAP, 0, 8]);
  assert.deepEqual([s.settings.bgm, s.settings.keys, s.settings.mute, s.settings.gfx], [1, 'albion', false, 'low']);
  assert.deepEqual(s.life.plots, [null, null, null]); assert.equal(s.life.meal, undefined); assert.equal(s.sights, undefined);
  assert.ok(MAPS[s.map] && s.tut.move && s.name);
});

test('倒した敵と採りつくした素材は、島を出入りしても残り時間のあいだ戻らない', () => {
  const now = 1e12, book = {};
  const enemies = [{ id: 'm:boss', dead: true, respawnT: 180 }, { id: 'm:1', dead: false, respawnT: 0 }, { id: 'm:s1', dead: true, summoned: true, respawnT: 20 }];
  const nodes = [{ id: 0, charges: 0, max: 3 }, { id: 1, charges: 2, max: 3 }, { id: 2, charges: 3, max: 3 }];
  remember(book, 'm', { enemies, nodes, left: () => 50 }, now);
  let r = recall(book, 'm', now + 30000);
  assert.deepEqual([...r.foes], [['m:boss', 150]]);
  assert.deepEqual([...r.nodes], [[0, { charges: 0, wait: 20 }], [1, { charges: 2, wait: 0 }]]);
  r = recall(book, 'm', now + 70000);
  assert.equal(r.nodes.size, 0); assert.equal(r.foes.size, 1);
  prune(book, now + 181000); assert.deepEqual(book, {});
  // 時計が大きく戻っても、ずっと待たされることはない
  remember(book, 'm', { enemies, nodes, left: () => 50 }, now);
  assert.equal(recall(book, 'm', now - 1e10).foes.size, 0);
  for (const bad of [null, 5, { m: 3 }, { m: { foes: 1, nodes: { 0: 4 } } }]) assert.equal(recall(bad, 'm', now).foes.size, 0);
});

test('ほかの人から届いた値は、数と範囲をそろえるか読みとばす', () => {
  assert.equal(cleanState({ pid: 'a1', x: NaN, z: 0 }), null);
  assert.equal(cleanState({ pid: '<b>', x: 0, z: 0 }), null);
  const s = cleanState({ pid: 'a1', x: 1, z: 2, hp: 1e9, mhp: -5, lv: '9', n: '\u202eあいうえおかきくけこさしすせそ', c: 77, lift: 90 });
  assert.deepEqual([s.hp, s.mhp, s.lv, s.n.length, s.c, s.lift], [1, 1, 1, 12, CHARACTERS[0].id, 1.6]);
  assert.deepEqual(cleanHit(-50, null), { v: 0, fx: {} });
  assert.deepEqual(cleanHit(1e12, { stun: 999, burn: NaN }), { v: HIT_CAP, fx: { stun: 4 } });
  assert.equal(cleanCast({ k: 'nuke', x: 0, z: 0 }), null);
  assert.equal(cleanCast({ k: 'barrage', x: 0, z: 0, n: 1e6 }).n, 24);
  assert.equal(cleanEnemy({ id: 'x', type: 'constructor', x: 0, z: 0 }), null);
  assert.equal(validAttack({ k: 'fan', x: 0, z: 0, dx: 1, dz: 0, n: 7, spr: 70, sp: 12, r: 18, pw: 30, dl: 0.5 }), true);
  assert.equal(validAttack({ k: 'fan', x: 0, z: 0, dx: 1, dz: 0, n: 1e5, pw: 30, dl: 0.5 }), false);
  assert.equal(validAttack({ k: 'multi', pts: [[0, 0], [1]], r: 3, pw: 3, dl: 1 }), false);
  assert.equal(validKill({ e: 'x', type: 'nox', x: 0, z: 0, by: [], lv: 1e9 }), false);
});

test('かな入力でも操作でき、ショートカットと音量バーを横取りしない', () => {
  assert.equal(keyOf({ key: 'W', code: 'KeyW' }), 'w');
  assert.equal(keyOf({ key: 'て', code: 'KeyW' }), 'w');
  assert.equal(keyOf({ key: 'Process', code: 'Digit1' }), '1');
  assert.equal(keyOf({ key: '　', code: 'Space' }), ' ');
  assert.equal(keyOf({ key: 'ArrowUp', code: 'ArrowUp' }), 'ArrowUp');
  assert.ok(isShortcut({ metaKey: true })); assert.ok(!isShortcut({ shiftKey: true }));
  const range = { tagName: 'INPUT', type: 'range' };
  assert.equal(typing({ key: 'q', target: range }), false); assert.equal(typing({ key: 'ArrowLeft', target: range }), true);
  assert.equal(typing({ key: 'q', target: { tagName: 'INPUT', type: 'text' } }), true);
});

async function netOf(broker, pid, log = []) {
  globalThis.window = { get Peer() { return broker.Peer; } };
  globalThis.location = { search: '' };
  const { Net } = await import('../js/net.js');
  const net = new Net({
    localPid: pid, status: () => {}, modeChanged: () => {}, remoteCount: () => 1,
    onBecomeHost: () => log.push('host'), onBecomeClient: () => { log.push('client'); net.toHost({ t: 'hello', pid }); },
    onHostData: (d, from) => { if (d.t === 'boom') throw new Error('boom'); log.push(from + ':' + d.t); }, onClientData: (d) => log.push(d.t), onLeave: (id) => log.push('leave:' + id),
  });
  return net;
}

test('ホストが裏に回ると部屋を空け、残った人が引きつぎ、戻ったら合流する', async () => {
  const broker = createBroker(), logA = [], logB = [];
  const a = await netOf(broker, 'aaa', logA), b = await netOf(broker, 'bbb', logB);
  a.join('m'); await wait(20);
  b.join('m'); await wait(30);
  assert.deepEqual([a.mode, b.mode], ['host', 'client']); assert.ok(logA.includes('bbb:hello'));
  // 壊れたデータを処理中に例外が起きても、その後の通信は続く
  const warn = console.warn; console.warn = () => {};
  b.toHost({ t: 'boom' }); b.toHost({ t: 'st' }); await wait(10); console.warn = warn;
  assert.equal(logA.at(-1), 'bbb:st');
  a.hidden = true; a.suspend(); // 4秒待った後と同じ
  assert.equal(a.mode, 'solo'); assert.ok(a.authority);
  await wait(1900);
  assert.equal(b.mode, 'host');
  a.setHidden(false); await wait(40);
  assert.deepEqual([a.mode, a.suspended, b.mode], ['client', false, 'host']);
  a.leave(); b.leave();
});

test('接続に失敗した後の古いタイマーが、新しい部屋をこわさない', async () => {
  const broker = createBroker(), net = await netOf(broker, 'ccc');
  // 部屋IDだけ残っていて、つなぐ直前に消えた状態
  const ghost = new broker.Peer('tenchokai-oczukan-v5-m'); await wait(5);
  const timers = [], real = globalThis.setTimeout;
  globalThis.setTimeout = (fn, ms, ...rest) => { if (ms >= 8000) { timers.push(fn); return 0; } return real(fn, ms, ...rest); };
  net.join('m'); await new Promise((r) => real(r, 3)); ghost.destroy();
  await new Promise((r) => real(r, 1700));
  assert.equal(net.mode, 'host');
  const peer = net.peer;
  for (const fn of timers) fn();
  await new Promise((r) => real(r, 20));
  globalThis.setTimeout = real;
  assert.equal(net.mode, 'host'); assert.equal(net.peer, peer); assert.ok(!peer.destroyed);
  net.leave();
});

test('接続が切れても1回でつなぎ直し、同じ人が二重に入らない', async () => {
  const broker = createBroker(), a = await netOf(broker, 'aaa'), b = await netOf(broker, 'bbb');
  a.join('m'); await wait(20); b.join('m'); await wait(30);
  let claims = 0; const claim = b.claim.bind(b);
  b.claim = (t) => { claims++; return claim(t); };
  b.lostFn(); // 電波が途切れたとき
  await wait(3600);
  assert.deepEqual([a.mode, b.mode, claims, a.conns.size], ['host', 'client', 1, 1]);
  a.leave(); b.leave();
});
