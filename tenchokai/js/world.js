// 箱庭マップ（空に浮かぶ島）を作る。端の「橋」だけ外に出られて、渡りきると隣のマップへ。
import * as THREE from '../lib/three.module.min.js';
import { MAPS, THEMES, NODES, ENEMIES } from './data.js';
import {
  mulberry32, makeNoise, smooth, clamp, signTexture, glowTexture, cloudTexture, seaTexture, canvasTexture,
} from './util.js';

const DIRS = { e: 0, s: Math.PI / 2, w: Math.PI, n: -Math.PI / 2 };
const ZONE_COLORS = { safe: '#6aa8ff', blue: '#4fa3ff', yellow: '#f0b429', red: '#ff5d73' };
export const ZONE_LABEL = { safe: '安全な町', blue: '青ゾーン', yellow: '黄ゾーン', red: '赤ゾーン（危険）' };
export { ZONE_COLORS };

let toonGrad = null;
function toonGradient() {
  if (toonGrad) return toonGrad;
  const data = new Uint8Array([120, 120, 120, 255, 200, 200, 200, 255, 255, 255, 255, 255]);
  toonGrad = new THREE.DataTexture(data, 3, 1, THREE.RGBAFormat);
  toonGrad.minFilter = toonGrad.magFilter = THREE.NearestFilter;
  toonGrad.needsUpdate = true;
  return toonGrad;
}
export function toon(color, extra = {}) {
  const { flatShading, ...rest } = extra; // トゥーンは面ごとの法線のジオメトリで角ばった見た目になる
  return new THREE.MeshToonMaterial({ color, gradientMap: toonGradient(), ...rest });
}

// 複数のジオメトリを1つにまとめる（頂点カラー付き）
function merge(parts) {
  const pos = [], nor = [], col = [];
  for (const { geo, color, matrix } of parts) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    if (matrix) g.applyMatrix4(matrix);
    g.computeVertexNormals();
    const c = new THREE.Color(color);
    const p = g.attributes.position.array, n = g.attributes.normal.array;
    for (let i = 0; i < p.length; i++) { pos.push(p[i]); nor.push(n[i]); }
    for (let i = 0; i < p.length / 3; i++) col.push(c.r, c.g, c.b);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return out;
}
const M = (x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, ry = 0) => new THREE.Matrix4().compose(
  new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), new THREE.Vector3(sx, sy, sz));

