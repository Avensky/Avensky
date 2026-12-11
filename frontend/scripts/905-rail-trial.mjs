// Synthetic southbound exit only. Never add these panels to the installed map.
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import RAPIER from "@dimforge/rapier3d-compat";
import { buildDrivingMap } from "../src/navigation/lanes/drivingLanes.ts";
import { binationalRoads } from "../src/worldBuilder/roads/binationalRoads.ts";
import { fencePieces } from "../src/worldBuilder/fences/catalog.ts";
import { railObjects } from "../src/worldBuilder/fences/railRuns.ts";
import { railChord } from "../src/worldBuilder/generation/roadEdges.ts";
import { makeWorld } from "../tests/fixtures/threeCityCollisionWorld.mjs";
import { apronSurfaces, apronTrial } from "./905-apron-trial.mjs";
import { apronBarriers } from "./905-barrier-screen.mjs";
import { localRoutes } from "./905-directed-trial.mjs";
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
  return {fromM,toM,panels:railObjects(chords),caps};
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

export async function railTrial(built=binationalRoads()) {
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
    const targets=runs.filter(r=>r.key.endsWith("-edge-1"));
    // Reserve even the paths beyond steering lock. A collision-free
    // opening must not be taken as approval of those GPS turns.
    const screens=local.map(path=>sweepBarriers(targets,path.poses,stepM,path));
    const edges=targets.map(run=>{
      const {fromM,toM,panels,caps}=fitOpening(run,reviews);
      const crossing=screens.filter(s=>s.runs.find(r=>r.key===run.key).exclude!==null);
      const fit=fitOpening(run,[...reviews,...crossing]);
      const combined={fromM:fit.fromM,toM:fit.toM,panels:fit.panels.length,caps:fit.caps.length,
        probes:probe([...fit.panels,...fit.caps],[...paths,...local],run.start[1])};
      const intact=railObjects([railChord(run.key,run.start,run.end)]);
      return {key:run.key,fromM,toM,panels:panels.length,caps:caps.length,
        intact:probe(intact,paths,run.start[1]),trimmed:probe([...panels,...caps],paths,run.start[1]),
        local:probe([...panels,...caps],local,run.start[1]),combined};
    });
    return {keepWest:trial.keepWest,edges};
  });
  return {basis:"synthetic_exit_rail_panels",alternatives};
}

if (process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const report=await railTrial();
  console.log(JSON.stringify(report,null,2));
  if (report.alternatives.length!==2 || report.alternatives.some(a=>a.edges.length!==2 ||
      a.edges.some(e=>e.intact.length!==4 || e.intact.some(p=>!p.hits) || e.trimmed.some(p=>p.hits) ||
        e.combined.probes.length!==20 || e.combined.probes.some(p=>p.hits))))
    process.exitCode=1;
}
