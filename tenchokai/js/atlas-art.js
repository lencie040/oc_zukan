// 小さな浮島を地図の縮尺に合わせて描く。中心は (80, 64)、地面の幅は 134。
import { MAPS, THEMES } from './data.js';

const group = (x,y,s,art) => `<g transform="translate(${x} ${y}) scale(${s})">${art}</g>`;
const path = (d,c) => `<path d="${d}" fill="${c}"/>`;
const oval = (x,y,r,h,c) => `<ellipse cx="${x}" cy="${y}" rx="${r}" ry="${h}" fill="${c}"/>`;
const spark = (x,y,s,c='#ffec8a') => group(x,y,s,path('M0-10Q1-1 8 0Q1 1 0 10Q-1 1-8 0Q-1-1 0-10',c));
const crescent = path('M5-21A20 20 0 1 0 19 11Q-11 15 5-21','#ffdd75');
const pine = (x,y,s,c) => group(x,y,s, path('M-2 0V-14H2V0Z','#684262') +
  path('M0-39L-10-20H-6L-15-6Q0 0 15-6L6-20H10Z',c) + path('M0-39L-10-20H-6L-15-6L0-10Z','#fff6'));
const gem = (x,y,s,c) => group(x,y,s, path('M0-49L13-30L8-2L0 1L-9-3L-13-31Z',c) +
  path('M0-49L-13-31L-9-3L-4-26Z','#fff9') + path('M0-49L13-30L-4-26Z','#fff6') +
  path('M13-30L8-2L0 1L-4-26Z','#51359a55'));
const tower = (x,y,s,c) => group(x,y,s, path('M-10 0V-29H10V0Z','#ffefcd') +
  path('M4 0V-29H10V0Z','#e9a991') + path('M-15-25L0-49L15-25Z',c) +
  path('M-15-25L0-49L-4-25Z','#fffc') + path('M-4-10V-16Q0-23 4-16V-10Z','#614478') + oval(0,-49,2,2,'#ffd54b'));
function castle(roof) {
  return tower(49,61,.78,roof)+tower(111,61,.78,roof)+tower(80,57,1.08,roof)+
    path('M46 67V51H114V67Z','#ffedc0')+tower(59,68,.65,roof)+tower(101,68,.65,roof)+
    path('M71 68V59Q80 45 89 59V68Z','#734675')+path('M80 46L68 53H92Z',roof);
}
const house = (x,y,s,roof) => group(x,y,s, path('M-18 0V-22L0-35L18-20V0Z','#fff0bc')+
  path('M7 0V-21L18-20V0Z','#eca575')+path('M-24-18L-5-40H11L25-18H5L-6-31L-18-18Z',roof)+
  path('M-10 0V-10Q-6-15-2-10V0Z','#775164')+path('M10-13H16V-7H10Z','#736087'));
function flowers(c) {
  return Array.from({length:14},(_,i) => group(34+i*7,60+Math.sin(i*4)*7,.65,
    oval(-3,0,4,4,c)+oval(3,0,4,4,c)+oval(0,-4,4,4,c)+oval(0,0,2,2,'#ffe95a'))).join('');
}
const mill = tower(81,67,1.04,'#e75c43') + '<g transform="translate(81 37) rotate(30)">' +
  [0,90,180,270].map(a=>`<g transform="rotate(${a})">${path('M-2 0V-29H7V-10H1V0Z','#965041')}${path('M0-27H6V-12H0Z','#fff5c9')}</g>`).join('') +
  oval(0,0,4,4,'#ffca48')+'</g>';
