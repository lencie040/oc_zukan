// 見た目の演出（魔法陣・光の柱・斬撃・衝撃波・けむり・きらきら・予兆の範囲）
// 色は少し明るめ（1より大きい値）にしておくと、画質「きれい」で光がにじむ
import * as THREE from '../lib/three.module.min.js';
import { canvasTexture, glowTexture, starTexture, rand, mulberry32 } from './util.js';

let G = null;
export function bindFx(g) { G = g; }

const PLANE = new THREE.PlaneGeometry(1, 1);
PLANE.userData.shared = true;
export const hdr = (c, mul = 1.5) => new THREE.Color(c).multiplyScalar(mul);
const ease = {
  outBack: (k) => { const c = 1.7; return 1 + (c + 1) * Math.pow(k - 1, 3) + c * Math.pow(k - 1, 2); },
  out: (k) => 1 - Math.pow(1 - k, 3),
};

// ---------------------------------------------------------------------
//  演出の登録・更新・片付け
// ---------------------------------------------------------------------
export function addEffect(obj, life, update) {
  G.scene.add(obj);
  G.effects.push({ obj, life, max: life, update });
  return obj;
}
export function disposeObj(o) {
  o.traverse((c) => {
    if (c.geometry && !c.geometry.userData.shared) c.geometry.dispose();
    if (c.material && !c.material.userData?.shared) c.material.dispose();
  });
}
export function updateEffects(dt) {
  for (let i = G.effects.length - 1; i >= 0; i--) {
    const f = G.effects[i];
    f.life -= dt;
    if (f.update) f.update(f, dt, Math.min(1, 1 - f.life / f.max));
    if (f.life <= 0) { G.scene.remove(f.obj); disposeObj(f.obj); G.effects.splice(i, 1); }
  }
}

// ---------------------------------------------------------------------
//  絵（その場で描いてキャッシュ）
// ---------------------------------------------------------------------
function circleTex() {
  return canvasTexture('fx:magic', 512, 512, (c) => {
    c.translate(256, 256);
    c.strokeStyle = '#fff'; c.fillStyle = '#fff';
    const ring = (r, w, a = 1) => { c.globalAlpha = a; c.lineWidth = w; c.beginPath(); c.arc(0, 0, r, 0, Math.PI * 2); c.stroke(); };
    ring(240, 10); ring(222, 3, 0.8); ring(150, 6); ring(132, 2, 0.7);
    // 星形（六芒星）
    c.globalAlpha = 0.95; c.lineWidth = 5;
    for (const off of [0, Math.PI / 3]) {
      c.beginPath();
      for (let i = 0; i <= 3; i++) { const a = off + i * (Math.PI * 2 / 3) - Math.PI / 2; c.lineTo(Math.cos(a) * 150, Math.sin(a) * 150); }
      c.stroke();
    }
    // 文字っぽい小さな印
    const r = mulberry32(3);
    c.lineWidth = 3;
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * Math.PI * 2;
      c.save(); c.rotate(a); c.translate(0, -186);
      c.globalAlpha = 0.85;
      const k = Math.floor(r() * 4);
      c.beginPath();
      if (k === 0) { c.arc(0, 0, 7, 0, Math.PI * 2); }
      else if (k === 1) { c.moveTo(-8, 8); c.lineTo(0, -9); c.lineTo(8, 8); }
      else if (k === 2) { c.moveTo(-8, 0); c.lineTo(8, 0); c.moveTo(0, -9); c.lineTo(0, 9); }
      else { c.moveTo(-7, -7); c.lineTo(7, 7); c.moveTo(7, -7); c.lineTo(-7, 7); }
      c.stroke(); c.restore();
    }
    c.globalAlpha = 1;
    for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; c.beginPath(); c.arc(Math.cos(a) * 240, Math.sin(a) * 240, 9, 0, Math.PI * 2); c.fill(); }
  });
}
function slashTex() {
  return canvasTexture('fx:slash', 256, 256, (c) => {
    c.translate(128, 128);
    for (let i = 0; i < 14; i++) {
      const k = i / 13;
      c.globalAlpha = 0.08 + 0.07 * (1 - Math.abs(k - 0.5) * 2);
      c.fillStyle = '#fff';
      c.beginPath();
      c.arc(0, 0, 118 - i * 2, -Math.PI * 0.42, Math.PI * 0.42);
      c.arc(-26 + i * 1.6, 0, 96 - i * 1.5, Math.PI * 0.4, -Math.PI * 0.4, true);
      c.closePath(); c.fill();
    }
    c.globalAlpha = 1; c.strokeStyle = '#fff'; c.lineWidth = 6; c.lineCap = 'round';
    c.beginPath(); c.arc(0, 0, 112, -Math.PI * 0.36, Math.PI * 0.36); c.stroke();
  });
}
function pillarTex() {
  return canvasTexture('fx:pillar', 64, 256, (c, w, h) => {
    const g = c.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.55, 'rgba(255,255,255,0.45)'); g.addColorStop(1, 'rgba(255,255,255,1)');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    const s = c.createLinearGradient(0, 0, w, 0);
    s.addColorStop(0, 'rgba(0,0,0,0.55)'); s.addColorStop(0.5, 'rgba(0,0,0,0)'); s.addColorStop(1, 'rgba(0,0,0,0.55)');
    c.globalCompositeOperation = 'destination-out'; c.fillStyle = s; c.fillRect(0, 0, w, h);
  });
}
function shockTex() {
  return canvasTexture('fx:shock', 256, 256, (c) => {
    const g = c.createRadialGradient(128, 128, 60, 128, 128, 126);
    g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.7, 'rgba(255,255,255,0.35)'); g.addColorStop(0.9, 'rgba(255,255,255,1)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g; c.fillRect(0, 0, 256, 256);
  });
}
function smokeTex() {
  return canvasTexture('fx:smoke', 128, 128, (c) => {
    const r = mulberry32(12);
    for (let i = 0; i < 9; i++) {
      const x = 64 + (r() - 0.5) * 40, y = 64 + (r() - 0.5) * 40, rr = 22 + r() * 22;
      const g = c.createRadialGradient(x, y, 0, x, y, rr);
      g.addColorStop(0, 'rgba(255,255,255,0.55)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = g; c.beginPath(); c.arc(x, y, rr, 0, Math.PI * 2); c.fill();
    }
  });
}
function discTex() {
  return canvasTexture('fx:disc', 128, 128, (c) => {
    const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,0.9)'); g.addColorStop(0.5, 'rgba(255,255,255,0.35)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g; c.fillRect(0, 0, 128, 128);
  });
}

