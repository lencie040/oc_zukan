import { rollRank } from './ranks.js';

// 魚種のIDは旧版の手帳・バッグと共通。魚種ごとにランクと標準体長が決まる。
const stock = {
  fl_river: {
    E:[['cloudFin','わたぐもアユ',24],['dewFin','朝露メダカ',5],['teaFin','若葉オイカワ',16]],
    D:[['mistFin','かすみイワナ',33],['bellFin','鈴音ヤマメ',28],['rainFin','虹しずくマス',47]],
    C:[['iceFin','氷羽トビウオ',43],['silkFin','白絹ウナギ',82],['opalFin','七彩ニシキゴイ',75]],
  },
  ray_bay: {
    E:[['moonFin','月光キンギョ',19],['duskFin','夕凪イワシ',18],['budFin','つぼみハゼ',12]],
    D:[['lilyFin','睡蓮カレイ',31],['lampFin','灯籠カサゴ',26],['nightFin','夜風アジ',30]],
    C:[['roseFin','宵バラタイ',55],['veilFin','薄衣タチウオ',94],['glowFin','蛍火ヒラメ',62]],
    B:[['eclipseFin','月蝕マンボウ',188],['prismFin','星鏡エイ',136],['queenFin','女王リュウグウ',242]],
  },
  bb_coast: {
    D:[['jadeFin','翠のコイ',36],['waveFin','波乗りサバ',42],['reedFin','青磁カマス',38]],
    C:[['coralFin','珊瑚ブリ',88],['flashFin','稲妻サワラ',96],['stormFin','嵐スズキ',64]],
    B:[['boltFin','雷鳴カジキ',140],['drumFin','雷鼓マグロ',168],['aquaFin','宝石シイラ',122]],
    A:[['crownFin','天雷の皇魚',320],['auroraFin','極光ジンベエ',560],['abyssFin','深海の蒼龍',438]],
  },
};
export const fish = {}, waters = {};
const prices = { E:10, D:18, C:36, B:105, A:480 };
for (const [map, schools] of Object.entries(stock)) {
  waters[map] = [];
  for (const [rank, group] of Object.entries(schools)) {
    for (const [id, name, size] of group) {
      fish[id] = { name, size, rank, map, price:prices[rank] };
      waters[map].push(id);
    }
  }
}

export function hookFish(map, zone, random = Math.random) {
  if (!stock[map]) return null;
  const group = stock[map][rollRank(zone, random)];
  return group[Math.floor(random()*group.length)][0];
}

export function recordCatch(life, id, random = Math.random) {
  const cm = Math.round(fish[id].size * (0.6 + random() * 0.8));
  const entry = life.catches[id] ??= { count:0, best:0 };
  const badge = !entry.count ? '初発見！' : cm > entry.best ? '新記録！' : '';
  entry.count++;
  entry.best = Math.max(entry.best, cm);
  return badge + fish[id].rank + '・' + fish[id].name + '　' + cm + 'cm';
}

export const maxDistance = 32;
export const lineColor = reel => reel.tension >= 75 ? 'red' : reel.tension >= 38 ? 'yellow' : 'white';
export function startReel(rank, now) {
  if (rank !== 'A' && rank !== 'B') return null;
  const hard = rank === 'A';
  return { time:now, distance:hard ? 22 : 18, strain:hard ? 45 : 38, escape:hard ? 2.6 : 2.2,
    tension:0, held:false, result:null };
}

// 押下・解放の直前にも進める。処理落ちしても先に到達した境界で勝敗を決める。
export function advanceReel(reel, now) {
  if (reel.result || now <= reel.time) return;
  const elapsed = (now - reel.time) / 1000;
  reel.time = now;
  if (reel.held) {
    const land = reel.distance / 6, snap = (100 - reel.tension) / reel.strain;
    const dt = Math.min(elapsed, land, snap);
    reel.distance -= 6 * dt;
    reel.tension += reel.strain * dt;
    if (dt === snap) reel.result = 'snap';
    else if (dt === land) reel.result = 'land';
  } else {
    reel.tension = Math.max(0, reel.tension - elapsed * 55);
    reel.distance += elapsed * reel.escape;
    if (reel.distance >= maxDistance) reel.result = 'escape';
  }
}
export function holdReel(reel, hold, now) {
  advanceReel(reel, now);
  if (reel.result || (hold && lineColor(reel) !== 'white')) return false;
  reel.held = hold;
  return true;
}
