import { colliderBox } from "../generation/excavation.ts";
import traces from "./loganGuides.json" with { type: "json" };
import { emptyLayout, parseLayout, type LayoutGroup, type LayoutObject, type V3 } from "../document/layoutDocument.ts";
import { terrainPatch, terrainIndices } from "../document/terrainGrid.ts";
import { generateBayRoad } from "./bayRoadPieces.ts";
import { compileBayRoads, type BaySection } from "./baySector.ts";
import { bayLaneProfiles } from "./bayLaneProfiles.ts";
import { coastHeight } from "../../world/regionalRelief.ts";

type Trace = typeof traces[number];
export const streetSources: readonly Trace[] = traces;
export type StreetRecipe = {
  fourLanes: string[];
  lights: boolean;
  stops: boolean;
  crest: number;
  spawn: "district" | "bridge";
};
export const streetDefaults: StreetRecipe = {
  fourLanes: ["Cesar E Chavez Pkwy", "Main St", "National Ave"],
  lights: true, stops: true, crest: 68, spawn: "district",
};
const source = "2025 Census TIGER/Line 06073 EDGES";
const step = (a: number[], b: number[]) => Math.hypot(a[0]-b[0],a[1]-b[1]);
const sub = (p:V3,q:V3,t:number): V3 => [p[0]+t*(q[0]-p[0]),p[1]+t*(q[1]-p[1]),p[2]+t*(q[2]-p[2])];
const dist = (p:V3,q:V3) => Math.hypot(p[0]-q[0],p[2]-q[2]);

// Fit one shallow plane to the land survey so all intersecting ribbons and
// the verge agree exactly. No samples from the high deck or the seabed.
function districtLand(points: number[][]) {
  const c = .773, s = Math.sqrt(1-c*c);
  const across = ([x,z]:number[]) => x*c+z*s;
  const inland = ([x,z]:number[]) => x*s-z*c;
  const from = (u:number,v:number) => [c*u+s*v,s*u-c*v];
  const us=points.map(across), vs=points.map(inland);
  const u0=Math.min(...us)-38, u1=Math.max(...us)+38;
  const v0=Math.min(...vs)-38, v1=Math.max(...vs)+38;
  const sample=(v:number) => {
    const ys = Array.from({length:11},(_,i)=>{
      const [x,z]=from(u0+(u1-u0)*(i+1)/12,v);
      return coastHeight(x,z);
    }).sort((a,b)=>a-b);
    return Math.max(2,ys[5]);
  };
  const base=sample(v0), slope=Math.max(0,Math.min(.035,(sample(v1)-base)/(v1-v0)));
  const y = (x:number,z:number) => base+slope*(inland([x,z])-v0);
  const ground = {positions:[] as number[], indices:[] as number[]};
  const pieces:LayoutObject[]=[];
  const corner=(u:number,v:number):V3=>{
    const [x,z]=from(u,v);
    return [x,y(x,z)-.025,z];
  };
  const nx=Math.ceil((u1-u0)/310), nz=Math.ceil((v1-v0)/310);
  for(let i=0;i<nx;i++) for(let j=0;j<nz;j++) {
    const u=(k:number)=>u0+(i+k)*(u1-u0)/nx, v=(k:number)=>v0+(j+k)*(v1-v0)/nz;
    const rows=[[corner(u(0),v(0)),corner(u(0),v(1))],[corner(u(1),v(0)),corner(u(1),v(1))]];
    const item=terrainPatch("lg-ground-"+i+"-"+j,"Graded verge",rows,"#8b9163","terrain-grid","dirt");
    const first=ground.positions.length/3;
    ground.positions.push(...rows.flat(2));
    ground.indices.push(...terrainIndices(item.terrain!).map(k=>k+first));
    pieces.push(item);
  }
  return {ground,pieces,y,slope};
}

