// =====================================================================
//  天鳥界オンライン — ゲームデータ
//  スプレッドシート「天鳥界」のキャラ情報はここに書き写してあります。
//  キャラを増やすときは CHARACTERS に1件足して、
//  イラストを リポジトリの「天鳥界/」フォルダ に「0006.png」のように置くだけでOK。
//  kit（スキルの動き）を書かなければ、属性とステータスから自動で作られます。
// =====================================================================

// イラスト置き場（このフォルダから見た相対パス）
export const IMG_BASE = '../天鳥界/';

export const RANKS = ['E', 'D', 'C', 'B', 'A', 'S', 'SS', 'SSS'];

// ---------------------------------------------------------------------
//  属性（まだ出てきていない属性も、今後のために用意）
// ---------------------------------------------------------------------
export const ELEMENTS = {
  氷: { color: '#7cc8ff', trait: '攻撃が当たると相手を1.5秒スロー(25%)' },
  飛: { color: '#c9b6ff', trait: '移動速度+8%' },
  電: { color: '#ffd93b', trait: '攻撃が当たると12%で0.6秒スタン' },
  草: { color: '#5fd38a', trait: '与ダメージの4%を回復' },
  火: { color: '#ff7a59', trait: '攻撃が当たると3秒やけど(毎秒小ダメージ)' },
  水: { color: '#4fa3ff', trait: 'HP自然回復+50%' },
  光: { color: '#fff3a0', trait: 'スキルの再使用時間-8%' },
  闇: { color: '#9a7cff', trait: '敵を倒すとHPを5%回復' },
};

// 攻撃側 → 防御側 の倍率（書いていない組み合わせは1倍、同じ属性は0.85倍）
export const ELEMENT_CHART = {
  氷: { 草: 1.5, 飛: 1.5 },
  電: { 飛: 1.5, 水: 1.5 },
  草: { 電: 1.5, 水: 1.5 },
  飛: { 草: 1.5 },
  火: { 氷: 1.5, 草: 1.5 },
  水: { 火: 1.5 },
  光: { 闇: 1.5 },
  闇: { 光: 1.5 },
};

// ---------------------------------------------------------------------
//  ステータスの使い方（Albion風に変換）
//   体力   → 最大HP
//   攻撃力 → 与えるダメージ
//   防御力 → 受けるダメージ軽減
//   素早さ → 移動速度・通常攻撃の速さ
//   知能   → エナジー(スキルのMP)・エナジー回復・再使用時間短縮
//   コミュ力 → Albionに無いステータス。採取のおまけ・売値アップ・近くに仲間がいるとEXPアップ
// ---------------------------------------------------------------------
export const STAT_LABELS = {
  hp: '体力', atk: '攻撃力', def: '防御力', com: 'コミュ力', spd: '素早さ', int: '知能',
};

export const CHARACTERS = [
  {
    id: 1,
    name: 'ちいさな姫 フルリーア',
    short: 'フルリーア',
    kana: 'ちいさなひめ ふるりーあ',
    rank: 'SS', cost: 4.5,
    world: '天鳥界', galaxy: 'ハニョ銀河', system: 'ハニョ星系', planet: 'ハニョ星', country: 'フルリーア国',
    stats: { hp: 45, atk: 35, def: 29, com: 44, spd: 107, int: 37 },
    elements: ['氷', '飛'],
    img: '0001.png', height: 2.9,
    text: {
      active: '「ふえぇぇぇ」前方20mへ威力30の弾幕を放ち、後方へ9mジャンプ',
      passive: '「はわわ...」攻撃ヒット時、自身のHPを即座に30回復',
      special: '「なのです！」専用武器「なにするのです！？」を1つ手にいれる',
      weapon: '「なにするのです！？」移動速度1.7倍と復活予約(30%)を付与するフィールドを展開する',
    },
    kit: {
      basic: { kind: 'shot', range: 11, power: 20, speed: 24, look: 'star' },
      q: { name: 'ふえぇぇぇ', cd: 7, en: 18, acts: [
        { kind: 'barrage', range: 20, power: 30, count: 7, spread: 40, speed: 26, look: 'star' },
        { kind: 'leap', dist: -9 },
      ] },
      // 専用武器：クールタイムなしの使い切り。スペシャルで手にいれた数だけ連続で使える
      w: { name: 'なにするのです！？', item: 'nanisuru', cd: 0.25, en: 0, acts: [
        { kind: 'field', radius: 6, dur: 9, buff: { speed: 1.7, revive: 0.3 } },
      ] },
      e: { name: 'なのです！', cd: 26, en: 25, acts: [{ kind: 'grant', item: 'nanisuru', max: 99 }] },
      passive: { name: 'はわわ...', kind: 'healOnHit', amount: 30, icd: 0.2 },
    },
  },
  {
    id: 2,
    name: '翠晶覚醒 ばぼちゃん',
    short: 'ばぼちゃん',
    kana: 'すいしょうかくせい ばぼちゃん',
    rank: 'S', cost: 4.0,
    world: '天鳥界', galaxy: 'ハニョ銀河', system: 'クロネ星系', planet: 'クロネ星', country: 'バボ国',
    stats: { hp: 125, atk: 80, def: 125, com: 100, spd: 50, int: 120 },
    elements: ['電', '草'],
    img: '0002.png', height: 2.2,
    text: {
      active: '「301」威力50の雷を前方10mに2秒間放つ。自身は2秒間硬直する。',
      passive: '「ネメシス」アクティブスキル発動時、30%の確率でもう一回発動する',
      special: '「ホライゾン」前方4m(扇形-横幅3m)の相手を2秒スタンさせる',
      weapon: '',
    },
    kit: {
      basic: { kind: 'melee', range: 2.8, power: 24, arc: 100 },
      q: { name: '301', cd: 9, en: 22, acts: [
        { kind: 'beam', range: 10, width: 1.8, dur: 2, tick: 0.4, power: 50, selfRoot: true },
      ] },
      e: { name: 'ホライゾン', cd: 15, en: 25, acts: [
        { kind: 'cone', range: 4, width: 3, power: 18, stun: 2 },
      ] },
      passive: { name: 'ネメシス', kind: 'recast', slot: 'q', chance: 0.3 },
    },
  },
  {
    id: 3,
    name: '闇夜の舞踏会 グラムシェー',
    short: 'グラムシェー',
    kana: 'やみよのぶとうかい ぐらむしぇー',
    rank: 'SS', cost: 4.3,
    world: '天鳥界', galaxy: 'ハニョ銀河', system: 'ハニョ星系', planet: 'ハニョ星', country: 'レー国',
    stats: { hp: 75, atk: 73, def: 45, com: 67, spd: 42, int: 180 },
    elements: ['闇', '飛'],
    img: '0003.png', height: 3.1,
    text: {
      active: '「暗がりの城」自身の周囲7mの敵に4秒間、暗闇を付与する。暗闇の敵は新たな攻撃を開始できない。',
      passive: '「真宵の深度」アクティブを使うたびに攻撃力が1.1倍、1.2倍…と最大1.5倍まで上がる。使わない間は10秒ごとに1段階下がる。',
      special: '「ナイト・オブ・ルチノー・ビヨンド」専用武器「御伽噺の闇」を1つ手にいれる',
      weapon: '「御伽噺の闇」前方13mへ威力10の大きな弾幕を1つ放つ',
    },
    kit: {
      basic: { kind: 'shot', range: 10, power: 20, speed: 22 },
      q: { name: '暗がりの城', cd: 9, en: 22, acts: [{ kind: 'blind', radius: 7, dur: 4 }] },
      w: { name: '御伽噺の闇', item: 'otogi', cd: 0.25, en: 0, acts: [
        { kind: 'shot', range: 13, power: 10, speed: 16, look: 'eclipse', radius: 1.2 },
      ] },
      e: { name: 'ナイト・オブ・ルチノー・ビヨンド', cd: 18, en: 25, acts: [{ kind: 'grant', item: 'otogi', max: 99 }] },
      passive: { name: '真宵の深度', kind: 'depth', max: 5, decay: 10 },
    },
  },
  {
    id: 4,
    name: '緑青の精霊 ドギミゴ',
    short: 'ドギミゴ',
    kana: 'ろくしょうのせいれい どぎみご',
    rank: 'C', cost: 1.7,
    world: '天鳥界', galaxy: 'ハニョ銀河', system: 'ハニョ星系', planet: 'ハニョ星', country: 'フルリーア国',
    stats: { hp: 107, atk: 85, def: 54, com: 7, spd: 2, int: 15 },
    elements: ['草'],
    img: '0004.png', height: 2.15, facesLeft: true,
    text: {
      active: '「おきみこ」前方15mへ突進し、当たった敵に威力15のダメージ',
      passive: '「ごみごーみ」資源を入手すると自身のHPを即座に45回復',
      special: '「浮黄身」宙に2秒間浮く。浮いている間はダメージを受けない。妨害効果はそのまま受ける。',
      weapon: '',
    },
    kit: {
      basic: { kind: 'melee', range: 2.6, power: 24 },
      q: { name: 'おきみこ', cd: 8, en: 18, acts: [
        { kind: 'dash', range: 15, radius: 0.65, dur: 0.5, power: 15 },
      ] },
      e: { name: '浮黄身', cd: 16, en: 24, acts: [{ kind: 'float', dur: 2 }] },
      passive: { name: 'ごみごーみ', kind: 'healOnResource', amount: 45 },
    },
  },
  {
    id: 5,
    name: 'ちいさな車掌 ミルキキシェー',
    short: 'ミルキキシェー',
    kana: 'ちいさなしゃしょう みるききしぇー',
    rank: 'SS', cost: 4.4,
    world: '天鳥界', galaxy: 'ハニョ銀河', system: 'ハニョ星系', planet: 'ハニョ星', country: 'レー国',
    stats: { hp: 35, atk: 140, def: 55, com: 33, spd: 41, int: 33 },
    elements: ['光', '飛'],
    img: '0005.png', height: 2.8,
    text: {
      active: '「しゅっぱーつ！」前方50mへ夢の列車を発進させる。当たった敵に威力30のダメージ',
      passive: '「ふあぁぁ...」一部のデバフ(現状はスタンのみ)を受けない',
      special: '「ポッポー！」夢の列車へ搭乗し、50m先まで発進させる。当たった敵に威力50のダメージ',
      weapon: '',
    },
    kit: {
      basic: { kind: 'shot', range: 10, power: 20, speed: 22, look: 'star' },
      // 夢の列車は木や段差の上を走る。durは50mを走りきる秒数
      q: { name: 'しゅっぱーつ！', cd: 8, en: 20, acts: [
        { kind: 'train', range: 50, radius: 1.3, dur: 1.8, power: 30 },
      ] },
      e: { name: 'ポッポー！', cd: 16, en: 28, acts: [
        { kind: 'ride', range: 50, radius: 1.3, dur: 1.9, power: 50 },
      ] },
      passive: { name: 'ふあぁぁ...', kind: 'resist', debuffs: ['stun'] },
    },
  },
];

