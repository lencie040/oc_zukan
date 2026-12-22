// テスト用の中継サーバー。PeerJSと同じ形のPeerを、通信なしで1つのページ（プロセス）の中だけでつなぐ。
class Emitter {
  constructor() { this.handlers = {}; }
  on(name, fn) { (this.handlers[name] ??= []).push(fn); return this; }
  emit(name, arg) { for (const fn of this.handlers[name] || []) fn(arg); }
}
const later = (fn) => setTimeout(fn, 1);

class Conn extends Emitter {
  constructor(peer) { super(); this.peer = peer; this.open = false; }
  send(msg) {
    if (!this.open) throw new Error('closed');
    const copy = JSON.stringify(msg), other = this.other;
    later(() => { if (other.open) other.emit('data', JSON.parse(copy)); });
  }
  close() {
    for (const c of [this, this.other]) {
      if (!c?.open) continue;
      c.open = false; later(() => c.emit('close'));
    }
  }
}

export function createBroker() {
  const rooms = new Map();
  let serial = 0;
  const broker = { rooms, silent: false };
  broker.Peer = class Peer extends Emitter {
    constructor(id) {
      super();
      this.id = id || 'guest' + ++serial;
      this.links = [];
      later(() => {
        if (this.destroyed || broker.silent) return;
        if (rooms.has(this.id)) { this.emit('error', { type: 'unavailable-id' }); return; }
        rooms.set(this.id, this); this.emit('open', this.id);
      });
    }
    connect(id) {
      const mine = new Conn(id), theirs = new Conn(this.id), host = rooms.get(id);
      later(() => {
        if (!host || host.destroyed) { this.emit('error', { type: 'peer-unavailable' }); return; }
        mine.other = theirs; theirs.other = mine;
        this.links.push(mine); host.links.push(theirs);
        host.emit('connection', theirs);
        mine.open = theirs.open = true;
        theirs.emit('open'); mine.emit('open');
      });
      return mine;
    }
    reconnect() {}
    destroy() {
      if (this.destroyed) return;
      this.destroyed = true;
      if (rooms.get(this.id) === this) rooms.delete(this.id);
      for (const c of this.links) c.close();
    }
  };
  return broker;
}
