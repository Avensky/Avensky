// Synthetic collision-only alternatives. Keep the generated GPS graph fixed.
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import RAPIER from "@dimforge/rapier3d-compat";
import { makeWorld } from "../tests/fixtures/threeCityCollisionWorld.mjs";
import { probeStep, screenTracks } from "./review-905.mjs";
import { binationalRoads } from "../src/worldBuilder/roads/binationalRoads.ts";
import { terrainPatch, validateTerrain } from "../src/worldBuilder/document/terrainGrid.ts";
import { buildDrivingMap, laneTurn } from "../src/navigation/lanes/drivingLanes.ts";
import { reviewFootprint, compareFootprints } from "./905-footprint.mjs";
import { compareConnector, reviewRampRun } from "./ramp-end-seam.mjs";

const east = "bi-sr905-0";

export function vertices(item) {
  if (!item?.solid || item.yaw !== 0 || item.terrain?.columns !== 2 ||
      item.terrain.surface !== "firm" || item.terrain.traffic !== "two-way")
    throw Error("Expected an unrotated two-way pavement grid");
  validateTerrain(item.terrain);
  return item.terrain.points.map(p=>p.map((v,i)=>item.position[i]+v*item.size[i]));
}

function edgeError(a,b) {
  return Math.max(...a.map((p,j)=>Math.hypot(...p.map((v,i)=>v-b[j][i]))));
}

export function matchTerminal(western,eastern,keepWest,mode) {
  const west = vertices(western), east = vertices(eastern);
  const a = west.slice(-2), b = east.slice(0,2);
  const center = row => row[0].map((v,i)=>(v+row[1][i])/2);
  if (edgeError([center(a)],[center(b)])>.005)
    throw Error("Detached or stacked SR 905 terminals");
  const across = row => row[1].map((v,i)=>v-row[0][i]);
  const u = across(a), v = across(b);
  if (u[0]*v[0]+u[2]*v[2]<=0 || Math.abs(Math.hypot(...u)-Math.hypot(...v))>.005)
    throw Error("Incompatible SR 905 terminal widths or orientation");
  const source = keepWest ? eastern : western;
  const points = keepWest ? [...a,...east.slice(2)] : [...west.slice(0,-2),...b];
  const patch = trialRibbon(source,points,mode);
  const result = vertices(patch);
  const seamM = keepWest ? edgeError(a,result.slice(0,2)) : edgeError(result.slice(-2),b);
  const farM = keepWest ? edgeError(east.slice(-2),result.slice(-2)) : edgeError(west.slice(0,2),result.slice(0,2));
  const bytesDelta = Buffer.byteLength(JSON.stringify(patch.terrain.points)) -
    Buffer.byteLength(JSON.stringify(source.terrain.points));
  return {patch,seamM,farM,bytesDelta};
}

export function trialRibbon(source,points,mode) {
  if (!["exact","packed","anchored"].includes(mode)) throw Error("Unknown precision mode");
  const rows = [];
  for (let i=0; i<points.length; i+=2) rows.push(points.slice(i,i+2));
  const patch = terrainPatch(source.id,source.name,rows,source.color,"terrain-grid","firm");
  patch.terrain.traffic = source.terrain.traffic;
  // Match binationalRoads' metric and normalized precision separately.
  if (mode==="packed") {
    for (const key of ["position","size"]) patch[key] = patch[key].map(v=>+v.toFixed(3));
    patch.terrain.points = patch.terrain.points.map(p=>p.map(v=>+v.toFixed(5)));
  } else if (mode==="anchored") {
    // Enclose each axis on a millimetre grid before encoding. Preserve
    // the world coordinates of BOTH terminal rows, including the far join.
    for (let i=0; i<3; i++) {
      const axis = points.map(p=>p[i]);
      const lo = Math.floor(Math.min(...axis)*1000), hi = Math.ceil(Math.max(...axis)*1000);
      const start = i===1 ? lo : Math.round((lo+hi)/2);
      const span = i===1 ? hi-lo : 2*Math.max(hi-start,start-lo);
      patch.position[i] = start/1000;
      patch.size[i] = Math.max(20,span)/1000;
    }
    patch.terrain.points = points.map((p,j)=>p.map((v,i)=>
      +((v-patch.position[i])/patch.size[i]).toFixed(j<2 || j>=points.length-2 ? 9 : 5)));
  } else {
    // Isolate edge alignment before terrainPatch rounds normalized vertices.
    patch.terrain.points = points.map(p=>p.map((v,i)=>(v-patch.position[i])/patch.size[i]));
  }
  vertices(patch);
  return patch;
}

