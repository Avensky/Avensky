// Render both panels from the installed game surfaces in the same north-up frame.
// Run from the repository root after rebuilding binational_practice.
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {sweetwaterChannel} from '../frontend/src/worldBuilder/generation/southBayCoast.mjs';
const sharp=createRequire(new URL('../frontend/package.json',import.meta.url))('sharp');
const read=p=>JSON.parse(readFileSync(new URL('../'+p,import.meta.url),'utf8'));
const {objects}=read('avenlab-server/src/assets/blocks/binational_practice_colliders.json').authored_layout;
const {sections}=read('frontend/src/worldBuilder/roads/southBayRoadSections.json');
const ink='#14364a',dim='#476372',paper='#faf9f3',blue='#15587b',water='#98d2e2';
const green='#00664c',violet='#843d83',gold='#b44c20',road='#374f63',minor='#96a9ae';
const out=['<svg xmlns="http://www.w3.org/2000/svg" width="2100" height="1630" font-family="Arial,DejaVu Sans,sans-serif">'];
const add=s=>out.push(s);
const rect=(x,y,w,h,fill,r=0)=>add(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}"/>`);
function text(x,y,str,size=20,color=ink,weight=500,align='start',extra=''){
  add(`<text x="${x}" y="${y}" font-size="${size}" font-weight="${weight}" text-anchor="${align}" fill="${color}" ${extra}>${str}</text>`);
}
const path=p=>'M'+p.map(v=>v.join(',')).join(' ');
const stroke=(p,color,w=2,opt='')=>add(`<path d="${path(p)}" stroke="${color}" fill="none" stroke-width="${w}" stroke-linejoin="round" ${opt}/>`);
const dot=(x,y,r,fill)=>add(`<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" stroke="white" stroke-width="2"/>`);
const round=n=>Math.round(n*10)/10;
function points(o){
  const a=o.yaw*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
  return o.terrain.points.map(p=>{
    const [x,y,z]=p.map((n,i)=>n*o.size[i]);
    return [o.position[0]+x*c+z*s,o.position[1]+y,o.position[2]-x*s+z*c];
  });
}
// Clip each dry face at water level. Cancel common edges before writing contours.
function coast(o,pos){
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
      if(poly.length<3)continue;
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


// The marked small-craft approach follows the launch acceptance course.
// From the second channel station the broken blue line follows the fairway.
const course=[[234,419],[222,419]];
const fade=(z,a,b)=>{const u=Math.max(0,Math.min(1,(z-a)/(b-a)));return u*u*(3-2*u)};
for(let i=1;i<=20;i++){const q=i*Math.PI/40;course.push([222-24*Math.sin(q),443-24*Math.cos(q)])}
for(let z=443;z<=937;z+=2)course.push([198-65*fade(z,536,665)+61*fade(z,766,856),z]);
for(let i=1;i<=20;i++){const q=i*Math.PI/40;course.push([214-20*Math.cos(q),937+20*Math.sin(q)])}
for(let x=214;x<=266;x++)course.push([x,957-10*fade(x,214,266)]);
course.push(...sweetwaterChannel.slice(1));
const regional={name:'region',x:46,y:200,w:1260,h:1330,x0:-1110,z0:-212,k:.55};
const close={name:'close',x:1342,y:200,w:712,h:1100,x0:146,z0:585,k:1.5};
function map({name,x,y,w,h,x0,z0,k}){
  const detail=name==='close', at=([a,b])=>[round(x+k*(a-x0)),round(y+k*(b-z0))];
  const pos=([a,,b])=>at([a,b]);
  const local=objects.filter(o=>{
    const [a,,b]=o.position,r=Math.hypot(o.size[0],o.size[2])/2;
    return a+r>x0&&a-r<x0+w/k&&b+r>z0&&b-r<z0+h/k;
  });
  add(`<clipPath id="${name}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="12"/></clipPath><g clip-path="url(#${name})">`);
  rect(x,y,w,h,water);
  const groups=Array.from({length:5},()=>[]);
  for(const o of local){
    if(!o.solid||!['grass','sand','dirt'].includes(o.terrain?.surface))continue;
    groups[/terminal|coast-spit|quay-approach/.test(o.id)?4:/marsh|river-bank|slough|strand-park|strand-picnic/.test(o.id)?2:o.terrain.surface==='sand'?1:/ground|fill|berm|south-bay-grade/.test(o.id)?3:0].push(coast(o,pos));
  }
  ['#e1e6d8','#f2d8a6','#acc592','#c8d0bd','#c0b3a2'].forEach((f,i)=>add(`<path d="${groups[i].join('')}" fill="${f}"/>`));
  stroke(course.map(at),'#e8f7ff',detail?6:5);
  stroke(course.map(at),blue,detail?3.8:3,'stroke-dasharray="10 7"');
  // Show the finger piers and the quay from their installed footprints.
  for (const o of local.filter(o=>o.piece==='pier'&&o.id.startsWith('south-bay-club-'))) {
    const [a,b]=at([o.position[0]-o.size[0]/2,o.position[2]-o.size[2]/2]);
    rect(a,b,Math.max(1,o.size[0]*k),Math.max(1,o.size[2]*k),'#8e6d46');
  }
  for(const o of local.filter(o=>o.id.startsWith('south-bay-coast-villa-'))){
    const [a,b]=at([o.position[0]-o.size[0]/2,o.position[2]-o.size[2]/2]);
    rect(a,b,o.size[0]*k,o.size[2]*k,'#a57253',1);
  }
  const decks=[],bike=[];
  for(const o of local){
    const id=sections[o.id]?.roadId??o.id;
    if(o.piece==='excavated-road' && /^bin-(city|barrio|horton|downtown)/.test(id)){
      const a=o.yaw*Math.PI/180,p=[-1,1].map(f=>at([o.position[0]+f*Math.cos(a)*o.size[0]/2,o.position[2]-f*Math.sin(a)*o.size[0]/2]));
      stroke(p,'#aab7b6',Math.min(o.size[2],11)*k);
    }
    if(o.terrain?.columns!==2||o.terrain.surface!=='firm'||id.includes('parapet'))continue;
    if(!sections[o.id]&&!/^(bi-|bay-|bin-ib-palm-|south-bay-coast-(?:launch|bike|cays|bayshore)-)/.test(id))continue;
    const pts=points(o),left=pts.filter((_,i)=>i%2===0),right=pts.filter((_,i)=>i%2);
    const axis=left.map((v,i)=>v.map((a,j)=>(a+right[i][j])/2));
    if(id.includes('bike-')||id.includes('bayshore-')){bike.push(axis.map(pos));continue}
    const color=id.startsWith('ramp-i5-e-street')||id.startsWith('ramp-e-street-signal')?gold:
      /^(?:ramp-sr54-(?:i5-landing|e-street)|ramp-i5-sr54-4)/.test(id)?violet:
      /^(?:i5-|i805-|sr54-|ramp-|bi-|bay-(?:strand|bridge|village)|e-street-bridge)/.test(id)?road:minor;
    decks.push({color,axis:axis.map(pos),height:axis.reduce((s,v)=>s+v[1],0)/axis.length,poly:[...left,...right.reverse()].map(pos)});
  }
  for(const d of decks.sort((a,b)=>a.height-b.height)){
    add(`<path d="${path(d.poly)}Z" stroke="#faf9f3" stroke-width="${detail?1.6:.85}" fill="${d.color}" stroke-linejoin="round"/>`);
    if(detail&&d.color!==minor)stroke(d.axis,'#fff',1,'stroke-dasharray="5 7" opacity=".6"');
  }
  for(const p of bike)stroke(p,paper,detail?9:6);
  for(const p of bike)stroke(p,green,detail?5.6:3.6);
  function label(a,b,value,size=22,angle=0,color=ink,bg=paper){
    const [u,v]=at([a,b]);
    text(u,v,value,size,color,600,'middle',`paint-order="stroke" stroke="${bg}" stroke-width="5" stroke-linejoin="round" transform="rotate(${angle} ${u} ${v})"`);
  }
  function pin(x1,z1,a,b,title,col=ink){
    const [u,v]=at([x1,z1]),target=at([a,b]),width=title.length*10.7+25;
    stroke([target,[u+width/2,v+17]],paper,5);
    stroke([target,[u+width/2,v+17]],col,1.8);
    dot(...target,5.5,col);
    rect(u,v,width,34,paper,6);
    text(u+width/2,v+23,title,18,col,700,'middle');
  }
  if(!detail){
    label(-902,294,'Point Loma',21,75);
    label(-510,230,'North Island',22);
    label(-340,370,'Coronado',24);
    label(-96,-81,'San Diego',28);
    label(511,234,'National City',24);
    label(888,1305,'Chula Vista',24);
    label(443,1950,'Imperial Beach',23);
    label(-762,1511,'Pacific Ocean',34,0,blue,water);
    label(14,864,'San Diego Bay',21,16,blue,water);
    label(791,533,'Sweetwater River',20,-31,blue,paper);
    pin(-178,108,48,284,'Coronado Bridge');
    pin(373,443,235,419,'Boat launch',blue);
    pin(-680,628,-222,648,'Silver Strand');
    pin(-630,794,-186,810,'Bayshore Bikeway',green);
    pin(-567,1001,-126,968,'Bayside park',green);
    pin(-491,1191,-47,1277,'Cays Park',green);
    pin(-391,1460,79,1430,'Coronado Cays','#925938');
    pin(824,844,811,900,'I-805');
    pin(645,1583,479,1655,'Salt ponds');
    pin(585,869,316,1050,'Exit 8B',gold);
    pin(611,1076,366,1241,'E Street');
    pin(623,692,545,760,'SR-54');
    pin(616,1410,517,1420,'I-5');
    const [a,b]=at([close.x0,close.z0]);
    add(`<rect x="${a}" y="${b}" width="${close.w*k/close.k}" height="${close.h*k/close.k}" stroke="${ink}" fill="none" stroke-dasharray="7 6" stroke-width="2.5"/>`);
  }else{
    pin(168,639,263,648,'I-5 bike path',green);
    pin(412,632,286,705,'I-5 south');
    pin(414,713,493,812,'SR-54 bike path',green);
    pin(164,599,204,721,'Vehicle yard','#665037');
    pin(159,782,257,752,'Tidal creek','#435c2f');
    pin(158,901,227,857,'Marshlight','#655037');
    pin(463,973,462,937,'2 + 2 lanes','#24596e');
    pin(165,1010,316,1051,'Exit 8B',gold);
    pin(410,1032,336,1102,'SR-54 W return',violet);
    pin(154,967,235,960,'Open bay',blue);
    pin(422,1254,390,1240,'E Street');
    label(383,918,'Fairway',17,-18,blue,water);
    label(492,920,'SR-54 E',18,-29);
    label(461,821,'SR-54 W',18,-31);
  }
  const scale=detail?100:500,xx=x+28,yy=y+h-25;
  rect(xx-12,yy-35,scale*k+24,51,paper,5);
  text(xx+scale*k/2,yy-13,scale+' m',16,ink,700,'middle');
  stroke([[xx,yy-6],[xx,yy],[xx+scale*k,yy],[xx+scale*k,yy-6]],ink,3);
  const nx=x+w-40,ny=y+43;
  dot(nx,ny,25,paper);text(nx,ny-3,'N',15,ink,700,'middle');
  add(`<path d="M${nx-8} ${ny+17}l8 -17 8 17 -8 -3Z" fill="${ink}"/>`);
  add('</g>');
}
rect(0,0,2100,1630,paper);
text(46,49,'AVENSKY    /    SAN DIEGO–BAJA',19,green,700,'start','letter-spacing="3"');
text(44,127,'South Bay waterways',57,ink,700);
text(46,173,'Silver Strand, Coronado Cays and Imperial Beach',24,dim);
text(1342,126,'Sweetwater crossing',37,ink,700);
text(1342,173,'I-5, SR-54 and the E Street ramps',23,dim);
map(regional);map(close);
function key(x,y,color,txt,dash=''){
  stroke([[x,y-7],[x+51,y-7]],color,6,dash);text(x+66,y,txt,20,ink,600);
}
key(1345,1352,road,'Freeway');
key(1660,1352,green,'Bike paths');
key(1345,1403,gold,'I-5 S to E Street');
key(1660,1403,violet,'SR-54 W return and exit');
key(1345,1454,blue,'Small-craft route','stroke-dasharray="9 6"');
key(1660,1454,'#acc592','Tidal banks and marsh');
text(1345,1517,'Bike lines are shown over bridge decks for visibility.',19,dim);
text(46,1593,'Shorelines follow the installed terrain at the game waterline. Distances use game metres.',20,dim);
text(2054,1593,'SOUTH BAY    /    NORTH UP',17,ink,700,'end','letter-spacing="2"');
add('</svg>');
const png=await sharp(Buffer.from(out.join(''))).png({palette:true,colours:192,dither:0,compressionLevel:9}).toBuffer();
const output=new URL('../docs/world-builder/south-bay-waterways-preview.png',import.meta.url);
mkdirSync(new URL('.',output),{recursive:true});
writeFileSync(output,png);
console.log('South Bay waterways',png.length,'bytes');
