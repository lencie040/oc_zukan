import * as THREE from '../lib/three.module.min.js';

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 2D value noise
export function makeNoise(seed) {
  const rnd = mulberry32(seed);
  const perm = new Uint8Array(512);
  const vals = new Float32Array(256);
  for (let i = 0; i < 256; i++) { perm[i] = i; vals[i] = rnd(); }
  for (let i = 255; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [perm[i], perm[j]] = [perm[j], perm[i]]; }
  for (let i = 0; i < 256; i++) perm[i + 256] = perm[i];
  const h = (x, y) => vals[perm[(perm[x & 255] + y) & 255]];
  const s = (t) => t * t * (3 - 2 * t);
  function n2(x, y) {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = x - xi, yf = y - yi;
    const a = h(xi, yi), b = h(xi + 1, yi), c = h(xi, yi + 1), d = h(xi + 1, yi + 1);
    const u = s(xf), v = s(yf);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }
  return function fbm(x, y, oct = 4) {
    let amp = 1, f = 1, sum = 0, norm = 0;
    for (let i = 0; i < oct; i++) { sum += amp * n2(x * f, y * f); norm += amp; amp *= 0.5; f *= 2.03; }
    return sum / norm;
  };
}

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, t) => { const x = clamp((t - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
export const dist2 = (ax, az, bx, bz) => { const dx = ax - bx, dz = az - bz; return dx * dx + dz * dz; };
export const rand = (a, b) => a + Math.random() * (b - a);
export const pick = (arr, r = Math.random) => arr[Math.floor(r() * arr.length)];
export const uid = () => Math.random().toString(36).slice(2, 10);

export function angleDiff(a, b) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

const texCache = new Map();
export function canvasTexture(key, w, h, draw) {
  if (texCache.has(key)) return texCache.get(key);
  const c = makeCanvas(w, h);
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  texCache.set(key, t);
  return t;
}

export function blobTexture() {
  return canvasTexture('blob', 128, 128, (g, w, h) => {
    const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(40,30,80,0.45)');
    gr.addColorStop(0.6, 'rgba(40,30,80,0.22)');
    gr.addColorStop(1, 'rgba(40,30,80,0)');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  });
}

export function glowTexture() {
  return canvasTexture('glow', 128, 128, (g, w, h) => {
    const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.25, 'rgba(255,255,255,0.8)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  });
}

export function starTexture() {
  return canvasTexture('star', 128, 128, (g) => {
    g.translate(64, 64);
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, 60);
    gr.addColorStop(0, 'rgba(255,255,255,0.9)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.beginPath(); g.arc(0, 0, 60, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#fff';
    g.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 ? 14 : 38;
      const a = -Math.PI / 2 + i * Math.PI / 5;
      g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    g.closePath(); g.fill();
  });
}

export function ringTexture() {
  return canvasTexture('ring', 128, 128, (g) => {
    g.translate(64, 64);
    g.strokeStyle = 'rgba(255,255,255,1)';
    g.lineWidth = 7;
    g.beginPath(); g.arc(0, 0, 54, 0, Math.PI * 2); g.stroke();
    g.lineWidth = 2; g.globalAlpha = 0.6;
    g.beginPath(); g.arc(0, 0, 44, 0, Math.PI * 2); g.stroke();
  });
}

export function cloudTexture() {
  return canvasTexture('cloud', 256, 256, (g) => {
    const rnd = mulberry32(7);
    for (let i = 0; i < 26; i++) {
      const x = 128 + (rnd() - 0.5) * 140, y = 140 + (rnd() - 0.5) * 60, r = 30 + rnd() * 45;
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, 'rgba(255,255,255,0.9)');
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
    }
  });
}

export function seaTexture() {
  return canvasTexture('sea', 512, 512, (g, w, h) => {
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
    const rnd = mulberry32(42);
    for (let i = 0; i < 260; i++) {
      const x = rnd() * w, y = rnd() * h, r = 20 + rnd() * 70;
      const a = 0.05 + rnd() * 0.12;
      for (const [ox, oy] of [[0, 0], [w, 0], [-w, 0], [0, h], [0, -h]]) {
        const gr = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
        gr.addColorStop(0, `rgba(120,140,200,${a})`);
        gr.addColorStop(1, 'rgba(120,140,200,0)');
        g.fillStyle = gr; g.beginPath(); g.arc(x + ox, y + oy, r, 0, Math.PI * 2); g.fill();
      }
    }
  });
}

// 絵文字のバッジ（施設の目印など）
export function emojiTexture(emoji, ring = '#ffffff') {
  return canvasTexture('emoji:' + emoji + ring, 128, 128, (g) => {
    g.translate(64, 64);
    g.fillStyle = 'rgba(60,40,110,0.25)'; g.beginPath(); g.arc(0, 4, 52, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#ffffff'; g.beginPath(); g.arc(0, 0, 50, 0, Math.PI * 2); g.fill();
    g.lineWidth = 6; g.strokeStyle = ring; g.stroke();
    g.font = '64px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(emoji, 0, 4);
  });
}

// 文字の看板テクスチャ
export function signTexture(text, sub, color = '#6aa8ff') {
  return canvasTexture('sign:' + text + sub + color, 512, 200, (g, w, h) => {
    g.fillStyle = 'rgba(50,30,100,0.22)';
    roundRect(g, 14, 18, w - 28, h - 24, 40); g.fill();
    g.fillStyle = '#ffffff';
    roundRect(g, 8, 8, w - 16, h - 22, 40); g.fill();
    g.save(); g.clip();
    const gr = g.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(1, color + '33');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.restore();
    roundRect(g, 8, 8, w - 16, h - 22, 40);
    g.lineWidth = 10; g.strokeStyle = color; g.stroke();
    g.fillStyle = '#3d3566';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = '800 62px "M PLUS Rounded 1c", "Hiragino Maru Gothic ProN", sans-serif';
    g.fillText(text, w / 2, sub ? 72 : (h - 14) / 2);
    if (sub) { g.font = '800 38px "M PLUS Rounded 1c", "Hiragino Maru Gothic ProN", sans-serif'; g.fillStyle = color; g.fillText(sub, w / 2, 135); }
  });
}

export function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

export function colorMix(a, b, t) {
  return new THREE.Color(a).lerp(new THREE.Color(b), t);
}

export const storage = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* 保存できない環境 */ } },
  del(k) { try { localStorage.removeItem(k); } catch { /* */ } },
};
