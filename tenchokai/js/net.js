// PeerJS で P2P オンライン
// しくみ：マップごとに「部屋ID」がある。最初に入った人がその部屋ID名で待ち受けて“ホスト”になり、
// 後から来た人はホストにつなぐ。ホストが敵を動かし、みんなに配る。ホストが抜けたら残った誰かが引き継ぐ。

// 対人戦のルールを共有できない旧版とは部屋を分ける。
const ROOM_PREFIX = 'tenchokai-oczukan-v5-';

function peerOptions() {
  const q = new URLSearchParams(location.search);
  const o = { debug: 0 };
  if (q.get('peerhost')) {
    o.host = q.get('peerhost');
    o.port = Number(q.get('peerport') || 9000);
    o.path = q.get('peerpath') || '/';
    o.secure = q.get('peersecure') === '1';
  }
  return o;
}

export class Net {
  constructor(handlers) {
    this.h = handlers;        // { onHostData(msg, pid, conn), onClientData(msg), onBecomeHost(), onBecomeClient(), onLeave(pid), status(text) }
    this.mode = 'solo';       // solo | connecting | host | client
    this.enabled = true;
    this.peer = null;
    this.hostConn = null;
    this.conns = new Map();   // conn.peer -> { conn, pid }
    this.token = 0;
    this.mapId = null;
    this.retryTimer = null;
    this.fails = 0;
    this.lastHostMsg = 0;
    this.lostFn = null;
    // ホストから何秒も連絡がなければ、落ちたとみなして引き継ぐ
    setInterval(() => {
      if (this.mode === 'client' && this.hostConn && Date.now() - this.lastHostMsg > 6000) this.lostFn?.();
    }, 1000);
  }

  get authority() { return this.mode !== 'client'; }
  get count() { return this.mode === 'host' ? this.conns.size + 1 : this.mode === 'client' ? (this.h.remoteCount?.() || 0) + 1 : 1; }

  join(mapId) {
    this.leave();
    this.mapId = mapId;
    this.fails = 0;
    if (!this.enabled || typeof window.Peer !== 'function') { this.setMode('solo'); this.h.status('オフライン'); return; }
    this.claim(++this.token);
  }

  leave() {
    this.token++;
    clearTimeout(this.retryTimer);
    try { this.hostConn?.close(); } catch { /* */ }
    for (const { conn } of this.conns.values()) { try { conn.close(); } catch { /* */ } }
    try { this.peer?.destroy(); } catch { /* */ }
    this.peer = null; this.hostConn = null; this.conns.clear();
    this.setMode('solo');
  }

  setMode(m) { this.mode = m; this.h.modeChanged?.(m); }

  roomId() { return ROOM_PREFIX + this.mapId; }

  // 部屋IDを取りに行く（取れたらホスト）
  claim(token) {
    this.setMode('connecting');
    this.h.status('接続中…');
    let p;
    try { p = new window.Peer(this.roomId(), peerOptions()); } catch { this.goSolo(token); return; }
    this.peer = p;
    p.on('open', () => { if (token !== this.token) { p.destroy(); return; } this.becomeHost(p, token); });
    p.on('error', (err) => {
      if (token !== this.token) return;
      if (err.type === 'unavailable-id') { p.destroy(); this.connectAsClient(token); }
      else if (this.mode === 'host') { /* 個別の接続エラーは無視 */ }
      else { p.destroy(); this.goSolo(token); }
    });
  }

  goSolo(token) {
    if (token !== this.token) return;
    this.setMode('solo');
    this.h.status('オフライン（つながりません）');
    clearTimeout(this.retryTimer);
    this.retryTimer = setTimeout(() => { if (token === this.token && this.mode === 'solo') this.claim(token); }, 25000);
  }

