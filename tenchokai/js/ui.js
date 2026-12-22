import { rankText } from './ranks.js';
import { renderAtlas, sights } from './atlas.js';
import { nextWaypoint } from './travel.js';
import { createLifePanel } from './life-ui.js';
import { mealOf, meals } from './life.js';
import { BOSS_HINTS } from './bosses.js';
import { createJournal } from './journal-ui.js';
import { titleOf, askText } from './journal.js';
import { enemyTexture } from './sprites.js';
import { openChest, chestList, starList } from './treasure.js';
import { paintSky, dial } from './sky.js';
// 画面の表示（HUD・パネル・頭の上の表示・ダメージ数字・ミニマップ・ガイド・タイトル）
import * as THREE from '../lib/three.module.min.js';
import {
  CHARACTERS, ITEMS, KIT_ITEMS, MAPS, NODES, TOWNS, RECIPES, SHOP, AWAKEN, ELEMENTS, STAT_LABELS, ENEMIES,
} from './data.js';
import {
  G, ownStats, kitOf, inShape, expNeed, slotInfo, castSlot, usePotion, revivePlayer, writeSave, resetSave,
  tryUnlock, tryAwaken, tryCraft, unlockCost, countItem, addItem, refreshPlayerChar, elemMult, MAX_LV, SIGHT_RADIUS,
} from './game.js';
import { ZONE_COLORS, ZONE_LABEL } from './world.js';
import { icon, drawIcon, elements, skillIcon } from './icons.js';
import { audio } from './audio.js';