// ---------------------------------------------------------------------
export function buildWorld(mapId, quality = 1) {
  const def = MAPS[mapId];
  const th = THEMES[def.theme];
  const rng = mulberry32(def.seed);
  const noise = makeNoise(def.seed);
  const R = def.radius;
  const group = new THREE.Group();
  const disposables = [];
  const anims = [];
  const ph = [rng() * 6, rng() * 6, rng() * 6];

  const edgeR = (a) => R * (1 + 0.06 * Math.sin(3 * a + ph[0]) + 0.04 * Math.sin(5 * a + ph[1]) + 0.02 * Math.sin(9 * a + ph[2]));

  // ---- 出口（橋） ----
  const exits = (def.exits || []).map((ex) => {
    const a = DIRS[ex.dir];
    const dx = Math.cos(a), dz = Math.sin(a);
    const er = edgeR(a);
    const target = MAPS[ex.to];
    return {
      to: ex.to, dir: ex.dir, angle: a, dx, dz, px: -dz, pz: dx, width: 7,
      start: er - 6, end: er + 24, warpAt: er + 19, er,
      inner: { x: dx * (er - 9), z: dz * (er - 9) },
      label: target ? target.name : ex.to,
    };
  });

  // 道（中心→出口、中心→ポータル）
  const plaza = def.town ? { x: 0, z: 0 } : { x: 0, z: 0 };
  const segs = [];
  for (const ex of exits) segs.push([plaza.x, plaza.z, ex.dx * (ex.er + 2), ex.dz * (ex.er + 2)]);
  for (const p of def.portals || []) segs.push([plaza.x, plaza.z, p.x, p.z]);
  if (def.gate) segs.push([plaza.x, plaza.z, def.gate.x, def.gate.z]);
  for (const n of def.npcs || []) segs.push([plaza.x, plaza.z, n.x, n.z]);
  if (def.boss) segs.push([plaza.x, plaza.z, def.boss.x, def.boss.z]);
  function pathDist(x, z) {
    let best = 1e9;
    for (const [ax, az, bx, bz] of segs) {
      const vx = bx - ax, vz = bz - az;
      const t = clamp(((x - ax) * vx + (z - az) * vz) / (vx * vx + vz * vz || 1), 0, 1);
      const qx = ax + vx * t - x, qz = az + vz * t - z;
      const d = Math.sqrt(qx * qx + qz * qz);
      if (d < best) best = d;
    }
    return best + (noise(x * 0.15 + 50, z * 0.15) - 0.5) * 1.4;
  }

  const amp = def.hills ?? 1.5;
  function islandHeight(x, z) {
    const d = Math.hypot(x, z);
    const a = Math.atan2(z, x);
    const k = d / edgeR(a);
    const fall = 1 - smooth(0.72, 0.98, k);
    let h = (noise(x / 38, z / 38, 4) - 0.42) * 2 * amp + (noise(x / 12 + 9, z / 12, 2) - 0.5) * 0.35 * amp;
    if (def.town) h *= smooth(0.25, 0.6, k);
    h *= 0.55 + 0.45 * smooth(2, 8, pathDist(x, z));
    return Math.max(h * fall, -0.4 * fall) + 0.05;
  }

  function onBridge(x, z) {
    for (const ex of exits) {
      const along = x * ex.dx + z * ex.dz;
      const across = x * ex.px + z * ex.pz;
      if (along > ex.start && along < ex.end && Math.abs(across) < ex.width / 2 - 0.6) return ex;
    }
    return null;
  }
  function walkable(x, z) {
    const d = Math.hypot(x, z);
    if (d < edgeR(Math.atan2(z, x)) - 2.2) return true;
    return !!onBridge(x, z);
  }
  function heightAt(x, z) {
    const d = Math.hypot(x, z);
    const er = edgeR(Math.atan2(z, x));
    const b = onBridge(x, z);
    if (b && d > er - 6) {
      const along = x * b.dx + z * b.dz;
      const t = smooth(b.start, b.er, along);
      return (1 - t) * islandHeight(x, z) + t * 0.35;
    }
    return islandHeight(x, z);
  }

  // ---- 島の地面 ----
  const NR = Math.round(48 * quality + 16), NS = Math.round(150 * quality + 40);
  const cG0 = new THREE.Color(th.ground[0]), cG1 = new THREE.Color(th.ground[1]), cP = new THREE.Color(th.path);
  const pos = [0, islandHeight(0, 0), 0], col = [], idx = [];
  const tmp = new THREE.Color();
  function groundColor(x, z, h) {
    const n = noise(x / 16 + 3, z / 16 - 7, 3);
    tmp.copy(cG0).lerp(cG1, clamp(n * 1.3 - 0.15 + h * 0.06, 0, 1));
    const pd = pathDist(x, z);
    if (pd < 2.6) tmp.lerp(cP, smooth(2.6, 1.3, pd));
    if (def.town && Math.hypot(x, z) < 15) tmp.lerp(cP, 0.85);
    return tmp;
  }
  let c0 = groundColor(0, 0, 0); col.push(c0.r, c0.g, c0.b);
  for (let i = 1; i <= NR; i++) {
    const f = Math.pow(i / NR, 0.9);
    for (let j = 0; j < NS; j++) {
      const a = (j / NS) * Math.PI * 2;
      const r = f * edgeR(a);
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      const h = islandHeight(x, z);
      pos.push(x, h, z);
      const c = groundColor(x, z, h); col.push(c.r, c.g, c.b);
    }
  }
  const ring = (i, j) => 1 + (i - 1) * NS + (j % NS);
  for (let j = 0; j < NS; j++) idx.push(0, ring(1, j + 1), ring(1, j));
  for (let i = 1; i < NR; i++) for (let j = 0; j < NS; j++) {
    idx.push(ring(i, j), ring(i, j + 1), ring(i + 1, j), ring(i, j + 1), ring(i + 1, j + 1), ring(i + 1, j));
  }
  const topGeo = new THREE.BufferGeometry();
  topGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  topGeo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  topGeo.setIndex(idx); topGeo.computeVertexNormals();
  const topMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const top = new THREE.Mesh(topGeo, topMat); top.name = 'ground';
  group.add(top); disposables.push(topGeo, topMat);

  // ---- 島の裏側（崖） ----
  {
    const K = 7, depth = R * 0.55;
    const cc0 = new THREE.Color(th.cliff[0]), cc1 = new THREE.Color(th.cliff[1]);
    const p2 = [], c2 = [], i2 = [];
    const NS2 = Math.round(NS / 2);
    for (let k = 0; k <= K; k++) {
      const t = k / K;
      const s = k === 0 ? 1.0 : k === 1 ? 0.985 : 1 - Math.pow(t, 1.3) * 0.9;
      const y = k === 0 ? 0.05 : k === 1 ? -2.2 : -2.2 - Math.pow(t, 1.15) * depth;
      for (let j = 0; j < NS2; j++) {
        const a = (j / NS2) * Math.PI * 2;
        const jit = k > 1 ? (noise(j * 0.7, k * 3.1) - 0.5) * 0.12 : 0;
        const r = edgeR(a) * (s + jit);
        p2.push(Math.cos(a) * r, y + (k > 1 ? (noise(j * 0.4, k) - 0.5) * 4 : 0), Math.sin(a) * r);
        const c = cc0.clone().lerp(cc1, t); c2.push(c.r, c.g, c.b);
      }
    }
    p2.push(0, -2.2 - depth * 1.08, 0); const cTip = cc1; c2.push(cTip.r, cTip.g, cTip.b);
    const tipI = (K + 1) * NS2;
    for (let k = 0; k < K; k++) for (let j = 0; j < NS2; j++) {
      const a = k * NS2 + j, b = k * NS2 + (j + 1) % NS2, c = (k + 1) * NS2 + j, d = (k + 1) * NS2 + (j + 1) % NS2;
      i2.push(a, c, b, b, c, d);
    }
    for (let j = 0; j < NS2; j++) i2.push(K * NS2 + j, tipI, K * NS2 + (j + 1) % NS2);
    let g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p2, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(c2, 3));
    g.setIndex(i2); g = g.toNonIndexed(); g.computeVertexNormals();
    const m = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
    group.add(new THREE.Mesh(g, m)); disposables.push(g, m);
  }

  // ---- 障害物（当たり判定） ----
  const obstacles = [];
  const CELL = 10;
  const grid = new Map();
  function addObstacle(x, z, r) {
    const o = { x, z, r };
    obstacles.push(o);
    const x0 = Math.floor((x - r) / CELL), x1 = Math.floor((x + r) / CELL);
    const z0 = Math.floor((z - r) / CELL), z1 = Math.floor((z + r) / CELL);
    for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) {
      const k = i + ',' + j; if (!grid.has(k)) grid.set(k, []); grid.get(k).push(o);
    }
  }
  function collide(x, z, r) {
    const list = grid.get(Math.floor(x / CELL) + ',' + Math.floor(z / CELL));
    if (!list) return [x, z];
    for (const o of list) {
      const dx = x - o.x, dz = z - o.z, rr = r + o.r;
      const d2 = dx * dx + dz * dz;
      if (d2 < rr * rr && d2 > 1e-6) { const d = Math.sqrt(d2); x = o.x + dx / d * rr; z = o.z + dz / d * rr; }
    }
    return [x, z];
  }

  // 何かを置いてはいけない場所
  const keepOut = [];
  for (const ex of exits) keepOut.push({ x: ex.inner.x, z: ex.inner.z, r: 12 });
  for (const p of def.portals || []) keepOut.push({ x: p.x, z: p.z, r: 9 });
  if (def.gate) keepOut.push({ x: def.gate.x, z: def.gate.z, r: 10 });
  for (const n of def.npcs || []) keepOut.push({ x: n.x, z: n.z, r: 7 });
  if (def.boss) keepOut.push({ x: def.boss.x, z: def.boss.z, r: 14 });
  keepOut.push({ x: 0, z: 0, r: def.town ? 18 : 15 });
  function freeSpot(x, z, pad = 3.5, pathPad = 3.2) {
    const d = Math.hypot(x, z);
    if (d > edgeR(Math.atan2(z, x)) - pad) return false;
    if (pathDist(x, z) < pathPad) return false;
    for (const k of keepOut) if ((x - k.x) ** 2 + (z - k.z) ** 2 < k.r * k.r) return false;
    return true;
  }

  // ---- 木 ----
  const treeKind = th.tree;
  const nTrees = Math.round((R * R / 120) * (def.treeDensity || 1) * (def.town ? 0.35 : 1) * (0.5 + quality * 0.5));
  const trees = [];
  for (let tries = 0; trees.length < nTrees && tries < nTrees * 30; tries++) {
    const a = rng() * Math.PI * 2, r = Math.sqrt(rng()) * R;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (!freeSpot(x, z, 4.5)) continue;
    let ok = true;
    for (const t of trees) if ((t.x - x) ** 2 + (t.z - z) ** 2 < 16) { ok = false; break; }
    if (!ok) continue;
    trees.push({ x, z, s: 0.8 + rng() * 0.7, c: Math.floor(rng() * th.treeColors.length), ry: rng() * 6.28 });
  }
  if (trees.length) {
    const geo = treeGeometry(treeKind, th);
    const mat = toon(0xffffff, { vertexColors: true, ...(def.theme.startsWith('cave') ? { emissive: 0x221a44 } : {}) });
    const inst = new THREE.InstancedMesh(geo, mat, trees.length);
    const dummy = new THREE.Object3D();
    trees.forEach((t, i) => {
      dummy.position.set(t.x, heightAt(t.x, t.z) - 0.1, t.z);
      dummy.scale.setScalar(t.s); dummy.rotation.set(0, t.ry, 0); dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
      inst.setColorAt(i, new THREE.Color(th.treeColors[t.c]).lerp(new THREE.Color('#ffffff'), 0.25));
      addObstacle(t.x, t.z, 0.7 * t.s);
    });
    group.add(inst); disposables.push(geo, mat);
  }

  // ---- ふちの茂み・岩（そこだけ道が開いている） ----
  {
    const pts = [];
    const L = 2 * Math.PI * R;
    const n = Math.round(L / 2.6);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + (rng() - 0.5) * 0.01;
      let skip = false;
      for (const ex of exits) {
        const er = edgeR(a);
        const x = Math.cos(a) * er, z = Math.sin(a) * er;
        if (Math.abs(x * ex.px + z * ex.pz) < ex.width / 2 + 1.5 && x * ex.dx + z * ex.dz > 0) skip = true;
      }
      if (skip) continue;
      const er = edgeR(a) - 1.2 - rng() * 0.8;
      pts.push({ x: Math.cos(a) * er, z: Math.sin(a) * er, s: 0.9 + rng() * 0.9, rock: rng() < 0.4, ry: rng() * 6 });
    }
    const bush = new THREE.IcosahedronGeometry(1, 0);
    const rock = new THREE.DodecahedronGeometry(1, 0);
    const mb = toon(0xffffff, { flatShading: true });
    const mr = toon(th.rock, { flatShading: true });
    const bushes = pts.filter((p) => !p.rock), rocks = pts.filter((p) => p.rock);
    const ib = new THREE.InstancedMesh(bush, mb, Math.max(1, bushes.length));
    const ir = new THREE.InstancedMesh(rock, mr, Math.max(1, rocks.length));
    const d = new THREE.Object3D();
    const bushCol = new THREE.Color(th.ground[0]).lerp(new THREE.Color(th.treeColors[0]), 0.5);
    bushes.forEach((p, i) => { d.position.set(p.x, heightAt(p.x, p.z) + 0.4 * p.s, p.z); d.scale.set(p.s * 1.3, p.s, p.s * 1.3); d.rotation.set(0, p.ry, 0); d.updateMatrix(); ib.setMatrixAt(i, d.matrix); ib.setColorAt(i, bushCol.clone().offsetHSL(0, 0, (i % 5) * 0.02)); });
    rocks.forEach((p, i) => { d.position.set(p.x, heightAt(p.x, p.z) + 0.3 * p.s, p.z); d.scale.set(p.s, p.s * 0.8, p.s); d.rotation.set(p.ry, p.ry, 0); d.updateMatrix(); ir.setMatrixAt(i, d.matrix); });
    group.add(ib, ir); disposables.push(bush, rock, mb, mr);
  }

  // ---- 岩・花 ----
  {
    const nR = Math.round(R * R / 500 * (0.5 + quality * 0.5));
    const rock = new THREE.DodecahedronGeometry(1, 0);
    const mr = toon(th.rock, { flatShading: true });
    const ir = new THREE.InstancedMesh(rock, mr, nR);
    const d = new THREE.Object3D();
    let k = 0;
    for (let tries = 0; k < nR && tries < nR * 20; tries++) {
      const a = rng() * 6.28, r = Math.sqrt(rng()) * R, x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (!freeSpot(x, z, 4)) continue;
      const s = 0.5 + rng() * 1.4;
      d.position.set(x, heightAt(x, z) + s * 0.25, z); d.scale.set(s, s * (0.6 + rng() * 0.4), s); d.rotation.set(rng() * 3, rng() * 3, 0); d.updateMatrix();
      ir.setMatrixAt(k++, d.matrix);
      if (s > 0.9) addObstacle(x, z, s * 0.8);
    }
    ir.count = k;
    group.add(ir); disposables.push(rock, mr);

    // 花（小さなお花のテクスチャを点で描く：軽い）
    const nF = Math.round(R * R / 10 * quality);
    const fp = [], fc = [];
    const cc = new THREE.Color();
    for (let tries = 0; fp.length / 3 < nF && tries < nF * 5; tries++) {
      const a = rng() * 6.28, r = Math.sqrt(rng()) * R, x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (!freeSpot(x, z, 3, 1.6)) continue;
      if (noise(x / 9 + 30, z / 9) < 0.52) continue; // まとまって咲く
      fp.push(x, heightAt(x, z) + 0.18, z);
      cc.set(th.flowers[Math.floor(rng() * th.flowers.length)]); fc.push(cc.r, cc.g, cc.b);
    }
    const fgeo = new THREE.BufferGeometry();
    fgeo.setAttribute('position', new THREE.Float32BufferAttribute(fp, 3));
    fgeo.setAttribute('color', new THREE.Float32BufferAttribute(fc, 3));
    const fmat = new THREE.PointsMaterial({ size: 0.75, map: flowerTexture(), vertexColors: true, transparent: true, alphaTest: 0.4, depthWrite: true });
    group.add(new THREE.Points(fgeo, fmat)); disposables.push(fgeo, fmat);
  }

  // ---- 橋（ワープの道） ----
  const exitObjs = [];
  for (const ex of exits) {
    const g = new THREE.Group();
    const len = ex.end - ex.start + 2;
    const deckTex = canvasTexture('plank', 256, 64, (c, w, h) => {
      c.fillStyle = '#f3dfc0'; c.fillRect(0, 0, w, h);
      c.strokeStyle = '#c9ab86'; c.lineWidth = 3;
      for (let i = 0; i < w; i += 21) { c.beginPath(); c.moveTo(i, 0); c.lineTo(i, h); c.stroke(); }
    });
    deckTex.wrapS = deckTex.wrapT = THREE.RepeatWrapping; deckTex.repeat.set(len / 3, 1);
    const deck = new THREE.Mesh(new THREE.BoxGeometry(len, 0.35, ex.width), new THREE.MeshLambertMaterial({ map: deckTex }));
    deck.position.set((ex.start + ex.end) / 2, 0.15, 0);
    g.add(deck);
    const postGeo = new THREE.CylinderGeometry(0.14, 0.18, 1.3, 6);
    const postMat = toon('#ffffff');
    for (let s = ex.start + 1; s < ex.end; s += 3.2) for (const side of [-1, 1]) {
      const p = new THREE.Mesh(postGeo, postMat); p.position.set(s, 0.8, side * (ex.width / 2 - 0.2)); g.add(p);
    }
    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(len - 2, 0.12, 0.12), toon('#ffd9ec'));
      rail.position.set((ex.start + ex.end) / 2, 1.35, side * (ex.width / 2 - 0.2)); g.add(rail);
    }
    // 渡った先の光の門
    const arch = new THREE.Mesh(new THREE.TorusGeometry(ex.width / 2 + 0.4, 0.28, 8, 24, Math.PI), toon('#ffffff', { emissive: 0x6aa8ff, emissiveIntensity: 0.5 }));
    arch.position.set(ex.warpAt, 0.2, 0); arch.rotation.y = Math.PI / 2; g.add(arch);
    const veil = new THREE.Mesh(new THREE.CircleGeometry(ex.width / 2 + 0.2, 24, 0, Math.PI), new THREE.MeshBasicMaterial({ color: '#bfe0ff', transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false }));
    veil.position.copy(arch.position); veil.rotation.y = Math.PI / 2; g.add(veil);
    anims.push((t) => { veil.material.opacity = 0.25 + 0.15 * Math.sin(t * 2.5); });
    g.rotation.y = -ex.angle;
    group.add(g);
    // 看板
    const tgt = MAPS[ex.to];
    const sub = tgt ? (tgt.zone === 'safe' ? '安全な町' : `Lv${tgt.lv[0]}-${tgt.lv[1]}・${ZONE_LABEL[tgt.zone]}`) : '';
    const sign = new THREE.Sprite(new THREE.SpriteMaterial({ map: signTexture('→ ' + ex.label, sub, ZONE_COLORS[tgt?.zone] || '#6aa8ff'), depthWrite: false }));
    const sx = ex.dx * (ex.er - 5) + ex.px * (ex.width / 2 + 3.2), sz = ex.dz * (ex.er - 5) + ex.pz * (ex.width / 2 + 3.2);
    sign.position.set(sx, heightAt(sx, sz) + 2.6, sz); sign.scale.set(5.2, 2.03, 1);
    group.add(sign);
    exitObjs.push(g);
  }

  // ---- 町の建物 ----
  if (def.town === 'castle') buildCastleTown(group, rng, heightAt, addObstacle, freeSpot, disposables);
  if (def.town === 'village') buildVillage(group, rng, heightAt, addObstacle, freeSpot, disposables, th);

  // ---- 施設（NPC） ----
  const NPC_LABEL = { chara: ['キャラ所', 'キャラ切替・解放・覚醒'], craft: ['工房', '回復薬づくり'], shop: ['ショップ', '売る・買う'], bank: ['倉庫', '素材をあずける'] };
  const NPC_COLOR = { chara: '#ff9cc8', craft: '#f0b429', shop: '#5fd38a', bank: '#6aa8ff' };
  const npcs = (def.npcs || []).map((n) => {
    const g = new THREE.Group();
    const y = heightAt(n.x, n.z);
    g.position.set(n.x, y, n.z);
    const counter = new THREE.Mesh(new THREE.BoxGeometry(3.6, 1.1, 1.4), toon('#fff6ea'));
    counter.position.y = 0.55; g.add(counter);
    for (const sx of [-1.6, 1.6]) {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 2.8, 6), toon('#ffffff')); p.position.set(sx, 1.4, -0.6); g.add(p);
    }
    const awn = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 2.6, 1.0, 4, 1), toon(NPC_COLOR[n.kind]));
    awn.position.set(0, 3.1, -0.2); awn.rotation.y = Math.PI / 4; awn.scale.set(1, 1, 0.6); g.add(awn);
    const sign = new THREE.Sprite(new THREE.SpriteMaterial({ map: signTexture(NPC_LABEL[n.kind][0], NPC_LABEL[n.kind][1], NPC_COLOR[n.kind]), depthWrite: false }));
    sign.position.set(0, 4.6, 0); sign.scale.set(4.2, 1.64, 1); g.add(sign);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: NPC_COLOR[n.kind], transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending }));
    glow.position.set(0, 1.6, 0.8); glow.scale.setScalar(1.6); g.add(glow);
    anims.push((t) => { glow.position.y = 1.7 + Math.sin(t * 2 + n.x) * 0.25; });
    group.add(g);
    addObstacle(n.x, n.z - 0.2, 1.6);
    return { kind: n.kind, x: n.x, z: n.z + 1.8, r: 4.5, label: NPC_LABEL[n.kind][0] };
  });

  // ---- 星門 ----
  let gate = null;
  if (def.gate) {
    const { x, z } = def.gate;
    const g = new THREE.Group();
    g.position.set(x, heightAt(x, z), z);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.8, 0.6, 24), toon('#ffffff')); base.position.y = 0.3; g.add(base);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(3, 0.35, 10, 40), toon('#ffd36e', { emissive: 0xffc04a, emissiveIntensity: 0.4 }));
    ring.position.y = 3.8; g.add(ring);
    const swirl = new THREE.Mesh(new THREE.CircleGeometry(2.7, 40), new THREE.MeshBasicMaterial({ map: canvasTexture('swirl', 256, 256, (c) => {
      const gr = c.createRadialGradient(128, 128, 0, 128, 128, 128);
      gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.5, '#c9b6ff'); gr.addColorStop(1, '#6aa8ff');
      c.fillStyle = gr; c.fillRect(0, 0, 256, 256);
      c.strokeStyle = 'rgba(255,255,255,0.7)'; c.lineWidth = 6;
      for (let i = 0; i < 5; i++) { c.beginPath(); for (let t = 0; t < 1; t += 0.02) { const a = t * 7 + i * 1.256, r = t * 128; c.lineTo(128 + Math.cos(a) * r, 128 + Math.sin(a) * r); } c.stroke(); }
    }), transparent: true, opacity: 0.85, side: THREE.DoubleSide }));
    swirl.position.y = 3.8; g.add(swirl);
    anims.push((t) => { swirl.rotation.z = -t * 0.8; ring.rotation.z = t * 0.2; });
    const sign = new THREE.Sprite(new THREE.SpriteMaterial({ map: signTexture('星門', '惑星をわたる', '#c9b6ff'), depthWrite: false }));
    sign.position.set(0, 8.2, 0); sign.scale.set(4.2, 1.64, 1); g.add(sign);
    group.add(g);
    addObstacle(x - 3, z, 0.7); addObstacle(x + 3, z, 0.7);
    gate = { x, z: z + 2.5, r: 5 };
  }

  // ---- ポータル（ダンジョン入口・出口） ----
  const portals = (def.portals || []).map((p) => {
    const g = new THREE.Group();
    g.position.set(p.x, heightAt(p.x, p.z), p.z);
    const isDun = p.kind === 'dungeon';
    if (isDun) {
      for (let i = 0; i < 9; i++) {
        const a = Math.PI * (i / 8);
        const rk = new THREE.Mesh(new THREE.DodecahedronGeometry(1.2, 0), toon(th.cliff[0], { flatShading: true }));
        rk.position.set(Math.cos(a) * 3.4, Math.sin(a) * 3.4, 0); rk.scale.set(1, 1.1, 1.3); g.add(rk);
      }
    } else {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(2.6, 0.25, 8, 32), toon('#ffffff', { emissive: 0x9fd8ff, emissiveIntensity: 0.6 }));
      ring.position.y = 2.6; g.add(ring);
    }
    const disc = new THREE.Mesh(new THREE.CircleGeometry(isDun ? 3 : 2.4, 32), new THREE.MeshBasicMaterial({ color: isDun ? '#2a1f55' : '#d6ecff', transparent: true, opacity: 0.85, side: THREE.DoubleSide }));
    disc.position.y = isDun ? 0.2 : 2.6;
    if (isDun) disc.scale.y = 1;
    g.add(disc);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: isDun ? '#9a7cff' : '#bfe0ff', transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false }));
    glow.position.y = 2.2; glow.scale.setScalar(7); g.add(glow);
    anims.push((t) => { glow.material.opacity = 0.5 + 0.2 * Math.sin(t * 3 + p.x); });
    const tgt = MAPS[p.to];
    const sign = new THREE.Sprite(new THREE.SpriteMaterial({ map: signTexture(p.label || tgt?.name || p.to, tgt && tgt.zone !== 'safe' ? `Lv${tgt.lv[0]}-${tgt.lv[1]}` : '', isDun ? '#9a7cff' : '#6aa8ff'), depthWrite: false }));
    sign.position.set(0, 6.6, 0); sign.scale.set(4.2, 1.64, 1); g.add(sign);
    group.add(g);
    return { kind: p.kind, x: p.x, z: p.z, r: 2.6, to: p.to, label: p.label };
  });

  // ---- 採取ポイント ----
  const nodes = [];
  {
    const nr = mulberry32(def.seed + 77);
    let id = 0;
    for (const grp of def.nodes || []) {
      const nd = NODES[grp.type];
      for (let i = 0; i < grp.n; i++) {
        let x = 0, z = 0;
        for (let t = 0; t < 60; t++) {
          const a = nr() * 6.28, r = (0.15 + Math.sqrt(nr()) * 0.85) * R;
          x = Math.cos(a) * r; z = Math.sin(a) * r;
          if (freeSpot(x, z, 5, 2.5)) break;
        }
        const mesh = nodeMesh(nd);
        mesh.position.set(x, heightAt(x, z), z);
        mesh.rotation.y = nr() * 6.28;
        group.add(mesh);
        nodes.push({ id: id++, type: grp.type, def: nd, x, z, charges: 3, max: 3, mesh, respawnAt: 0 });
        addObstacle(x, z, 0.6);
      }
    }
  }

  // ---- 敵の出現位置（全員同じ位置になるように乱数を固定） ----
  const spawnList = [];
  {
    const sr = mulberry32(def.seed + 999);
    let idx2 = 0;
    for (const grp of def.spawns || []) {
      for (let i = 0; i < grp.n; i++) {
        let x = 0, z = 0;
        for (let t = 0; t < 80; t++) {
          const a = sr() * 6.28, r = (0.2 + Math.sqrt(sr()) * 0.78) * R;
          x = Math.cos(a) * r; z = Math.sin(a) * r;
          let ok = walkable(x, z) && Math.hypot(x, z) > 14;
          for (const ex of exits) if ((x - ex.inner.x) ** 2 + (z - ex.inner.z) ** 2 < 22 * 22) ok = false;
          for (const p of portals) if ((x - p.x) ** 2 + (z - p.z) ** 2 < 14 * 14 && p.kind === 'exit') ok = false;
          if (ok) break;
        }
        const lv = grp.lv[0] + Math.floor(sr() * (grp.lv[1] - grp.lv[0] + 1));
        spawnList.push({ id: mapId + ':' + idx2++, type: grp.type, x, z, lv });
      }
    }
    if (def.boss) spawnList.push({ id: mapId + ':boss', type: def.boss.type, x: def.boss.x, z: def.boss.z, lv: def.boss.lv, boss: true, respawn: def.boss.respawn });
  }

  // ---- 空・雲海・遠くの島 ----
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1800, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new THREE.Color(th.sky[0]) }, bottom: { value: new THREE.Color(th.sky[1]) } },
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: 'uniform vec3 top; uniform vec3 bottom; varying vec3 vP; void main(){ float t = smoothstep(-0.25, 0.6, vP.y); gl_FragColor = vec4(mix(bottom, top, t), 1.0); }',
  }));
  sky.renderOrder = -10;
  group.add(sky); disposables.push(sky.geometry, sky.material);

  if (th.dark) {
    const sp = [];
    const r2 = mulberry32(def.seed + 5);
    for (let i = 0; i < 900; i++) {
      const a = r2() * 6.28, b = r2() * 1.4 - 0.2, rr = 900;
      sp.push(Math.cos(a) * Math.cos(b) * rr, Math.sin(b) * rr, Math.sin(a) * Math.cos(b) * rr);
    }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
    const sm = new THREE.PointsMaterial({ color: '#ffffff', size: 3, sizeAttenuation: false, fog: false, transparent: true, opacity: 0.8 });
    group.add(new THREE.Points(sg, sm)); disposables.push(sg, sm);
  }

  const seaTex = seaTexture().clone(); seaTex.needsUpdate = true;
  seaTex.wrapS = seaTex.wrapT = THREE.RepeatWrapping; seaTex.repeat.set(14, 14);
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000), new THREE.MeshBasicMaterial({ map: seaTex, color: th.sea }));
  sea.rotation.x = -Math.PI / 2; sea.position.y = -60;
  group.add(sea); disposables.push(sea.geometry, sea.material, seaTex);

  const clouds = [];
  {
    const cr = mulberry32(def.seed + 3);
    const cm = new THREE.SpriteMaterial({ map: cloudTexture(), color: th.dark ? '#5d5499' : '#ffffff', transparent: true, opacity: th.dark ? 0.35 : 0.85, depthWrite: false });
    for (let i = 0; i < Math.round(26 + 24 * quality); i++) {
      const a = cr() * 6.28, r = R * 1.25 + cr() * 420;
      const s = new THREE.Sprite(cm);
      s.position.set(Math.cos(a) * r, -48 + cr() * 46, Math.sin(a) * r);
      const sc = 40 + cr() * 80; s.scale.set(sc, sc * 0.55, 1);
      group.add(s); clouds.push({ s, sp: 0.6 + cr() * 1.2 });
    }
  }
  // 遠くに見える隣の島（出口の方向）
  {
    const fr = mulberry32(def.seed + 17);
    const far = [];
    for (const ex of exits) far.push({ a: ex.angle, d: R + 260, map: ex.to });
    for (let i = 0; i < 5; i++) far.push({ a: fr() * 6.28, d: R + 380 + fr() * 300, map: null });
    for (const f of far) {
      const tt = THEMES[MAPS[f.map]?.theme || def.theme];
      const rad = 35 + fr() * 40;
      const g = new THREE.Group();
      const topM = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad * 0.92, 3, 12), toon(tt.ground[0]));
      const under = new THREE.Mesh(new THREE.ConeGeometry(rad * 0.92, rad * 1.2, 10), toon(tt.cliff[0], { flatShading: true }));
      under.rotation.x = Math.PI; under.position.y = -rad * 0.6 - 1.5;
      g.add(topM, under);
      for (let k = 0; k < 6; k++) {
        const b = new THREE.Mesh(new THREE.IcosahedronGeometry(rad * (0.12 + fr() * 0.1), 0), toon(tt.treeColors[k % tt.treeColors.length], { flatShading: true }));
        const aa = fr() * 6.28, rr = fr() * rad * 0.7;
        b.position.set(Math.cos(aa) * rr, 4, Math.sin(aa) * rr); g.add(b);
      }
      g.position.set(Math.cos(f.a) * f.d, -12 + fr() * 30, Math.sin(f.a) * f.d);
      group.add(g);
    }
  }

  // ---- 光 ----
  // three.js r155以降は光の強さがπ倍スケールなので強めに
  const hemi = new THREE.HemisphereLight(new THREE.Color(th.sky[0]).lerp(new THREE.Color('#ffffff'), 0.55), th.ground[0], th.dark ? 1.6 : 1.35);
  const sun = new THREE.DirectionalLight(th.light, th.dark ? 1.3 : 1.7);
  sun.position.set(-40, 80, 30);
  const amb = new THREE.AmbientLight(0xffffff, th.dark ? 0.8 : 0.45);
  group.add(hemi, sun, amb);

  let flash = 0, nextFlash = 3;
  function update(dt, t) {
    seaTex.offset.x = t * 0.004; seaTex.offset.y = t * 0.002;
    for (const c of clouds) {
      c.s.position.x += c.sp * dt;
      if (c.s.position.x > 900) c.s.position.x = -900;
    }
    for (const f of anims) f(t);
    if (th.storm) {
      nextFlash -= dt;
      if (nextFlash < 0) { flash = 1; nextFlash = 4 + Math.random() * 8; }
      flash = Math.max(0, flash - dt * 3);
      hemi.intensity = 1.35 + flash * 1.6 * (Math.random() < 0.5 ? 1 : 0.4);
    }
    for (const n of nodes) {
      const tgtS = n.charges > 0 ? 0.55 + 0.45 * (n.charges / n.max) : 0.25;
      n.mesh.scale.setScalar(n.mesh.scale.x + (tgtS - n.mesh.scale.x) * Math.min(1, dt * 6));
    }
  }

  function dispose() {
    group.traverse((o) => {
      if (o.geometry && !disposables.includes(o.geometry)) o.geometry.dispose?.();
      if (o.material && !disposables.includes(o.material)) {
        const ms = Array.isArray(o.material) ? o.material : [o.material];
        ms.forEach((m) => m.dispose?.());
      }
    });
    disposables.forEach((d) => d.dispose?.());
  }

  return {
    id: mapId, def, theme: th, group, R, edgeR, heightAt, walkable, collide, obstacles,
    exits, portals, gate, npcs, nodes, spawnList, update, dispose, onBridge, ground: top,
    fog: th.fog,
  };
}

