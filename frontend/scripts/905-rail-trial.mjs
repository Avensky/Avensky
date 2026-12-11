// Synthetic junction only. Never add these panels to the installed map.
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import RAPIER from "@dimforge/rapier3d-compat";
import { buildDrivingMap } from "../src/navigation/lanes/drivingLanes.ts";
import { reviewGradeLimit } from "../src/worldBuilder/roads/regionalRoadNetwork.ts";
import { binationalRoads } from "../src/worldBuilder/roads/binationalRoads.ts";
import { flatConcreteDivider } from "../src/worldBuilder/roads/freewaySurvey.ts";
import { fencePieces } from "../src/worldBuilder/fences/catalog.ts";
import { railObjects } from "../src/worldBuilder/fences/railRuns.ts";
import { railChord } from "../src/worldBuilder/generation/roadEdges.ts";
import { makeWorld } from "../tests/fixtures/threeCityCollisionWorld.mjs";
import { apronSurfaces, apronTrial, supportedProjection } from "./905-apron-trial.mjs";
import { apronBarriers } from "./905-barrier-screen.mjs";
import { localRoutes } from "./905-directed-trial.mjs";
import { departureTrials, reviewTwoTurns, westboundTurn } from "./905-departure.mjs";
import { exitPlan } from "./905-exit-trial.mjs";
import { chassisPaths, stock, sweepAxles, sweepBarriers } from "./905-wheel-paths.mjs";

// One continuous opening per edge across both vehicle types and setbacks.
// Keep the two apron alignments separate. Stations follow the parent chord.
export function fitOpening(run,reviews) {
  const {key,start,end}=run;
  const length=Math.hypot(end[0]-start[0],end[2]-start[2]);
  if (!reviews.length || !(length>0)) throw Error("Missing rail evidence");
  const spans=reviews.map(({runs})=>{
    const rows=runs.filter(r=>r.key===key);
    const row=rows[0];
    if (rows.length!==1 || row.lengthM!==length || row.widthM!==run.widthM ||
        !(row.exclude?.fromM>=0 && row.exclude.fromM<row.exclude.toM && row.exclude.toM<=length))
      throw Error("Invalid rail exclusion for "+key);
    return row.exclude;
  });
  const fromM=Math.min(...spans.map(s=>s.fromM)), toM=Math.max(...spans.map(s=>s.toM));
  const cap=fencePieces.find(p=>p.id==="rail-cap");
  const width=cap.size[0];
  // A short flat railChord can be interpreted as a legacy longitudinal Z run.
  if ((fromM>0 && fromM<=run.widthM+width) || length-toM<=run.widthM+width) throw Error("Insufficient rail remnant");
  const at=m=>start.map((v,i)=>v+(end[i]-v)*m/length);
  // Fit the flat cap inside each remnant. A cap centred on the cut
  // would extend half its width into the reserved opening.
  // A through movement can occupy station zero. Omit the entire
  // upstream remnant in that case, including its cap.
  const chords=[railChord(key+"-out",at(toM+width),end)];
  const stations=[toM+width/2];
  if (fromM>0) {
    chords.unshift(railChord(key+"-in",start,at(fromM-width)));
    stations.unshift(fromM-width/2);
  }
  const caps=stations.map((m,i)=>({
    id:chords[i].id+"-cap",piece:cap.id,position:at(m),yaw:chords[i].yaw,
    size:cap.size,parts:cap.parts,solid:true,
  }));
  return {fromM,toM,chords,panels:railObjects(chords),caps};
}

export function medianOpening({key,start,end},fromM,toM) {
  const length=Math.hypot(end[0]-start[0],end[2]-start[2]);
  if (![length,fromM,toM,...start,...end].every(Number.isFinite) ||
      Math.abs(start[1]-end[1])>.005 || fromM<0 || toM<=fromM || toM>length)
    throw Error("Invalid terminal median interval");
  const at=m=>start.map((v,i)=>v+(end[i]-v)*m/length);
  return [
    ...(fromM>0?flatConcreteDivider(key+"-in",start,at(fromM)):[]),
    ...(toM<length?flatConcreteDivider(key+"-out",at(toM),end):[]),
  ];
}

