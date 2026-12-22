import { startDash, advanceDash, startTrain, trackEnd, SKY } from './dash.js';

// 部屋のホストだけが進める対人戦。時刻はホストの単調時計（秒）。
export const openZone = zone => zone === 'yellow' || zone === 'red';
export const opponent = (pairs, id) => pairs.find(d => d.from === id || d.to === id);
export const paired = (pairs, a, b) => pairs.some(d => d.active &&
  ((d.from === a && d.to === b) || (d.from === b && d.to === a)));

// パッシブで受けつけないデバフ
export const resists = (kit, debuff) => kit?.passive?.kind === 'resist' && kit.passive.debuffs.includes(debuff);

export class PvPRoom {
  constructor(zone, actor, send, world) {
    this.world = world;
    this.zone = zone;
    this.actor = actor;
    this.send = send;
    this.members = new Map();
    this.pairs = [];
    this.strikes = [];
    this.receipts = new Map();
    this.serial = 0;
  }

  join(id, now) {
    this.members.set(id, { guard: openZone(this.zone) ? now + 5 : now, cds: {}, blocked: 0, invite: 0 });
  }

  end(id) {
    this.pairs = this.pairs.filter(d => d.from !== id && d.to !== id);
    this.strikes = this.strikes.filter(s => s.from !== id && s.to !== id);
  }

  leave(id) {
    this.end(id);
    this.members.delete(id);
    for (const [key, h] of this.receipts) if (h.from === id || h.to === id) this.receipts.delete(key);
  }

  snapshot(now) {
    const guards = [];
    for (const [id, m] of this.members) if (m.guard > now) guards.push(id);
    return { guards, pairs: this.pairs.map(({ from, to, active }) => ({ from, to, active })) };
  }

  alive(id) {
    const m = this.members.get(id), p = this.actor(id);
    return m && !m.down && p && !p.dead;
  }

  allowed(a, b, now) {
    return a !== b && this.alive(a) && this.alive(b) &&
      (openZone(this.zone) || (this.zone === 'blue' && paired(this.pairs, a, b))) &&
      this.members.get(a).guard <= now && this.members.get(b).guard <= now;
  }

  request(from, msg, now) {
    const { action, to } = msg;
    const m = this.members.get(from);
    if (!m) return;
    if (action === 'receipt') {
      const hit = this.receipts.get(msg.id);
      if (!hit || hit.to !== from || now > hit.until || m.down) return;
      this.receipts.delete(msg.id);
      if (Number.isInteger(msg.amount) && msg.amount > 0 && msg.amount <= Math.ceil(hit.power * 2.5)) {
        this.send({ kind: 'damage', from: hit.from, to: from, amount: msg.amount });
      }
      if (msg.down === true && hit.power > 0) {
        m.down = true;
        this.end(from);
        this.send({ kind: 'result', winner: hit.from, loser: from });
      }
      return;
    }
    if (from === to || !this.alive(from) || !this.alive(to)) return;
    if (action === 'attack') {
      if (this.allowed(from, to, now) && m.blocked <= now) this.attack(from, to, msg.slot, now, msg.recast);
      return;
    }
    if (this.zone !== 'blue') return;
    const d = opponent(this.pairs, from);
    if (action === 'invite' && !d && !opponent(this.pairs, to) && now >= m.invite) {
      m.invite = now + 5;
      this.pairs.push({ from, to, active: false, until: now + 20 });
    } else if (d && d.to === from && d.from === to && action === 'accept' && now < d.until) {
      d.active = true;
    } else if (action === 'cancel' && d && (d.from === to || d.to === to)) this.end(from);
  }

