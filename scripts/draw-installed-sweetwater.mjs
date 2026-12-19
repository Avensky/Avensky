// Draw the installed collider ribbons and height samples, independent of the design study.
import {readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const file=p=>new URL('../'+p,import.meta.url);
const read=p=>JSON.parse(readFileSync(file(p)));
const {objects}=read('avenlab-server/src/assets/blocks/binational_practice_colliders.json').authored_layout;
const {sections}=read('frontend/src/worldBuilder/roads/southBayRoadSections.json');
const ink='#183847',dim='#526972',paper='#fbfaf6',water='#a6d6e3',road='#394f61';
const parts=['<svg xmlns="http://www.w3.org/2000/svg" width="1540" height="1140" viewBox="0 0 1540 1140" role="img" aria-labelledby="title desc" font-family="Arial,Helvetica,sans-serif">',
  '<title id="title">Sweetwater River • Installed interchange</title>',
  '<desc id="desc">North-up map from the installed San Diego–Baja terrain. The high westbound return to I-5 south crosses above the separate eastbound exit. After the high bridge descends, Exit 8B crosses above it. SR-54 runs on both banks. Profiles show height along the six connector decks.</desc>',
  '<defs><clipPath id="area"><rect x="42" y="140" width="858" height="924" rx="12"/></clipPath><clipPath id="south"><rect x="934" y="809" width="254" height="255" rx="9"/></clipPath></defs>'];
const add=s=>parts.push(s),round=Math.round,one=n=>n.toFixed(1);
const rect=(x,y,w,h,fill,r=0)=>add(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}"/>`);
function label(x,y,t,n=16,c=ink,weight=500,a='start',extra=''){
  add(`<text x="${x}" y="${y}" font-size="${n}" fill="${c}" font-weight="${weight}" text-anchor="${a}" ${extra}>${t}</text>`);
}
const d=pts=>'M'+pts.map(p=>p.map(round).join(',')).join(' ');
const stroke=(pts,c,width=1,more='')=>add(`<path d="${d(pts)}" fill="none" stroke="${c}" stroke-width="${width}" ${more}/>`);
const disc=(x,y,r,fill,col='none')=>add(`<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" stroke="${col}" stroke-width="2"/>`);
const mid=(a,b)=>a.map((v,i)=>(v+b[i])/2);
const pos=([x,,z])=>[round(42+(x-60)*1.1),round(140+(z-410)*1.1)];
function points(o){
  const a=o.yaw*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
  return o.terrain.points.map(p=>{
    const [x,y,z]=p.map((n,i)=>n*o.size[i]);
    return [o.position[0]+x*c+z*s,o.position[1]+y,o.position[2]-x*s+z*c];
  });
}
const inside=poly=>![[0,42,-1],[1,140,-1],[0,900,1],[1,1064,1]].some(([i,v,k])=>poly.every(p=>k*(p[i]-v)>0));
// Clip each dry face at water level. Cancel common edges before writing contours.
function coast(o){
  const pts=points(o),n=o.terrain.columns,edges=new Map();
  for(let i=0;i<pts.length-n;i++){
    if((i+1)%n===0)continue;
    for(const t of [[pts[i],pts[i+n],pts[i+1]],[pts[i+1],pts[i+n],pts[i+n+1]]]){
      const poly=[];
      t.forEach((p,j)=>{
        const q=t[(j+1)%3];
        if(p[1]>=0)poly.push(pos(p));
        if((p[1]>=0)!==(q[1]>=0))poly.push(pos(p.map((v,k)=>v+(q[k]-v)*p[1]/(p[1]-q[1]))));
      });
      if(poly.length<3||!inside(poly))continue;
      poly.forEach((p,j)=>{
        const a=p.join(','),b=poly[(j+1)%poly.length].join(',');
        if(a===b)return;
        const rev=edges.get(b),k=rev?.indexOf(a)??-1;
        if(k>=0){rev.splice(k,1);return;}
        if(!edges.has(a))edges.set(a,[]);
        edges.get(a).push(b);
      });
    }
  }
  let path='';
  for(const [a,list] of edges)while(list.length){
    let cur=a;path+='M'+a;
    do{
      const next=edges.get(cur)?.pop();
      if(!next)throw Error(o.id+' open shoreline');
      cur=next;
      if(cur!==a)path+=' '+cur;
    }while(cur!==a);
    path+='Z';
  }
  return path;
}

const highway='ramp-i5-sr54-';
const routes=[
  ['A','SR-54 W → I-5 S','#b64020',['4','ramp-sr54-i5-landing']],
  ['B','I-5 S → SR-54 E','#654ab0',['2','sr54-east-1']],
  ['C','SR-54 W → I-5 N','#007465',['3']],
  ['D','I-5 N → SR-54 E','#a46904',['1','1-after-e-merge']],
  ['E','I-5 S → E Street','#067b9f',['ramp-i5-e-street','ramp-e-street-signal']],
  ['F','SR-54 W → E Street','#ad477f',['ramp-sr54-e-street']],
];
const pieces=[],byId=new Map();
for(const o of objects){
  const cat=sections[o.id];
  if(!cat&&!/^bi-(i5|sr905)-\d/.test(o.id))continue;
  if(o.terrain?.columns!==2)continue;
  const id=cat?.roadId??o.id,p=points(o);
  const left=p.filter((_,i)=>i%2===0),right=p.filter((_,i)=>i%2);
  const axis=left.map((v,i)=>mid(v,right[i]));
  const item={id,cat,left,right,axis};
  pieces.push(item);
  if(!byId.has(id))byId.set(id,[]);
  byId.get(id).push(item);
}
const connector=s=>/^(ramp-|sr54-)/.test(s)?s:highway+s;
const ramp=ids=>ids.flatMap(s=>byId.get(connector(s)).sort((a,b)=>a.cat.startStation-b.cat.startStation));
const axis=id=>byId.get(id).flatMap(o=>o.axis);
function deck(item,fill,mark){
  const {left,right,cat}=item,outline=[...left,...right.slice().reverse()].map(pos);
  if(!inside(outline))return;
  add(`<path d="${d(outline)}Z" fill="${fill}" stroke="${paper}" stroke-width="1.4"/>`);
  if(!mark)return;
  for(let i=1;i<cat.lanes.forward;i++){
    // Draw lane boundaries from the catalog guide, including asymmetric tapers.
    const shift=(cat.centers[i]+cat.centers[i-1])/2;
    const stripe=left.map((p,k)=>{
      const q=right[k],w=Math.hypot(q[0]-p[0],q[2]-p[2]);
      return pos(item.axis[k].map((v,j)=>v+cat.offsets[k][j]*cat.sourceSize[j]+(q[j]-p[j])*shift/w));
    });
    stroke(stripe,'#fff',.85,'stroke-dasharray="4 5" opacity=".8"');
  }
}
function arrow(id,t){
  const a=axis(id),i=Math.floor(t*(a.length-1)),[x,y]=pos(a[i]),[u,v]=pos(a[i+1]);
  const dir=round(Math.atan2(v-y,u-x)*180/Math.PI);
  add(`<path transform="translate(${x} ${y}) rotate(${dir})" d="M-6 -4L6 0 -6 4 -3 0Z" fill="white"/>`);
}
rect(0,0,1540,1140,paper);
label(42,42,'AVENSKY     /     SAN DIEGO–BAJA',15,'#286558',700,'start','letter-spacing="2"');
label(40,98,'Sweetwater River',46,ink,700);
label(465,96,'I-5  ×  SR-54',30,dim,500);
label(1496,49,'INSTALLED ROAD GEOMETRY',15,ink,700,'end','letter-spacing="1.8"');
label(1496,89,'South Bay   /   North up   /   Game metres',19,dim,500,'end');
add('<g clip-path="url(#area)" stroke-linejoin="round">');
rect(42,140,858,924,water);
const land=['','',''];
for(const o of objects){
  if(!o.solid||!['grass','sand','dirt'].includes(o.terrain?.surface))continue;
  land[/marsh|river-bank/.test(o.id)?2:o.terrain.surface==='sand'?1:0]+=coast(o);
}
land.forEach((path,i)=>add(`<path fill="${['#e0e6dc','#e9d6aa','#abc68e'][i]}" d="${path}"/>`));
const bikeways=objects.filter(o=>o.id.startsWith('south-bay-coast-bike-')).map(o=>{
  const sides=points(o);
  return sides.filter((_,i)=>!(i%2)).map((a,i)=>pos(mid(a,sides[i*2+1])));
});
for(const line of bikeways){stroke(line,paper,6);stroke(line,'#055b53',3.4);}
for(const item of pieces)if(/^(?:e-street|i805-|ramp-i805-sr54-)/.test(item.id))deck(item,'#95a2a3',false);
for(const item of pieces)if(/^i5-(south|north)-/.test(item.id))deck(item,road,true);
// Exit 8B runs below SR-54 east but above the descending return.
for(const item of ramp(routes[4][3]))deck(item,routes[4][2],true);
for(const item of pieces)if(/^sr54-(west|east)-/.test(item.id))deck(item,road,true);
for(const [, ,color,ids] of routes.slice(0,4).reverse())for(const item of ramp(ids))deck(item,color,true);
add('<clipPath id="above-return"><rect x="265" y="790" width="215" height="272"/></clipPath><g clip-path="url(#above-return)">');
for(const item of ramp(routes[4][3]))deck(item,routes[4][2],true);
add('</g>');
for(const item of ramp(routes[5][3]))deck(item,routes[5][2],true);
for(const [id,t] of [['ramp-sr54-e-street',.45],['ramp-sr54-i5-landing',.73],['i5-south-approach',.54],['i5-south-2',.55],['ramp-i5-e-street',.72],['i5-north-4',.52],['i5-north-5-merge',.55],
  ['sr54-west-6',.43],['sr54-east-1',.58],['sr54-east-4',.42],['sr54-west-8',.52],
  ...[1,2,3,4].flatMap(i=>[.23,.68].map(f=>[highway+i,f]))])arrow(id,t);
add('</g>');
function tag(x,z,tx,tz,title,detail){
  const [a,b]=pos([x,0,z]),target=pos([tx,0,tz]);
  const w=round(Math.max(title.length*10.5,detail.length*8.2))+24;
  stroke([target,[a+w/2,b+22]],ink,1.6);
  disc(...target,3.5,ink,'white');
  rect(a,b,w,52,paper,6);label(a+11,b+21,title,17,ink,700);label(a+11,b+41,detail,15,dim);
}
tag(84,452,302,502,'I-5 south','4 through + 2 exit');
tag(413,452,326,516,'I-5 north','4 through + 2 merge');
tag(450,562,628,681,'SR-54 west','4 lanes  /  north bank');
tag(618,896,699,777,'SR-54 east','4 lanes  /  south bank');
tag(567,987,461,935,'Eastbound merge','2 + 2 on the raised bank');
tag(80,1085,325,1095,'Exit 8B over return','5.79 m under girders');
const former=pos([263,0,1002]);
stroke([[195,795],former],'#245977',1.6,'stroke-dasharray="3 4"');
disc(...former,4,water,'#245977');
label(67,797,'Old marsh trail',16,'#174764',700);
label(67,817,'Now open water',14,'#174764');
function badge(x,y,t,col){
  disc(x,y,16,col,paper);label(x,y+6,t,17,'white',700,'middle');
}
[[144,913,.34],[163,580,.11],[442,685,.37],[557,1068,.68],[477,1150,.70],[202,1163,.63]].forEach(([x,z,t],i)=>{
  const [key,,color,ids]=routes[i],p=pos([x,0,z]),path=axis(connector(ids[0])),q=pos(path[round(t*(path.length-1))]);
  stroke([p,q],color,2);disc(...q,4,color,'#fff');badge(...p,key,color);
});
const italic='font-style="italic" paint-order="stroke" stroke="'+water+'" stroke-width="3"';
stroke([[188,510],pos([262,0,724])],'#274f44',1.5);
disc(...pos([262,0,724]),3.5,'#274f44','white');
label(136,507,'Tidal creek',17,'#155674',600,'middle');
label(648,521,'Sweetwater River',18,'#155674',600,'middle',italic+' transform="rotate(-36 648 521)"');
stroke([[168,597],pos([223,0,857])],'#274f44',1.5);
disc(...pos([223,0,857]),3.5,'#274f44','white');
label(111,594,'Yacht basin',16,'#155674',600,'middle');
label(128,862,'San Diego Bay',17,'#155674',500,'middle',italic);
rect(566,958,299,76,paper,7);
stroke([[586,982],[626,982]],'#055b53',3.5);
label(639,988,'I-5 and SR-54 bike paths',17,ink,700);
label(586,1013,'Join north of the river',15,dim);
add('<path d="M834 224L844 193 854 224 844 218Z" fill="'+ink+'"/>');label(844,186,'N',16,ink,700,'middle');
stroke([[76,1033],[186,1033]],ink,4);rect(76,1028,3,10,ink);rect(183,1028,3,10,ink);
label(131,1019,'100 m',14,ink,700,'middle');
label(934,162,'Connector elevations',26,ink,700);
label(934,190,'Distance follows traffic. All profiles share the same scale.',16,dim);
routes.forEach(([key,name,col,ids],i)=>{
  const group=ramp(ids),line=group.flatMap(item=>item.axis.slice(item.cat.first?1:0,item.cat.last?-1:undefined));
  const y=221+i*83,left=974,base=y+61;
  let length=0;
  const samples=line.map(([x,h,z],i)=>{
    if(i)length+=Math.hypot(x-line[i-1][0],z-line[i-1][2]);
    return [left+length*.86,base-h*2.1];
  });
  const peak=Math.max(...line.map(p=>p[1]));
  const lanes=[...new Set(group.map(o=>o.cat.lanes.forward))].join(' → ');
  badge(951,y-4,key,col);label(981,y+2,name,19,ink,700);
  label(1168,y+2,['High bridge','2 to bank','Hill','Via fork','Exit 8B','Fork'][i],14,dim);
  label(1497,y+1,lanes+(lanes==='1'?' lane':' lanes')+'   /   '+round(length)+' m   /   Peak '+one(peak)+' m',16,col,600,'end');
  for(const h of [0,10,20]){
    const v=base-h*2.1;
    label(962,v+4,h,12,dim,500,'end');stroke([[left,v],[1499,v]],'#cbd6d5',1);
  }
  add(`<path d="${d(samples)}V${base}H${left}Z" fill="${col}" opacity=".11"/>`);
  stroke(samples,col,3.5);
  for(const p of [samples[0],samples.at(-1)])disc(...p,4.3,col,paper);
});
for(const m of [0,100,200,300,400,500])label(974+m*.86,716,m+(m===500?' m':''),13,dim,500,'middle');
stroke([[934,738],[1497,738]],'#becfca');
label(934,781,'South Bay connections',25,ink,700);
const locator=([x,,z])=>[round(940+x*.114),round(798+z*.114)];
rect(934,809,254,255,'#e6ece6',9);
add('<g clip-path="url(#south)">');
for(const {id,axis} of pieces){
  if(/^(?:i5-|i805-|sr54-|bi-sr905-|bi-i5-|otay-)/.test(id))
    stroke(axis.map(locator),id.includes('905')?'#86603c':id.includes('805')?'#29796d':road,2);
}
add('</g>');
[[307,839,'I-5  /  SR-54','Sweetwater interchange'],[767,674,'I-805  /  SR-54','Riverbank ramps'],[1462,1930,'I-805  /  SR-905','East and west exits'],[1105,2073,'I-5  /  SR-905','Shared landing']].forEach(([x,z,title,detail],i)=>{
  const [a,b]=locator([x,0,z]),y=835+63*i,fill=i?road:routes[0][2];
  disc(a,b,12,fill,paper);label(a,b+5,i+1,14,'white',700,'middle');
  disc(1221,y,13,fill);label(1221,y+5,i+1,15,'white',700,'middle');
  label(1247,y,title,17,ink,700);label(1247,y+21,detail,16,dim);
});
label(42,1108,'Selected roads and shoreline from the installed collision map. Heights are measured from the game waterline.',16,dim);
label(1498,1108,'AVENSKY    /    SOUTH BAY',14,dim,700,'end','letter-spacing="1.2"');
add('</svg>');
const target=file('docs/world-builder/sweetwater-installed.svg'),svg=parts.join('\n')+'\n';
if(process.argv.includes('--check'))assert.equal(readFileSync(target,'utf8'),svg,'Regenerate the installed Sweetwater preview');
else writeFileSync(target,svg);