// 専用武器などのキャラ持ち物
export const KIT_ITEMS = {
  otogi: { name: '御伽噺の闇', icon: 'otogi' },
  nanisuru: { name: 'なにするのです！？', icon: 'nanisuru' },
};

// ---------------------------------------------------------------------
//  素材・アイテム
// ---------------------------------------------------------------------
import { registerMaterials } from './ranks.js';
import { provisions } from './life.js';
export const ITEMS = {
  ...provisions,
  cotton:    { name: '雲わた',       icon: 'cotton', price: 6 },
  herb:      { name: '星草',         icon: 'herb', price: 6 },
  stone:     { name: '星の小石',     icon: 'stone', price: 7 },
  wood:      { name: '星屑の木材',   icon: 'wood', price: 14 },
  ice:       { name: '氷晶',         icon: 'ice', price: 26 },
  jade:      { name: '翠晶',         icon: 'jade', price: 30 },
  starshard: { name: '星のかけら',   icon: 'starshard', price: 18 },
  thunder:   { name: '雷のかけら',   icon: 'thunder', price: 24 },
  aurora:    { name: '極光の羽根',   icon: 'aurora', price: 40 },
  pearl:     { name: '月の真珠',     icon: 'pearl', price: 44 },
  ember:     { name: '熾火石',       icon: 'ember', price: 42 },
  bond:      { name: '絆の結晶',     icon: 'bond', price: 500 },
  potion:    { name: '回復薬',       icon: 'potion', price: 40, use: { heal: 0.35 } },
  potion2:   { name: '上回復薬',     icon: 'potion2', price: 120, use: { heal: 0.6 } },
};

export const RECIPES = [
  { out: 'potion', n: 2, cost: { herb: 3, cotton: 1 } },
  { out: 'potion2', n: 2, cost: { herb_D: 2, ice_C: 1, starshard_D: 1 } },
  { out: 'potion2', n: 2, cost: { herb_D: 2, jade_C: 1, thunder_D: 1 } },
  { out: 'potion2', n: 5, cost: { aurora_D: 1, pearl_D: 1, ember_D: 1, herb_D: 3 } },
];

export const SHOP = [
  { item: 'potion', price: 120 },
];

// 覚醒（Albionの装備ティアの代わり）★1〜★5、1つにつき全ステータス+6%
export const AWAKEN = [
  { silver: 500,   cost: { cotton: 10, stone: 10 } },
  { silver: 1500,  cost: { wood_D: 8, starshard_D: 3 } },
  { silver: 4000,  cost: { ice_C: 6, jade_C: 5 } },
  { silver: 10000, cost: { jade_B: 4, thunder_C: 6, bond: 1 } },
  { silver: 25000, cost: { ice_B: 8, jade_B: 8, starshard_A: 1, bond: 3 } },
];

// キャラ解放：コスト×1000シルバー＋ランクに応じた絆の結晶
export const UNLOCK_BOND = { E: 0, D: 0, C: 0, B: 1, A: 1, S: 1, SS: 2, SSS: 3 };

