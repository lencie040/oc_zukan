// 空の宝箱と流れ星。自分だけに見えるごほうびなので、通信はしない。
import * as THREE from '../lib/three.module.min.js';
import { ITEMS } from './data.js';
import { G, addItem, gainResource, gainExp, writeSave, floater, record } from './game.js';
import { sparkleBurst, lightPillar, shockwave, disposeObj } from './fx.js';
import { logOf, dayKey } from './journal.js';
import { chestSpots, chestLoot, shower } from './wonders.js';
import { materialId, rollRank } from './ranks.js';
import { glowTexture, starTexture, blobTexture, canvasTexture, rand } from './util.js';
import { toon } from './world.js';
import { audio } from './audio.js';

const still = () => !!G.save?.settings.reduceMotion;
let chests = [], stars = [], nextStar = 0, wasOn = null, checkT = 0, chestDay = '';

// ---------------------------------------------------------------------
//  宝箱
// ---------------------------------------------------------------------
function chestMesh(grand) {
  const g = new THREE.Group();
  const wood = toon(grand ? '#6a57b8' : '#b06a4a'), dark = toon(grand ? '#4b3b94' : '#8a4b3b'), gold = toon('#ffce5c', { emissive: '#7a4a10', emissiveIntensity: 0.5 });
  const box = (w, h, d, x, y, z, m, parent = g) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; parent.add(o); return o; };
  box(1.7, 0.8, 1.1, 0, 0.42, 0, wood);
  box(1.76, 0.14, 1.16, 0, 0.09, 0, dark);
  for (const x of [-0.62, 0.62]) box(0.2, 0.84, 1.18, x, 0.43, 0, gold);
  // ふたは奥のちょうつがいで開く
  const lid = new THREE.Group(); lid.position.set(0, 0.84, -0.55); g.add(lid);
  const top = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 1.7, 18, 1, false, 0, Math.PI), wood);
  top.rotation.set(0, 0, Math.PI / 2); top.position.set(0, 0, 0.55); top.scale.set(0.85, 1, 1); top.castShadow = true; lid.add(top);
  for (const x of [-0.62, 0.62]) { const b = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.58, 0.2, 18, 1, false, 0, Math.PI), gold); b.rotation.z = Math.PI / 2; b.position.set(x, 0, 0.55); b.scale.set(0.87, 1, 1); lid.add(b); }
  box(1.72, 0.1, 1.12, 0, 0, 0.55, gold, lid);
  box(0.34, 0.4, 0.14, 0, -0.06, 1.14, gold, lid);
  const inside = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.92), new THREE.MeshBasicMaterial({ color: '#fff0b0' }));
  inside.rotation.x = -Math.PI / 2; inside.position.y = 0.83; inside.visible = false; g.add(inside);
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: grand ? '#c8b0ff' : '#ffdc8a', transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false }));
  glow.position.y = 0.8; glow.scale.setScalar(3.6); g.add(glow);
  const twinkle = new THREE.Sprite(new THREE.SpriteMaterial({ map: starTexture(), color: '#fff3c0', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  twinkle.position.y = 2; g.add(twinkle);
  return { g, lid, inside, glow, twinkle };
}

export function placeTreasure() {
  clearTreasure();
  const w = G.world, day = dayKey();
  chestDay = day;
  const opened = logOf(G.save).day === day ? logOf(G.save).chests[w.id] || [] : [];
  const open = (x, z) => w.walkable(x, z) && !w.obstacles.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + 1.9)
    && !w.spawnList.some((s) => s.boss && Math.hypot(s.x - x, s.z - z) < 14) && !(w.def.water && z < 4);
  chests = chestSpots(w.id, day, open).map((s, i) => {
    if (opened.includes(i)) return null;
    const m = chestMesh(w.def.zone === 'red' || w.def.dungeon);
    m.g.position.set(s.x, w.heightAt(s.x, s.z) - 0.04, s.z);
    m.g.rotation.y = Math.atan2(-s.x, -s.z) * 0.35;
    w.group.add(m.g);
    return { kind: 'chest', id: i, x: s.x, z: s.z, r: 1.7, label: '空の宝箱', m, openT: 0 };
  }).filter(Boolean);
}
export function clearTreasure() {
  for (const s of stars) { G.scene.remove(s.g); disposeObj(s.g); }
  chests = []; stars = []; nextStar = 0;
}
export const chestList = () => chests.filter((c) => !c.openT);

export function openChest(it) {
  const c = chests.find((o) => o === it || (o.kind === it?.kind && o.id === it?.id && o.x === it?.x));
  if (!c || c.openT || !G.player || G.player.dead) return;
  const log = logOf(G.save);
  if (log.day !== chestDay || dayKey() !== chestDay) { G.ui.refreshDay?.(); placeTreasure(); return; }
  c.openT = 0.001;
  (log.chests[G.world.id] ??= []).push(c.id);
  const loot = chestLoot(G.world.id), y = G.world.heightAt(c.x, c.z);
  G.save.silver += loot.silver;
  const got = [];
  for (const [id, n] of Object.entries(loot.items)) {
    if (ITEMS[id].base) gainResource(id, n); else addItem(id, n);
    got.push(`${ITEMS[id].name}×${n}`);
  }
  audio.sfx('unlock');
  G.shake(0.12);
  lightPillar(c.x, y, c.z, '#8a6a34', 6, 0.9);
  sparkleBurst(c.x, y + 1, c.z, '#ffe08a', 26, 5, 1);
  Object.keys(loot.items).forEach((id, i) => setTimeout(() => {
    floater(c.x, y + 1.9 + i * 0.75, c.z, `+${loot.items[id]}`, '#ffffff', true, 'loot', ITEMS[id].icon);
    G.ui.fly?.(c.x, y + 1.2, c.z, ITEMS[id].icon, 'bag');
  }, 260 + i * 160));
  G.ui.fly?.(c.x, y + 1, c.z, 'silver', 'silver');
  G.ui.log(`空の宝箱をあけた！　+${loot.silver}シルバー ${got.join(' ')}`, '#ffd98a', 'chest');
  record('chest');
  writeSave();
}

// ---------------------------------------------------------------------
//  流れ星：プレイヤーの近くに落ちて、しばらく光っている
// ---------------------------------------------------------------------
// 角のまるい星。地面の色にまぎれないよう、ふちどりをつける
const starBody = (color) => canvasTexture('fallen:' + color, 128, 128, (g) => {
  g.translate(64, 66); g.beginPath();
  for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, d = i % 2 ? 25 : 48; g[i ? 'lineTo' : 'moveTo'](Math.cos(a) * d, Math.sin(a) * d); }
  g.closePath(); g.lineJoin = 'round';
  g.lineWidth = 22; g.strokeStyle = '#ffffff'; g.stroke();
  g.lineWidth = 11; g.strokeStyle = '#7a5bd0'; g.stroke();
  const f = g.createLinearGradient(0, -48, 0, 48); f.addColorStop(0, '#fffbe6'); f.addColorStop(1, color);
  g.fillStyle = f; g.fill();
  g.fillStyle = '#ffffffcc'; g.beginPath(); g.ellipse(-12, -8, 6, 11, 0.5, 0, 7); g.fill();
});
function dropStar() {
  const p = G.player, w = G.world;
  for (let i = 0; i < 20; i++) {
    const a = rand(0, 6.28), d = rand(4, 9), x = p.x + Math.cos(a) * d * 1.25, z = p.z + Math.sin(a) * d * 0.85;
    if (!w.walkable(x, z) || w.obstacles.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + 0.9)) continue;
    const g = new THREE.Group();
    const color = ['#ffc93f', '#6fd0ff', '#ff94dc'][Math.floor(rand(0, 3))];
    const core = new THREE.Sprite(new THREE.SpriteMaterial({ map: starBody(color), transparent: true, depthWrite: false }));
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false }));
    core.scale.setScalar(1.15); core.renderOrder = 1; halo.scale.setScalar(3.2);
    // 尾は落ちてくる向きに細くのびる
    const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.26, 7, 8, 1, true).translate(0, 3.5, 0), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    tail.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(-9, 17, -7).normalize());
    const mark = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: blobTexture(), color, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false }));
    mark.rotation.x = -Math.PI / 2; mark.visible = false; mark.scale.setScalar(2.4);
    g.add(core, halo, tail, mark); G.scene.add(g);
    stars.push({ g, core, halo, tail, mark, x, z, y: w.heightAt(x, z), t: 0, color, landed: false });
    return;
  }
}
const FALL = 0.85, STAY = 16;
function updateStars(dt) {
  const p = G.player;
  for (let i = stars.length - 1; i >= 0; i--) {
    const s = stars[i];
    s.t += dt;
    const k = Math.max(0, 1 - s.t / FALL);
    if (still() && k > 0) { s.g.visible = false; continue; }
    s.g.visible = true;
    s.g.position.set(s.x - 9 * k, s.y + 17 * k, s.z - 7 * k);
    if (k <= 0 && !s.landed) {
      s.landed = true; s.tail.visible = false; s.mark.visible = true; s.mark.position.y = 0.1;
      sparkleBurst(s.x, s.y + 0.5, s.z, s.color, 14, 4, 0.7);
      shockwave(s.x, s.y + 0.1, s.z, 2.2, s.color, 0.5);
      audio.sfx('ready');
    }
    if (!s.landed) continue;
    const age = s.t - FALL, bob = still() ? 0 : Math.sin(G.t * 3 + s.x) * 0.12;
    s.core.position.y = s.halo.position.y = 0.85 + bob;
    s.core.material.rotation = still() ? 0 : Math.sin(G.t * 2 + s.z) * 0.22;
    s.g.visible = age < STAY - 3 || Math.sin(age * 14) > -0.3; // 消える前に点滅
    const take = !p.dead && Math.hypot(p.x - s.x, p.z - s.z) < 1.5;
    if (take) {
      const zone = G.world.def.zone, id = materialId('starshard', rollRank(zone === 'safe' ? 'blue' : zone)), exp = 6 + p.cs.lv * 3;
      gainResource(id, 1); gainExp(exp);
      floater(s.x, s.y + 1.8, s.z, `${ITEMS[id].rank} +1`, '#ffffff', true, 'loot', 'starshard');
      sparkleBurst(s.x, s.y + 0.9, s.z, s.color, 18, 4.5, 0.8);
      G.ui.fly?.(s.x, s.y + 1, s.z, 'starshard', 'bag');
      audio.sfx('grant');
      record('star');
    }
    if (take || age > STAY) { G.scene.remove(s.g); disposeObj(s.g); stars.splice(i, 1); }
  }
}

