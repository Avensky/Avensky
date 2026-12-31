import { landscapeDecoration } from "./landscapePlacement.ts";
import { buildDrivingMap, type DrivingMap, type LanePoint } from "../../navigation/lanes/drivingLanes.ts";
import { laneObstacles } from "../../navigation/lanes/laneObstacles.ts";
import { parseLayout, type LayoutObject, type V3, type WorldLayout } from "../document/layoutDocument.ts";
import { scopeObjects } from "../document/layoutScopes.ts";
import { terrainIndices, terrainPatch } from "../document/terrainGrid.ts";
import { canCut, carvePass, mountainPass, type MountainPass } from "./mountainLink.ts";
import { colliderBox } from "./excavation.ts";
import { guardrailRun, railDamage } from "./harborPieces.ts";
import { landscapeRoad } from "./lakeAster.ts";
import { isWaterRegion, waterSurfaceAt } from "./waterRegions.ts";
import { bend, crossesRoad, distance, faces, railEdge, waterCheck, type Approach } from "./linkCurves.ts";

const xyz=({x,y,z}:LanePoint):V3=>[x,y,z];
const roadIds=(doc:WorldLayout,id:string)=>new Set(scopeObjects(doc,id,{recursive:true}).map(o=>o.id));

const smooth=(t:number)=>t*t*(3-2*t);
const clamp=(x:number)=>Math.max(0,Math.min(1,x));

// Require a real directed path over all new slabs, including both turns.
// A nearby elevated lane or a disconnected second half cannot satisfy this.
export function traversable({lanes}:DrivingMap,from:Set<string>,roads:string[],to:Set<string>) {
  let frontier=lanes.filter(l=>from.has(l.road));
  for(const road of roads) {
    frontier=frontier.flatMap(l=>l.next.map(i=>lanes[i]).filter(n=>n.road===road));
    if (!frontier.length) return false;
  }
  return frontier.some(l=>l.next.some(i=>to.has(lanes[i].road)));
}

function nodes(graph:DrivingMap,ids:Set<string>) {
  const neighbors=new Map<number,Set<number>>();
  for (const l of graph.lanes) if (ids.has(l.road) && l.mode==="road") {
    const other=neighbors.get(l.from)??new Set<number>();
    other.add(l.to);
    neighbors.set(l.from,other);
  }
  return [...neighbors].map(([index,exits])=>({point:xyz(graph.junctions[index]),exits:[...exits].map(i=>xyz(graph.junctions[i]))}));
}
function alignment(a:V3,b:V3) {
  const length=distance(a,b), steps=Math.max(4,Math.ceil(length/14));
  // Keep the first junction level across the full width of the existing avenue.
  const flat=Math.min(.34,Math.max(16,length*.28)/length);
  return Array.from({length:steps+1},(_,i):V3=>{
    const t=i/steps, k=smooth(clamp((t-flat)/(1-flat-.08)));
    return [a[0]+t*(b[0]-a[0]),a[1]+k*(b[1]-a[1]),a[2]+t*(b[2]-a[2])];
  });
}

