// 地形の配置と見た目。経路・レベル・採取物はゲーム側の定義を参照する。
import { MAPS, TOWNS, ITEMS, NODES, ENEMIES } from './data.js';
import { rankText } from './ranks.js';
import { waters } from './fishing.js';
import { icon } from './icons.js';
import { connections, journey } from './travel.js';
import { heavens, islandArt } from './atlas-art.js';

const countries = Object.values(TOWNS);
export const sights = Object.keys(MAPS).filter(id => MAPS[id].sight);
const zones = { safe:'町', blue:'青ゾーン', yellow:'黄ゾーン', red:'赤ゾーン' };
const overview = { fl_town:[24,28], ray_capital:[74,27], bb_village:[50,73] };
export const layout = {
  fl_aurora:[53,13], ray_reef:[51,13], bb_ember:[85,59], bb_crater:[85,84],
  fl_river:[16,45], ray_bay:[16,45], bb_coast:[85,35],
  fl_town:[26,78], fl_meadow:[55,78], fl_mill:[84,78], fl_forest:[55,44],
  fl_glacier:[84,44], fl_bells:[84,13], fl_dungeon:[21,17],
  ray_capital:[16,78], ray_garden:[49,78], ray_lotus:[82,78], ray_woods:[49,44],
  ray_spires:[82,44], ray_sky:[82,13], ray_hall:[21,17],
  bb_village:[22,82], bb_meadow:[22,58], bb_farm:[55,58], bb_valley:[22,34],
  bb_wilds:[55,34], bb_plant:[55,10], bb_dungeon:[85,10],
};
const level = m => m.town ? '安全な町' : 'Lv' + m.lv.join('〜');
const zone = m => `<i class="zone-dot ${m.zone}"></i>`;
const location = ([x,y]) => `left:${x}%;top:${y}%`;

function paths(ids, coords, route) {
  const lines = [];
  for (const id of ids) {
    for (const {to, kind} of connections(id)) {
      if (id > to || !ids.includes(to)) continue;
      const [x,y] = coords[id], [u,v] = coords[to];
      const active = route.some(s => (s.from === id && s.to === to) || (s.to === id && s.from === to));
      const line = cls => `<line x1="${x}%" y1="${y}%" x2="${u}%" y2="${v}%" class="${cls}"/>`;
      lines.push(`<g class="${kind} ${active ? 'lit' : ''}">${line('edge')}${line('road')}${line('steps')}</g>`);
    }
  }
  return `<svg class="airways" aria-hidden="true">${lines.join('')}</svg>`;
}

function chart(selected, here, route, stamps) {
  const all = !selected;
  const coords = all ? overview : layout;
  const ids = all ? countries : Object.keys(MAPS).filter(id => MAPS[id].country === MAPS[selected].country);
  const home = all ? TOWNS[MAPS[here].country] : here;
  const nodes = ids.map(id => {
    const m = MAPS[id], current = id === home;
    const name = all ? m.country : m.name;
    const badge = current ? '<span class="you">現在地</span>' :
      !all && m.sight && stamps[id] ? '<span class="earned" aria-label="旅の印を取得済み">'+icon('spark')+'</span>' : '';
    return `<button data-island="${id}" class="island" aria-label="${name}　${all ? m.planet : (m.dungeon ? 'ダンジョン　' : '') + (m.town ? '' : zones[m.zone]) + level(m)}" style="${location(coords[id])}"
      aria-pressed="${id === selected}" ${current ? 'aria-current="location"' : ''}>
      ${islandArt(id)}${badge}
      <span class="island-name">${all ? '' : zone(m)}${name}</span>
      <small>${all ? m.planet : (m.dungeon ? '<span aria-label="ダンジョン">'+icon('dungeon')+'</span>' : '') + level(m)}</small>
    </button>`;
  }).join('');
  const title = all ? 'ハニョ銀河' : MAPS[selected].planet + ' ・ ' + MAPS[selected].country;
  return `<div class="chart ${all ? 'universe' : ''}" data-country="${all ? 'all' : TOWNS[MAPS[selected].country]}">
    <div class="pan"><div class="sky" role="group" aria-label="${title}">
      ${heavens()}${paths(ids,coords,route)}${nodes}
    </div></div>
    <div class="chart-key">${all ? icon('gate')+' 星門で国を移動' :
      Object.entries(zones).map(([z,label]) => `<span>${zone({zone:z})}${label}</span>`).join('')+'<span><i></i>ダンジョン</span>'}</div>
  </div>`;
}

