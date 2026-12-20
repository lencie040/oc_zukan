// 画面の表示（HUD・パネル・名前やダメージ数字・ミニマップ）
import * as THREE from '../lib/three.module.min.js';
import {
  CHARACTERS, ITEMS, KIT_ITEMS, MAPS, TOWNS, RECIPES, SHOP, AWAKEN, ELEMENTS, STAT_LABELS, ENEMIES,
} from './data.js';
import {
  G, calcStats, kitOf, expNeed, slotInfo, castSlot, usePotion, revivePlayer, writeSave, resetSave,
  tryUnlock, tryAwaken, tryCraft, unlockCost, countItem, addItem, refreshPlayerChar, MAX_LV,
} from './game.js';
import { ZONE_COLORS, ZONE_LABEL } from './world.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const imgUrl = (ch) => G.charTex.get(ch.id)?.url;

export function createUI(api) {
  const ui = {};
  const overlay = $('#overlay');
  const octx = overlay.getContext('2d');
  const mm = $('#minimap');
  const mctx = mm.getContext('2d');
  let mmBase = null;
  let hudTimer = 0;
  let openKind = null;

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    overlay.width = innerWidth * dpr; overlay.height = innerHeight * dpr;
    overlay.style.width = innerWidth + 'px'; overlay.style.height = innerHeight + 'px';
    octx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  addEventListener('resize', resize); resize();

  // ---------------- ログ・トースト ----------------
  ui.log = (text, color = '#fff') => {
    const el = document.createElement('div');
    el.className = 'logline'; el.style.color = color; el.textContent = text;
    const box = $('#log');
    box.appendChild(el);
    while (box.children.length > 60) box.firstChild.remove();
    box.scrollTop = box.scrollHeight;
  };
  ui.chat = (name, msg) => {
    const el = document.createElement('div');
    el.className = 'logline chat';
    el.innerHTML = `<b>${esc(name)}</b>：${esc(msg)}`;
    $('#log').appendChild(el); $('#log').scrollTop = 1e9;
  };
  let toastT = 0;
  ui.toast = (t) => { const el = $('#toast'); el.textContent = t; el.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('show'), 1800); };
  let bannerT = 0;
  ui.banner = (title, sub = '', color = '#6aa8ff') => {
    const el = $('#banner');
    el.innerHTML = `<div class="bt">${esc(title)}</div><div class="bs" style="color:${color}">${esc(sub)}</div>`;
    el.classList.add('show'); clearTimeout(bannerT); bannerT = setTimeout(() => el.classList.remove('show'), 2800);
  };
  let skT = 0;
  ui.skillName = (name, el) => {
    const s = $('#skillname'); s.textContent = '「' + name + '」';
    s.style.color = ELEMENTS[el]?.color || '#fff';
    s.classList.remove('show'); void s.offsetWidth; s.classList.add('show');
    clearTimeout(skT); skT = setTimeout(() => s.classList.remove('show'), 1200);
  };
  ui.status = (t) => { $('#netstatus').textContent = t; };
  ui.fade = (on) => $('#fade').classList.toggle('on', on);

  // ---------------- 死亡 ----------------
  ui.showDeath = (lost) => {
    const d = $('#death');
    d.querySelector('.lost').textContent = lost || '';
    d.classList.add('show');
    const b = d.querySelector('button');
    b.disabled = true; b.textContent = '少し待ってね…';
    setTimeout(() => { b.disabled = false; b.textContent = '町で復活する'; }, 2500);
  };
  $('#death button').onclick = () => { $('#death').classList.remove('show'); revivePlayer(); };

  // ---------------- ワープ ----------------
  ui.warp = (to, opts) => {
    if (G.warping) return;
    const def = MAPS[to];
    if (!def) return;
    api.loadMap(to, opts);
  };
  ui.onMapLoaded = (w) => {
    const d = w.def;
    $('#zone-name').textContent = d.name;
    $('#zone-sub').textContent = `${d.country}・${d.planet}`;
    const z = $('#zone-badge');
    z.textContent = d.zone === 'safe' ? '町' : `Lv${d.lv[0]}-${d.lv[1]}`;
    z.style.background = ZONE_COLORS[d.zone];
    $('#zone').style.borderColor = ZONE_COLORS[d.zone];
    ui.banner(d.name, d.zone === 'safe' ? `${d.country}・安全な町` : `${ZONE_LABEL[d.zone]}・Lv${d.lv[0]}-${d.lv[1]}`, ZONE_COLORS[d.zone]);
    if (d.zone === 'red') ui.log('⚠ 赤ゾーン：ここで倒れるとバッグの素材を半分落とします（倉庫の素材は安全）', '#ff6b81');
    buildMinimapBase(w);
    ui.closePanel();
  };

  // ---------------- スキルバー ----------------
  const slots = [
    { id: 'basic', key: () => '', label: '通常' },
    { id: 'q', key: () => (G.save.settings.keys === 'wasd' ? '1' : 'Q') },
    { id: 'w', key: () => (G.save.settings.keys === 'wasd' ? '2' : 'W') },
    { id: 'e', key: () => (G.save.settings.keys === 'wasd' ? '3' : 'E') },
    { id: 'potion', key: () => (G.save.settings.keys === 'wasd' ? '4' : '1') },
  ];
  ui.buildSkillbar = () => {
    const p = G.player;
    const bar = $('#skillbar'); bar.innerHTML = '';
    for (const s of slots) {
      const b = document.createElement('button');
      b.className = 'skill'; b.dataset.slot = s.id;
      let name = '', tip = '';
      if (s.id === 'basic') { name = '通常攻撃'; tip = '敵をクリックで自動攻撃'; }
      else if (s.id === 'potion') { name = '回復薬'; tip = '回復薬を飲む（12秒に1回）'; }
      else {
        const sk = p.kit[s.id];
        name = sk ? sk.name : '—';
        const txt = { q: p.ch.text?.active, w: p.ch.text?.weapon, e: p.ch.text?.special }[s.id];
        tip = sk ? (txt || '') + (sk.en ? `\nエナジー${sk.en}` : '') + (sk.cd > 1 && !sk.item ? ` / 再使用${sk.cd}秒` : '') + (sk.item ? '\n（クールタイムなしの使い切り。スペシャルで手にいれた数だけ連続で使える）' : '') : 'このキャラは持っていません';
        if (!sk) b.classList.add('none');
      }
      b.innerHTML = `<span class="k">${s.key()}</span><span class="n">${esc(name)}</span><span class="cd"></span><span class="cnt"></span>`;
      b.title = tip;
      b.onpointerdown = (ev) => {
        ev.stopPropagation();
        if (s.id === 'potion') usePotion();
        else if (s.id === 'basic') { G.touchMode = ev.pointerType === 'touch'; api.targetNearest(); }
        else { G.touchMode = ev.pointerType === 'touch' || G.touchMode; castSlot(s.id); }
      };
      bar.appendChild(b);
    }
    const ps = p.kit.passive;
    $('#passive').innerHTML = ps ? `<b>パッシブ「${esc(ps.name)}」</b>${esc((p.ch.text?.passive || '').replace(/^「.+?」/, ''))}` : '';
  };

  function updateSkillbar() {
    const p = G.player;
    for (const b of document.querySelectorAll('#skillbar .skill')) {
      const id = b.dataset.slot;
      let frac = 0, txt = '', cnt = '';
      if (id === 'basic') { frac = p.cds.basic / p.st.atkInterval; b.classList.toggle('active', !!p.target); }
      else if (id === 'potion') { frac = p.cds.potion / 12; cnt = (G.save.bag.potion || 0) + (G.save.bag.potion2 || 0); b.classList.toggle('dim', !cnt); }
      else {
        const si = slotInfo(id);
        if (!si) continue;
        frac = si.cdMax ? si.cd / si.cdMax : 0;
        txt = si.cd > 0.05 ? si.cd.toFixed(si.cd < 3 ? 1 : 0) : '';
        if (si.count !== null) cnt = si.count;
        b.classList.toggle('dim', !si.ready && si.cd <= 0);
      }
      b.querySelector('.cd').style.background = frac > 0 ? `conic-gradient(rgba(40,30,80,.55) ${frac * 360}deg, transparent 0)` : 'none';
      b.querySelector('.cd').textContent = txt;
      b.querySelector('.cnt').textContent = cnt === '' ? '' : cnt;
    }
  }

  // ---------------- HUD ----------------
  ui.updateHUD = () => {
    const p = G.player, s = G.save;
    $('#pf-img').src = imgUrl(p.ch) || '';
    $('#pf-name').textContent = p.ch.short;
    $('#pf-lv').textContent = `Lv${p.cs.lv}${p.cs.stars ? ' ' + '★'.repeat(p.cs.stars) : ''}`;
    $('#pf-els').innerHTML = (p.ch.elements || []).map((e) => `<span class="el" style="background:${ELEMENTS[e]?.color || '#ccc'}">${e}</span>`).join('');
  };
  function updateBars() {
    const p = G.player;
    $('#hp-fill').style.width = (100 * p.hp / p.st.maxHp) + '%';
    $('#hp-txt').textContent = `${Math.ceil(p.hp)} / ${p.st.maxHp}`;
    $('#en-fill').style.width = (100 * p.en / p.st.maxEn) + '%';
    $('#en-txt').textContent = `${Math.floor(p.en)} / ${p.st.maxEn}`;
    const need = expNeed(p.cs.lv);
    $('#exp-fill').style.width = (p.cs.lv >= MAX_LV ? 100 : 100 * p.cs.exp / need) + '%';
    $('#silver').textContent = G.save.silver.toLocaleString();
    const bf = [];
    if (p.buffs.speed?.t > 0) bf.push(`<span class="buff">💨×${p.buffs.speed.mul}</span>`);
    if (p.buffs.revive) bf.push(`<span class="buff gold">復活予約 ${Math.round(p.buffs.revive.p * 100)}%</span>`);
    if (p.buffs.slow?.t > 0) bf.push('<span class="buff bad">スロー</span>');
    if (p.buffs.stun?.t > 0) bf.push('<span class="buff bad">スタン</span>');
    if (p.buffs.root?.t > 0) bf.push('<span class="buff">硬直</span>');
    $('#buffs').innerHTML = bf.join('');
    $('#players').textContent = G.net.mode === 'solo' ? '' : `👥 ${G.net.count}人`;
    // ターゲット
    const t = p.target || (G.hover?.kind === 'enemy' ? G.hover.obj : null);
    const tf = $('#target');
    if (t && !t.dead) {
      tf.classList.add('show');
      tf.querySelector('.tn').textContent = `${t.def.name}  Lv${t.lv}`;
      tf.querySelector('.tels').innerHTML = t.def.el.map((e) => `<span class="el" style="background:${ELEMENTS[e]?.color}">${e}</span>`).join('');
      tf.querySelector('.tfill').style.width = (100 * t.hp / t.maxHp) + '%';
      tf.querySelector('.thp').textContent = `${Math.ceil(t.hp)} / ${t.maxHp}`;
    } else tf.classList.remove('show');
  }

  ui.update = (dt) => {
    if (!G.player) return;
    hudTimer -= dt;
    updateSkillbar();
    if (hudTimer <= 0) { hudTimer = 0.1; updateBars(); drawMinimap(); }
    drawOverlay();
  };

  // ---------------- 頭の上の表示 ----------------
  const v3 = new THREE.Vector3();
  const camUp = new THREE.Vector3();
  // 立て看板は画面に正対しているので、「頭の上」はカメラの上方向にずらした位置
  function headScreen(x, y, z, h) {
    camUp.setFromMatrixColumn(G.camera.matrixWorld, 1);
    return toScreen(x + camUp.x * h, y + camUp.y * h, z + camUp.z * h);
  }
  function toScreen(x, y, z) {
    v3.set(x, y, z).project(G.camera);
    if (v3.z > 1) return null;
    return [(v3.x * 0.5 + 0.5) * innerWidth, (-v3.y * 0.5 + 0.5) * innerHeight];
  }
  function bar(x, y, w, h, frac, color, back = 'rgba(40,30,80,0.55)') {
    octx.fillStyle = back; rr(x - w / 2 - 1, y - 1, w + 2, h + 2, 3); octx.fill();
    octx.fillStyle = color; rr(x - w / 2, y, Math.max(0, w * frac), h, 2); octx.fill();
  }
  function rr(x, y, w, h, r) { octx.beginPath(); octx.roundRect(x, y, w, h, r); }
  function label(text, x, y, color = '#fff', size = 12, bold = true) {
    octx.font = `${bold ? '800' : '600'} ${size}px "M PLUS Rounded 1c", "Hiragino Maru Gothic ProN", sans-serif`;
    octx.textAlign = 'center'; octx.textBaseline = 'bottom';
    octx.lineWidth = 3.5; octx.strokeStyle = 'rgba(40,30,80,0.85)'; octx.strokeText(text, x, y);
    octx.fillStyle = color; octx.fillText(text, x, y);
  }
  function drawOverlay() {
    octx.clearRect(0, 0, innerWidth, innerHeight);
    const p = G.player;
    // 敵
    for (const e of G.enemies.values()) {
      if (e.dead) continue;
      const hov = G.hover?.obj === e, tgt = p.target === e;
      if (!(hov || tgt || e.hpShowT > 0 || e.boss)) continue;
      const s = headScreen(e.x, e.y, e.z, e.h + 0.25); if (!s) continue;
      const diff = e.lv - p.cs.lv;
      const col = diff >= 4 ? '#ff6b81' : diff >= 2 ? '#ffb36e' : diff <= -5 ? '#b8b8d0' : '#ffffff';
      const w = e.boss ? 120 : 64;
      bar(s[0], s[1] - 8, w, e.boss ? 7 : 5, e.hp / e.maxHp, tgt ? '#ff5d73' : '#ff8fa3');
      label(`${e.def.name} Lv${e.lv}`, s[0], s[1] - 11, col, e.boss ? 14 : 11);
      if (tgt) { octx.fillStyle = '#ff5d73'; octx.beginPath(); octx.moveTo(s[0], s[1] - 30 - (e.boss ? 4 : 0)); octx.lineTo(s[0] - 6, s[1] - 38); octx.lineTo(s[0] + 6, s[1] - 38); octx.fill(); }
    }
    // 他プレイヤー
    for (const r of G.remotes.values()) {
      const s = headScreen(r.x, r.y, r.z, r.bb.h + 0.2); if (!s) continue;
      bar(s[0], s[1] - 6, 50, 4, r.mhp ? r.hp / r.mhp : 1, '#5fd38a');
      label(`${r.name}  Lv${r.lv || 1}`, s[0], s[1] - 9, '#bff3df', 11);
    }
    // 自分
    if (!p.dead) {
      const s = headScreen(p.x, p.y, p.z, p.bb.h + 0.2);
      if (s) {
        bar(s[0], s[1] - 6, 54, 5, p.hp / p.st.maxHp, '#6fe08f');
        label(G.save.name, s[0], s[1] - 10, '#cfe4ff', 11);
        if (p.channel) {
          const k = Math.min(1, p.channel.t / p.channel.dur);
          const sb = toScreen(p.x, p.y - 0.2, p.z);
          if (sb) { bar(sb[0], sb[1] + 14, 80, 7, k, p.channel.kind === 'gather' ? '#7cf0a8' : '#ffd93b'); label(p.channel.kind === 'gather' ? '採取中…' : p.kit.q?.name || '', sb[0], sb[1] + 12, '#fff', 10); }
        }
      }
    }
    // ホバー中の施設・採取ポイント
    const h = G.hover;
    if (h && h.kind !== 'enemy') {
      const o = h.obj;
      const s = toScreen(o.x, G.world.heightAt(o.x, o.z) + (h.kind === 'node' ? 2.4 : 2.0), o.z);
      if (s) {
        const txt = h.kind === 'node' ? `${o.def.name}${o.charges > 0 ? `（あと${o.charges}回）` : '（採りつくした）'}${p.cs.lv < o.def.lv ? ` Lv${o.def.lv}〜` : ''}` : `${o.label || '星門'}　クリックで開く`;
        label(txt, s[0], s[1], h.kind === 'node' ? '#bff3df' : '#ffe6a8', 12);
      }
    }
    // 浮かぶ数字
    for (const f of G.floaters) {
      const life = f.big ? 1.6 : 1.0;
      const s = toScreen(f.x, f.y + f.t * 1.4, f.z); if (!s) continue;
      octx.globalAlpha = Math.min(1, (life - f.t) * 3);
      label(f.text, s[0], s[1], f.color, f.big ? 20 : 15);
      octx.globalAlpha = 1;
    }
  }

  // ---------------- ミニマップ ----------------
  const MM = 180;
  function buildMinimapBase(w) {
    mmBase = document.createElement('canvas'); mmBase.width = mmBase.height = MM;
    const g = mmBase.getContext('2d');
    const sc = (MM / 2 - 10) / (w.R * 1.35);
    g.translate(MM / 2, MM / 2);
    g.fillStyle = w.theme.dark ? '#1d183d' : '#dfe9ff'; g.beginPath(); g.arc(0, 0, MM / 2, 0, Math.PI * 2); g.fill();
    g.fillStyle = w.theme.ground[0]; g.strokeStyle = w.theme.cliff[0]; g.lineWidth = 2; g.beginPath();
    for (let i = 0; i <= 90; i++) { const a = (i / 90) * Math.PI * 2, r = w.edgeR(a) * sc; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
    g.closePath(); g.fill(); g.stroke();
    for (const ex of w.exits) {
      g.strokeStyle = '#e8cfa6'; g.lineWidth = ex.width * sc; g.beginPath();
      g.moveTo(ex.dx * ex.start * sc, ex.dz * ex.start * sc); g.lineTo(ex.dx * ex.end * sc, ex.dz * ex.end * sc); g.stroke();
      const tgt = MAPS[ex.to];
      g.fillStyle = ZONE_COLORS[tgt?.zone] || '#6aa8ff';
      g.beginPath(); g.arc(ex.dx * ex.end * sc, ex.dz * ex.end * sc, 4, 0, Math.PI * 2); g.fill();
    }
    g.textAlign = 'center'; g.font = 'bold 13px sans-serif';
    for (const n of w.npcs) { g.fillStyle = '#4a3f7a'; g.fillText({ chara: '👤', craft: '⚒', shop: '💰', bank: '📦' }[n.kind], n.x * sc, n.z * sc + 5); }
    if (w.gate) { g.fillText('🌀', w.gate.x * sc, w.gate.z * sc + 5); }
    for (const po of w.portals) g.fillText(po.kind === 'dungeon' ? '🕳' : '🌀', po.x * sc, po.z * sc + 5);
    mmBase.sc = sc;
  }
  function drawMinimap() {
    if (!mmBase || !G.world) return;
    const g = mctx, sc = mmBase.sc;
    g.clearRect(0, 0, MM, MM);
    g.save(); g.beginPath(); g.arc(MM / 2, MM / 2, MM / 2, 0, Math.PI * 2); g.clip();
    g.drawImage(mmBase, 0, 0);
    g.translate(MM / 2, MM / 2);
    for (const n of G.world.nodes) { if (n.charges <= 0) continue; g.fillStyle = n.def.color; g.fillRect(n.x * sc - 1.5, n.z * sc - 1.5, 3, 3); }
    for (const e of G.enemies.values()) { if (e.dead) continue; g.fillStyle = e.boss ? '#ff2d55' : '#ff6b81'; g.beginPath(); g.arc(e.x * sc, e.z * sc, e.boss ? 4 : 2, 0, Math.PI * 2); g.fill(); }
    for (const r of G.remotes.values()) { g.fillStyle = '#2fbf6a'; g.beginPath(); g.arc(r.x * sc, r.z * sc, 3.5, 0, Math.PI * 2); g.fill(); }
    const p = G.player;
    g.fillStyle = '#2f6bff'; g.strokeStyle = '#fff'; g.lineWidth = 2;
    g.beginPath(); g.arc(p.x * sc, p.z * sc, 4.5, 0, Math.PI * 2); g.fill(); g.stroke();
    g.restore();
  }

  // ---------------- パネル ----------------
  const panel = $('#panel');
  ui.closePanel = () => { panel.classList.remove('show'); openKind = null; };
  ui.isPanelOpen = () => panel.classList.contains('show');
  $('#panel-close').onclick = ui.closePanel;
  function show(title, html, kind) {
    openKind = kind;
    $('#panel-title').textContent = title;
    $('#panel-body').innerHTML = html;
    panel.classList.add('show');
  }
  const inTown = () => G.world?.def.zone === 'safe';
  const costHtml = (cost) => Object.entries(cost).map(([k, v]) => {
    const have = countItem(k, inTown());
    return `<span class="cost ${have >= v ? 'ok' : 'ng'}">${ITEMS[k].icon}${esc(ITEMS[k].name)} ${have}/${v}</span>`;
  }).join(' ');
  const rerender = () => { if (openKind) ui.openPanel(openKind, true); };

  ui.openInteract = (it) => ui.openPanel(it.kind);
  ui.togglePanel = (kind) => { if (openKind === kind) ui.closePanel(); else ui.openPanel(kind); };

  ui.openPanel = (kind, keepScroll) => {
    const st = $('#panel-body').scrollTop;
    const s = G.save;
    if (kind === 'chara') show('キャラ所', charaHtml(true), kind);
    else if (kind === 'charaView') show('キャラ', charaHtml(false), kind);
    else if (kind === 'craft') {
      show('工房', `<p class="hint">町では倉庫の素材も使えます。</p>` + RECIPES.map((r, i) => `
        <div class="row"><div class="big">${ITEMS[r.out].icon}</div><div class="grow"><b>${esc(ITEMS[r.out].name)} ×${r.n}</b><br>${costHtml(r.cost)}</div>
        <button data-craft="${i}">つくる</button></div>`).join(''), kind);
    } else if (kind === 'shop') {
      const bonus = G.player.st.sellBonus;
      const sellable = Object.entries(s.bag).filter(([k, v]) => v > 0 && !k.startsWith('potion') && k !== 'bond');
      show('ショップ', `<p class="hint">コミュ力で売値が <b>+${Math.round(bonus * 100)}%</b>（${esc(G.player.ch.short)}）</p>
        <h4>買う</h4>` + SHOP.map((it, i) => `<div class="row"><div class="big">${ITEMS[it.item].icon}</div><div class="grow"><b>${esc(ITEMS[it.item].name)}</b><br>${it.price}シルバー</div><button data-buy="${i}">買う</button></div>`).join('') +
        `<h4>バッグの素材を売る</h4>` + (sellable.length ? sellable.map(([k, v]) => `<div class="row"><div class="big">${ITEMS[k].icon}</div><div class="grow"><b>${esc(ITEMS[k].name)}</b> ×${v}<br>1個 ${Math.round(ITEMS[k].price * (1 + bonus))}シルバー</div><button data-sell1="${k}">1個</button><button data-sell="${k}">全部</button></div>`).join('') : '<p class="hint">売れる素材がありません</p>'), kind);
    } else if (kind === 'bank') {
      const items = new Set([...Object.keys(s.bag), ...Object.keys(s.bank)]);
      show('倉庫', `<p class="hint">倉庫の素材は倒れても落としません。工房・キャラ所では倉庫の中身も使えます。</p>
        <div class="row"><button data-dep="all">ぜんぶあずける</button><button data-wd="all">ぜんぶひきだす</button></div>` +
        [...items].filter((k) => !k.startsWith('potion')).map((k) => `<div class="row"><div class="big">${ITEMS[k]?.icon}</div><div class="grow"><b>${esc(ITEMS[k]?.name)}</b><br>バッグ ${s.bag[k] || 0}　倉庫 ${s.bank[k] || 0}</div><button data-dep="${k}">→倉庫</button><button data-wd="${k}">←バッグ</button></div>`).join(''), kind);
    } else if (kind === 'bag') {
      const kitItems = Object.entries(G.player.cs.kit).filter(([, v]) => v > 0);
      show('バッグ', `<p class="big2">🪙 ${s.silver.toLocaleString()} シルバー</p>` +
        (Object.keys(s.bag).length ? `<div class="grid">${Object.entries(s.bag).map(([k, v]) => `<div class="cell" title="${esc(ITEMS[k]?.name)}"><span>${ITEMS[k]?.icon}</span><b>${v}</b><small>${esc(ITEMS[k]?.name)}</small></div>`).join('')}</div>` : '<p class="hint">からっぽ</p>') +
        (kitItems.length ? `<h4>専用武器</h4>${kitItems.map(([k, v]) => `<div class="row"><div class="big">${KIT_ITEMS[k]?.icon}</div><div class="grow"><b>${esc(KIT_ITEMS[k]?.name)}</b> ×${v}</div></div>`).join('')}` : '') +
        `<p class="hint">倉庫に入っている分：${Object.entries(s.bank).map(([k, v]) => `${ITEMS[k]?.icon}${v}`).join(' ') || 'なし'}</p>`, kind);
    } else if (kind === 'gate') {
      const here = G.world.def.country;
      show('星門', `<p class="hint">ほかの惑星の町へひとっ飛び。</p>` + Object.entries(TOWNS).map(([country, mapId]) => {
        const m = MAPS[mapId];
        return `<div class="row ${country === here ? 'dim' : ''}"><div class="big">🌀</div><div class="grow"><b>${esc(m.name)}</b><br>${esc(m.galaxy)} › ${esc(m.system)} › ${esc(m.planet)} › ${esc(country)}</div>${country === here ? '<span class="hint">いまここ</span>' : `<button data-gate="${mapId}">わたる</button>`}</div>`;
      }).join(''), kind);
    } else if (kind === 'map') show('ワールドマップ', mapHtml(), kind);
    else if (kind === 'settings') {
      const st2 = s.settings;
      show('せってい', `
        <div class="row"><div class="grow"><b>なまえ</b></div><input id="set-name" maxlength="12" value="${esc(s.name)}"></div>
        <div class="row"><div class="grow"><b>オンライン（P2P）</b><br><small>同じマップにいる人と一緒に遊べます</small></div><button data-online>${st2.online ? 'ON' : 'OFF'}</button></div>
        <div class="row"><div class="grow"><b>操作</b><br><small>${st2.keys === 'wasd' ? 'WASD・矢印で移動／スキル1・2・3／回復4' : 'クリック・矢印で移動／スキルQ・W・E／回復1（Albion式）'}</small></div><button data-keys>${st2.keys === 'wasd' ? 'WASD式' : 'Albion式'}</button></div>
        <div class="row"><div class="grow"><b>画質</b><br><small>重いときは「軽い」に（次のマップから反映）</small></div><button data-quality>${st2.quality >= 1 ? 'きれい' : '軽い'}</button></div>
        <h4>あそびかた</h4>${helpHtml()}
        <div class="row" style="margin-top:18px"><div class="grow"><small>セーブはこのブラウザに保存されています</small></div><button class="danger" data-reset>データを消す</button></div>`, kind);
    }
    if (keepScroll) $('#panel-body').scrollTop = st;
  };

  function charaHtml(atStation) {
    const s = G.save;
    return (atStation ? '<p class="hint">キャラの切り替え・解放・覚醒ができます。覚醒★は全ステータス+6%。</p>' : '<p class="hint">切り替え・解放・覚醒は町の「キャラ所」で。</p>') +
      CHARACTERS.map((ch) => {
        const cs = s.chars[ch.id];
        const st = calcStats(ch, cs);
        const kit = kitOf(ch);
        const cur = s.cur === ch.id;
        const uc = unlockCost(ch);
        const aw = AWAKEN[cs.stars];
        const stats = Object.entries(ch.stats).map(([k, v]) => `<div class="stat"><span>${STAT_LABELS[k]}</span><i style="width:${Math.min(100, v / 1.3)}%"></i><b>${v}</b></div>`).join('');
        const skills = [['Q', ch.text?.active], ['W', ch.text?.weapon], ['E', ch.text?.special], ['P', ch.text?.passive]].filter(([, t]) => t).map(([k, t]) => `<div class="sk"><span class="kk">${k}</span>${esc(t)}</div>`).join('');
        let btn = '';
        if (atStation) {
          if (!cs.owned) btn = `<div class="unlock">解放：🪙${uc.silver.toLocaleString()}${uc.bond ? ` ＋ 🔮絆の結晶×${uc.bond}（持っている:${countItem('bond', true)}）` : ''}<br><button data-unlock="${ch.id}">解放する</button></div>`;
          else {
            btn = cur ? '<span class="badge">使用中</span>' : `<button data-use="${ch.id}">このキャラにする</button>`;
            if (aw) btn += `<div class="unlock">覚醒★${cs.stars + 1}：🪙${aw.silver.toLocaleString()} ${costHtml(aw.cost)}<br><button data-awaken="${ch.id}">覚醒する</button></div>`;
            else btn += '<div class="unlock">覚醒MAX ★★★★★</div>';
          }
        }
        return `<div class="card ${cs.owned ? '' : 'locked'} ${cur ? 'cur' : ''}">
          <div class="cimg"><img src="${esc(imgUrl(ch) || '')}" alt=""><span class="rank r${esc(ch.rank)}">${esc(ch.rank)}</span></div>
          <div class="cinfo">
            <div class="cname">${esc(ch.name)} <small>${esc(ch.kana || '')}</small></div>
            <div class="cmeta">${(ch.elements || []).map((e) => `<span class="el" style="background:${ELEMENTS[e]?.color}">${e}</span>`).join('')} コスト${ch.cost} ／ ${esc(ch.planet)}・${esc(ch.country)} ${cs.owned ? `／ Lv${cs.lv}${cs.stars ? ' ' + '★'.repeat(cs.stars) : ''}` : '／ 未解放'}</div>
            <div class="stats">${stats}</div>
            <div class="derived">HP ${st.maxHp}・攻撃倍率×${st.atkF.toFixed(2)}・被ダメ-${Math.round(st.defR * 100)}%・移動${st.speed.toFixed(1)}m/s・エナジー${st.maxEn}・採取おまけ${Math.round(st.gatherBonus * 100)}%</div>
            <div class="derived small">属性効果：${(ch.elements || []).map((e) => `${e}＝${esc(ELEMENTS[e]?.trait || '')}`).join('／')}</div>
            ${skills}
            <div class="derived small">通常攻撃：${kit.basic.kind === 'shot' ? `弾・射程${kit.basic.range}m` : `近接・射程${kit.basic.range}m`}</div>
            <div class="actions">${btn}</div>
          </div></div>`;
      }).join('');
  }

  function mapHtml() {
    const here = G.world.id;
    // 世界の階層：世界線 > 銀河 > 星系 > 惑星 > 国 > マップ
    const tree = {};
    for (const [id, m] of Object.entries(MAPS)) {
      const t = ((((tree[m.galaxy] ??= {})[m.system] ??= {})[m.planet] ??= {})[m.country] ??= []);
      t.push([id, m]);
    }
    let html = `<p class="hint">🌐 天鳥界</p><div class="tree">`;
    for (const [gal, sys] of Object.entries(tree)) {
      html += `<div class="t1">🌌 ${esc(gal)}</div>`;
      for (const [sy, pl] of Object.entries(sys)) {
        html += `<div class="t2">✨ ${esc(sy)}</div>`;
        for (const [pn, cn] of Object.entries(pl)) {
          html += `<div class="t3">🪐 ${esc(pn)}</div>`;
          for (const [cname, maps] of Object.entries(cn)) {
            html += `<div class="t4">🏰 ${esc(cname)}</div>`;
            html += countryGraph(maps, here);
          }
        }
      }
    }
    return html + '</div><p class="hint">島の端の「橋」を渡ると隣のマップへ。町の「星門」で惑星をわたれます。</p>';
  }
  function countryGraph(maps, here) {
    const ids = new Set(maps.map(([id]) => id));
    const town = maps.find(([, m]) => m.zone === 'safe')?.[0] || maps[0][0];
    const pos = { [town]: [0, 0] };
    const q = [town];
    const DV = { e: [1, 0], w: [-1, 0], n: [0, -1], s: [0, 1] };
    while (q.length) {
      const id = q.shift(); const m = MAPS[id];
      for (const ex of m.exits || []) if (ids.has(ex.to) && !pos[ex.to]) { pos[ex.to] = [pos[id][0] + DV[ex.dir][0], pos[id][1] + DV[ex.dir][1]]; q.push(ex.to); }
      for (const po of m.portals || []) if (po.kind === 'dungeon' && ids.has(po.to) && !pos[po.to]) { pos[po.to] = [pos[id][0] - 0.6, pos[id][1] - 0.75]; q.push(po.to); }
    }
    const xs = Object.values(pos).map((p) => p[0]), ys = Object.values(pos).map((p) => p[1]);
    const minX = Math.min(...xs), minY = Math.min(...ys);
    const W = 150, H = 66;
    const w = (Math.max(...xs) - minX + 1) * W, h = (Math.max(...ys) - minY + 1) * H + 6;
    const cx = (id) => (pos[id][0] - minX) * W + W / 2, cy = (id) => (pos[id][1] - minY) * H + H / 2;
    let svg = `<svg class="graph" viewBox="0 0 ${w} ${h}" style="max-width:${w}px">`;
    for (const [id, m] of maps) {
      if (!pos[id]) continue;
      for (const ex of m.exits || []) if (pos[ex.to]) svg += `<line x1="${cx(id)}" y1="${cy(id)}" x2="${cx(ex.to)}" y2="${cy(ex.to)}" stroke="#e8cfa6" stroke-width="6" stroke-linecap="round"/>`;
      for (const po of m.portals || []) if (po.kind === 'dungeon' && pos[po.to]) svg += `<line x1="${cx(id)}" y1="${cy(id)}" x2="${cx(po.to)}" y2="${cy(po.to)}" stroke="#9a7cff" stroke-width="3" stroke-dasharray="4 4"/>`;
    }
    for (const [id, m] of maps) {
      if (!pos[id]) continue;
      const c = ZONE_COLORS[m.zone];
      svg += `<g><rect x="${cx(id) - 62}" y="${cy(id) - 22}" width="124" height="44" rx="14" fill="${id === here ? '#fff6d6' : '#ffffff'}" stroke="${c}" stroke-width="${id === here ? 4 : 2.5}"/>
        <text x="${cx(id)}" y="${cy(id) - 3}" text-anchor="middle" font-size="12.5" font-weight="800" fill="#4a3f7a">${esc(m.name)}</text>
        <text x="${cx(id)}" y="${cy(id) + 13}" text-anchor="middle" font-size="10.5" font-weight="700" fill="${c}">${m.zone === 'safe' ? '町' : `Lv${m.lv[0]}-${m.lv[1]}`}${m.dungeon ? '・ダンジョン' : ''}${id === here ? '・いまここ' : ''}</text></g>`;
    }
    return svg + '</svg>';
  }
  function helpHtml() {
    const wasd = G.save.settings.keys === 'wasd';
    return `<ul class="help">
      <li><b>移動</b>：地面をクリック（押しっぱなしでついていく）${wasd ? '・WASD' : ''}・矢印キー。スマホはタップ。</li>
      <li><b>攻撃</b>：敵をクリックすると近づいて通常攻撃。Tabで近くの敵を選ぶ。</li>
      <li><b>スキル</b>：${wasd ? '1・2・3' : 'Q・W・E'}（マウスの方向へ撃つ）。回復薬は${wasd ? '4' : '1'}。</li>
      <li><b>採取</b>：光る素材をクリック。コミュ力が高いとおまけが出やすい。</li>
      <li><b>施設</b>：看板をクリック、または近くでF。C=キャラ　B=バッグ　M=マップ　Enter=チャット</li>
      <li><b>ゾーン</b>：青・黄は倒れても失うものなし。<span style="color:#ff5d73">赤は倒れるとバッグの素材が半分に</span>。倉庫にあずけておこう。</li>
      <li><b>ダンジョン</b>：ボスを倒すと「絆の結晶」。キャラの解放や高い覚醒に使います。</li>
      <li><b>オンライン</b>：同じマップにいる人が見えて、一緒に敵を倒せます（倒した人それぞれに報酬）。</li></ul>`;
  }

  panel.addEventListener('click', (ev) => {
    const b = ev.target.closest('button'); if (!b) return;
    const d = b.dataset;
    const s = G.save;
    let err = null;
    if (d.use) { s.cur = Number(d.use); refreshPlayerChar(); ui.buildSkillbar(); ui.updateHUD(); writeSave(); ui.toast(`${G.player.ch.short} に切り替えた`); }
    else if (d.unlock) { err = tryUnlock(CHARACTERS.find((c) => c.id === Number(d.unlock))); if (!err) ui.banner('キャラ解放！', CHARACTERS.find((c) => c.id === Number(d.unlock)).name, '#ff9cc8'); }
    else if (d.awaken) { err = tryAwaken(CHARACTERS.find((c) => c.id === Number(d.awaken))); if (!err) { ui.toast('覚醒した！'); ui.updateHUD(); } }
    else if (d.craft) { err = tryCraft(RECIPES[Number(d.craft)]); if (!err) ui.toast(`${ITEMS[RECIPES[Number(d.craft)].out].name}をつくった`); }
    else if (d.buy) { const it = SHOP[Number(d.buy)]; if (s.silver < it.price) err = 'シルバーが足りません'; else { s.silver -= it.price; addItem(it.item, 1); } }
    else if (d.sell || d.sell1) {
      const k = d.sell || d.sell1; const n = d.sell ? s.bag[k] : 1;
      const v = Math.round(ITEMS[k].price * (1 + G.player.st.sellBonus)) * n;
      addItem(k, -n); s.silver += v; ui.toast(`${v}シルバーで売った`);
    } else if (d.dep) {
      const keys = d.dep === 'all' ? Object.keys(s.bag).filter((k) => !k.startsWith('potion')) : [d.dep];
      for (const k of keys) { const n = s.bag[k] || 0; if (n) { addItem(k, -n, 'bag'); addItem(k, n, 'bank'); } }
    } else if (d.wd) {
      const keys = d.wd === 'all' ? Object.keys(s.bank) : [d.wd];
      for (const k of keys) { const n = s.bank[k] || 0; if (n) { addItem(k, -n, 'bank'); addItem(k, n, 'bag'); } }
    } else if (d.gate) { ui.closePanel(); ui.warp(d.gate, { via: 'gate', from: G.world.id }); return; }
    else if ('online' in d) { s.settings.online = !s.settings.online; api.setOnline(s.settings.online); }
    else if ('keys' in d) { s.settings.keys = s.settings.keys === 'wasd' ? 'albion' : 'wasd'; ui.buildSkillbar(); }
    else if ('quality' in d) { s.settings.quality = s.settings.quality >= 1 ? 0.5 : 1; api.applyQuality(); }
    else if ('reset' in d) { if (confirm('セーブデータを消して最初からにしますか？')) { resetSave(); location.reload(); } return; }
    if (err) ui.toast(err);
    writeSave();
    rerender();
  });
  panel.addEventListener('change', (ev) => {
    if (ev.target.id === 'set-name') { const v = ev.target.value.trim().slice(0, 12); if (v) { G.save.name = v; writeSave(); } }
  });

  // ---------------- メニューボタン ----------------
  for (const b of document.querySelectorAll('#menu button')) {
    b.onclick = () => ui.togglePanel(b.dataset.p === 'chara' ? 'charaView' : b.dataset.p);
  }

  return ui;
}

