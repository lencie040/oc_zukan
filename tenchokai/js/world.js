// 箱庭マップ（空に浮かぶ島）を作る。端の「橋」だけ外に出られて、渡りきると隣のマップへ。
import * as THREE from '../lib/three.module.min.js';
import { pier, onPier, buildShore } from './shore.js';
import { buildSight, cropGeometry } from './landmarks.js';
import { air, setAir, toonLight, grassLight, groundLight, cloudSea, vortex, curtain, sunbeams } from './shade.js';
import { MAPS, THEMES, NODES, ENEMIES } from './data.js';
import {
  mulberry32, makeNoise, smooth, clamp, signTexture, glowTexture, cloudTexture, canvasTexture,
  starTexture,
} from './util.js';

const DIRS = { e: 0, s: Math.PI / 2, w: Math.PI, n: -Math.PI / 2 };
const ZONE_COLORS = { safe: '#6aa8ff', blue: '#4fa3ff', yellow: '#f0b429', red: '#ff5d73' };
export const ZONE_LABEL = { safe: '安全な町', blue: '青ゾーン', yellow: '黄ゾーン', red: '赤ゾーン（危険）' };
export { ZONE_COLORS };

export function toon(color, extra = {}) {
  const { flatShading, gem, ...rest } = extra; // トゥーンは面ごとの法線のジオメトリで角ばった見た目になる
  const mat = new THREE.MeshToonMaterial({ color, ...rest });
  mat.onBeforeCompile = (sh) => { seeThrough(sh); toonLight(sh, gem); };
  mat.customProgramCacheKey = () => (gem ? 'see|gem' : 'see');
  return mat;
}

// 木や建物がキャラの手前に来たら、キャラのまわりだけ網目状に透かす。eye はカメラから見たキャラの位置。
const eyeU = { value: new THREE.Vector3(0, 0, 1) };
function seeThrough(sh) {
  sh.uniforms.uEye = eyeU;
  sh.fragmentShader = `uniform vec3 uEye;
    float veil4(vec2 p) {
      vec2 a = mod(floor(p), 4.0), b = mod(a, 2.0), c = floor(a * 0.5);
      return (4.0 * mod(b.x * 2.0 + b.y * 3.0, 4.0) + mod(c.x * 2.0 + c.y * 3.0, 4.0) + 0.5) / 16.0;
    }
  ` + sh.fragmentShader.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
    float ahead = -vViewPosition.z - uEye.z;
    if (uEye.z < 0.0 && ahead > 1.2) {
      vec2 off = -vViewPosition.xy * (uEye.z / -vViewPosition.z) - uEye.xy;
      float show = max(smoothstep(1.7, 3.1, length(off * vec2(1.0, 0.85))), 1.0 - smoothstep(1.2, 2.2, ahead));
      if (max(show, 0.14) < veil4(gl_FragCoord.xy)) discard;
    }`);
}

// 風でゆれる（木・草）。インスタンスの位置で少しずつずらして、全部が同じ動きにならないように
const windU = { value: 0 };
function addSway(mat, amp, start) {
  const before = mat.onBeforeCompile, key = mat.customProgramCacheKey();
  mat.onBeforeCompile = (sh) => {
    before(sh);
    sh.uniforms.uWind = windU;
    sh.vertexShader = 'uniform float uWind;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vec2 wp = vec2(instanceMatrix[3].x, instanceMatrix[3].z);
      #else
        vec2 wp = vec2(0.0);
      #endif
      float sw = max(0.0, transformed.y - ${start.toFixed(2)});
      transformed.x += sin(uWind * 1.7 + wp.x * 0.21 + wp.y * 0.13) * ${amp.toFixed(3)} * sw;
      transformed.z += cos(uWind * 1.3 + wp.x * 0.17 - wp.y * 0.11) * ${(amp * 0.6).toFixed(3)} * sw;`);
  };
  mat.customProgramCacheKey = () => `sway${amp}_${start}|${key}`;
  return mat;
}

// 雲の影：地面と草の上を、うすい影がゆっくり流れていく
function skyShade() {
  const tex = canvasTexture('skyshade', 256, 256, (g, w) => {
    const rnd = mulberry32(23);
    g.fillStyle = '#000'; g.fillRect(0, 0, w, w);
    for (let i = 0; i < 15; i++) {
      const x = rnd() * w, y = rnd() * w, r = 22 + rnd() * 34;
      for (const ox of [0, w, -w]) for (const oy of [0, w, -w]) {
        const gr = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
        gr.addColorStop(0, '#ffffffb0'); gr.addColorStop(0.55, '#ffffff66'); gr.addColorStop(1, '#ffffff00');
        g.fillStyle = gr; g.fillRect(x + ox - r, y + oy - r, r * 2, r * 2);
      }
    }
  });
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}
function addCloudShade(mat) {
  const before = mat.onBeforeCompile, key = mat.customProgramCacheKey();
  mat.onBeforeCompile = (sh) => {
    before(sh);
    sh.uniforms.uSky = { value: skyShade() };
    sh.uniforms.uDrift = windU;
    sh.vertexShader = 'varying vec2 vSky;\n' + sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
      vec4 skyAt = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        skyAt = instanceMatrix * skyAt;
      #endif
      vSky = (modelMatrix * skyAt).xz;`);
    sh.fragmentShader = 'uniform sampler2D uSky; uniform float uDrift; varying vec2 vSky;\n' + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      float shade = smoothstep(0.16, 0.62, texture2D(uSky, vSky * 0.0078 + uDrift * vec2(0.0062, 0.0034)).r);
      diffuseColor.rgb *= mix(vec3(1.0), vec3(0.77, 0.83, 0.94), shade * 0.72);`);
  };
  mat.customProgramCacheKey = () => 'sky|' + key;
  return mat;
}
const shadowed = (o, cast = true, receive = true) => { o.castShadow = cast; o.receiveShadow = receive; return o; };

// 複数のジオメトリを1つにまとめる（頂点カラー付き）
function merge(parts) {
  const pos = [], nor = [], col = [];
  // soft: 葉のかたまり。丸い法線を中心 [x,y,z] から外向きに寄せて、全体で1つのふんわりした陰にする
  // tint: 高さ y → 明るさ。葉の下を暗く、上を明るくする
  for (const { geo, color, matrix, soft, tint } of parts) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    if (matrix) g.applyMatrix4(matrix);
    if (!soft) g.computeVertexNormals();
    const c = new THREE.Color(color);
    const p = g.attributes.position.array, n = g.attributes.normal.array;
    for (let i = 0; i < p.length; i += 3) {
      pos.push(p[i], p[i + 1], p[i + 2]);
      if (soft) {
        const v = [0, 1, 2].map((k) => p[i + k] - soft[k]), l = Math.hypot(...v) || 1;
        const m = v.map((d, k) => d / l * 0.36 + n[i + k] * 0.64), s = Math.hypot(...m) || 1;
        nor.push(m[0] / s, m[1] / s, m[2] / s);
      } else nor.push(n[i], n[i + 1], n[i + 2]);
      const t = tint ? tint(p[i + 1], p[i], p[i + 2]) : 1;
      col.push(c.r * t, c.g * t, c.b * t);
    }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return out;
}
// 葉のかたまり：ふちが少しもこもこした球
function leafBall(detail) {
  const g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = 1 + 0.055 * Math.sin(x * 5.3 + y * 3.1) * Math.sin(z * 4.7 - y * 5.9 + 1.3) + 0.04 * Math.sin(x * 8.1 - z * 6.7);
    p.setXYZ(i, x * k, y * k, z * k);
  }
  return g;
}
// balls: [x, y, z, 大きさ, たての比, 色]。まとめて1本分の葉にする
function canopy(balls, detail, low, high, dark = 0.7) {
  const mid = [0, (low + high) / 2 - (high - low) * 0.12, 0], ball = leafBall(detail);
  return balls.map(([x, y, z, s, k = 0.9, color = '#ffffff'], own) => ({
    geo: ball, color, matrix: M(x, y, z, s, s * k, s, x * 7 + z * 3), soft: mid,
    tint: (vy, vx, vz) => {
      // かたまり同士の境目は、少し暗くして葉の重なりを見せる
      let gap = 1;
      balls.forEach(([bx, by, bz, bs, bk = 0.9], i) => { if (i !== own) gap = Math.min(gap, Math.hypot(vx - bx, (vy - by) / bk, vz - bz) / bs - 1); });
      return (dark + (1.08 - dark) * smooth(low, high, vy)) * (0.74 + 0.26 * smooth(-0.02, 0.3, gap));
    },
  }));
}
const M = (x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, ry = 0) => new THREE.Matrix4().compose(
  new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), new THREE.Vector3(sx, sy, sz));