const $ = (s) => document.querySelector(s);
const $$ = (s) => document.querySelectorAll(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const imgUrl = (ch) => G.charTex.get(ch.id)?.url;
const FONT = '"M PLUS Rounded 1c", "Hiragino Maru Gothic ProN", "Yu Gothic UI", sans-serif';
const coarse = matchMedia('(pointer: coarse)').matches;
const rm = () => !!G.save?.settings.reduceMotion;
const elChip = (e) => `<span class="el" style="--c:${ELEMENTS[e]?.color || '#ccc'}">${icon(elements[e])}${esc(e)}</span>`;
const NPC_INFO = {
  chara: { name: 'キャラ所', verb: 'キャラ所をひらく' },
  craft: { name: '工房', verb: '工房をひらく' },
  shop: { name: 'ショップ', verb: 'ショップをひらく' },
  bank: { name: '倉庫', verb: '倉庫をひらく' },
  fishing: { name: '釣り桟橋', verb: '釣りをする' },
  gate: { name: '星門', verb: '星門をひらく' },
  chest: { name: '空の宝箱', verb: '宝箱をあける' },
};
// ---------------------------------------------------------------------
//  ステータスのレーダー（六角形）
// ---------------------------------------------------------------------
const RADAR_MAX = Math.max(...CHARACTERS.flatMap(c => Object.values(c.stats)));
const RADAR_KEYS = ['hp', 'atk', 'def', 'spd', 'int', 'com'];
export function radarSvg(stats, color = '#6aa8ff', size = 132) {
  const c = size / 2, R = size / 2 - 20, n = RADAR_KEYS.length;
  const pt = (i, r) => { const a = -Math.PI / 2 + (i * Math.PI * 2) / n; return [c + Math.cos(a) * r, c + Math.sin(a) * r]; };
  const poly = (r) => RADAR_KEYS.map((_, i) => pt(i, r).map((v) => v.toFixed(1)).join(',')).join(' ');
  let s = `<svg class="radar" viewBox="0 0 ${size} ${size}" aria-hidden="true">`;
  for (const k of [1, 0.66, 0.33]) s += `<polygon points="${poly(R * k)}" fill="${k === 1 ? 'rgba(255,255,255,.7)' : 'none'}" stroke="#d9cffb" stroke-width="1"/>`;
  RADAR_KEYS.forEach((_, i) => { const [x, y] = pt(i, R); s += `<line x1="${c}" y1="${c}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" stroke="#e6defd" stroke-width="1"/>`; });
  const data = RADAR_KEYS.map((k, i) => pt(i, R * Math.max(0.1, Math.min(1, (stats[k] || 0) / RADAR_MAX))).map((v) => v.toFixed(1)).join(',')).join(' ');
  s += `<polygon points="${data}" fill="${color}" fill-opacity=".38" stroke="${color}" stroke-width="2" stroke-linejoin="round"/>`;
  RADAR_KEYS.forEach((k, i) => {
    const [x, y] = pt(i, R + 11);
    s += `<text x="${x.toFixed(1)}" y="${(y + 3.5).toFixed(1)}" text-anchor="middle" font-size="9.5" font-weight="800" fill="#7a6fae">${STAT_LABELS[k].slice(0, 2)}</text>`;
  });
  return s + '</svg>';
}

// ---------------------------------------------------------------------
//  確認ダイアログ（confirm の代わり）
// ---------------------------------------------------------------------
let modalResolve = null;
function confirmBox({ title, text, ok = 'OK', cancel = 'やめる', danger = false }) {
  const m = $('#modal');
  m.innerHTML = `<div class="mbox" role="dialog" aria-modal="true" aria-labelledby="m-title">
    <div class="mt" id="m-title">${esc(title)}</div><div class="mtext">${esc(text)}</div>
    <div class="mbtns"><button class="btn ghost" data-m="0">${esc(cancel)}</button><button class="btn ${danger ? 'danger' : ''}" data-m="1">${esc(ok)}</button></div></div>`;
  m.classList.add('show');
  audio.sfx('open');
  setTimeout(() => m.querySelector('[data-m="0"]').focus(), 30);
  return new Promise((res) => { modalResolve = res; });
}
function closeModal(v = false) {
  const m = $('#modal');
  if (!m.classList.contains('show')) return;
  m.classList.remove('show');
  const r = modalResolve; modalResolve = null;
  r?.(v);
}
document.addEventListener('click', (ev) => {
  const b = ev.target.closest?.('#modal [data-m]');
  if (b) closeModal(b.dataset.m === '1');
  else if (ev.target.id === 'modal') closeModal(false);
});
document.addEventListener('keydown', (ev) => {
  if (!$('#modal')?.classList.contains('show')) return;
  if (ev.key === 'Escape') { ev.preventDefault(); closeModal(false); }
});

export function createUI(api) {
  const ui = {};
  const overlay = $('#overlay');
  const octx = overlay.getContext('2d');
  const mm = $('#minimap');
  const mctx = mm.getContext('2d');
  let mmBase = null;
  let hudTimer = 0;
  let openKind = null;
  let VW = innerWidth, VH = innerHeight;

  function resize() {
    VW = innerWidth; VH = innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    overlay.width = VW * dpr; overlay.height = VH * dpr;
    overlay.style.width = VW + 'px'; overlay.style.height = VH + 'px';
    octx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  addEventListener('resize', resize); resize();
  document.body.classList.toggle('touch', coarse);

  // ---------------- 読み込み画面 ----------------
  ui.loadingProgress = (k) => { const b = $('#loading .lbar i'); if (b) b.style.width = Math.round(20 + k * 80) + '%'; };
  ui.hideLoading = () => {
    const l = $('#loading');
    ui.loadingProgress(1);
    l.classList.add('hide');
    setTimeout(() => l.classList.remove('show'), 520);
  };

  // ---------------- ログ・チャット ----------------
  const logBox = $('#log');
  let logQuietT = 0;
  function pushLog(el) {
    logBox.appendChild(el);
    while (logBox.children.length > 80) logBox.firstChild.remove();
    logBox.scrollTop = logBox.scrollHeight;
    $('#logwrap').classList.remove('quiet');
    clearTimeout(logQuietT);
    logQuietT = setTimeout(() => $('#logwrap').classList.add('quiet'), 9000);
  }
  ui.log = (text, color = '#fff', key) => {
    const el = document.createElement('div');
    el.className = 'logline'; el.style.color = color;
    if (key) el.innerHTML = icon(key) + ' ';
    el.append(document.createTextNode(text));
    pushLog(el);
  };
  const bubbles = new Map();
  ui.chat = (name, msg, self) => {
    const el = document.createElement('div');
    el.className = 'logline chat' + (self ? ' me' : '');
    el.innerHTML = `<b>${esc(name)}</b><span>${esc(msg)}</span>`;
    pushLog(el);
    // 頭の上にふきだし
    if (self) bubbles.set('self', { text: msg, t: 0 });
    else {
      for (const r of G.remotes.values()) if (r.name === name) { bubbles.set(r.pid, { text: msg, t: 0 }); break; }
      audio.sfx('tap');
    }
  };
  const chatInput = $('#chatinput');
  ui.chatMode = (on) => {
    $('#logwrap').classList.toggle('typing', on);
    if (on) { chatInput.classList.add('show'); setTimeout(() => chatInput.focus(), 0); }
    else { chatInput.classList.remove('show'); chatInput.blur(); }
  };
  chatInput.addEventListener('blur', () => { if (!chatInput.value) { chatInput.classList.remove('show'); $('#logwrap').classList.remove('typing'); } });

  // ---------------- トースト・バナー ----------------
  const toastBox = $('#toasts');
  ui.toast = (text, type = 'info') => {
    // 同じ文が出ているなら数を増やすだけ
    for (const t of toastBox.children) {
      if (t.dataset.text === text) {
        const n = (Number(t.dataset.n) || 1) + 1; t.dataset.n = n;
        t.querySelector('.tn').textContent = '×' + n;
        clearTimeout(t._t); t._t = setTimeout(() => dropToast(t), 2400);
        t.classList.remove('bump'); void t.offsetWidth; t.classList.add('bump');
        return;
      }
    }
    const t = document.createElement('div');
    t.className = 'toast ' + type;
    t.dataset.text = text;
    t.innerHTML = `<span class="ti">${icon(type === 'warn' || type === 'danger' ? 'warning' : type === 'good' ? 'spark' : 'chat')}</span><span>${esc(text)}</span><span class="tn"></span>`;
    toastBox.appendChild(t);
    while (toastBox.children.length > 3) toastBox.firstChild.remove();
    t._t = setTimeout(() => dropToast(t), type === 'danger' ? 4200 : type === 'warn' ? 2800 : 2200);
  };
  function dropToast(t) { t.classList.add('out'); setTimeout(() => t.remove(), 260); }

  let bannerT = 0;
  ui.banner = (title, sub = '', color = '#6aa8ff', kind = '') => {
    const el = $('#banner');
    const gold = color === 'gold';
    el.className = 'ghost' + (gold ? ' gold' : '') + (kind ? ' ' + kind : '');
    el.style.setProperty('--c', gold ? '#ffb74a' : color);
    el.innerHTML = `<div class="bline"></div><div class="bt">${esc(title)}</div>${sub ? `<div class="bs">${esc(sub)}</div>` : ''}`;
    void el.offsetWidth;
    el.classList.add('show');
    clearTimeout(bannerT); bannerT = setTimeout(() => el.classList.remove('show'), gold ? 3600 : 2800);
  };
  let skT = 0;
  ui.skillName = (name, el, slot = 'passive') => {
    const s = $('#skillname');
    s.innerHTML = icon(skillIcon(G.player.ch, G.player.kit, slot)) + esc(name);
    s.classList.toggle('still', rm());
    s.style.setProperty('--c', ELEMENTS[el]?.color || '#fff');
    s.classList.remove('show'); void s.offsetWidth; s.classList.add('show');
    clearTimeout(skT); skT = setTimeout(() => s.classList.remove('show'), 1200);
  };
  ui.status = (t) => { $('#netstatus').textContent = t; };
  ui.netMode = (m) => { $('#netline').dataset.mode = m || 'solo'; };

  // 画面のフラッシュ
  const flashEl = $('#flash');
  ui.flash = (color = '#fff', a = 0.4) => {
    if (rm()) a *= 0.4;
    flashEl.style.transition = 'none';
    flashEl.style.background = color;
    flashEl.style.opacity = String(Math.min(0.85, a));
    void flashEl.offsetWidth;
    flashEl.style.transition = 'opacity .45s ease-out';
    flashEl.style.opacity = '0';
  };

  // マップ移動のときの幕
  ui.fade = (on, def) => {
    const f = $('#fade');
    if (on && def) {
      const zc = ZONE_COLORS[def.zone] || '#6aa8ff';
      f.style.setProperty('--zc', zc);
      f.querySelector('small').textContent = `${def.planet}・${def.country}`;
      f.querySelector('b').textContent = def.name;
      f.querySelector('span').textContent = def.zone === 'safe' ? '安全な町' : `${ZONE_LABEL[def.zone]}・Lv${def.lv[0]}-${def.lv[1]}`;
    }
    f.classList.toggle('on', on);
  };

  // ---------------- 死亡 ----------------
  const TIPS = [
    '赤ゾーンに行く前に、素材は倉庫にあずけておこう',
    '回復薬は町の工房でつくれます（星草×3・雲わた×1）',
    '敵の足もとに赤い予告が出たら、外へ走ってよけよう',
    '属性の相性がいい敵には「弱点」と表示されます',
    'ダンジョンのボスは「絆の結晶」を落とします',
    'キャラ所で覚醒すると全ステータスが上がります',
  ];
  let deathT = 0;
  ui.showDeath = (lost) => {
    // 開いていた画面はすべて閉じる（倒れたまま売り買いや着がえはできない）
    ui.closePanel(true); ui.toggleHelp(false); closeModal(false); $('#chatinput').blur(); ui.chatMode(false);
    const d = $('#death');
    d.querySelector('.lost').textContent = lost || '';
    d.querySelector('.lost').style.display = lost ? '' : 'none';
    d.querySelector('.tip').innerHTML = icon('help') + ' ' + esc(TIPS[Math.floor(Math.random() * TIPS.length)]);
    document.body.classList.add('dead');
    d.classList.add('show');
    const b = d.querySelector('button');
    let n = 3;
    b.disabled = true; b.textContent = `町で復活する（${n}）`;
    clearInterval(deathT);
    deathT = setInterval(() => {
      n--;
      if (n <= 0) { clearInterval(deathT); b.disabled = false; b.textContent = '町で復活する'; b.focus(); }
      else b.textContent = `町で復活する（${n}）`;
    }, 800);
  };
  $('#death button').onclick = () => {
    $('#death').classList.remove('show');
    document.body.classList.remove('dead');
    revivePlayer();
  };

  // ---------------- ワープ・マップ ----------------
  ui.warp = (to, opts) => {
    if (G.warping) return;
    if (!MAPS[to]) return;
    api.loadMap(to, opts);
  };
  ui.warnRed = (def) => {
    ui.toast(`この先は赤ゾーン「${def.name}」。倒れるとバッグの素材を半分落とします`, 'danger');
    audio.sfx('alert');
  };
  ui.onMapLoaded = (w, quiet) => {
    const d = w.def;
    const zc = ZONE_COLORS[d.zone];
    $('#zone-name').textContent = d.name;
    $('#zone-sub').textContent = `${d.country}・${d.planet}`;
    const z = $('#zone-badge');
    z.textContent = d.zone === 'safe' ? '町' : `Lv${d.lv[0]}-${d.lv[1]}`;
    $('#zone').style.setProperty('--zc', zc);
    document.body.dataset.zone = d.zone;
    if (!quiet) {
      ui.banner(d.name, d.zone === 'safe' ? `${d.country}・安全な町` : `${ZONE_LABEL[d.zone]}・Lv${d.lv[0]}-${d.lv[1]}`, zc);
      if (w.id === 'bb_village') ui.log('北の橋を渡ると若雷の草原です。南側のでんでんから挑戦しよう。', '#ffe3ac');
      if (w.id === 'bb_meadow') ui.log('南はバボ村、北は翠晶の谷（Lv6〜10）。回復薬には星草×3と雲わた×1が必要です。', '#ffe3ac');
      if (d.theme === 'moon') ui.log('東の橋は宵星の花畑へ。北の星門では他国の町に移動できます。', '#ffe3ac');
      if (d.theme === 'lantern') ui.log('北西の灯籠の先に真宵の舞踏宮があります。東の橋の先は赤ゾーンです。', '#ffe3ac');
      if (d.water) ui.log('中央の道から北の桟橋へ。看板をタップするか、近くでFキーを押すと釣りを始められます。', '#91f6ff', 'fishing');
      if (d.sight) {
        const material = ITEMS[NODES[d.specialty].item];
        const hint = G.save.sights?.[w.id] ? '旅の印は取得済みです。' : '中央の星の石畳で旅の印を集めよう。';
        ui.log(`${hint} 特産品は${material.label}です。`, '#ffe3ac', material.icon);
      }
      const paths = w.exits.filter(ex => MAPS[ex.to].sight).map(ex => {
        const dest = MAPS[ex.to], dir = { n:'北', e:'東', s:'南', w:'西' }[ex.dir];
        return `${dir}の橋は${dest.name}（Lv${dest.lv.join('〜')}）へ`;
      });
      if (paths.length) ui.log(paths.join('、') + '。', '#ffe3ac', 'map');
      if (G.save.settings.online && ['yellow', 'red'].includes(d.zone)) ui.log('自由PvPエリアです。入場保護が切れると他のプレイヤーから攻撃されます。', '#ffb5be', 'sword');
      if (d.zone === 'red') ui.log('赤ゾーン：ここで倒れるとバッグの素材を半分落とします（倉庫の素材は安全）', '#ff8a9c', 'warning');
      if (d.dungeon) ui.log('ダンジョン：奥にボスがいます。足もとの赤い予告に気をつけて', '#c9b6ff', 'dungeon');
    }
    if (d.zone !== 'safe') ui.tut('warp');
    if (!quiet) {
      if (goal === w.id) ui.toast(w.def.name + 'に到着！', 'good');
      if (goal === w.id && w.def.water) setRoute(places(w).find(spot => spot.icon === 'fishing'));
      else if (goal && goal !== w.id) startJourney(goal);
      else setRoute(null);
    }
    buildMinimapBase(w);
    if (!quiet) ui.closePanel(true);
    renderGuide();
    ui.journalPip();
  };

  // ---------------- スキルバー ----------------
  const wasd = () => G.save.settings.keys === 'wasd';
  const slots = [
    { id: 'basic', key: () => 'Tab' },
    { id: 'q', key: () => (wasd() ? '1' : 'Q') },
    { id: 'w', key: () => (wasd() ? '2' : 'W') },
    { id: 'e', key: () => (wasd() ? '3' : 'E') },
    { id: 'potion', key: () => (wasd() ? '4' : '1') },
  ];
  const slotState = {};
  function slotTip(s) {
    const p = G.player;
    if (s.id === 'basic') {
      const b = p.kit.basic;
      return { t: '通常攻撃', d: `敵をクリックすると近づいて自動で攻撃します。${b.kind === 'shot' ? `弾・射程${b.range}m` : `近接・射程${b.range}m`}。Tabで近くの敵を選択。` };
    }
    if (s.id === 'potion') return { t: '回復薬', d: 'HPを回復します（12秒に1回）。上回復薬はHPが少ないとき優先して使います。町の工房でつくれます。' };
    const sk = p.kit[s.id];
    if (!sk) return { t: '—', d: 'このキャラは持っていません' };
    const txt = { q: p.ch.text?.active, w: p.ch.text?.weapon, e: p.ch.text?.special }[s.id] || '';
    const meta = [];
    if (sk.en) meta.push(`エナジー ${sk.en}`);
    if (sk.cd > 1 && !sk.item) meta.push(`再使用 ${sk.cd}秒`);
    if (sk.item) meta.push('使い切り（スペシャルで手にいれた数だけ連続で使える）');
    return { t: sk.name, d: txt, m: meta.join('　') };
  }
  ui.buildSkillbar = () => {
    const p = G.player;
    const bar = $('#skillbar'); bar.innerHTML = '';
    const ecol = ELEMENTS[p.ch.elements?.[0]]?.color || '#6aa8ff';
    bar.style.setProperty('--ec', ecol);
    for (const s of slots) {
      const b = document.createElement('button');
      b.className = 'skill'; b.dataset.slot = s.id;
      const sk = p.kit[s.id];
      const name = s.id === 'basic' ? '攻撃' : s.id === 'potion' ? '回復薬' : sk?.name || '—';
      if (!sk && s.id !== 'potion') b.classList.add('none');
      const key = skillIcon(p.ch, p.kit, s.id);
      const short = name.length > 6 ? name.slice(0, 5) + '…' : name;
      b.innerHTML = `<span class="ic">${icon(key)}</span><span class="k">${s.key()}</span><span class="cd"></span><span class="cdt"></span><span class="cnt"></span>${sk?.en ? `<span class="en">${sk.en}</span>` : ''}<span class="n ${short.length > 5 ? 'long' : ''}">${esc(short)}</span>`;
      b.setAttribute('aria-label', `${name}（${s.key()}）`);
      b.onpointerdown = (ev) => {
        ev.stopPropagation(); ev.preventDefault();
        G.touchMode = ev.pointerType === 'touch';
        audio.unlock();
        ui.pressSlot(s.id);
      };
      b.onkeydown = (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); ev.stopPropagation(); ui.pressSlot(s.id); } };
      b.onpointerenter = (ev) => { if (ev.pointerType === 'mouse') showTip(b, slotTip(s)); };
      b.onpointerleave = hideTip;
      bar.appendChild(b);
      slotState[s.id] = { cd: 0 };
    }
    const ps = p.kit.passive;
    const pe = $('#passive');
    pe.innerHTML = ps ? `<span class="pl">パッシブ</span>${icon(skillIcon(p.ch, p.kit, 'passive'))}<b>${esc(ps.name)}</b>` : '';
    pe.onpointerenter = () => ps && showTip(pe, { t: 'パッシブ「' + ps.name + '」', d: (p.ch.text?.passive || '').replace(/^「.+?」/, '') });
    pe.onpointerleave = hideTip;
  };
  const slotBtn = (id) => document.querySelector(`#skillbar .skill[data-slot="${id}"]`);
  function pulse(el, cls, ms = 380) { if (!el) return; el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); clearTimeout(el['_' + cls]); el['_' + cls] = setTimeout(() => el.classList.remove(cls), ms); }
  ui.pressSlot = (id) => {
    if (!G.player || G.player.dead) return;
    pulse(slotBtn(id), 'press', 160);
    if (id === 'potion') usePotion();
    else if (id === 'basic') { if (!G.player.target?.pid) api.targetNearest(); }
    else castSlot(id);
  };
  ui.slotFail = (id) => pulse(slotBtn(id), 'fail', 360);
  ui.slotReady = (id) => pulse(slotBtn(id), 'ready', 700);

  function updateSkillbar() {
    const p = G.player;
    for (const b of $$('#skillbar .skill')) {
      const id = b.dataset.slot;
      let frac = 0, txt = '', cnt = '';
      const st = slotState[id] || (slotState[id] = { cd: 0 });
      if (id === 'basic') b.classList.toggle('active', !!p.target);
      else if (id === 'potion') {
        frac = p.cds.potion / 12;
        txt = p.cds.potion > 0.05 ? Math.ceil(p.cds.potion) : '';
        cnt = (G.save.bag.potion || 0) + (G.save.bag.potion2 || 0);
        b.classList.toggle('dim', !cnt);
        b.classList.toggle('urge', !!cnt && p.cds.potion <= 0 && p.hp / p.st.maxHp < 0.35 && !p.dead);
      } else {
        const si = slotInfo(id);
        if (!si) continue;
        frac = si.cdMax ? si.cd / si.cdMax : 0;
        txt = si.cd > 0.05 ? (si.cd < 3 ? si.cd.toFixed(1) : Math.ceil(si.cd)) : '';
        if (si.count !== null) cnt = si.count;
        const noEn = si.cd <= 0 && p.en < (si.sk.en || 0);
        b.classList.toggle('noen', noEn);
        b.classList.toggle('dim', !si.ready && si.cd <= 0 && !noEn);
        // 使えるようになった瞬間にキラッ
        if (st.cd > 0.05 && si.cd <= 0 && si.cdMax > 2) ui.slotReady(id);
        st.cd = si.cd;
      }
      const cd = b.querySelector('.cd');
      const deg = Math.round(frac * 360);
      if (st.deg !== deg) { st.deg = deg; cd.style.background = frac > 0 ? `conic-gradient(rgba(28,20,60,.62) ${deg}deg, transparent 0)` : 'none'; }
      const ct = b.querySelector('.cdt'); if (ct.textContent !== String(txt)) ct.textContent = txt;
      const cn = b.querySelector('.cnt'); const cs = cnt === '' ? '' : String(cnt); if (cn.textContent !== cs) cn.textContent = cs;
    }
  }

  // ---------------- ツールチップ ----------------
  const tip = $('#tip');
  function showTip(el, { t, d, m }) {
    tip.innerHTML = `<b>${esc(t)}</b>${d ? `<p>${esc(d)}</p>` : ''}${m ? `<small>${esc(m)}</small>` : ''}`;
    tip.classList.add('show');
    const r = el.getBoundingClientRect();
    const tw = tip.offsetWidth, th = tip.offsetHeight;
    let x = r.left + r.width / 2 - tw / 2, y = r.top - th - 10;
    if (y < 8) y = r.bottom + 10;
    x = Math.max(8, Math.min(VW - tw - 8, x));
    tip.style.transform = `translate(${x}px, ${y}px)`;
  }
  function hideTip() { tip.classList.remove('show'); }

  // ---------------- HUD ----------------
  ui.updateHUD = () => {
    const p = G.player;
    $('#pf-img').src = imgUrl(p.ch) || '';
    $('#pf-name').textContent = p.ch.short;
    $('#pf-lv').textContent = `Lv${p.cs.lv}`;
    $('#pf-stars').textContent = p.cs.stars ? '★'.repeat(p.cs.stars) : '';
    $('#pf-els').innerHTML = (p.ch.elements || []).map(elChip).join('');
    $('#pframe').style.setProperty('--ec', ELEMENTS[p.ch.elements?.[0]]?.color || '#6aa8ff');
  };
  let hpTrail = 1, hpHold = 0, silverShown = null, lastHp = null, heartT = 0;
  ui.hpHit = () => {
    pulse($('#pframe'), 'hit', 360);
    hpHold = 0.45;
    const v = $('#vignette');
    v.classList.remove('hurt'); void v.offsetWidth; v.classList.add('hurt');
  };
  function updateBars(dt) {
    const p = G.player;
    const hf = Math.max(0, p.hp / p.st.maxHp);
    if (lastHp !== null && p.hp > lastHp + 0.5) hpTrail = Math.max(hpTrail, hf);
    lastHp = p.hp;
    if (hpHold > 0) hpHold -= dt; else if (hpTrail > hf) hpTrail = Math.max(hf, hpTrail - dt * 0.6);
    if (hpTrail < hf) hpTrail = hf;
    $('#hp-fill').style.width = (100 * hf) + '%';
    $('#hp-trail').style.width = (100 * hpTrail) + '%';
    $('#hp-txt').textContent = `${Math.ceil(p.hp)} / ${p.st.maxHp}`;
    $('#pframe').classList.toggle('low', hf < 0.3 && !p.dead);
    $('#en-fill').style.width = (100 * p.en / p.st.maxEn) + '%';
    $('#en-txt').textContent = `${Math.floor(p.en)} / ${p.st.maxEn}`;
    const need = expNeed(p.cs.lv);
    const ef = p.cs.lv >= MAX_LV ? 1 : p.cs.exp / need;
    $('#exp-fill').style.width = (100 * ef) + '%';
    $('#exp-txt').textContent = p.cs.lv >= MAX_LV ? 'MAX' : `${Math.floor(ef * 100)}%`;
    // シルバーは数字がくるくる増える
    const s = G.save.silver;
    if (silverShown === null) silverShown = s;
    if (silverShown !== s) {
      const d = s - silverShown;
      silverShown = Math.abs(d) < 1 ? s : silverShown + d * Math.min(1, dt * 7);
      if (Math.abs(s - silverShown) < 1) silverShown = s;
    }
    $('#silver').textContent = Math.round(silverShown).toLocaleString();
    const bf = [];
    const sec = (t) => (t > 0 && t < 99 ? `<i>${Math.ceil(t)}</i>` : '');
    const food = mealOf(G.save);
    if (food) bf.push(`<span class="buff good" title="${meals[food].effect}">${icon(food)}${Math.ceil((G.save.life.meal.until-Date.now())/60000)}分</span>`);
    const depth = p.buffs.depth;
    if (depth) bf.push(`<span class="buff depth" title="真宵の深度 · 次の段階低下まで">攻撃×${(1 + depth.stacks / 10).toFixed(1)} <i>${Math.ceil(depth.t)}秒</i></span>`);
    if (p.buffs.speed?.t > 0 && p.buffs.speed.mul > 1) bf.push(`<span class="buff good" title="移動速度アップ">${icon('wing')}×${p.buffs.speed.mul}</span>`);
    if (p.buffs.revive) bf.push(`<span class="buff gold" title="倒れても一度だけ立ち上がる">${icon('spark')}復活${Math.round(p.buffs.revive.p * 100)}%</span>`);
    if (p.buffs.slow?.t > 0) bf.push(`<span class="buff bad" title="移動が遅くなる">${icon('snow')}スロー${sec(p.buffs.slow.t)}</span>`);
    if (p.buffs.float?.t > 0) bf.push(`<span class="buff gold floating" title="浮黄身 ・ ダメージ無効（妨害は受けます）">${icon('yolk')}浮遊${sec(p.buffs.float.t)}</span>`);
    if (p.buffs.blind?.t > 0) bf.push(`<span class="buff bad" title="攻撃できない">暗闇${sec(p.buffs.blind.t)}</span>`);
    if (G.pvp.state.guards.includes(G.pid)) bf.push('<span class="buff good">PvP保護中</span>');
    if (p.buffs.stun?.t > 0) bf.push(`<span class="buff bad" title="動けない">${icon('stun')}スタン${sec(p.buffs.stun.t)}</span>`);
    if (p.buffs.root?.t > 0) bf.push(`<span class="buff" title="その場から動けない">${icon('lock')}硬直${sec(p.buffs.root.t)}</span>`);
    const html = bf.join('');
    const be = $('#buffs'); if (be._h !== html) { be._h = html; be.innerHTML = html; }
    const players = $('#players');
    const count = G.net.mode === 'solo' ? '' : `${G.net.count}人`;
    if (players.textContent !== count) players.innerHTML = count ? icon('chara') + esc(count) : '';
    updatePvP();
    updateTarget();
    updateBoss();
  }

  // ターゲット枠
  const iconCache = new Map();
  function enemyIcon(e) {
    const key = e.type + (e.shiny ? '*' : '');
    if (iconCache.has(key)) return iconCache.get(key);
    let url = '';
    try { url = enemyTexture(e.type, e.def, !!e.shiny).image.toDataURL(); } catch { /* 絵が作れない環境では空にする */ }
    iconCache.set(key, url);
    return url;
  }
  let tgtShown = null;
  function updateTarget() {
    const p = G.player;
    let t = p.target || (['enemy', 'player'].includes(G.hover?.kind) ? G.hover.obj : null);
    if (t && (t.dead || (G.nearBoss === t))) t = null;
    const tf = $('#target');
    if (!t) { tf.classList.remove('show'); tgtShown = null; return; }
    tf.classList.add('show');
    tf.classList.toggle('locked', p.target === t);
    if (tgtShown !== t) {
      tgtShown = t;
      const diff = t.lv - p.cs.lv;
      const col = diff >= 4 ? '#ff6b81' : diff >= 2 ? '#ffb36e' : diff <= -5 ? '#b8b8d0' : '#ffffff';
      const m = elemMult(p.ch.elements, t.def.el);
      const eff = m > 1.05 ? '<span class="eff good">弱点！</span>' : m < 0.95 ? '<span class="eff bad">いまひとつ</span>' : '';
      tf.querySelector('.timg').style.backgroundImage = `url(${t.pid ? imgUrl(t.ch) : enemyIcon(t)})`;
      tf.querySelector('.tn').innerHTML = `${esc(t.def.name)} <span class="tl" style="color:${col}">Lv${t.lv}</span>`;
      tf.querySelector('.tels').innerHTML = t.def.el.map(elChip).join('') + eff;
      t._tr = t.hp / t.maxHp;
    }
    tf.querySelector('.tfill').style.width = (100 * t.hp / t.maxHp) + '%';
    tf.querySelector('.ttrail').style.width = (100 * Math.max(t._tr ?? 0, t.hp / t.maxHp)) + '%';
    tf.querySelector('.thp').textContent = `${Math.ceil(t.hp)} / ${t.maxHp}`;
  }
  // ボスのHPバー（近くにいるときだけ）
  let bossShown = null;
  function updateBoss() {
    const b = G.nearBoss && !G.nearBoss.dead ? G.nearBoss : null;
    const el = $('#bossbar');
    if (!b) { if (bossShown) { el.classList.remove('show'); bossShown = null; } return; }
    if (bossShown !== b) {
      bossShown = b; el.classList.add('show');
      el.querySelector('.bn').textContent = `${b.def.name}　Lv${b.lv}`;
      el.querySelector('.bels').innerHTML = b.def.el.map(elChip).join('');
      b._tr = b.hp / b.maxHp;
    }
    const cast = G.telegraphs.find(t => t.owner === b && t.move && !t.cancelled);
    let hint = BOSS_HINTS[cast?.move] || '';
    if (b.type === 'raishoking') {
      if (b.weakened) hint = hint ? hint + '（弱体中）' : '翠晶破壊　攻撃力 −30%';
      else if (G.enemies.has(b.id + ':core')) hint = cast ? '雷の床 ×3　翠晶を壊して止めよう' : '翠晶を壊すと攻撃力が下がるよ';
    }
    const label = el.querySelector('.boss-hint');
    if (label.textContent !== hint) label.textContent = hint;
    const f = b.hp / b.maxHp;
    el.querySelector('.fill').style.width = (100 * f) + '%';
    el.querySelector('.trail').style.width = (100 * Math.max(f, b._tr ?? f)) + '%';
    el.querySelector('.bhp').textContent = `${Math.ceil(b.hp).toLocaleString()} / ${b.maxHp.toLocaleString()}`;
  }

  // 近くの施設の「F で開く」
  let promptKey = '';
  ui.setPrompt = (it) => {
    const key = it && !ui.isPanelOpen() ? it.kind + ':' + it.x : '';
    if (key === promptKey) return;
    promptKey = key;
    const el = $('#prompt');
    if (!key) { el.classList.remove('show'); return; }
    const info = NPC_INFO[it.kind] || NPC_INFO.gate;
    el.querySelector('.pi').innerHTML = icon(it.kind);
    el.querySelector('.pt').textContent = info.verb;
    el.classList.add('show');
  };
  $('#prompt').onclick = () => { audio.sfx('click'); api.interact(); };

  // レベルアップ
  ui.levelUp = (lv) => {
    const p = G.player;
    const prev = ownStats(p.ch, { ...p.cs, lv: lv - 1 });
    const gains = [`最大HP ${prev.maxHp}→${p.st.maxHp}`];
    if (p.st.maxEn !== prev.maxEn) gains.push(`エナジー ${prev.maxEn}→${p.st.maxEn}`);
    ui.banner(`LEVEL UP!  Lv${lv}`, gains.join('　'), 'gold', 'level');
    ui.updateHUD();
    pulse($('#pframe'), 'lvup', 1200);
  };

  // 手に入れたものが HUD へ飛んでいく
  const v3 = new THREE.Vector3();
  const camUp = new THREE.Vector3();
  function toScreen(x, y, z) {
    v3.set(x, y, z).project(G.camera);
    if (v3.z > 1) return null;
    return [(v3.x * 0.5 + 0.5) * VW, (-v3.y * 0.5 + 0.5) * VH];
  }
  function headScreen(x, y, z, h) {
    camUp.setFromMatrixColumn(G.camera.matrixWorld, 1);
    return toScreen(x + camUp.x * h, y + camUp.y * h, z + camUp.z * h);
  }
  ui.fly = (x, y, z, key, dest = 'bag') => {
    const target = dest === 'silver' ? $('#silver-box') : $('#menu [data-p="bag"]');
    if (!target || !G.camera) return;
    const done = () => pulse(target, 'bump', 420);
    const s = toScreen(x, y, z);
    if (!s || rm() || !target.offsetParent) { done(); return; }
    const r = target.getBoundingClientRect();
    const tx = r.left + r.width / 2, ty = r.top + r.height / 2;
    const el = document.createElement('div');
    el.className = 'flyer'; el.innerHTML = icon(key);
    $('#flyers').appendChild(el);
    const mx = (s[0] + tx) / 2 + (Math.random() - 0.5) * 120, my = Math.min(s[1], ty) - 80 - Math.random() * 60;
    const anim = el.animate([
      { transform: `translate(${s[0]}px, ${s[1]}px) scale(.4)`, opacity: 0 },
      { transform: `translate(${s[0]}px, ${s[1] - 30}px) scale(1.25)`, opacity: 1, offset: 0.18 },
      { transform: `translate(${mx}px, ${my}px) scale(1)`, opacity: 1, offset: 0.55 },
      { transform: `translate(${tx}px, ${ty}px) scale(.55)`, opacity: 0.9 },
    ], { duration: 820 + Math.random() * 160, easing: 'cubic-bezier(.45,.05,.6,1)' });
    anim.onfinish = () => { el.remove(); done(); };
  };

  // ---------------- チュートリアル（ガイド） ----------------
  const TUT = [
    { id: 'move', text: '地面をクリックして歩いてみよう', touch: '地面をタップして歩いてみよう', hint: '押しっぱなしでついていく・矢印キーでも歩けます' },
    { id: 'warp', text: '橋をわたって町の外へ出よう', hint: '矢印の方向にある橋を渡ると、となりのマップへ' },
    { id: 'kill', text: '敵をクリックしてたおそう', touch: '敵をタップしてたおそう', hint: '近づいて自動で攻撃します（Tab で近くの敵を選択）' },
    { id: 'cast', text: 'スキルを使ってみよう', hint: () => `${wasd() ? '1・2・3' : 'Q・W・E'} キー、または下のスキルボタン` },
    { id: 'gather', text: '光っている素材を採取しよう', hint: 'クリックすると近づいて採取します' },
    { id: 'craft', text: '町の工房で回復薬をつくろう', hint: '星草×3・雲わた×1 で回復薬2個' },
  ];
  const curTut = () => (G.save?.tut ? TUT.find((t) => !G.save.tut[t.id]) : null);
  function renderGuide() {
    const g = $('#guide');
    const t = curTut();
    // もう町の外にいるなら「外へ出よう」はとばす
    if (t?.id === 'warp' && G.world && G.world.def.zone !== 'safe') { G.save.tut.warp = 1; renderGuide(); return; }
    if (!t || !G.save.settings.guide || !G.player) { g.classList.remove('show'); return; }
    const i = TUT.indexOf(t);
    g.querySelector('.gp').textContent = `${i + 1}/${TUT.length}`;
    g.querySelector('.gt').textContent = (coarse && t.touch) || t.text;
    g.querySelector('.gs').textContent = typeof t.hint === 'function' ? t.hint() : t.hint;
    g.querySelector('.gbar i').style.width = (100 * i / TUT.length) + '%';
    g.classList.add('show');
  }
  ui.tut = (id) => {
    if (!G.save?.tut || G.save.tut[id]) return;
    const wasCur = curTut()?.id === id;
    G.save.tut[id] = 1;
    writeSave();
    if (!G.save.settings.guide) return;
    if (wasCur) {
      const g = $('#guide');
      g.classList.add('done');
      audio.sfx('ready');
      setTimeout(() => {
        g.classList.remove('done');
        if (!curTut()) { ui.toast('ガイド完了！ あとは自由に天鳥界をめぐろう', 'good'); audio.sfx('unlock'); }
        renderGuide();
      }, 900);
    } else renderGuide();
  };
  $('#guide .gx').onclick = () => { G.save.settings.guide = false; writeSave(); renderGuide(); ui.toast('ガイドをかくしました（せっていで戻せます）'); };
  function guideTarget() {
    const t = curTut(); if (!t || !G.save.settings.guide) return null;
    const p = G.player, w = G.world;
    const near = (list) => { let b = null, bd = 1e9; for (const o of list) { const d = Math.hypot(o.x - p.x, o.z - p.z); if (d < bd) { bd = d; b = o; } } return b; };
    if (t.id === 'warp' && w.def.zone === 'safe' && w.exits.length) { const ex = w.exits[0]; return { x: ex.dx * ex.end, z: ex.dz * ex.end }; }
    if (t.id === 'kill' && w.def.zone !== 'safe') return near([...G.enemies.values()].filter((e) => !e.dead && e.lv <= p.cs.lv + 2));
    if (t.id === 'gather') return near(w.nodes.filter((n) => n.charges > 0 && n.def.lv <= p.cs.lv));
    if (t.id === 'craft') {
      if (w.def.zone === 'safe') return w.npcs.find((n) => n.kind === 'craft');
      const ex = w.exits.find((e) => MAPS[e.to]?.zone === 'safe');
      if (ex) return { x: ex.dx * ex.end, z: ex.dz * ex.end };
    }
    return null;
  }

  // ---------------- ヘルプ ----------------
  const helpEl = $('#help');
  function helpGrid() {
    const w = wasd();
    const rows = coarse ? [
      ['タップ', '地面：歩く／敵：攻撃／素材：採取／看板：ひらく'],
      ['ボタン', '右下のスキルボタンでスキル・回復薬'],
      ['ピンチ', '2本指でズーム'],
      ['看板', '近くで「ひらく」ボタン'],
    ] : [
      ['クリック', '地面：歩く（押しっぱなしでついていく）／敵：攻撃'],
      [w ? 'WASD・矢印' : '矢印', '歩く'],
      ['Tab', '近くの敵を選ぶ'],
      [w ? '1 2 3' : 'Q W E', 'スキル（マウスの方向へ）'],
      [w ? '4' : '1', '回復薬'],
      ['F', '近くの施設・星門をひらく'],
      ['C / B / M / L', 'キャラ・バッグ・マップ・暮らし'],
      ['ホイール', 'ズーム'],
      ['Enter', 'チャット'],
      ['Space', '止まる・ターゲット解除'],
      ['Esc', 'とじる'],
      ['? / H', 'このヘルプ'],
    ];
    return `<div class="hgrid">${rows.map(([k, v]) => `<div class="hk"><kbd>${esc(k)}</kbd><span>${esc(v)}</span></div>`).join('')}</div>`;
  }
  ui.helpOpen = () => helpEl.classList.contains('show');
  ui.toggleHelp = (force) => {
    const on = force ?? !ui.helpOpen();
    if (on) {
      helpEl.querySelector('.hbody').innerHTML = helpGrid() + `<h4>ルール</h4>${rulesHtml()}`;
      audio.sfx('open');
    } else if (ui.helpOpen()) audio.sfx('close');
    helpEl.classList.toggle('show', on);
    if (on) setTimeout(() => helpEl.querySelector('.hclose').focus(), 30);
  };
  helpEl.addEventListener('click', (ev) => { if (ev.target === helpEl || ev.target.closest('.hclose')) ui.toggleHelp(false); });
  function rulesHtml() {
    return `<ul class="help">
      <li><b>ゾーン</b>：<span class="zc" style="--c:${ZONE_COLORS.blue}">青</span>・<span class="zc" style="--c:${ZONE_COLORS.yellow}">黄</span>は倒れても失うものなし。<span class="zc" style="--c:${ZONE_COLORS.red}">赤</span>は倒れるとバッグの素材が半分に。倉庫にあずけておこう。</li>
      <li><b>属性</b>：相性のいい敵には「弱点！」と表示され、ダメージが大きくなります。</li>
      <li><b>敵の攻撃</b>：足もとに赤い予告が出たら、満ちる前に外へ。</li>
      <li><b>ダンジョン</b>：ボスを倒すと「絆の結晶」。キャラの解放や高い覚醒に使います。</li>
      <li><b>P またはミニマップ下の PvP</b> で対戦。青は双方の同意で決闘、黄・赤では自由に攻撃できます。赤での敗北はバッグの素材を半分失います。</li>
      <li><b>天鳥日誌（J）</b>：毎日3つのおねがい、いきもの図鑑、称号のもらえる実績、1つだけ身につけられるお守りがあります。</li>
      <li><b>空の宝箱</b>：町のほかの島に毎日あらわれます。近づくとミニマップにうつります。<b>星降りの刻</b>は20分ごとに3分間、流れ星が近くに落ちてきます。</li>
      <li><b>きらめき個体</b>：まれに出る金色の敵。強いかわりに、経験値も素材もたっぷり。</li>
      <li><b>オンライン</b>：同じマップにいる人と一緒に敵を倒せます（倒した人それぞれに報酬）。</li></ul>`;
  }

  // ---------------- 毎フレーム ----------------
  ui.update = (dt) => {
    if (!G.player) return;
    if (openKind === 'life') lifePanel.tick();
    if (openKind === 'journal') journal.tick();
    hudTimer -= dt;
    updateSkillbar();
    if (hudTimer <= 0) { updateBars(Math.max(dt, 0.08 - hudTimer)); hudTimer = 0.08; drawMinimap(); }
    // HPが少ないと画面のふちが赤く、心臓の音
    const p = G.player;
    const low = !p.dead && p.hp / p.st.maxHp < 0.3;
    document.body.classList.toggle('lowhp', low);
    if (low) { heartT -= dt; if (heartT <= 0) { audio.sfx('heart'); heartT = 1.15; } } else heartT = 0;
    drawOverlay(dt);
  };

  // ---------------- 頭の上の表示（キャンバス） ----------------
  function rr(x, y, w, h, r) { octx.beginPath(); octx.roundRect(x, y, Math.max(0, w), h, r); }
  function hpBar(x, y, w, h, frac, trail, color) {
    octx.fillStyle = 'rgba(28,18,58,.72)'; rr(x - w / 2 - 1.5, y - 1.5, w + 3, h + 3, (h + 3) / 2); octx.fill();
    if (trail > frac) { octx.fillStyle = 'rgba(255,240,244,.92)'; rr(x - w / 2, y, w * trail, h, h / 2); octx.fill(); }
    octx.fillStyle = color; rr(x - w / 2, y, w * frac, h, h / 2); octx.fill();
    if (frac > 0.02) { octx.fillStyle = 'rgba(255,255,255,.38)'; rr(x - w / 2 + 1, y + 0.6, w * frac - 2, h * 0.38, h * 0.2); octx.fill(); }
  }
  function outlined(text, x, y, color, size, weight = 800, lw) {
    octx.font = `${weight} ${size}px ${FONT}`;
    octx.textAlign = 'center'; octx.textBaseline = 'bottom';
    octx.lineJoin = 'round';
    octx.lineWidth = lw ?? Math.max(3, size * 0.24);
    octx.strokeStyle = 'rgba(34,22,70,.9)';
    octx.strokeText(text, x, y);
    octx.fillStyle = color; octx.fillText(text, x, y);
  }
  function pill(key, text, x, y, color, sub) {
    octx.font = `800 12.5px ${FONT}`;
    const tw = octx.measureText(text).width + 22;
    let sw = 0;
    if (sub) { octx.font = `700 11px ${FONT}`; sw = octx.measureText(sub).width; }
    const w = Math.max(tw, sw) + 22, h = sub ? 38 : 24;
    octx.fillStyle = 'rgba(255,255,255,.94)'; rr(x - w / 2, y - h, w, h, 12); octx.fill();
    octx.strokeStyle = color; octx.lineWidth = 2; octx.stroke();
    octx.textAlign = 'center'; octx.textBaseline = 'middle';
    octx.font = `800 12.5px ${FONT}`; octx.fillStyle = '#3d3566'; octx.fillText(text, x + 11, y - h + 12.5);
    drawIcon(octx, key, x - tw / 2 + 9, y - h + 12, 19);
    if (sub) { octx.font = `700 11px ${FONT}`; octx.fillStyle = '#7a6fae'; octx.fillText(sub, x, y - 12); }
    octx.beginPath(); octx.moveTo(x - 5, y); octx.lineTo(x + 5, y); octx.lineTo(x, y + 6); octx.closePath();
    octx.fillStyle = color; octx.fill();
  }
  function bubble(text, x, y, age) {
    const t = text.length > 28 ? text.slice(0, 27) + '…' : text;
    octx.font = `700 13px ${FONT}`;
    const w = octx.measureText(t).width + 20, h = 26;
    const a = Math.min(1, age * 6, (4.5 - age) * 2);
    if (a <= 0) return;
    const s = age < 0.15 ? 0.7 + age * 2 : 1;
    octx.save(); octx.globalAlpha = a; octx.translate(x, y); octx.scale(s, s);
    octx.fillStyle = '#fff'; rr(-w / 2, -h - 8, w, h, 12); octx.fill();
    octx.strokeStyle = 'rgba(74,63,122,.35)'; octx.lineWidth = 1.5; octx.stroke();
    octx.beginPath(); octx.moveTo(-6, -8.5); octx.lineTo(6, -8.5); octx.lineTo(0, 0); octx.closePath(); octx.fill();
    octx.fillStyle = '#3d3566'; octx.textAlign = 'center'; octx.textBaseline = 'middle'; octx.fillText(t, 0, -h / 2 - 8);
    octx.restore();
  }
  function arrow(x, y, ang, size, color, stroke = 'rgba(34,22,70,.85)') {
    octx.save(); octx.translate(x, y); octx.rotate(ang);
    octx.beginPath(); octx.moveTo(size, 0); octx.lineTo(-size * 0.7, -size * 0.75); octx.lineTo(-size * 0.35, 0); octx.lineTo(-size * 0.7, size * 0.75); octx.closePath();
    octx.lineJoin = 'round'; octx.lineWidth = 3; octx.strokeStyle = stroke; octx.stroke();
    octx.fillStyle = color; octx.fill();
    octx.restore();
  }
  const lvColor = (diff) => (diff >= 4 ? '#ff6b81' : diff >= 2 ? '#ffb36e' : diff <= -5 ? '#b8b8d0' : '#ffffff');

  function drawOverlay(dt) {
    octx.clearRect(0, 0, VW, VH);
    const p = G.player;
    if (!G.world || !G.camera) return;
    const T = G.t;
    // 暗転中も中央とHUDは明るく残し、針の予告を読めるようにする。
    const hand = G.telegraphs.find(t => t.move === 'clock' && !t.cancelled);
    if (hand && !p.dead && Math.hypot(p.x - hand.sh.x, p.z - hand.sh.z) < 24) {
      const shade = octx.createRadialGradient(VW/2, VH/2, 0, VW/2, VH/2, Math.hypot(VW, VH)/2);
      shade.addColorStop(0, '#1809390d');
      shade.addColorStop(1, '#100525dc');
      octx.save();
      octx.globalAlpha = Math.min(1, (hand.max - hand.t) * 2, (hand.sh.sweep + hand.t) * 2);
      octx.fillStyle = shade;
      octx.fillRect(0, 0, VW, VH);
      octx.restore();
    }
    // ガイドの矢印（プレイヤーの足もとをまわる）
    if (waypoint && !goal && !G.warping && !p.dead && Math.hypot(waypoint.x-p.x,waypoint.z-p.z) <= (waypoint.icon === 'spark' ? SIGHT_RADIUS : 3.2)) {
      if (waypoint.icon !== 'spark') ui.toast(waypoint.name + 'に到着！', 'good');
      setRoute(null);
    }
    const gt = !p.dead && !G.warping ? waypoint || guideTarget() : null;
    if (gt) {
      const d = Math.hypot(gt.x - p.x, gt.z - p.z);
      if (d > (waypoint ? 3 : 5)) {
        const ps = toScreen(p.x, p.y + 0.2, p.z);
        const qs = toScreen(p.x + (gt.x - p.x) / d * 3, p.y + 0.2, p.z + (gt.z - p.z) / d * 3);
        if (ps && qs) {
          const ang = Math.atan2(qs[1] - ps[1], qs[0] - ps[0]);
          const r = 62 + (rm() ? 0 : Math.sin(T * 5) * 5);
          const ax = ps[0] + Math.cos(ang) * r, ay = ps[1] + Math.sin(ang) * r * 0.8;
          octx.globalAlpha = 0.95;
          arrow(ax, ay, ang, 13, '#ffd36e');
          outlined(`${Math.round(d)}m`, ax + Math.cos(ang) * 22, ay + Math.sin(ang) * 18 + 7, '#fff2c8', 11);
          octx.globalAlpha = 1;
        }
      }
    }
    // 敵
    for (const e of G.enemies.values()) {
      if (e.dead) continue;
      const hov = G.hover?.obj === e, tgt = p.target === e;
      const frac = e.hp / e.maxHp;
      if (e._tr === undefined || frac > e._tr) e._tr = frac; else e._tr = Math.max(frac, e._tr - dt * 0.55);
      const stun = e.stunT > 0 || e.stunned;
      const core = e.type === 'jadeCore';
      if (!(hov || tgt || core || e.hpShowT > 0 || e.boss || stun || e.blindT > 0)) continue;
      const s = headScreen(e.x, e.y, e.z, e.h + 0.2); if (!s) continue;
      const w = e.boss ? 120 : 62;
      const by = s[1] - 8;
      // 画面上部にボスのHPが出ている間は、頭上には状態異常とターゲットだけを残す。
      if (G.nearBoss !== e) {
        hpBar(s[0], by, w, e.boss ? 7 : 5, frac, e._tr, tgt ? '#ff5d73' : '#ff8fa3');
        if (hov || tgt || core || e.boss) outlined(`${e.shiny ? 'きらめく' : ''}${e.def.name}  Lv${e.lv}`, s[0], by - 3, e.shiny ? '#ffe27a' : lvColor(e.lv - p.cs.lv), e.boss ? 14 : 11.5);
      }
      if (tgt) arrow(s[0], by - (e.boss ? 30 : 26) - Math.abs(Math.sin(T * 5)) * 5, Math.PI / 2, 9, '#ff5d73');
      if (e.blindT > 0) outlined('暗闇 ' + Math.ceil(e.blindT) + '秒', s[0], by + 18, '#eddcff', 12, 900, 4);
      if (stun) {
        for (let i = 0; i < 3; i++) {
          const a = T * 4 + (i * Math.PI * 2) / 3;
          outlined('★', s[0] + Math.cos(a) * 16, by - 14 + Math.sin(a) * 5, '#ffd93b', 12, 800, 3);
        }
      }
    }
    // 他プレイヤー
    for (const r of G.remotes.values()) {
      const s = headScreen(r.x, r.y + r.bb.hop, r.z, r.bb.h + 0.15); if (!s) continue;
      const hostile = G.pvp.canAttack(r.pid);
      hpBar(s[0], s[1] - 6, 50, 4, r.mhp ? r.hp / r.mhp : 1, 0, hostile ? '#ff4766' : '#5fd38a');
      outlined(`${r.name}  Lv${r.lv || 1}`, s[0], s[1] - 9, hostile ? '#ff98ab' : '#c8ffe0', 11.5);
      if (r.ti) outlined(titleOf(r.ti), s[0], s[1] - 22, '#ffe6a3', 9.5, 700);
      const b = bubbles.get(r.pid);
      if (b) { b.t += dt; if (b.t > 4.5) bubbles.delete(r.pid); else bubble(b.text, s[0], s[1] - (r.ti ? 36 : 26), b.t); }
    }
    // 自分
    if (!p.dead) {
      const s = headScreen(p.x, p.y + p.bb.hop, p.z, p.bb.h + 0.15);
      if (s) {
        const f = p.hp / p.st.maxHp;
        if (f < 0.999) hpBar(s[0], s[1] - 6, 54, 5, f, Math.max(f, hpTrail), f < 0.3 ? '#ff6b81' : '#6fe08f');
        outlined(G.save.name, s[0], s[1] - (f < 0.999 ? 10 : 4), '#d6e8ff', 11.5);
        const ti = G.save.log?.title;
        if (ti) outlined(titleOf(ti), s[0], s[1] - (f < 0.999 ? 23 : 17), '#ffe6a3', 9.5, 700);
        const b = bubbles.get('self');
        if (b) { b.t += dt; if (b.t > 4.5) bubbles.delete('self'); else bubble(b.text, s[0], s[1] - (ti ? 40 : 28), b.t); }
        if (p.channel && p.channel.kind !== 'dash' && p.channel.kind !== 'ride') {
          const k = Math.min(1, p.channel.t / p.channel.dur);
          const sb = toScreen(p.x, p.y - 0.2, p.z);
          if (sb) {
            const g = p.channel.kind === 'gather';
            hpBar(sb[0], sb[1] + 16, 84, 7, k, 0, g ? '#7cf0a8' : '#ffd93b');
            outlined(g ? '採取中…' : p.kit.q?.name || '', sb[0], sb[1] + 14, '#fff', 11);
          }
        }
      }
    }
    // ねらっている施設・素材
    const h = G.hover;
    if (h && h.kind !== 'enemy' && h.kind !== 'player') {
      const o = h.obj;
      const s = toScreen(o.x, G.world.heightAt(o.x, o.z) + (h.kind === 'node' ? 2.2 : 3.4), o.z);
      if (s) {
        if (h.kind === 'node') {
          const lvOk = p.cs.lv >= o.def.lv;
          pill(ITEMS[o.def.item]?.icon, o.def.name + ' ・ ' + rankText(G.world.def.zone), s[0], s[1], lvOk ? '#7cf0a8' : '#ff8fa3',
            !lvOk ? `Lv${o.def.lv} から採取できます` : o.charges > 0 ? `あと${o.charges}回 ・ ${coarse ? 'タップ' : 'クリック'}で採取` : '採りつくした（しばらくすると戻る）');
        } else {
          const info = NPC_INFO[o.kind] || NPC_INFO.gate;
          pill(o.kind, info.name, s[0], s[1], '#ffd36e', `${coarse ? 'タップ' : 'クリック'}で${o.kind === 'chest' ? 'あける' : 'ひらく'}`);
        }
      }
    }
    // 敵の攻撃範囲内にいるときだけ、いちばん早い着弾を足元に知らせる。
    if (!p.dead && !G.warping) {
      let delay = Infinity;
      for (const tg of G.telegraphs) {
        if (tg.sh && tg.t > 0 && tg.t < delay && inShape(tg.sh,p.x,p.z,.4)) delay = tg.t;
      }
      if (Number.isFinite(delay)) {
        const pos = toScreen(p.x,p.y,p.z);
        if (pos) {
          const x=pos[0], y=pos[1]+36;
          octx.save();
          rr(x-55,y-13,110,26,13);
          octx.fillStyle='#731331ed'; octx.fill();
          octx.strokeStyle='#ffba97'; octx.lineWidth=1.6; octx.stroke();
          drawIcon(octx,'warning',x-39,y,19);
          octx.fillStyle='#fff'; octx.font='900 13px '+FONT;
          octx.textAlign='center'; octx.textBaseline='middle';
          octx.fillText('回避！ '+(Math.ceil(delay*10)/10).toFixed(1)+'秒',x+10,y);
          octx.restore();
        }
      }
    }
    // 浮かぶ文字
    drawFloaters();
    // 画面外のターゲットを矢印で
    const t = p.target;
    if (t && !t.dead) {
      const s = toScreen(t.x, t.y + t.h * 0.5, t.z);
      const m = 40;
      if (s && (s[0] < m || s[0] > VW - m || s[1] < m || s[1] > VH - m)) {
        const cx = VW / 2, cy = VH / 2;
        const ang = Math.atan2(s[1] - cy, s[0] - cx);
        const k = Math.min((VW / 2 - m) / Math.abs(Math.cos(ang) || 1e-3), (VH / 2 - m) / Math.abs(Math.sin(ang) || 1e-3));
        arrow(cx + Math.cos(ang) * k, cy + Math.sin(ang) * k, ang, 12, '#ff5d73');
      }
    }
  }

  function drawFloaters() {
    for (const f of G.floaters) {
      const life = f.life || 1, k = Math.min(1, f.t / life);
      let rise = k * 1.3, ox = 0, oy = 0, size = f.big ? 20 : 14, sc = 1, col = f.color;
      switch (f.kind) {
        case 'dmg': rise = 0.3 + k * 1.1; ox = f.vx * 28 * k; size = 17; sc = k < 0.1 ? 1.7 - k * 7 : 1; break;
        case 'crit': rise = 0.4 + k * 1.0; ox = f.vx * 34 * k; size = 25; sc = k < 0.12 ? 2.3 - k * 10.8 : 1;
          if (k < 0.2) { ox += Math.sin(f.t * 90) * 2.5; } break;
        case 'resist': rise = 0.3 + k * 0.8; ox = f.vx * 20 * k; size = 13; break;
        case 'hurt': rise = 0.2; ox = f.vx * 46 * k; oy = -44 * k + 70 * k * k; size = f.big ? 22 : 18; sc = k < 0.1 ? 1.5 - k * 5 : 1; break;
        case 'heal': rise = 0.2 + k * 1.5; size = 16; break;
        case 'exp': rise = 0.2 + k * 1.2; size = 14; break;
        case 'loot': rise = k * 1.3; size = 19; sc = k < 0.12 ? 0.5 + k * 4.2 : 1; break;
        case 'alert': rise = Math.min(k * 4, 0.3); size = 30; sc = k < 0.15 ? 0.3 + k * 8 : k < 0.3 ? 1.5 - (k - 0.15) * 3.3 : 1; break;
        case 'level': rise = 0.4 + k * 1.4; size = 28; sc = k < 0.12 ? 0.4 + k * 5 : 1; break;
        default: break;
      }
      if (rm()) { sc = 1; ox = 0; }
      const s = toScreen(f.x, f.y + rise, f.z); if (!s) continue;
      const a = k > 0.65 ? Math.max(0, (1 - k) / 0.35) : 1;
      octx.globalAlpha = a;
      if (f.kind === 'crit' || f.kind === 'level') { octx.shadowColor = f.kind === 'crit' ? 'rgba(255,170,60,.9)' : 'rgba(255,220,120,.9)'; octx.shadowBlur = 14; }
      if (f.icon) drawIcon(octx, f.icon, s[0] + ox - (f.text ? size : 0), s[1] + oy, size * sc * 1.6);
      if (f.text) outlined(f.text, s[0] + ox + (f.icon ? size * 0.6 : 0), s[1] + oy, col, size * sc, 900);
      octx.shadowBlur = 0;
    }
    octx.globalAlpha = 1;
  }

  // ---------------- ミニマップ ----------------
  const MM = 180, MMR = 2;
  mm.width = mm.height = MM * MMR;
  let heading = -Math.PI / 2, lastPX = null, lastPZ = null;
  function buildMinimapBase(w) {
    mmBase = document.createElement('canvas'); mmBase.width = mmBase.height = MM * MMR;
    const g = mmBase.getContext('2d');
    g.scale(MMR, MMR);
    const sc = (MM / 2 - 12) / (w.R * 1.3);
    g.translate(MM / 2, MM / 2);
    const dark = w.theme.dark;
    const bg = g.createRadialGradient(0, 0, 10, 0, 0, MM / 2);
    bg.addColorStop(0, dark ? '#2a2352' : '#eef4ff'); bg.addColorStop(1, dark ? '#17122f' : '#c9dbff');
    g.fillStyle = bg; g.beginPath(); g.arc(0, 0, MM / 2, 0, Math.PI * 2); g.fill();
    // 島
    g.save();
    g.shadowColor = 'rgba(40,30,90,.35)'; g.shadowBlur = 6; g.shadowOffsetY = 2;
    g.fillStyle = w.theme.ground[0]; g.beginPath();
    for (let i = 0; i <= 96; i++) { const a = (i / 96) * Math.PI * 2, r = w.edgeR(a) * sc; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
    g.closePath(); g.fill();
    g.restore();
    g.strokeStyle = w.theme.cliff[0]; g.lineWidth = 2; g.stroke();
    const ig = g.createRadialGradient(0, 0, 0, 0, 0, w.R * sc);
    ig.addColorStop(0, 'rgba(255,255,255,.25)'); ig.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = ig; g.fill();
    // 広場と道路はフィールドと同一の座標から一度だけ描く。
    g.save(); g.clip(); g.lineCap = 'round';
    if (w.def.water) {
      g.fillStyle = '#399cdb';
      g.fillRect(-MM/2, -3*sc, MM, -(w.def.water === 'river' ? 21*sc : MM));
    }
    for (const [ax,az,bx,bz] of w.paths) {
      g.beginPath(); g.moveTo(ax*sc,az*sc); g.lineTo(bx*sc,bz*sc);
      g.strokeStyle = '#42356144'; g.lineWidth = Math.max(4,5*sc); g.stroke();
      g.strokeStyle = w.theme.path; g.lineWidth = Math.max(2,3.5*sc); g.stroke();
    }
    if (w.def.town) {
      g.fillStyle = dark ? '#3c315e' : '#efe5dd';
      g.beginPath(); g.arc(0,0,14.5*sc,0,Math.PI*2); g.fill();
      g.strokeStyle = dark ? '#ffcf84' : '#8ba6db'; g.lineWidth = 1.4; g.stroke();
      g.beginPath(); g.arc(0,0,10*sc,0,Math.PI*2); g.stroke();
    }
    g.restore();
    g.save();
    for(let i=0; i<60; i++) {
      g.rotate(Math.PI/30);
      g.fillStyle = dark ? '#ffedbc88' : '#665a9855';
      g.fillRect(-.5,82,1,i%5 ? 2 : 5);
    }
    g.restore();
    // 橋
    for (const ex of w.exits) {
      const tgt = MAPS[ex.to];
      const zc = ZONE_COLORS[tgt?.zone] || '#6aa8ff';
      g.strokeStyle = '#e8cfa6'; g.lineWidth = Math.max(3, ex.width * sc); g.lineCap = 'round'; g.beginPath();
      g.moveTo(ex.dx * ex.start * sc, ex.dz * ex.start * sc); g.lineTo(ex.dx * ex.end * sc, ex.dz * ex.end * sc); g.stroke();
      const x = ex.dx * ex.end * sc, y = ex.dz * ex.end * sc;
      g.fillStyle = zc; g.strokeStyle = '#fff'; g.lineWidth = 1.5;
      g.beginPath(); g.arc(x, y, 5.5, 0, Math.PI * 2); g.fill(); g.stroke();
      g.save(); g.translate(x, y); g.rotate(Math.atan2(ex.dz, ex.dx));
      g.fillStyle = '#fff'; g.beginPath(); g.moveTo(3, 0); g.lineTo(-1.5, -2.6); g.lineTo(-1.5, 2.6); g.closePath(); g.fill();
      g.restore();
    }
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '11px sans-serif';
    for (const n of w.npcs) {
      g.fillStyle = 'rgba(255,255,255,.9)'; g.beginPath(); g.arc(n.x * sc, n.z * sc, 7, 0, Math.PI * 2); g.fill();
      drawIcon(g, n.kind, n.x * sc, n.z * sc, 17);
    }
    if (w.def.sight) drawIcon(g, 'spark', 0, 0, 17);
    if (w.gate) drawIcon(g, 'gate', w.gate.x * sc, w.gate.z * sc, 17);
    for (const po of w.portals) drawIcon(g, po.kind === 'dungeon' ? 'dungeon' : 'gate', po.x * sc, po.z * sc, 18);
    mmBase.sc = sc;
    mm.style.setProperty('--zc', ZONE_COLORS[w.def.zone]);
  }
  function drawMinimap() {
    if (!mmBase || !G.world) return;
    const g = mctx, sc = mmBase.sc, p = G.player;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, MM * MMR, MM * MMR);
    g.drawImage(mmBase, 0, 0);
    g.setTransform(MMR, 0, 0, MMR, MM / 2 * MMR, MM / 2 * MMR);
    for (const n of G.world.nodes) {
      if (n.charges <= 0) continue;
      g.fillStyle = n.def.color; g.strokeStyle = 'rgba(255,255,255,.8)'; g.lineWidth = 0.8;
      g.beginPath(); g.arc(n.x * sc, n.z * sc, 1.9, 0, Math.PI * 2); g.fill(); g.stroke();
    }
    for (const e of G.enemies.values()) {
      if (e.dead) continue;
      g.fillStyle = e.boss ? '#ff2d55' : e === p.target ? '#ff2d55' : '#ff6b81';
      g.beginPath(); g.arc(e.x * sc, e.z * sc, e.boss ? 4.5 : e === p.target ? 3 : 2.1, 0, Math.PI * 2); g.fill();
      if (e.boss) drawIcon(g, 'crown', e.x * sc, e.z * sc, 16);
    }
    // 近くまで来た宝箱と、落ちている流れ星
    for (const c of chestList()) if (Math.hypot(c.x - p.x, c.z - p.z) < 34) drawIcon(g, 'chest', c.x * sc, c.z * sc, 14);
    for (const s of starList()) drawIcon(g, 'comet', s.x * sc, s.z * sc, 11);
    for (const r of G.remotes.values()) {
      g.fillStyle = G.pvp.canAttack(r.pid) ? '#ff365a' : '#2fbf6a'; g.strokeStyle = '#fff'; g.lineWidth = 1.2;
      g.beginPath(); g.arc(r.x * sc, r.z * sc, 3.4, 0, Math.PI * 2); g.fill(); g.stroke();
    }
    if (waypoint) {
      g.save(); g.beginPath(); g.moveTo(p.x*sc,p.z*sc); g.lineTo(waypoint.x*sc,waypoint.z*sc);
      g.setLineDash([3,2]); g.strokeStyle='#704583'; g.lineWidth=2.6; g.stroke();
      g.strokeStyle='#ffeb90'; g.lineWidth=1.6; g.stroke(); g.setLineDash([]);
      g.beginPath(); g.arc(waypoint.x*sc,waypoint.z*sc,10,0,Math.PI*2);
      g.strokeStyle='#ffb533'; g.lineWidth=2.6; g.stroke(); g.restore();
    }
    // 自分：進んでいる向きの矢印
    if (lastPX !== null) { const dx = p.x - lastPX, dz = p.z - lastPZ; if (dx * dx + dz * dz > 0.0004) heading = Math.atan2(dz, dx); }
    lastPX = p.x; lastPZ = p.z;
    g.save(); g.translate(p.x * sc, p.z * sc);
    g.fillStyle = 'rgba(47,107,255,.18)'; g.beginPath(); g.arc(0, 0, 11, 0, Math.PI * 2); g.fill();
    g.rotate(heading);
    g.beginPath(); g.moveTo(7, 0); g.lineTo(-4.5, -5); g.lineTo(-2, 0); g.lineTo(-4.5, 5); g.closePath();
    g.fillStyle = '#2f6bff'; g.strokeStyle = '#fff'; g.lineWidth = 1.6; g.lineJoin = 'round'; g.stroke(); g.fill();
    g.restore();
  }
  $('#zoom-in').onclick = () => { api.zoom(-5); audio.sfx('tap'); };
  $('#zoom-out').onclick = () => { api.zoom(5); audio.sfx('tap'); };

  // ---------------- パネル ----------------
  const panel = $('#panel');
  const pbody = $('#panel-body');
  ui.closePanel = (quiet) => {
    if (!openKind) { panel.classList.remove('show'); return; }
    lifePanel.cancel();
    panel.classList.remove('show'); openKind = null;
    for (const b of $$('#menu button')) b.classList.remove('on');
    if (!quiet) audio.sfx('close');
  };
  ui.isPanelOpen = () => panel.classList.contains('show');
  $('#panel-close').onclick = () => ui.closePanel();
  function show(title, html, kind, keep) {
    const fresh = openKind !== kind || !ui.isPanelOpen();
    if (kind !== 'life') lifePanel.cancel();
    openKind = kind;
    $('#panel-title').innerHTML = `<span class="pic">${icon(kind === 'pvp' ? 'sword' : kind === 'charaView' ? 'chara' : kind)}</span>${esc(title)}`;
    pbody.innerHTML = html;
    panel.dataset.kind = kind;
    panel.classList.add('show');
    for (const b of $$('#menu button')) b.classList.toggle('on', b.dataset.p === kind || (b.dataset.p === 'chara' && kind === 'charaView'));
    if (fresh && !keep) { audio.sfx('open'); pbody.scrollTop = 0; }
    hideTip();
  }
  const inTown = () => G.world?.def.zone === 'safe';
  const costHtml = (cost) => Object.entries(cost).map(([k, v]) => {
    const have = countItem(k, inTown());
    return `<span class="cost ${have >= v ? 'ok' : 'ng'}" title="${esc(ITEMS[k].name)}">${icon(ITEMS[k].icon)}${ITEMS[k].base ? esc(ITEMS[k].label) + '（' + ITEMS[k].rank + '以上）' : esc(ITEMS[k].name)} <b>${have}/${v}</b></span>`;
  }).join(' ');
  const canPay = (cost) => Object.entries(cost).every(([k, v]) => countItem(k, inTown()) >= v);
  const rerender = () => { if (openKind) ui.openPanel(openKind, true); };
  // 素材の名前。ランクは色つきの札にして、ひと目で見分けられるようにする
  const rankTag = (k) => (ITEMS[k].rank ? `<i class="rk rk${ITEMS[k].rank}">${ITEMS[k].rank}</i>` : '');
  const itemName = (k) => `${rankTag(k)}<b>${esc(ITEMS[k].rank && ITEMS[k].label ? ITEMS[k].label : ITEMS[k].name.replace(/^[A-E]・/, ''))}</b>`;
  // 種類ごとにまとめ、同じ種類では高いランクから並べる
  const order = Object.keys(ITEMS);
  const shelf = (k) => (k.startsWith('potion') ? 0 : k === 'bond' ? 1 : ITEMS[k].base ? 2 : 3);
  const sorted = (keys) => keys.filter((k) => ITEMS[k]).sort((a, b) => shelf(a) - shelf(b)
    || order.indexOf(ITEMS[a].base || a) - order.indexOf(ITEMS[b].base || b) || (ITEMS[b].rank ? 'EDCBA'.indexOf(ITEMS[b].rank) - 'EDCBA'.indexOf(ITEMS[a].rank) : 0));

  // 対戦の状態が変わった時だけボタンを作り直し、HP・距離の更新中もタップできるようにする。
  const pvpButton = $('#pvp');
  pvpButton.onclick = () => ui.togglePanel('pvp');
  let pvpKey = '';
  function updatePvP() {
    const v = G.pvp;
    const label = v.incoming ? 'PvP 申請あり' : v.duel?.active ? '決闘中' : 'PvP';
    if (pvpButton.textContent !== label) pvpButton.textContent = label;
    pvpButton.classList.toggle('invite', !!v.incoming);
    if (openKind !== 'pvp') return;
    const key = JSON.stringify([G.world.id, G.net.mode, G.save.pvp, v.state, G.player.dead, G.player.target?.pid,
      [...G.remotes.values()].map(r => [r.pid, r.name, r.dead, r.lv])]);
    if (key !== pvpKey) { pvpKey = key; rerender(); }
    for (const el of pbody.querySelectorAll('[data-vitals]')) {
      const r = G.remotes.get(el.dataset.vitals);
      if (r && el.textContent !== vitals(r)) el.textContent = vitals(r);
    }
  }

  function vitals(r) {
    return r.dead ? '戦闘不能' : 'HP ' + r.hp + ' / ' + r.maxHp + '　' + Math.round(Math.hypot(G.player.x - r.x, G.player.z - r.z)) + 'm';
  }

  function pvpHtml() {
    const v = G.pvp, zone = G.world.def.zone, stat = G.save.pvp;
    const rules = {
      safe: '町では攻撃できません。青ゾーンで友達と決闘できます。',
      blue: 'お互いが同意したら、決闘相手への自動攻撃が始まります。申請は20秒間有効です。敗北時の素材の損失はありません。',
      yellow: '相手の同意なしで攻撃できます。倒されても素材は失いません。',
      red: '相手の同意なしで攻撃できます。倒れるとバッグの素材を種類ごとに半分失います。倉庫と回復薬は安全です。',
    };
    const list = [...G.remotes.values()].map(r => {
      const id = r.pid;
      const button = (act, label) => '<button class="btn" data-pvp="' + act + '" data-pid="' + esc(id) + '">' + label + '</button>';
      const d = v.duel;
      let actions = '';
      if (r.dead || G.player.dead || zone === 'safe') actions = '';
      else if (v.canAttack(id)) {
        actions = G.player.target === r ? button('stop', '攻撃停止') : button('attack', '攻撃');
        if (d?.active) actions += button('cancel', '決闘終了');
      } else if (zone !== 'blue') actions = '<small>入場保護中</small>';
      else if (d?.from === id) actions = button('accept', '受ける') + button('cancel', '断る');
      else if (d?.to === id) actions = button('cancel', '申請取消');
      else if (d || v.state.pairs.some(pair => pair.from === id || pair.to === id)) actions = '<small>決闘・申請中</small>';
      else actions = button('invite', '決闘申請');
      return `<div class="row"><div class="grow"><b>${esc(r.name)}　Lv${r.lv}</b><br><small data-vitals="${esc(id)}">${vitals(r)}</small></div><div>${actions}</div></div>`;
    }).join('');
    const online = ['host', 'client'].includes(G.net.mode);
    return `<div class="wallet">${icon('sword')} <b>${stat?.wins || 0}勝　${stat?.losses || 0}敗</b></div>
      <h4>${esc(G.world.def.name)} ・ ${ZONE_LABEL[zone]}</h4><p class="hint">${rules[zone]}</p>
      ${zone === 'yellow' || zone === 'red' ? '<p class="hint">入場から5秒間は対人攻撃を受けず、自分からも攻撃できません。</p>' : ''}
      <h4>同じマップのプレイヤー</h4>
      ${list || '<p class="empty">' + (online ? 'ほかのプレイヤーを待っています。友達と同じマップに集まろう！' : G.net.mode === 'connecting' ? 'オンラインに接続中…' : 'オンライン接続が必要です。設定と通信状態を確認してください。') + '</p>'}
      <h4>対戦のしかた</h4><p class="hint">青は決闘のみ、黄と赤は自由対戦です。赤い名前の相手をタップするか、一覧の「攻撃」で追跡・通常攻撃します。スキルも相手に向きます。地面をタップすると攻撃を止めます。</p>`;
  }

  const lifePanel = createLifePanel(ui, rerender, costHtml, canPay);
  const journal = createJournal(ui, {
    rerender, costHtml, canPay, foeIcon: (type) => enemyIcon({ type, def: ENEMIES[type] }),
    guideTo: (id) => { if (id === G.world.id) ui.toast('いまいる島です'); else startJourney(id); ui.closePanel(true); audio.sfx('tap'); },
  });
  // 受け取れるごほうびがあると、メニューの日誌に印をつける
  ui.journalPip = () => { $('#menu button[data-p="journal"]').classList.toggle('pip', !!G.save && journal.waiting() > 0); };
  ui.onJournal = (asks, done) => {
    for (const a of asks) { ui.toast('おねがいがかなった！ 日誌で受け取ろう', 'good'); ui.log('日誌：' + askText(a) + ' ― かなった！', '#ffe08a', 'journal'); }
    for (const a of done) { ui.toast(`実績「${a.name}」を達成！`, 'good'); ui.log(`実績「${a.name}」を達成！ 日誌で称号「${a.title}」を受け取れます。`, '#ffe08a', 'medal'); }
    audio.sfx('grant');
    ui.journalPip();
  };
  ui.onWin = () => { const done = journal.check(); if (done.length) ui.onJournal([], done); };
  ui.onNewDay = () => { ui.log('日付が変わりました。新しいおねがいと宝箱が届いています。', '#ffe08a', 'journal'); ui.journalPip(); if (openKind === 'journal') rerender(); };
  ui.openInteract = (it) => {
    if (it.kind === 'chest') { openChest(it); return; }
    if (it.kind === 'fishing') {
      lifePanel.openFishing();
      ui.openPanel('life');
    } else ui.openPanel(it.kind);
  };
  ui.togglePanel = (kind) => { if (openKind === kind && ui.isPanelOpen()) ui.closePanel(); else ui.openPanel(kind); };

  ui.openPanel = (kind, keepScroll) => {
    const st = pbody.scrollTop;
    const s = G.save;
    if (kind === 'pvp') show('PvP ・ 対人戦', pvpHtml(), kind, keepScroll);
    else if (kind === 'chara') show('キャラ所', charaHtml(true), kind, keepScroll);
    else if (kind === 'charaView') show('キャラ', charaHtml(false), kind, keepScroll);
    else if (kind === 'journal') show('天鳥日誌', journal.html(), kind, keepScroll);
    else if (kind === 'life') show('暮らし', lifePanel.html(), kind, keepScroll);
    else if (kind === 'craft') {
      show('工房', `<p class="hint">表示ランク以上の素材が使えます。バッグと倉庫の低ランクから消費します。</p>` + RECIPES.map((r, i) => `
        <div class="row"><div class="big">${icon(ITEMS[r.out].icon)}</div><div class="grow"><b>${esc(ITEMS[r.out].name)} ×${r.n}</b><br>${costHtml(r.cost)}</div>
        <button class="btn" data-craft="${i}" ${canPay(r.cost) ? '' : 'disabled'}>つくる</button></div>`).join(''), kind, keepScroll);
    } else if (kind === 'shop') {
      const bonus = G.player.st.sellBonus;
      const sellable = sorted(Object.keys(s.bag)).filter((k) => s.bag[k] > 0 && !k.startsWith('potion') && k !== 'bond').map((k) => [k, s.bag[k]]);
      show('ショップ', `<div class="wallet">${icon('silver')} <b>${s.silver.toLocaleString()}</b> シルバー</div><p class="hint">コミュ力で売値が <b>+${Math.round(bonus * 100)}%</b>（${esc(G.player.ch.short)}）</p>
        <h4>買う</h4>` + SHOP.map((it, i) => `<div class="row"><div class="big">${icon(ITEMS[it.item].icon)}</div><div class="grow"><b>${esc(ITEMS[it.item].name)}</b><br><small>${icon('silver')}${it.price}</small></div><button class="btn" data-buy="${i}" ${s.silver >= it.price ? '' : 'disabled'}>買う</button></div>`).join('') +
        `<h4>バッグの素材を売る</h4>` + (sellable.length ? sellable.map(([k, v]) => `<div class="row"><div class="big">${icon(ITEMS[k].icon)}</div><div class="grow">${itemName(k)} ×${v}<br><small>1個 ${icon('silver')}${Math.round(ITEMS[k].price * (1 + bonus))}</small></div><button class="btn ghost" data-sell1="${k}">1個</button><button class="btn" data-sell="${k}">全部</button></div>`).join('') : '<p class="empty">売れる素材がありません</p>'), kind, keepScroll);
    } else if (kind === 'bank') {
      const items = sorted([...new Set([...Object.keys(s.bag), ...Object.keys(s.bank)])]).filter((k) => !k.startsWith('potion') || s.bank[k]);
      show('倉庫', `<p class="hint">倉庫の素材は倒れても落としません。工房・キャラ所では倉庫の中身も使えます。</p>
        <div class="row center"><button class="btn" data-dep="all">ぜんぶあずける</button><button class="btn ghost" data-wd="all">ぜんぶひきだす</button></div>` +
        (items.length ? items.map((k) => `<div class="row"><div class="big">${icon(ITEMS[k].icon)}</div><div class="grow">${itemName(k)}<br><small>バッグ ${s.bag[k] || 0}　倉庫 ${s.bank[k] || 0}</small></div><button class="btn" data-dep="${k}" ${s.bag[k] ? '' : 'disabled'}>→倉庫</button><button class="btn ghost" data-wd="${k}" ${s.bank[k] ? '' : 'disabled'}>←バッグ</button></div>`).join('') : '<p class="empty">まだ素材がありません</p>'), kind, keepScroll);
    } else if (kind === 'bag') {
      const kitItems = Object.entries(G.player.cs.kit).filter(([, v]) => v > 0);
      const bank = sorted(Object.keys(s.bank)).map((k) => [k, s.bank[k]]);
      show('バッグ', `<div class="wallet">${icon('silver')} <b>${s.silver.toLocaleString()}</b> シルバー</div>` +
        (Object.keys(s.bag).length ? `<div class="grid">${sorted(Object.keys(s.bag)).map((k) => `<div class="cell ${ITEMS[k].rank ? 'c' + ITEMS[k].rank : ''}" title="${esc(ITEMS[k].name)}（1個 ${ITEMS[k].price}シルバー）">${rankTag(k)}<span>${icon(ITEMS[k].icon)}</span><b>${s.bag[k]}</b><small>${esc(ITEMS[k].rank && ITEMS[k].label ? ITEMS[k].label : ITEMS[k].name.replace(/^[A-E]・/, ''))}</small></div>`).join('')}</div>` : '<p class="empty">からっぽ — 光る素材を採取したり敵をたおすと手に入ります</p>') +
        (kitItems.length ? `<h4>専用武器</h4>${kitItems.map(([k, v]) => `<div class="row"><div class="big">${icon(KIT_ITEMS[k]?.icon)}</div><div class="grow"><b>${esc(KIT_ITEMS[k]?.name)}</b> ×${v}</div></div>`).join('')}` : '') +
        `<h4>倉庫に入っている分</h4>${bank.length ? `<div class="chips">${bank.map(([k, v]) => `<span class="chip" title="${esc(ITEMS[k].name)}">${icon(ITEMS[k].icon)}${rankTag(k)} ${v}</span>`).join('')}</div>` : '<p class="empty">なし</p>'}`, kind, keepScroll);
    } else if (kind === 'gate') {
      const here = G.world.def.country;
      show('星門', `<p class="hint">ほかの国の町へひとっ飛び。</p>` + Object.entries(TOWNS).map(([country, mapId]) => {
        const m = MAPS[mapId];
        return `<div class="row ${country === here ? 'dim' : ''}"><div class="big">${icon('gate')}</div><div class="grow"><b>${esc(m.name)}</b><br><small>${esc(m.galaxy)} › ${esc(m.system)} › ${esc(m.planet)} › ${esc(country)}</small></div>${country === here ? '<span class="badge">いまここ</span>' : `<button class="btn" data-gate="${mapId}">${goal && waypoint?.to === mapId ? '案内先へ' : 'わたる'}</button>`}</div>`;
      }).join(''), kind, keepScroll);
    } else if (kind === 'map') {
      if (openKind !== 'map') {
        selected = goal || G.world.id;
        resource = '';
        zoomLevel = 0;
      }
      show('ワールドマップ', renderAtlas({ selected, here:G.world.id, stamps:s.sights || {}, resource, goal, directions }), kind, keepScroll);
      resizeChart(zoomLevel);
      if (!keepScroll) $('.island[aria-pressed="true"]')?.focus({ preventScroll:true });
    }
    else if (kind === 'settings') show('せってい', settingsHtml(), kind, keepScroll);
    if (keepScroll) pbody.scrollTop = st;
  };

  function settingsHtml() {
    const s = G.save, o = s.settings;
    const seg = (key, opts) => `<div class="seg" role="radiogroup">${opts.map(([v, l]) => `<button role="radio" aria-checked="${o[key] === v}" class="${o[key] === v ? 'on' : ''}" data-seg="${key}" data-v="${v}">${l}</button>`).join('')}</div>`;
    const tog = (key, label, desc) => `<div class="row"><div class="grow"><b>${label}</b>${desc ? `<br><small>${desc}</small>` : ''}</div><button class="tog ${o[key] ? 'on' : ''}" role="switch" aria-checked="${!!o[key]}" data-tog="${key}" aria-label="${label}"><i></i></button></div>`;
    const slider = (key, label) => `<div class="row"><div class="grow"><b>${label}</b></div><input type="range" min="0" max="100" step="5" value="${Math.round((o[key] ?? 0.5) * 100)}" data-vol="${key}" aria-label="${label}"><span class="vv">${Math.round((o[key] ?? 0.5) * 100)}</span></div>`;
    return `
      <h4>画質</h4>
      ${seg('gfx', [['high', 'きれい'], ['mid', 'ふつう'], ['low', 'かるい']])}
      <p class="hint">${{ high: '影＋光のにじみ（ブルーム）。いちばんきれい', mid: '影あり。スマホのおすすめ', low: '影なし・低解像度。重いときに' }[o.gfx] || ''}</p>
      <h4>音</h4>
      ${slider('bgm', 'BGM')}
      ${slider('sfx', '効果音')}
      ${tog('mute', 'ミュート', '音をすべて消す')}
      <h4>見やすさ・遊びやすさ</h4>
      ${tog('numbers', 'ダメージの数字', '敵に与えたダメージを表示')}
      ${tog('shake', '画面のゆれ', '強い攻撃で画面がゆれる')}
      ${tog('reduceMotion', '動きをへらす', 'ゆれ・フラッシュ・飛んでいく演出をひかえめに')}
      ${tog('guide', 'ガイド', 'はじめの目標と矢印を表示')}
      <h4>操作</h4>
      ${seg('keys', [['albion', 'Albion式（Q W E）'], ['wasd', 'WASD式（1 2 3）']])}
      <p class="hint">${o.keys === 'wasd' ? 'WASD・矢印で移動／スキル1・2・3／回復4' : 'クリック・矢印で移動／スキルQ・W・E／回復1'}</p>
      <h4>プレイヤー</h4>
      <div class="row"><div class="grow"><b>なまえ</b></div><input id="set-name" maxlength="12" value="${esc(s.name)}"></div>
      ${tog('online', 'オンライン（P2P）', '同じマップで協力・対戦できます。黄と赤では他の人から攻撃されます。')}
      <div class="row"><div class="grow"><b>あそびかた</b><br><small>操作の一覧（? キー）</small></div><button class="btn ghost" data-help>ひらく</button></div>
      <div class="row danger-zone"><div class="grow"><small>セーブはこのブラウザに保存されています</small></div><button class="btn danger" data-reset>データを消す</button></div>`;
  }

  function charaHtml(atStation) {
    const s = G.save;
    return (atStation ? '<p class="hint">キャラの切り替え・解放・覚醒ができます。覚醒★は全ステータス+6%。</p>' : '<p class="hint">切り替え・解放・覚醒は町の「キャラ所」で。</p>') +
      CHARACTERS.map((ch) => {
        const cs = s.chars[ch.id];
        const st = ownStats(ch, cs);
        const kit = kitOf(ch);
        const cur = s.cur === ch.id;
        const uc = unlockCost(ch);
        const aw = AWAKEN[cs.stars];
        const ecol = ELEMENTS[ch.elements?.[0]]?.color || '#6aa8ff';
        const stats = Object.entries(ch.stats).map(([k, v]) => `<div class="stat"><span>${STAT_LABELS[k]}</span><b>${v}</b></div>`).join('');
        const skills = [['Q', ch.text?.active], ['W', ch.text?.weapon], ['E', ch.text?.special], ['P', ch.text?.passive]].filter(([, t]) => t).map(([k, t]) => `<div class="sk"><span class="kk">${k}</span>${icon(skillIcon(ch, kit, k === 'P' ? 'passive' : k.toLowerCase()))}<span>${esc(t)}</span></div>`).join('');
        let btn = '';
        if (atStation) {
          if (!cs.owned) btn = `<div class="unlock">解放：${icon('silver')}${uc.silver.toLocaleString()}${uc.bond ? ` ＋ ${icon('bond')}絆の結晶×${uc.bond}（持っている:${countItem('bond', true)}）` : ''}<br><button class="btn" data-unlock="${ch.id}">解放する</button></div>`;
          else {
            btn = cur ? '<span class="badge">使用中</span>' : `<button class="btn" data-use="${ch.id}">このキャラにする</button>`;
            if (aw) btn += `<div class="unlock">覚醒★${cs.stars + 1}：${icon('silver')}${aw.silver.toLocaleString()} ${costHtml(aw.cost)}<br><button class="btn" data-awaken="${ch.id}" ${s.silver >= aw.silver && canPay(aw.cost) ? '' : 'disabled'}>覚醒する</button></div>`;
            else btn += '<div class="unlock">覚醒MAX ★★★★★</div>';
          }
        } else if (cur) btn = '<span class="badge">使用中</span>';
        return `<div class="card ${cs.owned ? '' : 'locked'} ${cur ? 'cur' : ''}" style="--ec:${ecol}">
          <div class="cimg"><img src="${esc(imgUrl(ch) || '')}" alt="${esc(ch.name)}"><span class="rank r${esc(ch.rank)}">${esc(ch.rank)}</span>${cs.owned ? `<span class="clv">Lv${cs.lv}${cs.stars ? ' ' + '★'.repeat(cs.stars) : ''}</span>` : `<span class="clv lock">${icon('lock')} 未解放</span>`}</div>
          <div class="cinfo">
            <div class="cname">${esc(ch.name)} <small>${esc(ch.kana || '')}</small></div>
            <div class="cmeta">${(ch.elements || []).map(elChip).join('')} <span>コスト${ch.cost}</span> <span>${esc(ch.planet)}・${esc(ch.country)}</span></div>
            <div class="cstat">${radarSvg(ch.stats, ecol)}<div class="stats">${stats}</div></div>
            <div class="derived">HP ${st.maxHp}・攻撃×${st.atkF.toFixed(2)}・被ダメ-${Math.round(st.defR * 100)}%・移動${st.speed.toFixed(1)}m/s・エナジー${st.maxEn}・採取おまけ${Math.round(st.gatherBonus * 100)}%</div>
            <div class="derived small">属性効果：${(ch.elements || []).map((e) => `${e}＝${esc(ELEMENTS[e]?.trait || '')}`).join('／')}</div>
            ${skills}
            <div class="derived small">通常攻撃：${kit.basic.kind === 'shot' ? `弾・射程${kit.basic.range}m` : `近接・射程${kit.basic.range}m`}</div>
            <div class="actions">${btn}</div>
          </div></div>`;
      }).join('');
  }

  // 島内の案内と、目的地まで島をまたいで続く案内。
  let waypoint = null, goal = null;
  let selected, resource, zoomLevel;
  const stampCount = () => sights.filter(id => G.save.sights?.[id]).length;
  ui.onSight = name => {
    const count = stampCount();
    const msg = `旅の印「${name}」 ${count}/${sights.length}`;
    ui.toast(count === sights.length ? '旅の印がすべてそろった！' : msg, 'good');
    ui.log(msg, '#ffdd83', 'spark');
    if (openKind === 'map') rerender();
  };

  function places(w) {
    const result = w.npcs.map(n => ({ ...n, icon: n.kind, name: n.label }));
    if (w.def.sight) {
      result.push({ x: 0, z: 0, icon: 'spark', name: w.def.sight, hint: G.save.sights?.[w.id] ? '取得済み' : '旅の印' });
      const dist = n => Math.hypot(n.x - G.player.x, n.z - G.player.z);
      const nearest = w.nodes.filter(n => n.type === w.def.specialty && n.charges > 0).sort((a,b) => dist(a) - dist(b))[0];
      if (nearest) {
        const { x, z, def } = nearest;
        result.push({ x, z, icon: ITEMS[def.item].icon, name: def.name, hint: '採取 Lv' + def.lv });
      }
    }
    if (w.gate) result.push({ ...w.gate, icon: 'gate', name: '星門' });
    for (const ex of w.exits) {
      result.push({ x: ex.dx * ex.er, z: ex.dz * ex.er, name: ex.label, icon: 'map', to: ex.to });
    }
    for (const po of w.portals) result.push({ ...po, icon: po.kind === 'dungeon' ? 'dungeon' : 'gate', name: MAPS[po.to]?.name || po.label });
    if (w.def.boss) result.push({ ...w.def.boss, name: 'ボスの間', icon: 'crown' });
    return result;
  }
  function directions() {
    const routes = places(G.world).map(spot => {
      const dest = MAPS[spot.to], zone = dest?.zone;
      const travel = dest ? (zone === 'safe' ? '町' : 'Lv' + dest.lv.join('〜')) : spot.hint;
      const distance = Math.round(Math.hypot(spot.x-G.player.x,spot.z-G.player.z));
      const label = zone === 'red' ? '危険・' : '';
      return '<button data-route="'+esc(spot.name)+'" aria-pressed="'+(spot.to ? goal===spot.to : waypoint?.name===spot.name)+'">'+icon(spot.icon)+
        '<span>'+esc(spot.name)+'<small>'+label+(travel ? travel+'　' : '')+distance+'m</small></span></button>';
    });
    return '<h4>島内の道案内</h4><div class="routes"><p>行き先を選ぶと足元に矢印が出ます。</p>'+
      '<div>'+routes.join('')+'</div></div>';
  }
  const cancelRoute = $('#route');
  ui.visitWater = id => {
    if (id === G.world.id) {
      setRoute(places(G.world).find(spot => spot.icon === 'fishing'));
      ui.closePanel(true);
    } else {
      ui.openPanel('map');
      selected = id;
      rerender();
    }
  };
  function startJourney(id) {
    const next = nextWaypoint(G.world, id);
    setRoute(next, next ? id : null);
    if (next) ui.log(MAPS[id].name + 'まで案内します。次は' + next.name, '#ffe3ac', 'guide');
  }
  function setRoute(spot, destination = null) {
    waypoint = spot;
    goal = destination;
    cancelRoute.hidden = !spot;
    if (spot) {
      const target = goal && goal !== spot.to ? '<small>目的地　' + esc(MAPS[goal].name) + '</small>' : '';
      cancelRoute.innerHTML = icon(spot.icon) + '<span>' + target + esc(spot.name) + '</span>' + icon('close');
      cancelRoute.setAttribute('aria-label',spot.name+'への案内をやめる');
    }
  }
  cancelRoute.onclick = () => { setRoute(null); audio.sfx('close'); };
  mm.onclick = () => ui.togglePanel('map');
  mm.onkeydown = ev => {
    if (ev.key === 'Enter' || ev.key === ' ') {
      ev.preventDefault(); ev.stopPropagation(); mm.click();
    }
  };


  function resizeChart(level) {
    const pan = $('.pan'), sky = $('.sky');
    pan.classList.toggle('zoomed', level > 0);
    const scale = 1 + level * .5;
    zoomLevel = level;
    sky.style.width = sky.style.height = scale * 100 + '%';
    $('[data-scale="0"]').textContent = scale * 100 + '%';
    $('[data-scale="-1"]').disabled = level === 0;
    $('[data-scale="1"]').disabled = level === 3;
    const focus = sky.querySelector('[aria-pressed="true"]') || sky.querySelector('[aria-current]');
    if (focus) {
      pan.scrollLeft = focus.offsetLeft - pan.clientWidth / 2;
      pan.scrollTop = focus.offsetTop - pan.clientHeight / 2;
    }
  }

  // タッチではネイティブのスクロール、マウスではドラッグで拡大後の地図を移動。
  let drag = null;
  panel.addEventListener('pointerdown', ev => {
    const pan = ev.target.closest('.pan');
    if (!pan || !zoomLevel || ev.pointerType !== 'mouse' || ev.button !== 0) return;
    drag = { pan, id:ev.pointerId, x:ev.clientX, y:ev.clientY, left:pan.scrollLeft, top:pan.scrollTop };
  });
  panel.addEventListener('pointermove', ev => {
    if (drag?.id !== ev.pointerId) return;
    const { pan, id, x, y, left, top } = drag;
    if (!pan.hasPointerCapture(id)) {
      if (Math.hypot(ev.clientX-x, ev.clientY-y) < 5 || !ev.buttons) return;
      pan.setPointerCapture(id);
    }
    pan.scrollTo(left + x - ev.clientX, top + y - ev.clientY);
  });
  for (const event of ['pointerup','pointercancel']) {
    window.addEventListener(event, () => { drag = null; });
  }

  panel.addEventListener('click', async (ev) => {
    const b = ev.target.closest('button'); if (!b || b.disabled) return;
    const d = b.dataset;
    const s = G.save;
    let err = null, snd = 'click';
    if (d.pvp && openKind === 'pvp') {
      if (d.pvp === 'attack') {
        if (G.pvp.select(d.pid)) { ui.closePanel(); audio.sfx('target'); }
      } else if (d.pvp === 'stop') G.player.target = null;
      else G.pvp.request(d.pvp, d.pid);
      return;
    }
    if (d.life && openKind === 'life') {
      lifePanel.act(d.life);
      if (d.life.startsWith('tab:')) pbody.scrollTop = 0;
      return;
    }
    if (d.j && openKind === 'journal') {
      journal.act(d.j);
      if (d.j.startsWith('tab:')) pbody.scrollTop = 0;
      return;
    }
    if (openKind === 'map') {
      if (d.scale !== undefined) {
        resizeChart(d.scale === '0' ? 0 : zoomLevel + Number(d.scale));
        return;
      }
      if (d.countryTab || d.island || d.stampList !== undefined) {
        const tab = d.stampList !== undefined ? 'all' : d.countryTab, here = G.world.id;
        if (tab || !selected) zoomLevel = 0;
        if (tab === 'all') selected = null;
        else if (d.island) selected = d.island;
        else selected = tab === 'here' || tab === TOWNS[G.world.def.country] ? here : tab;
        resource = '';
        rerender();
        const next = tab ? panel.querySelector('[data-country-tab="'+tab+'"]') : panel.querySelector('[data-island="'+selected+'"]');
        next?.focus({ preventScroll:true });
        audio.sfx('tap');
        return;
      }
      if (d.journey) {
        if (goal === d.journey) setRoute(null);
        else startJourney(d.journey);
        ui.closePanel(true); audio.sfx('tap'); return;
      }
    }
    if (d.route !== undefined) {
      const place = places(G.world).find(spot => spot.name === d.route);
      if (!place) { ui.toast('今は採取できる場所がありません', 'warn'); rerender(); return; }
      if (place.to && goal === place.to) setRoute(null);
      else if (place.to) startJourney(place.to);
      else setRoute(waypoint?.name === place.name ? null : place);
      ui.closePanel(true); audio.sfx('tap'); return;
    }
    if (d.use) { s.cur = Number(d.use); refreshPlayerChar(); ui.buildSkillbar(); ui.updateHUD(); writeSave(); ui.toast(`${G.player.ch.short} に切り替えた`, 'good'); snd = 'warp'; }
    else if (d.unlock) {
      const ch = CHARACTERS.find((c) => c.id === Number(d.unlock));
      err = tryUnlock(ch);
      if (!err) { ui.banner('キャラ解放！', ch.name, '#ff9cc8'); snd = 'unlock'; ui.flash('#ffe6f3', 0.4); }
    } else if (d.awaken) {
      err = tryAwaken(CHARACTERS.find((c) => c.id === Number(d.awaken)));
      if (!err) { ui.toast('覚醒した！ 全ステータスアップ', 'good'); ui.updateHUD(); snd = 'levelup'; ui.flash('#fff1c4', 0.35); }
    } else if (d.craft) {
      const r = RECIPES[Number(d.craft)];
      err = tryCraft(r);
      if (!err) { ui.toast(`${ITEMS[r.out].name}×${r.n} をつくった`, 'good'); snd = 'unlock'; }
    } else if (d.buy) {
      const it = SHOP[Number(d.buy)];
      if (s.silver < it.price) err = 'シルバーが足りません';
      else { s.silver -= it.price; addItem(it.item, 1); snd = 'coin'; ui.toast(`${ITEMS[it.item].name}を買った`); }
    } else if (d.sell || d.sell1) {
      const k = d.sell || d.sell1;
      const each = Math.round(ITEMS[k].price * (1 + G.player.st.sellBonus));
      // 覚醒や工房で使うB・Aは、まとめて売る前にたしかめる
      if (d.sell && ['A', 'B'].includes(ITEMS[k].rank)) {
        const ok = await confirmBox({ title: '貴重な素材です', text: `${ITEMS[k].name} ×${s.bag[k]} をぜんぶ売りますか？（${(each * s.bag[k]).toLocaleString()}シルバー）`, ok: 'ぜんぶ売る' });
        if (!ok || openKind !== 'shop') return;
      }
      const n = Math.min(s.bag[k] || 0, d.sell ? Infinity : 1);
      if (!n) { rerender(); return; }
      const v = each * n;
      addItem(k, -n); s.silver += v; ui.toast(`${v.toLocaleString()}シルバーで売った`, 'good'); snd = 'coin';
    } else if (d.dep) {
      const keys = d.dep === 'all' ? Object.keys(s.bag).filter((k) => !k.startsWith('potion')) : [d.dep];
      for (const k of keys) { const n = s.bag[k] || 0; if (n) { addItem(k, -n, 'bag'); addItem(k, n, 'bank'); } }
      snd = 'pickup';
    } else if (d.wd) {
      const keys = d.wd === 'all' ? Object.keys(s.bank) : [d.wd];
      for (const k of keys) { const n = s.bank[k] || 0; if (n) { addItem(k, -n, 'bank'); addItem(k, n, 'bag'); } }
      snd = 'pickup';
    } else if (d.gate) { ui.closePanel(true); ui.warp(d.gate, { via: 'gate', from: G.world.id }); return; }
    else if (d.seg) {
      const key = d.seg, v = d.v;
      if (s.settings[key] === v) return;
      s.settings[key] = v;
      if (key === 'gfx') { s.settings.quality = v === 'low' ? 0.5 : 1; writeSave(); api.applyQuality(true); }
      if (key === 'keys') { ui.buildSkillbar(); renderGuide(); }
    } else if (d.tog) {
      const key = d.tog;
      s.settings[key] = !s.settings[key];
      if (key === 'online') api.setOnline(s.settings.online);
      if (key === 'mute') audio.applySettings(s.settings);
      if (key === 'reduceMotion') document.body.classList.toggle('rm', s.settings.reduceMotion);
      if (key === 'guide') renderGuide();
    } else if ('help' in d) { ui.closePanel(true); ui.toggleHelp(true); return; }
    else if ('reset' in d) {
      const ok = await confirmBox({ title: 'データを消しますか？', text: 'キャラ・素材・シルバーなど、このブラウザのセーブがすべて消えて最初からになります。もとに戻せません。', ok: '消して最初から', danger: true });
      if (ok) { resetSave(); location.reload(); }
      return;
    }
    if (err) { ui.toast(err, 'warn'); snd = 'error'; }
    audio.sfx(snd);
    writeSave();
    rerender();
  });
  panel.addEventListener('input', (ev) => {
    const k = ev.target.dataset.vol;
    if (!k) return;
    G.save.settings[k] = Number(ev.target.value) / 100;
    ev.target.nextElementSibling.textContent = ev.target.value;
    audio.applySettings(G.save.settings);
  });
  panel.addEventListener('change', (ev) => {
    if (ev.target.id === 'atlas-find') {
      resource = ev.target.value;
      rerender();
      $('#atlas-find').focus({ preventScroll:true });
      return;
    }
    if (ev.target.dataset.vol) { writeSave(); if (ev.target.dataset.vol === 'sfx') audio.sfx('coin'); }
    if (ev.target.id === 'set-name') { const v = ev.target.value.trim().slice(0, 12); if (v) { G.save.name = v; writeSave(); ui.toast('なまえを変えた'); } }
  });

  // ---------------- メニュー ----------------
  for (const b of $$('#menu button')) {
    b.onclick = () => {
      audio.unlock();
      const p = b.dataset.p;
      if (p === 'help') ui.toggleHelp();
      else if (p === 'chat') ui.chatMode(true);
      else ui.togglePanel(p === 'chara' ? 'charaView' : p);
    };
    const lab = b.getAttribute('aria-label');
    b.onpointerenter = (ev) => { if (ev.pointerType === 'mouse') showTip(b, { t: lab, d: '' }); };
    b.onpointerleave = hideTip;
  }

  ui.modalOpen = () => $('#modal').classList.contains('show');
  ui.closeModal = () => closeModal(false);
  ui.confirm = confirmBox;

  // ---------------- ゲーム開始 ----------------
  ui.startGame = () => {
    document.body.classList.remove('in-title');
    document.body.classList.toggle('rm', !!G.save.settings.reduceMotion);
    ui.buildSkillbar();
    ui.updateHUD();
    ui.netMode(G.net.mode);
    hpTrail = 1; silverShown = G.save.silver;
    renderGuide();
    ui.log('天鳥界へようこそ！', '#ffe6a8');
    ui.log(coarse ? '地面をタップで移動、敵をタップで攻撃。右下のボタンでスキル。' : `クリックで移動・攻撃。スキルは ${wasd() ? '1・2・3' : 'Q・W・E'}。操作の一覧は ? キー`, '#d6e8ff');
  };

  return ui;
}

