// 天鳥日誌のパネル：おねがい・いきもの図鑑・実績と称号・お守り
import { G, addItem, gainResource, gainExp, expNeed, writeSave, tryCharm, wear, record, refreshDay } from './game.js';
import { ENEMIES, ELEMENTS, MAPS, ITEMS } from './data.js';
import {
  logOf, askText, askSilver, giftSilver, ACHIEVEMENTS, claim, foes, habitat, familiarity, familiarSteps, FAMILIAR_BONUS, FOE_NOTES,
  CHARMS, charmCost, charmLv, waiting, checkDone,
} from './journal.js';
import { shower } from './wonders.js';
import { icon } from './icons.js';
import { audio } from './audio.js';

const tabs = { asks: 'おねがい', book: 'いきもの', deeds: '実績', charms: 'お守り' };
const ASK_ICON = { kill: 'sword', gather: 'bag', fish: 'fishing', cook: 'craft', chest: 'chest', star: 'comet', harvest: 'herb' };
const clock = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const bar = (have, need) => `<div class="jbar"><i style="width:${Math.min(100, have / need * 100)}%"></i><span>${Math.min(have, need).toLocaleString()} / ${need.toLocaleString()}</span></div>`;
const btn = (act, label, on = true, cls = '') => `<button class="btn ${cls}" data-j="${act}" ${on ? '' : 'disabled'}>${label}</button>`;
const silver = (n) => `${icon('silver')}${n.toLocaleString()}`;

