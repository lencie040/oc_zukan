// 島の「お休み帳」。たおした敵と採りつくした素材が、いつ戻るかをマップごとに覚えておく。
// マップを出入りしたり読みこみ直したりしても、ボスや採取ポイントはすぐには復活しない。
// 時刻は実時間（ミリ秒）。ゲームを閉じている間も休みは進む。
const LONGEST = 30 * 60 * 1000; // 端末の時計が戻されても、これより長くは待たせない
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

// enemies: 敵のリスト、nodes: 採取ポイントのリスト、left(n): その採取ポイントが戻るまでの残り秒数
export function remember(book, map, { enemies, nodes, left }, now = Date.now()) {
  const page = { foes: {}, nodes: {} };
  for (const e of enemies) {
    if (e.dead && !e.summoned && e.respawnT > 0) page.foes[e.id] = Math.round(now + e.respawnT * 1000);
  }
  for (const n of nodes) {
    if (n.charges < n.max) page.nodes[n.id] = [n.charges, n.charges <= 0 ? Math.round(now + Math.max(0, left(n)) * 1000) : 0];
  }
  if (Object.keys(page.foes).length || Object.keys(page.nodes).length) book[map] = { at: now, ...page };
  else delete book[map];
  return book;
}

// まだ休んでいる敵と採取ポイントを、残り秒数つきで返す
export function recall(book, map, now = Date.now()) {
  const foes = new Map(), nodes = new Map();
  const page = isObj(book) ? book[map] : null;
  if (!isObj(page)) return { foes, nodes };
  for (const [id, until] of Object.entries(isObj(page.foes) ? page.foes : {})) {
    if (until > now && until - now <= LONGEST) foes.set(id, (until - now) / 1000);
  }
  for (const [id, entry] of Object.entries(isObj(page.nodes) ? page.nodes : {})) {
    if (!Array.isArray(entry)) continue;
    const [charges, until] = entry;
    if (charges > 0) { if (now - page.at < 60000 && now >= page.at) nodes.set(Number(id), { charges, wait: 0 }); }
    else if (until > now && until - now <= LONGEST) nodes.set(Number(id), { charges: 0, wait: (until - now) / 1000 });
  }
  return { foes, nodes };
}

// 期限のすぎたページを捨てて、セーブがふくらまないようにする
export function prune(book, now = Date.now()) {
  if (!isObj(book)) return {};
  for (const map of Object.keys(book)) {
    const { foes, nodes } = recall(book, map, now);
    if (!foes.size && !nodes.size) delete book[map];
  }
  return book;
}