// ---------------------------------------------------------------------
function flowerTexture() {
  return canvasTexture('flower', 64, 64, (g) => {
    g.translate(32, 32);
    g.fillStyle = '#ffffff';
    for (let i = 0; i < 5; i++) { g.rotate(Math.PI * 2 / 5); g.beginPath(); g.ellipse(0, -14, 9, 13, 0, 0, Math.PI * 2); g.fill(); }
    g.fillStyle = '#ffe680'; g.beginPath(); g.arc(0, 0, 7, 0, Math.PI * 2); g.fill();
  });
}

function treeGeometry(kind, th) {
  const trunkC = '#b59a8a';
  const parts = [];
  if (kind === 'puff') {
    parts.push({ geo: new THREE.CylinderGeometry(0.25, 0.35, 2.4, 6), color: trunkC, matrix: M(0, 1.2, 0) });
    for (const [x, y, z, s] of [[0, 3.2, 0, 1.6], [0.9, 2.7, 0.3, 1.1], [-0.8, 2.8, -0.2, 1.15], [0.1, 4.1, 0.2, 1.0]]) parts.push({ geo: new THREE.IcosahedronGeometry(1, 1), color: '#ffffff', matrix: M(x, y, z, s, s * 0.9, s) });
  } else if (kind === 'star') {
    parts.push({ geo: new THREE.CylinderGeometry(0.22, 0.3, 2, 6), color: '#8f7aa8', matrix: M(0, 1, 0) });
    for (const [y, r, h] of [[2.4, 1.9, 2.2], [3.6, 1.5, 1.9], [4.7, 1.0, 1.6]]) parts.push({ geo: new THREE.ConeGeometry(r, h, 7), color: '#ffffff', matrix: M(0, y, 0) });
    parts.push({ geo: new THREE.OctahedronGeometry(0.45, 0), color: '#fff27a', matrix: M(0, 5.8, 0, 1, 1.3, 1) });
  } else if (kind === 'ice') {
    for (const [x, z, h, r] of [[0, 0, 4.2, 0.8], [0.9, 0.3, 2.8, 0.55], [-0.7, 0.5, 3.1, 0.6], [0.2, -0.8, 2.4, 0.5]]) parts.push({ geo: new THREE.ConeGeometry(r, h, 5), color: '#ffffff', matrix: M(x, h / 2, z) });
  } else if (kind === 'jade') {
    parts.push({ geo: new THREE.CylinderGeometry(0.25, 0.35, 2.2, 6), color: '#a08f7a', matrix: M(0, 1.1, 0) });
    parts.push({ geo: new THREE.DodecahedronGeometry(1.7, 0), color: '#ffffff', matrix: M(0, 3.2, 0, 1, 0.85, 1) });
    parts.push({ geo: new THREE.OctahedronGeometry(0.5, 0), color: '#fff07a', matrix: M(0.9, 4.0, 0.4, 0.7, 1.6, 0.7) });
  } else { // crystal
    for (const [x, z, h, r, rz] of [[0, 0, 3.6, 0.7, 0], [0.9, 0.2, 2.4, 0.5, 0.4], [-0.8, 0.4, 2.6, 0.5, -0.4]]) {
      const m = new THREE.Matrix4().compose(new THREE.Vector3(x, h * 0.45, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, rz)), new THREE.Vector3(r, h / 2, r));
      parts.push({ geo: new THREE.OctahedronGeometry(1, 0), color: '#ffffff', matrix: m });
    }
  }
  // 幹の色だけ残してインスタンス色を掛けるため、幹は暗めに
  return merge(parts);
}