  // クライアントからは相手とスロットだけを受け取り、威力・射程・発射数を技の定義から求める。
  attack(from, to, slot, now, recast) {
    if (!['basic', 'q', 'w', 'e'].includes(slot)) return;
    const p = this.actor(from), t = this.actor(to), m = this.members.get(from);
    const sk = p.kit[slot], basic = slot === 'basic';
    const act = basic ? sk : sk?.acts.find(a => a.power || a.kind === 'blind');
    if (!act) return;
    const passive = p.kit.passive;
    if (recast) {
      // ネメシスの連続発動は元の技の終了後に一度だけ。通常の再使用時間は変えない。
      if (passive?.kind !== 'recast' || passive.slot !== slot || !(m.recastAt <= now + 0.1 && now < m.cds[slot])) return;
      delete m.recastAt;
    } else if ((m.cds[slot] || 0) > now + 0.08) return;
    const x = p.x, z = p.z, dist = Math.hypot(t.x - x, t.z - z);
    const range = act.range ?? act.radius;
    if (!(dist <= range + 0.9)) return;
    if (!recast) {
      m.cds[slot] = now + (basic ? p.st.atkInterval : sk.cd * (1 - p.st.cdr));
      if (passive?.kind === 'recast' && passive.slot === slot) m.recastAt = now + act.dur;
    }
    const angle = Math.atan2(t.z - z, t.x - x);
    const power = (act.power || 0) * p.st.atkF * 2;
    const strike = { from, to, x, z, act, power, elements: p.ch.elements, at: now };
    if (act.kind === 'dash') {
      this.strikes.push({ ...strike, dash: startDash(act, p, Math.cos(angle), Math.sin(angle)) });
    } else if (act.kind === 'train' || act.kind === 'ride') {
      const dx = Math.cos(angle), dz = Math.sin(angle);
      const run = act.kind === 'ride' ? trackEnd(this.world, x, z, dx, dz, act.range) : act.range;
      if (run > 0) this.strikes.push({ ...strike, dash: startTrain(act, p, dx, dz, run) });
    } else if (act.kind === 'beam') {
      for (let i = 0; i < Math.ceil(act.dur / act.tick); i++) {
        this.strikes.push({ ...strike, at: now + i * act.tick, angle });
      }
    } else if (act.kind === 'shot' || act.kind === 'barrage') {
      const count = act.count || 1;
      for (let i = 0; i < count; i++) {
        const offset = count === 1 ? 0 : (i / (count - 1) - 0.5) * act.spread * Math.PI / 180;
        this.strikes.push({ ...strike, at: now + i * 0.03, angle: angle + offset, traveled: 0, homing: basic });
      }
    } else this.strikes.push(strike);
  }

  // 前フレームからの移動区間で衝突を判定。ビームの途中で横に逃げた場合も毎回再判定する。
  advance(s, now) {
    const { from, to, act, at } = s;
    if (!this.allowed(from, to, now)) return false;
    if (now < at) return true;
    const t = this.actor(to), dx = t.x - s.x, dz = t.z - s.z;
    if (s.dash) {
      if (act.kind === 'dash' && this.members.get(from).stunnedUntil > now) return false;
      let hit = false;
      const moving = advanceDash(s.dash, now - at, act.kind === 'dash' ? this.world : SKY, [t], () => { hit = true; });
      if (!hit) return moving;
    } else if (s.angle !== undefined) {
      if (s.homing) s.angle = Math.atan2(dz, dx);
      const ux = Math.cos(s.angle), uz = Math.sin(s.angle);
      const along = dx * ux + dz * uz;
      if (act.kind === 'beam') {
        if (along < -0.65 || along > act.range + 0.65 || Math.abs(dx * uz - dz * ux) > act.width / 2 + 0.65) return false;
      } else {
        const range = act.range + (s.homing ? 4 : 0);
        const step = Math.min(range, (now - at) * act.speed) - s.traveled;
        const near = Math.max(0, Math.min(step, along));
        if (Math.hypot(dx - near * ux, dz - near * uz) > (act.radius ?? 0.35) + 0.65) {
          s.x += ux * step; s.z += uz * step; s.traveled += step;
          return s.traveled < range;
        }
      }
    } else if (Math.hypot(dx, dz) > (act.range ?? act.radius) + 0.65) return false;
    const stun = act.stun || 0, blind = act.kind === 'blind' ? act.dur : 0;
    const m = this.members.get(to), held = resists(t.kit, 'stun') ? 0 : stun;
    if (held) m.stunnedUntil = now + held;
    m.blocked = Math.max(m.blocked, now + Math.max(held, blind));
    const id = ++this.serial;
    this.receipts.set(id, { from, to, power: s.power, until: now + 5 });
    this.send({ kind: 'hit', id, from, to, power: s.power, elements: s.elements, stun, blind });
    return false;
  }

  tick(now) {
    for (const d of this.pairs) {
      if ((!d.active && now >= d.until) || !this.alive(d.from) || !this.alive(d.to)) this.end(d.from);
    }
    for (const [id, h] of this.receipts) if (now > h.until) this.receipts.delete(id);
    const pending = this.strikes;
    this.strikes = [];
    for (const s of pending) if (this.advance(s, now)) this.strikes.push(s);
  }
}