// ---------------------------------------------------------------------
// 島の起伏に沿う小さな石や斑点。地形の乱数列とは独立させる。
function soilTexture() {
  const tex = canvasTexture('soil', 512, 512, (g, w) => {
    const rnd = mulberry32(314);
    g.fillStyle = '#fff'; g.fillRect(0, 0, w, w);
    for (let i = 0; i < 1400; i++) {
      const x = 10 + rnd() * (w - 20), y = 10 + rnd() * (w - 20);
      const size = i < 80 ? 3 + rnd() * 6 : rnd() * 2;
      g.fillStyle = i < 80 ? '#76629c23' : '#61507919';
      g.beginPath(); g.ellipse(x, y, size, size * 0.55, rnd() * 3, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#ffffffbb'; g.fillRect(x - size / 2, y - size * 0.4, size, 1.5);
    }
  });
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

// 星図を象ったモザイク。石の色・縁の光・噴水の接地影を一枚に焼く。
function plazaTexture(village) {
  return canvasTexture('plaza:' + village, 1536, 1536, (g, w) => {
    const tau = Math.PI * 2, rnd = mulberry32(17);
    const blue = village ? '#6ac3b7' : '#89a4da', pale = village ? '#cbf2de' : '#d8e3ff';
    const ring = (r, width, color) => {
      g.lineWidth = width; g.strokeStyle = color;
      g.beginPath(); g.arc(0, 0, r, 0, tau); g.stroke();
    };
    g.translate(w / 2, w / 2);
    g.fillStyle = '#cfbfd2'; g.fillRect(-768, -768, w, w);
    const stones = ['#fff5ea', '#f9f1ed', '#faf5fc', '#ffefd9', '#f6eaf0'];
    for (let r = 90; r < 738; r += 54) {
      const n = Math.round(tau * r / 84);
      for (let i = 0; i < n; i++) {
        const a = tau * i / n + r, b = a + tau / n;
        g.beginPath(); g.arc(0, 0, r, a, b); g.arc(0, 0, r + 54, b, a, true); g.closePath();
        g.fillStyle = stones[Math.floor(rnd() * stones.length)]; g.fill();
        g.lineWidth = 3; g.strokeStyle = '#c6b4c99c'; g.stroke();
        g.beginPath(); g.arc(0, 0, r + 4, a, b); g.strokeStyle = '#ffffffcd'; g.stroke();
      }
    }
    const gold = '#f3c67d';
    for (const [r, width] of [[230, 24], [570, 12], [724, 50]]) {
      ring(r, width + 12, gold); ring(r, width + 5, '#fffdf4'); ring(r, width, blue);
    }
    ring(755, 10, '#fffaf2'); ring(620, 3, gold);
    for (let i = 1; i <= 64; i++) {
      g.rotate(tau / 64);
      g.fillStyle = '#fff7d8'; g.beginPath();
      g.moveTo(0, 706); g.lineTo(9, 724); g.lineTo(0, 742); g.lineTo(-9, 724); g.fill();
      if (i % 4) continue;
      const tip = i % 8 ? 395 : 548;
      g.beginPath(); g.moveTo(-51, 229); g.lineTo(0, tip); g.lineTo(51, 229);
      g.fillStyle = pale; g.fill(); g.strokeStyle = gold; g.lineWidth = 4; g.stroke();
      g.beginPath(); g.moveTo(0, 230); g.lineTo(0, tip - 12); g.lineTo(48, 230); g.fillStyle = blue; g.fill();
      g.beginPath(); g.moveTo(0, 573); g.lineTo(12, 608); g.lineTo(42, 620);
      g.lineTo(12, 632); g.lineTo(0, 667); g.lineTo(-12, 632); g.lineTo(-42, 620); g.lineTo(-12, 608);
      g.closePath(); g.fillStyle = blue; g.fill(); g.stroke();
    }
    const shadow = g.createRadialGradient(0, 0, 166, 0, 0, 253);
    shadow.addColorStop(0, '#44356899'); shadow.addColorStop(1, '#44356800');
    g.fillStyle = shadow; g.fillRect(-256, -256, 512, 512);
  });
}

// レー国の広場と舞踏宮。時計の外周には「拾参時」を示す13個の数字を刻む。
function clockFace(hall) {
  return canvasTexture('clock:' + hall, 1536, 1536, (g, w) => {
    const tau = Math.PI * 2, gold = '#ffdc99', light = hall ? '#fc97aa' : '#b3d8ff';
    const band = (r, width, color) => {
      g.strokeStyle = color; g.lineWidth = width;
      g.beginPath(); g.arc(0, 0, r, 0, tau); g.stroke();
    };
    g.translate(w / 2, w / 2);
    g.fillStyle = hall ? '#432646' : '#292749'; g.fillRect(-768, -768, w, w);
    g.save(); g.rotate(Math.PI / 4);
    for (let i = -10; i < 10; i++) for (let j = -10; j < 10; j++) {
      g.fillStyle = (i + j) % 2 ? (hall ? '#73435f' : '#535489') : (hall ? '#612c53' : '#474575');
      g.fillRect(i * 110, j * 110, 108, 108);
    }
    g.restore();
    const grad = g.createRadialGradient(0, 0, 0, 0, 0, 585);
    grad.addColorStop(0, hall ? '#bc4368' : '#796eb6'); grad.addColorStop(1, '#230f3755');
    g.fillStyle = grad; g.beginPath(); g.arc(0, 0, 585, 0, tau); g.fill();
    band(669, 158, hall ? '#46213d' : '#282548');
    for (const r of [180, 196, 465, 566, 590, 737, 757]) band(r, r === 590 ? 10 : 4, gold);
    band(214, 8, light); band(550, 6, light);
    for (let i = 0; i < 13; i++) {
      g.save(); g.rotate(tau * i / 13);
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = 'bold 60px Georgia, serif';
      g.fillStyle = gold;
      g.fillText(['XIII','I','II','III','IV','V','VI','VII','VIII','IX','X','XI','XII'][i], 0, -670);
      g.beginPath(); g.moveTo(0, -530); g.lineTo(20, -492); g.lineTo(0, -454); g.lineTo(-20, -492); g.fill();
      g.beginPath(); g.moveTo(0, -220); g.bezierCurveTo(-130, -340, -40, -393, 0, -455);
      g.bezierCurveTo(40, -393, 130, -340, 0, -220); g.closePath();
      g.strokeStyle = light; g.lineWidth = 4; g.stroke();
      g.fillStyle = light + '42'; g.fill();
      g.rotate(tau / 26); g.fillStyle = gold; g.fillRect(-3, -699, 6, 60);
      g.beginPath(); g.arc(0, -400, 10, 0, tau); g.fill();
      g.restore();
    }
    band(121, 14, gold); band(96, 4, light);
    g.fillStyle = gold; g.beginPath();
    for (let i = 0; i < 16; i++) {
      const a = tau * i / 16, r = i % 2 ? 30 : 85;
      g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    g.fill();
  });
}

// 尖塔や街灯を素材ごとにまとめ、島全体の描画回数を抑える。
function buildMoonLandmarks(group, def, heightAt, addObstacle, anims) {
  const solid = [], lamps = [], glows = [];
  const add = (geo, color, x, y, z, lit = false) =>
    (lit ? lamps : solid).push({ geo, color, matrix: M(x, heightAt(x, z) + y, z) });
  const gold = '#ffd58c', ink = '#32274e', rose = '#b34073';
  const cyl = (x, y, z, r, h, color) => add(new THREE.CylinderGeometry(r, r * 1.04, h, 16), color, x, y, z);
  const lamp = (x, z, y, size, color) => {
    add(new THREE.OctahedronGeometry(size).scale(1, 1.56, 1), color, x, y, z, true);
    glows.push(x, heightAt(x, z) + y, z);
  };
  function tower(x, z, h, r) {
    cyl(x, h / 2 - 0.2, z, r, h + 0.4, '#655589');
    for (const y of [0.45, h - 0.4]) cyl(x, y, z, r * 1.1, 0.3, gold);
    add(new THREE.ConeGeometry(r * 1.25, r * 2.5, 16), rose, x, h + r * 1.25, z);
    lamp(x, z, h + r * 2.5 + 0.4, 0.4, gold);
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4;
      const window = new THREE.BoxGeometry(r * 0.39, h * 0.34, 0.24).rotateY(a);
      add(window, '#ffce84', x + r * Math.sin(a), h * 0.64, z + r * Math.cos(a), true);
    }
    addObstacle(x, z, r * 1.07);
  }
  if (def.theme === 'moon') {
    for (const side of [-1, 1]) {
      for (const [x, z, h, r] of [[6,-46,16,3],[13,-44,11,3],[21,-41,8,2.4],
        [30,-23,6,3],[35,-12,7,3],[27,19,6,3],[17,27,7,3]]) tower(x * side, z, h, r);
    }
    tower(0, -48, 21, 3.4);
    for (const [r, y, h, color] of [[3.45,0.15,0.3,ink],[3.3,0.34,0.1,gold],[3,0.47,0.18,rose],[2.8,0.62,0.16,ink]]) cyl(0,y,0,r,h,color);
    addObstacle(0, 0, 3.45);
    // 星空を抱く金の三日月
    const arc = new THREE.Shape();
    arc.moveTo(0.85, 2.22);
    arc.bezierCurveTo(-3.6, 2.84, -3.5, -2.65, 0, -2.35);
    arc.quadraticCurveTo(1.7, -2.22, 2.23, -0.58);
    arc.bezierCurveTo(-0.5, -2.68, -2.05, 1.55, 0.85, 2.22);
    const moon = new THREE.Mesh(new THREE.ExtrudeGeometry(arc, { depth: 0.34, bevelSize: 0.075, bevelThickness: 0.1, bevelSegments: 3 }),
      toon('#ffd982', { emissive: '#ffab43', emissiveIntensity: 0.5 }));
    moon.scale.setScalar(0.86); moon.rotation.x = -0.58; moon.position.set(0, 2.56, 0.34); group.add(moon);
    anims.push(t => { moon.position.y = 2.56 + Math.sin(t * 1.4) * 0.1; });
    lamp(0.56, -0.05, 2.98, 0.49, '#ff99c6');
    for (let i = 0; i < 10; i++) {
      const a = Math.PI * 2 * i / 10;
      lamp(Math.cos(a) * 2.53, Math.sin(a) * 2.53, 1.01, 0.16, '#ffecaf');
    }
  } else if (def.theme === 'ballroom') {
    for (const side of [-1, 1]) {
      for (let z = -33; z <= 30; z += 9) {
        const x = side * 20;
        cyl(x, 3.7, z, 0.9, 7.4, ink);
        for (const y of [0.4, 6.9]) cyl(x, y, z, 1.18, 0.56, gold);
        lamp(x, z, 8.4, 0.73, '#ff9bad');
        addObstacle(x, z, 1.2);
      }
    }
    const floor = new THREE.Mesh(new THREE.CircleGeometry(19, 100), new THREE.MeshBasicMaterial({ map: clockFace(true) }));
    floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0.09, -17); group.add(floor);
    const rug = new THREE.Mesh(new THREE.PlaneGeometry(8, 36), new THREE.MeshBasicMaterial({ map: canvasTexture('carpet', 256, 512, g => {
      g.fillStyle = '#862a53'; g.fillRect(0, 0, 256, 512);
      g.fillStyle = gold;
      for (const x of [6, 18, 235, 247]) g.fillRect(x, 0, 3, 512);
      for (let y = 32; y < 512; y += 64) {
        g.beginPath(); g.moveTo(128,y-18); g.lineTo(137,y); g.lineTo(128,y+18); g.lineTo(119,y); g.fill();
      }
    }) }));
    rug.rotation.x = -Math.PI / 2; rug.position.set(0, 0.07, 18); group.add(rug);
  } else if (def.theme === 'lantern') {
    // 森の中央から北西の舞踏宮へ、灯籠を道しるべに並べる。
    for (let i = 0; i <= 6; i++) for (const side of [-1, 1]) {
      const x = -6 * i - 4 + side * 2.8, z = -6 * i - 4 - side * 2.8;
      cyl(x, 0.76, z, 0.17, 1.65, ink);
      cyl(x, 1.55, z, 0.53, 0.16, gold);
      lamp(x, z, 2.13, 0.44, '#ffc671');
      add(new THREE.ConeGeometry(0.76, 0.6, 6), ink, x, 2.97, z);
      addObstacle(x, z, 0.34);
    }
  } else if (def.theme === 'scarlet') {
    for (let i = 0; i < 10; i++) {
      const a = Math.PI * 2 * (i + 0.28) / 10;
      const x = Math.cos(a) * 13, z = Math.sin(a) * 13;
      const h = 3.3 + i % 3;
      add(new THREE.CylinderGeometry(0.48, 1.15, h, 5), ink, x, h / 2, z);
      cyl(x, h, z, 0.7, 0.25, gold);
      lamp(x, z, h + 1.55, 0.87, '#ff5476');
      addObstacle(x, z, 1.05);
    }
  }
  if (solid.length) group.add(new THREE.Mesh(merge(solid), toon('#ffffff', { vertexColors: true })));
  if (lamps.length) {
    group.add(new THREE.Mesh(merge(lamps), new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(1.6, 1.4, 1.4) })));
    const points = new THREE.BufferGeometry();
    points.setAttribute('position', new THREE.Float32BufferAttribute(glows, 3));
    group.add(new THREE.Points(points, new THREE.PointsMaterial({ color: '#ffad79', map: glowTexture(), size: 7, transparent: true, depthWrite: false, opacity: 0.63, blending: THREE.AdditiveBlending })));
  }
}