function nodeMesh(nd) {
  const g = new THREE.Group();
  const c = nd.color;
  if (nd.look === 'puff') {
    for (const [x, y, z, s] of [[0, 0.6, 0, 0.75], [0.6, 0.45, 0.2, 0.55], [-0.55, 0.45, -0.1, 0.6]]) { const m = new THREE.Mesh(new THREE.IcosahedronGeometry(s, 1), toon(c)); m.position.set(x, y, z); g.add(m); }
  } else if (nd.look === 'herb') {
    for (let i = 0; i < 5; i++) { const m = new THREE.Mesh(new THREE.ConeGeometry(0.12, 1.1, 4), toon('#5fbf7a')); m.position.set(Math.cos(i * 1.3) * 0.3, 0.5, Math.sin(i * 1.3) * 0.3); m.rotation.z = Math.cos(i) * 0.3; g.add(m); }
    const b = new THREE.Mesh(new THREE.IcosahedronGeometry(0.25, 0), toon(c, { emissive: c, emissiveIntensity: 0.6 })); b.position.y = 1.15; g.add(b);
  } else if (nd.look === 'rock') {
    const m = new THREE.Mesh(new THREE.DodecahedronGeometry(0.9, 0), toon(c, { flatShading: true })); m.position.y = 0.5; m.scale.y = 0.8; g.add(m);
    const s = new THREE.Mesh(new THREE.OctahedronGeometry(0.3, 0), toon('#fff27a', { emissive: '#fff27a', emissiveIntensity: 0.5 })); s.position.set(0.3, 1.1, 0.2); g.add(s);
  } else if (nd.look === 'sapling') {
    const t = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.22, 1.4, 6), toon('#a08fb8')); t.position.y = 0.7; g.add(t);
    const f = new THREE.Mesh(new THREE.ConeGeometry(0.9, 1.6, 6), toon(c)); f.position.y = 1.9; g.add(f);
    const s = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0), toon('#fff27a', { emissive: '#fff27a', emissiveIntensity: 0.7 })); s.position.y = 2.9; g.add(s);
  } else {
    for (const [x, z, h, rz] of [[0, 0, 1.9, 0], [0.45, 0.2, 1.2, 0.4], [-0.4, 0.25, 1.3, -0.35]]) {
      const m = new THREE.Mesh(new THREE.OctahedronGeometry(1, 0), toon(c, { emissive: c, emissiveIntensity: 0.35, flatShading: true }));
      m.scale.set(0.35, h / 2, 0.35); m.position.set(x, h * 0.45, z); m.rotation.z = rz; g.add(m);
    }
  }
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: c, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }));
  glow.position.y = 0.9; glow.scale.setScalar(2.6); g.add(glow);
  return g;
}