function probe(objects,paths,y) {
  const world=makeWorld({objects});
  try {
    return paths.map(({id,halfLength,halfWidth,frontZ,poses,setbackM,roads,peakSteerDeg,lockRad})=>{
      // Extrude the plan box through the full rail height to include both
      // terminal faces. Body direction is measured from +X toward +Z.
      const shape=new RAPIER.Cuboid(halfLength,1,halfWidth);
      let hits=0,firstPanel=null;
      for (const {front,yaw} of poses) {
        const center={x:front.x-frontZ*Math.cos(yaw),y:y+.5,z:front.z-frontZ*Math.sin(yaw)};
        const rot={x:0,y:-Math.sin(yaw/2),z:0,w:Math.cos(yaw/2)};
        const hit=world.intersectionWithShape(center,rot,shape);
        if (hit) {
          hits++;
          firstPanel??=hit.parent().userData.id;
        }
      }
      const result={id,samples:poses.length,hits,firstPanel};
      return roads ? {...result,roads,peakSteerDeg,withinLock:peakSteerDeg<=lockRad*180/Math.PI}
        : {...result,setbackM};
    });
  } finally {world.free();}
}

// localRoutes checks junction, level and collider evidence before filtering.
// Two consecutive turns share a complete lane. Traverse that chord once,
// retaining the rear axle heading on entry to the second junction.
function localSweeps(map,trial) {
  const paths=[];
  for (const {filtered:roads} of localRoutes(map,trial)) {
    if (!roads) continue;
    const points=[];
    for (let i=1;i<roads.length;i++) {
      const {sourcePath}=trial.projections.find(p=>p.roads[0]===roads[i-1] && p.roads[1]===roads[i]);
      if (i>1 && !sourcePath.slice(0,2).every(({x,y,z},j)=>{
        const prev=points.at(j-2);
        return prev.x===x && prev.z===z && Math.abs(prev.y-y)<1e-5;
      })) throw Error("Discontinuous connector lane");
      points.push(...sourcePath.slice(i===1 ? 0 : 2));
    }
    for (const body of stock) {
      const {frontZ,rearZ,halfLength}=body;
      const {poses,peakSteerDeg}=sweepAxles(points,frontZ-rearZ,stepM,halfLength+rearZ);
      paths.push({...body,poses,roads,peakSteerDeg});
    }
  }
  return paths;
}

const stepM=.025;

// Compare the three eased turns together against the previous cuts.
// Preserve every prior reservation, even if its original path exceeded lock.
function sharedFit(trial,surfaces,runs,paths,local,departure,edges,collect) {
  const turns=[departure];
  for (const exit of ["bi-i5-1-0","bi-i5-0-1"]) {
    const route=local.find(p=>p.roads.join()===["bi-sr905-0","bi-i5-905-ramp-0",exit].join());
    if (!route) throw Error("Missing westbound movement");
    turns.push(westboundTurn(trial,surfaces,route.roads,departure.radiusM,stepM));
  }
  const replaced=new Set(turns.map(t=>t.paths[0].roads.join()));
  const candidates=[...paths,...local.filter(p=>!replaced.has(p.roads.join())),...turns.flatMap(t=>t.paths)];
  if (candidates.length!==20) throw Error("Incomplete eased route set");
  const screens=candidates.map(p=>sweepBarriers(runs,p.poses,stepM,p));
  const previous=[...edges.map(e=>({key:e.key,...e.combined})),departure.opposite];
  const medians=[],rails=[];
  for (const run of runs) {
    const {key}=run;
    const rows=screens.map(s=>s.runs.find(r=>r.key===key)).filter(r=>r.exclude);
    if (!rows.length) throw Error("Missing shared exclusion for "+key);
    if (key.endsWith("-median")) {
      const fromM=Math.min(...rows.map(r=>r.exclude.fromM)),toM=Math.max(...rows.map(r=>r.exclude.toM));
      medians.push({key,fromM,toM});
      collect?.(trial.keepWest,medianOpening(run,fromM,toM),flatConcreteDivider(key,run.start,run.end),"median");
      continue;
    }
    const prior=previous.find(e=>e.key===key);
    const before=prior ? {fromM:prior.fromM,toM:prior.toM} : null;
    const reviews=rows.map(row=>({runs:[row]}));
    if (before) reviews.push({runs:[{...rows[0],exclude:before}]});
    const {fromM,toM,chords,panels,caps}=fitOpening(run,reviews);
    collect?.(trial.keepWest,[...panels,...caps],railObjects([railChord(key,run.start,run.end)]),"rail",chords);
    rails.push({key,before,fromM,toM,panels:panels.length,caps:caps.length,
      probes:probe([...panels,...caps],candidates,run.start[1])});
  }
  // As in apronTrial, keep the connector in GPS and bind its physical
  // surface to west. Retain the old collider only as a negative control.
  const ramp=departure.paths[0].roads[1];
  const objects=[...surfaces.values()];
  const world=makeWorld({objects:objects.filter(o=>o.id!==ramp)});
  const duplicate=makeWorld({objects});
  try {
    const movements=turns.map(t=>({roads:t.paths[0].roads,owners:t.owners,cars:t.cars,
      profile:reviewTwoTurns(world,duplicate,surfaces,t)}));
    return {radiusM:departure.radiusM,turns:movements,medians,rails};
  } finally { duplicate.free(); world.free(); }
}

