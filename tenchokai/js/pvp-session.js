import { G, damagePlayer, hitSpark, floater, writeSave } from './game.js';
import { PvPRoom, openZone, opponent, paired, resists } from './pvp.js';

const now = () => performance.now() / 1000;
const nameOf = id => id === G.pid ? G.save.name : G.remotes.get(id)?.name || 'プレイヤー';
const zone = () => G.world?.def.zone;
const actor = id => {
  if (id === G.pid) return G.warping ? null : G.player;
  const r = G.remotes.get(id);
  if (r) return { x: r.tx, z: r.tz, dead: r.dead, kit: r.kit, st: r.st, ch: r.ch };
};

export class PvPSession {
  constructor() { this.reset(); }

  reset(mode) {
    this.room = null;
    this.state = { guards: [], pairs: [] };
    this.lastThreat = null;
    if (G.player?.target?.pid) G.player.target = null;
    if (mode === 'host') {
      this.room = new PvPRoom(zone(), actor, event => {
        G.net.broadcast({ t: 'pvpEvent', ...event });
        this.receive(event);
      }, G.world);
      this.room.join(G.pid, now());
      this.sync(this.room.snapshot(now()));
    }
  }

  get duel() { return opponent(this.state.pairs, G.pid); }
  get incoming() { return this.duel?.to === G.pid && !this.duel.active; }
  hostile(id) { return openZone(zone()) || (zone() === 'blue' && paired(this.state.pairs, G.pid, id)); }
  canAttack(id) {
    const r = G.remotes.get(id), guard = this.state.guards;
    return r && !r.dead && !G.player.dead && !G.warping && this.hostile(id) &&
      !guard.includes(id) && !guard.includes(G.pid);
  }

  select(id) {
    if (!this.canAttack(id)) return false;
    const p = G.player;
    p.target = G.remotes.get(id);
    p.moveTo = p.gatherNode = p.interact = null;
    if (p.channel?.kind === 'gather') p.channel = null;
    return true;
  }

  request(action, to, extra = {}) {
    const msg = { t: 'pvp', action, to, ...extra };
    if (this.room) this.room.request(G.pid, msg, now());
    else G.net.toHost(msg);
  }

  attack(slot, recast = false) {
    const id = G.player.target?.pid;
    if (id && this.canAttack(id)) this.request('attack', id, { slot, recast });
  }

  tick() {
    if (!this.room) return;
    this.room.tick(now());
    this.sync(this.room.snapshot(now()));
  }

  sync(state) {
    const before = this.duel;
    this.state = state;
    const duel = this.duel;
    const target = G.player.target?.pid;
    if (target && !this.canAttack(target)) G.player.target = null;
    if (duel?.active && !before?.active) {
      const id = duel.from === G.pid ? duel.to : duel.from;
      this.select(id);
      G.ui.closePanel(true);
      G.ui.toast(nameOf(id) + ' と決闘開始！');
    } else if (this.incoming && !before) {
      G.ui.toast(nameOf(duel.from) + ' から決闘申請！ PvPを開いて返答', 'warn');
    } else if (before && !duel) {
      G.ui.log(before.active ? '決闘終了' : '決闘申請が終了しました');
    }
  }

  receive(msg) {
    const p = G.player;
    if (msg.kind === 'damage') {
      const r = G.remotes.get(msg.to);
      if (msg.from === G.pid && r) floater(r.x, r.y + r.h, r.z, String(msg.amount), '#fff', false, 'dmg');
      return;
    }
    if (msg.kind === 'result') {
      const won = msg.winner === G.pid;
      if (!won && msg.loser !== G.pid) return;
      const stat = G.save.pvp ??= { wins: 0, losses: 0 };
      if (won) {
        stat.wins++;
        G.ui.onWin?.();
        G.ui.toast(nameOf(msg.loser) + ' に勝利！', 'good');
        if (p.target?.pid === msg.loser) p.target = null;
      } else stat.losses++;
      G.ui.log('PvP　' + nameOf(msg.winner) + ' が ' + nameOf(msg.loser) + ' に勝利！', '#ffd36e', 'sword');
      writeSave();
      return;
    }
    if (msg.kind !== 'hit' || !this.hostile(msg.to === G.pid ? msg.from : msg.to)) return;
    if (msg.to !== G.pid) {
      const r = G.remotes.get(msg.to);
      if (r && msg.from === G.pid) {
        p.lastCombat = G.t;
        r.bb.hurt = 1; r.bb.flash = 1;
        hitSpark(r.x, r.y + r.h / 2, r.z, msg.elements?.[0]);
      }
      return;
    }
    if (p.dead || G.warping) return;
    if (this.lastThreat !== msg.from || G.t - this.threatTime > 5) {
      G.ui.toast(nameOf(msg.from) + ' から攻撃を受けています！', 'warn');
      this.lastThreat = msg.from;
    }
    this.threatTime = G.t;
    if (msg.stun > 0 && resists(p.kit, 'stun')) floater(p.x, p.y + p.bb.h + p.bb.hop + 0.5, p.z, 'スタン無効', '#fff3a0', false, 'info');
    else if (msg.stun > 0) p.buffs.stun = { t: Math.min(4, msg.stun) };
    if (msg.blind > 0) p.buffs.blind = { t: Math.min(4, msg.blind) };
    p.lastCombat = G.t;
    const amount = msg.power > 0 ? damagePlayer(Math.min(1e5, msg.power), Array.isArray(msg.elements) ? msg.elements : [], { opponent: nameOf(msg.from) }) : 0;
    this.request('receipt', msg.from, { id: msg.id, amount, down: p.dead });
  }
}