// ---------------------------------------------------------------------
//  採取ポイント
// ---------------------------------------------------------------------
export const NODES = {
  rice:   { name: '雲米の稲穂', item: 'rice', lv: 4, look: 'rice', color: '#ffcf55' },
  berry:  { name: '月いちごの株', item: 'berry', lv: 5, look: 'berry', color: '#ff629a' },
  carrot: { name: 'あかね人参の畑', item: 'carrot', lv: 5, look: 'carrot', color: '#ff9144' },
  stardust: { name: '流星の結晶', item: 'starshard', lv: 12, look: 'crystal', color: '#e59dff' },
  fulgurite: { name: '雷光の結晶', item: 'thunder', lv: 15, look: 'crystal', color: '#ffe044' },
  aurorite: { name: '極光の羽柱', item: 'aurora', lv: 16, look: 'crystal', color: '#7dffd0' },
  shell:  { name: '真珠貝', item: 'pearl', lv: 19, look: 'shell', color: '#ffd9f0' },
  emberite: { name: '熾火の鉱床', item: 'ember', lv: 18, look: 'ember', color: '#ff8a45' },
  cotton: { name: '雲わたの茂み', item: 'cotton', lv: 1, look: 'puff', color: '#ffffff' },
  herb:   { name: '星草',         item: 'herb',   lv: 1, look: 'herb', color: '#8ef0b5' },
  stone:  { name: '星の岩',       item: 'stone',  lv: 1, look: 'rock', color: '#c7b8e8' },
  wood:   { name: '星屑の若木',   item: 'wood',   lv: 4, look: 'sapling', color: '#7ad1c0' },
  ice:    { name: '氷晶の柱',     item: 'ice',    lv: 8, look: 'crystal', color: '#a8e4ff' },
  jade:   { name: '翠晶の柱',     item: 'jade',   lv: 6, look: 'crystal', color: '#4fe0a0' },
};

registerMaterials(ITEMS, NODES);

// ---------------------------------------------------------------------
//  敵（見た目はイラストの雰囲気に合わせてその場で描いています）
//  ai: melee=近接 / shot=弾を撃つ / lob=地面に範囲攻撃 / line=直線攻撃
// ---------------------------------------------------------------------
export const ENEMIES = {
  kumopoko:  { name: 'くもぽこ',   el: ['氷'],       look: 'cloud',  color: '#ffffff', accent: '#9fd2ff', size: 1.1, hp: 1.0, atk: 1.0, spd: 2.6, ai: 'melee', range: 2.2, aggro: 9,  exp: 1.0, drops: { cotton: 0.4 } },
  kotorin:   { name: 'ことりん',   el: ['飛'],       look: 'bird',   color: '#ffd27a', accent: '#ff9cc8', size: 1.0, hp: 0.8, atk: 0.9, spd: 3.2, ai: 'shot',  range: 8,   aggro: 11, exp: 1.1, drops: { cotton: 0.3 } },
  hoshimushi:{ name: 'ほしむし',   el: ['草'],       look: 'bug',    color: '#9be37f', accent: '#fff27a', size: 1.0, hp: 1.2, atk: 1.0, spd: 2.8, ai: 'melee', range: 2.2, aggro: 9,  exp: 1.2, drops: { herb: 0.35, starshard: 0.15 } },
  nemutake:  { name: 'ねむたけ',   el: ['草'],       look: 'mushroom', color: '#f5a3c7', accent: '#fff', size: 1.2, hp: 1.5, atk: 1.1, spd: 1.9, ai: 'lob',  range: 6,   aggro: 8,  exp: 1.4, drops: { herb: 0.5, starshard: 0.2 } },
  hyorin:    { name: 'ひょうりん', el: ['氷'],       look: 'fox',    color: '#cdeeff', accent: '#7cc8ff', size: 1.3, hp: 1.3, atk: 1.25, spd: 3.6, ai: 'melee', range: 2.4, aggro: 11, exp: 1.6, drops: { ice: 0.3, starshard: 0.2 } },
  yukidaman: { name: 'ゆきだまん', el: ['氷'],       look: 'snowman', color: '#f4fbff', accent: '#ff9cc8', size: 1.4, hp: 1.6, atk: 1.2, spd: 1.8, ai: 'lob',  range: 9,   aggro: 11, exp: 1.7, drops: { ice: 0.4 } },
  denden:    { name: 'でんでん',   el: ['電'],       look: 'spark',  color: '#fff07a', accent: '#ffb02e', size: 1.0, hp: 1.1, atk: 1.15, spd: 3.0, ai: 'melee', range: 2.2, aggro: 10, exp: 1.4, drops: { thunder: 0.3 } },
  happara:   { name: 'はっぱら',   el: ['草'],       look: 'leaf',   color: '#6fd39b', accent: '#c7ff9a', size: 1.1, hp: 1.0, atk: 1.1, spd: 2.6, ai: 'shot',  range: 9,   aggro: 11, exp: 1.4, drops: { herb: 0.4, jade: 0.15 } },
  raicho:    { name: 'らいちょう', el: ['電', '飛'], look: 'bird',   color: '#fff3a6', accent: '#7aa8ff', size: 1.3, hp: 1.2, atk: 1.3, spd: 3.4, ai: 'line',  range: 10,  aggro: 12, exp: 1.8, drops: { thunder: 0.4 } },
  shogolem:  { name: 'しょうゴーレム', el: ['草', '電'], look: 'golem', color: '#7fe3b8', accent: '#3fbf8a', size: 1.8, hp: 2.6, atk: 1.5, spd: 1.7, ai: 'lob', range: 3.5, aggro: 9, exp: 2.4, drops: { jade: 0.6, thunder: 0.2 } },
  yoibane: { name: 'よいばね', el: ['飛'], look: 'moth', color: '#b099ff', accent: '#fff1a7', size: 1.1, hp: 0.9, atk: 0.9, spd: 2.8, ai: 'shot', range: 7, aggro: 10, exp: 1, drops: { cotton: 0.4, starshard: 0.12 } },
  tomoribi: { name: 'ともりび', el: ['光'], look: 'lantern', color: '#ff986e', accent: '#fff3a0', size: 1.25, hp: 1.3, atk: 1.15, spd: 2.2, ai: 'lob', range: 8, aggro: 11, exp: 1.45, drops: { starshard: 0.35, herb: 0.25 } },
  akabane: { name: 'あかばね', el: ['火', '飛'], look: 'moth', color: '#fb567c', accent: '#ffd593', size: 1.6, hp: 1.8, atk: 1.45, spd: 3.4, ai: 'line', range: 9, aggro: 12, exp: 1.9, drops: { thunder: 0.3, starshard: 0.3 } },
  // 奥地の島の敵
  kyokuko:  { name: 'きょくこ',   el: ['光', '氷'], look: 'fox',    color: '#bff7e2', accent: '#a48bff', size: 1.45, hp: 1.7, atk: 1.4, spd: 3.8, ai: 'melee', range: 2.4, aggro: 12, exp: 2.0, drops: { aurora: 0.3, ice: 0.25 } },
  yukifuku: { name: 'ゆきふく',   el: ['飛', '氷'], look: 'owl',    color: '#eaf4ff', accent: '#7f9be8', size: 1.4, hp: 1.4, atk: 1.35, spd: 3.0, ai: 'shot',  range: 10,  aggro: 13, exp: 1.9, drops: { aurora: 0.25, starshard: 0.3 } },
  tsukikurage: { name: 'つきくらげ', el: ['水', '光'], look: 'jelly', color: '#a9d8ff', accent: '#ffb3e2', size: 1.5, hp: 1.7, atk: 1.4, spd: 2.0, ai: 'lob', range: 9, aggro: 11, exp: 2.1, drops: { pearl: 0.3, starshard: 0.25 } },
  hoshitatsu: { name: 'ほしたつ', el: ['水'],       look: 'seahorse', color: '#6fd6cf', accent: '#ffe08a', size: 1.6, hp: 1.9, atk: 1.5, spd: 3.3, ai: 'line', range: 9, aggro: 12, exp: 2.2, drops: { pearl: 0.35, jade: 0.2 } },
  okibin:   { name: 'おきびん',   el: ['火'],       look: 'coal',   color: '#6a4152', accent: '#ff9a3d', size: 1.25, hp: 1.5, atk: 1.45, spd: 3.1, ai: 'melee', range: 2.3, aggro: 11, exp: 1.9, drops: { ember: 0.3, stone: 0.3 } },
  homurage: { name: 'ほむらげ',   el: ['火'],       look: 'lizard', color: '#ff7a4d', accent: '#ffd36b', size: 1.5, hp: 1.8, atk: 1.5, spd: 3.2, ai: 'shot',  range: 9,   aggro: 12, exp: 2.2, drops: { ember: 0.35, thunder: 0.2 } },
  // 雷晶キングの破壊可能な翠晶。移動・攻撃・討伐報酬はなし。
  jadeCore: { name: '雷を宿す翠晶', el: ['電'], look: 'core', color: '#28d7af', accent: '#fff280', size: 2.2, hp: 1.1, atk: 0, spd: 0, ai: 'core', exp: 0 },
  // ボス
  nox: { name: '仮面公ノクス', el: ['飛', '闇'], look: 'moth', color: '#7533ac', accent: '#ffbf83', size: 4.6, hp: 15, atk: 1.55, spd: 2.3, ai: 'boss', range: 12, aggro: 16, exp: 33, boss: true, drops: { bond: 1, starshard: 1, thunder: 0.7 }, summon: 'yoibane' },
  oogumo:    { name: 'おおぐもドリ', el: ['飛', '氷'], look: 'bird', color: '#ffffff', accent: '#9fd2ff', size: 4.2, hp: 14, atk: 1.6, spd: 3.0, ai: 'boss', range: 12, aggro: 16, exp: 25, boss: true, drops: { bond: 1, starshard: 1, ice: 1 }, summon: 'kumopoko' },
  fenix: { name: '緋冠のフェネクス', el: ['火', '飛'], look: 'phoenix', color: '#ff6a3d', accent: '#ffd45e', size: 5.0, hp: 17, atk: 1.75, spd: 3.0, ai: 'boss', range: 13, aggro: 17, exp: 46, boss: true, drops: { bond: 1, ember: 1, aurora: 0.6, pearl: 0.6 }, summon: 'okibin' },
  raishoking:{ name: '雷晶キング', el: ['電', '草'], look: 'golem', color: '#9ff0c8', accent: '#ffd93b', size: 4.8, hp: 16, atk: 1.9, spd: 2.4, ai: 'boss', range: 12, aggro: 16, exp: 40, boss: true, drops: { bond: 1, jade: 1, thunder: 1 }, summon: 'denden' },
};