function clearProfile(profile) {
  return supportedProjection(profile) && Math.abs(profile.worst.grade)<=reviewGradeLimit("motorway") &&
    profile.wheelPaths.length===2 && profile.wheelPaths.every(p=>p.wheels.length===4 &&
      p.wheels.every(w=>w.intervals>0 && !w.gaps.length && !w.steps.length));
}

export function clearSharedFit({turns,rails,medians}) {
  const unique=(items,n)=>items.length===n && new Set(items.map(r=>r.key)).size===n;
  return turns.length===3 && turns.every(t=>clearProfile(t.profile) && stock.every(({id})=>
    t.cars.some(c=>c.id===id && c.supported && c.withinLock))) &&
    unique(medians,2) && medians.every(m=>m.fromM>=0 && m.toM>m.fromM) &&
    unique(rails,4) && rails.every(({fromM,toM,before,probes})=>
      (!before || (fromM<=before.fromM && toM>=before.toM)) &&
      probes.length===20 && new Set(probes.map(p=>[p.id,p.roads??p.setbackM].join())).size===20 &&
      probes.every(p=>p.samples>0 && p.hits===0 && (!p.roads || p.withinLock)));
}

export async function railTrial(built=binationalRoads(),collect) {
  const map=buildDrivingMap(built.objects);
  const {trials}=await apronTrial(built);
  const pavement=new Map(built.objects.filter(o=>o.solid && o.terrain?.traffic).map(o=>[o.id,o]));
  const alternatives=trials.filter(t=>t.fraction===.52).map(trial=>{
    const surfaces=apronSurfaces(pavement,"bi-sr905-west-0",trial.keepWest,trial.fraction);
    const runs=apronBarriers([surfaces.get("bi-i5-1-0"),surfaces.get("bi-sr905-west-0")]);
    const reviews=[], paths=[];
    for (const setbackM of [8,12]) {
      const {points,owners}=exitPlan(map,trial,4,setbackM);
      for (const car of chassisPaths(owners.map(id=>surfaces.get(id)),points,.1,runs)) {
        if (!car.barriers) throw Error("Unsupported exit geometry");
        reviews.push(car.barriers);
        const body=stock.find(v=>v.id===car.id);
        const {frontZ,rearZ,halfLength}=body;
        const {poses}=sweepAxles(points,frontZ-rearZ,stepM,halfLength+rearZ);
        paths.push({...body,poses,setbackM});
      }
    }
    const local=localSweeps(map,trial);
    if (local.length!==8*stock.length) throw Error("Incomplete local route set");
    const departure=local.find(p=>p.roads.join()==="bi-i5-0-1,bi-i5-905-ramp-0,bi-sr905-0");
    if (!departure) throw Error("Missing northbound departure");
    const eased=departureTrials(trial,surfaces,departure.roads,stepM);
    const targets=runs.filter(r=>r.key.endsWith("-edge-1"));
    // Reserve even the paths beyond steering lock. A collision-free
    // opening must not be taken as approval of those GPS turns.
    const screens=local.map(path=>sweepBarriers(targets,path.poses,stepM,path));
    const otherRuns=runs.filter(r=>!targets.includes(r));
    // The northbound turn enters SR 905 across the opposite edge.
    // Refit it independently for each radius with all other paths retained.
    const opposite=otherRuns.find(r=>r.key==="bi-sr905-west-0-edge-0");
    const unchanged=[...paths,...local.filter(p=>p.roads.join()!==departure.roads.join())];
    const reserve=path=>sweepBarriers([opposite],path.poses,stepM,path);
    const fixed=unchanged.map(reserve);
    const uncut=railObjects([railChord(opposite.key,opposite.start,opposite.end)]);
    for (const candidate of eased) {
      const exclusions=[...fixed,...candidate.paths.map(reserve)].filter(s=>s.runs[0].exclude);
      const {fromM,toM,panels,caps}=fitOpening(opposite,exclusions);
      candidate.opposite={key:opposite.key,fromM,toM,panels:panels.length,caps:caps.length,
        intact:probe(uncut,candidate.paths,opposite.start[1]),
        probes:probe([...panels,...caps],[...unchanged,...candidate.paths],opposite.start[1])};
      candidate.otherStrips=candidate.paths.map(path=>({
        id:path.id,...sweepBarriers(otherRuns.filter(r=>r!==opposite),path.poses,stepM,path),
      }));
    }
    const edges=targets.map(run=>{
      const {fromM,toM,panels,caps}=fitOpening(run,reviews);
      const crossing=screens.filter(s=>s.runs.find(r=>r.key===run.key).exclude!==null);
      const fit=fitOpening(run,[...reviews,...crossing]);
      const combined={fromM:fit.fromM,toM:fit.toM,panels:fit.panels.length,caps:fit.caps.length,
        probes:probe([...fit.panels,...fit.caps],[...paths,...local],run.start[1])};
      for (const candidate of eased) {
        const probes=probe([...fit.panels,...fit.caps],candidate.paths,run.start[1]);
        // Bound motion between samples against the original opening.
        // Do not silently widen the cut for the new turn.
        const bounds=candidate.paths.map(path=>{
          const {runs:[{exclude}]}=sweepBarriers([run],path.poses,stepM,path);
          return {id:path.id,exclude,contained:!exclude || (exclude.fromM>=fit.fromM && exclude.toM<=fit.toM)};
        });
        candidate.edges.push({key:run.key,probes,bounds});
      }
      const intact=railObjects([railChord(run.key,run.start,run.end)]);
      return {key:run.key,fromM,toM,panels:panels.length,caps:caps.length,
        intact:probe(intact,paths,run.start[1]),trimmed:probe([...panels,...caps],paths,run.start[1]),
        local:probe([...panels,...caps],local,run.start[1]),combined};
    });
    const shared=sharedFit(trial,surfaces,runs,paths,local,eased.find(t=>t.radiusM===8),edges,collect);
    return {keepWest:trial.keepWest,edges,shared,
      eased:eased.map(({paths,points,...candidate})=>({...candidate,vehicles:paths.length}))};
  });
  return {basis:"synthetic_exit_rail_panels",alternatives};
}

export function clearFittedEdges(candidate) {
  const {opposite,otherStrips}=candidate;
  return opposite.probes.length===20 && opposite.probes.every(p=>p.samples>0 && p.hits===0) &&
    otherStrips.length===stock.length && otherStrips.every(s=>s.runs.length===3 && s.runs.every(r=>!r.exclude)) &&
    candidate.cars.length===stock.length && candidate.edges.length===2 &&
    stock.every(({id})=>candidate.cars.some(c=>c.id===id && c.supported && c.withinLock) &&
      candidate.edges.every(e=>e.probes.some(p=>p.id===id && p.samples>0 && !p.hits && p.withinLock) &&
        e.bounds.some(b=>b.id===id && b.contained)));
}

if (process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const report=await railTrial();
  console.log(JSON.stringify(report,null,2));
  if (report.alternatives.length!==2 || report.alternatives.some(a=>!clearSharedFit(a.shared) || a.edges.length!==2 || !a.eased.some(clearFittedEdges) ||
      a.edges.some(e=>e.intact.length!==4 || e.intact.some(p=>!p.hits) || e.trimmed.some(p=>p.hits) ||
        e.combined.probes.length!==20 || e.combined.probes.some(p=>p.hits))))
    process.exitCode=1;
}
