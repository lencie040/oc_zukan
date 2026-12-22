// 島の光と質感。地面・トゥーン・雲海・門の渦・木もれ日のシェーダーをまとめる。
// 色や配置はここでは決めず、THEMES と world.js から受け取る。
import * as THREE from '../lib/three.module.min.js';

// 全部の素材で共有する空気の値。毎フレーム1回だけ書きかえる。
export const air = {
  uTime: { value: 0 },
  uSun: { value: new THREE.Vector3(-0.55, 0.73, 0.39).normalize() },
  uFoot: { value: new THREE.Vector3(0, -99, 0) }, // キャラの足もと（草をかき分ける・夜の灯り）
  uLamp: { value: 0 },                             // 夜のマップで足もとを照らす強さ
  uGust: { value: 1 },                             // 風の光の強さ
  uShade: { value: new THREE.Color(0.46, 0.46, 0.46) },
  uRim: { value: new THREE.Color(0.2, 0.2, 0.2) },
  uVeil: { value: 0 },                             // 地上に映る光（0=なし 1=オーロラ 2=水面のゆらぎ）
  uVeilA: { value: new THREE.Color() }, uVeilB: { value: new THREE.Color() },
};
const share = (sh) => { for (const k of Object.keys(air)) sh.uniforms[k] = air[k]; };

export function setAir(th, { reduceMotion } = {}) {
  // 影の側は空の色へ寄せる。明るさは元の3段トゥーンと同じ0.46にそろえる
  const sky = new THREE.Color(th.sky[0]).lerp(new THREE.Color('#ffffff'), 0.35);
  const lum = sky.r * 0.2126 + sky.g * 0.7152 + sky.b * 0.0722 || 1;
  air.uShade.value.copy(sky).multiplyScalar(0.46 / lum).lerp(new THREE.Color(0.46, 0.46, 0.46), 0.55);
  air.uRim.value.set(th.light).lerp(new THREE.Color(th.sky[1]), 0.45).multiplyScalar(th.dark ? 0.5 : 0.34);
  air.uLamp.value = th.dark ? 1 : 0;
  air.uGust.value = reduceMotion ? 0 : 1;
  const [veil, a, b] = th.veil || [];
  air.uVeil.value = veil === 'aurora' ? 1 : veil === 'water' ? 2 : 0;
  if (veil) { air.uVeilA.value.set(a); air.uVeilB.value.set(b); }
}

export const NOISE = `
  float hash21(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float vnoise(vec2 p){
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x), mix(hash21(i + vec2(0.0, 1.0)), hash21(i + 1.0), f.x), f.y);
  }`;
// 草原をわたる風の帯。地面と草で同じ場所が光る
const GUST = `
  float gustAt(vec2 p){
    vec2 q = p * 0.052 + vec2(-uTime * 0.21, uTime * 0.07);
    return smoothstep(0.52, 0.86, vnoise(q + 0.5 * vnoise(q * 2.3))) * uGust;
  }`;
const LAMP = `
  vec3 lampAt(vec3 wp){ float d = length((wp - uFoot) * vec3(1.0, 0.6, 1.0)); return vec3(1.0, 0.80, 0.56) * uLamp * 0.42 * exp(-d * d * 0.028); }`;