// 星の市。天幕と品物は売り場ごとに結合し、遠くの町でも描画回数を増やさない。
function marketStand(g, kind, accent) {
  const parts = [];
  const timber = '#754360', gold = '#ffd068', ivory = '#fff1ce';
  const box = (x,y,z,w,h,d,color,pitch = 0) => parts.push({
    geo: new THREE.BoxGeometry(w,h,d).rotateX(pitch), color, matrix: M(x,y,z),
  });
  const bead = (x,y,z,w,h,d,color) => parts.push({
    geo: new THREE.IcosahedronGeometry(1,1), color, matrix:M(x,y,z,w,h,d),
  });
  const jewel = (x,y,z,r,color) => parts.push({
    geo: new THREE.OctahedronGeometry(1), color, matrix:M(x,y,z,r,r*1.55,r),
  });
  box(0,.53,0,3.55,1.06,1.35,timber);
  for(let i=-4;i<=4;i++) box(i*.382,.57,.68,.36,.83,.07, i%2 ? '#d58867' : '#edaa79');
  box(0,.16,0,3.65,.19,1.52,timber);
  box(0,1.08,.05,3.87,.17,1.85,gold);
  box(0,1.18,.05,3.94,.14,1.88,'#a75754');
  box(0,1.23,.39,1.06,.07,1.36,accent);
  box(0,.82,.99,1.06,.76,.09,accent);
  box(0,.47,1.01,1.06,.06,.11,gold);
  jewel(0,.8,1.06,.18,ivory);
  for(const side of [-1,1]) {
    const x=1.66*side;
    box(x,1.94,-.69,.14,3.88,.16,timber);
    for(const y of [1.45,3.42,3.74]) box(x,y,-.69,.21,.11,.22,gold);
    jewel(x,3.94,-.69,.14,gold);
    box(x,2.76,.08,.05,.5,.05,timber);
    bead(x,2.42,.08,.21,.27,.21,'#ffdf88');
    for(const y of [2.17,2.67]) box(x,y,.08,.22,.08,.22,gold);
    box(x,.32,.78,.65,.58,.53,'#be6d53');
    box(x,.58,.78,.75,.12,.64,gold);
    for(let i=-1;i<=1;i++) {
      const h = i===0?.94:.79;
      bead(x+i*.21,h-.16,.78,.24,.23,.23,'#43b485');
      bead(x+i*.21,h,.83,.142,.14,.14,i===0?ivory:accent);
      bead(x+i*.21,h+.08,.89,.07,.07,.07,gold);
    }
  }
  // 弧を描く縞のひさし。視点側は浅く、商品を隠さない。
  for (let i=-4; i<=4; i++) {
    const x = i*.472, c = i%2 ? ivory : accent;
    box(x,3.16,-1.22,.473,.12,1.28,c,-.64);
    box(x,3.29,-.4,.473,.12,.8,c,.61);
    box(x,3.01,.13,.473,.13,.5,c,.27);
    bead(x,2.93,.35,.236,.24,.082,c);
    bead(x,2.78,.41,.045,.045,.045,gold);
  }
  box(0,3.57,-.73,4.4,.12,.14,gold);
  for (let i=-1;i<=1;i++) {
    const x=i*1.02, z=.79;
    const color=['#5ae1c4','#fd699b','#81baff'][i+1];
    if (kind==='bank') {
      box(x,1.48,z,.8,.42,.56,'#ae644a');
      bead(x,1.69,z,.42,.19,.29,'#783953');
      for(const j of [-1,1]) box(x+j*.27,1.53,z,.085,.51,.6,gold);
      box(x,1.57,z+.3,.14,.2,.05,gold);
    } else if(kind==='craft') {
      bead(x,1.51,z,.28,.3,.28,color);
      box(x,1.81,z,.22,.17,.22,ivory);
      box(x,1.94,z,.24,.11,.24,timber);
      bead(x-.1,1.65,z+.21,.065,.08,.05,'#fff');
    } else if(kind==='shop') {
      box(x,1.37,z,.91,.19,.67,'#efbb7c');
      for(let j=-1;j<=1;j++) bead(x+j*.25,1.55,z,.14,.16,.16,['#ff4763','#aae352','#ffbc31'][i+1]);
      bead(x,1.74,z-.04,.16,.16,.16,['#ff4763','#aae352','#ffbc31'][i+1]);
    } else {
      box(x,1.36,z,.55,.15,.55,gold);
      jewel(x,1.77,z,i?.24:.32,color);
      jewel(x-.1,1.83,z+.145,.07,ivory);
    }
  }
  g.add(shadowed(new THREE.Mesh(merge(parts),toon('#ffffff',{vertexColors:true}))));
}

// 目地と面取りのある石畳。地形と同じ面に描くので坂道でも浮かない。
function paving() {
  const tex=canvasTexture('paving',512,512,(ctx,w)=>{
    const rng=mulberry32(420);
    ctx.fillStyle='#b7a4ac'; ctx.fillRect(0,0,w,w);
    for(let j=0;j<10;j++) for(let i=0;i<7;i++) {
      const x=(i+.5*(j%2))*w/7, y=j*w/10;
      const shade=230+Math.floor(rng()*25);
      for(const ox of [0,-w]) {
        if(x+ox+w/7<0) continue;
        for(const [dy,c] of [[2,'#beafb5'],[0,'#fff'],[2,'rgb('+shade+','+(shade-2)+','+(shade-4)+')']]) {
          ctx.fillStyle=c;
          ctx.beginPath(); ctx.roundRect(x+ox+1,y+dy+1,w/7-2,w/10-4,6); ctx.fill();
        }
        if((i+3*j)%13===1){
          ctx.fillStyle='#b18d9838';ctx.beginPath();
          const a=x+ox+w/14, b=y+w/20;
          ctx.moveTo(a-8,b);ctx.lineTo(a,b-10);ctx.lineTo(a+8,b);ctx.lineTo(a,b+10);ctx.fill();
        }
      }
    }
  });
  tex.wrapS=tex.wrapT=THREE.RepeatWrapping;
  return tex;
}