// ---------------------------------------------------------------------
//  タイトル画面
// ---------------------------------------------------------------------
export function showTitle(save, onStart) {
  const t = $('#title');
  t.classList.add('show');
  const list = $('#starter');
  let pick = save ? save.cur : CHARACTERS[0].id;
  if (save) {
    $('#title-name').value = save.name;
    $('#title-sub').textContent = `おかえりなさい！ つづきから（${MAPS[save.map]?.name || ''}）`;
    list.innerHTML = '';
    $('#starter-label').style.display = 'none';
  } else {
    $('#title-sub').textContent = 'はじめのキャラを1人えらんでね（他のキャラはあとで解放できます）';
    list.innerHTML = CHARACTERS.map((ch) => `<button class="starter ${ch.id === pick ? 'on' : ''}" data-id="${ch.id}">
      <img src="${esc(G.charTex.get(ch.id)?.url || '')}" alt=""><span class="rank r${esc(ch.rank)}">${esc(ch.rank)}</span>
      <b>${esc(ch.short)}</b><small>${(ch.elements || []).join('・')} ／ ${esc(ch.country)}</small></button>`).join('');
    list.onclick = (ev) => {
      const b = ev.target.closest('.starter'); if (!b) return;
      pick = Number(b.dataset.id);
      for (const x of list.children) x.classList.toggle('on', x === b);
    };
  }
  $('#title-online').checked = save ? save.settings.online : true;
  $('#title-start').onclick = () => {
    const name = ($('#title-name').value || '').trim().slice(0, 12) || 'たびびと';
    t.classList.remove('show');
    onStart({ name, starter: pick, online: $('#title-online').checked });
  };
}