// ---------------------------------------------------------------------
//  タイトル画面（後ろでは町をゆっくり空撮している）
// ---------------------------------------------------------------------
export function showTitle(save, onStart) {
  document.body.classList.add('in-title');
  const t = $('#title');
  t.classList.add('show');
  const list = $('#starter');
  let pick = save ? save.cur : CHARACTERS[0].id;
  const release = paintSky($('#sky'));
  $('#dial').innerHTML = dial();
  t.classList.toggle('still', !!save?.settings.reduceMotion);
  const preview = () => {
    const ch = CHARACTERS.find(c => c.id === pick) || CHARACTERS[0];
    const hero = $('#hero');
    hero.src = imgUrl(ch) || '';
    const map = MAPS[save?.map] || MAPS[TOWNS[ch.country]];
    $('#origin').textContent = (save ? '現在地　' : '出発地　') + (map?.name || ch.country);
    t.style.setProperty('--aura', ELEMENTS[ch.elements[0]]?.color || '#afccff');
    if (!save?.settings.reduceMotion && !matchMedia('(prefers-reduced-motion: reduce)').matches)
      hero.animate?.([{opacity: 0, transform: 'translateY(9px)'}, {opacity: 1, transform: 'none'}], {duration: 310, easing: 'ease-out'});
  };
  preview();
  const card = (ch, on, single) => {
    const ecol = ELEMENTS[ch.elements?.[0]]?.color || '#6aa8ff';
    const kit = kitOf(ch);
    const role = kit.e?.acts[0].kind === 'ride' ? '遠距離・列車で突進' : kit.passive?.kind === 'healOnResource' ? '突進・採取で回復' : kit.passive?.kind === 'depth' ? '遠距離・妨害' : kit.basic.kind === 'shot' ? '遠距離・すばやい' : '近距離・がんじょう';
    const summary = ch.text?.active?.split('。')[0] || '';
    const lv = save?.chars?.[ch.id]?.lv;
    return `<button class="starter ${on ? 'on' : ''} ${single ? 'single' : ''}" data-id="${ch.id}" role="radio" aria-checked="${on}" style="--ec:${ecol}">
      <span class="simg"><img src="${esc(G.charTex.get(ch.id)?.url || '')}" alt=""></span>
      <span class="rank r${esc(ch.rank)}">${esc(ch.rank)}</span>
      <span class="sinfo">
        <b>${esc(ch.short)}${single && lv ? ` <small>Lv${lv}</small>` : ''}</b>
        <span class="sels">${(ch.elements || []).map(elChip).join('')}<small>${role}</small></span>
        ${radarSvg(ch.stats, ecol, 120)}
        <span class="sdesc">${esc(summary)}</span>
      </span></button>`;
  };
  if (save) {
    $('#title-pick').textContent = '冒険をつづける';
    $('#title-name').value = save.name;
    $('#title-sub').innerHTML = `おかえりなさい！ <b>${esc(MAPS[save.map]?.name || '')}</b> からつづきを遊べます`;
    const ch = CHARACTERS.find((c) => c.id === save.cur) || CHARACTERS[0];
    list.innerHTML = card(ch, true, true);
    $('#title-start').textContent = 'つづきから';
  } else {
    $('#title-sub').textContent = 'ほかのキャラは町のキャラ所で解放できます';
    list.innerHTML = CHARACTERS.map((ch) => card(ch, ch.id === pick)).join('');
    const sel = (b) => {
      pick = Number(b.dataset.id);
      preview();
      for (const x of list.children) { x.classList.toggle('on', x === b); x.setAttribute('aria-checked', x === b); }
      audio.unlock(); audio.sfx('click');
    };
    list.onclick = (ev) => { const b = ev.target.closest('.starter'); if (b) sel(b); };
    list.onkeydown = (ev) => {
      if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(ev.key)) return;
      const arr = [...list.children]; const i = arr.findIndex((x) => x.classList.contains('on'));
      const n = arr[(i + (['ArrowRight', 'ArrowDown'].includes(ev.key) ? 1 : arr.length - 1)) % arr.length];
      sel(n); n.focus(); ev.preventDefault();
    };
  }
  $('#title-online').checked = save ? save.settings.online : true;
  const go = () => {
    const name = ($('#title-name').value || '').trim().slice(0, 12) || 'たびびと';
    if (t.classList.contains('leaving')) return;
    t.classList.add('leaving');
    audio.unlock(); audio.sfx('warp');
    setTimeout(() => { t.classList.remove('show', 'leaving'); release(); }, 450);
    onStart({ name, starter: pick, online: $('#title-online').checked });
  };
  $('#title-start').onclick = go;
  $('#title-name').onkeydown = (ev) => { if (ev.key === 'Enter' && !ev.isComposing) go(); };
  $('#title-reset').style.display = save ? '' : 'none';
  $('#title-reset').onclick = async () => {
    const ok = await confirmBox({ title: 'データを消しますか？', text: 'このブラウザのセーブがすべて消えて最初からになります。もとに戻せません。', ok: '消して最初から', danger: true });
    if (ok) { resetSave(); location.reload(); }
  };
  setTimeout(() => $('#title-start').focus({ preventScroll: true }), 50);
}