// フルリーア王都：白い壁と青い屋根のお城の町
function buildCastleTown(group, rng, heightAt, addObstacle, freeSpot, disposables) {
  const wall = toon('#fbf8ff'), roofB = toon('#5b8cff'), roofP = toon('#ff9cc8'), roofL = toon('#b8a8ec'), gold = toon('#ffd36e', { emissive: 0xffc04a, emissiveIntensity: 0.3 });
  // お城（北）
  const castle = new THREE.Group();
  const cz = -50;
  castle.position.set(0, heightAt(0, cz), cz);
  const keep = new THREE.Mesh(new THREE.BoxGeometry(14, 10, 8), wall); keep.position.y = 5; castle.add(keep);
  const kroof = new THREE.Mesh(new THREE.ConeGeometry(9, 6, 4), roofB); kroof.position.y = 13; kroof.rotation.y = Math.PI / 4; kroof.scale.z = 0.6; castle.add(kroof);
  for (const [x, z, h] of [[-8, 0, 14], [8, 0, 14], [-4, -3, 18], [4, -3, 18], [0, -4, 22]]) {
    const t = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 2, h, 12), wall); t.position.set(x, h / 2, z); castle.add(t);
    const r = new THREE.Mesh(new THREE.ConeGeometry(2.4, 4.2, 12), roofB); r.position.set(x, h + 2.1, z); castle.add(r);
    const s = new THREE.Mesh(new THREE.OctahedronGeometry(0.6, 0), gold); s.position.set(x, h + 4.8, z); s.scale.y = 1.4; castle.add(s);
  }
  const door = new THREE.Mesh(new THREE.CircleGeometry(2, 16, 0, Math.PI), toon('#8fb4ff')); door.position.set(0, 0.1, 4.05); castle.add(door);
  group.add(castle);
  for (const x of [-8, -4, 0, 4, 8]) addObstacle(x, cz, 4.2);
  addObstacle(-8, cz + 2, 2.5); addObstacle(8, cz + 2, 2.5);
  // 噴水
  const f = new THREE.Group();
  f.position.set(0, heightAt(0, 0), 0);
  const basin = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.7, 0.8, 24), wall); basin.position.y = 0.4; f.add(basin);
  const water = new THREE.Mesh(new THREE.CircleGeometry(3.0, 24), new THREE.MeshBasicMaterial({ color: '#bfe6ff' })); water.rotation.x = -Math.PI / 2; water.position.y = 0.82; f.add(water);
  const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.5, 2.4, 10), wall); pillar.position.y = 1.6; f.add(pillar);
  const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.7, 0), gold); star.position.y = 3.3; star.scale.y = 1.3; f.add(star);
  group.add(f); addObstacle(0, 0, 3.6);
  // 家
  const roofs = [roofB, roofP, roofL];
  let n = 0;
  for (let tries = 0; n < 16 && tries < 400; tries++) {
    const a = rng() * 6.28, r = 24 + rng() * 26, x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (!freeSpot(x, z, 7, 5)) continue;
    if (Math.abs(x) < 14 && z < -38) continue;
    const h = new THREE.Group();
    h.position.set(x, heightAt(x, z), z);
    h.rotation.y = Math.atan2(-x, -z);
    const w = 4 + rng() * 2, d = 4 + rng() * 2, ht = 3 + rng() * 1.6;
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, ht, d), wall); b.position.y = ht / 2; h.add(b);
    const rf = new THREE.Mesh(new THREE.ConeGeometry(Math.max(w, d) * 0.8, 2.6, 4), roofs[n % 3]); rf.position.y = ht + 1.3; rf.rotation.y = Math.PI / 4; h.add(rf);
    const dr = new THREE.Mesh(new THREE.PlaneGeometry(1, 1.6), toon('#c9b6ff')); dr.position.set(0, 0.8, d / 2 + 0.01); h.add(dr);
    const wd = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.8), toon('#bfe6ff', { emissive: 0x99ccff, emissiveIntensity: 0.3 })); wd.position.set(w / 4, ht * 0.65, d / 2 + 0.01); h.add(wd);
    group.add(h);
    addObstacle(x, z, Math.max(w, d) * 0.62);
    n++;
  }
}

