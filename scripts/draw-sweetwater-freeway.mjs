import {readFileSync, writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {parallel,sweetwaterFreewayPlan} from '../frontend/src/worldBuilder/generation/sweetwaterFreewayPlan.mjs';

const assets=new URL('../avenlab-server/src/assets/blocks/binational_practice_colliders.json',import.meta.url);
const output=new URL('../docs/world-builder/sweetwater-freeway-plan.svg',import.meta.url);
const ink='#163344', sub='#425e68', paper='#faf9f4', road='#304c60', bank='#e1e6d9';
const high='#ba491e', hill='#007364', low='#6553a6', sea='#a7d7e3', pale='#f8f9f3';
const scale=1.065, W=966, H=720;
const project=([x,,z])=>[(x-88)*scale,(z-493)*scale];
const n=v=>Math.round(v*10)/10;
const pair=p=>n(p[0])+','+n(p[1]);
const line=ps=>'M'+ps.map(pair).join('L');

// Clip actual dry terrain triangles to the water plane. Omit installed
// pavement so the review does not show the superseded loop ramps.
function landPaths(objects) {
  const groups=['','',''];
  for(const o of objects){
    const g=o.terrain;
    if(!o.solid || !g || !['grass','sand','dirt'].includes(g.surface))continue;
    const a=o.yaw*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
    const pts=g.points.map(([u,v,w])=>[o.position[0]+u*o.size[0]*c+w*o.size[2]*s,
      o.position[1]+v*o.size[1],o.position[2]+w*o.size[2]*c-u*o.size[0]*s]);
    const group=/marsh|river-bank/.test(o.id)?2:g.surface==='sand'?1:0;
    function face(tri){
      const dry=[];
      for(let j=0;j<3;j++){
        const p=tri[j],q=tri[(j+1)%3];
        if(p[1]>=0)dry.push(project(p));
        if((p[1]>=0)!==(q[1]>=0))dry.push(project(p.map((v,k)=>v+(q[k]-v)*p[1]/(p[1]-q[1]))));
      }
      if(dry.length<3 || dry.every(p=>p[0]<0)||dry.every(p=>p[0]>W)||
        dry.every(p=>p[1]<0)||dry.every(p=>p[1]>H))return;
      const sign=dry.reduce((sum,[x,y],j)=>{const b=dry[(j+1)%dry.length];return sum+x*b[1]-y*b[0];},0);
      groups[group]+=line(sign<0?dry.reverse():dry)+'Z';
    }
    for(let i=0;i<pts.length-g.columns;i++){
      if((i+1)%g.columns===0)continue;
      const j=i+g.columns;
      face([pts[i],pts[j],pts[i+1]]);
      face([pts[i+1],pts[j],pts[j+1]]);
    }
  }
  return groups;
}

export function drawSweetwaterPlan(objects) {
  const p=sweetwaterFreewayPlan();
  const [bridge,climb,exit,entry]=p.routes;
  const svg=['<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1220" viewBox="0 0 1600 1220" font-family="Arial,Helvetica,sans-serif" role="img" aria-labelledby="title desc">',
    '<title id="title">Sweetwater River and I-5 interchange design</title>',
    '<desc id="desc">Westbound SR-54 follows the north bank and splits into two lanes over the level 3 bridge to I-5 south and two over the hill to I-5 north. Eastbound follows the south bank. Each bank has four lanes and two emergency shoulders.</desc>',
    '<defs><clipPath id="map"><rect width="966" height="720" rx="14"/></clipPath></defs>'];
  const add=s=>svg.push(s);
  const rect=(x,y,w,h,fill,r=0)=>add(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}"/>`);
  const text=(x,y,msg,size=18,color=ink,weight=500,anchor='start',extra='')=>
    add(`<text x="${n(x)}" y="${n(y)}" font-size="${size}" font-weight="${weight}" fill="${color}" text-anchor="${anchor}" ${extra}>${msg}</text>`);
  const stroke=(d,color,w,dash='')=>add(`<path d="${d}" stroke="${color}" stroke-width="${n(w)}" stroke-linejoin="round" fill="none" ${dash?'stroke-dasharray="'+dash+'"':''}/>`);
  const dot=(x,y,r,c)=>add(`<circle cx="${n(x)}" cy="${n(y)}" r="${r}" fill="${c}"/>`);
  const arrow=(x,y,angle,size,color)=>{
    const c=Math.cos(angle)*size,s=Math.sin(angle)*size;
    const ps=[[.8,0],[-.54,-.46],[-.28,0],[-.54,.46]].map(([u,v])=>[x+c*u-s*v,y+s*u+c*v]);
    add(`<path d="${line(ps)}Z" fill="${color}"/>`);
  };
  const heading=(x,y,title,c=sub)=>text(x,y,title,15,c,700,'start','letter-spacing="2"');
  const tag=(x,y,w,title,c)=>{
    rect(x,y,w,33,c,6);text(x+w/2,y+23,title,17,'#fff',700,'middle');
  };
  const leader=(ps,c)=>{
    stroke(line(ps),paper,4.5);stroke(line(ps),c,2);
    dot(...ps[0],5,paper);dot(...ps[0],3,c);
  };

  rect(0,0,1600,1220,'#f1f0e9');
  heading(42,42,'AVENSKY    /    SAN DIEGO–BAJA    /    FREEWAY DESIGN');
  text(40,102,'Sweetwater River    /    SR-54 and I-5',46,ink,700);
  text(1558,55,'PROPOSED ALIGNMENT',18,high,700,'end','letter-spacing="1"');
  text(1558,92,'Game scale   ·   Existing terrain   ·   Proposed roads',19,sub,500,'end');

  add('<g transform="translate(40,138)" clip-path="url(#map)">');
  rect(0,0,W,H,sea);
  landPaths(objects).forEach((d,i)=>add(`<path fill="${[bank,'#e6d1a7','#98b993'][i]}" d="${d}"/>`));
  const ribbon=(points,width,lanes,c,at=[])=>{
    const pts=points.map(project),d=line(pts);
    stroke(d,'#fcfaf2',width*scale+3.4);
    stroke(d,c,width*scale);
    for(let lane=0;lane<=lanes;lane++){
      const edge=lane===0||lane===lanes;
      const stripe=parallel(points,(lane-lanes/2)*p.main.laneWidth);
      stroke(line(stripe.map(project)),edge?(lane?'#e5eff4':'#ffdc94'):'#f1f5f6',
        edge ? .82 : .65,edge?'':'4 7');
    }
    for(const i of at){
      const [x,y]=pts[i],q=pts[i+1],a=Math.atan2(q[1]-y,q[0]-x);
      dot(x,y,lanes>2?8:6,c);
      arrow(x,y,a,lanes>2?13:10,'#fff');
    }
  };
  ribbon(p.southGuide,p.approach.width,6,road,[12,73,132]);
  ribbon(p.northGuide,p.approach.width,6,road,[18,55,100]);
  ribbon(p.east,p.main.width,4,road,[9,37,64]);
  ribbon(p.west,p.main.width,4,road,[132,164,190]);
  ribbon(entry.points,p.branch.width,2,road,[25,78,120]);
  ribbon(exit.points,p.branch.width,2,low,[34,91,146,185]);
  ribbon(climb.points,p.branch.width,2,hill,[33,78,130]);
  ribbon(bridge.points,p.branch.width,2,high,[60,139,218,305,404,504]);

  arrow(42,42,-Math.PI/2,27,ink);
  text(42,80,'N',18,ink,700,'middle');
  tag(105,30,84,'I-5 S',road);
  tag(283,30,84,'I-5 N',road);
  tag(572,43,143,'SR-54 WEST',road);
  leader([[752,80],[715,60]],road);
  tag(775,274,151,'SR-54 EAST',road);
  leader([[824,202],[848,240],[848,274]],road);
  text(591,279,'Sweetwater River',19,'#235773',700,'middle','transform="rotate(-34 591 279)"');
  text(20,206,'Paradise',17,'#265c58',700);
  text(20,227,'Marsh',17,'#265c58',700);
  leader([[165,228],[131,211],[99,211]],'#265c58');
  leader([[290,254],[318,165],[343,165]],hill);
  tag(343,148,208,'Hill route to I-5 N',hill);
  leader([[197,396],[128,327]],high);
  tag(16,294,174,'Level 3 to I-5 S',high);
  leader([[346,502],[430,554],[469,554]],low);
  tag(469,537,211,'Level 2 to SR-54 E',low);
  text(770,645,'I-5 approach',22,ink,700,'middle');
  text(770,675,'4 through + 2 auxiliary each way',18,sub,500,'middle');
  text(770,700,'Plus inner and outer shoulders',17,sub,500,'middle');
  add('</g>');

  rect(1028,138,532,720,paper,14);
  heading(1059,178,'MAINLINE    /    NORTH UP');
  text(1058,218,'Four lanes on each bank',30,ink,700);
  text(1059,248,'Eight travel lanes and four emergency shoulders',18,sub);
  function bankSection(y,westbound){
    const x=1058,w=472,rows=p.main.laneCenters.length,dy=32;
    rect(x,y,w,rows*dy+50,road,5);
    for(let j=0;j<=rows;j++){
      const yy=y+25+j*dy;
      const edge=j===0||j===rows;
      stroke(line([[x,yy],[x+w,yy]]),edge?(westbound===(j===rows)?'#f7cb63':'#fff'):'#9baeba',edge?2.5:1.6,edge?'':'13 10');
    }
    for(let j=0;j<rows;j++){
      const yy=y+25+(j+.5)*dy;
      for(const cx of [1115,1228,1358,1471]){
        stroke(line([[cx-15,yy],[cx+15,yy]]),'#fff',3);
        arrow(cx+(westbound?-16:16),yy,westbound?Math.PI:0,11,'#fff');
      }
    }
    for(const yy of [y+18,y+rows*dy+43])
      text(x+w/2,yy,'EMERGENCY SHOULDER',14,'#d8e7ea',700,'middle','letter-spacing="1.7"');
  }
  text(1059,295,'NORTH BANK',16,sub,700);
  text(1528,295,'SR-54 westbound',21,road,700,'end');
  bankSection(309,true);
  rect(1058,497,472,76,'#98b993',5);
  rect(1058,507,472,56,sea);
  text(1294,542,'SWEETWATER RIVER',17,'#215471',700,'middle','letter-spacing="1.5"');
  bankSection(583,false);
  text(1059,795,'SOUTH BANK',16,sub,700);
  text(1528,795,'SR-54 eastbound',21,road,700,'end');
  text(1059,830,'Shoulders stay outside the navigation lanes.',17,sub);

  const profile=(x,r,c,title,label,annotations)=>{
    const y=881,w=747;
    rect(x,y,w,296,paper,14);
    rect(x+26,y+28,7,23,c,3);
    text(x+46,y+48,title,25,ink,700);
    text(x+718,y+47,'2 LANES',16,c,700,'end','letter-spacing="1"');
    text(x+27,y+81,label,18,sub);
    const d=[0];
    for(let i=1;i<r.points.length;i++){
      const [a,,b]=r.points[i-1], [e,,f]=r.points[i];
      d.push(d.at(-1)+Math.hypot(a-e,b-f));
    }
    const sx=t=>x+67+t/d.at(-1)*646, sy=h=>y+244-h*5.55;
    for(const h of [0,10,20]){
      stroke(line([[sx(0),sy(h)],[sx(d.at(-1)),sy(h)]]),'#d7e1df',1.5);
      text(x+49,sy(h)+5,h,15,sub,500,'end');
    }
    const pts=r.points.map((pt,i)=>[sx(d[i]),sy(pt[1])]);
    add(`<path d="${line([...pts,[sx(d.at(-1)),sy(0)],[sx(0),sy(0)]])}Z" fill="${c}" fill-opacity=".09"/>`);
    stroke(line(pts),c,5);
    const peak=r.points.reduce((best,p,i)=>p[1]>r.points[best][1]?i:best,0);
    dot(...pts[peak],6,c);
    text(pts[peak][0],pts[peak][1]-11,annotations,16,c,700,'middle');
    text(x+67,y+272,'SR-54 W',16,ink,700);
    text(x+392,y+272,'Height in game meters',15,sub,500,'middle');
    text(x+713,y+272,r.to==='5S'?'I-5 S':'I-5 N',16,ink,700,'end');
  };
  profile(40,bridge,high,'Westbound to I-5 south','The highest bridge crosses above the eastbound flyover.','Level 3');
  profile(813,climb,hill,'Westbound to I-5 north','A separate climb crests on the hill and descends to the merge.','Hill crest');
  text(40,1206,'Lane detail at right. I-5 tie-ins and heights are provisional.',16,sub);
  text(1558,1206,'SOUTH BAY    /    DESIGN REVIEW',15,sub,700,'end','letter-spacing="1.3"');
  return [...svg,'</svg>',''].join('\n');
}

if(process.argv[1]===fileURLToPath(import.meta.url)){
  const svg=drawSweetwaterPlan(JSON.parse(readFileSync(assets,'utf8')).authored_layout.objects);
  if(process.argv.includes('--check')){
    if(readFileSync(output,'utf8')!==svg)throw Error('Regenerate the Sweetwater diagram');
  }else writeFileSync(output,svg);
}
