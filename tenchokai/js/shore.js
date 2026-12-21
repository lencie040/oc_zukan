import * as THREE from '../lib/three.module.min.js';
import { signTexture } from './util.js';

export const pier = { kind:'fishing', x:0, z:-9, r:3, label:'釣り桟橋' };
export const onPier = (x,z) => Math.abs(x) <= 2.65 && z >= -11.3 && z <= -2;
export const atPier = (world, player) => !!world.def.water && onPier(player.x,player.z) &&
  Math.hypot(player.x-pier.x,player.z-pier.z) <= pier.r+1;

// 地面と同じ輪郭で水面を切り取る。川だけは対岸の林を残す。
export function buildShore(group, topGeo, water, anims, merge, toon, reduceMotion) {
  const river = water === 'river';
  const clock = { value:0 };
  const surface = new THREE.ShaderMaterial({
    uniforms:{
      clock, river:{value:river},
      deep:{value:new THREE.Color(({ river:'#2685bf', bay:'#433488', sea:'#105490' })[water])},
      shallow:{value:new THREE.Color(water === 'bay' ? '#68c7de' : '#50e4d3')},
    },
    vertexShader:`
      varying vec2 p;
      void main() {
        p=position.xz;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position.x,.14,position.z,1.);
      }`,
    fragmentShader:`
      varying vec2 p;
      uniform float clock;
      uniform vec3 deep, shallow;
      uniform bool river;
      void main() {
        float d=-3.8-p.y+.45*sin(p.x*.58)+.17*sin(p.x*1.3+clock);
        if(river) d=min(d, 24.+p.y+1.3*sin(p.x*.4));
        if(d<0.) discard;
        vec2 q=p*vec2(1.,3.);
        q.x+=sin(p.y*1.7+clock)+clock*(river?1.5:.35);
        q.y+=sin(p.x*.76+clock*.9);
        float w=sin(q.y+clock*1.6)+cos(q.x*2.-q.y*.53)+sin(q.x+q.y*.6+clock);
        vec3 col=mix(shallow,deep,smoothstep(.0,12.,d+.5*w));
        col+=vec3(.025,.055,.075)*(1.+w*.5);
        col+=smoothstep(2.26,2.8,w)*.63;
        col=mix(vec3(.86,1.,1.),col,smoothstep(.05,.45,d+.1*w));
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