export function createJournal(ui, { rerender, costHtml, canPay, foeIcon, guideTo }) {
  let tab = 'asks', open = '';
  const lv = () => G.player.cs.lv;
  const town = () => G.world.def.zone === 'safe';

  function asks(s, log) {
    const sky = shower(), all = log.asks.every((a) => a.got);
    return `<p class="hint">おねがいは毎日0時に3つ届きます。キャラのレベルに合わせた内容です。</p>
      ${log.asks.map((a, i) => {
        const ok = a.have >= a.need;
        const pic = a.kind === 'kill' ? `<span class="foepic" style="background-image:url(${foeIcon(a.key)})"></span>` : icon(a.kind === 'gather' ? ITEMS[a.key].icon : ASK_ICON[a.kind]);
        return `<div class="row jask ${a.got ? 'dim' : ok ? 'ready' : ''}"><div class="big">${pic}</div><div class="grow"><b>${askText(a)}</b>
          <br><small>${a.map ? MAPS[a.map].name + 'など　' : ''}ごほうび ${silver(askSilver(lv()))}＋経験値</small>${bar(a.have, a.need)}</div>
          ${a.got ? '<span class="badge">完了</span>' : ok ? btn('ask:' + i, '受け取る') : a.map && a.map !== G.world.id ? btn('go:' + a.map, '案内', true, 'ghost') : ''}</div>`;
      }).join('')}
      <div class="row jask ${log.gift ? 'dim' : all ? 'ready' : ''}"><div class="big">${icon('potion2')}</div><div class="grow"><b>3つともかなえる</b><br><small>${silver(giftSilver(lv()))}　上回復薬×2　C・星のかけら×2</small></div>
        ${log.gift ? '<span class="badge">完了</span>' : btn('gift', '受け取る', all)}</div>
      <h4>空のようす</h4>
      <div class="row"><div class="big">${icon('comet')}</div><div class="grow"><b>星降りの刻</b><br><small>${sky.on ? 'いま降っています！　あと <span data-sky>' + clock(sky.left) + '</span>' : '次まで <span data-sky>' + clock(sky.next - Date.now()) + '</span>'}</small></div></div>
      <div class="row"><div class="big">${icon('chest')}</div><div class="grow"><b>空の宝箱</b><br><small>町のほかの島に、毎日1〜2個ずつあらわれます。今日は${Object.values(log.chests).reduce((n, l) => n + l.length, 0)}個あけました。</small></div></div>
      <div class="row"><div class="big">${icon('paw')}</div><div class="grow"><b>きらめき個体</b><br><small>まれに金色の敵があらわれます。体力は高いけれど、経験値3倍・シルバー8倍・素材もたくさん。</small></div></div>`;
  }

  function book(s, log) {
    const known = foes.filter((id) => log.foes[id]);
    return `<div class="life-total">見つけたいきもの ${known.length}/${foes.length}種　きらめき ${Object.keys(log.shiny).length}種</div>
      <p class="hint">たおすほど★がふえ、★1つにつきその敵へのダメージが${Math.round(FAMILIAR_BONUS * 100)}%上がります。</p>
      <div class="foegrid">${foes.map((id) => {
        const n = log.foes[id] || 0, stars = familiarity(s, id);
        return `<button data-j="foe:${id}" class="foe ${n ? '' : 'unseen'} ${ENEMIES[id].boss ? 'boss' : ''}" aria-pressed="${open === id}" aria-label="${n ? ENEMIES[id].name : 'まだ見つけていない敵'}">
          ${log.shiny[id] ? '<i class="gold">' + icon('spark') + '</i>' : ''}<span class="foepic" style="background-image:url(${foeIcon(id)})"></span><b>${n ? ENEMIES[id].name : '？？？'}</b><small>${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}</small></button>${open === id ? card(id, n, stars, log) : ''}`;
      }).join('')}</div>`;
  }
  function card(id, n, stars, log) {
    const d = ENEMIES[id], next = familiarSteps(id)[stars];
    const lands = habitat(id).map((m) => `<button class="chip" data-j="go:${m}">${icon('map')}${MAPS[m].name}</button>`).join('');
    return `<div class="foecard"><p>${n ? FOE_NOTES[id] : 'まだ見つけていません。下の島をさがしてみよう。'}</p>
      ${n ? `<div>${d.el.map((e) => `<span class="chip" style="color:${ELEMENTS[e].color}">${e}</span>`).join('')}<span class="chip">${n.toLocaleString()}体たおした</span>${log.shiny[id] ? `<span class="chip">きらめき ${log.shiny[id]}体</span>` : ''}</div>
      <div class="drops">落とすもの　${Object.keys(d.drops).map((k) => `<span title="${ITEMS[k].label || ITEMS[k].name}">${icon(ITEMS[k].icon)}${ITEMS[k].label || ITEMS[k].name}</span>`).join('　')}</div>${next ? bar(n, next) : ''}` : ''}
      <div class="lands">すんでいる島　${lands}</div></div>`;
  }

  function deeds(s, log) {
    const got = ACHIEVEMENTS.filter((a) => log.done[a.id] === 2);
    const rank = (a) => (log.done[a.id] === 1 ? 0 : log.done[a.id] === 2 ? 2 : 1);
    return `<h4>名前につける称号</h4><div class="titles"><button data-j="title:" aria-pressed="${!log.title}">つけない</button>${got.map((a) => `<button data-j="title:${a.id}" aria-pressed="${log.title === a.id}">${a.title}</button>`).join('')}</div>
      ${got.length ? '' : '<p class="hint">実績のごほうびを受け取ると、称号がふえます。</p>'}
      <h4>実績　${got.length}/${ACHIEVEMENTS.length}</h4>
      ${[...ACHIEVEMENTS].sort((a, b) => rank(a) - rank(b)).map((a) => {
        const st = log.done[a.id];
        return `<div class="row jask ${st === 2 ? 'dim' : st === 1 ? 'ready' : ''}"><div class="big">${icon('medal')}</div><div class="grow"><b>${a.name}</b>　<small>${a.text}</small>
          <br><small>称号「${a.title}」　${silver(a.silver)}${a.bond ? `　${icon('bond')}×${a.bond}` : ''}</small>${st === 2 ? '' : bar(st ? a.need : a.now(s), a.need)}</div>${st === 1 ? btn('claim:' + a.id, '受け取る') : ''}</div>`;
      }).join('')}`;
  }

  function charms(s) {
    return `<p class="hint">1つだけ身につけられ、どのキャラにも効きます。${town() ? 'バッグと倉庫の素材で作れます。' : '作る・強くするのは町でできます。'}</p>
      ${Object.entries(CHARMS).map(([id, c]) => {
        const n = charmLv(s, id), next = charmCost(id, n), on = s.charm === id && n > 0;
        return `<div class="row jcharm ${on ? 'ready' : ''}"><div class="big charmpic">${icon('charm')}<i>${icon(c.icon)}</i></div><div class="grow"><b>${c.name}</b> <span class="stars">${'★'.repeat(n)}${'☆'.repeat(3 - n)}</span>
          <br><small>${n ? c.text(c.by[n - 1]) : c.text(c.by[0])}${n && next ? `　→　${c.text(c.by[n]).split(' ').pop()}` : ''}</small>
          ${next && town() ? `<br><span class="cost ${s.silver >= next.silver ? 'ok' : 'ng'}">${silver(next.silver)}</span>${costHtml(next.cost)}` : ''}</div>
          <div class="dish-actions">${n ? btn(on ? 'wear:' : 'wear:' + id, on ? 'はずす' : 'つける', true, on ? 'ghost' : '') : ''}${next && town() ? btn('charm:' + id, n ? '強くする' : '作る', s.silver >= next.silver && canPay(next.cost)) : ''}</div></div>`;
      }).join('')}`;
  }

  function html() {
    const s = G.save, log = logOf(s);
    refreshDay();
    const fresh = {
      asks: log.asks.some((a) => a.have >= a.need && !a.got) || (log.asks.every((a) => a.got) && !log.gift),
      deeds: Object.values(log.done).includes(1),
    };
    return `<div class="life-tabs">${Object.entries(tabs).map(([id, name]) => `<button data-j="tab:${id}" aria-pressed="${tab === id}">${name}${fresh[id] ? '<i class="pip"></i>' : ''}</button>`).join('')}</div>`
      + { asks, book, deeds, charms }[tab](s, log);
  }

  function act(command) {
    if (G.player.dead || G.warping) return;
    const [action, key] = command.split(':'), s = G.save, log = logOf(s);
    if (action === 'tab') { tab = key; audio.sfx('tap'); }
    else if (action === 'foe') { open = open === key ? '' : key; audio.sfx('tap'); }
    else if (action === 'go') { guideTo(key); return; }
    else if (action === 'title') { log.title = log.done[key] === 2 ? key : ''; writeSave(); audio.sfx('tap'); }
    else if (action === 'ask') {
      const a = log.asks[Number(key)];
      if (!a || a.got || a.have < a.need) return;
      a.got = true;
      const pay = askSilver(lv()), exp = Math.round(expNeed(lv()) * 0.12);
      s.silver += pay; gainExp(exp);
      ui.toast(`+${pay}シルバー　+${exp}EXP`, 'good'); audio.sfx('unlock');
      record('ask'); writeSave();
    } else if (action === 'gift') {
      if (log.gift || !log.asks.every((a) => a.got)) return;
      log.gift = true;
      const pay = giftSilver(lv());
      s.silver += pay; addItem('potion2', 2); gainResource('starshard_C', 2);
      ui.toast(`今日のおねがいをぜんぶかなえた！ +${pay}シルバー`, 'good'); audio.sfx('levelup'); ui.flash('#fff1c4', 0.3);
      writeSave();
    } else if (action === 'claim') {
      const a = claim(s, key);
      if (!a) return;
      s.silver += a.silver;
      if (a.bond) addItem('bond', a.bond);
      ui.toast(`称号「${a.title}」　+${a.silver.toLocaleString()}シルバー`, 'good'); audio.sfx('unlock'); ui.flash('#fff1c4', 0.25);
      writeSave();
    } else if (action === 'charm') {
      const err = tryCharm(key);
      ui.toast(err || `${CHARMS[key].name} ★${charmLv(s, key)} ができた！`, err ? 'warn' : 'good');
      audio.sfx(err ? 'error' : 'unlock'); ui.updateHUD();
    } else if (action === 'wear') { wear(key); audio.sfx('pickup'); ui.updateHUD(); }
    ui.journalPip();
    rerender();
  }

  // 残り時間だけを書きかえる（ボタンを作り直さない）
  let last = 0;
  function tick() {
    const el = document.querySelector('#panel-body [data-sky]'), now = Math.floor(Date.now() / 1000);
    if (!el || now === last) return;
    last = now;
    const sky = shower();
    el.textContent = clock(sky.on ? sky.left : sky.next - Date.now());
  }
  return { html, act, tick, waiting: () => waiting(G.save), check: () => checkDone(G.save), show: (id) => { tab = id; } };
}
