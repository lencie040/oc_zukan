// 島の中心は橋同士を結ぶ交差点。建物と衝突判定は道の両側にまとめる。
import * as THREE from '../lib/three.module.min.js';
import { canvasTexture } from './util.js';

const gold = '#ffcc70', cream = '#fff1dc', wood = '#8c4d46', navy = '#393463';
const tau = Math.PI * 2;
const accents = {
  harvest: '#e67442', frost: '#507aca', lotus: '#367b88',
  eclipse: '#743c75', orchard: '#43865b', dynamo: '#266684',
  aurora: '#3f4f9c', reef: '#2c6f97', ember: '#8a3f3a',
};

// 静止物はまとめて描画。羽根や鐘は回転軸ごとに別のメッシュにする。
export function buildSight({ group, def, exits, heightAt, addObstacle, anims, toon, merge, reduceMotion }) {
  const kind = def.theme, accent = accents[kind];
  const base = heightAt(0, 0);
  const solid = [], lights = [];
  function put(geo, color, x, y, z, parts = solid) {
    geo.translate(x, parts === solid || parts === lights ? base + y : y, z);
    parts.push({ geo, color });
  }
  function batch(parts, glow = false) {
    const geo = merge(parts);
    const mat = glow ? new THREE.MeshBasicMaterial({ vertexColors: true }) : toon('#ffffff', { vertexColors: true });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = mesh.receiveShadow = !glow;
    group.add(mesh);
    return mesh;
  }
  function moving(parts, x, y, z, turn) {
    const mesh = batch(parts);
    mesh.position.set(x, base+y, z);
    turn(mesh, 0);
    if (!reduceMotion) anims.push(t => turn(mesh, t));
  }
  const cyl = (x,y,z,r,h,c,top = r) => put(new THREE.CylinderGeometry(top,r,h,16),c,x,y,z);
  const box = (x,y,z,w,h,d,c) => put(new THREE.BoxGeometry(w,h,d),c,x,y,z);
  const sphere = (x,y,z,r,c,parts) => put(new THREE.IcosahedronGeometry(r,1),c,x,y,z,parts);
  const ring = (x,y,z,r,c) => put(new THREE.TorusGeometry(r,.09,6,48).rotateX(Math.PI/2),c,x,y,z,lights);
  function windows(x,z,r,y,count) {
    for (let i=0;i<count;i++) {
      const a = tau*i/count;
      put(new THREE.BoxGeometry(.54,.9,.1).rotateY(a), '#ffdb83', x+r*Math.sin(a),y,z+r*Math.cos(a),lights);
    }
  }

  // 旅の印を集める石畳
  const seal = canvasTexture('seal-'+kind, 512, 512, c => {
    c.translate(256,256);
    c.fillStyle=accent; c.strokeStyle=cream; c.lineWidth=8;
    c.beginPath(); c.arc(0,0,243,0,tau); c.fill(); c.stroke();
    c.beginPath(); c.arc(0,0,195,0,tau); c.stroke();
    for (let i=0;i<16;i++) {
      c.fillStyle = i%2 ? cream : gold;
      c.beginPath(); c.moveTo(0,-230); c.lineTo(10,-214); c.lineTo(0,-200); c.lineTo(-10,-214); c.fill();
      c.rotate(tau/16);
    }
    for (let i=0;i<8;i++) {
      c.fillStyle = i%2 ? '#ffffff70' : gold;
      c.beginPath(); c.moveTo(0,-180); c.lineTo(36,-66); c.lineTo(0,-30); c.lineTo(-36,-66); c.fill();
      c.rotate(tau/8);
    }
    c.fillStyle=cream; c.beginPath(); c.arc(0,0,39,0,tau); c.fill();
  });
  const disc = new THREE.Mesh(new THREE.PlaneGeometry(6,6), new THREE.MeshBasicMaterial({ map:seal, transparent:true, depthWrite:false }));
  disc.position.y=base+.07; disc.rotation.x=-Math.PI/2; group.add(disc);

  if (kind === 'harvest') {
    for (const [x,z,s] of [[6,-2,1],[-7,-6,.62]]) {
      const wall = '#fff2c5';
      addObstacle(x,z,2*s);
      cyl(x,2.4*s,z,2*s,5*s,wall,1.45*s);
      cyl(x,5.95*s,z,2*s,2.1*s,accent,.16*s);
      cyl(x,4.9*s,z,2.05*s,.25*s,wood);
      cyl(x,.24*s,z,2.1*s,.5*s,wood);
      box(x,s,z+1.9*s,1*s,2*s,.22*s,wood);
      sphere(x,7.2*s,z,.29*s,gold);
      const blades=[];
      for (let i=0;i<4;i++) {
        const a=i*tau/4;
        for (const [w,h,offset,y,col] of [[.16,3.55,0,1.78,wood],[.86,2.3,.48,2.29,cream],[.86,.33,.48,3.28,accent]]) {
          put(new THREE.BoxGeometry(w*s,h*s,.14*s).translate(offset*s,y*s,0).rotateZ(a),col,0,0,0,blades);
        }
      }
      sphere(0,0,.13,.42*s,gold,blades);
      moving(blades,x,4.25*s,z+1.96*s,(m,t)=>m.rotation.z=t*.56+.42);
    }
  } else if (kind === 'frost') {
    for (const x of [-5,5]) {
      const z=-3;
      addObstacle(x,z,2.1);
      cyl(x,1,z,2.1,2.2,cream,1.7);
      cyl(x,2.1,z,1.86,.25,gold);
      for (const side of [-1,1]) box(x+side*1.34,3.95,z,.42,4,.56,accent);
      cyl(x,5.9,z,2,.36,navy);
      cyl(x,7.1,z,2.2,2.2,'#739be7',.1);
      cyl(x,7.65,z,1.2,1.36,'#e2fbff',0);
      put(new THREE.OctahedronGeometry(.5),gold,x,8.6,z,lights);
      const bell=[];
      put(new THREE.CylinderGeometry(.46,1,1.7,12),gold,0,-1.24,0,bell);
      put(new THREE.CylinderGeometry(1,1.08,.24,16),wood,0,-2,0,bell);
      sphere(0,-2.32,0,.34,gold,bell);
      put(new THREE.CylinderGeometry(.12,.12,.5),navy,0,-.22,0,bell);
      moving(bell,x,5.7,z,(m,t)=>m.rotation.z=.2*Math.sin(t*1.6+x));
      ring(x,2.28,z,1.72,'#b2faff');
    }
  } else if (kind === 'lotus') {
    for (const [x,z,r] of [[6.7,-2,3.6],[-5.8,-5.5,2.6],[-5.6,5.2,2.3],[6,5.6,2]]) {
      addObstacle(x,z,r);
      cyl(x,.06,z,r,.2,'#477e97');
      ring(x,.18,z,r,'#93efe1');
      ring(x,.19,z,r*.8,'#66c9db');
      for (let i=0;i<7;i++) {
        const a=i*tau/7;
        cyl(x+Math.cos(a)*r*.74,.2,z+Math.sin(a)*r*.74,r*.2,.08,'#3cb897');
      }
      for (let i=0;i<16;i++) {
        const a=tau*i/16;
        put(new THREE.SphereGeometry(1,8,6).scale(.19*r,.1*r,.36*r).rotateX(i%2 ? -.47 : -1.05)
          .translate(0,0,r*(i%2 ? .34 : .18)).rotateY(a),i%2 ? '#ec83ce' : '#ffcbeb',x,.24+r*(i%2 ? .17 : .29),z);
      }
      sphere(x,.24+r*.5,z,r*.19,'#ffe987',lights);
    }
  } else if (kind === 'eclipse') {
    cyl(0,.46,-6,3.1,1,navy,2.7); cyl(0,1.06,-6,2.76,.16,gold);
    addObstacle(0,-6,3);
    sphere(0,4.65,-6,1.55,'#ea535c');
    sphere(-.46,5.32,-5.55,1.35,'#312344');
    for (let i=0;i<3;i++) {
      const r=2.3+i*.54, orbit=[];
      put(new THREE.TorusGeometry(r,.085,8,64),gold,0,0,0,orbit);
      sphere(r,0,0,.31,i===1?'#f479bc':'#fff6ca',orbit);
      moving(orbit,0,4.65,-6,(m,t)=>m.rotation.set(i*.85+.23,.36+i*.83,t*(.3+i*.1)));
    }
    for (const x of [-5,5]) {
      cyl(x,1.55,-4,.75,3.2,navy,.47);
      cyl(x,3.15,-4,.78,.22,gold);
      put(new THREE.OctahedronGeometry(.76), '#ff875e', x,4.25,-4,lights);
      addObstacle(x,-4,.78);
    }
  } else if (kind === 'orchard') {
    box(6,1.75,-3,4.6,3.6,4,cream);
    addObstacle(6,-3,2.75);
    for (const side of [-1,1]) {
      put(new THREE.BoxGeometry(3.5,.33,5.1).rotateZ(-side*.55),accent,6+side*1.43,4.27,-3);
      box(6+2.12*side,1.8,-.94,.23,3.64,.23,wood);
    }
    box(6,3.45,-3,4.4,1.55,3.95,wood);
    box(6,1.4,-1,1.45,2.8,.2,wood);
    put(new THREE.ConeGeometry(.56,1.64,9).rotateZ(Math.PI+.3),'#ff8d29',6,3.9,-.83);
    sphere(6.25,4.88,-.85,.39,'#85de72');
    cyl(9,.06,1.3,2.2,.2,'#6acbed');
    addObstacle(9,1.3,2.2);
    const wheel=[];
    put(new THREE.TorusGeometry(2,.18,8,32),wood,0,0,0,wheel);
    for (let i=0;i<10;i++) {
      const a=i*tau/10;
      put(new THREE.BoxGeometry(.13,2,.28).translate(0,1,0).rotateZ(a),wood,0,0,0,wheel);
      put(new THREE.BoxGeometry(.54,.18,1).translate(0,2,0).rotateZ(a),gold,0,0,0,wheel);
    }
    sphere(0,0,.2,.4,gold,wheel);
    moving(wheel,8.7,2.38,1.2,(m,t)=>m.rotation.z=-t*.55);
    for (const z of [-4,4]) {
      box(-6,.27,z,4,.55,2.4,wood);
      addObstacle(-6,z,2);
      for (let i=-1;i<=1;i++) {
        sphere(-6+i*1.13,.69,z,.54,'#ff9329');
        sphere(-6+i*1.13,1.22,z,.32,'#7bca47');
      }
    }
  } else if (kind === 'dynamo') {
    for (const x of [-4.8,4.8]) {
      addObstacle(x,-4,2);
      cyl(x,.65,-4,2,1.4,navy,1.7);
      windows(x,-4,1.84,.63,10);
      cyl(x,3.5,-4,.83,4.6,'#24667b',.56);
      for (let i=0;i<6;i++) {
        cyl(x,1.6+i*.64,-4,1.4-i*.1,.28,'#ba7448');
        ring(x,1.77+i*.64,-4,1.23-i*.1,'#78ffe0');
      }
      sphere(x,6,-4,1.15,'#53ebef',lights);
      ring(x,6,-4,1.42,gold);
    }
    const arc=[];
    const points = [[-4.8,0],[-2.8,.25],[-1.8,-.32],[.24,.6],[-.34,-.45],[2.3,.32],[3,-.24],[4.8,0]];
    for (let i=1;i<points.length;i++) {
      const [x,y]=points[i-1], [u,v]=points[i];
      put(new THREE.BoxGeometry(Math.hypot(u-x,v-y)+.1,.17,.17).rotateZ(Math.atan2(v-y,u-x)),'#eeffff',(x+u)/2,(y+v)/2,0,arc);
    }
    moving(arc,0,6,-4,(m,t)=>m.rotation.x=.9*Math.sin(t*4));
  } else if (kind === 'aurora') {
    // 氷の竪琴。弦がオーロラの色で順にふるえる
    for (const x of [-6,6]) {
      const z=-5, s=Math.sign(x);
      addObstacle(x,z,2);
      cyl(x,.45,z,2.2,.9,navy,1.9); cyl(x,1,z,1.9,.2,gold);
      put(new THREE.TorusGeometry(2.3,.26,8,28,Math.PI*1.1).rotateZ(-Math.PI*.05),cream,x,5.4,z);
      for (const side of [-1,1]) put(new THREE.CylinderGeometry(.24,.34,4.4,8).rotateZ(-side*.1),side===s?'#bfe6ff':cream,x+side*2.08,3.2,z);
      sphere(x,7.9,z,.5,gold);
      for (let i=0;i<7;i++) {
        const string=[], off=(i-3)*.5, h=5.7-Math.abs(off)*.75;
        put(new THREE.CylinderGeometry(.055,.055,h,6),['#59ffbe','#74f3e0','#8fdcff','#a3b8ff','#b79dff','#d49bff','#ff9fe8'][i],0,h/2,0,string);
        const mesh=batch(string,true);
        mesh.position.set(x+off,base+1.1,z);
        if (!reduceMotion) anims.push(t => { mesh.position.x = x+off+.07*Math.sin(t*17+i)*Math.max(0,Math.sin(t*1.5-i*.55)); });
      }
      for (const [dx,dz,h] of [[-2.4,1,1.7],[2.5,.6,1.3],[-1.9,-1.4,1.2]]) put(new THREE.OctahedronGeometry(.5).scale(.8,h*1.5,.8),'#9cf5e4',x+dx,h*.7,z+dz,lights);
    }
  } else if (kind === 'reef') {
    // 口を開けた大貝と真珠
    const shell=(parts,flip) => {
      for (let i=0;i<9;i++) {
        const a=-1.3+i*.325;
        put(new THREE.SphereGeometry(1,12,8).scale(.62,.34,2.1).rotateY(a),i%2?'#ff9fc8':'#ffe3f0',Math.sin(a)*2,flip*.1,Math.cos(a)*2,parts);
      }
      put(new THREE.SphereGeometry(1,12,8).scale(1.5,.5,.8),gold,0,0,.1,parts);
    };
    addObstacle(0,-7,3.6);
    cyl(0,.3,-6,4.4,.6,'#7aa3b5',3.9);
    const low=[]; shell(low,-1);
    batch(low).position.set(0,base+1,-7.4);
    const lid=[]; shell(lid,1);
    moving(lid,0,1.5,-7.5,(m,t)=>m.rotation.x=-1+.09*Math.sin(t*.8));
    const orb=[];
    put(new THREE.IcosahedronGeometry(1.15,3),'#fff6ff',0,0,0,orb);
    const pearl=batch(orb,true); pearl.position.set(0,base+2.1,-5.7);
    if (!reduceMotion) anims.push(t=>{ pearl.position.y=base+2.1+.12*Math.sin(t*1.3); });
    ring(0,.68,-6,3.7,'#8ffff0');
    for (const [x,z,h,c] of [[-6.6,-2.2,3.4,'#ff8fae'],[6.6,-2.2,3,'#b495ff'],[-6,5.4,2.4,'#ffb97e'],[6,5.4,2.7,'#ff8fae']]) {
      addObstacle(x,z,1);
      cyl(x,.2,z,1.2,.4,'#7aa3b5',.9);
      for (let i=0;i<5;i++) {
        const a=i*tau/5;
        put(new THREE.CylinderGeometry(.14,.26,h,7).rotateX(.34).rotateY(a),c,x+Math.sin(a)*.62,h*.5,z+Math.cos(a)*.62);
        sphere(x+Math.sin(a)*(.62+h*.17),h*.98,z+Math.cos(a)*(.62+h*.17),.26,'#fff1e0');
      }
    }
  } else if (kind === 'ember') {
    // 三本足の大釜と、消えない火
    addObstacle(0,-7,3.1);
    cyl(0,.35,-7,3.7,.7,navy,3.3); cyl(0,.78,-7,3.3,.18,gold);
    for (let i=0;i<3;i++) {
      const a=i*tau/3+.5;
      put(new THREE.CylinderGeometry(.2,.34,2.5,7).rotateX(.24).rotateY(a),wood,Math.sin(a)*2,1.8,-7+Math.cos(a)*2);
    }
    put(new THREE.SphereGeometry(2.5,20,10,0,tau,Math.PI*.42,Math.PI*.58),'#54404f',0,4,-7);
    put(new THREE.TorusGeometry(2.45,.26,8,32).rotateX(Math.PI/2),gold,0,4.55,-7);
    put(new THREE.CylinderGeometry(2.25,2.25,.1,24),'#ffb13d',0,4.45,-7,lights);
    for (const [dx,dz,s,ph] of [[0,0,1.5,0],[-.95,.35,1,1.7],[.95,.3,1.05,3.1],[.1,.95,.8,4.4]]) {
      const flame=[];
      put(new THREE.SphereGeometry(.72,10,8),'#ff7a2e',0,.45,0,flame);
      put(new THREE.ConeGeometry(.66,2,10),'#ff9a3d',0,1.6,0,flame);
      put(new THREE.SphereGeometry(.44,10,8),'#fff0a8',0,.5,.42,flame);
      const mesh=batch(flame,true);
      mesh.position.set(dx,base+4.4,-7+dz); mesh.scale.setScalar(s);
      if (!reduceMotion) anims.push(t=>{ mesh.scale.set(s*(1+.09*Math.sin(t*7+ph)),s*(1+.2*Math.sin(t*9+ph*2)),s); mesh.rotation.z=.12*Math.sin(t*5+ph); });
    }
    for (const [x,z] of [[-6,-3],[6,-3],[-6,5],[6,5]]) {
      addObstacle(x,z,.85);
      cyl(x,1.1,z,.8,2.2,'#6f4a55',.5); cyl(x,2.3,z,.85,.28,gold,.75);
      put(new THREE.OctahedronGeometry(.6).scale(.8,1.5,.8),'#ffa844',x,3.2,z,lights);
    }
  }
  // 同じ意匠の道標を入口から交差点まで並べる。
  for (const ex of exits) {
    for (let d=18; d<def.radius-14; d+=14) for (const side of [-4,4]) {
      const x=d*ex.dx+side*ex.px, z=d*ex.dz+side*ex.pz;
      const y=heightAt(x,z)-base;
      cyl(x,y+.64,z,.2,1.48,accent);
      cyl(x,y+1.26,z,.41,.2,gold);
      put(new THREE.OctahedronGeometry(.47).scale(1,1.5,1),def.zone==='red'?'#ff957d':'#ffef9f',x,y+2,z,lights);
      addObstacle(x,z,.35);
    }
  }
  batch(solid);
  if (lights.length) batch(lights,true);
}

// 作物の形はバッグの絵に合わせ、採取物ごとに1メッシュへ結合する。
export function cropGeometry(kind, merge) {
  const parts = [];
  for (let i=0;i<5;i++) {
    const x=.6*Math.cos(i*tau/5), z=.6*Math.sin(i*tau/5);
    if (kind==='rice') {
      parts.push({ geo:new THREE.CylinderGeometry(.04,.07,1.6,5).translate(x,.8,z),color:'#8dad44' });
      for (let j=0;j<4;j++) parts.push({ geo:new THREE.OctahedronGeometry(.18).scale(1,1.5,1).translate(x*(1+j*.14),1.4+j*.16,z),color:j%2?'#fff0a4':'#eca43f' });
    } else {
      const berry = kind==='berry';
      parts.push({ geo:new THREE.IcosahedronGeometry(.39,1).scale(1,1.34,1).translate(x,.42,z),color:berry?'#ff5c83':'#fe8725' });
      for (const sign of [-1,1]) parts.push({ geo:new THREE.OctahedronGeometry(.29).scale(.63,berry?1:1.7,.6).rotateZ(sign*.6).translate(x+sign*.16,berry ? .95 : 1.22,z),color:'#63ca5f' });
    }
  }
  return merge(parts);
}
