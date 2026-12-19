import type { LayoutObject,V3 } from '../document/layoutDocument.ts';
import { southBayPaintSection,southBayTerminal } from '../roads/southBayStreet.ts';
import { cycleDeck,deckStations } from './southBayStation.ts';

type Row=[V3,V3];
type Beam={a:V3; b:V3; h:number; w:number; color:string};
type Panel={a:V3; b:V3; height:number; tile:number};
type Post={a:V3; b:V3; station:number};
export type Roadside={beams:Beam[]; fine:Beam[]; mesh:Post[]; boards:Panel[]};

const mix=(a:V3,b:V3,t:number):V3=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t];
const lift=([x,y,z]:V3,h:number):V3=>[x,y+h,z];
const dist=(a:V3,b:V3)=>Math.hypot(b[0]-a[0],b[2]-a[2]);
function rows(item:LayoutObject):Row[] {
  const yaw=item.yaw*Math.PI/180,c=Math.cos(yaw),s=Math.sin(yaw);
  const points=item.terrain!.points.map(p=>{
    const [x,y,z]=p.map((v,i)=>v*item.size[i]);
    return [item.position[0]+x*c+z*s,item.position[1]+y,item.position[2]-x*s+z*c] as V3;
  });
  const out:Row[]=[];
  for(let i=0;i<points.length;i+=2)out.push([points[i],points[i+1]]);
  return out;
}
function bar(parts:Beam[],a:V3,b:V3,h:number,w:number,color:string) {
  parts.push({a,b,h,w,color});
}
function post(parts:Beam[],base:V3,height:number,w:number,color:string) {
  bar(parts,base,lift(base,height),w,w,color);
}
const fence='#225344',alloy='#a3adb0',curb='#c5bfaf';
function bikeBarrier(out:Roadside,path:Row[],branch:Row|undefined,low:boolean) {
  for(const side of [0,1]) {
    let station=0;
    for(let i=1;i<path.length;i++) {
      const a=path[i-1][side], b=path[i][side];
      if(branch && branch.some(p=>dist(a,p)<.05) && branch.some(p=>dist(b,p)<.05))continue;
      const length=dist(a,b), n=Math.ceil(length/(low?6:3));
      if(length<.02)continue;
      bar(out.beams,lift(a,1.27),lift(b,1.27),.08,.075,fence);
      bar(out.beams,lift(a,.065),lift(b,.065),.13,.14,curb);
      if(!low)out.mesh.push({a,b,station});
      for(let k=0;k<n;k++)post(out.beams,mix(a,b,k/n),1.28,.065,fence);
      if(i===path.length-1 || branch?.some(p=>dist(b,p)<.05))post(out.beams,b,1.28,.065,fence);
      station+=length;
    }
  }
}

// Distance from the decision point to the portal. Boards are measured
// along the resident ribbon, not baked into the world at a fixed XYZ.
const approach=new Map([
  ['i5-south-approach',{before:51,exit:1}],
  ['i5-south-e-approach',{before:41,exit:2}],
  ['ramp-i5-sr54-4',{before:39,exit:2}],
]);
function portal(out:Roadside,row:Row,exit:number,narrow:boolean) {
  const [a,b]=row,width=dist(a,b);
  if(width<(narrow?12.4:24))return;
  const on=(f:number)=>mix(a,b,f);
  const left=on(.44/width),right=on(1-.44/width);
  const steel='#819091';
  for(const base of [left,right]){
    post(out.beams,base,8.25,.24,steel);
    post(out.beams,base,.58,.52,curb);
  }
  for(const h of [6,8.18])bar(out.beams,lift(left,h),lift(right,h),.15,.14,alloy);
  const count=Math.ceil(width/1.7);
  for(let k=0;k<count;k++){
    const p=mix(left,right,k/count),q=mix(left,right,(k+1)/count);
    bar(out.fine,lift(p,k%2?6:8.18),lift(q,k%2?8.18:6),.083,.09,alloy);
  }
  const half=narrow?2.82:3.6;
  const board=(t:number,tile:number)=>{
    const corner=(offset:number):V3=>{
      const p=on(t+offset/width);
      return [p[0]-(b[2]-a[2])*.19/width,p[1]+5.85,p[2]+(b[0]-a[0])*.19/width];
    };
    const u=corner(-half),v=corner(half);
    bar(out.beams,lift(u,1.22),lift(v,1.22),2.5,.11,'#495757');
    const front=(p:V3):V3=>[p[0]-(b[2]-a[2])*.067/width,p[1],p[2]+(b[0]-a[0])*.067/width];
    out.boards.push({a:front(u),b:front(v),height:2.44,tile});
  };
  board(narrow ? .27 : .37,narrow?3:0);
  board(narrow ? .73 : .76,exit);
}

const guard=new Map([
  // Unprotected ends are intentional. Keep the splitter and lane-change
  // areas open on both sides of each braid, even with one sector resident.
  ['ramp-i5-sr54-2',[66,8]],['ramp-i5-sr54-4',[30,12]],
  ['ramp-sr54-i5-landing',[42,65]],['ramp-sr54-e-street',[43,41]],
  ['ramp-i5-e-street',[50,45]],['ramp-e-street-signal',[17,25]],
]);
export function southBayRoadside(objects:LayoutObject[],low=false) {
  const out:Roadside={beams:[],fine:[],mesh:[],boards:[]};
  const path=objects.find(o=>cycleDeck(o) && o.id.endsWith('bike-sr54-0'));
  const join=path?rows(path)[0]:undefined;
  for(const o of objects){
    if(cycleDeck(o)){
      bikeBarrier(out,rows(o),o.id.includes('bike-i5-')?join:undefined,low);
      continue;
    }
    const section=southBayPaintSection(o);
    if(!section)continue;
    const span=guard.get(section.roadId),sign=approach.get(section.roadId);
    if(!span && !sign)continue;
    const path=rows(o), stations=deckStations(o,section), terminal=southBayTerminal(section);
    for(let i=1;i<path.length;i++) {
      const a=path[i-1], b=path[i],s=stations[i-1].station,e=stations[i].station;
      if(e-s<.02)continue;
      const at=(t:number):Row=>[mix(a[0],b[0],t),mix(a[1],b[1],t)];
      if(sign){
        const k=terminal-sign.before;
        if(s<k && k<=e)portal(out,at((k-s)/(e-s)),sign.exit,section.lanes.forward===2);
      }
      if(!span)continue;
      const begin=Math.max(s,span[0]),end=Math.min(e,terminal-span[1]);
      if(begin+.01>=end)continue;
      const first=at((begin-s)/(e-s)),last=at((end-s)/(e-s));
      for(const side of [0,1]){
        // Shape this metre-high concrete parapet directly along each deck edge.
        const edge=(r:Row)=>mix(r[side],r[1-side],.20/dist(...r));
        const u=edge(first),v=edge(last);
        bar(out.beams,lift(u,.49),lift(v,.49),1,.34,curb);
        if(!low)bar(out.fine,lift(u,.99),lift(v,.99),.055,.36,'#e1dacb');
      }
    }
  }
  return out;
}