// ---------------------------------------------------------------------
//  見た目のテーマ（イラストのパステル感に合わせた配色）
// ---------------------------------------------------------------------
const moonlight = {
  ground: ['#6761a9', '#ac86ca'], path: '#dec0bd', cliff: ['#8274ae', '#393668'],
  sky: ['#242158', '#ef97b5'], fog: '#7571b4', sea: '#685895', seaShade: '#352753', light: '#ffe1da',
  tree: 'puff', treeColors: ['#e890b9', '#bd8bdd', '#8c97ee'], flowers: ['#ffc0dc', '#ffe3a3', '#cfbfff'],
  rock: '#9783bf', dark: true,
};

export const THEMES = {
  harvest: {
    ground: ['#e7b352', '#fff0a1'], path: '#fff4d4', cliff: ['#ca9e81', '#886596'], sky: ['#679edf','#ffdec9'],
    fog: '#ffedd4', sea: '#fef3dd', seaShade: '#cbaecf', light: '#fff0cf', rock: '#ce9c86', weather: 'hanyo',
    tree: 'puff', treeColors: ['#e9754b','#ffb160','#ffde6c'], flowers: ['#ff8950','#ffffff','#fff484'],
  },
  frost: {
    ...moonlight, ground: ['#6c97c9','#c2f5ed'], path: '#e7efff', sky: ['#173a68','#91ffcb'], fog: '#bbe6ff',
    tree: 'ice', treeColors: ['#c9faff','#85b8f5','#ace5ff'], rock: '#93bce0', light: '#beeaff', weather: 'glacier',
  },
  lotus: {
    ...moonlight, ground: ['#337686','#85b9a2'], path: '#cfc9d8', sky: ['#293277','#85ddd8'], fog: '#93cee0',
    tree: 'willow', treeColors: ['#6ae9cb','#40a8b0','#8e93d5'], flowers: ['#ffcaff','#fff2d6'], weather: 'dusk',
  },
  eclipse: {
    ...moonlight, ground: ['#392f68','#82548d'], path: '#cd957e', sky: ['#1d123b','#fd785d'], light: '#ffb8a5',
    tree: 'spire', treeColors: ['#723961','#ef775e','#744179'], rock: '#786396', weather: 'scarlet',
  },
  orchard: {
    ground: ['#86ba60','#dcf4a0'], path: '#ffdeaa', cliff: ['#9abb78','#577973'], sky: ['#60cbe3','#fffaac'],
    fog: '#e1f5ca', sea: '#f6ffe4', seaShade: '#a0d5ca', light: '#fff7c9', rock: '#b5ab87', weather: 'kurone',
    tree: 'jade', treeColors: ['#81c954','#4bac70','#b1d651'], flowers: ['#ff9857','#fff5d6','#ffe06f'],
  },
  dynamo: {
    ...moonlight, ground: ['#224755','#47747d'], path: '#95b5ad', sky: ['#13224c','#97d3b1'], fog: '#537c98',
    tree: 'crystal', treeColors: ['#46edba','#fff583','#8ceeff'], rock: '#40607b', light: '#bfe4fc', weather: 'wilds',
  },
  // veil は地面や木に映る光（aurora=オーロラの帯 / water=水面のゆらぎ）、lava は地面の割れ目を流れる溶岩
  aurora: {
    ...moonlight, ground: ['#5f86bd','#bfe3ea'], path: '#dfe9ff', cliff: ['#7f9bd0','#2f3a72'], sky: ['#101a4a','#6fe3c0'], fog: '#6f9fc4',
    sea: '#4f7fb0', seaShade: '#22305f', light: '#e6f2ff', rock: '#8aa6d8', weather: 'aurora',
    tree: 'ice', treeColors: ['#b4ffe6','#c3b4ff','#e0f8ff'], flowers: ['#b4ffe6','#e4dcff'], veil: ['aurora','#59ffbe','#9a7dff'],
  },
  reef: {
    ...moonlight, ground: ['#2f7f93','#8fd0b8'], path: '#f1e2c4', cliff: ['#5f8fae','#22365f'], sky: ['#12285f','#6fd0dc'], fog: '#4f9db4',
    sea: '#2f7a9c', seaShade: '#143a5f', light: '#e4fbff', rock: '#7aa3b5', weather: 'reef',
    tree: 'coral', treeColors: ['#ff8fae','#ffb97e','#b495ff','#ff7f8f'], flowers: ['#ffd0e6','#fff0b8','#9ff5e6'], veil: ['water','#b8fff2','#6fe0ff'],
  },
  ember: {
    ...moonlight, ground: ['#5b3a48','#91605a'], path: '#d3a078', cliff: ['#7a4448','#2b1629'], sky: ['#2b1226','#ff9152'], fog: '#96503f',
    sea: '#8a3a34', seaShade: '#3b1626', light: '#ffd2a6', rock: '#745360', weather: 'ember',
    tree: 'charred', treeColors: ['#ff8f42','#ffb84d','#f0623c'], flowers: ['#ffb84d','#ff8f6b'], lava: true,
  },
  crater: {
    ...moonlight, ground: ['#4a2c3c','#7a4a49'], path: '#b9835f', cliff: ['#5a3038','#1f0f1e'], sky: ['#1c0a18','#8a3426'], fog: '#5e2a2a',
    sea: '#7a2d28', seaShade: '#2c0f1b', light: '#ffc795', rock: '#61414d', weather: 'ember',
    tree: 'charred', treeColors: ['#ff8f42','#ffc04d','#f0623c'], flowers: ['#ffb84d'], lava: true,
  },
  moon: { ...moonlight, tree: 'star' },
  dusk: { ...moonlight, ground: ['#586baf', '#ce89bd'], path: '#ffdeb9' },
  lantern: { ...moonlight, ground: ['#2c697d', '#75afa3'], sky: ['#13294e', '#89c5ba'], fog: '#528598', path: '#b9b29d', tree: 'willow', treeColors: ['#59c8bb', '#6198ce', '#5cafa1'], flowers: ['#fff1b4', '#91fff2'] },
  scarlet: { ...moonlight, ground: ['#793553', '#d66488'], cliff: ['#ac607a', '#421844'], sky: ['#45183e', '#ff8978'], fog: '#af5878', sea: '#a63864', light: '#ffb998', tree: 'spire', treeColors: ['#8e335b', '#632e59', '#923d6d'], rock: '#884f78' },
  ballroom: { ...moonlight, ground: ['#402955', '#703971'], path: '#d76886', tree: 'spire', treeColors: ['#785989', '#664561', '#64458d'] },
  hanyo:   { ground: ['#a6de98', '#d9f2b2'], path: '#f6e6c6', cliff: ['#b8a8dc', '#8a7bbf'], sky: ['#7fbaff', '#ffe6f3'], fog: '#e9f0ff', sea: '#ffffff', seaShade: '#c7dcff', light: '#fff4e6', tree: 'puff', treeColors: ['#ffffff', '#ffd9ec', '#d8ecff'], flowers: ['#ffb3d1', '#fff2a8', '#c9b6ff', '#ffffff'], rock: '#c9bfe6' },
  forest:  { ground: ['#8fd1a0', '#bfe6b0'], path: '#e8d7b6', cliff: ['#8f86c4', '#5f5799'], sky: ['#6f7fe0', '#ffd6ea'], fog: '#d8dcff', sea: '#eef0ff', seaShade: '#a9b2f0', light: '#ffe9f4', tree: 'star', treeColors: ['#4fb7a0', '#3f9fa8', '#6fcfa8'], flowers: ['#fff2a8', '#c9b6ff', '#9fe7ff'], rock: '#a9a1d6' },
  glacier: { ground: ['#bcdcf5', '#e6f3fd'], path: '#a9c8e6', cliff: ['#9fc6ea', '#6f97c4'], sky: ['#7cc4ff', '#eaf6ff'], fog: '#e2f1ff', sea: '#f4faff', seaShade: '#bfe2ff', light: '#f4f8ff', tree: 'ice', treeColors: ['#bfe9ff', '#e6f6ff', '#9fd8ff'], flowers: ['#bfe9ff', '#ffffff'], rock: '#cfe6fa' },
  kurone:  { ground: ['#b8eed6', '#e6fbe9'], path: '#efe6bf', cliff: ['#8aa3b8', '#5c7489'], sky: ['#8fa4ff', '#fff6c8'], fog: '#eef3ff', sea: '#f4f6ff', seaShade: '#c3cbf2', light: '#fffbe0', tree: 'jade', treeColors: ['#5fe3a8', '#8ff0c4', '#3fcf96'], flowers: ['#fff07a', '#8ff0c4', '#ffffff'], rock: '#a6bccf' },
  wilds:   { ground: ['#9cc4ad', '#c9e3c6'], path: '#d9cfa8', cliff: ['#6f7f99', '#46526b'], sky: ['#5f6aa8', '#d9d2f0'], fog: '#c9cde6', sea: '#d4d8ee', seaShade: '#8f97c4', light: '#fff2c4', tree: 'jade', treeColors: ['#3fbf8a', '#5fd3a3', '#2f9f78'], flowers: ['#ffd93b', '#c7ff9a'], rock: '#8b9bb3', storm: true },
  cave:    { ground: ['#4d4580', '#6a5fa3'], path: '#7a6fb3', cliff: ['#3a3366', '#221d45'], sky: ['#120f2a', '#3a2f6b'], fog: '#2a2350', sea: '#3a2f6b', seaShade: '#1d183d', light: '#cbb8ff', tree: 'crystal', treeColors: ['#9fd8ff', '#c9b6ff', '#ff9cc8'], flowers: ['#9fd8ff', '#c9b6ff'], rock: '#5d5499', dark: true },
  cave2:   { ground: ['#2f5a52', '#457a6a'], path: '#5f8f7a', cliff: ['#24423f', '#122624'], sky: ['#0b1a1a', '#1f4a3f'], fog: '#1d3a36', sea: '#1f4a3f', seaShade: '#0e2220', light: '#d6ffe6', tree: 'crystal', treeColors: ['#5fe3a8', '#ffd93b', '#8ff0c4'], flowers: ['#5fe3a8', '#ffd93b'], rock: '#3f6b5f', dark: true },
};