function terminalRoutes(objects,ramp,west) {
  const {lanes} = buildDrivingMap(objects);
  const routes = [];
  for (const lane of lanes) {
    if (lane.road===ramp) routes.push({kind:"run",ids:[ramp],points:[lane.start,lane.end]});
    for (const j of lane.next) {
      const target = lanes[j], ids = [lane.road,target.road];
      const kind = ids.includes(ramp) ? "turn" : ids.includes(west) && ids.includes(east) ? "through" : null;
      if (kind) {
        const points=[lane.end,...laneTurn(lane,target)];
        const i5=kind==="turn" && ids.some(id=>id==="bi-i5-0-1" || id==="bi-i5-1-0");
        routes.push({kind,ids,points,approach:i5 ? [lane.start,...points,target.end] : undefined});
      }
    }
  }
  if (routes.filter(r=>r.approach).length!==4 || routes.filter(r=>r.kind==="through").length!==2 || routes.filter(r=>r.kind==="turn").length!==8 ||
      routes.filter(r=>r.kind==="run").length!==2)
    throw Error("Missing SR 905 GPS links");
  return routes;
}

export async function terminalTrial({objects}=binationalRoads()) {
  await RAPIER.init();
  const {ramp,other:west} = reviewFootprint(objects);
  const pavement = new Map(objects.filter(o=>o.solid && o.terrain?.traffic && o.id!==ramp).map(o=>[o.id,o]));
  const routes = terminalRoutes(objects,ramp,west);
  const w = pavement.get(west), e = pavement.get(east);
  function measure(name,{patch,seamM,farM,bytesDelta=0}) {
    const surface = id => id===patch?.id ? patch : pavement.get(id);
    const {commonM2} = compareFootprints(surface(west),surface(east));
    const world = makeWorld({objects:[...pavement.keys()].map(surface)});
    try {
      const movements = routes.map(({kind,ids,points,approach})=>{
        const owners = [...new Set(ids.map(id=>id===ramp ? west : id))];
        const {tracks} = reviewRampRun(owners.map(surface),points);
        const gapM = tracks.gaps.reduce((sum,g)=>sum+g.lengthM,0);
        const {probes,missing,maxErrorM,worst,maxCoverM,center} = screenTracks(world,points,owners,{compareCenter:true});
        let join;
        if (approach && name.endsWith("-anchored")) {
          join=compareConnector(owners.map(surface),approach);
          for (const step of join.steps) step.rapier=probeStep(world,owners,step);
        }
        return {kind,ids,join,from:points[0],to:points.at(-1),owners,gapM,maxStepM:tracks.maxStepM,gaps:tracks.gaps,steps:tracks.steps,
          rapier:{probes,missing,maxErrorM,worst,maxCoverM,center}};
      });
      return {name,seamM,farM,bytesDelta,commonM2,movements};
    } finally {
      world.free();
    }
  }
  const trials = [measure("shared",{seamM:edgeError(vertices(w).slice(-2),vertices(e).slice(0,2)),farM:0})];
  for (const keepWest of [true,false]) for (const mode of ["exact","packed","anchored"]) {
    const name = (keepWest ? "keep-west-" : "keep-east-")+mode;
    trials.push(measure(name,matchTerminal(w,e,keepWest,mode)));
  }
  return {basis:"synthetic_common_terminal",ramp,west,east,trials};
}

export function clearApproaches(trial) {
  const joins=trial.movements.filter(m=>m.join);
  return joins.length===4 && joins.every(({join})=>!join.steps.length &&
    join.projected.clearance?.length===2 && join.projected.clearance.every(c=>c.marginM>0));
}

if (process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const report = await terminalTrial();
  console.log(JSON.stringify(report,null,2));
  // Default screens terminal edges only. Full approaches have a separate gate.
  const strict=process.argv.includes("--strict-joins");
  if (!report.trials.some(t=>t.name.endsWith("-anchored") && t.seamM<=1e-5 && t.farM<=1e-5 &&
    (!strict || clearApproaches(t)) &&
    t.movements.every(m=>!m.gaps.length && !m.steps.length && !m.rapier.missing && !m.rapier.center.missing))) process.exitCode = 1;
}