function bridge(path:V3[],id:string,water:LayoutObject[],compact:boolean,pass:MountainPass|null) {
  const roads=landscapeRoad(path,id,()=>"District link");
  const extras:LayoutObject[]=[];
  const channels=water.filter(o=>o.piece==="excavated-water" || o.id.includes("vale-water-"));
  for (let i=1;i<path.length;i++) {
    const start=path[i-1],end=path[i],rise=end[1]-start[1],span=distance(start,end);
    if(Math.abs(rise)>.1*span) throw Error("Approach grade exceeds 10%.");
    if(pass?.tunnel && i-1>=pass.first && i-1<=pass.last) {
      roads[i-1].id=id+"-bore-"+(i-1)+"-floor";
      continue;
    }
    const level=waterSurfaceAt(water,end[0],end[2]);
    if (level!==null && end[1]-level<2) throw Error("The deck is too close to the water.");
    if (level!==null && i%4===0 && i<path.length-2 && waterSurfaceAt(channels,end[0],end[2])===null)
      extras.push(colliderBox(id+"-pier-"+i,"bridge-pier",[end[0],level-8,end[2]],[2.6,end[1]-level+7.5,2.6],"#858580"));
    // Leave the two junction mouths clear for turning and crossing traffic.
    if (i===1 || i===path.length-1) continue;
    for (const side of [-1,1]) {
      const [x,,z]=railEdge(path,i-1,side),[u,,v]=railEdge(path,i,side),key=id+"-rail-"+i+"-"+side;
      if (!compact) extras.push(...guardrailRun(key,x,z,u,v,(start[1]+end[1])/2,rise));
      else {
        const yaw=-Math.atan2(v-z,u-x)*180/Math.PI;
        const rail=colliderBox(key,"highway-guardrail",[(x+u)/2,(start[1]+end[1])/2,(z+v)/2],
          [Math.hypot(u-x,v-z),1.05,.4],"#9da9aa",yaw);
        rail.name="Link guardrail";
        rail.destruction={...railDamage};
        rail.parts[0]={shape:"box",size:[1,1,1],position:[0,.5,0],rise:rise/1.05};
        extras.push(rail);
      }
    }
  }
  return {roads,extras};
}

// Only reshape the incoming lake's outer hill strips. Lower every vertex of
// triangles touching the corridor so the rendered cut and collision agree.
function cutHills(objects:LayoutObject[],path:V3[],incoming:Set<string>) {
  const spans=path.slice(1).map((b,i)=>{
    const a=path[i],len=distance(a,b),dx=(b[0]-a[0])/len,dz=(b[2]-a[2])/len;
    const along=([x,,z]:V3)=>(x-a[0])*dx+(z-a[2])*dz;
    const across=([x,,z]:V3)=>(x-a[0])*dz-(z-a[2])*dx;
    const height=(p:V3)=>a[1]+clamp(along(p)/len)*(b[1]-a[1])-.45;
    return {along,across,len,height};
  });
  const removed=new Set<string>();
  const result=objects.map(o=>{
    if (!incoming.has(o.id)) return o;
    if (landscapeDecoration(o)) {
      if (spans.some(({along,across,len})=>along(o.position)>-12 && along(o.position)<len+12 && Math.abs(across(o.position))<12)) removed.add(o.id);
      return o;
    }
    if (!o.terrain || !o.id.includes("-aster-hills-")) return o;
    const {columns,points}=o.terrain;
    const world=points.map(p=>p.map((v,i)=>o.position[i]+v*o.size[i]) as V3);
    const indices=terrainIndices(o.terrain),cut=new Map<number,number>();
    for(let i=0;i<indices.length;i+=3) {
      const ids=indices.slice(i,i+3), triangle=ids.map(j=>world[j]);
      for(const {along,across,len,height} of spans) {
        if (triangle.every(p=>along(p)<-1) || triangle.every(p=>along(p)>len+1) ||
            triangle.every(p=>across(p)>7) || triangle.every(p=>across(p)<-7)) continue;
        for(const j of ids) cut.set(j,Math.min(cut.get(j)??world[j][1],height(world[j])));
      }
    }
    if (!cut.size) return o;
    for(const [j,y] of cut) world[j][1]=y;
    const rows=Array.from({length:world.length/columns},(_,i)=>world.slice(i*columns,(i+1)*columns));
    return terrainPatch(o.id,o.name,rows,o.color,"terrain-grid",o.terrain?.surface);
  });
  return {objects:result.filter(o=>!removed.has(o.id)),removed};
}