const flat = (mat) => { const m = new THREE.Mesh(PLANE, mat); m.rotation.x = -Math.PI / 2; m.renderOrder = -1; return m; };
const addMat = (map, color, extra = {}) => new THREE.MeshBasicMaterial({ map, color, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, ...extra });
const spriteMat = (map, color, add = true) => new THREE.SpriteMaterial({ map, color, transparent: true, depthWrite: false, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending });

// ---------------------------------------------------------------------
//  演出いろいろ
// ---------------------------------------------------------------------
// 足元の魔法陣（スキル発動）
export function magicCircle(x, y, z, color, r = 2.2, life = 0.85) {
  const m = flat(addMat(circleTex(), hdr(color, 1.5)));
  m.position.set(x, y + 0.1, z);
  const spin = rand(0, 6);
  addEffect(m, life, (f, dt, k) => {
    const s = r * 2 * (k < 0.18 ? ease.outBack(k / 0.18) : 1 + (k - 0.18) * 0.12);
    m.scale.set(s, s, 1);
    m.rotation.z = spin + k * 2.4;
    m.material.opacity = k < 0.65 ? 1 : Math.max(0, 1 - (k - 0.65) / 0.35);
  });
  return m;
}

// 光の柱（レベルアップ・復活）
export function lightPillar(x, y, z, color, h = 14, life = 1.6) {
  const g = new THREE.Group(); g.position.set(x, y, z);
  const geo = new THREE.CylinderGeometry(1, 1, h, 32, 1, true); geo.translate(0, h / 2, 0);
  const core = new THREE.Mesh(geo, addMat(pillarTex(), hdr(color, 1.8), { depthTest: true }));
  const outer = new THREE.Mesh(geo.clone(), addMat(pillarTex(), hdr(color, 0.9), { depthTest: true }));
  g.add(core, outer);
  const ring = flat(addMat(shockTex(), hdr(color, 1.8))); ring.position.y = 0.12; g.add(ring);
  const stars = [];
  for (let i = 0; i < 22; i++) {
    const s = new THREE.Sprite(spriteMat(starTexture(), hdr(i % 2 ? color : '#ffffff', 1.6)));
    s.scale.setScalar(rand(0.3, 0.7)); g.add(s);
    stars.push({ s, a: rand(0, 6.28), r: rand(0.3, 1.8), v: rand(3, 8), d: rand(0, 0.4) });
  }
  addEffect(g, life, (f, dt, k) => {
    const open = k < 0.15 ? ease.out(k / 0.15) : 1, close = k > 0.6 ? 1 - (k - 0.6) / 0.4 : 1;
    core.scale.set(0.9 * open * close + 0.05, 1, 0.9 * open * close + 0.05);
    outer.scale.set(1.9 * open, 1 + k * 0.2, 1.9 * open);
    core.material.opacity = close; outer.material.opacity = close * 0.6;
    ring.scale.setScalar(2 + k * 9); ring.material.opacity = Math.max(0, 1 - k * 1.6);
    for (const p of stars) {
      const kk = Math.max(0, k - p.d);
      p.s.position.set(Math.cos(p.a + kk * 3) * p.r, kk * p.v * 2.4, Math.sin(p.a + kk * 3) * p.r);
      p.s.material.opacity = kk > 0 ? Math.max(0, 1 - kk * 1.3) : 0;
    }
  });
}

