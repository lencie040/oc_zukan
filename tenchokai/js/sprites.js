// 敵のイラスト（ばぼちゃんのような線画＋グラデのゆるい絵柄で、その場で描く）
import { canvasTexture } from './util.js';

const LINE = '#3d3566';

function grad(g, x, y, r, c1, c2) {
  const gr = g.createRadialGradient(x - r * 0.3, y - r * 0.4, r * 0.1, x, y, r * 1.1);
  gr.addColorStop(0, c1); gr.addColorStop(1, c2);
  return gr;
}
function circle(g, x, y, r, fill, stroke = true) {
  g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2);
  g.fillStyle = fill; g.fill();
  if (stroke) { g.lineWidth = 3; g.strokeStyle = LINE; g.stroke(); }
}
function eyes(g, x, y, gap, r, kind = 'round') {
  for (const s of [-1, 1]) {
    const ex = x + s * gap;
    if (kind === 'sleep') {
      g.lineWidth = 4; g.strokeStyle = LINE; g.beginPath();
      g.arc(ex, y, r, 0.15 * Math.PI, 0.85 * Math.PI); g.stroke();
      continue;
    }
    if (kind === 'bolt') {
      circle(g, ex, y, r * 1.25, '#555');
      circle(g, ex, y, r, '#151515', false);
      g.strokeStyle = '#ffe04a'; g.lineWidth = 3.5; g.beginPath();
      g.moveTo(ex + r * 0.2, y - r * 0.6); g.lineTo(ex - r * 0.25, y + r * 0.05); g.lineTo(ex + r * 0.25, y + r * 0.05); g.lineTo(ex - r * 0.2, y + r * 0.6); g.stroke();
      continue;
    }
    g.beginPath(); g.ellipse(ex, y, r * 0.8, r, 0, 0, Math.PI * 2); g.fillStyle = '#2a2350'; g.fill();
    circle(g, ex - r * 0.25, y - r * 0.35, r * 0.32, '#fff', false);
    circle(g, ex + r * 0.25, y + r * 0.3, r * 0.14, '#9fd2ff', false);
  }
}
function blush(g, x, y, gap) {
  g.fillStyle = 'rgba(255,140,180,0.45)';
  for (const s of [-1, 1]) { g.beginPath(); g.ellipse(x + s * gap, y, 11, 6, 0, 0, Math.PI * 2); g.fill(); }
}
function crown(g, x, y, w) {
  g.beginPath();
  g.moveTo(x - w, y); g.lineTo(x - w, y - w * 0.8); g.lineTo(x - w * 0.5, y - w * 0.35);
  g.lineTo(x, y - w * 1.05); g.lineTo(x + w * 0.5, y - w * 0.35); g.lineTo(x + w, y - w * 0.8); g.lineTo(x + w, y);
  g.closePath(); g.fillStyle = '#ffd36e'; g.fill(); g.lineWidth = 3; g.strokeStyle = LINE; g.stroke();
  circle(g, x, y - w * 0.45, w * 0.16, '#ff9cc8');
}
function feet(g, x, y, gap, c = '#eef0ff') {
  for (const s of [-1, 1]) { g.beginPath(); g.ellipse(x + s * gap, y, 20, 11, 0, 0, Math.PI * 2); g.fillStyle = c; g.fill(); g.lineWidth = 3; g.strokeStyle = LINE; g.stroke(); }
}

