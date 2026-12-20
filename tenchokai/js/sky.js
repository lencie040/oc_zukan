// タイトル専用の遠景。リサイズ時だけ描き直し、ゲーム開始時に解放する。
import { mulberry32 } from './util.js';

export function paintSky(canvas) {
  const g = canvas.getContext('2d');
  const turn = Math.PI * 2;
  function draw() {
    const rng = mulberry32(801);
    const w = innerWidth, h = innerHeight;
    const ratio = Math.min(2, devicePixelRatio || 1, 2560 / Math.max(w, h));
    canvas.width = w * ratio; canvas.height = h * ratio;
    g.scale(ratio, ratio);
    const gradient = (y, height, ...colors) => {
      const c = g.createLinearGradient(0, y, 0, y + height);
      colors.forEach((v,i) => c.addColorStop(i / (colors.length - 1), v));
      return c;
    };
    function oval(x, y, a, b, c) {
      g.fillStyle = c; g.beginPath(); g.ellipse(x,y,a,b,0,0,turn); g.fill();
    }
    function shape(d, color) {
      g.fillStyle = color; g.fill(new Path2D(d));
    }
    function glow(x, y, r, col) {
      const c = g.createRadialGradient(x,y,0,x,y,r);
      c.addColorStop(0,col); c.addColorStop(1,col.slice(0,7)+'00');
      oval(x,y,r,r,c);
    }
    function glint(x,y,s) {
      g.save(); g.translate(x,y); g.scale(s,s);
      shape('M0 -9Q1 -1 6 0Q1 1 0 9Q-1 1 -6 0Q-1 -1 0 -9','#fff8ce');
      g.restore();
    }
    g.fillStyle = gradient(0,h, '#23275f','#5e60bd','#ae9ae6','#ffbecb','#ffe0b4','#a29fe4','#464283');
    g.fillRect(0,0,w,h);
    glow(.09*w,.65*h,.51*h,'#ffe9b3cc');
    glow(.5*w,.23*h,.45*h,'#70dfef50');
    for(let i=0;i<Math.min(550,w*.56);i++){
      const x=rng()*w, y=rng()*h*.7;
      const r=rng()**5*1.55+.3;
      oval(x,y,r,r,'#fff9efac');
      if (i%16===0) { glow(x,y,12,'#fff5b255'); glint(x,y,.25+rng()*.7); }
    }
    for (let i=0; i<8; i++) {
      g.save(); g.translate(rng()*w,rng()*h*.47); g.rotate(-.48);
      const c=g.createLinearGradient(0,0,175,0);
      c.addColorStop(0,'#fffce0'); c.addColorStop(1,'#ffffff00');
      shape('M0 0L175 -1V1Z',c); glow(0,0,8,'#fff8c8cc'); g.restore();
    }
    // 夕日に照らされた雲海
    function cloudBank(y, size, top, mid, base) {
      for(let x=-size; x<w+size; x+=size*.66) {
        const a = y+Math.sin(7*x/w)*size*.28+rng()*size*.35;
        const c=gradient(a-size*.72,size*1.55,top,mid,base);
        const lobes = Array.from({length:8}, (_,i)=>[x+(i-4)*size*.28, a+rng()*.24*size, size*(.2+rng()*.6)]);
        for(const [u,v,r] of lobes) oval(u,v-2,r*1.25,r,top);
        for(const [u,v,r] of lobes) oval(u,v,r*1.25,r,c);
        oval(x,a+.48*size,1.7*size,.4*size,c);
      }
    }
    cloudBank(.76*h,.115*h,'#fff4d0','#ffd9cf','#cbafe3');
    // 浮島、星見の塔、滝
    function island(x,y,s,opacity) {
      g.save(); g.translate(x,y); g.scale(s,s); g.globalAlpha=opacity;
      shape('M-116 0L-91 42L-52 57L-23 104L-8 97L12 126L46 65L68 51L79 26L116 0Z',gradient(0,125,'#443978','#8a66ac','#c997d2'));
      shape('M-70 7L-24 102L-37 16L6 68L-2 10M87 8L28 96L55 9','#382f702b');
      for (let i=0;i<2;i++) {
        const u=i?45:-86;
        g.fillStyle=gradient(0,180,'#fffbea','#a9edff9f','#ffffff00');
        g.fillRect(u,1,i?15:7,180);g.fillRect(u-4,1,2,180);
      }
      oval(0,-2,116,17,'#6d528c'); oval(0,-7,115,16,'#a491ca');
      for(let i=0;i<26;i++) {
        const X=rng()*195-98,R=5+rng()*13;
        oval(X,-14,R,R*1.35,gradient(-14-R,R*2,'#fbabc6','#6f519f'));
      }
      function spire(u,v,r) {
        g.save();g.translate(u,0);
        g.fillStyle='#ffe6cc';g.fillRect(-r,-v,2*r,v-9);
        g.fillStyle='#8971b1';g.fillRect(-r,-v,1.15*r,v-9);
        g.fillStyle='#58467e';g.fillRect(-r,-v,2*r,4);
        for(let j=0;j<v-35;j+=19) {
          g.fillStyle='#ffde91'; g.fillRect(-r*.63,10-v+j,3,8);
        }
        g.translate(0,-v);g.scale(r/10,r/10);
        shape('M-15 0Q-5 -13 0 -43Q5 -13 15 0Z','#514182');
        shape('M0 -43Q5 -13 15 0L4 0Z','#b78ac0');
        shape('M-15 0H15V2H-15ZM0 -50L3 -43L0 -39L-3 -43Z','#ffdb8b');
        shape('M0 -43Q12 -51 25 -43L13 -42L17 -36L0 -39Z','#f2729d');
        g.restore();
      }
      spire(-43,56,9);spire(28,83,10);spire(-16,108,15);spire(6,61,12);spire(50,47,8);spire(-32,36,7);
      for(let i=0;i<22;i++) oval(rng()*202-101,-rng()*9,5+rng()*6,5+rng()*8,'#785693');
      for(let i=0;i<16;i++) oval(rng()*184-92,-rng()*9,1.6,1.6,'#fff0aa');
      g.restore();
    }
    const unit=Math.min(h/800,w/1150);
    island(.52*w,.47*h,unit*.46,.56);
    island(.074*w,.62*h,unit*.94,.93);
    island(.948*w,.38*h,unit*.57,.63);
    cloudBank(.91*h,.137*h,'#ffeace','#e9bee5','#9795da');
    cloudBank(1.09*h,.19*h,'#ffd6df','#b2a5e3','#51487d');
    for(let i=0;i<56;i++) glint(rng()*w,(.5+rng()*.5)*h,rng()*.8+.15);
  }
  draw();
  window.addEventListener('resize',draw);
  return () => { window.removeEventListener('resize',draw); canvas.width = canvas.height = 1; };
}

// 星盤。目盛りと星は同じ中心を使い、端末の解像度によらず線を保つ。
export function dial() {
  let ticks='';
  for (let i=0;i<72;i++) {
    const d = i%6===0 ? 'M0 -234L6 -218L0 -202L-6 -218Z' : 'M-1 -221H1V-214H-1Z';
    ticks+='<path transform="rotate('+i*5+')" d="'+d+'"/>';
  }
  return '<svg viewBox="-240 -240 480 480" aria-hidden="true" fill="#fff7c9">' + ticks +
    '<g fill="none" stroke="#fffada"><circle r="229"/><circle r="208" stroke-width="2"/><circle r="196" stroke-dasharray="2 8"/><circle r="165"/></g></svg>';
}
