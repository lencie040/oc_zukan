// 天鳥日誌：日替わりのおねがい・実績と称号・いきもの図鑑・お守り。
// 画面にも3Dにもさわらない計算だけを置き、そのままテストできるようにする。
import { ENEMIES, MAPS, NODES, ITEMS, CHARACTERS } from './data.js';
import { fish } from './fishing.js';

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const count = (v) => (Number.isFinite(v) ? Math.min(1e9, Math.max(0, Math.floor(v))) : 0);

// 文字列から毎回同じ乱数列を作る（同じ日・同じ島なら、だれが遊んでも同じ結果）
export function seeded(text) {
  let h = 2166136261;
  for (const c of text) h = Math.imul(h ^ c.codePointAt(0), 16777619);
  return () => {
    h = (h + 0x6D2B79F5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function dayKey(now = Date.now()) {
  const d = new Date(now);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// ---------------------------------------------------------------------
//  記録の入れもの
// ---------------------------------------------------------------------
export const COUNTS = ['kill', 'boss', 'gather', 'fish', 'cook', 'harvest', 'craft', 'chest', 'star', 'shiny', 'ask'];
export function newLog() {
  return { day: '', asks: [], gift: false, counts: {}, foes: {}, shiny: {}, maps: {}, done: {}, title: '', chests: {} };
}
export const logOf = (save) => (save.log ??= newLog());

export const foes = Object.keys(ENEMIES).filter((id) => ENEMIES[id].exp > 0);
const bosses = foes.filter((id) => ENEMIES[id].boss);
// 出てくる島（手下としてだけ出る敵はいない）
export const habitat = (type) => Object.keys(MAPS).filter((id) => MAPS[id].boss?.type === type || MAPS[id].spawns.some((s) => s.type === type));

// ---------------------------------------------------------------------
//  日替わりのおねがい
// ---------------------------------------------------------------------
const pick = (list, r) => list[Math.floor(r() * list.length)];
// そのレベルでむりなく行ける島
const fits = (m, lv) => m.lv[0] <= lv + 1 && m.lv[0] >= Math.min(lv - 8, 12);
export function makeAsks(day, lv) {
  const r = seeded(`${day}|${lv}`);
  const lands = Object.keys(MAPS).filter((id) => MAPS[id].zone !== 'safe' && fits(MAPS[id], lv));
  const hunts = lands.flatMap((map) => MAPS[map].spawns.filter((s) => s.lv[0] <= lv + 1).map((s) => ({ map, key: s.type })));
  const picks = lands.flatMap((map) => MAPS[map].nodes.filter((n) => NODES[n.type].lv <= lv).map((n) => ({ map, key: NODES[n.type].item })));
  const hunt = pick(hunts, r), find = pick(picks, r);
  const asks = [
    { kind: 'kill', key: hunt.key, map: hunt.map, need: 6 + Math.floor(r() * 5) },
    { kind: 'gather', key: find.key, map: find.map, need: 8 + Math.floor(r() * 7) },
    pick([
      { kind: 'fish', key: '', map: '', need: 3 }, { kind: 'cook', key: '', map: '', need: 1 }, { kind: 'chest', key: '', map: '', need: 3 },
      { kind: 'star', key: '', map: '', need: 5 }, { kind: 'harvest', key: '', map: '', need: 3 },
    ], r),
  ];
  return asks.map((a) => ({ ...a, have: 0, got: false }));
}
export const askText = (a) => ({
  kill: () => `${ENEMIES[a.key].name}を${a.need}体たおす`,
  gather: () => `${ITEMS[a.key].label}を${a.need}個とる`,
  fish: () => `魚を${a.need}匹つる`, cook: () => `料理を${a.need}品つくる`, chest: () => `空の宝箱を${a.need}個あける`,
  star: () => `流れ星を${a.need}個ひろう`, harvest: () => `畑で${a.need}回収穫する`,
})[a.kind]();
export const askSilver = (lv) => 90 + lv * 30;
export const giftSilver = (lv) => 150 + lv * 45;

// 日付が変わっていたら、おねがいと宝箱を新しくする。時計が戻っても作り直しは1日1回分
export function openDay(save, lv, now = Date.now()) {
  const log = logOf(save), day = dayKey(now);
  if (log.day === day && log.asks.length) return false;
  log.day = day; log.asks = makeAsks(day, lv); log.gift = false; log.chests = {};
  return true;
}

// ---------------------------------------------------------------------
//  実績と称号
// ---------------------------------------------------------------------
const sum = (o) => Object.values(o || {}).reduce((a, b) => a + count(b), 0);
const chars = (s) => CHARACTERS.map((c) => s.chars[c.id]).filter((c) => c?.owned);
const counted = (key) => (s) => count(logOf(s).counts[key]);
const sightIds = Object.keys(MAPS).filter((id) => MAPS[id].sight);
export const ACHIEVEMENTS = [
  { id: 'kill1', name: 'はじめの一羽ばたき', title: '見習い冒険者', text: '敵を30体たおす', need: 30, now: counted('kill'), silver: 200 },
  { id: 'kill2', name: '空の守り手', title: '空の守り手', text: '敵を400体たおす', need: 400, now: counted('kill'), silver: 2000 },
  { id: 'kill3', name: '千の翼', title: '千翼の勇士', text: '敵を2000体たおす', need: 2000, now: counted('kill'), silver: 8000, bond: 1 },
  { id: 'boss1', name: '王冠を見上げて', title: '王に挑む者', text: 'ボスを1体たおす', need: 1, now: counted('boss'), silver: 500 },
  { id: 'boss2', name: '四つの王冠', title: '王冠あつめ', text: '4種類のボスをたおす', need: bosses.length, now: (s) => bosses.filter((id) => logOf(s).foes[id]).length, silver: 5000, bond: 2 },
  { id: 'fenix', name: '灰から生まれるもの', title: '緋冠をつぐ者', text: '緋冠のフェネクスを3回たおす', need: 3, now: (s) => count(logOf(s).foes.fenix), silver: 9000, bond: 2 },
  { id: 'book1', name: 'いきもの観察', title: 'いきもの博士', text: `いきもの図鑑を${foes.length}種うめる`, need: foes.length, now: (s) => foes.filter((id) => logOf(s).foes[id]).length, silver: 6000, bond: 1 },
  { id: 'gather1', name: '籠いっぱい', title: '採取屋さん', text: '素材を100回とる', need: 100, now: counted('gather'), silver: 500 },
  { id: 'gather2', name: '島のめぐみ', title: 'めぐみの使い', text: '素材を800回とる', need: 800, now: counted('gather'), silver: 5000 },
  { id: 'fish1', name: '桟橋の常連', title: '桟橋の常連', text: '10種類の魚をつる', need: 10, now: (s) => Object.keys(s.life?.catches || {}).length, silver: 800 },
  { id: 'fish2', name: '雲海の主', title: '雲海の主', text: 'すべての魚をつる', need: Object.keys(fish).length, now: (s) => Object.keys(s.life?.catches || {}).length, silver: 8000, bond: 2 },
  { id: 'life1', name: '畑のある暮らし', title: '畑のとり', text: '畑で30回収穫する', need: 30, now: (s) => count(s.life?.harvests), silver: 1000 },
  { id: 'life2', name: 'まかない上手', title: '天鳥シェフ', text: '料理を4種類つくる', need: 4, now: (s) => Object.keys(s.life?.cooked || {}).length, silver: 1000 },
  { id: 'chest1', name: '宝箱さがし', title: '宝さがし', text: '空の宝箱を15個あける', need: 15, now: counted('chest'), silver: 1000 },
  { id: 'chest2', name: '空の地図持ち', title: '空の地図持ち', text: '空の宝箱を100個あける', need: 100, now: counted('chest'), silver: 6000, bond: 1 },
  { id: 'star1', name: '願いごと', title: '星ひろい', text: '流れ星を20個ひろう', need: 20, now: counted('star'), silver: 1000 },
  { id: 'star2', name: '星のかぞえ歌', title: '星降りの子', text: '流れ星を150個ひろう', need: 150, now: counted('star'), silver: 5000, bond: 1 },
  { id: 'shiny1', name: 'きらめきとの出会い', title: 'きらめき見つけた', text: 'きらめき個体を1体たおす', need: 1, now: counted('shiny'), silver: 1000 },
  { id: 'shiny2', name: '黄金の追いかけっこ', title: '黄金の狩人', text: 'きらめき個体を15体たおす', need: 15, now: counted('shiny'), silver: 7000, bond: 1 },
  { id: 'map1', name: 'ぜんぶの島へ', title: '天鳥の旅人', text: 'すべての島をおとずれる', need: Object.keys(MAPS).length, now: (s) => Object.keys(MAPS).filter((id) => logOf(s).maps[id]).length, silver: 5000, bond: 1 },
  { id: 'sight1', name: '旅の印', title: '印をあつめる者', text: '旅の印をすべてそろえる', need: sightIds.length, now: (s) => sightIds.filter((id) => s.sights?.[id]).length, silver: 4000 },
  { id: 'ask1', name: 'おねがい上手', title: 'みんなの味方', text: '日誌のおねがいを15回かなえる', need: 15, now: counted('ask'), silver: 2000 },
  { id: 'charm1', name: 'お守り職人', title: 'お守り職人', text: 'お守りを1つ、最後まで強くする', need: 3, now: (s) => Math.max(0, ...Object.values(s.charms || {}).map(count)), silver: 3000 },
  { id: 'lv1', name: '高みへ', title: '高みの翼', text: 'キャラをLv30まで育てる', need: 30, now: (s) => Math.max(1, ...chars(s).map((c) => c.lv)), silver: 8000, bond: 2 },
  { id: 'pvp1', name: 'はじめての勝利', title: '決闘者', text: '対人戦で1回勝つ', need: 1, now: (s) => count(s.pvp?.wins), silver: 1000 },
];
const achievement = (id) => ACHIEVEMENTS.find((a) => a.id === id);
export const titleOf = (id) => achievement(id)?.title || '';
// done: 1=達成（ごほうび待ち） 2=受け取り済み
export function checkDone(save) {
  const log = logOf(save), fresh = [];
  for (const a of ACHIEVEMENTS) if (!log.done[a.id] && a.now(save) >= a.need) { log.done[a.id] = 1; fresh.push(a); }
  return fresh;
}
export function claim(save, id) {
  const log = logOf(save), a = achievement(id);
  if (!a || log.done[id] !== 1) return null;
  log.done[id] = 2;
  if (!log.title) log.title = id; // 最初の称号は自動でつける
  return a;
}

// ---------------------------------------------------------------------
//  いきもの図鑑：たおすほど、その敵のことがわかってダメージが上がる
// ---------------------------------------------------------------------
export const FAMILIAR = [10, 50, 200];
export const bossFamiliar = [1, 5, 15];
export const familiarSteps = (type) => (ENEMIES[type]?.boss ? bossFamiliar : FAMILIAR);
export const familiarity = (save, type) => familiarSteps(type).filter((n) => count(save?.log?.foes?.[type]) >= n).length;
export const FAMILIAR_BONUS = 0.03;
export const FOE_NOTES = {
  kumopoko: 'ちぎれた雲がまるまった子。なでると、しっとりしている。', kotorin: '朝いちばんに歌う小鳥。怒ると羽根を飛ばしてくる。',
  hoshimushi: '背中の星は、食べた星草の数だけ光る。', nemutake: 'いつも眠そう。胞子をあびると、こちらまで眠くなる。',
  hyorin: '氷の野をかける狐。足あとに霜の花が咲く。', yukidaman: 'マフラーは手編み。どこで編んだのかは、だれも知らない。',
  denden: 'さわるとぱちぱち。仲よくなると静電気で髪が立つ。', happara: '葉っぱの手紙を運ぶ。急いでいるときは体ごと飛んでくる。',
  raicho: '雷雲を巣にする鳥。直線に走る稲妻に注意。', shogolem: '翠晶がひとつに集まって目をさました。歩くと地面がゆれる。',
  yoibane: '宵の空にとけこむ羽。灯りのそばが好き。', tomoribi: '迷った旅人の足もとを照らす灯籠。機嫌がわるいと火の玉をなげる。',
  akabane: '紅い月の夜に羽化する。羽ばたきは熱風のよう。',
  kyokuko: 'しっぽでオーロラをかきまぜる狐。見つめられたら、もう後ろにいる。', yukifuku: '首がくるりと一回転。羽音のしない夜の見張り番。',
  tsukikurage: '沈んだ月のしずくを食べて光る。ふわふわでも、落とす水は重い。', hoshitatsu: '冠をかぶった海の馬。まっすぐ泳ぐのが何よりの自慢。',
  okibin: '火の山で生まれた炭の子。頭の火が消えると、すこし泣く。', homurage: 'えりまきをひろげて熱い息をはく。日なたぼっこが日課。',
  nox: '真宵の舞踏宮の主。拾参時の鐘が鳴るまで、踊りは終わらない。', oogumo: '洞の星くずを集めて巣をつくる、大きな大きな雲の鳥。',
  raishoking: '雷を宿した翠晶の王。床の金の輪は、三度の雷の合図。', fenix: '緋い冠の不死鳥。いちど灰になっても、もういちどだけ燃えあがる。',
};

// ---------------------------------------------------------------------
//  お守り：工房の素材で作り、1つだけ身につける
// ---------------------------------------------------------------------
const pct = (v) => Math.round(v * 100) + '%';
export const CHARMS = {
  wind:   { name: '疾風のお守り', icon: 'wing',   by: [0.04, 0.06, 0.08], text: (v) => `移動速度 +${pct(v)}`, apply: (st, v) => { st.speed *= 1 + v; }, base: 'cotton', gem: 'thunder', deep: 'aurora' },
  sun:    { name: '陽だまりのお守り', icon: 'heart', by: [0.08, 0.12, 0.16], text: (v) => `最大HP +${pct(v)}`, apply: (st, v) => { st.maxHp = Math.round(st.maxHp * (1 + v)); }, base: 'herb', gem: 'jade', deep: 'ember' },
  fang:   { name: '星牙のお守り', icon: 'sword',  by: [0.06, 0.09, 0.12], text: (v) => `攻撃力 +${pct(v)}`, apply: (st, v) => { st.atkF *= 1 + v; }, base: 'stone', gem: 'starshard', deep: 'ember' },
  shield: { name: '翠晶のお守り', icon: 'jade',   by: [0.05, 0.08, 0.11], text: (v) => `受けるダメージ -${pct(v)}`, apply: (st, v) => { st.defR = 1 - (1 - st.defR) * (1 - v); }, base: 'stone', gem: 'jade', deep: 'pearl' },
  moon:   { name: '月しずくのお守り', icon: 'moon', by: [0.15, 0.22, 0.3], text: (v) => `エナジー回復 +${pct(v)}`, apply: (st, v) => { st.enRegen *= 1 + v; }, base: 'herb', gem: 'ice', deep: 'pearl' },
  clover: { name: 'みのりのお守り', icon: 'herb', by: [0.1, 0.15, 0.2], text: (v) => `採取のおまけ率 +${pct(v)}`, apply: (st, v) => { st.gatherBonus += v; }, base: 'cotton', gem: 'wood', deep: 'aurora' },
  comet:  { name: 'ほうき星のお守り', icon: 'comet', by: [0.08, 0.12, 0.16], text: (v) => `もらえる経験値 +${pct(v)}`, apply: (st, v) => { st.expUp = v; }, base: 'cotton', gem: 'starshard', deep: 'aurora' },
  purse:  { name: 'まねき鳥のお守り', icon: 'silver', by: [0.15, 0.22, 0.3], text: (v) => `敵が落とすシルバー +${pct(v)}`, apply: (st, v) => { st.silverUp = v; }, base: 'stone', gem: 'thunder', deep: 'pearl' },
};
export function charmCost(id, lv) {
  const c = CHARMS[id];
  return [
    { silver: 400, cost: { [c.base]: 12, [c.gem]: 3 } },
    { silver: 3000, cost: { [c.base + '_D']: 10, [c.gem + '_C']: 4, bond: 1 } },
    { silver: 12000, cost: { [c.gem + '_B']: 3, [c.deep + '_C']: 5, bond: 2 } },
  ][lv] || null;
}
export const charmLv = (save, id) => Math.min(3, count(save?.charms?.[id]));
export function wearCharm(st, save) {
  const id = save?.charm, lv = Object.hasOwn(CHARMS, id || '') ? charmLv(save, id) : 0;
  if (lv) CHARMS[id].apply(st, CHARMS[id].by[lv - 1]);
  return st;
}

// ---------------------------------------------------------------------
//  できごとを書きとめる。かなったおねがいと、新しい実績を返す
// ---------------------------------------------------------------------
export function note(save, kind, key = '', n = 1, now = Date.now()) {
  const log = logOf(save);
  if (COUNTS.includes(kind)) log.counts[kind] = count(log.counts[kind]) + n;
  if (kind === 'kill') log.foes[key] = count(log.foes[key]) + n;
  if (kind === 'shiny') log.shiny[key] = count(log.shiny[key]) + n;
  if (kind === 'visit' && Object.hasOwn(MAPS, key)) log.maps[key] = 1;
  const asks = [];
  if (log.day === dayKey(now)) for (const a of log.asks) {
    if (a.kind !== kind || a.have >= a.need || (a.key && a.key !== key)) continue;
    a.have = Math.min(a.need, a.have + n);
    if (a.have >= a.need) asks.push(a);
  }
  return { asks, done: checkDone(save) };
}
// 受け取れるごほうびの数（メニューの印に使う）
export function waiting(save) {
  const log = logOf(save);
  return log.asks.filter((a) => a.have >= a.need && !a.got).length + (log.asks.length && log.asks.every((a) => a.got) && !log.gift ? 1 : 0)
    + Object.values(log.done).filter((v) => v === 1).length;
}

// ---------------------------------------------------------------------
//  セーブの点検（こわれた・手で書きかえられた値を、遊べる形にそろえる）
// ---------------------------------------------------------------------
const tally = (raw, keys) => Object.fromEntries(Object.entries(isObj(raw) ? raw : {}).filter(([k, n]) => keys.includes(k) && count(n) > 0).map(([k, n]) => [k, count(n)]));
const KINDS = ['kill', 'gather', 'fish', 'cook', 'chest', 'star', 'harvest'];
function goodAsk(a) {
  if (!isObj(a) || !KINDS.includes(a.kind) || !(count(a.need) > 0)) return false;
  if (a.kind === 'kill') return foes.includes(a.key);
  if (a.kind === 'gather') return Object.hasOwn(ITEMS, a.key) && !!ITEMS[a.key].label;
  return true;
}
export function normalizeLog(raw) {
  const s = isObj(raw) ? raw : {}, ids = Object.keys(MAPS);
  const asks = Array.isArray(s.asks) && s.asks.length === 3 && s.asks.every(goodAsk)
    ? s.asks.map((a) => ({ kind: a.kind, key: ['kill', 'gather'].includes(a.kind) ? a.key : '', map: ids.includes(a.map) ? a.map : '', need: count(a.need), have: Math.min(count(a.need), count(a.have)), got: !!a.got })) : [];
  const done = {}, chests = {};
  for (const a of ACHIEVEMENTS) if ([1, 2].includes(s.done?.[a.id])) done[a.id] = s.done[a.id];
  for (const [map, list] of Object.entries(isObj(s.chests) ? s.chests : {})) if (ids.includes(map) && Array.isArray(list)) chests[map] = list.filter((i) => Number.isInteger(i) && i >= 0 && i < 9);
  return {
    day: typeof s.day === 'string' ? s.day.slice(0, 10) : '', asks, gift: !!s.gift, counts: tally(s.counts, COUNTS),
    foes: tally(s.foes, foes), shiny: tally(s.shiny, foes), maps: tally(s.maps, ids), done, chests, title: done[s.title] === 2 ? s.title : '',
  };
}
export function normalizeCharms(s) {
  const charms = {};
  for (const id of Object.keys(CHARMS)) { const lv = Math.min(3, count(s.charms?.[id])); if (lv) charms[id] = lv; }
  return { charms, charm: charms[s.charm] ? s.charm : '' };
}
