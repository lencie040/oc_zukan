// 画面の仕上げ（接地の陰・ブルーム＝光のにじみ・マップごとの色あわせ・ビネット）
// 画質「きれい」のときだけ使う。いったん半精度の画像に描いてから、奥行きと明るさを見て重ねる。
import * as THREE from '../lib/three.module.min.js';

const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

function pass(fragmentShader, uniforms) {
  return new THREE.ShaderMaterial({ uniforms, vertexShader: VS, fragmentShader, depthTest: false, depthWrite: false });
}

export class PostFX {
  constructor(renderer) {
    this.r = renderer;
    this.scene = new THREE.Scene();
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
    const half = { type: THREE.HalfFloatType, depthBuffer: false };
    const target = () => new THREE.WebGLRenderTarget(4, 4, half);
    this.main = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
    this.main.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);
    // ブルームは 1/2・1/4・1/8 の3段。小さい段ほど広くにじむ
    this.levels = [1, 2, 3].map((shift) => ({ shift, a: target(), b: target(), w: 4, h: 4 }));
    this.ao1 = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false });
    this.ao2 = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false });

    // 明るいところだけ取り出す（ひざ付きのしきい値）
    this.bright = pass(`
      uniform sampler2D tDiffuse; uniform float threshold; uniform float knee; varying vec2 vUv;
      void main(){
        vec3 c = min(texture2D(tDiffuse, vUv).rgb, vec3(12.0));
        float l = max(c.r, max(c.g, c.b));
        float s = clamp(l - threshold + knee, 0.0, 2.0 * knee);
        s = s * s / (4.0 * knee + 1e-4);
        float w = max(s, l - threshold) / max(l, 1e-4);
        gl_FragColor = vec4(c * w, 1.0);
      }`, { tDiffuse: { value: null }, threshold: { value: 1.08 }, knee: { value: 0.25 } });

    // 9タップのガウスぼかし（線形補間を使って5回の読み出しで済ませる）
    this.blur = pass(`
      uniform sampler2D tDiffuse; uniform vec2 dir; varying vec2 vUv;
      void main(){
        vec3 c = texture2D(tDiffuse, vUv).rgb * 0.227027;
        c += (texture2D(tDiffuse, vUv + dir * 1.3846154).rgb + texture2D(tDiffuse, vUv - dir * 1.3846154).rgb) * 0.3162162;
        c += (texture2D(tDiffuse, vUv + dir * 3.2307692).rgb + texture2D(tDiffuse, vUv - dir * 3.2307692).rgb) * 0.0702703;
        gl_FragColor = vec4(c, 1.0);
      }`, { tDiffuse: { value: null }, dir: { value: new THREE.Vector2() } });

    // 接地の陰：奥行きから面の向きを割り出し、まわりにせり上がった物がある所だけ暗くする
    this.ao = pass(`
      uniform sampler2D tDepth; uniform vec2 uTexel; uniform vec2 uHalf; uniform float uNear, uFar; varying vec2 vUv;
      float viewZ(vec2 uv){ float d = texture2D(tDepth, uv).x; return uNear * uFar / (uFar - d * (uFar - uNear)); }
      vec3 at(vec2 uv){ float z = viewZ(uv); return vec3((uv * 2.0 - 1.0) * uHalf * z, -z); }
      void main(){
        vec3 p = at(vUv);
        if (-p.z > 160.0) { gl_FragColor = vec4(1.0); return; }
        // 物のふちで向きが乱れないよう、奥行きの差が小さい側どうしで傾きをとる
        vec3 r = at(vUv + vec2(uTexel.x, 0.0)) - p, l = p - at(vUv - vec2(uTexel.x, 0.0));
        vec3 u = at(vUv + vec2(0.0, uTexel.y)) - p, d = p - at(vUv - vec2(0.0, uTexel.y));
        vec3 n = normalize(cross(abs(r.z) < abs(l.z) ? r : l, abs(u.z) < abs(d.z) ? u : d));
        float turn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2831;
        float rad = 1.25 / -p.z, occ = 0.0;
        for (int i = 0; i < 12; i++) {
          float k = (float(i) + 0.5) / 12.0, a = turn + float(i) * 2.39996;
          vec3 v = at(vUv + vec2(cos(a), sin(a)) * sqrt(k) * rad / (2.0 * uHalf)) - p;
          float len = length(v);
          occ += max(0.0, dot(v, n) / (len + 1e-3) - 0.14) * smoothstep(1.7, 0.5, len);
        }
        gl_FragColor = vec4(vec3(clamp(1.0 - occ / 12.0 * 2.3, 0.0, 1.0)), 1.0);
      }`, {
      tDepth: { value: null }, uTexel: { value: new THREE.Vector2() }, uHalf: { value: new THREE.Vector2() },
      uNear: { value: 0.5 }, uFar: { value: 2600 },
    });
    this.aoBlur = pass(`
      uniform sampler2D tDiffuse; uniform vec2 uTexel; varying vec2 vUv;
      void main(){
        float s = 0.0;
        for (int x = -1; x <= 2; x++) for (int y = -1; y <= 2; y++) s += texture2D(tDiffuse, vUv + (vec2(float(x), float(y)) - 0.5) * uTexel).r;
        gl_FragColor = vec4(vec3(s / 16.0), 1.0);
      }`, { tDiffuse: { value: null }, uTexel: { value: new THREE.Vector2() } });

    // 仕上げ：陰とブルームを重ね、影と光に別々の色をのせる。白飛びはなだらかに丸める
    this.comp = pass(`
      uniform sampler2D tScene, tB1, tB2, tB3, tAO;
      uniform float uBloom, uSat, uVig, uContrast, uAO; uniform vec3 uLow, uHigh, uAOCol;
      varying vec2 vUv;
      vec3 toSRGB(vec3 c){ c = clamp(c, 0.0, 1.0); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c)); }
      vec3 shoulder(vec3 c){ vec3 x = max(c - 0.72, 0.0); return min(c, vec3(0.72)) + 0.28 * (1.0 - exp(-x / 0.28)); }
      void main(){
        vec3 c = texture2D(tScene, vUv).rgb;
        float ao = mix(1.0, texture2D(tAO, vUv).r, uAO);
        c *= mix(uAOCol, vec3(1.0), ao);
        c += (texture2D(tB1, vUv).rgb * 0.62 + texture2D(tB2, vUv).rgb * 0.72 + texture2D(tB3, vUv).rgb * 0.62) * uBloom;
        c = shoulder(c);
        // ここから先は見た目の明るさ（sRGB）で調整する
        c = toSRGB(c);
        float l = dot(c, vec3(0.299, 0.587, 0.114));
        c = mix(vec3(l), c, uSat);
        c = mix(c, c * c * (3.0 - 2.0 * c), uContrast);
        c += mix(uLow, uHigh, smoothstep(0.12, 0.88, l)) * (1.0 - abs(l * 2.0 - 1.0) * 0.55);
        vec2 d = (vUv - 0.5) * vec2(1.0, 0.82);
        c *= 1.0 - uVig * smoothstep(0.34, 0.86, length(d));
        // 空や水のなだらかな色に段が出ないよう、ごく小さな粒をまぜる
        float g = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
        gl_FragColor = vec4(c + (g - 0.5) / 255.0, 1.0);
      }`, {
      tScene: { value: null }, tB1: { value: null }, tB2: { value: null }, tB3: { value: null }, tAO: { value: null },
      uBloom: { value: 0.85 }, uSat: { value: 1.14 }, uVig: { value: 0.24 }, uContrast: { value: 0.3 }, uAO: { value: 0.85 },
      uLow: { value: new THREE.Vector3() }, uHigh: { value: new THREE.Vector3() }, uAOCol: { value: new THREE.Color(0.3, 0.3, 0.42) },
    });
    this.u = this.comp.uniforms;
  }

  // 島の空の色から、影・光にのせる色を決める
  setMood(th) {
    const tone = (hex, k, out) => {
      const c = new THREE.Color(hex).convertLinearToSRGB();
      const l = c.r * 0.299 + c.g * 0.587 + c.b * 0.114;
      out.set((c.r - l) * k, (c.g - l) * k, (c.b - l) * k);
    };
    tone(th.sky[0], th.dark ? 0.10 : 0.085, this.u.uLow.value);
    tone(th.light, th.dark ? 0.16 : 0.24, this.u.uHigh.value);
    this.u.uContrast.value = th.dark ? 0.06 : 0.3;
    this.u.uVig.value = th.dark ? 0.2 : 0.24;
    this.u.uAOCol.value.set(th.sky[0]).lerp(new THREE.Color(0.18, 0.16, 0.3), 0.6).multiplyScalar(th.dark ? 0.8 : 0.9);
  }

  setSize(w, h) {
    w = Math.max(4, Math.floor(w)); h = Math.max(4, Math.floor(h));
    // 大きすぎる画面ではMSAAを控えめに（メモリ節約）
    this.main.samples = w * h > 4.2e6 ? 2 : 4;
    this.main.setSize(w, h);
    for (const lv of this.levels) {
      lv.w = Math.max(4, w >> lv.shift); lv.h = Math.max(4, h >> lv.shift);
      lv.a.setSize(lv.w, lv.h); lv.b.setSize(lv.w, lv.h);
    }
    const aw = Math.max(4, w >> 1), ah = Math.max(4, h >> 1);
    this.ao1.setSize(aw, ah); this.ao2.setSize(aw, ah);
    this.ao.uniforms.uTexel.value.set(1 / w, 1 / h);
    this.aoBlur.uniforms.uTexel.value.set(1 / aw, 1 / ah);
  }

  draw(mat, target) {
    this.quad.material = mat;
    this.r.setRenderTarget(target);
    this.r.render(this.scene, this.cam);
  }

  render(scene, camera) {
    const r = this.r;
    r.setRenderTarget(this.main);
    r.render(scene, camera);
    // 接地の陰
    const ao = this.ao.uniforms, tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    ao.tDepth.value = this.main.depthTexture;
    ao.uHalf.value.set(tan * camera.aspect, tan); ao.uNear.value = camera.near; ao.uFar.value = camera.far;
    this.draw(this.ao, this.ao1);
    this.aoBlur.uniforms.tDiffuse.value = this.ao1.texture;
    this.draw(this.aoBlur, this.ao2);
    // ブルーム
    this.bright.uniforms.tDiffuse.value = this.main.texture;
    this.draw(this.bright, this.levels[0].a);
    const bl = this.blur.uniforms;
    this.levels.forEach((lv, i) => {
      const step = i ? 2 : 1;
      bl.tDiffuse.value = this.levels[Math.max(0, i - 1)].a.texture; bl.dir.value.set(step / lv.w, 0); this.draw(this.blur, lv.b);
      bl.tDiffuse.value = lv.b.texture; bl.dir.value.set(0, step / lv.h); this.draw(this.blur, lv.a);
    });
    // 仕上げ
    this.u.tScene.value = this.main.texture;
    this.u.tAO.value = this.ao2.texture;
    this.levels.forEach((lv, i) => { this.u['tB' + (i + 1)].value = lv.a.texture; });
    this.draw(this.comp, null);
  }

  dispose() {
    this.main.depthTexture.dispose();
    for (const t of [this.main, this.ao1, this.ao2, ...this.levels.flatMap((lv) => [lv.a, lv.b])]) t.dispose();
    for (const m of [this.bright, this.blur, this.ao, this.aoBlur, this.comp]) m.dispose();
    this.quad.geometry.dispose();
  }
}