export function buildWorld(mapId, quality = 1, opts = {}) {
  const useShadows = opts.shadows !== false;
  const def = MAPS[mapId];
  const meadow = mapId === 'bb_meadow';
  const th = meadow ? { ...THEMES.kurone, flowers: ['#ffca32', '#fff07a', '#fff7b2'], ground: ['#85dba8', '#d7f4a9'] } : THEMES[def.theme];
  const isRay = def.country === 'レー国';
  // 木・岩を避けて配置する島では画質によって当たり判定や採取位置が変わらないようにする。
  const avoidObstacles = isRay || meadow || !!def.sight || !!def.water;
  const density = avoidObstacles ? 1 : (0.5 + quality * 0.5);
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
  if (def.water) segs.push([0, 0, pier.x, pier.z]);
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
    if (def.sight) h *= smooth(14, 25, d);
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
    if (def.water && z < -3) return onPier(x,z);
    const d = Math.hypot(x, z);
    if (d < edgeR(Math.atan2(z, x)) - 2.2) return true;
    return !!onBridge(x, z);
  }
  function heightAt(x, z) {
    if (def.water && onPier(x,z)) return .43;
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
  const cG2 = th.dark ? cG0.clone().multiplyScalar(0.72) : cG0.clone().offsetHSL(0.01, 0.06, -0.09); // 濃いめの草むら
  const cPe = cP.clone().offsetHSL(0, -0.05, -0.1);      // 道のふち
  const pos = [0, islandHeight(0, 0), 0], col = [], idx = [];
  const tmp = new THREE.Color();
  const roads = []; // 頂点ごとの「道の中心からの距離」。道のふちは地面のシェーダーで描く
  function groundColor(x, z, h, terrain = false) {
    const n = noise(x / 16 + 3, z / 16 - 7, 3);
    tmp.copy(cG0).lerp(cG1, clamp(n * 1.3 - 0.15 + h * 0.06, 0, 1));
    const n2 = noise(x / 7 - 11, z / 7 + 4, 2);
    if (n2 < 0.44) tmp.lerp(cG2, smooth(0.44, 0.26, n2) * 0.75);
    const pd = pathDist(x, z);
    if (terrain) { roads.push(def.town ? pd + (0.8 - pd) * smooth(16.4, 14, Math.hypot(x, z)) : pd); return tmp; }
    if (pd < 3.3 && pd > 2.2) tmp.lerp(cPe, 0.18 * (1 - Math.abs(pd - 2.75) / 0.55));
    if (pd < 2.6) tmp.lerp(cP, smooth(2.6, 1.3, pd));
    const edge = def.town ? smooth(16.4,14,Math.hypot(x,z)) : 0;
    tmp.lerp(cP, edge*.85);
    return tmp;
  }
  const c0 = groundColor(0, 0, 0, true); col.push(c0.r, c0.g, c0.b);
  for (let i = 1; i <= NR; i++) {
    const f = Math.pow(i / NR, 0.9);
    for (let j = 0; j < NS; j++) {
      const a = (j / NS) * Math.PI * 2;
      const r = f * edgeR(a);
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      const h = islandHeight(x, z);
      pos.push(x, h, z);
      const c = groundColor(x, z, h, true); col.push(c.r, c.g, c.b);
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
  const uv = [];
  for (let i = 0; i < pos.length; i += 3) uv.push(pos[i] / 10, pos[i + 2] / 10);
  topGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  const topMat = new THREE.MeshLambertMaterial({ vertexColors: true, map: soilTexture() });
  topGeo.setAttribute('aPath', new THREE.Float32BufferAttribute(roads, 1));
  setAir(th, opts);
  groundLight(topMat, {
    path: th.path, stone: def.town ? paving() : null,
    kind: ['ice'].includes(th.tree) ? 'snow' : def.theme === 'ballroom' ? 'tile' : th.lava ? 'lava' : def.theme.startsWith('cave') ? 'rock' : 'grass',
  });
  const cloudy = !th.dark && quality > .5 && !opts.reduceMotion;
  if (cloudy) addCloudShade(topMat);
  const top = new THREE.Mesh(topGeo, topMat); top.name = 'ground';
  top.receiveShadow = true;
  group.add(top); disposables.push(topGeo, topMat);

  // 町の広場：石だたみの円盤（地面に少しだけ浮かせて置く）
  if (def.town) {
    const pg = new THREE.CircleGeometry(14.5, 128);
    const pm = new THREE.MeshLambertMaterial({ map: def.town === 'moon' ? clockFace(false) : plazaTexture(def.town === 'village') });
    const plaza = new THREE.Mesh(pg, pm);
    plaza.rotation.x = -Math.PI / 2; plaza.position.y = islandHeight(0, 0) + 0.04; plaza.receiveShadow = true;
    group.add(plaza); disposables.push(pg, pm);
  }

  // ---- 島の裏側（崖） ----
  {
    const K = 7, depth = R * 0.55;
    const cc0 = new THREE.Color(th.cliff[0]), cc1 = new THREE.Color(th.cliff[1]);
    const mist = new THREE.Color(th.seaShade || th.sea); // 下へいくほど雲にとけこむ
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
        const c = cc0.clone().lerp(cc1, t).lerp(mist, smooth(0.35, 1, t) * 0.6); c2.push(c.r, c.g, c.b);
      }
    }
    p2.push(0, -2.2 - depth * 1.08, 0); const cTip = cc1.clone().lerp(mist, 0.6); c2.push(cTip.r, cTip.g, cTip.b);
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
    // ふちの草のひさし（崖の上に少しはみ出す芝）
    const lp = [], li = [], lc = [];
    const cl = new THREE.Color(th.ground[0]).offsetHSL(0, 0.04, -0.06);
    for (let j = 0; j < NS2; j++) {
      const a = (j / NS2) * Math.PI * 2, er = edgeR(a);
      lp.push(Math.cos(a) * er * 0.995, 0.12, Math.sin(a) * er * 0.995, Math.cos(a) * er * 1.012, -0.55 - (noise(j * 0.9, 3) * 0.5), Math.sin(a) * er * 1.012);
      lc.push(cl.r, cl.g, cl.b, cl.r * 0.82, cl.g * 0.82, cl.b * 0.82);
    }
    for (let j = 0; j < NS2; j++) { const a = j * 2, b = ((j + 1) % NS2) * 2; li.push(a, b, a + 1, b, b + 1, a + 1); }
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.Float32BufferAttribute(lp, 3));
    lg.setAttribute('color', new THREE.Float32BufferAttribute(lc, 3));
    lg.setIndex(li); lg.computeVertexNormals();
    const lm = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    if (!th.dark && def.theme !== 'glacier') group.add(new THREE.Mesh(lg, lm));
    disposables.push(lg, lm);
  }

  // ---- 障害物（当たり判定） ----
  const obstacles = [];
  const CELL = 10;
  const grid = new Map();
  function addObstacle(x, z, r) {
    const o = { x, z, r };
    obstacles.push(o);
    // となりのマスから近づいても当たるように、キャラの半径ぶん広めに登録する
    const q = r + 2.2;
    const x0 = Math.floor((x - q) / CELL), x1 = Math.floor((x + q) / CELL);
    const z0 = Math.floor((z - q) / CELL), z1 = Math.floor((z + q) / CELL);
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
    if (def.water && z < .5 && !(def.water === 'river' && z < -28)) return false;
    if (d > edgeR(Math.atan2(z, x)) - pad) return false;
    if (pathDist(x, z) < pathPad) return false;
    for (const k of keepOut) if ((x - k.x) ** 2 + (z - k.z) ** 2 < k.r * k.r) return false;
    return true;
  }

  if (def.town === 'moon') keepOut.push({ x: 0, z: -45, r: 24 });
  if (def.sight) keepOut.push({ x: 0, z: 0, r: 16 });
  if (def.theme === 'ballroom') keepOut.push({ x: 0, z: -17, r: 23 });

  // ---- 木 ----
  const treeKind = th.tree;
  const nTrees = Math.round((R * R / 120) * (def.treeDensity ?? 1) * (def.town ? 0.35 : 1) * density);
  const trees = [];
  for (let tries = 0; trees.length < nTrees && tries < nTrees * 30; tries++) {
    const a = rng() * Math.PI * 2, r = Math.sqrt(rng()) * R;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (!freeSpot(x, z, 4.5, def.sight ? 5.8 : 3.2)) continue;
    let ok = true;
    for (const t of trees) if ((t.x - x) ** 2 + (t.z - z) ** 2 < 16) { ok = false; break; }
    if (!ok) continue;
    trees.push({ x, z, s: 0.8 + rng() * 0.7, c: Math.floor(rng() * th.treeColors.length), ry: rng() * 6.28 });
  }
  if (trees.length) {
    // 木の根元の陰。影を切っても足元に残るように頂点色に反映する。
    const colors = topGeo.attributes.color;
    for (let i = 0; i < colors.count; i++) {
      let shade = 0;
      for (const t of trees) {
        const d2 = (pos[i * 3] - t.x) ** 2 + (pos[i * 3 + 2] - t.z) ** 2;
        shade = Math.max(shade, 1 - d2 / (12 * t.s * t.s));
      }
      if (shade) colors.setXYZ(i, colors.getX(i) * (1 - 0.45 * shade), colors.getY(i) * (1 - 0.3 * shade), colors.getZ(i) * (1 - 0.16 * shade));
    }
    const geo = treeGeometry(treeKind, quality);
    const cave = def.theme.startsWith('cave');
    const mat = toon(0xffffff, { vertexColors: true, ...(cave ? { emissive: 0x2a2060 } : {}), gem: ['ice', 'crystal'].includes(treeKind) });
    if (!cave && !['ice', 'spire', 'charred'].includes(treeKind)) addSway(mat, 0.035, 1.6);
    const inst = shadowed(new THREE.InstancedMesh(geo, mat, trees.length));
    const dummy = new THREE.Object3D();
    trees.forEach((t, i) => {
      dummy.position.set(t.x, heightAt(t.x, t.z) - 0.1, t.z);
      dummy.scale.setScalar(t.s); dummy.rotation.set(0, t.ry, 0); dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
      inst.setColorAt(i, new THREE.Color(th.treeColors[t.c]).lerp(new THREE.Color('#ffffff'), 0.16));
      addObstacle(t.x, t.z, 0.7 * t.s);
    });
    group.add(inst); disposables.push(geo, mat);
  }

  // 草原の道しるべ。採取用の柱と違い、小さな結晶が花の間に連なる。
  const meadowCrystals = [];
  if (meadow) {
    const geo = treeGeometry('crystal', quality);
    const mat = toon('#5de1b7', { vertexColors: true, emissive: 0x094337, gem: true });
    const crystals = shadowed(new THREE.InstancedMesh(geo, mat, 24));
    const dummy = new THREE.Object3D();
    for (let i = 0; i < 24; i++) {
      const x = (i % 2 ? 1 : -1) * (4.5 + 1.3 * Math.sin(i * 2.1));
      const z = (i - 11.5) * 5.5;
      meadowCrystals.push({ x, z });
      dummy.position.set(x, heightAt(x, z), z);
      dummy.scale.setScalar(0.4 + 0.1 * Math.cos(i * 2.3));
      dummy.rotation.y = i * 2.4;
      dummy.updateMatrix();
      crystals.setMatrixAt(i, dummy.matrix);
    }
    group.add(crystals); disposables.push(geo, mat);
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
    const bush = merge(canopy([[0, 0, 0, 0.92, 0.95], [0.62, -0.16, 0.24, 0.62], [-0.58, -0.2, -0.2, 0.66], [0.05, -0.22, -0.62, 0.55]], quality > 0.5 ? 2 : 1, -0.6, 0.85, 0.72));
    const rock = new THREE.DodecahedronGeometry(1, 0);
    const mb = toon(0xffffff, { vertexColors: true });
    const mr = toon(th.rock, { flatShading: true });
    const bushes = pts.filter((p) => !p.rock), rocks = pts.filter((p) => p.rock);
    const ib = shadowed(new THREE.InstancedMesh(bush, mb, Math.max(1, bushes.length)));
    const ir = shadowed(new THREE.InstancedMesh(rock, mr, Math.max(1, rocks.length)));
    const d = new THREE.Object3D();
    const bushCol = new THREE.Color(th.ground[0]).lerp(new THREE.Color(th.treeColors[0]), 0.5);
    bushes.forEach((p, i) => { d.position.set(p.x, heightAt(p.x, p.z) + 0.4 * p.s, p.z); d.scale.set(p.s * 1.3, p.s, p.s * 1.3); d.rotation.set(0, p.ry, 0); d.updateMatrix(); ib.setMatrixAt(i, d.matrix); ib.setColorAt(i, bushCol.clone().offsetHSL(0, 0, (i % 5) * 0.02)); });
    rocks.forEach((p, i) => { d.position.set(p.x, heightAt(p.x, p.z) + 0.3 * p.s, p.z); d.scale.set(p.s, p.s * 0.8, p.s); d.rotation.set(p.ry, p.ry, 0); d.updateMatrix(); ir.setMatrixAt(i, d.matrix); });
    group.add(ib, ir); disposables.push(bush, rock, mb, mr);
  }

  // ---- 岩・花 ----
  if (def.theme !== 'ballroom') {
    const nR = Math.round(R * R / 500 * density);
    const rock = new THREE.DodecahedronGeometry(1, 0);
    const mr = toon(th.rock, { flatShading: true });
    const ir = shadowed(new THREE.InstancedMesh(rock, mr, Math.max(1, nR)));
    const d = new THREE.Object3D();
    let k = 0;
    for (let tries = 0; k < nR && tries < nR * 20; tries++) {
      const a = rng() * 6.28, r = Math.sqrt(rng()) * R, x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (!freeSpot(x, z, 4, def.sight ? 5.8 : 3.2)) continue;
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
    // 進路を空けながら道の両脇に花の群生を作る。配置判定や敵の出現位置には影響しない。
    if ((!th.dark && def.theme !== 'glacier') || def.theme === 'dusk' || def.theme === 'lantern') {
      const fr = mulberry32(def.seed + 98);
      for (let i = 0; i < R * R * (def.theme === 'dusk' ? 0.4 : 0.14) * quality; i++) {
        const x = (fr() * 2 - 1) * R, z = (fr() * 2 - 1) * R;
        if (def.water && z < -2) continue;
        if (Math.hypot(x, z) > R - 6 || (def.town && Math.hypot(x, z) < 16)) continue;
        const d = pathDist(x, z);
        if (d < 3 || (d > 7 && fr() > (def.theme === 'dusk' ? 0.68 : 0.25))) continue;
        cc.set(th.flowers[Math.floor(fr() * th.flowers.length)]);
        for (let j = 0; j < 5; j++) {
          const a = j * 2.4, radius = 0.25 * j;
          const px = x + Math.cos(a) * radius, pz = z + Math.sin(a) * radius;
          fp.push(px, heightAt(px, pz) + 0.19, pz); fc.push(cc.r, cc.g, cc.b);
        }
      }
    }
    if (meadow) {
      // 結晶の根元を囲う小さな花輪。地形・戦闘用の乱数とは分ける。
      for (const { x, z } of meadowCrystals) {
        for (let i = 0; i < 18; i++) {
          const a = i * 2.4, r = 0.65 + (i % 5) * 0.23;
          const px = x + r * Math.cos(a), pz = z + r * Math.sin(a);
          fp.push(px, heightAt(px, pz) + 0.2, pz);
          cc.set(th.flowers[i % th.flowers.length]); fc.push(cc.r, cc.g, cc.b);
        }
      }
    }
    const fgeo = new THREE.BufferGeometry();
    fgeo.setAttribute('position', new THREE.Float32BufferAttribute(fp, 3));
    fgeo.setAttribute('color', new THREE.Float32BufferAttribute(fc, 3));
    const fmat = new THREE.PointsMaterial({ size: def.theme === 'dusk' ? 1.6 : 1.12, map: flowerTexture(), vertexColors: true, transparent: true, alphaTest: 0.4, depthWrite: true });
    group.add(new THREE.Points(fgeo, fmat)); disposables.push(fgeo, fmat);
  }

  // ---- 草のふさ（風でそよぐ） ----
  if ((!th.dark && def.theme !== 'glacier') || def.theme === 'dusk' || def.theme === 'lantern') {
    if (!def.water && quality > .5) groundLeaves(group, def, th, heightAt, edgeR, pathDist, noise, cloudy);
    const gr = mulberry32(def.seed + 31);
    const nG = Math.round(R * R * 0.78 * quality * (def.town ? 0.35 : 1));
    const list = [];
    for (let tries = 0; list.length < nG && tries < nG * 6; tries++) {
      const a = gr() * 6.28, r = Math.sqrt(gr()) * R, x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (def.water && z < -2) continue;
      if (r > edgeR(a) - 2.6 || (def.town && r < 15) || pathDist(x, z) < 2.4) continue;
      if (noise(x / 11 - 40, z / 11 + 7) < 0.38) continue; // まとまって生える
      list.push([x, z, 0.42 + gr() * 0.75, gr() * 6.28]);
    }
    if (list.length) {
      const geo = grassGeometry();
      const mat = grassLight(addSway(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), 0.16, 0.0), 0.9);
      if (cloudy) addCloudShade(mat);
      const inst = new THREE.InstancedMesh(geo, mat, list.length);
      inst.receiveShadow = true;
      const d = new THREE.Object3D();
      const cc = new THREE.Color();
      list.forEach(([x, z, s, ry], i) => {
        const h = heightAt(x, z);
        d.position.set(x, h - 0.02, z); d.scale.set(s, s * (0.8 + (i % 7) * 0.06), s); d.rotation.set(0, ry, 0); d.updateMatrix();
        inst.setMatrixAt(i, d.matrix);
        cc.copy(groundColor(x, z, h)).offsetHSL(0.01, 0.05, -0.04);
        inst.setColorAt(i, cc);
      });
      group.add(inst); disposables.push(geo, mat);
    }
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
    const deck = shadowed(new THREE.Mesh(new THREE.BoxGeometry(len, 0.35, ex.width), new THREE.MeshLambertMaterial({ map: deckTex })));
    deck.position.set((ex.start + ex.end) / 2, 0.15, 0);
    g.add(deck);
    const postGeo = new THREE.CylinderGeometry(0.14, 0.18, 1.3, 6);
    const postMat = toon('#ffffff');
    const capMat = toon(ZONE_COLORS[MAPS[ex.to]?.zone] || '#ffd9ec', { emissive: ZONE_COLORS[MAPS[ex.to]?.zone] || '#ffd9ec', emissiveIntensity: 0.35 });
    const capGeo = new THREE.SphereGeometry(0.2, 10, 8);
    for (let s = ex.start + 1; s < ex.end; s += 3.2) for (const side of [-1, 1]) {
      const p = shadowed(new THREE.Mesh(postGeo, postMat)); p.position.set(s, 0.8, side * (ex.width / 2 - 0.2)); g.add(p);
      const cap = new THREE.Mesh(capGeo, capMat); cap.position.set(s, 1.52, side * (ex.width / 2 - 0.2)); g.add(cap);
    }
    for (const side of [-1, 1]) {
      const rail = shadowed(new THREE.Mesh(new THREE.BoxGeometry(len - 2, 0.12, 0.12), toon('#ffd9ec')));
      rail.position.set((ex.start + ex.end) / 2, 1.35, side * (ex.width / 2 - 0.2)); g.add(rail);
    }
    // 進む向きを示す光る矢印（順番に光って「こっちだよ」と案内する）
    const arrowTex = canvasTexture('chevron', 128, 128, (c) => {
      c.strokeStyle = '#ffffff'; c.lineWidth = 22; c.lineCap = 'round'; c.lineJoin = 'round';
      c.beginPath(); c.moveTo(40, 22); c.lineTo(88, 64); c.lineTo(40, 106); c.stroke();
    });
    const chevrons = [];
    for (let i = 0; i < 4; i++) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 2.2), new THREE.MeshBasicMaterial({ map: arrowTex, color: ZONE_COLORS[MAPS[ex.to]?.zone] || '#bfe0ff', transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
      m.rotation.x = -Math.PI / 2; m.position.set(ex.er + 1.5 + i * 3.6, 0.36, 0); g.add(m); chevrons.push(m);
    }
    anims.push((t) => { chevrons.forEach((m, i) => { const k = (t * 1.2 - i * 0.25) % 1.6; m.material.opacity = k < 0 ? 0 : Math.max(0, Math.sin(Math.min(1, k) * Math.PI)) * 0.9; }); });
    // 渡った先の光の門
    const arch = new THREE.Mesh(new THREE.TorusGeometry(ex.width / 2 + 0.4, 0.28, 8, 24, Math.PI), toon('#ffffff', { emissive: 0x6aa8ff, emissiveIntensity: 0.5 }));
    arch.position.set(ex.warpAt, 0.2, 0); arch.rotation.y = Math.PI / 2; g.add(arch);
    const veil = new THREE.Mesh(new THREE.CircleGeometry(ex.width / 2 + 0.2, 24, 0, Math.PI), curtain('#bfe0ff'));
    veil.position.copy(arch.position); veil.rotation.y = Math.PI / 2; g.add(veil);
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
  if (def.sight) buildSight({ group, def, exits, heightAt, addObstacle, anims, toon, merge, reduceMotion: opts.reduceMotion });
  else if (isRay) buildMoonLandmarks(group, def, heightAt, addObstacle, anims);
  if (def.town === 'castle') buildCastleTown(group, rng, heightAt, addObstacle, freeSpot, anims);
  if (def.town === 'village') buildVillage(group, rng, heightAt, addObstacle, freeSpot, disposables, th);
  if (def.town) {
    // 出口と星門への道の両わきに街灯
    const dirs = [...exits.map((e) => [e.dx, e.dz, 40]), ...(def.gate ? [[def.gate.x, def.gate.z, Math.hypot(def.gate.x, def.gate.z) - 9]] : [])];
    const pts = [];
    for (const [vx, vz, maxR] of dirs) {
      const l = Math.hypot(vx, vz) || 1, ux = vx / l, uz = vz / l;
      for (const r of [17, 29]) {
        if (r > maxR) continue;
        for (const s of [-1, 1]) {
          const x = ux * r - uz * 4 * s, z = uz * r + ux * 4 * s;
          if (!walkable(x, z)) continue;
          if ((def.npcs || []).some((n) => Math.hypot(n.x - x, n.z - z) < 6)) continue;
          pts.push([x, z]);
        }
      }
    }
    addLamps(group, pts, heightAt, def.town === 'village' ? '#9fffd0' : '#ffd9a0', addObstacle);
  }

  // ---- 施設（NPC） ----
  const NPC_LABEL = { chara: ['キャラ所', 'キャラ切替・解放・覚醒'], craft: ['工房', '回復薬づくり'], shop: ['ショップ', '売る・買う'], bank: ['倉庫', '素材をあずける'] };
  const NPC_COLOR = { chara: '#ff9cc8', craft: '#f0b429', shop: '#5fd38a', bank: '#6aa8ff' };
  const npcs = (def.npcs || []).map((n) => {
    const g = new THREE.Group();
    const y = heightAt(n.x, n.z);
    g.position.set(n.x, y, n.z);
    marketStand(g, n.kind, NPC_COLOR[n.kind]);
    const sign = new THREE.Sprite(new THREE.SpriteMaterial({ map: signTexture(NPC_LABEL[n.kind][0], NPC_LABEL[n.kind][1], NPC_COLOR[n.kind], n.kind), depthWrite: false }));
    sign.position.set(0, 5.1, -.65); sign.scale.set(5.4, 1.69, 1); g.add(sign);
    group.add(g);
    addObstacle(n.x, n.z - 0.2, 1.6);
    return { kind: n.kind, x: n.x, z: n.z + 1.8, r: 4.5, label: NPC_LABEL[n.kind][0] };
  });

  if (def.water) {
    buildShore(group, topGeo, def.water, th, anims, merge, toon, opts.reduceMotion);
    npcs.push(pier);
  }

  // ---- 星門 ----
  let gate = null;
  if (def.gate) {
    const { x, z } = def.gate;
    const g = new THREE.Group();
    g.position.set(x, heightAt(x, z), z);
    const base = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.8, 0.6, 24), toon('#ffffff'))); base.position.y = 0.3; g.add(base);
    const step = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.6, 0.3, 24), toon('#efe8ff'))); step.position.y = 0.75; g.add(step);
    const ring = shadowed(new THREE.Mesh(new THREE.TorusGeometry(3, 0.35, 10, 40), toon('#ffd36e', { emissive: 0xffc04a, emissiveIntensity: 0.9 })));
    ring.position.y = 3.8; g.add(ring);
    orbitSparks(g, 0, 3.8, 3.2, '#ffe9a8', 14, anims, 'gate');
    const swirl = new THREE.Mesh(new THREE.CircleGeometry(2.7, 48), vortex('#ffffff', '#b9a2ff', '#5a8cff'));
    swirl.position.y = 3.8; g.add(swirl);
    anims.push((t) => { ring.rotation.z = t * 0.2; });
    const sign = new THREE.Sprite(new THREE.SpriteMaterial({ map: signTexture('星門', 'ほかの国へ', '#c9b6ff', 'gate'), depthWrite: false }));
    sign.position.set(0, 8.2, 0); sign.scale.set(5.4, 1.69, 1); g.add(sign);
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
        const rk = shadowed(new THREE.Mesh(new THREE.DodecahedronGeometry(1.2, 0), toon(th.cliff[0], { flatShading: true })));
        rk.position.set(Math.cos(a) * 3.4, Math.sin(a) * 3.4, 0); rk.scale.set(1, 1.1, 1.3); g.add(rk);
      }
    } else {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(2.6, 0.25, 8, 32), toon('#ffffff', { emissive: 0x9fd8ff, emissiveIntensity: 0.6 }));
      ring.position.y = 2.6; g.add(ring);
    }
    const disc = new THREE.Mesh(new THREE.CircleGeometry(isDun ? 3 : 2.4, 48), isDun ? vortex('#d9b8ff', '#5b3bb8', '#1c1242', { spin: 0.7, dark: true }) : vortex('#ffffff', '#cfeaff', '#7ab8ff'));
    disc.position.y = isDun ? 0.2 : 2.6;
    if (isDun) disc.scale.y = 1;
    g.add(disc);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: isDun ? '#9a7cff' : '#bfe0ff', transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false }));
    glow.position.y = 2.2; glow.scale.setScalar(7); g.add(glow);
    anims.push((t) => { glow.material.opacity = 0.5 + 0.2 * Math.sin(t * 3 + p.x); });
    orbitSparks(g, 0, isDun ? 0.6 : 2.6, isDun ? 2.6 : 2.4, isDun ? '#c9b6ff' : '#dff3ff', 12, anims, isDun ? 'rise' : 'gate');
    const tgt = MAPS[p.to];
    const sign = new THREE.Sprite(new THREE.SpriteMaterial({ map: signTexture(p.label || tgt?.name || p.to, tgt && tgt.zone !== 'safe' ? `Lv${tgt.lv[0]}-${tgt.lv[1]}` : '', isDun ? '#9a7cff' : '#6aa8ff', isDun ? 'dungeon' : 'gate'), depthWrite: false }));
    sign.position.set(0, 6.6, 0); sign.scale.set(5.4, 1.69, 1); g.add(sign);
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
          if (def.water && !walkable(x,z)) continue;
          if (!freeSpot(x, z, 5, 2.5)) continue;
          if (avoidObstacles && obstacles.some(o => Math.hypot(o.x - x, o.z - z) < o.r + 1.6)) continue;
          break;
        }
        const mesh = nodeMesh(nd);
        mesh.position.set(x, heightAt(x, z), z);
        mesh.rotation.y = nr() * 6.28;
        group.add(mesh);
        // 「ここで採れるよ」のきらめき
        const spark = new THREE.Sprite(new THREE.SpriteMaterial({ map: starTexture(), color: new THREE.Color(nd.color).lerp(new THREE.Color('#ffffff'), 0.4).multiplyScalar(1.5), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
        spark.position.set(x, heightAt(x, z) + 2.3, z); spark.scale.setScalar(0.7);
        group.add(spark);
        nodes.push({ id: id++, type: grp.type, def: nd, x, z, charges: 3, max: 3, mesh, spark, ph: nr() * 6.28, respawnAt: 0 });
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
          if (grp.south !== undefined && grp.south !== (z > 0)) continue;
          if (def.water && (z < 6 || Math.hypot(x,z) < 26 || pathDist(x,z)<7)) continue;
          if (def.sight && (Math.hypot(x,z) < 24 || pathDist(x,z) < 5)) continue;
          if (meadow && spawnList.some(o => Math.hypot(o.x - x, o.z - z) < 10)) continue;
          for (const ex of exits) if ((x - ex.inner.x) ** 2 + (z - ex.inner.z) ** 2 < 22 * 22) ok = false;
          for (const p of portals) if ((x - p.x) ** 2 + (z - p.z) ** 2 < 14 * 14 && p.kind === 'exit') ok = false;
          if (avoidObstacles && obstacles.some(o => Math.hypot(o.x - x, o.z - z) < o.r + 1.3)) ok = false;
          if (isRay && def.boss && Math.hypot(x - def.boss.x, z - def.boss.z) < 18) ok = false;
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

  // 雲海
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000), cloudSea(th, quality));
  sea.rotation.x = -Math.PI / 2; sea.position.y = -88; // 雲の絵の下はしより低くして、切れ目を見せない
  group.add(sea); disposables.push(sea.geometry, sea.material);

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
        const b = new THREE.Mesh(new THREE.IcosahedronGeometry(rad * (0.12 + fr() * 0.1), 1), toon(tt.treeColors[k % tt.treeColors.length], { flatShading: true }));
        const aa = fr() * 6.28, rr = fr() * rad * 0.7;
        b.position.set(Math.cos(aa) * rr, 4, Math.sin(aa) * rr); g.add(b);
      }
      g.position.set(Math.cos(f.a) * f.d, -12 + fr() * 30, Math.sin(f.a) * f.d);
      group.add(g);
    }
  }

  // ---- 光 ----
  // 空からのやわらかい光（影の部分は空の色にそまる）＋太陽（影を落とす）
  // three.js r155以降は光の強さがπ倍スケール
  // 影の部分は空の色（青むらさき）にそまるので、影がはっきり見えて色もにごらない
  const hemiI = th.dark ? 1.75 : 1.2;
  const hemi = new THREE.HemisphereLight(new THREE.Color(th.sky[0]).lerp(new THREE.Color('#ffffff'), 0.3), new THREE.Color(th.ground[0]).lerp(new THREE.Color(th.cliff[0]), 0.35), hemiI);
  const sun = new THREE.DirectionalLight(th.light, th.dark ? 1.25 : 2.35);
  const SUN_OFF = new THREE.Vector3(-62, 82, 44);
  sun.position.copy(SUN_OFF);
  const amb = new THREE.AmbientLight(0xffffff, th.dark ? 0.45 : 0.1);
  group.add(hemi, sun, sun.target, amb);
  if (useShadows) {
    sun.castShadow = true;
    const sz = quality >= 1 ? 2048 : 1024;
    sun.shadow.mapSize.set(sz, sz);
    const sc = sun.shadow.camera;
    sc.left = -46; sc.right = 46; sc.top = 46; sc.bottom = -46; sc.near = 10; sc.far = 260;
    sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.05;
    sun.shadow.radius = 3;
  }
  // 影のカメラをプレイヤーに合わせて動かす（影の1マス単位でそろえてチラつきを防ぐ）
  const texel = 92 / (quality >= 1 ? 2048 : 1024);
  function followSun(x, y, z) {
    const sx = Math.round(x / texel) * texel, sz2 = Math.round(z / texel) * texel;
    sun.target.position.set(sx, y, sz2);
    sun.position.set(sx + SUN_OFF.x, y + SUN_OFF.y, sz2 + SUN_OFF.z);
    sun.target.updateMatrixWorld();
  }

  // ---- 光の筋（木もれ日・月あかり） ----
  if (quality > 0.5 && th.weather !== 'wilds' && !th.storm && def.theme !== 'ballroom') {
    const br = mulberry32(def.seed + 411), spots = [];
    const open = (x, z) => walkable(x, z) && Math.hypot(x, z) < R - 9 && !(def.water && z < 1);
    for (let i = 0; i < 400 && spots.length < Math.round(R * R / (th.dark ? 420 : 300)); i++) {
      const a = br() * 6.28, r = Math.sqrt(br()) * R, x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (open(x, z)) spots.push([x, z, 0.9 + br() * 2.1, 15 + br() * 9, br()]);
    }
    const beams = sunbeams(spots, heightAt, new THREE.Color(th.light).lerp(new THREE.Color(th.sky[1]), th.dark ? 0.45 : 0.15), th.dark ? 0.2 : 0.17);
    group.add(beams); disposables.push(beams.geometry, beams.material);
  }

  // ---- 天気（花びら・雪・ほたる・雨・胞子） ----
  const weather = makeWeather(th.weather || def.theme, quality);
  for (const w of weather) { group.add(w.points); disposables.push(w.points.geometry, w.points.material); }

  let flash = 0, nextFlash = 3;
  function update(dt, t) {
    windU.value = t;
    air.uTime.value = t;
    for (const c of clouds) {
      c.s.position.x += c.sp * dt;
      if (c.s.position.x > 900) c.s.position.x = -900;
    }
    for (const f of anims) f(t);
    for (const w of weather) w.points.material.uniforms.uTime.value = t;
    if (th.storm) {
      nextFlash -= dt;
      if (nextFlash < 0) { flash = 1; nextFlash = 4 + Math.random() * 8; }
      flash = Math.max(0, flash - dt * 3);
      hemi.intensity = hemiI + flash * 2.2 * (Math.random() < 0.5 ? 1 : 0.4);
      out.lightning = flash;
    }
    for (const n of nodes) {
      const tgtS = n.charges > 0 ? 0.55 + 0.45 * (n.charges / n.max) : 0.25;
      n.mesh.scale.setScalar(n.mesh.scale.x + (tgtS - n.mesh.scale.x) * Math.min(1, dt * 6));
      if (n.spark) {
        n.spark.visible = n.charges > 0;
        const tw = 0.5 + 0.5 * Math.sin(t * 2.6 + n.ph);
        n.spark.material.opacity = 0.35 + 0.65 * tw;
        n.spark.scale.setScalar(0.45 + 0.45 * tw);
        n.spark.material.rotation = t * 0.8 + n.ph;
        n.spark.position.y = heightAt(n.x, n.z) + 2.1 + Math.sin(t * 1.5 + n.ph) * 0.2;
      }
    }
  }
  // 天気の中心（カメラの注視点）と画面の大きさ
  function setView(x, y, z, pxScale, eye) {
    air.uFoot.value.set(x, y, z);
    if (eye) eyeU.value.copy(eye);
    for (const w of weather) {
      const u = w.points.material.uniforms;
      u.uCenter.value.set(x, y + w.lift, z);
      u.uScale.value = pxScale;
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

  // 建物などのトゥーン素材は、まとめて影を落とす・受けるようにする
  if (useShadows) {
    group.traverse((o) => {
      if (o.isMesh && !o.isInstancedMesh && o.material?.isMeshToonMaterial && !o.castShadow) { o.castShadow = true; o.receiveShadow = true; }
    });
  }

  const out = {
    id: mapId, def, theme: th, group, R, edgeR, heightAt, walkable, collide, obstacles,
    paths: segs, exits, portals, gate, npcs, nodes, spawnList, update, dispose, onBridge, ground: top,
    fog: th.fog, sun, followSun, setView, lightning: 0,
  };
  return out;
}

// ---------------------------------------------------------------------
//  天気のつぶつぶ。位置の計算は全部GPUでやる（箱の中をぐるぐる回り続ける）
// ---------------------------------------------------------------------
const fireflies = (c1, c2) => ({ shape: 0, n: 240, size: 0.43, vel: [0.08, 0.48, 0.06], sway: 1.1, c1, c2, glow: 1.8, box: [64, 16, 64], lift: 3, add: true, twinkle: 1 });
const WEATHER = {
  moon: [fireflies('#ffd185', '#ffbfea')],
  dusk: [fireflies('#ffbeea', '#ffeabc'), { shape: 1, n: 130, size: 0.42, vel: [1, -0.86, 0.52], sway: 0.9, c1: '#f7b4ff', c2: '#ffd4c0', box: [70, 27, 70], lift: 6 }],
  lantern: [fireflies('#81ffe1', '#ffcf77')],
  scarlet: [fireflies('#ff6666', '#ffa257')],
  ballroom: [fireflies('#ffc294', '#ff98b9')],
  hanyo: [
    { shape: 1, n: 150, size: 0.5, vel: [1.3, -1.1, 0.7], sway: 0.9, c1: '#ffc4dd', c2: '#ffffff', box: [80, 34, 80], lift: 6 },
    { shape: 0, n: 70, size: 0.32, vel: [0.25, 0.35, 0.1], sway: 0.7, c1: '#fff6c8', c2: '#ffffff', glow: 1.5, box: [70, 20, 70], lift: 2, add: true },
  ],
  forest: [{ shape: 0, n: 150, size: 0.42, vel: [0.25, 0.18, 0.1], sway: 1.3, c1: '#e4ff9a', c2: '#9fe7ff', glow: 2.2, box: [80, 16, 80], lift: 3, add: true, twinkle: 1 }],
  glacier: [{ shape: 2, n: 520, size: 0.36, vel: [0.7, -2.3, 0.35], sway: 0.7, c1: '#ffffff', c2: '#dff3ff', box: [80, 36, 80], lift: 8 }],
  kurone: [{ shape: 0, n: 150, size: 0.36, vel: [0.05, 0.7, 0.05], sway: 0.8, c1: '#8ff0c4', c2: '#fff07a', glow: 1.8, box: [80, 20, 80], lift: 2, add: true, twinkle: 1 }],
  wilds: [
    { shape: 3, n: 800, size: 1.1, vel: [-1.6, -28, 0.8], sway: 0, c1: '#d9e2ff', c2: '#ffffff', box: [80, 40, 80], lift: 10, alpha: 0.45 },
    { shape: 0, n: 40, size: 0.3, vel: [0.3, 0.6, 0.2], sway: 1.4, c1: '#ffe96a', c2: '#ffffff', glow: 2.4, box: [60, 14, 60], lift: 2, add: true, twinkle: 1 },
  ],
  aurora: [
    { shape: 2, n: 260, size: 0.32, vel: [0.35, -1.0, 0.2], sway: 0.9, c1: '#ffffff', c2: '#dffcff', box: [80, 34, 80], lift: 8 },
    { shape: 0, n: 130, size: 0.4, vel: [0.1, 0.35, 0.08], sway: 1.3, c1: '#7dffcf', c2: '#b79dff', glow: 2, box: [72, 18, 72], lift: 3, add: true, twinkle: 1 },
  ],
  reef: [
    { shape: 4, n: 190, size: 0.62, vel: [0.12, 1.3, 0.08], sway: 0.8, c1: '#dffcff', c2: '#ffe3f5', box: [70, 26, 70], lift: 5, alpha: 0.75 },
    { shape: 0, n: 110, size: 0.34, vel: [0.15, 0.25, 0.1], sway: 1.5, c1: '#8ffff0', c2: '#ffc4ea', glow: 1.9, box: [70, 16, 70], lift: 2, add: true, twinkle: 1 },
  ],
  ember: [
    { shape: 0, n: 260, size: 0.34, vel: [0.7, 1.7, 0.3], sway: 1.2, c1: '#ff9a3d', c2: '#ffd36b', glow: 2.4, box: [74, 24, 74], lift: 4, add: true, twinkle: 1 },
    { shape: 2, n: 120, size: 0.3, vel: [0.9, -0.5, 0.4], sway: 1.1, c1: '#5b4656', c2: '#80606a', box: [80, 28, 80], lift: 6, alpha: 0.7 },
  ],
  cave: [{ shape: 0, n: 220, size: 0.4, vel: [0.05, 0.55, 0.05], sway: 1.0, c1: '#9fd8ff', c2: '#ff9cc8', glow: 2.0, box: [80, 22, 80], lift: 2, add: true, twinkle: 1 }],
  cave2: [{ shape: 0, n: 220, size: 0.4, vel: [0.05, 0.55, 0.05], sway: 1.0, c1: '#5fe3a8', c2: '#ffd93b', glow: 2.0, box: [80, 22, 80], lift: 2, add: true, twinkle: 1 }],
};
function makeWeather(theme, quality) {
  const list = WEATHER[theme] || [];
  return list.map((w, wi) => {
    const n = Math.max(10, Math.round(w.n * (quality >= 1 ? 1 : 0.5)));
    const pos = new Float32Array(n * 3), seed = new Float32Array(n);
    const r = mulberry32(977 + wi * 31 + theme.length);
    for (let i = 0; i < n; i++) {
      pos[i * 3] = r() * w.box[0]; pos[i * 3 + 1] = r() * w.box[1]; pos[i * 3 + 2] = r() * w.box[2];
      seed[i] = r();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    const c1 = new THREE.Color(w.c1).multiplyScalar(w.glow || 1), c2 = new THREE.Color(w.c2).multiplyScalar(w.glow || 1);
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: w.add ? THREE.AdditiveBlending : THREE.NormalBlending,
      uniforms: {
        uTime: { value: 0 }, uCenter: { value: new THREE.Vector3() }, uBox: { value: new THREE.Vector3(...w.box) },
        uVel: { value: new THREE.Vector3(...w.vel) }, uSize: { value: w.size }, uScale: { value: 400 }, uSway: { value: w.sway },
        uC1: { value: c1 }, uC2: { value: c2 }, uShape: { value: w.shape }, uTwinkle: { value: w.twinkle || 0 }, uAlpha: { value: w.alpha || 1 },
      },
      vertexShader: `
        attribute float aSeed; uniform float uTime; uniform vec3 uCenter; uniform vec3 uBox; uniform vec3 uVel;
        uniform float uSize; uniform float uScale; uniform float uSway;
        varying float vSeed; varying float vFade;
        void main(){
          float sp = 0.6 + 0.8 * fract(aSeed * 7.13);
          vec3 p = position + uVel * uTime * sp;
          p.x += sin(uTime * 0.9 + aSeed * 6.28) * uSway;
          p.z += cos(uTime * 0.7 + aSeed * 4.1) * uSway;
          p = mod(p - uCenter + uBox * 0.5, uBox) + uCenter - uBox * 0.5;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          float sz = uSize * (0.6 + 0.8 * fract(aSeed * 3.7));
          gl_PointSize = min(64.0, sz * uScale / max(0.1, -mv.z));
          vSeed = aSeed;
          vec3 q = abs(p - uCenter) / (uBox * 0.5);
          vFade = (1.0 - smoothstep(0.7, 1.0, max(q.x, max(q.y, q.z)))) * smoothstep(3.0, 9.0, -mv.z);
        }`,
      fragmentShader: `
        uniform float uTime; uniform vec3 uC1; uniform vec3 uC2; uniform float uShape; uniform float uTwinkle; uniform float uAlpha;
        varying float vSeed; varying float vFade;
        void main(){
          vec2 pc = gl_PointCoord - 0.5;
          float a = 0.0;
          if (uShape < 0.5) {            // ふわっと光る点
            a = smoothstep(0.5, 0.0, length(pc)); a *= a;
          } else if (uShape < 1.5) {     // 花びら（くるくる回る）
            float r = uTime * (1.0 + vSeed * 2.0) + vSeed * 20.0;
            vec2 q = mat2(cos(r), -sin(r), sin(r), cos(r)) * pc;
            q.y *= 1.0 + 0.6 * sin(uTime * 3.0 + vSeed * 9.0);
            a = smoothstep(1.0, 0.75, length(q * vec2(2.0, 3.6)));
          } else if (uShape < 2.5) {     // 雪
            float d = length(pc); a = smoothstep(0.5, 0.25, d) * 0.85 + smoothstep(0.2, 0.0, d) * 0.15;
          } else if (uShape > 3.5) {     // 泡（ふちと照り返し）
            float d = length(pc);
            a = smoothstep(0.5, 0.44, d) * (0.10 + 0.9 * smoothstep(0.30, 0.45, d)) + smoothstep(0.12, 0.04, length(pc - vec2(-0.16, -0.18)));
          } else {                       // 雨すじ
            a = smoothstep(0.07, 0.0, abs(pc.x + pc.y * 0.06)) * smoothstep(0.5, 0.1, abs(pc.y));
          }
          if (uTwinkle > 0.5) a *= 0.35 + 0.65 * (0.5 + 0.5 * sin(uTime * (2.0 + vSeed * 3.0) + vSeed * 40.0));
          a *= vFade * uAlpha;
          if (a < 0.01) discard;
          gl_FragColor = vec4(mix(uC1, uC2, step(0.5, fract(vSeed * 5.3))), a);
        }`,
    });
    const points = new THREE.Points(geo, mat);
    points.frustumCulled = false;
    points.renderOrder = 5;
    return { points, lift: w.lift };
  });
}