// 空のオーロラ・海の水面から、地面や木に落ちる光。使わないマップでは計算しない
const VEIL = `
  uniform float uVeil; uniform vec3 uVeilA, uVeilB;
  vec3 veilAt(vec3 wp){
    if (uVeil < 0.5) return vec3(0.0);
    vec2 p = wp.xz + wp.y * vec2(0.4, 0.7);
    if (uVeil < 1.5) {
      // ゆれるカーテン：曲がった帯が何本も、ゆっくり流れていく
      float bend = vnoise(p * 0.045 + vec2(uTime * 0.035, 0.0)) * 9.0 + vnoise(p * 0.12 - uTime * 0.05) * 1.6;
      float w = p.y * 0.12 + bend + uTime * 0.05;
      float band = pow(0.5 + 0.5 * sin(w * 1.5), 5.0);
      float ray = 0.72 + 0.28 * sin(p.x * 0.9 + bend * 5.0 + uTime * 0.6);
      return mix(uVeilA, uVeilB, 0.5 + 0.5 * sin(w * 0.75 + 1.0)) * band * ray * 0.62;
    }
    // 水面のゆらぎ：網の目のような光
    vec2 q = p * 0.34; float c = 0.0;
    for (int i = 0; i < 2; i++) {
      q = q * mat2(0.8, 0.6, -0.6, 0.8) * 1.35 + 7.3;
      vec2 o = q + 0.75 * vec2(vnoise(q * 1.1 + uTime * 0.32), vnoise(q * 1.1 - uTime * 0.27 + 9.0));
      c += pow(1.0 - abs(2.0 * vnoise(o) - 1.0), 7.0);
    }
    return mix(uVeilB, uVeilA, clamp(c, 0.0, 1.0)) * c * 0.34;
  }`;

// ---------------------------------------------------------------------
//  トゥーン：影の境目に暖色をはさみ、太陽の側にだけふちの光を足す
// ---------------------------------------------------------------------
export function toonLight(sh, gem) {
  share(sh);
  sh.vertexShader = 'varying vec3 vAir;\n' + sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
    vec4 airAt = vec4(transformed, 1.0);
    #ifdef USE_INSTANCING
      airAt = instanceMatrix * airAt;
    #endif
    vAir = (modelMatrix * airAt).xyz;`);
  sh.fragmentShader = `uniform vec3 uShade, uRim, uSun, uFoot; uniform float uLamp, uTime; varying vec3 vAir;
    ${NOISE} ${LAMP} ${VEIL}
  ` + sh.fragmentShader
    .replace('#include <gradientmap_pars_fragment>', `
      vec3 getGradientIrradiance(vec3 normal, vec3 lightDirection) {
        float d = dot(normal, lightDirection);
        float a = smoothstep(-0.36, -0.28, d), b = smoothstep(0.27, 0.37, d);
        vec3 c = mix(uShade, vec3(0.80), a);
        c = mix(c, vec3(1.0), b);
        return c + vec3(0.13, 0.035, -0.03) * 4.0 * a * (1.0 - a);
      }`)
    .replace('#include <opaque_fragment>', `
      vec3 airV = normalize(vViewPosition);
      float facing = clamp(dot(normal, airV), 0.0, 1.0);
      vec3 sunV = normalize((viewMatrix * vec4(uSun, 0.0)).xyz);
      float edge = pow(1.0 - facing, 3.0) * smoothstep(-0.15, 0.75, dot(normal, sunV));
      outgoingLight += uRim * smoothstep(0.12, 0.42, edge) * (0.35 + diffuseColor.rgb);
      outgoingLight += diffuseColor.rgb * (lampAt(vAir) + veilAt(vAir) * (0.35 + 0.65 * max(0.0, normal.y)));
      ${gem ? `
      // 結晶：見る角度で色が変わる面と、内側を走る光
      float fres = pow(1.0 - facing, 1.6);
      vec3 prism = 0.5 + 0.5 * cos(6.2831 * (fres * 0.9 + vAir.y * 0.16 + vec3(0.0, 0.33, 0.67)));
      float vein = smoothstep(0.93, 1.0, sin(vAir.y * 2.6 + vAir.x * 1.7 - vAir.z * 1.1 - uTime * 1.6));
      outgoingLight += (prism * fres * 0.34 + vein * 0.42) * (0.3 + diffuseColor.rgb);` : ''}
      #include <opaque_fragment>`);
}

