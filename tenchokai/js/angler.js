import { G, gainResource, writeSave, record } from './game.js';
import { MAPS } from './data.js';
import { atPier } from './shore.js';
import { rankText } from './ranks.js';
import { lifeOf } from './life.js';
import { waters, fish, hookFish, recordCatch, startReel, holdReel, lineColor, advanceReel, maxDistance } from './fishing.js';
import { audio } from './audio.js';
import { icon } from './icons.js';

const colors = { white:'#ffffff', yellow:'#ffe229', red:'#ff354c' };
const signals = { white:'白 ・ 巻けます', yellow:'黄 ・ 張り注意', red:'赤 ・ 手を離して！' };
const panel = document.querySelector('#panel');

export function createAngler(refresh, announce, records) {
  let cast = null, near = false, pointer = null;
  const valid = () => !G.warping && !G.player.dead && atPier(G.world,G.player);
  const cancel = () => { cast = null; pointer = null; };

  function html(life) {
    near = valid();
    if (!near) {
      cancel();
      return '<p class="hint">釣り場の中央から北の桟橋へ。看板をタップするか、近くでFキーを押すと釣りができます。</p>' +
        Object.entries(waters).map(([id,ids]) => {
          const m = MAPS[id];
          return `<div class="row"><div class="big">${icon('fishing')}</div><div class="grow"><b>${m.name}</b>
            <br><small>${m.country} ・ Lv${m.lv.join('〜')} ・ ${ids.length}種<br>
            <span class="zc" style="--c:${{blue:'#286bab',yellow:'#966100',red:'#cb2944'}[m.zone]}">${{blue:'青',yellow:'黄',red:'赤・危険'}[m.zone]}</span>　${rankText(m.zone)}</small></div>
            <button class="btn" data-life="visit:${id}">${G.world.id === id ? '桟橋へ' : '地図で見る'}</button></div>`;
        }).join('');
    }
    const { def, id } = G.world;
    const reel = cast?.reel, bite = cast?.bite;
    const message = !cast ? '竿を出してウキが沈むのを待とう' : reel ? '白で長押し、赤で離そう' :
      bite ? fish[cast.id].rank+'ランク！　今すぐ合わせよう' : 'まだだよ…　ウキに注目';
    return `<div class="cloud-sea ${def.water} ${bite && !reel ? 'bite' : ''}">
      <b>${def.name} ・ 釣り桟橋</b>
      <svg viewBox="0 0 480 206" aria-hidden="true">
        <circle cx="393" cy="42" r="23" fill="#fff4ac"/>
        <path fill="#6ba3bb" d="M0 93L72 57 111 78 156 52 218 87 335 61 409 86 480 53V113H0Z"/>
        <path fill="#3886a6" d="M0 84Q100 65 205 90T480 73V110H0Z"/>
        <path fill="#307fb7" d="M0 93H480V206H0Z"/>
        <path fill="#48b7d7" d="M0 122Q62 99 138 115T282 111T480 113V206H0Z"/>
        <path fill="none" stroke="#ffffff92" stroke-width="3" d="M0 145q42-18 98 0t90 0M318 139q50-20 100 0t90 0M220 103h86m55-3h65"/>
        <path d="M0 153Q35 28 124 55" fill="none" stroke="#583967" stroke-width="8"/>
        <path d="M0 151Q35 26 124 53" fill="none" stroke="#ffc570" stroke-width="4"/>
        ${cast ? `<g class="${reel ? '' : 'float'}">
          <path class="line-shadow" d="M124 55L247 126" stroke="#342958" stroke-width="7"/>
          <path class="fish-line" d="M124 55L247 126" stroke="white" stroke-width="4"/>
          ${reel ? `<g class="hooked"><path d="M0 0Q22-26 51 0L67-14V14L51 0Q22 26 0 0Z" stroke="#245489" stroke-width="3" fill="#b7f4ff"/>
            <circle cx="15" cy="-3" r="3" fill="#30285b"/><path d="M26-8Q32 0 26 8M36-6Q41 0 36 6" fill="none" stroke="#47a6c8" stroke-width="4"/></g>`
            : '<ellipse cx="247" cy="138" rx="33" ry="6" fill="none" stroke="white" stroke-width="2"/><circle cx="247" cy="126" r="11" fill="white" stroke="#443060" stroke-width="3"/><path d="M236 126a11 11 0 0 1 22 0" fill="#ff5574"/>'}
        </g>` : ''}
        ${bite && !reel ? '<text x="266" y="112" font-size="49" fill="#ffdf62" stroke="#553165" stroke-width="2">!</text>' : ''}
      </svg>
      <strong aria-live="polite">${message}</strong></div>
      ${reel ? `<div class="tackle"><b>${fish[cast.id].rank}ランク</b><span id="remaining"></span><span id="strain"></span>
        <div><i></i></div></div>
        <div class="reel"><button class="btn" id="wind" aria-pressed="false">長押しで巻く</button></div>
        <p class="hint">0mまで巻くと成功。離すと魚は遠ざかり、糸は赤→黄→白に戻ります。白で再び長押し。張りが限界になるか${maxDistance}m離れると糸が切れます。</p>` :
        `<div class="reel"><button class="btn" data-life="fish">${cast ? '合わせる' : '釣りを始める'}</button></div>
        <p class="hint">合図から4秒以内に押そう。B・Aランクはさらに長押しでリールを巻きます。</p>`}
      <h4>ここで釣れる魚 ・ ${rankText(def.zone)}</h4>${records(life,id)}`;
  }

  function finish(reason) {
    const id = cast.id;
    cancel();
    if (reason === 'land' && valid()) {
      gainResource(id);
      announce(recordCatch(lifeOf(G.save),id));
      record('fish',id);
      writeSave();
      audio.sfx('unlock');
    } else {
      announce(({ snap:'張りすぎて糸が切れた！', escape:'遠くまで逃げられて糸が切れた！',
        early:'合わせるのが早すぎた！', late:'魚が逃げた！' })[reason] || '桟橋を離れたため釣りを中断しました');
      audio.sfx('error');
    }
    refresh();
  }

  function act() {
    if (!valid() || cast?.reel) return;
    const now = Date.now();
    if (!cast) cast = { at:now + 1600 + Math.random()*2300 };
    else {
      if (!cast.bite) return finish('early');
      if (now >= cast.end) return finish('late');
      cast.reel = startReel(fish[cast.id].rank, now);
      if (!cast.reel) return finish('land');
      audio.sfx('gather');
    }
    refresh();
    if (cast.reel) {
      paint();
      document.querySelector('#wind').focus({preventScroll:true});
    }
  }

  // 巻いている間はボタンを作り直さない。指を外へ滑らせても解放を受け取る。
  function paint() {
    const r = cast.reel, color = lineColor(r);
    const x = 102 + 9.3 * r.distance, y = 137 + 4*Math.sin(r.time/190);
    const wire = 'M124 55Q'+(x+124)/2+' '+(r.held ? 94 : 128)+' '+x+' '+y;
    panel.querySelector('.line-shadow').setAttribute('d',wire);
    const line = panel.querySelector('.fish-line');
    line.setAttribute('d',wire);
    line.setAttribute('stroke',colors[color]);
    panel.querySelector('.hooked').setAttribute('transform',`translate(${x} ${y})`);
    panel.querySelector('#remaining').textContent = 'あと '+r.distance.toFixed(1)+'m';
    panel.querySelector('#strain').textContent = signals[color];
    const bar = panel.querySelector('.tackle i');
    bar.style.width = r.tension+'%';
    bar.style.background = colors[color];
    const button = panel.querySelector('#wind');
    button.setAttribute('aria-pressed',String(r.held));
    const label = r.held ? '巻いています' : color === 'white' ? '長押しで巻く' : '白まで待とう';
    if (button.textContent !== label) button.textContent = label;
  }
  function tick() {
    if (!valid()) {
      if (cast) finish('left');
      else if (near) refresh();
      return;
    }
    if (!near) { refresh(); return; }
    if (!cast) return;
    const now = Date.now();
    if (cast.reel) {
      advanceReel(cast.reel, now);
      if (cast.reel.result) finish(cast.reel.result);
      else paint();
    } else if (!cast.bite && now >= cast.at) {
      cast.id = hookFish(G.world.id, G.world.def.zone);
      cast.bite = true; cast.end = now+4000;
      audio.sfx('alert'); refresh();
    } else if (now >= cast.end) finish('late');
  }
  function press(key) {
    if (pointer !== null || !cast?.reel || !valid()) return;
    if (holdReel(cast.reel,true,Date.now())) pointer = key;
    tick();
  }
  function release(key) {
    if (pointer !== key || !cast?.reel) return;
    pointer = null;
    holdReel(cast.reel,false,Date.now());
    tick();
  }
  panel.addEventListener('pointerdown', e => {
    if (e.target.id !== 'wind' || e.button !== 0) return;
    e.preventDefault();
    e.target.setPointerCapture(e.pointerId);
    press(e.pointerId);
  });
  for (const name of ['pointerup','pointercancel','lostpointercapture']) {
    panel.addEventListener(name, e => release(e.pointerId));
  }
  panel.addEventListener('contextmenu', e => { if (e.target.id === 'wind') e.preventDefault(); });
  panel.addEventListener('keydown', e => {
    if (e.target.id !== 'wind' || ![' ','Enter'].includes(e.key)) return;
    e.preventDefault(); e.stopPropagation();
    if (!e.repeat) press(e.key);
  });
  window.addEventListener('keyup', e => release(e.key));
  window.addEventListener('blur', () => { if (pointer !== null) release(pointer); });
  return { html, act, tick, cancel };
}