// ---------------------------------------------------------------------
// 道脇の下草。花や採取物と異なる乱数列を使い、全株をまとめて描く。
function groundLeaves(group, def, th, heightAt, edgeR, pathDist, noise, cloudy) {
  const rand = mulberry32(def.seed + 711);
  const pos = [], col = [], normals = [];
  for (let i=0; i<7; i++) {
    const a=i*2.4, dx=Math.cos(a), dz=Math.sin(a), length=.37+rand()*.37;
    const h=.26+rand()*.27;
    const pts=[[0,0,0], [dx*length*.46-dz*.14,h*.65,dz*length*.46+dx*.14],
      [dx*length*.46+dz*.14,h*.65,dz*length*.46-dx*.14],
      [dx*length,h,dz*length],[dx*length*.42,h*.92,dz*length*.42]];
    for(const j of [0,1,4,4,1,3,0,4,2,4,3,2]){
      pos.push(...pts[j]); normals.push(0,1,0);
      const k=[.32,.75,.56,1.32,.98][j]; col.push(k,k,k);
    }
  }
  const geo=new THREE.BufferGeometry();
  for(const [key,arr] of [['position',pos],['color',col],['normal',normals]]) geo.setAttribute(key,new THREE.Float32BufferAttribute(arr,3));
  const mat=grassLight(addSway(new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide}),.16,0),.7);
  if(cloudy) addCloudShade(mat);
  const limit=Math.floor(def.radius**2*(def.town ? .056 : .15));
  const leaves=new THREE.InstancedMesh(geo,mat,limit);
  const c=new THREE.Color(th.dark?'#8d8bcb':'#63bf8a').lerp(new THREE.Color(th.ground[0]),.29);
  let count=0;
  for(let i=0; i<limit*6 && count<limit; i++){
    const a=rand()*6.28, r=Math.sqrt(rand())*def.radius;
    if (r>edgeR(a)-3 || (def.town && r<16)) continue;
    const x=Math.cos(a)*r,z=Math.sin(a)*r,d=pathDist(x,z);
    if(d<2.65 || (d>6 && noise(x/8+9,z/8)<.56)) continue;
    const size=.53+rand()*.83;
    leaves.setMatrixAt(count,M(x,heightAt(x,z)-.03,z,size,size,size,rand()*6.28));
    leaves.setColorAt(count,c.clone().lerp(new THREE.Color(th.flowers[count%th.flowers.length]),rand()*.24));
    count++;
  }
  leaves.count=count;group.add(leaves);
}