function scene(m) {
  const th = THEMES[m.theme];
  const trees = [pine(38,61,.63,th.treeColors[0]),pine(124,64,.77,th.treeColors[1])].join('');
  const bolt = path('M83 12L60 42H78L69 64L104 32H87L99 12Z','#ffdf49')+path('M83 12L60 42H78L70 38Z','#fffbd1');
  if (m.water) return trees + oval(80,59,55,14,'#38b5e4') +
    path('M67 69L80 47H100L89 70Z','#ffc175')+path('M83 46Q74 12 51 25L48 22Q78 6 86 46Z','#70457c')+
    '<path d="M49 23V54" stroke="white" stroke-width="2"/>'+oval(49,53,6,5,'#ff5259')+spark(107,37,.85);
  if (m.town === 'castle') return trees+castle('#ef647d');
  if (m.town === 'village') return trees+house(58,63,.75,'#f79044')+house(92,68,1.22,'#dc6251');
  if (m.theme === 'moon') return group(109,26,1,crescent)+castle('#5654ad');
  if (m.theme === 'ballroom') return castle('#b03885')+spark(45,25,.8)+spark(120,40,.6);
  if (m.dungeon) return path('M33 66L47 38L66 34L80 16L108 34L126 64Z','#756497')+
    path('M33 66L47 38L66 34L80 16L64 52Z','#a79bd1')+path('M60 68Q80 5 101 68Z','#322659')+
    gem(46,64,.49,th.treeColors[0])+gem(111,63,.63,th.treeColors[2])+spark(80,55,.6);
  switch (m.theme) {
    case 'harvest': return trees+flowers('#ffcc36')+mill;
    case 'frost': return trees+tower(59,65,1,'#4277cf')+tower(101,65,1,'#4277cf')+spark(80,39,.76);
    case 'glacier': return gem(54,65,.82,'#49cfff')+gem(80,62,1.21,'#96ebff')+gem(105,67,.68,'#3badf8')+spark(66,26,.98,'white');
    case 'scarlet': return gem(51,65,.94,'#c5486e')+gem(82,64,1.25,'#e73c6e')+gem(111,63,.79,'#fc7a81');
    case 'lotus': return oval(80,61,48,12,'#45bada')+oval(80,61,32,9,'#71d19b')+
      [-62,-31,0,31,62].map(a=>`<g transform="rotate(${a} 80 61)">${oval(80,42,10,22,a%2?'#ff96cb':'#ffdbef')}</g>`).join('')+oval(80,55,12,8,'#ffcf51');
    case 'eclipse': return trees+path('M65 67L80 37L95 67Z','#f8b760')+oval(80,35,20,20,'#ffdf78')+oval(84,32,18,18,'#a32752')+
      '<ellipse cx="80" cy="35" rx="34" ry="11" transform="rotate(-30 80 35)" stroke="#ffda80" stroke-width="3" fill="none"/>'+spark(103,14,.67);
    case 'orchard': return trees+house(72,66,1.22,'#349f75')+oval(102,59,14,14,'#9b513b')+oval(102,59,10,10,'#80e9ff')+
      path('M88 57H116V61H88ZM100 45H104V73H100Z','#ba6a42');
    case 'dynamo': return [48,112].map(x=>group(x,64,1,path('M-13 0L-6-40H6L13 0Z','#4a477e')+
      path('M-8-28H8V-24H-8ZM-10-17H10V-13H-10ZM-12-6H12V-2H-12Z','#53ebfa')+oval(0,-40,11,9,'#62f8f9'))).join('')+bolt;
    case 'aurora': return ['#59ffbe','#8fb0ff','#b78dff'].map((c,i)=>`<path d="M${22+i*10} ${34-i*7}Q${52+i*6} ${8+i*4} ${84+i*4} ${26-i*5}T${136-i*6} ${20-i*3}" fill="none" stroke="${c}" stroke-width="6" opacity=".72"/>`).join('')+
      gem(52,66,.8,'#b4ffe6')+gem(106,66,.72,'#c3b4ff')+gem(80,64,1.05,'#8df0ff');
    case 'reef': return oval(80,62,40,9,'#5fd3dc')+[[48,'#ff8fae'],[112,'#ffb97e'],[96,'#b495ff']].map(([x,c])=>
      `<path d="M${x} 66V44M${x} 56L${x-10} 46V36M${x} 52L${x+10} 42V32" fill="none" stroke="${c}" stroke-width="6"/>`).join('')+
      path('M58 62Q58 40 74 40Q90 40 90 62Z','#ffe3f3')+oval(74,59,5,5,'#ffffff')+spark(74,30,.6);
    case 'ember':
    case 'crater': return path('M38 67L64 28Q80 36 96 28L122 67Z','#5b3a48')+path('M64 28Q80 36 96 28L104 40L92 38L84 56L78 40L66 48L58 38Z','#ff8a3d')+
      oval(80,29,16,5,'#ffd45e')+spark(66,13,.5)+spark(92,8,.66);
    case 'wilds': return gem(55,65,.71,'#6973a8')+gem(106,66,.59,'#5b728f')+bolt;
    case 'lantern':
    case 'forest': return trees+pine(58,66,.98,th.treeColors[1])+pine(85,62,1.4,th.treeColors[0])+pine(106,68,.93,th.treeColors[2])+
      spark(59,29,.8)+spark(89,45,.64)+spark(104,21,.46);
    case 'dusk': return trees+group(82,34,.92,crescent)+flowers('#ff8dbb');
    case 'kurone': return trees+(m.zone === 'blue' ? flowers('#ffed65')+group(36,3,.58,bolt) : gem(85,64,1,'#33d4aa')+gem(63,70,.6,'#97faad'));
    default: return trees+oval(74,41,20,18,'white')+oval(59,47,15,11,'#effbff')+oval(93,45,15,12,'#fff8ff')+flowers('#fff9ff');
  }
}

