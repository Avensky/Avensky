// Offline only. A westward exit stub can share pavement without becoming
// a westbound motorway lane or establishing a real Tocayo street link.
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { binationalRoads } from "../src/worldBuilder/roads/binationalRoads.ts";
import { buildDrivingMap, distance, interpolate, laneTurn } from "../src/navigation/lanes/drivingLanes.ts";
import { lanePath } from "../src/navigation/lanes/laneRoute.ts";
import { makeWorld } from "../tests/fixtures/threeCityCollisionWorld.mjs";
import { apronSurfaces, apronTrial, supportedProjection } from "./905-apron-trial.mjs";
import { bindLocalTurns } from "./905-directed-trial.mjs";
import { connectorProfile, reviewRampRun } from "./ramp-end-seam.mjs";
import { screenTracks } from "./review-905.mjs";
import { apronBarriers } from "./905-barrier-screen.mjs";
import { chassisPaths, wheelPaths } from "./905-wheel-paths.mjs";

const north="bi-i5-1-0", west="bi-sr905-west-0", ramp="bi-i5-905-ramp-0";
const exit="synthetic-tocayo-exit";

// Stop two metres before the end of the shared lane. The terminal has
// its own node and no successors, even if another lane is coincident.
export function exitPlan(map,trial,reachM,setbackM=0) {
  const {entries,allowed}=bindLocalTurns(map,trial);
  const source=entries.find(e=>e.road===north).incoming;
  const a=map.lanes[source], b=map.lanes[entries.find(e=>e.road===west).outgoing];
  if (!(a.end.z>a.start.z && b.end.x<b.start.x && Number.isFinite(reachM) && reachM>2 && reachM<b.length))
    throw Error("Invalid southbound approach or westward exit reach");
  const start=interpolate(b.end,b.start,reachM/b.length), end=interpolate(b.end,b.start,2/b.length);
  if (!Number.isFinite(setbackM) || setbackM<0 || setbackM>=a.length)
    throw Error("Invalid exit setback");
  const split=interpolate(a.end,a.start,setbackM/a.length);
  const junctions=[...map.junctions];
  const approach=setbackM ? {...a,end:split,length:a.length-setbackM,to:junctions.push(split)-1} : a;
  const terminal={road:exit,mode:"road",from:approach.to,to:junctions.push(end)-1,
    start,end,length:distance(start,end),next:[]};
  const points=[approach.start,approach.end,...laneTurn(approach,terminal),end];
  const owners=[north,west];
  function routes(closed=new Set()) {
    const sink=map.lanes.length;
    const lanes=map.lanes.map(l=>({...l,next:l.next.filter(i=>allowed(l,map.lanes[i],closed,true))}));
    lanes.push(terminal);
    if (setbackM) {
      // Preserve the rest of the through lane and its filtered successors.
      const onward={...lanes[source],from:approach.to,start:split,length:setbackM};
      lanes[source]={...approach,next:[lanes.push(onward)-1]};
    }
    if (![exit,...owners].some(id=>closed.has(id))) lanes[source].next.push(sink);
    const graph={...map,lanes,junctions};
    const search=(first,last)=>lanePath(graph,{lane:first,t:0},{lane:last,t:1})?.map(i=>lanes[i].road)
      .filter((id,i,path)=>!i || path[i-1]!==id) ?? null;
    return entries.map(({road,incoming,outgoing})=>({road,
      toExit:search(incoming,sink),fromExit:search(sink,outgoing),
      through:entries.filter(e=>e.road!==road).map(e=>({to:e.road,path:search(incoming,e.outgoing)})),
    }));
  }
  return {points,owners,routes};
}

// A chord-to-chord heading jump exposes tight curves even on flat pavement.
function turnShape(points) {
  const headings=points.slice(1).map((b,i)=>Math.atan2(b.z-points[i].z,b.x-points[i].x));
  let peakTurnDeg=0, minSampleRadiusM=Infinity;
  for (let i=1;i<headings.length;i++) {
    const angle=headings[i]-headings[i-1], sine=Math.sin(angle);
    peakTurnDeg=Math.max(peakTurnDeg,Math.abs(Math.atan2(sine,Math.cos(angle)))*180/Math.PI);
    // Circumradius through three consecutive plan samples. This is
    // sensitive to GPS spacing and does not bound the continuous curve.
    const a=points[i-1], c=points[i+1];
    if (Math.abs(sine)>1e-8)
      minSampleRadiusM=Math.min(minSampleRadiusM,Math.hypot(c.x-a.x,c.z-a.z)/(2*Math.abs(sine)));
  }
  if (!Number.isFinite(minSampleRadiusM)) throw Error("Expected a turning exit");
  return {peakTurnDeg,minSampleRadiusM};
}

export async function exitTrial(built=binationalRoads()) {
  const map=buildDrivingMap(built.objects);
  const {trials}=await apronTrial(built);
  const pavement=new Map(built.objects.filter(o=>o.solid && o.terrain?.traffic && o.id!==ramp).map(o=>[o.id,o]));
  const selected=trials.filter(t=>t.fraction===.52);
  if (selected.length!==2 || ![true,false].every(side=>selected.some(t=>t.keepWest===side)))
    throw Error("Missing terminal alternative");
  const alternatives=selected.map(trial=>{
    const surfaces=apronSurfaces(pavement,west,trial.keepWest,trial.fraction);
    const world=makeWorld({objects:[...surfaces.values()]});
    try {
      const candidates=[0,4,8,12].flatMap(setbackM=>[4,8,12].map(reachM=>{
        const {owners,points}=exitPlan(map,trial,reachM,setbackM);
        const pair=owners.map(id=>surfaces.get(id));
        const profile=connectorProfile(pair,points);
        const {tracks}=reviewRampRun(pair,profile.points);
        const rapier=screenTracks(world,profile.points,owners,{compareCenter:true});
        return {reachM,setbackM,owners,...turnShape(points),lengthM:profile.lengthM,
          maxGrade:Math.max(...profile.spans.map(s=>Math.abs(s.grade))),
          clearance:profile.clearance,tracks,rapier,
          chassis:chassisPaths(pair,points,.1,apronBarriers(pair)),
          wheelPaths:[wheelPaths(pair,points,2.6,1.7),wheelPaths(pair,points,6,2.3)]};
      }));
      // Topology is independent of the measured turn length. Exercise a split.
      const {routes}=exitPlan(map,trial,4,8);
      return {keepWest:trial.keepWest,candidates,routes:routes()};
    } finally {world.free();}
  });
  return {basis:"synthetic_exit_only",alternatives};
}

if (process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const report=await exitTrial();
  console.log(JSON.stringify(report,null,2));
  const supported=c=>supportedProjection(c) && c.wheelPaths.every(p=>
    p.wheels.every(w=>w.intervals>0 && !w.gaps.length && !w.steps.length));
  // Tight alternatives remain visible as negative controls. Each terminal
  // must retain a supported option within both stock steering limits.
  const feasible=c=>c.chassis.length===2 && c.chassis.every(p=>p.supported && p.withinLock);
  if (report.alternatives.some(a=>!a.candidates.every(supported) || !a.candidates.some(feasible)))
    process.exitCode=1;
}
