// 画面の仕上げ（ブルーム＝光のにじみ・ビネット・色味・フラッシュ）
// 画質「きれい」のときだけ使う。いったん半精度の画像に描いてから、明るいところをぼかして重ねる。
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
    this.main = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
    this.a1 = new THREE.WebGLRenderTarget(4, 4, half);
    this.b1 = new THREE.WebGLRenderTarget(4, 4, half);
    this.a2 = new THREE.WebGLRenderTarget(4, 4, half);
    this.b2 = new THREE.WebGLRenderTarget(4, 4, half);

    // 明るいところだけ取り出す（ひざ付きのしきい値）
    this.bright = pass(`
      uniform sampler2D tDiffuse; uniform float threshold; uniform float knee; varying vec2 vUv;
      void main(){
        vec3 c = texture2D(tDiffuse, vUv).rgb;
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

    // 仕上げ：ブルームを足して、彩度・ビネット・フラッシュ・モノクロ化
    this.comp = pass(`
      uniform sampler2D tScene; uniform sampler2D tB1; uniform sampler2D tB2;
      uniform float uBloom; uniform float uSat; uniform float uVig; uniform float uDesat;
      uniform float uFlash; uniform vec3 uFlashCol; uniform vec3 uTint;
      varying vec2 vUv;
      vec3 toSRGB(vec3 c){ c = clamp(c, 0.0, 1.0); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c)); }
      void main(){
        vec3 c = texture2D(tScene, vUv).rgb;
        vec3 b = texture2D(tB1, vUv).rgb * 0.75 + texture2D(tB2, vUv).rgb * 1.1;
        c += b * uBloom;
        c *= uTint;
        float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
        c = mix(vec3(l), c, uSat * (1.0 - uDesat));
        vec2 d = (vUv - 0.5) * vec2(1.0, 0.82);
        float v = smoothstep(0.85, 0.32, length(d));
        c *= mix(1.0, 0.62 + 0.38 * v, uVig);
        c = mix(c, uFlashCol, uFlash);
        gl_FragColor = vec4(toSRGB(c), 1.0);
      }`, {
      tScene: { value: null }, tB1: { value: null }, tB2: { value: null },
      uBloom: { value: 0.9 }, uSat: { value: 1.16 }, uVig: { value: 0.55 }, uDesat: { value: 0 },
      uFlash: { value: 0 }, uFlashCol: { value: new THREE.Color(1, 1, 1) }, uTint: { value: new THREE.Color(1, 1, 1) },
    });
    this.u = this.comp.uniforms;
  }

  setSize(w, h) {
    w = Math.max(4, Math.floor(w)); h = Math.max(4, Math.floor(h));
    // 大きすぎる画面ではMSAAを控えめに（メモリ節約）
    this.main.samples = w * h > 4.2e6 ? 2 : 4;
    this.main.setSize(w, h);
    const w1 = Math.max(4, w >> 1), h1 = Math.max(4, h >> 1);
    const w2 = Math.max(4, w >> 2), h2 = Math.max(4, h >> 2);
    this.a1.setSize(w1, h1); this.b1.setSize(w1, h1);
    this.a2.setSize(w2, h2); this.b2.setSize(w2, h2);
    this.size1 = [w1, h1]; this.size2 = [w2, h2];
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
    // ブルーム（1/2 と 1/4 の2段）
    this.bright.uniforms.tDiffuse.value = this.main.texture;
    this.draw(this.bright, this.a1);
    const bl = this.blur.uniforms;
    bl.tDiffuse.value = this.a1.texture; bl.dir.value.set(1 / this.size1[0], 0); this.draw(this.blur, this.b1);
    bl.tDiffuse.value = this.b1.texture; bl.dir.value.set(0, 1 / this.size1[1]); this.draw(this.blur, this.a1);
    bl.tDiffuse.value = this.a1.texture; bl.dir.value.set(2 / this.size2[0], 0); this.draw(this.blur, this.b2);
    bl.tDiffuse.value = this.b2.texture; bl.dir.value.set(0, 2 / this.size2[1]); this.draw(this.blur, this.a2);
    // 仕上げ
    this.u.tScene.value = this.main.texture;
    this.u.tB1.value = this.a1.texture;
    this.u.tB2.value = this.a2.texture;
    this.draw(this.comp, null);
  }

  dispose() {
    for (const t of [this.main, this.a1, this.b1, this.a2, this.b2]) t.dispose();
    for (const m of [this.bright, this.blur, this.comp]) m.dispose();
    this.quad.geometry.dispose();
  }
}
