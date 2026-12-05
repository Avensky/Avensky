import { buildDrivingMap, type DrivingMap } from "../../navigation/lanes/drivingLanes.ts";
import { parseLayout, type V3, type WorldLayout } from "../document/layoutDocument.ts";
import { terrainPatch } from "../document/terrainGrid.ts";
import { fitBendJoints } from "./bendJoints.ts";
import { validateRoute } from "./excavation.ts";
import { landSurvey } from "./landSurvey.ts";
import { bend, crossesRoad, distance, faces, railEdge, waterCheck, type Approach } from "./linkCurves.ts";
import { carveScenicRoad } from "./scenicRoad.ts";
import { isWaterRegion } from "./waterRegions.ts";

export type Pin = [number, number];
export function roadSurvey(graph: DrivingMap) {
  const points = graph.junctions.map(({x,y,z}): V3 => [x,y,z]);
  const neighbors = new Map<number,Set<number>>(), segments: [V3,V3][] = [];
  for (const {from,to,mode} of graph.lanes) {
    if (mode !== "road") continue;
    const adjacent = neighbors.get(from) ?? new Set<number>();
    adjacent.add(to);
    neighbors.set(from,adjacent);
    if (!neighbors.get(to)?.has(from)) segments.push([points[from],points[to]]);
  }
  const sockets: Approach[] = [];
  for (const [i,links] of neighbors) {
    const [j] = links;
    if (links.size === 1 && neighbors.get(j)?.has(i)) sockets.push({point:points[i], exits:[points[j]]});
  }
  return {segments,sockets};
}

// Three runs across the slope, joined by two half circles. Equal offsets
// on opposite sides keep both pins exact under rotation and reflection.
function switchbacks(a: V3,b: V3,reach: number) {
  const span = distance(a,b), radius = span/4, dx = (b[0]-a[0])/span, dz = (b[2]-a[2])/span;
  const path = [a], steps = Math.ceil(Math.abs(reach)/8), count = Math.max(18,Math.ceil(Math.PI*radius/6));
  const push = (along:number,across:number) => path.push([a[0]+along*dx+across*dz,0,a[2]+along*dz-across*dx]);
  for (let i=1;i<=steps;i++) push(0,reach*i/steps);
  for (const sign of [1,-1]) {
    for (let i=1;i<=count;i++) {
      const angle = Math.PI*i/count;
      push(radius*(2-sign-Math.cos(angle)),sign*(reach+Math.sign(reach)*radius*Math.sin(angle)));
    }
    if (sign===1) for (let i=1;i<=2*steps;i++) push(span/2,reach*(1-i/steps));
  }
  for (let i=1;i<steps;i++) push(span,reach*(i/steps-1));
  path.push(b);
  return path;
}

// Ease into the climb from level end chords and distribute rise by horizontal
// distance. Count the actual grade on each slab, including both hairpins.
function grade(path: V3[]) {
  const lengths = path.slice(1).map((p,i)=>distance(path[i],p));
  const weights = lengths.map((d,i)=>d*Math.min(1,i/2,(lengths.length-1-i)/2));
  const total = weights.reduce((sum,d)=>sum+d,0);
  const slope = (path.at(-1)![1]-path[0][1])/total;
  if (!total || Math.abs(slope)>.12) return null;
  let rise = 0;
  for (let i=1;i<path.length-1;i++) {
    rise += weights[i-1]*slope;
    path[i] = [path[i][0],path[0][1]+rise,path[i][2]];
  }
  path[path.length-2][1]=path.at(-1)![1];
  return Math.abs(slope)*100;
}

// Sink the outer toes into the reshaped hillside. The two inner rows stay
// under the road slab, so the fill cannot become a second driving surface.
function support(doc:WorldLayout,points:V3[],id:string,ground?:number) {
  const height=landSurvey(doc.objects);
  const path=[points[0],...points,points.at(-1)!];
  for (const [i,j] of [[0,1],[path.length-1,path.length-2]]) {
    const p=path[j], q=path[2*j-i];
    path[i]=[2*p[0]-q[0],p[1],2*p[2]-q[2]];
  }
  const rows=points.map((p,i)=>[-11,-7,7,11].map(offset=>{
    const edge=railEdge(path,i+1,1,2*offset);
    const land=height(edge[0],edge[2],ground);
    edge[1]=Math.abs(offset)===7 ? p[1]-.52 : Math.min(p[1]-.65,(land??p[1]-1)-.12);
    return edge;
  }));
  const bank=terrainPatch(id+"-bank","Road embankment",rows,"#81795e","terrain-grid","dirt");
  return parseLayout({...doc,objects:[...doc.objects,bank]});
}

function continuous(graph:DrivingMap,ids:string[],joined:boolean) {
  const routes=graph.lanes.filter(l=>l.road===ids[0]);
  return routes.some(first=>{
    let lane=first;
    for (let i=1;i<ids.length;i++) {
      const next=lane.next.find(k=>graph.lanes[k].road===ids[i]);
      if (next===undefined) return false;
      lane=graph.lanes[next];
    }
    return !joined || lane.next.some(k=>!ids.includes(graph.lanes[k].road));
  });
}