function directory(stamps, resource) {
  const options = Object.entries(NODES).map(([key,n]) =>
    `<option value="${key}" ${key === resource ? 'selected' : ''}>${ITEMS[n.item].label}　Lv${n.lv}〜</option>`).join('');
  const ids = resource ? Object.keys(MAPS).filter(id => MAPS[id].nodes.some(n => n.type === resource)) : sights;
  return `<div class="atlas-kicker">ハニョ銀河　/　ハニョ星系</div>
    <h3>空の島々</h3><p>国を選ぶと、島と橋のつながりが見られます。</p>
    <select aria-label="採取できる島を探す" id="atlas-find"><option value="">採取できる素材で探す</option>${options}</select>
    <h4>${resource ? icon(ITEMS[NODES[resource].item].icon)+ITEMS[NODES[resource].item].label+'の採取地' :
      '旅の印　'+sights.filter(id => stamps[id]).length+'/'+sights.length}</h4>
    ${!resource ? '<p>名所の星の石畳を踏むと印が残ります。</p>' : ''}
    <div class="island-index">${ids.map(id => {
      const m = MAPS[id];
      return `<button data-island="${id}">${zone(m)}<span>${m.name}<small>${m.country} ・ ${resource ? level(m) : m.sight}</small></span>
        ${resource ? '›' : stamps[id] ? '取得済み' : '未取得'}</button>`;
    }).join('')}</div>`;
}

function itinerary(route, id, goal) {
  if (!route) return '<p>現在地からの経路が見つかりません。</p>';
  const travel = route.map(({label,to}) =>
    `<li><span>${label}</span>${zone(MAPS[to])}${MAPS[to].name}</li>`).join('');
  const risk = route.some(s => MAPS[s.to].zone === 'red');
  return `${risk ? '<p class="atlas-risk">赤ゾーンを通ります。倒れるとバッグの素材が半分になります。</p>' : ''}
    <button class="depart" data-journey="${id}">${icon('guide')}${goal === id ? '案内をやめる' : 'ここへ案内する'}</button>
    <h4>現在地からの道順 ・ ${route.length}区間</h4>
    <ol class="itinerary"><li><span>出発</span>${zone(MAPS[route[0].from])}${MAPS[route[0].from].name}</li>${travel}</ol>`;
}

function details({selected, here, goal, stamps, directions}, route) {
  const m = MAPS[selected], local = selected === here;
  const items = m.nodes.map(({type}) => {
    const n = NODES[type], item = ITEMS[n.item];
    return `<span>${icon(item.icon)}${item.label} <small>Lv${n.lv}</small></span>`;
  }).join('');
  return `<div class="atlas-kicker">${m.planet}　/　${m.country}${local ? '　・　現在地' : ''}</div>
    <h3>${m.name}</h3>
    <div class="atlas-level">${zone(m)}${m.town ? '' : zones[m.zone]+'　'}${level(m)}${m.dungeon ? '　ダンジョン' : ''}</div>
    ${m.water ? `<p class="sight-note">${icon('fishing')} 釣り桟橋 ・ 魚${waters[selected].length}種</p>` : ''}
    ${!m.town ? `<p>資源${m.water ? '・魚' : ''}　${rankText(m.zone)}</p>` : ''}
    ${m.sight ? `<p class="sight-note">${icon('spark')} ${m.sight} ・ ${stamps[selected] ? '印を取得済み' : '旅の印は未取得'}</p>` : ''}
    ${local ? directions() : itinerary(route,selected,goal)}
    ${local && m.town ? '<h4>星門の行き先</h4><div class="island-index">'+countries.filter(id => id !== here).map(id =>
      `<button data-island="${id}">${icon('gate')}<span>${MAPS[id].name}<small>${MAPS[id].country}</small></span>›</button>`).join('')+'</div>' : ''}
    ${items ? '<h4>採取素材 ・ 必要レベル</h4><div class="atlas-items">'+items+'</div>' : ''}
    ${m.town && !local ? '<h4>町の施設</h4><p>星門・キャラ所・工房・ショップ・倉庫</p>' : ''}
    ${m.spawns.length ? '<h4>出現する敵</h4><p>'+m.spawns.map(s => ENEMIES[s.type].name).join('、')+'</p>' : ''}
    ${m.boss ? `<p>${icon('crown')} ${ENEMIES[m.boss.type].name}　Lv${m.boss.lv}</p>` : ''}`;
}

export function renderAtlas(state) {
  const { selected, here, stamps, resource, goal } = state;
  const target = selected && selected !== here ? selected : goal;
  const route = target ? journey(here, target) : [];
  const tabs = countries.map(id => {
    const country = MAPS[id].country;
    return `<button data-country-tab="${id}" aria-pressed="${MAPS[selected]?.country === country}">${country}</button>`;
  }).join('');
  return `<div class="atlas-tools">
    <button class="stamp-link" data-stamp-list aria-label="旅の印を確認">${icon('spark')} 旅の印 ${sights.filter(id => stamps[id]).length}/${sights.length}</button>
    <div class="scale-tools">
      <button data-scale="-1" aria-label="縮小">−</button>
      <button data-scale="0" aria-label="全体を表示">100%</button>
      <button data-scale="1" aria-label="拡大">＋</button>
    </div>
  </div>
    <nav class="atlas-tabs" aria-label="地図の切り替え">
    <button data-country-tab="all" aria-pressed="${!selected}">${icon('galaxy')}全域</button>${tabs}
    <button data-country-tab="here">${icon('guide')}現在地</button></nav>
    <div class="atlas-main">${chart(selected,here,route || [],stamps)}
      <section class="atlas-info" aria-live="polite">${selected ? details(state,route) : directory(stamps,resource)}</section>
    </div>`;
}