// 地面を走る衝撃波
export function shockwave(x, y, z, r, color, life = 0.45) {
  const m = flat(addMat(shockTex(), hdr(color, 1.6)));
  m.position.set(x, y + 0.14, z);
  addEffect(m, life, (f, dt, k) => { const s = r * 2 * (0.25 + ease.out(k) * 0.9); m.scale.set(s, s, 1); m.material.opacity = 1 - k; });
}

// ぱっと光る円（範囲攻撃の中心）
export function flashDisc(x, y, z, r, color, life = 0.3) {
  const m = flat(addMat(discTex(), hdr(color, 1.4)));
  m.position.set(x, y + 0.13, z);
  addEffect(m, life, (f, dt, k) => { const s = r * 2 * (0.6 + k * 0.5); m.scale.set(s, s, 1); m.material.opacity = (1 - k) * 0.9; });
}

// きらきらが飛び散る
export function sparkleBurst(x, y, z, color, n = 10, speed = 5, life = 0.6, size = 0.55) {
  const g = new THREE.Group(); g.position.set(x, y, z);
  const parts = [];
  for (let i = 0; i < n; i++) {
    const s = new THREE.Sprite(spriteMat(starTexture(), hdr(i % 3 ? color : '#ffffff', 1.6)));
    s.scale.setScalar(size * rand(0.6, 1.2)); g.add(s);
    const a = rand(0, 6.28), up = rand(0.2, 1);
    parts.push({ s, vx: Math.cos(a) * speed * rand(0.4, 1), vy: speed * up, vz: Math.sin(a) * speed * rand(0.4, 1), r: rand(-6, 6) });
  }
  addEffect(g, life, (f, dt, k) => {
    for (const q of parts) {
      q.vy -= 14 * dt;
      q.s.position.x += q.vx * dt; q.s.position.y += q.vy * dt; q.s.position.z += q.vz * dt;
      q.vx *= 0.94; q.vz *= 0.94;
      q.s.material.rotation += q.r * dt;
      q.s.material.opacity = 1 - k * k;
    }
  });
}

// けむり（敵が消えるとき・着地・足音）
export function poof(x, y, z, color = '#ffffff', n = 7, size = 1.6, life = 0.7) {
  const g = new THREE.Group(); g.position.set(x, y, z);
  const parts = [];
  for (let i = 0; i < n; i++) {
    const s = new THREE.Sprite(spriteMat(smokeTex(), color, false));
    g.add(s);
    const a = (i / n) * 6.28 + rand(-0.3, 0.3);
    parts.push({ s, vx: Math.cos(a) * rand(1, 2.4), vy: rand(0.6, 2), vz: Math.sin(a) * rand(1, 2.4), sz: size * rand(0.7, 1.2), r: rand(-2, 2) });
  }
  addEffect(g, life, (f, dt, k) => {
    for (const q of parts) {
      q.s.position.x += q.vx * dt; q.s.position.y += q.vy * dt; q.s.position.z += q.vz * dt;
      q.vx *= 0.9; q.vz *= 0.9; q.vy *= 0.92;
      q.s.scale.setScalar(q.sz * (0.5 + ease.out(k) * 0.8));
      q.s.material.rotation += q.r * dt;
      q.s.material.opacity = (1 - k) * 0.85;
    }
  });
}
export function dust(x, y, z, color = '#ffffff') { poof(x, y + 0.15, z, color, 3, 0.7, 0.45); }