export function autoRoad(doc:WorldLayout,start:Pin,end:Pin,floor:number,forceTurns=false,snap=true) {
  const height = landSurvey(doc.objects), {sockets,segments} = roadSurvey(buildDrivingMap(doc.objects));
  const water = waterCheck(doc.objects.filter(isWaterRegion));
  const ground = doc.ground === false ? undefined : floor;
  function pin([x,z]: Pin) {
    if (![x,z].every(n=>Number.isFinite(n) && Math.abs(n)<=99000)) throw Error("Choose two finite map positions.");
    const y = height(x,z,ground);
    const near = snap && sockets.filter(({point:p})=>Math.hypot(p[0]-x,p[2]-z)<=6)
      .sort((a,b)=>distance(a.point,[x,0,z])-distance(b.point,[x,0,z]))[0];
    if (near) return near;
    if (y===undefined) throw Error("Place both pins on terrain or at an open road end.");
    return {point:[x,y,z] as V3,exits:[]};
  }
  const first = pin(start), last = pin(end), a = first.point, b = last.point, span = distance(a,b);
  if (span<48 || span>384) throw Error("Place the pins 48–384 m apart.");
  const approach = (p:Approach,q:V3):Approach => p.exits.length ? p : {
    point:p.point,exits:[[2*p.point[0]-q[0],p.point[1],2*p.point[2]-q[2]]],
  };
  const options = {kind:"road" as const,width:9,shoulder:1.5,height:7,depth:4,resolution:2,rails:true,waterfall:false};
  const candidates: {points:V3[];style:string;peak:number;cost:number}[] = [];
  function tryPath(points:V3[]|null,style:string) {
    if (!points || points.length>129 || (first.exits.length && !faces(first,points[1])) ||
        (last.exits.length && !faces(last,points.at(-2)!))) return;
    const peak = grade(points);
    if (peak===null || crossesRoad(points,segments)) return;
    try { validateRoute({...options,points}); } catch { return; }
    let cost = 0;
    for (let i=1;i<points.length;i++) {
      const p = points[i-1], q = points[i];
      // A broad river tile can run underneath a high, solid mountain bank.
      // Permit that buried tile only when actual land supports the road.
      const wet = water(p,q);
      if (!Number.isFinite(wet)) return;
      const d = distance(p,q), samples = Math.ceil(d/3);
      for (let j=0;j<samples;j++) {
        const t = (j+.5)/samples, x = p[0]+(q[0]-p[0])*t, z = p[2]+(q[2]-p[2])*t;
        const land = height(x,z,ground);
        if (land===undefined || (wet>0 && height(x,z)===undefined)) return;
        const cut = land-(p[1]+(q[1]-p[1])*t);
        cost += d/samples*(16+cut*cut*(cut<0 ? 5 : 1));
      }
    }
    candidates.push({points,style,peak,cost});
  }
  if (!forceTurns) for (const offset of [0,.1,-.1,.2,-.2,.3,-.3])
    tryPath(bend(approach(first,b),approach(last,a),span*offset),offset ? "Contour" : "Direct");
  if (span>=52 && span<218) for (const reach of [16,26,40,55,70])
    for (const sign of [1,-1]) tryPath(switchbacks(a,b,reach*sign),"Switchbacks");
  let reason = "No clear land route within 384 m and 12% grade. Move a pin or add a shorter section.";
  for (const {points,style,peak} of candidates.sort((p,q)=>p.cost-q.cost)) {
    try {
      const result = carveScenicRoad(doc,{...options,points});
      if (result.obstructions.length) { reason = "Route blocked by "+result.obstructions[0]+". Move a pin."; continue; }
      const ids=result.clearance.map(o=>o.id.replace(/-clearance$/,"-floor"));
      const byId=new Map(result.doc.objects.map(o=>[o.id,o]));
      const extend=(p:V3,q:V3):V3=>[2*p[0]-q[0],p[1],2*p[2]-q[2]];
      fitBendJoints(ids.map(id=>byId.get(id)!),points,[
        first.exits[0]??extend(points[0],points[1]),last.exits[0]??extend(points.at(-1)!,points.at(-2)!),
      ]);
      if (points.some(p=>p[1]!==ground)) {
        result.doc=support(result.doc,points,ids[0],ground);
        result.shapes+=6*(points.length-1);
      } else result.doc=parseLayout(result.doc);
      const lanes=buildDrivingMap(result.doc.objects);
      if (!continuous(lanes,ids,!!last.exits.length) || !continuous(lanes,[...ids].reverse(),!!first.exits.length)) {
        reason="The driving lanes cannot turn through this route. Move a pin.";
        continue;
      }
      return {...result,points,style,peak};
    } catch (error) {
      if (!(error instanceof Error)) throw error;
      reason = error.message;
    }
  }
  throw Error(reason);
}
