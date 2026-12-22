import { G, writeSave, countItem, spendItems, addItem, gainResource, record } from './game.js';
import { createAngler } from './angler.js';
import { waters, fish } from './fishing.js';
import { MAPS, ITEMS } from './data.js';
import { crops, meals, lifeOf, mealOf, tend, recipe } from './life.js';
import { icon } from './icons.js';
import { audio } from './audio.js';

const tabs = { fishing: '釣り', farm: '菜園', kitchen: '料理', book: '手帳' };
const orders = {
  'フルリーア国': { title: '王都のお茶会', dish: 'tart' },
  'レー国': { title: '舞踏会の夜食', dish: 'sushi' },
  'バボ国': { title: '谷の遠足弁当', dish: 'stew' },
};
const btn = (action, label, enabled = true) =>
  `<button class="btn" data-life="${action}" ${enabled ? '' : 'disabled'}>${label}</button>`;
function time(ms) {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  return seconds < 60 ? seconds + '秒' : Math.floor(seconds/60) + '分' + String(seconds%60).padStart(2, '0') + '秒';
}
const timer = end => `<span data-until="${end}">${time(end-Date.now())}</span>`;
const row = (id, title, text, action = '') => `<div class="row"><div class="big">${icon(id)}</div><div class="grow"><b>${title}</b><br><small>${text}</small></div>${action}</div>`;