export function updateTreasure(dt) {
  for (const c of chests) {
    const m = c.m, tw = 0.5 + 0.5 * Math.sin(G.t * 2.4 + c.x);
    if (!c.openT) {
      m.twinkle.material.opacity = 0.35 + 0.65 * tw; m.twinkle.scale.setScalar(0.5 + 0.5 * tw);
      m.twinkle.material.rotation = still() ? 0 : G.t * 0.6;
      m.glow.material.opacity = 0.34 + 0.2 * tw;
      continue;
    }
    c.openT += dt;
    const k = Math.min(1, c.openT / 0.35);
    m.lid.rotation.x = -1.85 * (1 - (1 - k) ** 3); m.inside.visible = true; m.twinkle.visible = false;
    const out = Math.max(0, Math.min(1, (c.openT - 2.6) / 0.5));
    m.g.scale.setScalar(Math.max(0.001, 1 - out)); m.glow.material.opacity = 0.6 * (1 - out);
    if (out >= 1) m.g.visible = false;
  }
  if (G.world.def.dungeon) { updateStars(dt); return; }
  // 星降りの刻の始まりと終わり
  if ((checkT -= dt) <= 0) {
    checkT = 1;
    const s = shower();
    if (s.on !== wasOn) {
      if (s.on) { G.ui.banner('星降りの刻', '3分間、流れ星が近くに落ちてきます', '#8f7dff'); G.ui.log('星降りの刻がはじまった！ 落ちた流れ星にさわると、星のかけらが手に入ります。', '#ffe894', 'comet'); audio.sfx('field'); }
      else if (wasOn) G.ui.log('星降りの刻がおわった。次は20分ごとにやってきます。', '#c9b6ff', 'comet');
      wasOn = s.on;
    }
  }
  if (wasOn && !G.warping && !G.player.dead && (nextStar -= dt) <= 0) { nextStar = rand(4.5, 7.5); if (stars.length < 6) dropStar(); }
  updateStars(dt);
}
// 島を移ったあとも、星降りの最中なら知らせをもう一度出さない
export const starList = () => stars.filter((s) => s.landed);

