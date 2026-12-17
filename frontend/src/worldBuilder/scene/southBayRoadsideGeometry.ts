import type { LayoutObject,V3 } from '../document/layoutDocument.ts';
import { southBayPaintSection,southBayTerminal,type SouthBayPaintSection } from '../roads/southBayStreet.ts';
import { cycleDeck,deckStations } from './southBayStation.ts';
import {southBayExitGuides,type GuidePlacement} from './southBayExitGuides.ts';

type Row=[V3,V3];
type Beam={a:V3; b:V3; h:number; w:number; color:string};
type Panel={a:V3; b:V3; height:number; tile:number; edge:string; station:number};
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

// All stations belong to the surveyed, directed ribbon. No guessed
// world coordinates or second overlay of the old Sweetwater boards.
const signStations=new Map<string,GuidePlacement[]>();
for(const p of southBayExitGuides.placements){
  if(!signStations.has(p.edge))signStations.set(p.edge,[]);
  signStations.get(p.edge)!.push(p);
}
// Project the exact installed navigation guide onto the physical ribbon.
// Preserve the lane locations when the outside shoulder widens.
function laneFractions(item:LayoutObject,section:SouthBayPaintSection,i:number){
  const a=item.terrain!.points[i*2],b=item.terrain!.points[i*2+1];
  const dx=(b[0]-a[0])*section.sourceSize[0],dz=(b[2]-a[2])*section.sourceSize[2];
  const length=Math.hypot(dx,dz),offset=section.offsets[i];
  const guide=(dx*offset[0]*section.sourceSize[0]+dz*offset[2]*section.sourceSize[2])/length;
  return section.centers.map(center=>.5+(guide+center)/length);
}
function face(out:Roadside,row:Row,lo:number,hi:number,bottom:number,height:number,tile:number,placement:GuidePlacement) {
  const [a,b]=row,width=dist(a,b);
  const corner=(offset:number,depth:number):V3=>{
    const p=mix(a,b,offset/width);
    return [p[0]-(b[2]-a[2])*depth/width,p[1]+bottom,p[2]+(b[0]-a[0])*depth/width];
  };
  const u=corner(lo,.19),v=corner(hi,.19);
  bar(out.beams,lift(u,height/2),lift(v,height/2),height+.06,.11,'#495757');
  out.boards.push({a:corner(lo,.257),b:corner(hi,.257),height,tile,edge:placement.edge,station:placement.station});
}
function portal(out:Roadside,row:Row,fractions:number[],placement:GuidePlacement) {
  const [a,b]=row,width=dist(a,b);
  if(width<6||fractions.some(f=>!Number.isFinite(f)||f<0||f>1))return;
  const on=(f:number)=>mix(a,b,f),left=on(.44/width),right=on(1-.44/width),steel='#819091';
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
  for(const f of placement.faces){
    const centers=f.displayLanes.map(i=>fractions[i]*width);
    const lo=Math.max(.48,Math.min(...centers)-1.70),hi=Math.min(width-.48,Math.max(...centers)+1.70);
    if(hi-lo>2)face(out,row,lo,hi,5.85,2.44,f.tile,placement);
  }
}
function shoulderGuide(out:Roadside,row:Row,placement:GuidePlacement) {
  const width=dist(...row),f=placement.faces[0];
  // On the inside shoulder of the receiving branch, near the gore. The
  // marker is small and secured to the pavement edge rather than mounted
  // over an unrelated lane or assigned to the preceding mainline.
  const left=placement.side==='left',base=mix(...row,left?.15/width:1-.15/width);
  const decision=placement.stage==='decision',height=decision?1.5:1.30,bottom=decision?2.0:1.40;
  post(out.beams,base,bottom+height+.05,.13,alloy);
  face(out,row,left?(decision?-1.25:-.60):width-.95,left?.95:width+(decision?1.25:.60),bottom,height,f.tile,placement);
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
    const span=guard.get(section.roadId),sign=signStations.get(section.roadId);
    if(!span && !sign)continue;
    const path=rows(o), stations=deckStations(o,section), terminal=southBayTerminal(section);
    for(let i=1;i<path.length;i++) {
      const a=path[i-1], b=path[i],s=stations[i-1].station,e=stations[i].station;
      if(e-s<.02)continue;
      const at=(t:number):Row=>[mix(a[0],b[0],t),mix(a[1],b[1],t)];
      for(const p of sign??[]){
        const k=p.station;
        if(s<k && k<=e){
          const t=(k-s)/(e-s),row=at(t);
          if(p.side)shoulderGuide(out,row,p);
          else{
            const before=laneFractions(o,section,i-1),after=laneFractions(o,section,i);
            portal(out,row,before.map((v,j)=>v+(after[j]-v)*t),p);
          }
        }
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