function roadGuide(trace:Trace, crest:number, fit={peakFraction:.56,round:155,island:11,mainland:22}) {
  const xy=trace.points, stations=[0];
  for(let i=1;i<xy.length;i++) stations.push(stations[i-1]+step(xy[i],xy[i-1]));
  const length=stations.at(-1)!;
  if (!trace.deck) return {guide:xy.map(([x,z]):V3=>[x,0,z]),stations,length};
  // Resample the paired bridge by distance. A rounded parabolic crest
  // joins two uniform inclines without a slope discontinuity.
  const peak=length*fit.peakFraction, round=fit.round;
  const height=(d:number,run:number,end:number) =>
    crest-(crest-end)/(run-round/2)*(d<round?d*d/(2*round):d-round/2);
  const count=Math.ceil(length/10), guide:V3[]=[];
  let k=1;
  for(let i=0;i<=count;i++){
    const at=length*(i/count);
    while(k<xy.length-1 && stations[k]<at) k++;
    const a=xy[k-1], b=xy[k], t=(at-stations[k-1])/(stations[k]-stations[k-1]);
    const y=at<peak ? height(peak-at,peak,fit.island) : height(at-peak,length-peak,fit.mainland);
    guide.push([a[0]+t*(b[0]-a[0]),y,a[1]+t*(b[1]-a[1])]);
  }
  return {guide,stations,length};
}

// Fitted game-grade estimate for the westbound carriageway only. A longer
// vertical curve and later westbound crest match the installed high channel.
// Keep existing paired-deck recipes and their editable crest unchanged.
export function islandBoundDeck(points:number[][]) {
  return roadGuide({name:"Coronado Bridge", deck:true, points:points.slice().reverse()},72.9,
    {peakFraction:.538,round:320,island:14.2,mainland:23.6}).guide.reverse();
}

// A long shared strip must keep the exact edge normals across all editor
// chunks. Split the final mesh, never regenerate the bend at a cut.
function chunks(item:LayoutObject):LayoutObject[] {
  if(!item.terrain || Math.max(...item.size)<=512) return [item];
  const rows:V3[][]=[];
  const world=item.terrain.points.map(p=>p.map((v,j)=>v*item.size[j]+item.position[j]) as V3);
  for(let i=0;i<world.length;i+=2) rows.push([world[i],world[i+1]]);
  const out:LayoutObject[]=[];
  for(let a=0;a<rows.length-1;) {
    let b=a+1;
    while(b+1<rows.length && dist(rows[a][0],rows[b+1][0])<380) b++;
    const next=terrainPatch(item.id+"-part-"+out.length,item.name,rows.slice(a,b+1),item.color,"terrain-grid",item.terrain.surface);
    next.solid=item.solid;
    if(item.terrain.traffic) next.terrain!.traffic=item.terrain.traffic;
    out.push(next);
    a=b;
  }
  return out;
}

// One-way lanes only join at explicit row boundaries in the game's GPS.
// Split the ACTUAL directed ribbons at their intersections, preserving the
// surface diagonal and keeping every grade-separated span independent.
function splitAtJunctions(roads:Parameters<typeof compileBayRoads>[0], sockets: number[][]) {
  const lanes=roads.flatMap(({section,built})=>section.structure!=="road"?[]:built.lanes.map(lane=>({
    section, lane, item:built.objects.find(item=>item.id===lane.id)!,
    cuts:lane.points.slice(1).map(()=>[] as number[]),
  })));
  const matched=new Set<number>();
  for(const [i,a] of lanes.entries())for(const b of lanes.slice(i+1)){
    if(a.section===b.section)continue;
    for(let j=0;j<a.cuts.length;j++) for(let k=0;k<b.cuts.length;k++){
      const p=a.lane.points[j],q=b.lane.points[k];
      const u=a.lane.points[j+1],v=b.lane.points[k+1];
      const ax=u[0]-p[0],az=u[2]-p[2],bx=v[0]-q[0],bz=v[2]-q[2];
      const det=ax*bz-bx*az;
      if(Math.abs(det)<.00001)continue;
      const x=q[0]-p[0],z=q[2]-p[2];
      const t=(x*bz-z*bx)/det, s=(x*az-z*ax)/det;
      if(t<0||t>1||s<0||s>1)continue;
      const here=sub(p,u,t),there=sub(q,v,s);
      const at=sockets.findIndex(([cx,cz])=>Math.hypot(here[0]-cx,here[2]-cz)<12);
      if(at<0 || Math.abs(here[1]-there[1])>.025)continue;
      matched.add(at);
      a.cuts[j].push(t);
      b.cuts[k].push(s);
    }
  }
  if(matched.size!==sockets.length) throw Error("Review the unconnected at-grade turns.");
  for(const {lane,item,cuts} of lanes) {
    const t=item.terrain!;
    const rows:V3[]=[], points:V3[]=[];
    for(let j=0;j<cuts.length;j++) {
      const length=dist(lane.points[j],lane.points[j+1]);
      let last=0;
      for(const f of new Set([0,...cuts[j].sort((a,b)=>a-b)])) {
        if(f>0 && ((f-last)*length<.04 || (1-f)*length<.04))continue;
        for(const k of [2*j,2*j+1])rows.push(sub(t.points[k],t.points[k+2],f));
        points.push(sub(lane.points[j],lane.points[j+1],f));
        last=f;
      }
    }
    t.points=[...rows,...t.points.slice(-2)];
    lane.points=[...points,lane.points.at(-1)!];
  }
}

