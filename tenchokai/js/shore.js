import * as THREE from '../lib/three.module.min.js';
import { signTexture } from './util.js';
import { air, NOISE } from './shade.js';

export const pier = { kind:'fishing', x:0, z:-9, r:3, label:'釣り桟橋' };
export const onPier = (x,z) => Math.abs(x) <= 2.65 && z >= -11.3 && z <= -2;
export const atPier = (world, player) => !!world.def.water && onPier(player.x,player.z) &&
  Math.hypot(player.x-pier.x,player.z-pier.z) <= pier.r+1;

// 地面と同じ輪郭で水面を切り取る。川だけは対岸の林を残す。
export function buildShore(group, topGeo, water, th, anims, merge, toon, reduceMotion) {
  const river = water === 'river';
  const clock = { value:0 };
  const c = v => new THREE.Color(v);
  const surface = new THREE.ShaderMaterial({
    uniforms:{
      clock, river:{value:river}, uSun:air.uSun, uFoot:air.uFoot,
      deep:{value:c(({ river:'#2380bd', bay:'#3b2f80', sea:'#0f4c88' })[water])},
      shallow:{value:c(water === 'bay' ? '#68c7de' : '#54e6d4')},
      sand:{value:c(th.path).lerp(c(th.ground[0]), .35)},
      skyLow:{value:c(th.sky[1])}, skyHigh:{value:c(th.sky[0]).lerp(c('#ffffff'), th.dark ? .05 : .25)},
      sunCol:{value:c(th.light).multiplyScalar(th.dark ? 1.5 : 2.1)},
    },
    vertexShader:`
      varying vec2 p; varying vec3 w;
      void main() {
        p=position.xz;
        w=(modelMatrix*vec4(position.x,.14,position.z,1.)).xyz;
        gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);
      }`,
    fragmentShader:`
      varying vec2 p; varying vec3 w;
      uniform float clock;
      uniform vec3 deep, shallow, sand, skyLow, skyHigh, sunCol, uSun, uFoot;
      uniform bool river;
      ${NOISE}
      // さざ波の高さ。川は東へ流し、海と湾はゆっくり寄せる
      float wave(vec2 q) {
        float t=clock, f=river?1.7:.45;
        q.x-=t*f;
        float h=vnoise(q*vec2(.55,1.25)+vec2(0.,t*.35))*.55;
        h+=vnoise(q*vec2(1.3,2.7)+vec2(t*.5,-t*.42))*.3;
        h+=vnoise(q*vec2(3.1,5.3)+vec2(-t*.7,t*.6))*.15;
        return h;
      }
      // 水底にゆれる光の網
      float caustic(vec2 q) {
        q+=.35*vec2(vnoise(q*1.1+clock*.4),vnoise(q*1.1+9.-clock*.35));
        float a=abs(vnoise(q*1.5+clock*.22)-.5), b=abs(vnoise(q*2.1+20.-clock*.27)-.5);
        return smoothstep(.13,.0,a)*.7+smoothstep(.1,.0,b)*.5;
      }
      void main() {
        float d=-3.8-p.y+.45*sin(p.x*.58)+.17*sin(p.x*1.3+clock);
        if(river) d=min(d, 24.+p.y+1.3*sin(p.x*.4));
        if(d<0.) discard;
        vec2 e=vec2(.09,0.);
        float h=wave(p), hx=wave(p+e.xy)-h, hz=wave(p+e.yx)-h;
        vec3 n=normalize(vec3(-hx*3.1,1.,-hz*3.1));
        vec3 v=normalize(cameraPosition-w);
        float depth=smoothstep(0.,11.,d+(h-.5)*1.6);
        // 浅いところは砂と光の網が透け、沖へ向かって深い色に沈む
        vec2 bed=p+n.xz*1.4;
        vec3 floorCol=mix(sand,shallow,smoothstep(0.,2.6,d))*(.82+.26*vnoise(bed*2.3));
        floorCol+=caustic(bed)*vec3(.34,.40,.34)*(1.-smoothstep(3.,10.,d));
        vec3 col=mix(floorCol,mix(shallow,deep,depth),smoothstep(.2,5.,d));
        col*=.90+.28*h;
        // 空の映りこみ：横から見る波ほど強い
        float fres=.05+.95*pow(1.-max(dot(n,v),0.),4.);
        vec3 r=reflect(-v,n);
        col=mix(col,mix(skyLow,skyHigh,smoothstep(.1,.95,r.y)),clamp(fres*1.7+.10,0.,.55));
        // 太陽のきらめき
        vec3 hv=normalize(uSun+v);
        vec3 ns=normalize(vec3(-hx*7.5,1.,-hz*7.5));
        float glit=pow(max(dot(ns,hv),0.),220.);
        vec2 cell=floor(p*3.2), at=fract(p*3.2)-.5;
        float tw=pow(.5+.5*sin(clock*2.6+hash21(cell)*44.),14.)*step(.80,hash21(cell+5.));
        float cross4=max(0.,1.-abs(at.x)*3.)*smoothstep(.12,.0,abs(at.y))+max(0.,1.-abs(at.y)*3.)*smoothstep(.12,.0,abs(at.x));
        col+=sunCol*(glit*.8+tw*cross4*.75*smoothstep(.45,.62,h));
        // 岸へ寄せる泡の線と、波打ちぎわ
        float lace=vnoise(p*3.4+vec2(clock*.3,0.));
        float swell=fract(d*.34+clock*.16+lace*.12);
        float line=smoothstep(.86,.97,swell)*smoothstep(1.,.97,swell)*smoothstep(4.6,.6,d)*step(.34,lace);
        float shore=1.-smoothstep(.16,.62,d+(lace-.5)*.5+.14*sin(clock*.9+p.x*.3));
        // 近づいたキャラのまわりに輪が広がる
        float rd=length(p-uFoot.xz), ring=smoothstep(.86,1.,sin(rd*3.6-clock*3.4))*smoothstep(4.2,1.,rd)*.3;
        col=mix(col,vec3(.90,1.,1.),clamp(max(shore*.92,line*.6)+ring,0.,1.));
        gl_FragColor=vec4(col,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  group.add(new THREE.Mesh(topGeo,surface));
  if (!reduceMotion) anims.push(t => { clock.value = t; });

  const parts=[];
  const put=(geo,color,x,y,z)=>parts.push({geo:geo.translate(x,y,z),color});
  for (let i=0;i<14;i++) {
    put(new THREE.BoxGeometry(5.9,.22,.67),i%2 ? '#da995e' : '#f1ba7a',0,.32,-2.35-.7*i);
  }
  for (const x of [-2.8,2.8]) for (const z of [-2.5,-6.8,-11.45]) {
    put(new THREE.CylinderGeometry(.24,.28,1.42,9),'#905339',x,.63,z);
    put(new THREE.CylinderGeometry(.28,.28,.18,9),'#ffe3a4',x,1.15,z);
    if (z===-11.45) {
      put(new THREE.CylinderGeometry(.32,.32,.78,8),'#ffda64',x,1.75,z);
      put(new THREE.ConeGeometry(.58,.6,8),'#494381',x,2.41,z);
    }
  }
  for (const side of [-1,1]) for (let i=0;i<8;i++) {
    const x=side*(6+i*2.9), z=-4-.8*Math.sin(i*14);
    put(new THREE.DodecahedronGeometry(.6+i%3*.32,0),'#797fa0',x,.22,z);
    for (let k=0;k<3;k++) put(new THREE.ConeGeometry(.22,2,5).rotateZ(k*.32-.34),'#559967',x+.8,.87,z+1);
    if (water!=='sea') {
      put(new THREE.CylinderGeometry(.83,.83,.08,12),'#49b990',x,.18,z-2-i%4);
      put(new THREE.IcosahedronGeometry(.33,0),'#ffa4cc',x,.42,z-2-i%4);
    }
  }
  const deck=new THREE.Mesh(merge(parts),toon('#fff',{vertexColors:true}));
  deck.castShadow=deck.receiveShadow=true;
  group.add(deck);
  const sign=new THREE.Sprite(new THREE.SpriteMaterial({
    map:signTexture('釣り桟橋','ここで釣る','#469ccd','fishing'),depthWrite:false,
  }));
  sign.position.set(0,3.2,pier.z-1.8);
  sign.scale.set(5.4,1.69,1);
  group.add(sign);
}
