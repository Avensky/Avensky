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
import { exitPlan } from "./905-exit-trial.mjs";
import { chassisPaths, stock, sweepAxles } from "./905-wheel-paths.mjs";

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
  if (Math.min(fromM,length-toM)<=run.widthM+width) throw Error("Insufficient rail remnant");
  const at=m=>start.map((v,i)=>v+(end[i]-v)*m/length);
  // Fit the flat cap inside each remnant. A cap centred on the cut
  // would extend half its width into the reserved opening.
  const chords=[railChord(key+"-in",start,at(fromM-width)),railChord(key+"-out",at(toM+width),end)];
  const caps=[fromM-width/2,toM+width/2].map((m,i)=>({
    id:chords[i].id+"-cap",piece:cap.id,position:at(m),yaw:chords[i].yaw,
    size:cap.size,parts:cap.parts,solid:true,
  }));
  return {fromM,toM,panels:railObjects(chords),caps};
}

function probe(objects,paths,y) {
  const world=makeWorld({objects});
  try {
    return paths.map(({id,halfLength,halfWidth,frontZ,poses,setbackM})=>{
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
      return {id,setbackM,samples:poses.length,hits,firstPanel};
    });
  } finally {world.free();}
}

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
        const {poses}=sweepAxles(points,frontZ-rearZ,.025,halfLength+rearZ);
        paths.push({...body,poses,setbackM});
      }
    }
    const edges=runs.filter(r=>r.key.endsWith("-edge-1")).map(run=>{
      const {fromM,toM,panels,caps}=fitOpening(run,reviews);
      const intact=railObjects([railChord(run.key,run.start,run.end)]);
      return {key:run.key,fromM,toM,panels:panels.length,caps:caps.length,
        intact:probe(intact,paths,run.start[1]),trimmed:probe([...panels,...caps],paths,run.start[1])};
    });
    return {keepWest:trial.keepWest,edges};
  });
  return {basis:"synthetic_exit_rail_panels",alternatives};
}

if (process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const report=await railTrial();
  console.log(JSON.stringify(report,null,2));
  if (report.alternatives.length!==2 || report.alternatives.some(a=>a.edges.length!==2 ||
      a.edges.some(e=>e.intact.length!==4 || e.intact.some(p=>!p.hits) || e.trimmed.some(p=>p.hits))))
    process.exitCode=1;
}