// Keep the physical road and GPS mesh independent of the support objects.
// Test the whole distance to each cross street, including between its knots.
function bridgeSupports(section:BaySection, roads:BaySection[]) {
  const result:LayoutObject[]=[];
  const guide=section.guide;
  const blocked=(p:V3)=>roads.some(road=>road.structure==="road" && road.guide.slice(1).some((q,j)=>{
    const a=road.guide[j],dx=q[0]-a[0],dz=q[2]-a[2];
    const t=((p[0]-a[0])*dx+(p[2]-a[2])*dz)/(dx*dx+dz*dz);
    return dist(p,sub(a,q,Math.max(0,Math.min(1,t))))<16;
  }));
  for(let i=0;i<guide.length;i++) {
    if(i%9 && i!==guide.length-1)continue;
    const p=guide[i], [x,y,z]=p;
    if(blocked(p))continue;
    const a=guide[Math.max(0,i-1)],b=guide[Math.min(i+1,guide.length-1)];
    const yaw=Math.atan2(b[0]-a[0],b[2]-a[2])*180/Math.PI;
    const base=Math.min(-1,coastHeight(x,z)-1);
    result.push(colliderBox(section.id+"-pier-"+i,"bridge-pier",[x,base,z],[4,y-base-1.2,3.8],"#879399",yaw),
      colliderBox(section.id+"-cap-"+i,"bridge-cap",[x,y-1.2,z],[17,1.1,3.8],"#647985",yaw));
  }
  return result;
}