// バボ村：まるいドームの家と翠晶のモニュメント
function buildVillage(group, rng, heightAt, addObstacle, freeSpot) {
  const dome = toon('#f4fffa'), mint = toon('#8ff0c4'), yel = toon('#ffd93b', { emissive: 0xffc800, emissiveIntensity: 0.3 });
  const jade = toon('#5fe3a8', { emissive: 0x2fbf80, emissiveIntensity: 0.4, flatShading: true });
  const mon = new THREE.Group();
  mon.position.set(0, heightAt(0, 0), 0);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.6, 0.8, 8), dome); base.position.y = 0.4; mon.add(base);
  for (const [x, z, h, rz] of [[0, 0, 6, 0], [1.2, 0.4, 3.6, 0.35], [-1.1, 0.5, 4, -0.3], [0.2, -1.1, 3, 0.1]]) {
    const c = new THREE.Mesh(new THREE.OctahedronGeometry(1, 0), jade); c.scale.set(0.8, h / 2, 0.8); c.position.set(x, 0.8 + h * 0.45, z); c.rotation.z = rz; mon.add(c);
  }
  group.add(mon); addObstacle(0, 0, 3.6);
  let n = 0;
  for (let tries = 0; n < 14 && tries < 400; tries++) {
    const a = rng() * 6.28, r = 22 + rng() * 28, x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (!freeSpot(x, z, 7, 5)) continue;
    const h = new THREE.Group();
    h.position.set(x, heightAt(x, z), z);
    h.rotation.y = Math.atan2(-x, -z);
    const rr = 2.6 + rng() * 1.4;
    const d = new THREE.Mesh(new THREE.SphereGeometry(rr, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), n % 2 ? dome : mint); h.add(d);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(rr * 0.98, 0.18, 6, 24), toon('#3d3566')); ring.rotation.x = Math.PI / 2; ring.position.y = 0.2; h.add(ring);
    const door = new THREE.Mesh(new THREE.CircleGeometry(0.8, 12, 0, Math.PI), toon('#3fbf8a')); door.position.set(0, 0, rr - 0.05); h.add(door);
    const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.6, 4), toon('#3d3566')); ant.position.y = rr + 0.6; h.add(ant);
    const bolt = new THREE.Mesh(new THREE.OctahedronGeometry(0.35, 0), yel); bolt.position.y = rr + 1.5; h.add(bolt);
    group.add(h);
    addObstacle(x, z, rr + 0.3);
    n++;
  }
}

export function enemyDefaults(type) { return ENEMIES[type]; }