export function islandArt(id) {
  const m = MAPS[id], th = THEMES[m.theme], [light, dark] = th.cliff;
  return `<svg class="islet" viewBox="0 0 160 112" aria-hidden="true">
    ${path('M13 62L23 81L43 86L58 99L70 96L84 109L105 94L127 89L147 62Z',dark)}
    ${path('M13 62L23 81L43 86L36 63ZM43 67L58 99L70 96L65 66ZM74 67L84 109L91 75ZM111 67L105 94L127 89L125 61Z',light)}
    ${path('M25 73L42 85L34 67ZM82 75L84 109L100 79ZM125 68L127 89L147 62Z','#37205a4d')}
    ${oval(80,65,67,18,th.ground[0])}${oval(80,60,67,18,th.ground[1])}
    ${oval(80,59,61,15,th.ground[0])}${oval(80,58,48,10,'#ffffff36')}
    ${path('M22 62Q52 69 43 62T92 54Q49 58 57 65T22 62',th.path)}
    ${scene(m)}${spark(22,76,.45,'#fff')}${spark(138,49,.48)}
  </svg>`;
}

// 雲海・星座・方位盤は島と別レイヤーにして、縦長でも方位盤が歪まないようにする。
export function heavens() {
  const cloud = path('M0 56Q16 13 50 39Q76-20 110 16Q147-2 162 37Q206 21 215 56Z','#fff');
  return `<svg class="sky-art" viewBox="0 0 720 520" preserveAspectRatio="none" aria-hidden="true">
    <g opacity=".21" stroke="#e6ecff" stroke-width="1" fill="none">
      <ellipse cx="348" cy="270" rx="315" ry="194" transform="rotate(-19 348 270)" stroke-dasharray="3 6"/>
      <path d="M0 138L66 169L101 145L154 203M492 24L538 52L555 40L602 57L676 8"/>
    </g>
    ${Array.from({length:96},(_,i)=>spark((i*73)%719,(i*i*17+31)%521,i%6===0?.61:.19,i%3?'#ffffffac':'#ffebaa')).join('')}
    <g opacity=".19">${group(-66,192,.91,cloud)}${group(585,320,.92,cloud)}${group(298,90,.5,cloud)}</g>
    <g opacity=".31">${group(-63,450,1.4,cloud)}${group(137,475,1,cloud)}${group(435,470,1,cloud)}${group(558,430,1.7,cloud)}</g>
    <g opacity=".56">${group(-70,478,1.5,cloud)}${group(190,491,1,cloud)}${group(477,471,1.6,cloud)}</g>
  </svg>
  <svg class="windrose" viewBox="-40 -52 80 92" aria-hidden="true">
    <circle r="26" fill="#3b367844" stroke="#ffedb3" stroke-width="1.6"/>
    ${[0,90,180,270].map(a=>`<g transform="rotate(${a})">${path('M0-37L7 0H-7Z',a?'#ffe591':'#ff786d')}${path('M0-37V0H-7Z','#fffcdf')}</g>`).join('')}
    ${oval(0,0,4,4,'#fff')}<text y="-39" fill="#fff6ce" font-size="15" text-anchor="middle" font-weight="900">N</text>
  </svg>`;
}