export function buildRegisteredStreets(recipe:StreetRecipe=streetDefaults) {
  if(!Array.isArray(recipe.fourLanes) || recipe.fourLanes.some(name=>!traces.some(t=>!t.deck && t.name===name)) ||
    typeof recipe.stops!=="boolean" || typeof recipe.lights!=="boolean" || !["district","bridge"].includes(recipe.spawn)) {
    throw Error("Choose street names and a starting point from the registered district.");
  }
  if(!Number.isFinite(recipe.crest)||recipe.crest<58||recipe.crest>74) throw Error("Choose a crest between 58 and 74 m.");
  const local=traces.filter(t=>!t.deck);
  const land=districtLand(local.flatMap(t=>t.points));
  const owners=new Map<string,Set<string>>();
  for(const line of local) for(const p of line.points){
    const key=p.join(",");
    if(!owners.has(key)) owners.set(key,new Set());
    owners.get(key)!.add(line.name);
  }
  const sockets=Array.from(owners).filter(([,names])=>names.size>1).map(([k])=>k.split(",").map(Number));
  const junctions=sockets.length;
  const parts:LayoutObject[]=[...land.pieces], groups:LayoutGroup[]=[];
  const starts:NonNullable<ReturnType<typeof emptyLayout>["spawns"]>=[];
  const audit:{name:string;profile:string;metres:number;lanes:number;grade:number;crossings:number}[]=[];
  const roads=traces.map((trace,index)=>{
    const {name,deck}=trace;
    const id="lg-r"+index;
    const profile=deck?"coronado":recipe.fourLanes.includes(name)?"avenue":"localStreet";
    const {guide,stations,length}=roadGuide(trace,recipe.crest);
    const knots=deck?[]:trace.points.flatMap((p,i)=>(owners.get(p.join(","))!.size>1?[i]:[]));
    const section:BaySection={id,profile,source:source+" / "+name,structure:deck?"span":"road",guide};
    // A trace ending at a junction ends at its centre. Complete the
    // crossing apron so the far lane can be reached in either direction.
    if(!deck) {
      const extend=(a:V3,b:V3)=>sub(a,b,-8/dist(a,b));
      section.guide=[...(knots.includes(0)?[extend(guide[0],guide[1])]:[]),...guide,
        ...(knots.includes(guide.length-1)?[extend(guide.at(-1)!,guide.at(-2)!)]:[])];
    }
    const built=generateBayRoad(section);
    if(!deck) {
      // Keep the through surface and lane graph continuous. Intersections
      // clear the full width of the crossing street including its shoulders.
      built.objects=built.objects.filter(o=>o.solid);
      const boundaries=Array.from(new Set([0,...knots,guide.length-1]));
      const controls=profile==="localStreet" ? {lamp:recipe.lights,stop:recipe.stops} : undefined;
      for(let j=1;j<boundaries.length;j++){
        const a=boundaries[j-1], b=boundaries[j], left=knots.includes(a), right=knots.includes(b);
        const low=stations[a]+(left?9.5:0), high=stations[b]-(right?9.5:0);
        if(high-low<12) continue;
        const sample=(at:number)=>{
          let i=a+1;
          while(i<b && stations[i]<at)i++;
          return sub(guide[i-1],guide[i],(at-stations[i-1])/(stations[i]-stations[i-1]));
        };
        const span=[sample(low),...guide.slice(a+1,b).filter((_,i)=>stations[a+i+1]>low+.1 && stations[a+i+1]<high-.1),sample(high)];
        const paint=generateBayRoad({id:id+"-s"+j,profile,guide:span,startStation:low,
          ...(controls?{controls:{...(left?{start:controls}:{}),...(right?{end:controls}:{})}}:{})});
        built.objects.push(...paint.objects.filter(o=>!o.terrain||!o.solid));
      }
      // Apply the same cross slope to the edges, tyres, lamps and lines.
      for(const p of built.lanes.flatMap(l=>l.points)) p[1]=land.y(p[0],p[2]);
      for(const o of built.objects){
        if(!o.terrain){o.position[1]+=land.y(o.position[0],o.position[2]);continue;}
        const points=o.terrain.points.map(p=>p.map((v,j)=>v*o.size[j]+o.position[j]) as V3);
        for(const p of points)p[1]+=land.y(p[0],p[2]);
        const rows:V3[][]=[];
        for(let i=0;i<points.length;i+=2)rows.push([points[i],points[i+1]]);
        const fit=terrainPatch(o.id,o.name,rows,o.color,"terrain-grid",o.terrain.surface);
        if(o.terrain.traffic)fit.terrain!.traffic=o.terrain.traffic;
        o.position=fit.position; o.size=fit.size; o.terrain=fit.terrain;
      }
      for(const p of section.guide) p[1]=land.y(p[0],p[2]);
    }
    const grade=Math.max(...guide.slice(1).map((p,i)=>Math.abs(p[1]-guide[i][1])/dist(p,guide[i])));
    if(grade>.06)throw Error(name+" exceeds the 6% draft grade limit.");

    const spec=bayLaneProfiles[profile];
    if(built.lanes.length!==spec.forward+spec.backward)throw Error(name+" has missing lanes.");
    audit.push({name,profile,metres:Math.round(length),lanes:built.lanes.length,grade,crossings:knots.length});
    if(recipe.spawn==="bridge"?deck:index===0) {
      for(const [i,lane] of [built.lanes[spec.backward],built.lanes[0]].entries()) {
        let d=deck?160:55;
        for(let j=1;j<lane.points.length;j++){
          const a=lane.points[j-1],b=lane.points[j],len=dist(a,b);
          if(d>len){d-=len;continue;}
          starts.push({id:i?"spawn-blue-1":"spawn-red-1",team:i?"blue":"red",position:sub(a,b,d/len),
            yaw:Math.atan2(b[0]-a[0],b[2]-a[2])*180/Math.PI});
          break;
        }
      }
    }
    return {section,built};
  });
  splitAtJunctions(roads,sockets);
  for(const [i,{section,built}] of roads.entries()) {
    const items=built.objects.flatMap(chunks);
    if(section.structure==="span")items.push(...bridgeSupports(section,roads.map(r=>r.section)));
    const name=traces[i].name;
    for(const o of items){
      if(o.solid) o.name=name+" · "+o.name;
      // Cut serialization overhead below the transport limit without
      // moving tyre surfaces by more than a tenth of a millimetre.
      for(const values of [o.position,o.size])for(let k=0;k<3;k++)values[k]=+values[k].toFixed(4);
    }
    parts.push(...items);
    groups.push({id:section.id,name,kind:"district",parentId:null,objectIds:items.map(o=>o.id)});
  }
  const sector=compileBayRoads(roads,land.ground);
  const layout=parseLayout({...emptyLayout("binational_practice"),title:"Barrio Logan and Coronado Bridge",ground:false,
    repeat:false,objects:parts,spawns:starts,groups});
  return {layout,sector,audit,junctions,landGrade:land.slope,sections:roads.map(r=>r.section)};
}