// 近接攻撃の斬撃（三日月）
export function slash(x, y, z, dx, dz, r, color, life = 0.26) {
  const g = new THREE.Group(); g.position.set(x, y + 1.0, z); g.rotation.y = -Math.atan2(dz, dx);
  const m = flat(addMat(slashTex(), hdr(color, 1.7)));
  m.renderOrder = 2;
  g.add(m);
  const flip = Math.random() < 0.5 ? 1 : -1;
  addEffect(g, life, (f, dt, k) => {
    const s = r * 1.5 * (0.7 + ease.out(k) * 0.45);
    m.scale.set(s, s * flip, 1);
    m.position.x = r * 0.35;
    m.rotation.z = flip * (-0.7 + ease.out(k) * 1.4);
    m.material.opacity = k < 0.5 ? 1 : 1 - (k - 0.5) * 2;
  });
}

// ---------------------------------------------------------------------
//  予兆（敵の攻撃範囲）：ふちが光って、中が時間とともに満ちていく
// ---------------------------------------------------------------------
// 氷の結晶、雷、月光のヒットマーク。発光だけだと明るい地面では見えにくいため輪郭も描く。
export function impact(x,y,z,el,weak) {
  if (G.save?.settings.reduceMotion || G.save?.settings.gfx === 'low') return;
  const key = el === '氷' ? 'ice' : el === '電' ? 'volt' : 'moon';
  const map = canvasTexture('impact:'+key,256,256,(c)=>{
    c.translate(128,128);
    const count = key==='ice' ? 6 : 4;
    const colors = {ice:['#3c64b2','#8ce5ff'],volt:['#ac6019','#ffda38'],moon:['#542594','#dc90fd']}[key];
    c.lineJoin='round';
    for(let i=0;i<count;i++){
      c.rotate(2*Math.PI/count);
      const len= i%2 && count===4 ? 77:113;
      const shard = new Path2D(key==='volt' ? 'M-2 -12L-19 -66H-6L-14 -112L15 -48H5L8 -12Z':
        'M0 -12L-10 -53L0 -'+len+'L10 -53Z');
      c.strokeStyle=colors[0]; c.lineWidth=5; c.stroke(shard);
      c.fillStyle=colors[1]; c.fill(shard);
      c.fillStyle='#fff'; c.fill(new Path2D('M0 -15L-5 -49L0 -72L4 -50Z'));
      c.fillStyle='#ffe999'; c.fill(new Path2D('M38 -20L30 -41L49 -51L46 -29Z'));
    }
  });
  const obj=new THREE.Sprite(spriteMat(map,'#fff',false));
  obj.position.set(x,y,z);
  obj.material.depthTest=false; obj.renderOrder=4;
  const initial=rand(-.6,.6);
  addEffect(obj,weak ? .31 : .23,(_,dt,k)=>{
    obj.material.rotation=initial+.28*k;
    obj.scale.setScalar((weak?3.5:2.5)*(.26+.74*ease.out(k)));
    obj.material.opacity=Math.min(1,(1-k)*1.7);
  });
}


export function telegraphMaterial(kind, size) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide,
    uniforms: {
      uProg: { value: 0 }, uTime: { value: 0 }, uRect: { value: kind === 'rect' ? 1 : 0 },
      uSize: { value: new THREE.Vector2(size[0], size[1]) }, uColor: { value: new THREE.Color('#ff3d64') },
    },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      uniform float uProg; uniform float uTime; uniform float uRect; uniform vec2 uSize; uniform vec3 uColor; varying vec2 vUv;
      void main(){
        float d, edgeDist;
        if (uRect > 0.5) {
          d = vUv.x;
          float ex = min(vUv.x, 1.0 - vUv.x) * uSize.x, ey = min(vUv.y, 1.0 - vUv.y) * uSize.y;
          edgeDist = min(ex, ey);
        } else {
          d = length(vUv - 0.5) * 2.0;
          if (d > 1.0) discard;
          edgeDist = (1.0 - d) * uSize.x;
        }
        float edge = 1.0 - smoothstep(0.04, 0.22, edgeDist);
        float fill = step(d, uProg);
        float front = (1.0 - smoothstep(0.006, 0.026, abs(d - uProg))) * step(0.02, uProg);
        float pulse = 0.5 + 0.5 * sin(uTime * 12.0);
        float stripes = 0.5 + 0.5 * sin((vUv.x + vUv.y) * 60.0 - uTime * 6.0);
        float a = 0.10 + 0.05 * pulse + stripes * 0.05 + fill * (0.22 + 0.18 * uProg) + edge * (0.7 + 0.3 * pulse) + front * 0.6;
        vec3 col = mix(uColor, vec3(1.,.34,.14), uProg*.55);
        col = mix(col, vec3(1.,.89,.58), front*.87 + edge*.4);
        gl_FragColor = vec4(col, clamp(a, 0.0, 1.0));
      }`,
  });
}

export { glowTexture };