export function createLifePanel(ui, refresh, costHtml, canPay) {
  let tab = 'fishing', seed = 'carrot', selected, lastSecond, notice = '', hideNotice;
  function announce(text) {
    notice = text;
    clearTimeout(hideNotice);
    hideNotice = setTimeout(() => {
      notice = '';
      document.querySelector('#panel-body .life-notice')?.remove();
    }, 3200);
  }
  const town = () => G.world.def.zone === 'safe';
  const country = () => G.world.def.country;
  const available = () => Object.keys(fish).filter(id => countItem(id, town())).sort((a,b) => fish[a].price - fish[b].price);
  const angler = createAngler(refresh, announce, records);
  function records(life, place) {
    return waters[place].map(id => {
      const r = life.catches[id];
      return row(id, ITEMS[id].name, r ? `${r.count}匹　最大 ${r.best}cm` : '未発見');
    }).join('');
  }
  function farm(life) {
    const now = Date.now();
    return `<p class="hint">種は無料。植えた後に一度だけ水をあげると残り時間が半分に。どの町でも収穫できます。</p>
      <div class="seeds">${Object.entries(crops).map(([id,c]) =>
        `<button data-life="seed:${id}" aria-pressed="${seed===id}">${icon(id)}${c.name}<small>${c.seconds}秒</small></button>`).join('')}</div>
      <h4>わたしの畑</h4>${life.plots.map((plot,i) => {
        if (!plot) return row('herb', '空き畑 ' + (i+1), crops[seed].name, btn('plant:'+i, '植える'));
        const done = now >= plot.ready;
        return row(done ? plot.id : 'herb', crops[plot.id].name,
          done ? '食べごろ！' : (plot.watered ? '水やり済み ・ ' : '') + timer(plot.ready),
          done ? btn('harvest:'+i,'収穫 ×2') : btn('water:'+i, '水やり', !plot.watered));
      }).join('')}<p class="hint">ゲームを閉じている間も育ちます。枯れることはありません。</p>`;
  }
  function kitchen(life) {
    const ids = available();
    if (!ids.includes(selected)) selected = ids[0];
    const current = mealOf(G.save);
    return `<p class="hint">食事の効果は10分間。次の食事で入れ替わります。${town() ? '食材は倉庫も含めて低ランクから使います。' : '町の外ではバッグの料理を食べられます。'}</p>
      ${current ? row(current, meals[current].effect, '残り '+timer(life.meal.until)) : ''}
      ${town() ? '<h4>料理に使う魚</h4><p class="hint">にぎりは全ランク、スープはD以上の魚を選んでください。</p>' + (ids.length ? ids.map(id =>
        `<button class="ingredient" data-life="select:${id}" aria-pressed="${selected===id}">${icon(id)} ${ITEMS[id].name} ×${countItem(id,true)}</button>`).join('') : '川や海の桟橋で好きな魚を1匹釣ろう') : ''}
      ${Object.entries(meals).map(([id,m]) => {
        const n = countItem(id,town()), cost = recipe(id,selected);
        const make = town() ? btn('cook:'+id, '作る', cost && canPay(cost)) : '';
        return row(id,m.name+' ×'+n, m.effect + (town() ? '<br>'+costHtml(cost || m.cost) + (cost ? '' : ' ＋ 魚1匹' + (m.minFish ? '（'+m.minFish+'以上）' : '')) : ''),
          '<div class="dish-actions">'+make+btn('eat:'+id,'食べる', n>0)+'</div>');
      }).join('')}`;
  }
  function book(life) {
    const order = orders[country()];
    return `<div class="life-total">魚 ${Object.keys(life.catches).length}/${Object.keys(fish).length}種　収穫 ${life.harvests}回　料理 ${Object.keys(life.cooked).length}/4品</div>
      <h4>町の注文　${Object.keys(life.deliveries).length}/3</h4>
      ${Object.entries(orders).map(([place,o]) => {
        const done = life.deliveries[place];
        return row(o.dish,o.title,place+' ・ '+meals[o.dish].name+' ×1', done ? 'お届け済み' :
          town() && order===o ? btn('deliver','届ける',countItem(o.dish,true)>0) : '現地の町へ');
      }).join('')}
      <p class="hint">各町で1回、料理を届けると300シルバー。3か国達成で絆の結晶×1も受け取れます。</p>
      ${Object.keys(waters).map(place=>'<h4>'+MAPS[place].name+'</h4>'+records(life,place)).join('')}`;
  }
  function html() {
    const life = lifeOf(G.save);
    const content = !town() && tab === 'farm'
      ? '<p class="hint">菜園は町で楽しめます。料理と手帳はここでも開けます。</p>'
      : ({ fishing:angler.html, farm, kitchen, book })[tab](life);
    return `<div class="life-tabs">${Object.entries(tabs).map(([id,name]) =>
      `<button data-life="tab:${id}" aria-pressed="${tab===id}">${name}</button>`).join('')}</div>`+content+
      (notice ? `<div role="status" class="life-notice">${notice}</div>` : '');
  }
  function act(command) {
    if (G.player.dead || G.warping) return;
    const [action,key] = command.split(':');
    const life = lifeOf(G.save);
    let message;
    notice = '';
    if (action === 'tab') { tab = key; angler.cancel(); }
    else if (action === 'fish' && tab === 'fishing') return angler.act();
    else if (action === 'visit' && waters[key]) return ui.visitWater(key);
    else if (action === 'eat' && meals[key]) {
      if (!spendItems({ [key]: 1 },town())) return;
      life.meal = { id:key, until: Date.now()+600000 };
      message = meals[key].effect;
    } else if (!town()) return;
    else if (action === 'seed') seed = key;
    else if (action === 'select') selected = key;
    else if (['plant','water','harvest'].includes(action)) {
      const result = tend(life, Number(key), action === 'plant' ? seed : action);
      if (result?.item) { gainResource(result.item, 2); record('harvest',result.item); }
      message = result?.message;
    } else if (action === 'cook') {
      const cost = recipe(key,selected);
      if (!cost || !spendItems(cost,true)) return;
      addItem(key);
      life.cooked[key] = (life.cooked[key] || 0)+1;
      record('cook',key);
      message = meals[key].name+'ができた！';
    } else if (action === 'deliver') {
      const place = country();
      if (life.deliveries[place] || !spendItems({ [orders[place].dish]:1 },true)) return;
      life.deliveries[place] = true;
      G.save.silver += 300;
      message = 'お届け完了！ ＋300シルバー';
      if (Object.keys(life.deliveries).length === 3) { addItem('bond'); message += '・絆の結晶 ×1'; }
    }
    if (message) { writeSave(); announce(message); audio.sfx('pickup'); }
    refresh();
  }
  function tick() {
    const now = Date.now();
    if (tab === 'fishing') { angler.tick(); return; }
    const second = Math.floor(now/1000);
    if (second !== lastSecond && (tab==='farm' || tab==='kitchen')) {
      lastSecond = second;
      for (const el of document.querySelectorAll('#panel-body [data-until]')) {
        const left = Number(el.dataset.until) - now;
        if (left <= 0) { refresh(); break; }
        el.textContent = time(left);
      }
    }
  }
  return { html, act, tick, openFishing: () => { tab = 'fishing'; },
    cancel: () => { angler.cancel(); notice = ''; } };
}