const DRAW = {
  moth(g, d) {
    const gold = d.accent;
    for (const side of [-1, 1]) {
      g.save(); g.translate(128, 153); g.scale(side, 1);
      g.strokeStyle = LINE; g.lineWidth = 4; g.lineJoin = 'round';
      g.beginPath(); g.moveTo(18, 1);
      g.bezierCurveTo(57, -75, 114, -99, 119, -77);
      g.quadraticCurveTo(121, -15, 82, 0);
      g.bezierCurveTo(128, 32, 74, 96, 28, 47);
      g.closePath(); g.fillStyle = grad(g, 70, -18, 100, d.color, '#392759'); g.fill(); g.stroke();
      g.strokeStyle = gold; g.lineWidth = 3; g.beginPath();
      g.moveTo(36, -5); g.quadraticCurveTo(100, -14, 107, -71); g.stroke();
      circle(g, 72, 26, 15, gold); circle(g, 72, 26, 9, d.color, false);
      g.fillStyle = gold; g.beginPath(); g.moveTo(78, -55); g.lineTo(84, -42); g.lineTo(93, -40); g.lineTo(77, -29); g.lineTo(67, -38); g.fill();
      g.strokeStyle = LINE; g.beginPath(); g.moveTo(15, -38); g.quadraticCurveTo(15, -82, 42, -85); g.stroke();
      circle(g, 42, -85, 6, gold);
      g.restore();
    }
    feet(g, 128, 240, 19, gold);
    circle(g, 128, 193, 43, grad(g, 128, 188, 47, d.color, '#403166'));
    circle(g, 128, 145, 58, grad(g, 128, 138, 62, '#fff3eb', d.color));
    if (d.boss) {
      g.beginPath(); g.moveTo(70, 116); g.quadraticCurveTo(126, 145, 186, 116);
      g.quadraticCurveTo(180, 184, 128, 169); g.quadraticCurveTo(75, 184, 70, 116);
      g.fillStyle = '#332349'; g.fill(); g.strokeStyle = gold; g.lineWidth = 4; g.stroke();
      for (const x of [104, 152]) circle(g, x, 148, 10, gold, false);
    } else { eyes(g, 128, 145, 23, 10); blush(g, 128, 164, 34); }
    circle(g, 128, 201, 11, gold);
  },
  lantern(g, d) {
    const c = d.accent;
    g.strokeStyle = LINE; g.lineWidth = 6;
    g.beginPath(); g.arc(128, 72, 28, Math.PI, 2 * Math.PI); g.stroke();
    circle(g, 128, 144, 79, grad(g, 128, 166, 83, '#fffacc', d.color));
    for (const y of [72, 215]) {
      g.beginPath(); g.roundRect(83, y - 9, 90, 18, 9); g.fillStyle = '#654976'; g.fill(); g.stroke();
      circle(g, 128, y, 8, c);
    }
    for (const x of [63, 193]) circle(g, x, 177, 14, c);
    eyes(g, 128, 135, 28, 12); blush(g, 128, 158, 43);
    circle(g, 128, 241, 11, c);
  },
  cloud(g, d) {
    feet(g, 100, 236, 0); feet(g, 156, 236, 0);
    const parts = [[128, 150, 70], [72, 170, 44], [184, 170, 44], [96, 120, 42], [160, 118, 46]];
    g.lineWidth = 6; g.strokeStyle = LINE;
    for (const [x, y, r] of parts) { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.stroke(); }
    for (const [x, y, r] of parts) { g.beginPath(); g.arc(x, y, r - 1.5, 0, Math.PI * 2); g.fillStyle = grad(g, x, y, r, '#ffffff', d.accent); g.fill(); }
    eyes(g, 128, 156, 30, 12); blush(g, 128, 180, 46);
    g.lineWidth = 3; g.strokeStyle = LINE; g.beginPath(); g.arc(128, 178, 8, 0.1 * Math.PI, 0.9 * Math.PI); g.stroke();
  },
  bird(g, d) {
    feet(g, 128, 238, 22, '#ffb36e');
    g.beginPath(); g.moveTo(40, 150); g.quadraticCurveTo(10, 120, 30, 100); g.quadraticCurveTo(60, 120, 70, 150); g.fillStyle = d.accent; g.fill(); g.lineWidth = 3; g.strokeStyle = LINE; g.stroke();
    circle(g, 128, 150, 82, grad(g, 128, 150, 82, '#ffffff', d.color));
    g.beginPath(); g.ellipse(176, 170, 34, 22, -0.5, 0, Math.PI * 2); g.fillStyle = d.accent; g.fill(); g.stroke();
    eyes(g, 112, 132, 26, 11);
    g.beginPath(); g.moveTo(104, 152); g.lineTo(120, 166); g.lineTo(88, 164); g.closePath(); g.fillStyle = '#ffb36e'; g.fill(); g.stroke();
    blush(g, 112, 160, 42);
    g.beginPath(); g.moveTo(128, 70); g.quadraticCurveTo(140, 40, 160, 46); g.stroke();
  },
  bug(g, d) {
    feet(g, 128, 236, 40, '#d8ffd0');
    circle(g, 128, 160, 76, grad(g, 128, 160, 76, '#f4ffe8', d.color));
    for (const [x, y] of [[90, 150], [160, 186], [170, 128]]) circle(g, x, y, 10, d.accent);
    g.lineWidth = 3; g.strokeStyle = LINE;
    for (const s of [-1, 1]) { g.beginPath(); g.moveTo(128 + s * 24, 92); g.quadraticCurveTo(128 + s * 40, 50, 128 + s * 56, 40); g.stroke(); circle(g, 128 + s * 56, 40, 9, d.accent); }
    eyes(g, 128, 150, 28, 12); blush(g, 128, 176, 44);
  },
  mushroom(g, d) {
    feet(g, 128, 238, 24);
    g.beginPath(); g.roundRect(90, 140, 76, 96, 30); g.fillStyle = '#fff8ee'; g.fill(); g.lineWidth = 3; g.strokeStyle = LINE; g.stroke();
    g.beginPath(); g.ellipse(128, 130, 104, 66, 0, Math.PI, 0); g.quadraticCurveTo(128, 170, 24, 130); g.fillStyle = grad(g, 128, 100, 100, '#ffe1ef', d.color); g.fill(); g.stroke();
    for (const [x, y, r] of [[90, 96, 14], [150, 82, 18], [190, 116, 11], [60, 122, 9]]) circle(g, x, y, r, '#fff');
    eyes(g, 128, 186, 18, 9, 'sleep'); blush(g, 128, 200, 30);
  },
  fox(g, d) {
    g.lineWidth = 3; g.strokeStyle = LINE;
    g.beginPath(); g.moveTo(190, 200); g.bezierCurveTo(250, 190, 250, 110, 210, 120); g.bezierCurveTo(230, 150, 210, 180, 180, 180); g.fillStyle = d.accent; g.fill(); g.stroke();
    feet(g, 128, 236, 30, '#ffffff');
    g.beginPath(); g.ellipse(128, 180, 66, 52, 0, 0, Math.PI * 2); g.fillStyle = grad(g, 128, 180, 66, '#ffffff', d.color); g.fill(); g.stroke();
    for (const s of [-1, 1]) { g.beginPath(); g.moveTo(128 + s * 30, 92); g.lineTo(128 + s * 58, 36); g.lineTo(128 + s * 66, 104); g.closePath(); g.fillStyle = d.color; g.fill(); g.stroke(); }
    circle(g, 128, 116, 56, grad(g, 128, 116, 56, '#ffffff', d.color));
    eyes(g, 128, 112, 24, 10); blush(g, 128, 134, 38);
    circle(g, 128, 128, 5, LINE, false);
  },
  snowman(g, d) {
    circle(g, 128, 186, 62, grad(g, 128, 186, 62, '#ffffff', '#d9efff'));
    circle(g, 128, 98, 46, grad(g, 128, 98, 46, '#ffffff', '#d9efff'));
    g.beginPath(); g.roundRect(80, 132, 96, 18, 9); g.fillStyle = d.accent; g.fill(); g.lineWidth = 3; g.strokeStyle = LINE; g.stroke();
    g.beginPath(); g.moveTo(160, 140); g.lineTo(176, 178); g.lineTo(154, 176); g.closePath(); g.fill(); g.stroke();
    eyes(g, 128, 94, 18, 8); blush(g, 128, 112, 30);
    g.beginPath(); g.ellipse(128, 56, 40, 12, 0, 0, Math.PI * 2); g.fillStyle = '#9fd2ff'; g.fill(); g.stroke();
  },
  spark(g, d) {
    g.lineWidth = 3; g.strokeStyle = LINE;
    for (const s of [-1, 1]) {
      g.beginPath(); g.moveTo(128 + s * 50, 170); g.lineTo(128 + s * 96, 196); g.lineWidth = 16; g.strokeStyle = '#78e6a8'; g.stroke();
      g.lineWidth = 3; g.strokeStyle = LINE; circle(g, 128 + s * 100, 198, 16, '#eef0ff');
    }
    feet(g, 128, 238, 30);
    g.beginPath(); g.moveTo(128, 64); g.quadraticCurveTo(140, 30, 160, 34); g.stroke();
    g.beginPath(); g.arc(128, 150, 84, Math.PI, 0);
    g.lineTo(212, 190);
    for (let i = 0; i <= 6; i++) g.quadraticCurveTo(212 - i * 28 - 14, 210 - (i % 2) * 10, 212 - (i + 1) * 28, 196);
    g.closePath(); g.fillStyle = grad(g, 128, 140, 90, '#ffffff', d.color); g.fill(); g.stroke();
    eyes(g, 128, 130, 34, 14, 'bolt');
    g.fillStyle = '#ffd93b';
    for (const s of [-1, 1]) { g.beginPath(); g.ellipse(128 + s * 34, 104, 12, 5, s * 0.5, 0, Math.PI * 2); g.fill(); }
  },
  leaf(g, d) {
    feet(g, 128, 238, 24);
    g.beginPath(); g.moveTo(128, 30); g.bezierCurveTo(230, 90, 220, 220, 128, 226); g.bezierCurveTo(36, 220, 26, 90, 128, 30);
    g.fillStyle = grad(g, 128, 130, 100, d.accent, d.color); g.fill(); g.lineWidth = 3; g.strokeStyle = LINE; g.stroke();
    g.beginPath(); g.moveTo(128, 40); g.lineTo(128, 110); g.strokeStyle = 'rgba(61,53,102,0.5)'; g.stroke();
    eyes(g, 128, 146, 26, 11); blush(g, 128, 170, 40);
  },
  core(g, d) {
    // 金の枠と稲妻の紋章で、採取用の翠晶と区別する。
    function facet(points, color, stroke = false) {
      g.beginPath();
      for (const [x, y] of points) g.lineTo(x, y);
      g.closePath(); g.fillStyle = color; g.fill();
      if (stroke) { g.lineWidth = 6; g.strokeStyle = LINE; g.stroke(); }
    }
    g.lineJoin = 'round';
    facet([[128, 9], [207, 112], [128, 244], [49, 112]], d.accent, true);
    facet([[128, 26], [194, 112], [128, 223], [62, 112]], d.color);
    facet([[128, 26], [128, 120], [62, 112]], '#dcfff6');
    facet([[194, 112], [128, 223], [128, 120]], '#397797');
    facet([[143, 58], [91, 134], [124, 130], [110, 180], [165, 103], [133, 108]], d.accent, true);
    for (const x of [26, 230]) facet([[x, 99], [x+12, 125], [x, 152], [x-12, 125]], d.accent, true);
  },
  golem(g, d) {
    g.lineWidth = 3; g.strokeStyle = LINE;
    for (const s of [-1, 1]) { g.beginPath(); g.roundRect(128 + s * 74 - 20, 120, 40, 80, 14); g.fillStyle = d.accent; g.fill(); g.stroke(); }
    feet(g, 128, 238, 36, '#c9d6e3');
    g.beginPath(); g.moveTo(128, 50); g.lineTo(196, 96); g.lineTo(186, 210); g.lineTo(70, 210); g.lineTo(60, 96); g.closePath();
    g.fillStyle = grad(g, 128, 120, 110, '#f4fff9', d.color); g.fill(); g.stroke();
    g.beginPath(); g.moveTo(128, 50); g.lineTo(128, 210); g.moveTo(60, 96); g.lineTo(128, 130); g.lineTo(196, 96); g.strokeStyle = 'rgba(61,53,102,0.35)'; g.stroke();
    eyes(g, 128, 150, 28, 12, 'bolt');
    for (const [x, y] of [[92, 186], [168, 186]]) circle(g, x, y, 9, '#ffd93b');
  },
};

export function enemyTexture(type, def) {
  return canvasTexture('enemy:' + type, 256, 256, (g) => {
    const f = DRAW[def.look] || DRAW.cloud;
    g.save();
    if (def.boss) { g.translate(128, 256); g.scale(0.92, 0.92); g.translate(-128, -256); }
    f(g, def);
    g.restore();
    if (def.boss) crown(g, 128, 64, 30);
  });
}

// 立ち絵が読み込めなかったとき用のシルエット
export function fallbackCharTexture(ch) {
  return canvasTexture('fallback:' + ch.id, 256, 384, (g) => {
    const c = ch.elements?.[0] ? '#c9b6ff' : '#ddd';
    feet(g, 128, 370, 30);
    g.beginPath(); g.roundRect(70, 170, 116, 190, 50); g.fillStyle = c; g.fill(); g.lineWidth = 3; g.strokeStyle = LINE; g.stroke();
    circle(g, 128, 120, 74, grad(g, 128, 120, 74, '#ffffff', c));
    eyes(g, 128, 120, 28, 12); blush(g, 128, 146, 44);
    g.fillStyle = LINE; g.font = 'bold 30px sans-serif'; g.textAlign = 'center';
    g.fillText(ch.short || ch.name, 128, 260);
  });
}
