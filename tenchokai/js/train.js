// 夢の列車（ミルキキシェー）の見た目。進みぐあいと当たり判定は dash.js、ここは絵だけ。
import * as THREE from '../lib/three.module.min.js';
import { addEffect, poof, sparkleBurst, shockwave, hdr } from './fx.js';
import { toonLight } from './shade.js';
import { canvasTexture, glowTexture, smooth } from './util.js';

const share = (o) => { o.userData.shared = true; return o; };
const paint = (color, extra) => {
  const m = share(new THREE.MeshToonMaterial({ color, ...extra }));
  m.onBeforeCompile = (sh) => toonLight(sh);
  m.customProgramCacheKey = () => 'train';
  return m;
};

const SIZE = 1.28;
const GAP = 2.75 * SIZE;       // 車両の間隔
const TAIL = GAP * 2 + 2;
let parts = null;       // 形と素材は一度だけ作って使い回す
function build() {
  if (parts) return parts;
  const c = {
    mint: paint('#bfeede'), sky: paint('#8fbcf2'), teal: paint('#2d8ba5'), cream: paint('#fff2d3'),
    pink: paint('#f7a9c6'), gold: paint('#ffd43b', { emissive: '#7a4a00', emissiveIntensity: 0.45 }),
    dark: paint('#4a4378'), glass: share(new THREE.MeshBasicMaterial({ color: '#fff3b8' })),
  };
  const box = (w, h, d) => share(new THREE.BoxGeometry(w, h, d));
  const tube = (a, b, h, n = 18) => share(new THREE.CylinderGeometry(a, b, h, n));
  const star = new THREE.Shape();
  for (let i = 0; i < 10; i++) { const a = Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 0.15 : 0.34; star[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); }
  const starGeo = share(new THREE.ExtrudeGeometry(star, { depth: 0.08, bevelEnabled: false }));
  const wheel = tube(0.3, 0.3, 0.12), hub = tube(0.12, 0.12, 0.15, 10);
  const put = (g, geo, m, x, y, z, rot) => {
    const o = new THREE.Mesh(geo, m);
    o.position.set(x, y, z); if (rot) o.rotation.set(...rot);
    o.castShadow = o.receiveShadow = true; g.add(o); return o;
  };
  const wheels = (g, xs) => {
    for (const x of xs) for (const z of [-0.62, 0.62]) {
      put(g, wheel, c.dark, x, 0.3, z, [Math.PI / 2, 0, 0]);
      put(g, hub, c.gold, x, 0.3, z * 1.03, [Math.PI / 2, 0, 0]);
    }
  };

  const loco = new THREE.Group();
  put(loco, box(2.5, 0.22, 1.24), c.teal, 0, 0.5, 0);
  put(loco, tube(0.52, 0.52, 1.5), c.mint, 0.42, 1.02, 0, [0, 0, Math.PI / 2]);
  for (const x of [0.05, 0.72]) put(loco, tube(0.55, 0.55, 0.12), c.sky, x, 1.02, 0, [0, 0, Math.PI / 2]);
  put(loco, tube(0.5, 0.5, 0.08), c.cream, 1.2, 1.02, 0, [0, 0, Math.PI / 2]);
  put(loco, starGeo, c.gold, 1.23, 1.02, 0, [0, Math.PI / 2, 0]);
  put(loco, tube(0.2, 0.14, 0.42, 14), c.teal, 0.82, 1.65, 0);
  put(loco, tube(0.25, 0.25, 0.1, 14), c.gold, 0.82, 1.87, 0);
  put(loco, box(0.95, 1.05, 1.24), c.mint, -0.78, 1.1, 0);
  put(loco, box(0.5, 0.42, 1.28), c.glass, -0.78, 1.26, 0);
  put(loco, box(1.2, 0.13, 1.5), c.sky, -0.78, 1.66, 0);
  put(loco, tube(0.02, 0.5, 0.36, 4), c.pink, 1.42, 0.42, 0, [0, 0, -Math.PI / 2]);
  wheels(loco, [-0.8, 0, 0.8]);

  const car = (body, trim) => {
    const g = new THREE.Group();
    put(g, box(2.3, 0.2, 1.2), c.teal, 0, 0.5, 0);
    put(g, box(2.2, 0.95, 1.24), body, 0, 1.06, 0);
    for (const x of [-0.7, 0, 0.7]) put(g, box(0.46, 0.4, 1.28), c.glass, x, 1.22, 0);
    put(g, box(2.24, 0.13, 1.29), trim, 0, 0.78, 0);
    put(g, box(2.4, 0.14, 1.4), trim, 0, 1.6, 0);
    put(g, box(2.1, 0.1, 0.9), c.cream, 0, 1.7, 0);
    put(g, box(0.5, 0.1, 0.24), c.dark, 1.35, 0.5, 0);
    wheels(g, [-0.7, 0.7]);
    return g;
  };
  return parts = [loco, car(c.cream, c.pink), car(c.sky, c.cream)];
}