  becomeHost(p, token) {
    this.peer = p;
    this.conns.clear();
    this.setMode('host');
    this.fails = 0;
    this.h.status('オンライン');
    p.on('connection', (conn) => {
      conn.on('open', () => { if (token !== this.token) { conn.close(); return; } this.conns.set(conn.peer, { conn, pid: null }); });
      conn.on('data', (d) => {
        if (token !== this.token) return;
        const c = this.conns.get(conn.peer);
        if (!c || c.conn !== conn || !d) return;
        if (d.t === 'hello') {
          if (c.pid) return;
          if (typeof d.pid !== 'string' || !/^[a-z0-9]{1,12}$/.test(d.pid) || d.pid === this.h.localPid ||
              [...this.conns.values()].some(other => other.pid === d.pid)) { conn.close(); return; }
          c.pid = d.pid;
        }
        this.h.onHostData(d, c.pid, conn);
      });
      const drop = () => {
        const c = this.conns.get(conn.peer);
        if (c?.conn !== conn) return;
        this.conns.delete(conn.peer);
        if (c?.pid && token === this.token) { this.h.onLeave(c.pid); this.broadcast({ t: 'leave', pid: c.pid }); }
      };
      conn.on('close', drop);
      conn.on('error', drop);
    });
    p.on('disconnected', () => { if (token === this.token) { try { p.reconnect(); } catch { /* */ } } });
    this.h.onBecomeHost();
  }

  connectAsClient(token) {
    let p;
    try { p = new window.Peer(undefined, peerOptions()); } catch { this.goSolo(token); return; }
    this.peer = p;
    p.on('open', () => {
      if (token !== this.token) { p.destroy(); return; }
      const conn = p.connect(this.roomId(), { reliable: true, serialization: 'json' });
      const to = setTimeout(() => { if (token === this.token && this.mode !== 'client') this.retry(token); }, 8000);
      conn.on('open', () => {
        if (token !== this.token) { conn.close(); return; }
        clearTimeout(to);
        this.hostConn = conn;
        this.fails = 0;
        this.setMode('client');
        this.h.status('オンライン');
        this.h.onBecomeClient(conn);
      });
      conn.on('data', (d) => { if (token === this.token && this.hostConn === conn) { this.lastHostMsg = Date.now(); this.h.onClientData(d); } });
      const lost = () => {
        if (token !== this.token || this.hostConn !== conn) return;
        this.hostConn = null;
        // ホストがいなくなった → 引き継ぎ
        this.h.status('ホスト交代中…');
        this.setMode('connecting');
        try { p.destroy(); } catch { /* */ }
        setTimeout(() => { if (token === this.token) this.claim(token); }, 200 + Math.random() * 1500);
      };
      conn.on('close', lost);
      conn.on('error', lost);
      this.lastHostMsg = Date.now();
      this.lostFn = lost;
    });
    p.on('error', (err) => {
      if (token !== this.token) return;
      if (this.mode === 'client') return;
      if (err.type === 'peer-unavailable' || err.type === 'network' || err.type === 'server-error' || err.type === 'socket-error' || err.type === 'socket-closed') this.retry(token);
      else this.retry(token);
    });
  }

  retry(token) {
    if (token !== this.token) return;
    try { this.peer?.destroy(); } catch { /* */ }
    this.fails++;
    if (this.fails > 3) { this.goSolo(token); return; }
    setTimeout(() => { if (token === this.token) this.claim(token); }, 300 + Math.random() * 1200);
  }

  // バックグラウンドに回ったホストは、他の人にホストを譲る
  handoff() {
    if (this.mode !== 'host' || this.conns.size === 0) return;
    const token = ++this.token;
    for (const { conn } of this.conns.values()) { try { conn.close(); } catch { /* */ } }
    try { this.peer?.destroy(); } catch { /* */ }
    this.conns.clear();
    this.setMode('connecting');
    setTimeout(() => { if (token === this.token) this.connectAsClient(token); }, 2500);
  }

  broadcast(msg, except) {
    if (this.mode !== 'host') return;
    for (const { conn, pid } of this.conns.values()) {
      if (!pid || conn === except) continue;
      try { conn.send(msg); } catch { /* */ }
    }
  }
  sendTo(conn, msg) { try { conn.send(msg); } catch { /* */ } }
  toHost(msg) { if (this.mode === 'client' && this.hostConn) { try { this.hostConn.send(msg); } catch { /* */ } } }
}
