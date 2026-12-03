import { buildDrivingMap, type DrivingMap, type LanePoint } from "../../navigation/lanes/drivingLanes.ts";
import { laneObstacles } from "../../navigation/lanes/laneObstacles.ts";
import { parseLayout, type LayoutObject, type V3, type WorldLayout } from "../document/layoutDocument.ts";
import { scopeObjects } from "../document/layoutScopes.ts";
import { terrainIndices, terrainPatch } from "../document/terrainGrid.ts";
import { colliderBox } from "./excavation.ts";
import { guardrailRun } from "./harborPieces.ts";
import { landscapeRoad } from "./lakeAster.ts";
import { isWaterRegion, waterSurfaceAt } from "./waterRegions.ts";

const xyz=({x,y,z}:LanePoint):V3=>[x,y,z];
const roadIds=(doc:WorldLayout,id:string)=>new Set(scopeObjects(doc,id,{recursive:true}).map(o=>o.id));
const distance=(a:V3,b:V3)=>Math.hypot(a[0]-b[0],a[2]-b[2]);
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
type Node=ReturnType<typeof nodes>[number];
function faces({point,exits}:Node,q:V3) {
  const dot=(p:V3)=>((p[0]-point[0])*(q[0]-point[0])+(p[2]-point[2])*(q[2]-point[2]))/(distance(point,p)*distance(point,q));
  // Extend an open road, or meet a through road from its side.
  return exits.length===1 ? dot(exits[0])<-.84 : exits.every(p=>dot(p)<.45);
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

function bridge(path:V3[],id:string,water:LayoutObject[],compact:boolean) {
  const roads=landscapeRoad(path,id,()=>"District link");
  const extras:LayoutObject[]=[];
  const a=path[0],b=path.at(-1)!, length=distance(a,b);
  const dx=(b[0]-a[0])/length,dz=(b[2]-a[2])/length;
  const yaw=-Math.atan2(dz,dx)*180/Math.PI;
  for (let i=1;i<path.length;i++) {
    const start=path[i-1],end=path[i],rise=end[1]-start[1],span=distance(start,end);
    if(Math.abs(rise)>.1*span) throw Error("Approach grade exceeds 10%.");
    const level=waterSurfaceAt(water,end[0],end[2]);
    if (level!==null && end[1]-level<2) throw Error("The deck is too close to the water.");
    if (level!==null && i%4===0 && i<path.length-2)
      extras.push(colliderBox(id+"-pier-"+i,"bridge-pier",[end[0],level-8,end[2]],[2.6,end[1]-level+7.5,2.6],"#858580"));
    // Leave the two junction mouths clear for turning and crossing traffic.
    if (i===1 || i===path.length-1) continue;
    for (const side of [-1,1]) {
      const x=side*5.5*dz,z=-side*5.5*dx,key=id+"-rail-"+i+"-"+side;
      if (!compact) extras.push(...guardrailRun(key,start[0]+x,start[2]+z,end[0]+x,end[2]+z,(start[1]+end[1])/2,rise));
      else {
        // Long links use one impact section per span. The renderer subdivides it.
        const rail=colliderBox(key,"highway-guardrail",[(start[0]+end[0])/2+x,(start[1]+end[1])/2,(start[2]+end[2])/2+z],
          [span,1.05,.4],"#9da9aa",yaw);
        rail.name="Link guardrail";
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
  const a=path[0],b=path.at(-1)!,len=distance(a,b);
  const dx=(b[0]-a[0])/len,dz=(b[2]-a[2])/len;
  const along=([x,,z]:V3)=>(x-a[0])*dx+(z-a[2])*dz;
  const across=([x,,z]:V3)=>(x-a[0])*dz-(z-a[2])*dx;
  const height=(s:number)=>{
    const f=clamp(s/len)*(path.length-1),i=Math.min(path.length-2,Math.floor(f));
    return path[i][1]+(path[i+1][1]-path[i][1])*(f-i)-.45;
  };
  const removed=new Set<string>();
  const result=objects.map(o=>{
    if (!incoming.has(o.id)) return o;
    if (o.piece==="scenic-pine" || o.piece==="scenic-rock") {
      if (along(o.position)<len+10 && Math.abs(across(o.position))<33) removed.add(o.id);
      return o;
    }
    if (!o.terrain || !o.id.includes("-aster-hills-")) return o;
    const {columns,points}=o.terrain;
    const world=points.map(p=>p.map((v,i)=>o.position[i]+v*o.size[i]) as V3);
    const indices=terrainIndices(o.terrain),cut=new Set<number>();
    for(let i=0;i<indices.length;i+=3) {
      const ids=indices.slice(i,i+3), triangle=ids.map(j=>world[j]);
      if (triangle.every(p=>along(p)>len+1) || triangle.every(p=>across(p)>7) || triangle.every(p=>across(p)<-7)) continue;
      ids.forEach(j=>cut.add(j));
    }
    if (!cut.size) return o;
    for(const j of cut) world[j][1]=Math.min(world[j][1],height(along(world[j])));
    const rows=Array.from({length:world.length/columns},(_,i)=>world.slice(i*columns,(i+1)*columns));
    return terrainPatch(o.id,o.name,rows,o.color);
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
  const water=base.objects.filter(isWaterRegion);
  const candidates:{a:V3;b:V3;length:number}[]=[];
  for(const s of starts) for(const e of ends) {
    const a=s.point,b=e.point,length=distance(a,b);
    if (length<28 || length>1600 || !faces(s,b) || !faces(e,a)) continue;
    if (Math.abs(a[1]-b[1])>.04*length) continue;
    candidates.push({a,b,length});
  }
  const ordered=candidates.sort((a,b)=>a.length-b.length);
  let attempts=0;
  for (const {a,b,length} of ordered.slice(0,120)) {
    const path=alignment(a,b);
    const point=([x,y,z]:V3)=>({x,y,z});
    if(path.slice(1).some((p,i)=>blocked(point(path[i]),point(p),""))) continue;
    const near=(p:V3)=>{
      const t=clamp(((p[0]-a[0])*(b[0]-a[0])+(p[2]-a[2])*(b[2]-a[2]))/(length*length));
      return distance(p,[a[0]+t*(b[0]-a[0]),0,a[2]+t*(b[2]-a[2])]);
    };
    if (graph.junctions.some(p=>near(xyz(p))<6 && distance(a,xyz(p))>12 && distance(b,xyz(p))>12)) continue;
    if (base.spawns?.some(s=>near(s.position)<7)) continue;
    if (base.objects.some(o=>{
      if (incoming && right.has(o.id) && (o.id.includes("-aster-hills-") || o.piece.startsWith("scenic-"))) return false;
      if (!o.terrain && !o.model && !o.vehicle && !o.piece.startsWith("kit-") && !o.piece.startsWith("scenic-")) return false;
      if (o.terrain && right.has(o.id) && o.id.includes("-vale-sector-") && !o.yaw) {
        // Only accept an end-on approach that stays beyond the bank grid.
        const dir=Math.sign(b[2]-a[2]);
        if (dir && o.terrain.points.every(p=>dir*(o.position[2]+p[2]*o.size[2]-b[2])>=-.01)) return false;
      }
      return near(o.position)<Math.hypot(o.size[0],o.size[2])/2+6;
    })) continue;
    if (++attempts>6) break;
    const {roads,extras}=bridge(path,id,water,base.objects.length+length*.74>2048);
    const {objects,removed}=cutHills(base.objects,path,incoming?right:new Set());
    const additions=[...roads,...extras];
    const groups=base.groups!.map(g=>removed.size?{...g,objectIds:g.objectIds.filter(key=>!removed.has(key))}:g);
    groups.push({id,kind:"block",parentId:to,name:"Road link "+n,objectIds:additions.map(o=>o.id)});
    const doc=parseLayout({...base,groups,objects:[...objects,...additions]});
    const lanes=buildDrivingMap(doc.objects),ids=roads.map(o=>o.id);
    if (!traversable(lanes,left,ids,right) || !traversable(lanes,right,ids.slice().reverse(),left)) continue;
    return {base,doc,id,path,length:Math.round(length),removed:removed.size,from,to};
  }
  throw Error("No clear two-way approach. Try a different side or extend a road toward the other district.");
}