// ---------------------------------------------------------------------
//  マップ
//  zone: safe(町) / blue(倒れても失わない) / yellow / red(倒れるとバッグの素材を半分落とす)
//  exits: 端っこの「壁がない道」。dir は e/s/w/n（画面の右/下/左/上）
//  ※行き先のマップにも、こちらへ戻る出口を必ず書いてください
// ---------------------------------------------------------------------
const fl = { country: 'フルリーア国', planet: 'ハニョ星', system: 'ハニョ星系', galaxy: 'ハニョ銀河' };
const bb = { country: 'バボ国', planet: 'クロネ星', system: 'クロネ星系', galaxy: 'ハニョ銀河' };
const ray = { country: 'レー国', planet: 'ハニョ星', system: 'ハニョ星系', galaxy: 'ハニョ銀河' };

export const MAPS = {
  fl_river: {
    ...fl, name:'綿雲の清流', water:'river', zone:'blue', lv:[1,4], theme:'hanyo', radius:52, hills:0, seed:2111,
    exits:[{dir:'e',to:'fl_town'}], spawns:[{type:'kumopoko', n:5, lv:[1,4]}],
    nodes:[{type:'herb',n:6},{type:'cotton',n:6}],
  },
  ray_bay: {
    ...ray, name:'月灯りの湾', water:'bay', zone:'yellow', lv:[5,9], theme:'lotus', radius:56, hills:0, seed:2222,
    exits:[{dir:'e',to:'ray_woods'}], spawns:[{type:'yoibane', n:6, lv:[5,9]}],
    nodes:[{type:'wood',n:6},{type:'stone',n:5}],
  },
  bb_coast: {
    ...bb, name:'鳴雷の海岸', water:'sea', zone:'red', lv:[12,17], theme:'dynamo', radius:60, hills:0, seed:2333,
    exits:[{dir:'w',to:'bb_wilds'},{dir:'s',to:'bb_ember'}], spawns:[{type:'raicho', n:6, lv:[12,17]}],
    nodes:[{type:'jade',n:7},{type:'fulgurite',n:4}],
  },
  // ---- 奥地の島（Lv17〜） ----
  fl_aurora: {
    ...fl, name: '極光の庭', zone: 'red', lv: [17, 22], theme: 'aurora', radius: 92, seed: 3010, hills: 1.8, treeDensity: 0.8,
    sight: '極光の竪琴', specialty: 'aurorite', music: 'aurora',
    exits: [{ dir: 'e', to: 'fl_bells' }],
    spawns: [{ type: 'kyokuko', n: 10, lv: [17, 21] }, { type: 'yukifuku', n: 9, lv: [18, 22] }, { type: 'yukidaman', n: 5, lv: [17, 19] }],
    nodes: [{ type: 'aurorite', n: 9 }, { type: 'stardust', n: 6 }, { type: 'ice', n: 9 }],
  },
  ray_reef: {
    ...ray, name: '沈月の珊瑚原', zone: 'red', lv: [20, 26], theme: 'reef', radius: 94, seed: 3020, hills: 1.4, treeDensity: 0.9,
    sight: '真珠姫の大貝', specialty: 'shell', music: 'abyss',
    exits: [{ dir: 'e', to: 'ray_sky' }],
    spawns: [{ type: 'tsukikurage', n: 10, lv: [20, 25] }, { type: 'hoshitatsu', n: 9, lv: [21, 26] }, { type: 'yoibane', n: 5, lv: [20, 22] }],
    nodes: [{ type: 'shell', n: 9 }, { type: 'stardust', n: 7 }, { type: 'jade', n: 7 }],
  },
  bb_ember: {
    ...bb, name: '熾火の火の山', zone: 'red', lv: [18, 24], theme: 'ember', radius: 94, seed: 3030, hills: 2.6, treeDensity: 0.7,
    sight: '火守りの大釜', specialty: 'emberite', music: 'ember',
    exits: [{ dir: 'n', to: 'bb_coast' }],
    portals: [{ kind: 'dungeon', x: 46, z: 42, to: 'bb_crater', label: '緋冠の火口' }],
    spawns: [{ type: 'okibin', n: 11, lv: [18, 22] }, { type: 'homurage', n: 9, lv: [20, 24] }, { type: 'shogolem', n: 4, lv: [18, 21] }],
    nodes: [{ type: 'emberite', n: 10 }, { type: 'stone', n: 8 }, { type: 'fulgurite', n: 6 }],
  },
  bb_crater: {
    ...bb, name: '緋冠の火口', zone: 'yellow', lv: [23, 28], theme: 'crater', radius: 60, seed: 3040, hills: 0.8, treeDensity: 0.7, dungeon: true, music: 'ember',
    exits: [],
    portals: [{ kind: 'exit', x: 0, z: 44, to: 'bb_ember', label: '火の山へ戻る' }],
    spawns: [{ type: 'okibin', n: 6, lv: [23, 25] }, { type: 'homurage', n: 5, lv: [23, 26] }],
    boss: { type: 'fenix', x: 0, z: -30, lv: 28, respawn: 210 },
    nodes: [],
  },
  fl_town: {
    name: 'フルリーア王都', country: 'フルリーア国', planet: 'ハニョ星', system: 'ハニョ星系', galaxy: 'ハニョ銀河',
    zone: 'safe', lv: [1, 1], theme: 'hanyo', radius: 62, seed: 101, town: 'castle', hills: 0.6,
    exits: [{ dir: 'e', to: 'fl_meadow' }, { dir: 'w', to: 'fl_river' }],
    gate: { x: 0, z: -34 },
    npcs: [
      { kind: 'chara', x: -16, z: -8 }, { kind: 'craft', x: 16, z: -8 },
      { kind: 'shop', x: -16, z: 14 }, { kind: 'bank', x: 16, z: 14 },
    ],
    spawns: [], nodes: [],
  },
  fl_meadow: {
    name: '雲わたの草原', country: 'フルリーア国', planet: 'ハニョ星', system: 'ハニョ星系', galaxy: 'ハニョ銀河',
    zone: 'blue', lv: [1, 4], theme: 'hanyo', radius: 100, seed: 202, hills: 1.6,
    exits: [{ dir: 'w', to: 'fl_town' }, { dir: 'n', to: 'fl_forest' }, { dir: 'e', to: 'fl_mill' }],
    spawns: [{ type: 'kumopoko', n: 12, lv: [1, 3] }, { type: 'kotorin', n: 8, lv: [2, 4] }],
    nodes: [{ type: 'cotton', n: 14 }, { type: 'herb', n: 10 }, { type: 'stone', n: 9 }],
  },
  fl_forest: {
    name: '星屑の森', country: 'フルリーア国', planet: 'ハニョ星', system: 'ハニョ星系', galaxy: 'ハニョ銀河',
    zone: 'yellow', lv: [4, 8], theme: 'forest', radius: 105, seed: 303, hills: 2.2, treeDensity: 2.2,
    exits: [{ dir: 's', to: 'fl_meadow' }, { dir: 'e', to: 'fl_glacier' }],
    portals: [{ kind: 'dungeon', x: -52, z: -48, to: 'fl_dungeon', label: '星屑の洞' }],
    spawns: [{ type: 'hoshimushi', n: 12, lv: [4, 7] }, { type: 'nemutake', n: 8, lv: [5, 8] }, { type: 'kotorin', n: 5, lv: [4, 6] }],
    nodes: [{ type: 'wood', n: 12 }, { type: 'herb', n: 10 }, { type: 'stone', n: 6 }],
  },
  fl_glacier: {
    name: '氷晶の丘', country: 'フルリーア国', planet: 'ハニョ星', system: 'ハニョ星系', galaxy: 'ハニョ銀河',
    zone: 'red', lv: [8, 12], theme: 'glacier', radius: 100, seed: 404, hills: 3.2,
    exits: [{ dir: 'w', to: 'fl_forest' }, { dir: 's', to: 'fl_mill' }, { dir: 'n', to: 'fl_bells' }],
    spawns: [{ type: 'hyorin', n: 12, lv: [8, 11] }, { type: 'yukidaman', n: 8, lv: [9, 12] }],
    nodes: [{ type: 'ice', n: 14 }, { type: 'stone', n: 6 }],
  },
  fl_mill: {
    ...fl, name: '金穂の風車丘', zone: 'yellow', lv: [4, 8], theme: 'harvest', radius: 80, seed: 2010, hills: 2, treeDensity: 0.6,
    sight: '雲米の大風車', specialty: 'rice',
    exits: [{ dir: 'w', to: 'fl_meadow' }, { dir: 'n', to: 'fl_glacier' }],
    spawns: [{ type: 'kotorin', n: 10, lv: [4, 6] }, { type: 'hoshimushi', n: 8, lv: [5, 8] }],
    nodes: [{ type: 'rice', n: 10 }, { type: 'cotton', n: 8 }, { type: 'wood', n: 7 }, { type: 'herb', n: 7 }],
  },
  fl_bells: {
    ...fl, name: '白夜の鐘楼', zone: 'red', lv: [12, 17], theme: 'frost', radius: 90, seed: 2020, hills: 2.3,
    sight: '雪明かりの双鐘', specialty: 'stardust',
    exits: [{ dir: 's', to: 'fl_glacier' }, { dir: 'w', to: 'fl_aurora' }],
    spawns: [{ type: 'hyorin', n: 10, lv: [12, 15] }, { type: 'yukidaman', n: 9, lv: [13, 17] }, { type: 'kotorin', n: 5, lv: [14, 16] }],
    nodes: [{ type: 'stardust', n: 8 }, { type: 'ice', n: 13 }, { type: 'stone', n: 6 }],
  },
  fl_dungeon: {
    name: '星屑の洞', country: 'フルリーア国', planet: 'ハニョ星', system: 'ハニョ星系', galaxy: 'ハニョ銀河',
    zone: 'yellow', lv: [7, 10], theme: 'cave', radius: 58, seed: 505, hills: 0.8, dungeon: true,
    exits: [],
    portals: [{ kind: 'exit', x: 0, z: 42, to: 'fl_forest', label: '森へ戻る' }],
    spawns: [{ type: 'hoshimushi', n: 6, lv: [7, 9] }, { type: 'kumopoko', n: 6, lv: [7, 9] }],
    boss: { type: 'oogumo', x: 0, z: -30, lv: 10, respawn: 150 },
    nodes: [],
  },
  ray_capital: {
    ...ray, name: '月影の王都レー', zone: 'safe', lv: [1, 1], theme: 'moon', radius: 62, seed: 1010,
    town: 'moon', hills: 0.5, gate: { x: 0, z: -31 },
    exits: [{ dir: 'e', to: 'ray_garden' }],
    npcs: [
      { kind: 'chara', x: -15, z: -10 }, { kind: 'craft', x: 15, z: -10 },
      { kind: 'shop', x: -15, z: 13 }, { kind: 'bank', x: 15, z: 13 },
    ],
    spawns: [], nodes: [],
  },
  ray_garden: {
    ...ray, name: '宵星の花畑', zone: 'blue', lv: [1, 5], theme: 'dusk', radius: 84, seed: 1111, hills: 1.2,
    exits: [{ dir: 'w', to: 'ray_capital' }, { dir: 'n', to: 'ray_woods' }, { dir: 'e', to: 'ray_lotus' }],
    spawns: [{ type: 'yoibane', n: 10, lv: [1, 4] }, { type: 'hoshimushi', n: 7, lv: [1, 3] }, { type: 'kotorin', n: 4, lv: [3, 5] }],
    nodes: [{ type: 'cotton', n: 12 }, { type: 'herb', n: 14 }, { type: 'stone', n: 10 }],
  },
  ray_woods: {
    ...ray, name: '灯籠の森', zone: 'yellow', lv: [5, 10], theme: 'lantern', radius: 94, seed: 1212, hills: 1.7, treeDensity: 1.6,
    exits: [{ dir: 's', to: 'ray_garden' }, { dir: 'e', to: 'ray_spires' }, { dir: 'w', to: 'ray_bay' }],
    portals: [{ kind: 'dungeon', x: -44, z: -45, to: 'ray_hall', label: '真宵の舞踏宮' }],
    spawns: [{ type: 'tomoribi', n: 10, lv: [6, 10] }, { type: 'yoibane', n: 8, lv: [5, 7] }, { type: 'nemutake', n: 6, lv: [6, 9] }],
    nodes: [{ type: 'wood', n: 14 }, { type: 'jade', n: 9 }, { type: 'herb', n: 7 }],
  },
  ray_spires: {
    ...ray, name: '紅月の尖塔群', zone: 'red', lv: [10, 16], theme: 'scarlet', radius: 97, seed: 1313, hills: 2.4,
    exits: [{ dir: 'w', to: 'ray_woods' }, { dir: 's', to: 'ray_lotus' }, { dir: 'n', to: 'ray_sky' }],
    spawns: [{ type: 'akabane', n: 11, lv: [11, 16] }, { type: 'shogolem', n: 8, lv: [10, 14] }, { type: 'tomoribi', n: 6, lv: [10, 13] }],
    nodes: [{ type: 'ice', n: 12 }, { type: 'jade', n: 10 }, { type: 'stone', n: 5 }],
  },
  ray_lotus: {
    ...ray, name: '月映えの睡蓮園', zone: 'yellow', lv: [5, 9], theme: 'lotus', radius: 82, seed: 2030, hills: 0.8,
    sight: '月下の大睡蓮', specialty: 'berry',
    exits: [{ dir: 'w', to: 'ray_garden' }, { dir: 'n', to: 'ray_spires' }],
    spawns: [{ type: 'yoibane', n: 9, lv: [5, 8] }, { type: 'tomoribi', n: 6, lv: [6, 9] }, { type: 'hoshimushi', n: 5, lv: [5, 7] }],
    nodes: [{ type: 'berry', n: 10 }, { type: 'herb', n: 8 }, { type: 'jade', n: 7 }, { type: 'wood', n: 6 }],
  },
  ray_sky: {
    ...ray, name: '月蝕の天文台', zone: 'red', lv: [16, 22], theme: 'eclipse', radius: 98, seed: 2040, hills: 1.7, treeDensity: 0.7,
    sight: '紅月の天球儀', specialty: 'stardust',
    exits: [{ dir: 's', to: 'ray_spires' }, { dir: 'w', to: 'ray_reef' }],
    spawns: [{ type: 'akabane', n: 9, lv: [16, 20] }, { type: 'tomoribi', n: 8, lv: [17, 21] }, { type: 'shogolem', n: 6, lv: [18, 22] }],
    nodes: [{ type: 'stardust', n: 10 }, { type: 'fulgurite', n: 6 }, { type: 'jade', n: 8 }],
  },
  ray_hall: {
    ...ray, name: '真宵の舞踏宮', zone: 'yellow', lv: [10, 13], theme: 'ballroom', radius: 52, seed: 1414,
    dungeon: true, hills: 0, treeDensity: 0, exits: [],
    portals: [{ kind: 'exit', x: 0, z: 37, to: 'ray_woods', label: '灯籠の森へ' }],
    spawns: [{ type: 'tomoribi', n: 5, lv: [10, 12] }, { type: 'yoibane', n: 6, lv: [10, 11] }],
    boss: { type: 'nox', x: 0, z: -17, lv: 13, respawn: 165 },
    nodes: [],
  },
  bb_village: {
    name: 'バボ村', country: 'バボ国', planet: 'クロネ星', system: 'クロネ星系', galaxy: 'ハニョ銀河',
    zone: 'safe', lv: [1, 1], theme: 'kurone', radius: 62, seed: 606, town: 'village', hills: 0.6,
    exits: [{ dir: 'n', to: 'bb_meadow' }],
    gate: { x: -30, z: 14 },
    npcs: [
      { kind: 'chara', x: 14, z: -12 }, { kind: 'craft', x: 24, z: 4 },
      { kind: 'shop', x: -12, z: -16 }, { kind: 'bank', x: 12, z: 20 },
    ],
    spawns: [], nodes: [],
  },
  bb_meadow: {
    name: '若雷の草原', country: 'バボ国', planet: 'クロネ星', system: 'クロネ星系', galaxy: 'ハニョ銀河',
    zone: 'blue', lv: [1, 5], theme: 'kurone', radius: 78, seed: 616, hills: 0.8, treeDensity: 0.65,
    exits: [{ dir: 's', to: 'bb_village' }, { dir: 'n', to: 'bb_valley' }, { dir: 'e', to: 'bb_farm' }],
    spawns: [
      { type: 'denden', n: 8, lv: [1, 2], south: true },
      { type: 'happara', n: 4, lv: [2, 3], south: true },
      { type: 'denden', n: 6, lv: [3, 4], south: false },
      { type: 'happara', n: 6, lv: [4, 5], south: false },
    ],
    nodes: [{ type: 'herb', n: 14 }, { type: 'cotton', n: 12 }, { type: 'stone', n: 10 }],
  },
  bb_valley: {
    name: '翠晶の谷', country: 'バボ国', planet: 'クロネ星', system: 'クロネ星系', galaxy: 'ハニョ銀河',
    zone: 'yellow', lv: [6, 10], theme: 'kurone', radius: 102, seed: 707, hills: 2.4,
    exits: [{ dir: 's', to: 'bb_meadow' }, { dir: 'e', to: 'bb_wilds' }],
    spawns: [{ type: 'denden', n: 12, lv: [6, 9] }, { type: 'happara', n: 9, lv: [7, 10] }],
    nodes: [{ type: 'jade', n: 12 }, { type: 'herb', n: 8 }, { type: 'cotton', n: 6 }],
  },
  bb_wilds: {
    name: '雷鳴の荒野', country: 'バボ国', planet: 'クロネ星', system: 'クロネ星系', galaxy: 'ハニョ銀河',
    zone: 'red', lv: [10, 15], theme: 'wilds', radius: 108, seed: 808, hills: 3.0,
    exits: [{ dir: 'w', to: 'bb_valley' }, { dir: 's', to: 'bb_farm' }, { dir: 'n', to: 'bb_plant' }, { dir: 'e', to: 'bb_coast' }],
    portals: [{ kind: 'dungeon', x: 50, z: -50, to: 'bb_dungeon', label: '翠晶の大洞' }],
    spawns: [{ type: 'raicho', n: 10, lv: [10, 14] }, { type: 'shogolem', n: 8, lv: [11, 15] }, { type: 'denden', n: 6, lv: [10, 12] }],
    nodes: [{ type: 'jade', n: 14 }, { type: 'ice', n: 4 }],
  },
  bb_farm: {
    ...bb, name: '木もれび農園', zone: 'yellow', lv: [5, 10], theme: 'orchard', radius: 84, seed: 2050, hills: 1,
    sight: 'にんじん水車', specialty: 'carrot',
    exits: [{ dir: 'w', to: 'bb_meadow' }, { dir: 'n', to: 'bb_wilds' }],
    spawns: [{ type: 'happara', n: 9, lv: [5, 8] }, { type: 'denden', n: 8, lv: [6, 9] }, { type: 'nemutake', n: 4, lv: [7, 10] }],
    nodes: [{ type: 'carrot', n: 10 }, { type: 'herb', n: 10 }, { type: 'wood', n: 8 }, { type: 'stone', n: 5 }],
  },
  bb_plant: {
    ...bb, name: '天雷の発電所', zone: 'red', lv: [15, 20], theme: 'dynamo', radius: 95, seed: 2060, hills: 1.6,
    sight: '蒼雷の双極塔', specialty: 'fulgurite',
    exits: [{ dir: 's', to: 'bb_wilds' }],
    spawns: [{ type: 'raicho', n: 8, lv: [15, 19] }, { type: 'shogolem', n: 7, lv: [17, 20] }, { type: 'denden', n: 10, lv: [15, 17] }],
    nodes: [{ type: 'fulgurite', n: 10 }, { type: 'jade', n: 11 }, { type: 'ice', n: 6 }],
  },
  bb_dungeon: {
    name: '翠晶の大洞', country: 'バボ国', planet: 'クロネ星', system: 'クロネ星系', galaxy: 'ハニョ銀河',
    zone: 'yellow', lv: [13, 18], theme: 'cave2', radius: 60, seed: 909, hills: 0.8, dungeon: true,
    exits: [],
    portals: [{ kind: 'exit', x: 0, z: 44, to: 'bb_wilds', label: '荒野へ戻る' }],
    spawns: [{ type: 'denden', n: 6, lv: [13, 15] }, { type: 'shogolem', n: 4, lv: [14, 16] }],
    boss: { type: 'raishoking', x: 0, z: -32, lv: 18, respawn: 180 },
    nodes: [],
  },
};

// 国ごとの町（倒れたときの戻り先・星門の行き先）
export const TOWNS = { 'フルリーア国': 'fl_town', 'レー国': 'ray_capital', 'バボ国': 'bb_village' };
export const START_MAP = 'fl_town';