export function linkDistricts(base:WorldLayout,from:string,to:string,incoming=false) {
  if (from===to || ![from,to].every(id=>base.groups?.some(g=>g.id===id && g.kind==="district")))
    throw Error("Choose two different districts.");
  const left=roadIds(base,from),right=roadIds(base,to);
  const graph=buildDrivingMap(base.objects);
  if (traversable(graph,left,[],right) || traversable(graph,right,[],left))
    throw Error("These districts already share a road.");
  const starts=nodes(graph,left),ends=nodes(graph,right);
  if (!starts.length || !ends.length) throw Error("Both districts need a driveable road first.");
  const groupIds=new Set([...(base.groups??[]),...base.objects].map(o=>o.id));
  let n=1;
  while([...groupIds].some(id=>id==="link-"+n || id.startsWith("link-"+n+"-"))) n++;
  const id="link-"+n;
  const blocked=laneObstacles(base.objects,new Set(),4.5,4.5);
  const hills=base.objects.filter(canCut);
  const fixed=hills.length ? laneObstacles(base.objects.filter(o=>!canCut(o)),new Set(),6.8,8) : blocked;
  const water=base.objects.filter(isWaterRegion);
  const wet=waterCheck(water);
  // Harbor also has a sea plane beneath its dry land. The ordinary deck
  // clearance check still applies to it, even on a mountain approach.
  const wetCut=waterCheck(water.filter(o=>o.piece!=="coastal-water-visual" || !o.id.startsWith("sea-")));
  const candidates:{s:Approach;e:Approach;length:number;direct:boolean}[]=[];
  for(const s of starts) for(const e of ends) {
    const a=s.point,b=e.point,length=distance(a,b);
    if (length<28 || length>1600 || Math.abs(a[1]-b[1])>.04*length) continue;
    const direct=faces(s,b) && faces(e,a);
    if(direct || length>=80) candidates.push({s,e,length,direct});
  }
  candidates.sort((a,b)=>a.length-b.length);
  const hard=base.objects.filter(o=>{
    if (incoming && right.has(o.id) && (o.id.includes("-aster-hills-") || o.piece.startsWith("scenic-"))) return false;
    return o.terrain || o.model || o.vehicle || o.piece.startsWith("kit-") || o.piece.startsWith("scenic-");
  });
  const obstacles=hard.map(o=>({o,r:Math.hypot(o.size[0],o.size[2])/2+6}));
  const junctions=graph.junctions.map(xyz);
  const segments=graph.lanes.map(({from,to}):[V3,V3]=>[junctions[from],junctions[to]]);
  const choices:{pass:MountainPass|null;path:V3[];length:number;crossing:number;cost:number;curved:boolean}[]=[];
  const point=([x,y,z]:V3)=>({x,y,z});
  function consider(path:V3[]|null,curved:boolean) {
    if(!path) return;
    let length=0,crossing=0,needsCut=false;
    const a=path[0],b=path.at(-1)!;
    for(let i=1;i<path.length;i++) {
      const p=path[i-1],q=path[i],span=distance(p,q);
      if(Math.abs(p[1]-q[1])>.1*span) return;
      if(blocked(point(p),point(q),"")) {
        if(curved || !hills.length || fixed(point(p),point(q),"")) return;
        needsCut=true;
      }
      length+=span;
      crossing+=wet(p,q);
      if(!Number.isFinite(crossing)) return;
      const near=([x,,z]:V3,r:number)=>{
        if(x<Math.min(p[0],q[0])-r || x>Math.max(p[0],q[0])+r ||
           z<Math.min(p[2],q[2])-r || z>Math.max(p[2],q[2])+r) return false;
        const t=clamp(((x-p[0])*(q[0]-p[0])+(z-p[2])*(q[2]-p[2]))/(span*span));
        return Math.hypot(x-p[0]-t*(q[0]-p[0]),z-p[2]-t*(q[2]-p[2]))<r;
      };
      if(base.spawns?.some(o=>near(o.position,7))) return;
      if(junctions.some(j=>near(j,6) && distance(a,j)>12 && distance(b,j)>12)) return;
      for(const {o,r} of obstacles) {
        if(!near(o.position,r)) continue;
        if(o.terrain && !o.yaw && o.id.includes("vale-sector-")) {
          // Stay outside the bank grid until the road end. A bounding circle
          // would also block a curve sweeping around the end of a long bank.
          const lo=o.position[2]-o.size[2]/2,hi=o.position[2]+o.size[2]/2;
          const gap=(left.has(o.id)||right.has(o.id))?0:6;
          if(Math.max(p[2],q[2])<=lo-gap+.01 || Math.min(p[2],q[2])>=hi+gap-.01) continue;
        }
        return;
      }
    }
    if(crossesRoad(path,segments)) return;
    const pass=needsCut?mountainPass(path,hills):null;
    if(needsCut && (!pass || pass.points.slice(1).some((q,i)=>
      fixed(point(pass.points[i]),point(q),"") || wetCut(pass.points[i],q)>0))) return;
    choices.push({path,length,crossing,curved,pass,cost:length+crossing*1.5+(curved?5:0)+(pass?.cost??0)});
  }
  for(const {s,e} of candidates.filter(c=>c.direct).slice(0,120)) consider(alignment(s.point,e.point),false);
  // Preserve endpoint diversity so a long densely sampled river cannot crowd
  // both open ends out of the search. Try both banks before giving up.
  const short=candidates.filter(c=>c.s.exits.length===1 || c.e.exits.length===1).slice(0,64);
  const pool=new Set([...short,...candidates.filter(c=>c.direct).slice(0,24),...candidates.slice(0,48)]);
  const cells=new Set<string>();
  const cell=([x,,z]:V3)=>Math.round(x/80)+","+Math.round(z/80);
  for(const c of candidates) {
    const key=cell(c.s.point)+"/"+cell(c.e.point);
    if(cells.has(key)) continue;
    cells.add(key);
    pool.add(c);
    if(cells.size>=48) break;
  }
  // Keep detours available if a nominally shorter line fails the lane proof.
  const best=choices.map(c=>c.cost).sort((a,b)=>a-b)[7]??Infinity;
  for(const {s,e,length,direct} of pool) {
    if(length<80 || length+5>=best) continue;
    if(!direct) {
      consider(bend(s,e,0),true);
      consider(bend(s,e,0,true),true);
    }
    for(const amount of [.12,.24,.4,.56]) for(const side of [-1,1]) {
      consider(bend(s,e,side*length*amount),true);
      if(!direct && s.exits.length>1) consider(bend(s,e,side*length*amount,true),true);
    }
  }
  let attempts=0;
  for(const {path,length,crossing,curved,pass} of choices.sort((a,b)=>a.cost-b.cost)) {
    if(++attempts>8) break;
    let cut:ReturnType<typeof carvePass>=null;
    try {
      if(pass) cut=carvePass(pass,id);
    } catch(error) {
      // A dense ridge can exceed the shape budget. Keep trying other approaches.
      if(error instanceof Error && /Cut is too complex|exceeds 512 collision shapes after cutting/.test(error.message)) continue;
      throw error;
    }
    if(pass && !cut) continue;
    const {roads,extras}=bridge(path,id,water,base.objects.length+length*.74>2048,pass);
    const {objects,removed}=cutHills(base.objects,path,incoming?right:new Set());
    const additions=[...roads,...extras,...(cut?.shell??[])];
    if(incoming && objects.length+additions.length>2048) {
      // Preserve existing work. Thin only the new generator's decorative pieces.
      const decor=objects.filter(o=>right.has(o.id) && landscapeDecoration(o));
      const count=objects.length+additions.length-2048;
      if(count<=decor.length) for(let i=0;i<count;i++) removed.add(decor[Math.floor(i*decor.length/count)].id);
    }
    const groups=base.groups!.map(g=>removed.size?{...g,objectIds:g.objectIds.filter(key=>!removed.has(key))}:g);
    groups.push({id,kind:"block",parentId:to,name:"Road link "+n,objectIds:additions.map(o=>o.id)});
    const doc=parseLayout({...base,groups,objects:[...objects.filter(o=>!removed.has(o.id)).map(o=>cut?.retained.get(o.id)??o),...additions]});
    const lanes=buildDrivingMap(doc.objects),ids=roads.map(o=>o.id);
    if (!traversable(lanes,left,ids,right) || !traversable(lanes,right,ids.slice().reverse(),left)) continue;
    return {base,doc,id,path,curved,excavation:pass?{kind:pass.tunnel?"Tunnel":"Hillside cut",length:Math.round(pass.length),count:pass.touched.length}:null,crossing:Math.round(crossing),length:Math.round(length),removed:removed.size,from,to};
  }
  throw Error("No clear two-way approach. Try a different side or extend a road toward the other district.");
}
