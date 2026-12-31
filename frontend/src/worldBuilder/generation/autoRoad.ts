import { buildDrivingMap, type DrivingMap } from "../../navigation/lanes/drivingLanes.ts";
import { parseLayout, type V3, type WorldLayout } from "../document/layoutDocument.ts";
import { terrainIndices } from "../document/terrainGrid.ts";
import { buildSections, surveySections } from "./autoStructures.ts";
import { fitBendJoints } from "./bendJoints.ts";
import { trolleySurvey } from "./trolleyGrade.ts";
import { excavateRoute, validateRoute } from "./excavation.ts";
import { landSurvey } from "./landSurvey.ts";
import { bend, crossesRoad, distance, faces, type Approach } from "./linkCurves.ts";
import { carveScenicRoad } from "./scenicRoad.ts";

export type Pin = [number, number];
export function roadSurvey(graph: DrivingMap, transport:"road"|"trolley"="road") {
  const points = graph.junctions.map(({x,y,z}): V3 => [x,y,z]);
  const neighbors = new Map<number,Set<number>>(), segments: [V3,V3][] = [];
  for (const {from,to,mode} of graph.lanes) {
    if (mode !== transport) continue;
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
  return autoRoute(doc,start,end,floor,forceTurns,snap,"road");
}

export function autoTrolley(doc:WorldLayout,start:Pin,end:Pin,floor:number,snap=true) {
  return autoRoute(doc,start,end,floor,false,snap,"trolley");
}

function autoRoute(doc:WorldLayout,start:Pin,end:Pin,floor:number,forceTurns:boolean,snap:boolean,kind:"road"|"trolley") {
  const rail=kind==="trolley" ? trolleySurvey(doc.objects) : null;
  const height = landSurvey(doc.objects), {sockets,segments} = roadSurvey(buildDrivingMap(doc.objects),kind);
  const ground = doc.ground === false ? undefined : floor;
  const profile = surveySections(doc.objects,height,ground);
  function pin([x,z]: Pin) {
    if (![x,z].every(n=>Number.isFinite(n) && Math.abs(n)<=99000)) throw Error("Choose two finite map positions.");
    const y = height(x,z,ground);
    const near = snap && sockets.filter(({point:p})=>Math.hypot(p[0]-x,p[2]-z)<=6)
      .sort((a,b)=>distance(a.point,[x,0,z])-distance(b.point,[x,0,z]))[0];
    if (near) return near;
    if (y===undefined) throw Error("Place both pins on terrain or at an open "+kind+" end.");
    return {point:[x,y,z] as V3,exits:[]};
  }
  const first = pin(start), last = pin(end), a = first.point, b = last.point, span = distance(a,b);
  if (span<48 || span>384) throw Error("Place the pins 48–384 m apart.");
  const approach = (p:Approach,q:V3):Approach => p.exits.length ? p : {
    point:p.point,exits:[[2*p.point[0]-q[0],p.point[1],2*p.point[2]-q[2]]],
  };
  const options = {kind,width:9,shoulder:1.5,height:7,depth:4,resolution:2,rails:true,waterfall:false};
  const candidates: {points:V3[];style:string;peak:number;plan:NonNullable<ReturnType<typeof profile>>}[] = [];
  function tryPath(points:V3[]|null,style:string) {
    if (!points || points.length>129 || (first.exits.length && !faces(first,points[1])) ||
        (last.exits.length && !faces(last,points.at(-2)!))) return;
    const peak = grade(points);
    if (peak===null || crossesRoad(points,segments)) return;
    const fitted=rail ? rail.fit(points) : peak;
    if (fitted===null || (rail && fitted>6.00001)) return;
    try { validateRoute({...options,points}); } catch { return; }
    const plan=profile(points);
    if (plan) candidates.push({points,style,peak:fitted,plan});
  }
  if (!forceTurns) for (const offset of [0,.1,-.1,.2,-.2,.3,-.3])
    tryPath(bend(approach(first,b),approach(last,a),span*offset),offset ? "Contour" : "Direct");
  if (!rail && span>=52 && span<218) for (const reach of [16,26,40,55,70])
    for (const sign of [1,-1]) tryPath(switchbacks(a,b,reach*sign),"Switchbacks");
  let reason = rail ? "No clear trolley route within 384 m and 6% grade. Allow more approach space or move a pin." : "No clear land route within 384 m and 12% grade. Move a pin or add a shorter section.";
  for (const {points,style,peak,plan} of candidates.sort((p,q)=>p.plan.cost-q.plan.cost)) {
    try {
      const result = (rail ? excavateRoute : carveScenicRoad)(doc,{...options,points,tunnelSpans:plan.tunnelSpans});
      if (result.obstructions.length) { reason = "Route blocked by "+result.obstructions[0]+". Move a pin."; continue; }
      const ids=result.clearance.map(o=>o.id.replace(/-clearance$/,"-floor"));
      const byId=new Map(result.doc.objects.map(o=>[o.id,o]));
      const extend=(p:V3,q:V3):V3=>[2*p[0]-q[0],p[1],2*p[2]-q[2]];
      const roads=ids.map(id=>byId.get(id)!);
      fitBendJoints(roads,points,[
        first.exits[0]??extend(points[0],points[1]),last.exits[0]??extend(points.at(-1)!,points.at(-2)!),
      ]);
      const extras=buildSections(result.doc.objects,roads,points,plan,height,ground,rail?.allowPier);
      result.doc=parseLayout({...result.doc,objects:[...result.doc.objects,...extras]});
      for (const o of extras) if (o.solid)
        result.shapes+=o.terrain ? terrainIndices(o.terrain).length/3 : o.parts.filter(p=>p.solid!==false).length;
      const lanes=buildDrivingMap(result.doc.objects);
      if (!continuous(lanes,ids,!!last.exits.length) || !continuous(lanes,[...ids].reverse(),!!first.exits.length)) {
        reason=rail ? "Track disconnected. Move a pin or widen the bend." : "The driving lanes cannot turn through this route. Move a pin.";
        continue;
      }
      return {...result,points,style,peak,sections:plan.sections};
    } catch (error) {
      if (!(error instanceof Error)) throw error;
      reason = error.message;
    }
  }
  throw Error(reason);
}