// 草：先のほうに風の光、キャラの足もとではよける
export function grassLight(mat, bend) {
  const before = mat.onBeforeCompile, key = mat.customProgramCacheKey();
  mat.onBeforeCompile = (sh) => {
    before(sh); share(sh);
    sh.vertexShader = `uniform float uTime, uGust; uniform vec3 uFoot; varying float vGust; varying vec3 vAir;
      ${NOISE} ${GUST}
    ` + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vec3 root = vec3(instanceMatrix[3]);
        float tall = max(0.0, transformed.y);
        vec2 away = root.xz - uFoot.xz;
        float near = (1.0 - smoothstep(0.25, 1.5, length(away))) * step(abs(root.y - uFoot.y), 2.5);
        vec2 push = normalize(away + 1e-3) * near * tall * ${bend.toFixed(2)};
        // 株ごとに向きが違うので、島の座標の押し出しを株の座標へ戻す
        vec2 ax = normalize(vec2(instanceMatrix[0].x, instanceMatrix[0].z));
        transformed.x += dot(push, ax); transformed.z += dot(push, vec2(-ax.y, ax.x));
        transformed.y *= 1.0 - near * 0.55;
        vGust = gustAt(root.xz) * smoothstep(0.1, 0.6, tall);
        vAir = root;
      #endif`);
    sh.fragmentShader = `uniform vec3 uFoot; uniform float uLamp; uniform float uTime; varying float vGust; varying vec3 vAir; ${NOISE} ${LAMP} ${VEIL}
    ` + sh.fragmentShader.replace('#include <opaque_fragment>', `
      outgoingLight *= 1.0 + vGust * vec3(0.34, 0.34, 0.16);
      outgoingLight += diffuseColor.rgb * (lampAt(vAir) + veilAt(vAir));
      #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => `gust${bend}|${key}`;
  return mat;
}

// ---------------------------------------------------------------------
//  地面：頂点色の上に、草の筆あと・雪のきらめき・岩の割れ目・溶岩と、縁のくっきりした道を描く
//  geo には道の中心からの距離 aPath を入れておく
// ---------------------------------------------------------------------
export function groundLight(mat, { path, kind = 'grass', stone = null }) {
  mat.onBeforeCompile = (sh) => {
    share(sh);
    sh.uniforms.uPath = { value: new THREE.Color(path) };
    if (stone) sh.uniforms.uStone = { value: stone };
    sh.vertexShader = 'attribute float aPath; varying float vPath; varying vec3 vAir;\n' + sh.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPath = aPath; vAir = position;');
    sh.fragmentShader = `uniform vec3 uPath, uFoot; uniform float uTime, uGust, uLamp; varying float vPath; varying vec3 vAir;
      ${stone ? 'uniform sampler2D uStone;' : ''}
      ${NOISE} ${GUST} ${LAMP} ${VEIL}
      float molten = 0.0; // 溶岩の明るさ
      // 下が太く上がとがった草の筆あと。(明るさのずれ, 見えている量)
      vec2 tuft(vec2 p, float s) {
        vec2 q = p * vec2(s * 2.1, s * 1.45);
        float cx = floor(q.x);
        q.y += hash21(vec2(cx, 2.0)) * 7.0 + 0.5 * vnoise(p * 0.7); // 列ごとに高さをずらし、横に並んで見えないようにする
        vec2 id = vec2(cx, floor(q.y)), f = vec2(q.x - cx, fract(q.y));
        float r = hash21(id + 7.0), h = 0.5 + 0.42 * hash21(id + 31.0), top = 0.95 - h;
        float y = clamp((f.y - top) / h, 0.0, 1.0);
        float x = abs(f.x - 0.5 - (r - 0.5) * (0.9 - 0.75 * y));
        float ink = smoothstep(0.06, -0.05, x - 0.36 * y) * step(top, f.y) * step(0.3, r);
        ink *= smoothstep(1.0, 0.45, y); // 根元は地面にとけこむ
        return vec2((hash21(id + 3.0) - 0.40) * ink, ink);
      }
      // 割れた岩の板。(となりとの境目までの近さ, 板ごとの乱数, 光の当たる側)
      vec3 slab(vec2 p) {
        vec2 i = floor(p), f = fract(p), near = vec2(0.0), who = i; float a = 9.0, b = 9.0;
        for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
          vec2 o = vec2(float(x), float(y)), v = o + 0.1 + 0.8 * vec2(hash21(i + o), hash21(i + o + 23.0)) - f;
          float d = length(v);
          if (d < a) { b = a; a = d; near = v; who = i + o; } else if (d < b) b = d;
        }
        return vec3(b - a, hash21(who + 3.0), near.x * 0.6 + near.y);
      }
      // 道の小石：セルの中心からの距離
      vec2 pebble(vec2 p) {
        vec2 i = floor(p), f = fract(p); float d = 9.0, id = 0.0;
        for (int a = -1; a <= 1; a++) for (int b = -1; b <= 1; b++) {
          vec2 o = vec2(float(a), float(b)), c = i + o;
          vec2 v = o + 0.15 + 0.7 * vec2(hash21(c), hash21(c + 19.0)) - f;
          float k = length(v) / (0.10 + 0.26 * hash21(c + 5.0));
          if (k < d) { d = k; id = hash21(c + 11.0); }
        }
        return vec2(d, id);
      }
    ` + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      vec2 gp = vAir.xz;
      float n1 = vnoise(gp * 1.7), n2 = vnoise(gp * 5.3 + 9.0);
      float px = max(fwidth(gp.x), fwidth(gp.y)); // 遠いときは細かい模様を消してちらつきを防ぐ
      float fine = 1.0 - smoothstep(0.05, 0.14, px);
      float pd = vPath + (n1 - 0.5) * 0.85 + (n2 - 0.5) * 0.42;
      float road = 1.0 - smoothstep(2.02, 2.22, pd);
      vec3 land = diffuseColor.rgb;
      ${kind === 'grass' ? `
      vec2 t1 = tuft(gp, 1.15), t2 = tuft(gp + 41.3, 2.2);
      float lush = smoothstep(0.28, 0.72, vnoise(gp * 0.31 + 5.0));
      land *= 1.0 + fine * (t1.x * 0.44 * (0.35 + 0.65 * lush) + t2.x * 0.34) + (vnoise(gp * 0.62) - 0.5) * 0.15;
      float gust = gustAt(gp);
      land *= 1.0 + gust * vec3(0.15, 0.16, 0.07) * (0.55 + 0.9 * fine * (t1.y * 0.5 + t2.y * 0.5));` : ''}
      ${kind === 'snow' ? `
      float drift = vnoise(gp * vec2(0.34, 0.9) + vnoise(gp * 0.2) * 3.0);
      land *= 0.93 + 0.14 * drift;
      vec2 gl = floor(gp * 7.0);
      float glint = step(0.985, hash21(gl)) * pow(0.5 + 0.5 * sin(uTime * 1.4 + hash21(gl + 3.0) * 40.0), 12.0);
      land += glint * fine * smoothstep(0.5, 0.1, length(fract(gp * 7.0) - 0.5)) * 1.7;` : ''}
      ${kind === 'rock' || kind === 'lava' ? `
      // 岩の板：となりの板との境目がひび割れ、板ごとに明るさと欠け具合が違う
      vec2 rp = gp * 0.36 + (vec2(vnoise(gp * 0.9), vnoise(gp * 0.9 + 17.0)) - 0.5) * 0.34;
      vec3 sl = slab(rp);
      float cut = smoothstep(0.015, 0.06, sl.x);
      land *= (0.84 + 0.26 * sl.y) * (0.93 + 0.14 * n2);
      land += land * 0.32 * smoothstep(0.055, 0.09, sl.x) * smoothstep(0.17, 0.09, sl.x) * step(0.0, sl.z);
      land *= mix(0.60, 1.0, cut);` : ''}
      ${kind === 'lava' ? `
      // 板の割れ目を溶岩が流れる。広い範囲で強いところと冷えたところをつくる
      float hot = smoothstep(0.50, 0.88, vnoise(gp * 0.075 + 3.0) + 0.16 * (n1 - 0.5));
      float flow = 0.72 + 0.28 * sin(uTime * 1.1 + vnoise(gp * 0.5) * 9.0 - gp.x * 0.25);
      molten = (1.0 - smoothstep(0.012, 0.05 + 0.06 * hot, sl.x)) * sqrt(hot) * flow;
      land = mix(land, land * vec3(1.35, 0.82, 0.62), hot * smoothstep(0.34, 0.05, sl.x) * 0.8);` : ''}
      ${kind === 'tile' ? `
      // 舞踏室の床：斜めに敷いた磨き石。1枚おきに濃淡をつけ、ふちを面取りする
      vec2 tq = mat2(0.7071, 0.7071, -0.7071, 0.7071) * gp * 0.42;
      vec2 ti = floor(tq), tf = abs(fract(tq) - 0.5);
      float rimT = 0.5 - max(tf.x, tf.y), dia = tf.x + tf.y;
      land *= mix(0.88, 1.16, mod(ti.x + ti.y, 2.0)) * (0.94 + 0.12 * hash21(ti));
      land *= 0.96 + 0.10 * vnoise(gp * vec2(0.9, 2.6) + ti);
      land += land * 0.34 * smoothstep(0.02, 0.035, rimT) * smoothstep(0.07, 0.04, rimT);
      land *= mix(0.62, 1.0, smoothstep(0.006, 0.02, rimT));
      land = mix(land, vec3(0.80, 0.52, 0.26), 0.55 * smoothstep(0.13, 0.11, dia));` : ''}
      vec3 way = uPath * (0.90 + 0.13 * n1 + 0.07 * n2);
      ${stone ? 'way *= mix(vec3(1.0), texture2D(uStone, vMapUv).rgb, 0.86);' : `
      vec2 pb = pebble(gp * 1.25);
      float some = step(0.55, pb.y) * fine;
      way *= 1.0 - 0.10 * (1.0 - smoothstep(0.8, 1.7, pb.x)) * some;
      way = mix(way, way * mix(0.90, 1.14, step(0.76, pb.y)), (1.0 - smoothstep(0.75, 0.95, pb.x)) * some);
      vec2 rut = tuft(gp.yx * 0.8 + 13.0, 1.4);
      way *= 1.0 + rut.x * 0.10 * fine;
      way *= 1.0 - 0.07 * smoothstep(0.9, 0.2, abs(pd - 0.95));`}
      // 草の側に落ちる細い陰で、道が少しへこんで見える
      land *= 1.0 - 0.24 * smoothstep(2.75, 2.2, pd);
      way *= 1.0 - 0.13 * smoothstep(1.55, 2.1, pd);
      diffuseColor.rgb = mix(land, way, road);`)
      .replace('#include <opaque_fragment>', `
      outgoingLight += diffuseColor.rgb * (lampAt(vAir) + veilAt(vAir));
      molten *= 1.0 - road;
      outgoingLight = mix(outgoingLight, mix(vec3(0.62, 0.10, 0.05), vec3(1.30, 0.52, 0.13), molten * molten), smoothstep(0.05, 0.6, molten));
      #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => `ground|${kind}|${!!stone}`;
  return mat;
}

// ---------------------------------------------------------------------
//  雲海：ゆがめた雲の高さから、太陽に向いた面と谷の影を描く。下の層が切れ間からのぞく
// ---------------------------------------------------------------------
export function cloudSea(th, quality) {
  const c = (v) => new THREE.Color(v);
  const lit = c(th.sea).lerp(c('#ffffff'), th.dark ? 0.16 : 0.75);
  const glow = c(th.light).lerp(c(th.sky[1]), 0.5);
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: air.uTime, uSun: air.uSun,
      uLit: { value: lit }, uGlow: { value: glow }, uGlowK: { value: th.dark ? 0.30 : 0.16 },
      uShadow: { value: c(th.seaShade || th.sea).lerp(c(th.sky[0]), 0.28) },
      uDeep: { value: c(th.sky[0]).lerp(c(th.seaShade || th.sea), 0.45).multiplyScalar(th.dark ? 0.8 : 0.96) },
      uFar: { value: c(th.fog).lerp(c(th.sky[1]), 0.4) },
    },
    defines: { OCT: quality > 0.5 ? 4 : 2, RICH: quality > 0.5 ? 1 : 0 },
    vertexShader: `varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `
      uniform float uTime, uGlowK; uniform vec3 uSun, uLit, uGlow, uShadow, uDeep, uFar; varying vec3 vW;
      ${NOISE}
      float puff(vec2 p){
        float a = 0.5, s = 0.0, k = 0.0;
        for (int i = 0; i < OCT; i++) { float n = vnoise(p); s += a * mix(vnoise(p + 7.7), min(1.0, abs(n * 2.0 - 1.0) * 1.7), 0.5); k += a; p = mat2(1.6, 1.2, -1.2, 1.6) * p + 3.1; a *= 0.5; }
        return s / k;
      }
      float height(vec2 p){
        vec2 w = vec2(vnoise(p * 0.6 + uTime * 0.012), vnoise(p * 0.6 + 11.0 - uTime * 0.010));
        return puff(p + w * 0.55 + vec2(uTime * 0.020, uTime * 0.007));
      }
      void main(){
        vec3 v = normalize(vW - cameraPosition);
        vec2 p = vW.xz * 0.021;
        float h = height(p);
        #if RICH
          p += v.xz / max(0.25, -v.y) * (h - 0.5) * 0.30; // 高い雲ほど手前に見せる
          h = height(p);
        #endif
        vec2 l = normalize(uSun.xz) * 0.11;
        float slope = h - height(p + l);
        float body = smoothstep(0.27, 0.47, h);
        float light = clamp(0.44 + slope * 5.6 + (h - 0.45) * 1.1, 0.0, 1.0);
        vec3 col = mix(uShadow, uLit, smoothstep(0.18, 0.78, light));
        col += uGlow * uGlowK * smoothstep(0.55, 1.0, light) * smoothstep(0.35, 0.7, h);
        #if RICH
          float low = vnoise(vW.xz * 0.011 + v.xz * 2.0 - uTime * 0.02);
          vec3 deep = mix(uDeep, uShadow, smoothstep(0.35, 0.75, low) * 0.7);
        #else
          vec3 deep = uDeep;
        #endif
        col = mix(deep, col, body);
        col = mix(col, uFar, smoothstep(240.0, 900.0, length(vW.xz - cameraPosition.xz)));
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  return mat;
}

// ---------------------------------------------------------------------
//  門の渦と、橋の先の光の幕
// ---------------------------------------------------------------------
export function vortex(inner, mid, outer, { spin = 1, dark = false } = {}) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { uTime: air.uTime, uGust: air.uGust, a: { value: new THREE.Color(inner) }, b: { value: new THREE.Color(mid) }, c: { value: new THREE.Color(outer) } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      uniform float uTime, uGust; uniform vec3 a, b, c; varying vec2 vUv;
      ${NOISE}
      void main(){
        float r = length(vUv), t = uTime * ${spin.toFixed(2)} * mix(0.25, 1.0, uGust);
        float an = atan(vUv.y, vUv.x) + 2.6 * log(r + 0.06) + t * 0.7; // 中心ほど強く巻く
        vec2 q = vec2(cos(an), sin(an)) * (1.0 + r * 2.0);
        float n = vnoise(q * 1.6 + 4.0) * 0.6 + vnoise(q * 3.7 - t * 0.3) * 0.4;
        float arm = 0.5 + 0.5 * sin(an * 3.0 + n * 3.4);
        vec3 col = mix(b, c, smoothstep(0.25, 0.95, r + (n - 0.5) * 0.4));
        col = mix(col, a, smoothstep(0.62, 1.0, arm) * (1.0 - r) * 0.95);
        col += a * ${dark ? '0.55' : '0.9'} * exp(-r * r * ${dark ? '26.0' : '13.0'});
        float star = step(0.965, hash21(floor(q * 9.0))) * smoothstep(0.45, 0.1, length(fract(q * 9.0) - 0.5));
        col += star * (0.5 + 0.5 * sin(t * 4.0 + n * 30.0)) * 1.2;
        ${dark ? 'col *= mix(0.35, 1.0, smoothstep(0.15, 0.7, r));' : ''}
        gl_FragColor = vec4(col, smoothstep(1.0, 0.93, r) * 0.95);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}
export function curtain(color) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    uniforms: { uTime: air.uTime, uCol: { value: new THREE.Color(color) } },
    vertexShader: 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      uniform float uTime; uniform vec3 uCol; varying vec2 vP;
      ${NOISE}
      void main(){
        float w = vP.x * 1.3 + sin(vP.y * 0.9 + uTime * 0.6) * 0.5;
        float s = vnoise(vec2(w * 2.2, uTime * 0.35)) * 0.6 + vnoise(vec2(w * 5.0 - uTime * 0.4, vP.y * 0.5)) * 0.4;
        float a = smoothstep(0.28, 0.85, s) * (1.0 - 0.18 * vP.y);
        gl_FragColor = vec4(uCol * (0.55 + 0.9 * s), clamp(a, 0.0, 1.0) * 0.6);
        #include <colorspace_fragment>
      }`,
  });
}

