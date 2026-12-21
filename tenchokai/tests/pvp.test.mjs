import test from 'node:test';
import assert from 'node:assert/strict';
import { CHARACTERS } from '../js/data.js';
import { PvPRoom } from '../js/pvp.js';

function setup(zone, id = 2) {
  const ch = CHARACTERS.find(c => c.id === id);
  const players = new Map(), events = [];
  const room = new PvPRoom(zone, pid => players.get(pid), e => events.push(e));
  for (const pid of ['a', 'b', 'c']) {
    players.set(pid, { x: pid === 'a' ? 0 : 2, z: 0, kit: ch.kit, ch, st: { atkF: 1, atkInterval: 1, cdr: 0 } });
    room.join(pid, 0);
  }
  const send = (from, action, to, time, extra = {}) => room.request(from, { action, to, ...extra }, time);
  const strike = (time, slot = 'basic', to = 'b') => {
    send('a', 'attack', to, time, { slot, power: 99999 });
    room.tick(time);
  };
  return { room, players, events, send, strike };
}

test('町は攻撃禁止。黄・赤では双方の入場保護、射程、連打、威力をホストで判定する', () => {
  for (const zone of ['safe', 'yellow', 'red']) {
    const { room, players, events, strike } = setup(zone);
    room.join('b', 3);
    strike(4);
    strike(6);
    players.get('b').x = 12;
    strike(9);
    players.get('b').x = 2;
    strike(10, 'basic', 'a');
    strike(10, 'unknown');
    assert.equal(events.length, 0);
    strike(10);
    strike(10.1);
    assert.equal(events.length, zone === 'safe' ? 0 : 1);
    if (events.length) assert.equal(events[0].power, 48);
  }
});

test('青は招待された本人だけが承認でき、第三者・期限切れ・取消後の攻撃は通らない', () => {
  const { room, events, strike, send } = setup('blue');
  send('a', 'invite', 'b', 1);
  send('a', 'accept', 'b', 2);
  send('c', 'accept', 'a', 3);
  strike(4);
  send('b', 'accept', 'a', 22);
  strike(23);
  assert.equal(events.length, 0);
  send('a', 'invite', 'b', 24);
  send('b', 'accept', 'a', 25);
  strike(26, 'basic', 'c');
  strike(26, 'q');
  send('b', 'cancel', 'a', 26.1);
  room.tick(30);
  assert.deepEqual(events.map(e => e.to), ['b']);
  assert.equal(room.pairs.length, 0);
});

test('離脱後の再入場で決闘と飛翔中の弾を引き継がない', () => {
  const { room, events, send, strike } = setup('blue', 1);
  send('a', 'invite', 'b', 0);
  send('b', 'accept', 'a', 1);
  strike(2);
  room.leave('b');
  room.join('b', 2.1);
  room.tick(3);
  assert.deepEqual(room.pairs, []);
  assert.deepEqual(events, []);
});

test('ビームは途中回避でき、弾幕と暗闇も選択した相手だけに効く', () => {
  const beam = setup('yellow');
  beam.strike(6, 'q');
  beam.players.get('b').z = 4;
  beam.room.tick(9);
  assert.equal(beam.events.length, 1);
  const shots = setup('yellow', 1);
  shots.strike(6, 'q');
  shots.room.tick(7);
  assert.ok(shots.events.length > 1 && shots.events.every(h => h.to === 'b'));
  const blind = setup('red', 3);
  blind.strike(6, 'q');
  assert.equal(blind.events[0].blind, 4);
  blind.send('b', 'attack', 'a', 7, { slot: 'basic' });
  blind.room.tick(8);
  assert.equal(blind.events.length, 1);
});

test('撃破判定は被弾者の有効な応答で一度だけ成立する', () => {
  const { events, strike, send } = setup('red');
  strike(6);
  const reply = { id: events[0].id, down: true };
  send('c', 'receipt', 'a', 6.1, reply);
  send('b', 'receipt', 'a', 6.2, { ...reply, down: false });
  send('b', 'receipt', 'a', 6.3, reply);
  assert.equal(events.length, 1);
  strike(8);
  reply.id = events[1].id;
  send('b', 'receipt', 'a', 8.1, reply);
  send('b', 'receipt', 'a', 8.2, reply);
  strike(10);
  assert.equal(events.length, 3);
  assert.deepEqual(events[2], { kind: 'result', winner: 'a', loser: 'b' });
});

test('ネメシスはビーム終了後に一度だけ再発動できる', () => {
  const { room, events, strike, send } = setup('yellow');
  strike(6, 'q');
  const repeat = t => send('a', 'attack', 'b', t, { slot: 'q', recast: true });
  repeat(6.3);
  repeat(8.1);
  repeat(8.2);
  room.tick(11);
  assert.equal(events.length, 10);
});