// 草のふさ：細い三角形を6枚。法線は上向きにそろえて地面と同じ明るさに見せる
function grassGeometry() {
  const pos = [], col = [], nor = [];
  const r = mulberry32(5);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + r() * 0.6;
    const bx = Math.cos(a) * 0.14, bz = Math.sin(a) * 0.14;
    const px = -Math.sin(a), pz = Math.cos(a);
    const w = 0.07 + r() * 0.04, h = 0.45 + r() * 0.4, lean = 0.12 + r() * 0.18;
    pos.push(bx - px * w, 0, bz - pz * w, bx + px * w, 0, bz + pz * w, bx + Math.cos(a) * lean, h, bz + Math.sin(a) * lean);
    col.push(0.62, 0.62, 0.62, 0.62, 0.62, 0.62, 1.08, 1.08, 1.08);
    for (let k = 0; k < 3; k++) nor.push(0, 1, 0);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}

// 門やポータルのまわりを回る・立ちのぼる光の粒
function orbitSparks(g, x, y, r, color, n, anims, mode) {
  const mat = new THREE.SpriteMaterial({ map: starTexture(), color: new THREE.Color(color).multiplyScalar(1.6), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
  const list = [];
  for (let i = 0; i < n; i++) {
    const s = new THREE.Sprite(mat.clone());
    s.scale.setScalar(0.35 + (i % 3) * 0.12);
    g.add(s); list.push({ s, a: (i / n) * Math.PI * 2, k: i / n });
  }
  anims.push((t) => {
    for (const p of list) {
      if (mode === 'rise') {
        const k = (t * 0.35 + p.k) % 1;
        p.s.position.set(x + Math.cos(p.a + t * 0.5) * r * (1 - k * 0.4), y + k * 5, Math.sin(p.a + t * 0.5) * 0.8);
        p.s.material.opacity = Math.sin(k * Math.PI);
      } else {
        const a = p.a + t * 0.9;
        p.s.position.set(x + Math.cos(a) * r, y + Math.sin(a) * r, Math.sin(a * 2 + t) * 0.4);
        p.s.material.opacity = 0.5 + 0.5 * Math.sin(t * 3 + p.a * 3);
      }
      p.s.material.rotation = t + p.a;
    }
  });
}

// 町の街灯（夜っぽいテーマでなくても、光がにじんでかわいい）
function addLamps(group, pts, heightAt, color, addObstacle) {
  const postM = toon('#4a3f7a'), lampM = toon('#fff6d6', { emissive: color, emissiveIntensity: 1.6 });
  const postG = new THREE.CylinderGeometry(0.08, 0.12, 2.8, 6), lampG = new THREE.OctahedronGeometry(0.3, 0), capG = new THREE.ConeGeometry(0.34, 0.3, 6);
  const glowM = new THREE.SpriteMaterial({ map: glowTexture(), color: new THREE.Color(color).multiplyScalar(1.2), transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false });
  for (const [x, z] of pts) {
    const g = new THREE.Group();
    g.position.set(x, heightAt(x, z), z);
    const post = new THREE.Mesh(postG, postM); post.position.y = 1.4; post.castShadow = true; g.add(post);
    const lamp = new THREE.Mesh(lampG, lampM); lamp.position.y = 3.0; lamp.scale.y = 1.3; g.add(lamp);
    const cap = new THREE.Mesh(capG, postM); cap.position.y = 3.45; g.add(cap);
    const glow = new THREE.Sprite(glowM); glow.position.y = 3.0; glow.scale.setScalar(2.4); g.add(glow);
    group.add(g);
    addObstacle(x, z, 0.3);
  }
}

function flowerTexture() {
  return canvasTexture('flower', 64, 64, (g) => {
    g.translate(32, 32);
    const gradient = g.createRadialGradient(0,0,5,0,0,27);
    gradient.addColorStop(0,'#cf92b3'); gradient.addColorStop(.67,'#ffffff'); gradient.addColorStop(1,'#fffbee');
    g.fillStyle = gradient;
    for (let i = 0; i < 5; i++) { g.rotate(Math.PI * 2 / 5); g.beginPath(); g.ellipse(0, -14, 9, 13, 0, 0, Math.PI * 2); g.fill(); }
    g.fillStyle = '#ffe680'; g.beginPath(); g.arc(0, 0, 7, 0, Math.PI * 2); g.fill();
  });
}

function treeGeometry(kind, quality = 1) {
  const fine = quality > 0.5 ? 3 : 2;
  const trunkC = '#b59a8a';
  const parts = [];
  if (kind === 'willow') {
    parts.push({ geo: new THREE.CylinderGeometry(0.19, 0.4, 3.4, 7), color: '#84567e', matrix: M(0, 1.7, 0) });
    const balls = [[0, 4.35, 0, 1.5, 1]];
    for (let i = 0; i < 7; i++) {
      const a = i * Math.PI * 2 / 7;
      balls.push([Math.cos(a) * 1.18, 3 + i % 3 * 0.4, Math.sin(a) * 1.18, 0.72, 2, i % 2 ? '#f5ffee' : '#b4ddd8']);
    }
    parts.push(...canopy(balls, fine, 1.7, 5.6));
  } else if (kind === 'spire') {
    parts.push({ geo: new THREE.CylinderGeometry(0.49, 0.98, 3.8, 6), color: '#795d93', matrix: M(0, 1.9, 0) });
    parts.push({ geo: new THREE.ConeGeometry(0.85, 2.4, 6), color: '#ffccdb', matrix: M(0, 5, 0) });
    for (const y of [0.55, 3.6]) parts.push({ geo: new THREE.CylinderGeometry(1, 1, 0.28, 6), color: '#ffe897', matrix: M(0, y, 0) });
  } else if (kind === 'puff') {
    parts.push({ geo: new THREE.CylinderGeometry(0.25, 0.35, 2.4, 6), color: trunkC, matrix: M(0, 1.2, 0) });
    parts.push(...canopy([[0, 3.15, 0, 1.45], [1.15, 2.7, 0.35, 0.92], [-1.1, 2.75, -0.25, 0.95], [0.1, 4.2, 0.1, 0.95],
      [0.35, 2.65, -1.1, 0.88], [-0.45, 2.6, 1.1, 0.88], [0.85, 3.6, -0.5, 0.74], [-0.8, 3.65, 0.5, 0.76],
      [0.6, 3.45, 0.95, 0.66], [-0.75, 3.55, -0.75, 0.64]], fine, 1.8, 4.9));
  } else if (kind === 'star') {
    parts.push({ geo: new THREE.CylinderGeometry(0.22, 0.3, 2, 6), color: '#8f7aa8', matrix: M(0, 1, 0) });
    for (const [y, r, h] of [[2.4, 1.9, 2.2], [3.6, 1.5, 1.9], [4.7, 1.0, 1.6]]) parts.push({ geo: new THREE.ConeGeometry(r, h, 9), color: '#ffffff', matrix: M(0, y, 0), tint: (v) => 0.72 + 0.36 * smooth(y - h / 2, y + h * 0.35, v) });
    parts.push({ geo: new THREE.OctahedronGeometry(0.45, 0), color: '#fff27a', matrix: M(0, 5.8, 0, 1, 1.3, 1) });
  } else if (kind === 'ice') {
    for (const [x, z, h, r] of [[0, 0, 4.2, 0.8], [0.9, 0.3, 2.8, 0.55], [-0.7, 0.5, 3.1, 0.6], [0.2, -0.8, 2.4, 0.5]]) parts.push({ geo: new THREE.ConeGeometry(r, h, 5), color: '#ffffff', matrix: M(x, h / 2, z) });
  } else if (kind === 'jade') {
    parts.push({ geo: new THREE.CylinderGeometry(0.25, 0.35, 2.2, 6), color: '#a08f7a', matrix: M(0, 1.1, 0) });
    parts.push(...canopy([[0, 3.2, 0, 1.55, 0.85], [0.85, 2.85, 0.5, 0.95, 0.85], [-0.9, 2.95, 0.2, 0.98, 0.85], [0.1, 2.8, -0.95, 0.95, 0.85], [-0.15, 3.95, 0.05, 0.95, 0.85]], fine, 1.9, 4.6));
    parts.push({ geo: new THREE.OctahedronGeometry(0.5, 0), color: '#fff07a', matrix: M(0.9, 4.0, 0.4, 0.7, 1.6, 0.7) });
  } else if (kind === 'coral') {
    // 枝さんご：根元から何本も立ち上がり、先が丸くふくらむ
    const limb = (x0, y0, z0, x1, y1, z1, r0, r1, tip) => {
      const a = new THREE.Vector3(x0, y0, z0), b = new THREE.Vector3(x1, y1, z1), d = b.clone().sub(a);
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize());
      parts.push({ geo: new THREE.CylinderGeometry(r1, r0, d.length(), 7), color: '#ffffff', tint: (v) => 0.66 + 0.4 * smooth(0, 4.4, v), matrix: new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), q, new THREE.Vector3(1, 1, 1)) });
      parts.push({ geo: new THREE.IcosahedronGeometry(r1 * (tip ? 1.7 : 1.05), 1), color: tip ? '#fff3e6' : '#ffffff', matrix: M(x1, y1, z1) });
    };
    for (let i = 0; i < 5; i++) {
      const a = i * 1.257 + 0.3, h = 2.1 + (i % 3) * 0.55, r = 0.75 + (i % 2) * 0.3, dx = Math.cos(a), dz = Math.sin(a);
      limb(dx * 0.15, 0, dz * 0.15, dx * r, h, dz * r, 0.36, 0.24);
      limb(dx * r, h, dz * r, dx * (r + 0.55), h + 1.25, dz * (r + 0.55), 0.24, 0.15, true);
      limb(dx * r * 0.8, h * 0.8, dz * r * 0.8, dx * r * 0.7 - dz * 0.75, h + 0.75, dz * r * 0.7 + dx * 0.75, 0.2, 0.13, true);
    }
    limb(0, 0, 0, 0.1, 3.9, 0, 0.42, 0.2, true);
  } else if (kind === 'charred') {
    // 焼け木：黒い幹の先に、火の実のような葉が残る
    parts.push({ geo: new THREE.CylinderGeometry(0.2, 0.52, 3.3, 7), color: '#4d3442', matrix: M(0, 1.65, 0) });
    for (const [x, y, z, rz, rx] of [[0.62, 2.75, 0.1, -0.85, 0], [-0.62, 2.95, -0.1, 0.8, 0], [0, 3.3, 0.55, 0, 0.75]]) {
      parts.push({ geo: new THREE.CylinderGeometry(0.08, 0.17, 1.6, 6), color: '#59404a', matrix: new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, 0, rz)), new THREE.Vector3(1, 1, 1)) });
    }
    for (const [x, y, z, s, lean] of [[0, 4, 0, 1.15, 0.12], [1.3, 3.35, 0.2, 0.78, -0.2], [-1.3, 3.55, -0.2, 0.84, 0.22], [0.1, 3.7, 1.15, 0.72, 0]]) {
      // しずく形の炎。下は丸く、上は風になびいてとがる
      const f = new THREE.SphereGeometry(1, 12, 10), v = f.attributes.position;
      for (let i = 0; i < v.count; i++) {
        const k = Math.max(0, v.getY(i)), thin = 1 - k * k * 0.72;
        v.setXYZ(i, v.getX(i) * thin * 0.82 + k * k * lean * 2, v.getY(i) * (1 + k * 1.05), v.getZ(i) * thin * 0.82);
      }
      parts.push({ geo: f, color: '#ffffff', matrix: M(x, y, z, s, s, s), tint: (h) => 1.3 - 0.62 * smooth(y - s, y + s * 1.7, h) });
    }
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
  if (['rice','berry','carrot'].includes(nd.look)) {
    g.add(new THREE.Mesh(cropGeometry(nd.look, merge), toon('#fff', { vertexColors: true })));
  } else if (nd.look === 'puff') {
    for (const [x, y, z, s] of [[0, 0.6, 0, 0.75], [0.6, 0.45, 0.2, 0.55], [-0.55, 0.45, -0.1, 0.6]]) { const m = new THREE.Mesh(new THREE.IcosahedronGeometry(s, 3), toon(c)); m.position.set(x, y, z); g.add(m); }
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
  } else if (nd.look === 'shell') {
    // 口を開けた貝と真珠
    for (const [ry, tilt, y] of [[0, -0.12, 0.28], [0, -1.15, 0.5]]) {
      const parts = [];
      for (let i = 0; i < 7; i++) {
        const a = -1.2 + i * 0.4;
        parts.push({ geo: new THREE.SphereGeometry(0.5, 10, 6), color: i % 2 ? '#ffc4e2' : '#fff1f8', matrix: new THREE.Matrix4().compose(new THREE.Vector3(Math.sin(a) * 0.55, 0, Math.cos(a) * 0.55), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, a, 0)), new THREE.Vector3(0.42, 0.26, 1.15)) });
      }
      const m = new THREE.Mesh(merge(parts), toon('#fff', { vertexColors: true }));
      m.position.set(0, y, -0.35); m.rotation.set(tilt, ry, 0); g.add(m);
    }
    const s = new THREE.Mesh(new THREE.IcosahedronGeometry(0.3, 3), toon('#fff8ff', { emissive: '#ffd9f0', emissiveIntensity: 0.5, gem: true })); s.position.set(0, 0.68, 0.28); g.add(s);
  } else if (nd.look === 'ember') {
    const m = new THREE.Mesh(new THREE.DodecahedronGeometry(0.95, 0), toon('#5b3f52', { flatShading: true })); m.position.y = 0.45; m.scale.y = 0.75; g.add(m);
    for (const [x, y, z, s] of [[0.2, 1.05, 0.15, 0.46], [-0.45, 0.8, 0.3, 0.33], [0.55, 0.65, 0.5, 0.27]]) {
      const c2 = new THREE.Mesh(new THREE.OctahedronGeometry(s, 0), toon(c, { emissive: '#ff5a1f', emissiveIntensity: 0.9, flatShading: true, gem: true })); c2.position.set(x, y, z); c2.rotation.set(x, y, z); g.add(c2);
    }
  } else {
    for (const [x, z, h, rz] of [[0, 0, 1.9, 0], [0.45, 0.2, 1.2, 0.4], [-0.4, 0.25, 1.3, -0.35]]) {
      const m = new THREE.Mesh(new THREE.OctahedronGeometry(1, 0), toon(c, { emissive: c, emissiveIntensity: 0.35, flatShading: true, gem: true }));
      m.scale.set(0.35, h / 2, 0.35); m.position.set(x, h * 0.45, z); m.rotation.z = rz; g.add(m);
    }
  }
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: c, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }));
  glow.position.y = 0.9; glow.scale.setScalar(2.6); g.add(glow);
  return g;
}