// ---------------------------------------------------------------------
//  木もれ日・月の光の筋。太陽の向きに傾けた板を足し算で重ねる
// ---------------------------------------------------------------------
export function sunbeams(spots, heightAt, color, power) {
  const pos = [], uv = [], seed = [], idx = [];
  // カメラの向きは固定なので、画面の左上から差しこんで見える向きにそろえ、板はいつもカメラへ向ける
  const dir = new THREE.Vector3(-0.42, 0.78, -0.46).normalize();
  const wide = new THREE.Vector3().crossVectors(new THREE.Vector3(0, -0.819, -0.574), dir).normalize();
  spots.forEach(([x, z, w, len, s], i) => {
    const y = heightAt(x, z);
    for (const [k, side] of [[0, -w], [0, w], [1, -w * 0.5], [1, w * 0.5]]) {
      pos.push(x + dir.x * len * k + wide.x * side, y + dir.y * len * k + wide.y * side, z + dir.z * len * k + wide.z * side);
    }
    uv.push(0, 0, 1, 0, 0, 1, 1, 1); seed.push(s, s, s, s);
    const k = i * 4; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('aSeed', new THREE.Float32BufferAttribute(seed, 1));
  geo.setIndex(idx);
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    uniforms: { uTime: air.uTime, uGust: air.uGust, uCol: { value: new THREE.Color(color) }, uPower: { value: power } },
    vertexShader: 'attribute float aSeed; varying vec2 vUv; varying float vS; void main(){ vUv = uv; vS = aSeed; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      uniform float uTime, uGust, uPower; uniform vec3 uCol; varying vec2 vUv; varying float vS;
      ${NOISE}
      void main(){
        float t = uTime * uGust;
        float side = smoothstep(0.0, 0.42, vUv.x) * smoothstep(1.0, 0.58, vUv.x);
        float ray = 0.45 + 0.75 * vnoise(vec2(vUv.x * 7.0 + vS * 50.0 + t * 0.06, t * 0.11 + vS * 9.0));
        float live = 0.45 + 0.55 * sin(t * 0.33 + vS * 40.0);
        float a = side * ray * smoothstep(0.0, 0.10, vUv.y) * pow(max(0.0, 1.0 - vUv.y), 1.4) * max(0.12, live);
        gl_FragColor = vec4(uCol, a * uPower);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 4; mesh.frustumCulled = false;
  return mesh;
}
