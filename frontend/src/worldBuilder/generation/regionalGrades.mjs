// Measure both mainlines and slip roads against installed terrain. Bake only
// the dry earthwork faces outside the collider network. Keep open spans
// over water, rail, lower roads, garages, bike paths and tall junctions.
import {landSurvey} from './landSurvey.ts';
import {clearance} from './sweetwaterGround.mjs';

function family(id){
  if(/^(bi-i5-905-ramp-|south-bay-(ramp-|e-street-))/.test(id))return 'Ramps';
  if(/^(bi-i5-|south-bay-(otay-)?i5-)/.test(id))return 'I-5';
  if(/^south-bay-i805-/.test(id))return 'I-805';
  if(/^south-bay-sr54-/.test(id))return 'SR-54';
  if(/^south-bay-sr125-/.test(id))return 'SR-125';
  if(/^(bi-sr905-|south-bay-otay-905-)/.test(id))return 'SR-905';
  if(/^bi-/.test(id))return 'Regional';
  if(/^south-bay-(street-|surface-)/.test(id))return 'Streets';
}
const mid=(p,q,t=.5)=>p.map((v,k)=>v+t*(q[k]-v));
const gap=(p,q)=>Math.hypot(p[0]-q[0],p[2]-q[2]);
const center=r=>mid(...r);
const pick=(a,b,t)=>a.map((p,i)=>mid(p,b[i],t));

export function regionalGrades(objects){
  const land=objects.filter(o=>['grass','sand','dirt'].includes(o.terrain?.surface));
  const bed=landSurvey(land), clear=clearance(objects),stats={},faces={};
  const height=p=>bed(p[0],p[2],-4);
  const missing=p=>p[1]-height(p);
  const foot=(p,q,scale)=>{
    const [x,y,z]=p,w=gap(p,q),dx=(x-q[0])/w,dz=(z-q[2])/w;
    const run=Math.min(22,Math.max(2.8,1.8*missing(p)))*scale;
    const toe=[x+dx*run,0,z+dz*run];
    toe[1]=Math.min(y-.26,height(toe)-.3);
    return [toe,[x,y-.058,z]];
  };
  function section([p,q],scale){
    return [...foot(p,q,scale),...foot(q,p,scale).reverse()];
  }
  for(const road of objects){
    const name=family(road.id),grid=road.terrain;
    if(!name||grid?.surface!=='firm'||grid.columns!==2||road.yaw||!road.solid)continue;
    const report=stats[name]??={length:0,ground:0,bank:0,water:0,tall:0,crossing:0};
    const pts=grid.points.map(p=>p.map((v,k)=>road.position[k]+v*road.size[k]));
    const cuts=[];
    let previous;
    for(let j=2;j<pts.length;j+=2){
      const a=pts.slice(j-2,j),b=pts.slice(j,j+2);
      const [x,,z]=a[0];
      if((b[0][0]-x)*(a[1][2]-z)<(a[1][0]-x)*(b[0][2]-z)){a.reverse();b.reverse();}
      const length=gap(center(a),center(b)),steps=Math.ceil(length/9);
      for(let i=0;i<steps;i++){
        const first=pick(a,b,i/steps),last=pick(a,b,(i+1)/steps);
        if(length/steps<.025)continue;
        const distance=length/steps;
        report.length+=distance;
        const middle=pick(first,last,.5),p=center(middle);
        const check=[center(first),p,center(last)];
        let kind;
        if(missing(p)<.38)kind='ground';
        else if(check.some(q=>height(q)<.08))kind='water';
        else if(check.some(q=>missing(q)>(name==='SR-905'?23:14)))kind='tall';
        else if(name==='Ramps'&&missing(p)>6.7)kind='tall';
        else if(road.id.startsWith('south-bay-ramp-i5-sr54-4-')||road.id.startsWith('south-bay-ramp-i5-sr54-2-'))kind='crossing';
        else {
          for(const scale of [1,.55,.23,.05]){
            const u=section(first,scale),v=section(last,scale);
            if(!clear(u,v))continue;
            const before=previous?.at(-1);
            if(before&&gap(u[1],before[1])<.01&&gap(u[0],before[0])<.01&&gap(u[3],before[3])<.01){
              previous.push(v);
            }else{
              previous=[u,v];
              cuts.push(previous);
            }
            kind='bank';
            break;
          }
        }
        report[kind??'crossing']+=distance;
      }
    }
    // Position and extents let the editor discard stale banks after edits.
    // Normalize -0 to 0 for an exact round trip through the JSON asset.
    if(cuts.length)faces[road.id]=[...road.position,...road.size,cuts.map(strip=>
      strip.flat(2).map(v=>Math.round(v*1000)+0))];
  }
  return {stats,faces};
}
