// Synthetic at-grade comparison only. Keep the original navigation paths.
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import RAPIER from "@dimforge/rapier3d-compat";
import { makeWorld } from "../tests/fixtures/threeCityCollisionWorld.mjs";
import { binationalRoads } from "../src/worldBuilder/roads/binationalRoads.ts";
import { buildDrivingMap, laneTurn } from "../src/navigation/lanes/drivingLanes.ts";
import { compareFootprints, reviewFootprint } from "./905-footprint.mjs";
import { matchTerminal, trialRibbon, vertices } from "./905-terminal-trial.mjs";
import { sharedRibbonProfile, connectorProfile, compareConnector, reviewRampRun } from "./ramp-end-seam.mjs";
import { screenTracks } from "./review-905.mjs";

const south="bi-i5-0-1", north="bi-i5-1-0", east="bi-sr905-0";
const mix=(a,b,t)=>a.map((v,i)=>v+t*(b[i]-v));
const width=([a,b])=>Math.hypot(a[0]-b[0],a[2]-b[2]);

export function flatApron(s,n,w,fraction) {
  const a=vertices(s), b=vertices(n), c=vertices(w);
  const end=a.slice(-2), start=b.slice(0,2);
  const mid=mix(...end,.5), next=mix(...start,.5);
  if (Math.hypot(...mid.map((v,i)=>v-next[i]))>.005 ||
      [...end,...start].some(p=>Math.abs(p[1]-mid[1])>.005) ||
      Math.abs(width(end)-width(start))>.005 || !(fraction>0 && fraction<1))
    throw Error("Incompatible I-5 landing");
  // Preserve the northern edge and reject opposed headings.
  const joint=end.map((p,i)=>mix(p,start[i],.5));
  if (width(joint)<.9*width(end)) throw Error("Incompatible I-5 headings");
  const flat=([x,,z])=>[x,mid[1],z];
  const edge=start.map(flat);
  const row=(from,to,t)=>from.map((p,i)=>flat(mix(p,to[i],t)));
  // Retain the outer rows and let the adjacent cells take up the rise.
  const approach=row(end,a.slice(-4,-2),.3);
  const departure=row(start,b.slice(2,4),.3);
  const entry=c.slice(-4,-2).map(flat), exit=row(entry,c.slice(-2),fraction);
  return [
    trialRibbon(s,[...a.slice(0,-2),...approach,...edge],"exact"),
    trialRibbon(n,[...edge,...departure,...b.slice(2)],"exact"),
    trialRibbon(w,[...c.slice(0,-4),...entry,...exit,...c.slice(-2)],"exact"),
  ];
}

// Tangents of the directed lanes, independent of any vertical correction.
function headingChange(points) {
  const direction=(a,b)=>Math.atan2(b.z-a.z,b.x-a.x);
  const angle=direction(...points.slice(-2))-direction(...points.slice(0,2));
  return Math.abs(Math.atan2(Math.sin(angle),Math.cos(angle)))*180/Math.PI;
}

export function apronSurfaces(pavement,west,keepWest,fraction) {
  const w=pavement.get(west), e=pavement.get(east);
  const surfaces=new Map(pavement);
  const {patch}=matchTerminal(w,e,keepWest,"anchored");
  surfaces.set(patch.id,patch);
  const get=id=>surfaces.get(id);
  if (fraction) for (const item of flatApron(get(south),get(north),get(west),fraction))
    surfaces.set(item.id,item);
  return surfaces;
}

export async function apronTrial({objects}=binationalRoads()) {
  await RAPIER.init();
  const {ramp,other:west}=reviewFootprint(objects);
  const pavement=new Map(objects.filter(o=>o.solid && o.terrain?.traffic && o.id!==ramp).map(o=>[o.id,o]));
  const {lanes}=buildDrivingMap(objects);
  const ids=[south,north,ramp];
  const routes=[], terminal=[];
  for (const lane of lanes) for (const j of lane.next) {
    const target=lanes[j];
    const roads=[lane.road,target.road];
    if (lane.road===target.road) continue;
    const i5=roads.every(id=>ids.includes(id));
    if (!i5 && !roads.every(id=>[west,ramp,east].includes(id))) continue;
    (i5 ? routes : terminal).push({roads,owners:[...new Set(roads.map(id=>id===ramp ? west : id))],
      points:[lane.start,lane.end,...laneTurn(lane,target),target.end]});
  }
  if (routes.length!==6 || new Set(routes.map(r=>r.roads.join())).size!==6)
    throw Error("Expected four connector turns and both I-5 continuations");
  if (terminal.length!==6 || new Set(terminal.map(r=>r.roads.join())).size!==6)
    throw Error("Expected four terminal turns and both SR 905 continuations");
  function measure(keepWest,fraction) {
    const surfaces=apronSurfaces(pavement,west,keepWest,fraction);
    const get=id=>surfaces.get(id);
    const overlaps=[south,north].map(id=>compareFootprints(get(west),get(id)));
    const world=makeWorld({objects:[...surfaces.values()]});
    try {
      const movements=routes.map(({roads,owners,points})=>{
        const pair=owners.map(get);
        const {tracks}=reviewRampRun(pair,points);
        const rapier=screenTracks(world,points,owners,{compareCenter:true});
        // No axle interpolation across a missing centerline.
        const join=rapier.center.missing ? null : compareConnector(pair,points);
        return {roads,owners,tracks,join,rapier};
      });
      const trial={keepWest,fraction,overlaps,movements};
      if (continuousApron(trial)) {
        trial.projections=[...routes,...terminal].map(({roads,owners,points})=>{
          const pair=owners.map(get);
          const profile=pair.length===1 ? sharedRibbonProfile(pair[0],points) : connectorProfile(pair,points);
          const rapier=screenTracks(world,profile.points,owners,{compareCenter:true});
          const {tracks}=reviewRampRun(pair,profile.points);
          return {roads,owners,sourcePath:points,headingChangeDeg:headingChange(points),
            rapier,tracks,clearance:profile.clearance};
        });
      }
      return trial;
    } finally {
      world.free();
    }
  }
  return {basis:"synthetic_flat_apron",trials:[true,false].flatMap(side=>[0,.5,.52].map(f=>measure(side,f)))};
}

// Static support only. GPS height error remains visible even on a continuous deck.
export function continuousApron({overlaps,movements}) {
  return overlaps.length===2 && overlaps.every(o=>o.commonM2>0 &&
    o.otherMinusRampM.every(delta=>Math.abs(delta)<=1e-5)) &&
    movements.length===6 && movements.every(({tracks,join,rapier})=>
      !tracks.gaps.length && !tracks.steps.length && !rapier.missing &&
      !rapier.center.missing && !rapier.maxCoverM && join && !join.steps.length &&
      join.projected.clearance?.length===2 && join.projected.clearance.every(c=>c.marginM>0));
}

// A projected center must match static support to 0.1 mm at report precision.
// This is a vertical consistency check only, including for reversal candidates.
export function supportedProjection({tracks,rapier,clearance}) {
  return !tracks.gaps.length && !tracks.steps.length && !rapier.missing && !rapier.maxCoverM &&
    !rapier.center.missing && rapier.center.maxErrorM<=.0001 &&
    clearance.length===2 && clearance.every(c=>c.marginM>0);
}

export function supportedProjections({projections}) {
  return projections?.length===12 && projections.every(supportedProjection);
}

if (process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const report=await apronTrial();
  console.log(JSON.stringify(report,null,2));
  if (![true,false].every(side=>report.trials.some(t=>
    t.keepWest===side && t.fraction && continuousApron(t) && supportedProjections(t)))) process.exitCode=1;
}