// 線路：地面にそってのびる、星のまくら木の光る帯
const railTexture = () => {
  const t = canvasTexture('fx:rail', 128, 128, (g) => {
    g.fillStyle = '#bff7ff30'; g.fillRect(0, 20, 128, 88);
    g.fillStyle = '#ffeaa0'; for (const x of [16, 80]) { g.beginPath(); g.roundRect(x, 12, 16, 104, 7); g.fill(); }
    g.fillStyle = '#ffffff'; g.fillRect(0, 28, 128, 9); g.fillRect(0, 91, 128, 9);
  });
  t.wrapS = THREE.RepeatWrapping;
  return t;
};
function rails(o) {
  const n = Math.max(2, Math.ceil(o.range + 3)), pos = [], uv = [], idx = [];
  for (let i = 0; i <= n; i++) {
    const s = (i / n) * (o.range + 3) - 0.5, x = o.x + o.dx * s, z = o.z + o.dz * s;
    for (const e of [-1.05, 1.05]) {
      const px = x - o.dz * e, pz = z + o.dx * e;
      pos.push(px, o.heightAt(px, pz) + 0.16, pz); uv.push(s / 2, e < 0 ? 0 : 1);
    }
    if (i < n) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: railTexture(), color: hdr('#ffffff', 1.15), transparent: true, opacity: 0.85, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8, side: THREE.DoubleSide }));
  m.renderOrder = -1; m.frustumCulled = false;
  return { m, show: (s) => geo.setDrawRange(0, Math.max(0, Math.min(n, Math.ceil((s + 3.5) / (o.range + 3) * n))) * 6) };
}

// o: { x, z, dx, dz, range, dur, heightAt, still, rider } rider() は乗っている人の位置（降りたら null）
export function trainFx(o) {
  const root = new THREE.Group(), rail = rails(o), speed = o.range / o.dur, life = o.dur + TAIL / speed + 0.25;
  root.add(rail.m);
  const cars = build().map((m) => { const g = m.clone(); g.rotation.y = -Math.atan2(o.dz, o.dx); root.add(g); return g; });
  const lamp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: hdr('#fff0a8', 1.5), transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false }));
  lamp.position.set(1.5, 1.05, 0); lamp.scale.setScalar(2); cars[0].add(lamp);
  const y0 = o.heightAt(o.x, o.z);
  shockwave(o.x, y0, o.z, 2.6, '#fff3a0');
  poof(o.x, y0 + 0.5, o.z, '#ffffff', o.still ? 4 : 9, 1.5);
  let t = 0, s = 0, puff = 0, gone = false;
  addEffect(root, life, (f, dt) => {
    t += dt;
    const r = t < o.dur ? o.rider?.() : null;
    s = r ? Math.max(s, (r.x - o.x) * o.dx + (r.z - o.z) * o.dz) : Math.max(s + (o.rider ? speed * dt : 0), o.rider ? 0 : speed * t);
    cars.forEach((g, i) => {
      const q = s - i * GAP, k = smooth(-0.6, 1, i ? q : q + 1.6) * (1 - smooth(o.range + 0.4, o.range + 2.4, q));
      g.visible = k > 0.01;
      if (!g.visible) return;
      const x = o.x + o.dx * q, z = o.z + o.dz * q, bob = o.still ? 0 : Math.sin(t * 26 + i * 1.7) * 0.04;
      const h = (d) => o.heightAt(x + o.dx * d, z + o.dz * d);
      const a = h(1), b = h(-1);
      g.position.set(x, Math.max((a + b) / 2, h(0)) + 0.12 + bob, z);
      g.rotation.set(0, -Math.atan2(o.dz, o.dx), Math.atan2(a - b, 2), 'YXZ');
      g.scale.setScalar(k * SIZE);
    });
    rail.show(s);
    rail.m.material.opacity = 0.85 * Math.min(1, f.life / 0.4);
    const front = cars[0];
    if (front.visible && (puff -= dt) <= 0) {
      puff = o.still ? 0.4 : 0.1;
      poof(front.position.x + o.dx * SIZE, front.position.y + 2 * SIZE, front.position.z + o.dz * SIZE, ['#ffffff', '#ffe3f0', '#dff6ff'][Math.floor(t * 10) % 3], 2, 0.95, 0.65);
    }
    if (!gone && s > o.range + 1.5) {
      gone = true;
      sparkleBurst(o.x + o.dx * o.range, front.position.y + 1, o.z + o.dz * o.range, '#fff3a0', o.still ? 6 : 16, 5, 0.6);
    }
  });
}