// フルリーア王都：白い壁と青い屋根のお城の町
function buildCastleTown(group, rng, heightAt, addObstacle, freeSpot, anims) {
  const wall = toon('#fbf8ff'), roofB = toon('#5b8cff'), roofP = toon('#ff9cc8'), roofL = toon('#b8a8ec'), gold = toon('#ffd36e', { emissive: 0xffc04a, emissiveIntensity: 0.3 });
  const trim = [];
  const band = (x, y, z, rad, height, color) => trim.push({
    geo: new THREE.CylinderGeometry(rad, rad, height, 24), matrix: M(x, y, z), color,
  });
  // お城（北）
  const castle = new THREE.Group();
  const cz = -50;
  castle.position.set(0, heightAt(0, cz), cz);
  const keep = new THREE.Mesh(new THREE.BoxGeometry(14, 10, 8), wall); keep.position.y = 5; castle.add(keep);
  const kroof = new THREE.Mesh(new THREE.ConeGeometry(9, 6, 4), roofB); kroof.position.y = 13; kroof.rotation.y = Math.PI / 4; kroof.scale.z = 0.6; castle.add(kroof);
  for (const [x, z, h] of [[-8, 0, 14], [8, 0, 14], [-4, -3, 18], [4, -3, 18], [0, -4, 22]]) {
    band(x, h - 0.5, z, 2.02, 0.7, '#fff6e2');
    band(x, h - 0.9, z, 2.05, 0.18, '#ffcb73');
    band(x, h + 0.05, z, 2.38, 0.2, '#ffdb8e');
    for (let j = 0; j < 8; j++) {
      const a = (j + 0.5) * Math.PI / 4;
      trim.push({ geo: new THREE.BoxGeometry(0.68, 2, 0.28), color: '#7b89ce', matrix: M(x + Math.sin(a) * 1.78, h - 2.9, z + Math.cos(a) * 1.78, 1, 1, 1, a) });
    }
    const t = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 2, h, 12), wall); t.position.set(x, h / 2, z); castle.add(t);
    const r = new THREE.Mesh(new THREE.ConeGeometry(2.4, 4.2, 12), roofB); r.position.set(x, h + 2.1, z); castle.add(r);
    const s = new THREE.Mesh(new THREE.OctahedronGeometry(0.6, 0), gold); s.position.set(x, h + 4.8, z); s.scale.y = 1.4; castle.add(s);
  }
  const door = new THREE.Mesh(new THREE.CircleGeometry(2, 16, 0, Math.PI), toon('#8fb4ff')); door.position.set(0, 0.1, 4.05); castle.add(door);
  for (const x of [-5, -2.5, 0, 2.5, 5]) {
    trim.push({ geo: new THREE.BoxGeometry(1.3, 3.8, 0.22), matrix: M(x, 7, 4), color: '#8798e3' });
    trim.push({ geo: new THREE.OctahedronGeometry(0.55), matrix: M(x, 7, 4.13, 1, 1.8, 0.3), color: '#ffe49a' });
  }
  castle.add(new THREE.Mesh(merge(trim), toon('#ffffff', { vertexColors: true })));
  group.add(castle);
  for (const x of [-8, -4, 0, 4, 8]) addObstacle(x, cz, 4.2);
  addObstacle(-8, cz + 2, 2.5); addObstacle(8, cz + 2, 2.5);
  // 噴水
  const f = new THREE.Group();
  f.position.set(0, heightAt(0, 0), 0);
  const basin = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.7, 0.8, 24), wall); basin.position.y = 0.4; f.add(basin);
  const pool = canvasTexture('pool', 512, 512, (g) => {
    const water = g.createRadialGradient(220, 210, 20, 256, 256, 258);
    water.addColorStop(0, '#69bbeb'); water.addColorStop(0.55, '#80e6fa');
    water.addColorStop(0.9, '#54b4ec'); water.addColorStop(1, '#5479b8');
    g.fillStyle = water; g.fillRect(0, 0, 512, 512);
    const rand = mulberry32(88);
    g.strokeStyle = '#ffffff99'; g.lineWidth = 3;
    for (let i = 0; i < 95; i++) {
      const a = rand() * Math.PI * 2;
      g.beginPath(); g.arc(256, 256, 36 + rand() * 215, a, a + rand() * 0.25); g.stroke();
    }
  });
  const water = new THREE.Mesh(new THREE.CircleGeometry(3.0, 64), new THREE.MeshBasicMaterial({ map: pool }));
  water.rotation.x = -Math.PI / 2; water.position.y = 0.82; f.add(water);
  const trimRing = (r, width, y, mat) => {
    const m = new THREE.Mesh(new THREE.TorusGeometry(r, width, 8, 64), mat);
    m.rotation.x = -Math.PI / 2; m.position.y = y; f.add(m);
  };
  trimRing(3.21, 0.21, 0.83, wall); trimRing(3.45, 0.07, 0.58, gold);
  trimRing(0.94, 0.15, 2.26, gold); trimRing(0.74, 0.14, 1.03, roofB);
  const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.75, 1.5, 10), wall); pillar.position.y = 1.55; f.add(pillar);
  const bowl = new THREE.Mesh(new THREE.CylinderGeometry(1, 0.35, 0.6, 16), wall); bowl.position.y = 2; f.add(bowl);
  const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.69), gold); star.scale.y = 1.4; f.add(star);
  // 八方向の放物線を1メッシュにまとめ、水しぶきの波紋を広げる。
  const jets = [], ripples = [];
  const foam = new THREE.MeshBasicMaterial({ color: '#e6ffff', transparent: true, depthWrite: false });
  const rippleGeo = new THREE.RingGeometry(0.9, 1, 32);
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4;
    const point = (r, y) => new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
    const arc = new THREE.QuadraticBezierCurve3(point(0.77, 2.34), point(1.7, 3.3), point(2.32, 0.82));
    jets.push({ geo: new THREE.TubeGeometry(arc, 18, 0.053, 6, false), color: '#a7eeff' });
    const ripple = new THREE.Mesh(rippleGeo, foam);
    ripple.rotation.x = -Math.PI / 2; ripple.position.copy(point(2.32, 0.84)); f.add(ripple); ripples.push(ripple);
  }
  f.add(new THREE.Mesh(merge(jets), new THREE.MeshBasicMaterial({ vertexColors: true })));
  anims.push(t => {
    star.rotation.y = t * 0.8; star.position.y = 3.55 + Math.sin(t * 2) * 0.09;
    water.rotation.z = t * 0.12;
    const u = t % 1;
    foam.opacity = 1 - u;
    for (const m of ripples) m.scale.setScalar(0.1 + 0.54 * u);
  });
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
    const rf = new THREE.Mesh(new THREE.ConeGeometry(1, 2.6, 4).rotateY(Math.PI / 4), roofs[n % 3]);
    rf.scale.set((w + 0.8) / Math.SQRT2, 1, (d + 0.8) / Math.SQRT2); rf.position.y = ht + 1.3; h.add(rf);
    const eaves = new THREE.Mesh(new THREE.BoxGeometry(w + 0.55, 0.2, d + 0.55), gold);
    eaves.position.y = ht - 0.08; h.add(eaves);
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
