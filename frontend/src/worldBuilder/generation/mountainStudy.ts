import type {V3} from "../document/layoutDocument.ts";
import {sanDiegoDistricts} from "./sanDiegoDistricts.ts";
import {geo,ground,waterAt} from "./miniSanDiegoGeo.ts";
import {makeDeck} from "./geographicRoadDeck.ts";
import {fitBendJoints} from "./bendJoints.ts";
import {lengthXZ,projectAlong,lerp} from "./railCrossings.ts";
import {regionalRelief} from "./regionalRelief.ts";

// Authoring studies only. The control radii describe fictional roads, not
// surveyed streets. The finer local DEM and the regional frame share metres.
const soledad=sanDiegoDistricts.find(d=>d.id==="sd-mount-soledad")!;
export const mountainSites={
  soledad:{name:"Mount Soledad",...geo(soledad.lon,soledad.lat),rx:158,rz:116,shift:40},
  // WGS84 summit reference https://www.peakbagger.com/peak.aspx?pid=21345
  helix:{name:"Mount Helix",...geo(-116.98328,32.76706),rx:138,rz:154,shift:-54}
};

export function mountainStudy(site:keyof typeof mountainSites,boost=1.18,limit=.12){
  if(!Number.isFinite(boost)||boost<1||boost>1.5||!Number.isFinite(limit)||limit<.05||limit>.16)
    throw Error("Choose relief between 1 and 1.5 and a maximum grade between 5% and 16%");
  const peak=mountainSites[site],prefix="study-"+site;
  const count=88,width=8;
  // Keep the surrounding edge at the measured grade while lifting the ridge.
  const elevation=(x:number,z:number)=>{
    const y=ground(x,z),r=Math.min(1,Math.hypot(x-peak.x,z-peak.z)/205);
    return y+Math.max(0,y-25)*(boost-1)*(1-r*r)**2;
  };
  function candidate(dx:number,dz:number,angle:number){
    const c=Math.cos(angle),s=Math.sin(angle);
    const points=Array.from({length:count},(_,i):V3=>{
      const t=i*2*Math.PI/count;
      const bend=site==="soledad"?.16*Math.sin(3*t):.11*Math.cos(4*t+.8);
      const u=peak.rx*Math.cos(t)*(1+bend),v=peak.rz*Math.sin(t)*(1+bend);
      const x=peak.x+peak.shift+dx+c*u-s*v,z=peak.z+dz+s*u+c*v;
      return [x,elevation(x,z),z];
    });
    if(points.some(([x,,z])=>waterAt(x,z)))return;
    const at=(i:number)=>points[(i%count+count)%count];
    const spans=points.map((p,i)=>lengthXZ(p,at(i+1)));
    // Circular lower envelope. A high saddle yields to a deeper open cut
    // instead of exceeding the grade cap or inventing a long elevated deck.
    for(const direction of [1,-1])for(let j=0;j<count*2;j++){
      const i=direction*j,p=at(i),q=at(i+direction);
      q[1]=Math.min(q[1],p[1]+limit*lengthXZ(p,q));
    }
    // Smooth abrupt changes in pitch, including the lap seam. Averaging
    // neighbour slopes by span preserves the grade bound on unequal chords.
    for(let pass=0;pass<6;pass++){
      const next=points.map((p,i)=>{
        const l=spans[(i+count-1)%count],r=spans[i];
        return .5*(p[1]+(at(i-1)[1]*r+at(i+1)[1]*l)/(l+r));
      });
      points.forEach((p,i)=>{p[1]=next[i];});
    }
    const grades=points.map((p,i)=>Math.abs(p[1]-at(i+1)[1])/spans[i]);
    const heights=points.map(p=>p[1]);
    const depth=points.map(([x,y,z])=>elevation(x,z)-y);
    const maxCenterCut=Math.max(...depth),maxCenterFill=Math.max(0,-Math.min(...depth));
    const verticalRange=Math.max(...heights)-Math.min(...heights);
    // Prefer shallow excavations and low embankments, while keeping a hill climb.
    const meanDepth=depth.reduce((sum,h)=>sum+Math.abs(h),0)/count;
    const cost=maxCenterCut+maxCenterFill+meanDepth+Math.max(0,25-verticalRange);
    return {points,at,dx,dz,angle,cost,maxCenterCut,maxCenterFill,verticalRange,
      maxGrade:Math.max(...grades),distance:spans.reduce((a,b)=>a+b,0)};
  }
  // Rotate and translate each proposal on a deterministic grid around the summit.
  // Grade the cheap centreline first and only tessellate the winning terrain.
  let best:ReturnType<typeof candidate>,candidates=0;
  for(let r=0;r<12;r++)
    for(let dx=-48;dx<=48;dx+=12)for(let dz=-48;dz<=48;dz+=12){
      const route=candidate(dx,dz,r*Math.PI/6);
      if(!route)continue;
      candidates++;
      if(!best||route.cost<best.cost)best=route;
    }
  if(!best)throw Error("No dry alignment around "+peak.name);
  const {points,at,dx,dz,angle,maxCenterCut,maxCenterFill,verticalRange,maxGrade,distance}=best;
  const roads=points.map((p,i)=>makeDeck(prefix+"-road-"+i,p,at(i+1),width));
  const path=[...points,points[0]];
  fitBendJoints(roads,path,[points[count-1],points[1]]);
  // Blend the shoulders into the hillside. The final conservative carve
  // handles both triangles of any cell under the physical driving surface.
  function shoulder(x:number,z:number){
    const h=elevation(x,z);
    let nearest=25,level=h;
    for(let i=0;i<count;i++){
      const a=at(i),b=at(i+1);
      const p=lerp(a,b,Math.min(1,Math.max(0,projectAlong(a,b,x,z))));
      const d=Math.hypot(x-p[0],z-p[2]);
      if(d<nearest){nearest=d;level=p[1]-.24;}
    }
    const f=Math.max(0,(nearest-7)/18);
    return level+(h-level)*f*f*(3-2*f);
  }
  const {land,waters}=regionalRelief({prefix,xCuts:[],zCuts:[],openings:[],
    bounds:{x0:peak.x+peak.shift+dx-233,x1:peak.x+peak.shift+dx+233,z0:peak.z+dz-233,z1:peak.z+dz+233},
    spacing:{x:5,z:5,water:25},elevation:shoulder,water:waterAt,
    roads:[{points:path,width:roads[0].size[roads[0].parts[0].rise?2:0],elevated:false}]});
  return {path,roads,land,waters,stats:{name:peak.name,candidates,dx,dz,rotation:angle*180/Math.PI,
    distance,verticalRange,maxGrade,maxCenterCut,maxCenterFill}};
}
