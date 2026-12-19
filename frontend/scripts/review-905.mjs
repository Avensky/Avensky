// Offline comparison of the generated connector with its own GPS and collision data.
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import RAPIER from "@dimforge/rapier3d-compat";
import { binationalRoads } from "../src/worldBuilder/roads/binationalRoads.ts";
import { roadGrade, pathProfile, reviewGradeLimit } from "../src/worldBuilder/roads/regionalRoadNetwork.ts";
import { buildDrivingMap, interpolate, laneTurn } from "../src/navigation/lanes/drivingLanes.ts";
import { reviewRampRun } from "./ramp-end-seam.mjs";
import { makeWorld } from "../tests/fixtures/threeCityCollisionWorld.mjs";

const connector = "i5-905-ramp";
const sections = ["i5-0","i5-1","sr905-west","sr905",connector];
function road(id) {
  const section = /^bi-(.+)-\d+$/.exec(id)?.[1];
  return sections.includes(section) ? section : undefined;
}
function round(n) {
  if (!Number.isFinite(n)) throw Error("Invalid comparison measurement");
  return Number(n.toFixed(4));
}

export function approachGrades({id, points}) {
  const limit = reviewGradeLimit(id === connector ? "motorway_link" : "motorway");
  let station = 0, previous;
  const steep = [];
  let maxChange = 0;
  for (let i=1; i<points.length; i++) {
    const a = points[i-1], b = points[i], grade = roadGrade(a,b);
    if (!Number.isFinite(grade)) throw Error("Invalid grade on "+id);
    const end = station + Math.hypot(b[0]-a[0], b[2]-a[2]);
    const signed = Math.sign(b[1]-a[1])*grade;
    if (previous !== undefined) maxChange = Math.max(maxChange, Math.abs(signed-previous));
    if (grade > limit + 1e-5)
      steep.push({fromM:round(station), toM:round(end), percent:round(100*signed)});
    previous = signed;
    station = end;
  }
  const profile = pathProfile(points);
  return {id, lengthM:round(station), maxPercent:round(100*profile.maxGrade),
    maxChangePoints:round(100*maxChange), steep};
}

// Screen two synthetic track offsets on the exact laneTurn polyline used by
// navigation. Keep only the two participating ribbons. A crossing road or
// the ground underneath must not conceal a hole in this movement.
export function screenTracks(world, points, ids, {compareCenter=false}={}) {
  // The zero offset runs first at each station. Count it separately so
  // the two original track totals and their missing-support gate stay fixed.
  const offsets = compareCenter ? [0,-.85,.85] : [-.85,.85];
  const center = {probes:0,missing:0,maxErrorM:0};
  let centerHit;
  let probes=0, missing=0, maxErrorM=0, maxOverlapM=0, worst, firstMissing;
  const otherSupport={}, coveredBy={};
  let maxCoverM=0, worstCover;
  let unsupported=0, firstUnsupported;
  for (let i=1; i<points.length; i++) {
    const a=points[i-1], b=points[i], dx=b.x-a.x, dz=b.z-a.z;
    const length=Math.hypot(dx,dz), steps=Math.ceil(length/.25);
    if (!Number.isFinite(length) || length<1e-6) throw Error("Degenerate lane span");
    for (let j=0; j<=steps; j++) for (const lateral of offsets) {
      const point=interpolate(a,b,j/steps);
      const x=point.x-lateral*dz/length, z=point.z+lateral*dx/length;
      const ray=new RAPIER.Ray({x,y:point.y+1,z},{x:0,y:-1,z:0});
      const heights=[], owners=[];
      for (const id of ids) {
        const hit=world.castRayAndGetNormal(ray,2,true,undefined,undefined,undefined,undefined,
          collider=>collider.parent().userData.id===id);
        if (hit?.normal.y>.85) {
          heights.push(point.y+1-hit.toi);
          owners.push(id);
        }
      }
      if (lateral===0) {
        center.probes++;
        centerHit = null;
        if (!heights.length) center.missing++;
        else {
          const y=Math.max(...heights);
          centerHit={y,owner:owners[heights.indexOf(y)]};
          center.maxErrorM=Math.max(center.maxErrorM,round(Math.abs(y-point.y)));
        }
        continue;
      }
      probes++;
      if (!heights.length) {
        missing++;
        const other=world.castRayAndGetNormal(ray,2,true);
        if (other?.normal.y>.85) {
          const id=other.collider.parent().userData.id;
          otherSupport[id]=(otherSupport[id] ?? 0)+1;
        } else {
          unsupported++;
          firstUnsupported ??= {x:round(x),z:round(z),expectedY:round(point.y)};
        }
        firstMissing ??= {x:round(x),z:round(z),expectedY:round(point.y)};
        continue;
      }
      const high=Math.max(...heights), error=Math.abs(high-point.y);
      // Count a foreign deck above valid support separately from a gap.
      // Ignore coplanar ties, where collider ordering can vary.
      const top=world.castRayAndGetNormal(ray,2,true);
      if (top?.normal.y>.85) {
        const id=top.collider.parent().userData.id;
        const y=point.y+1-top.toi, rise=y-high;
        if (!ids.includes(id) && rise>1e-5) {
          coveredBy[id]=(coveredBy[id]??0)+1;
          if (rise>maxCoverM) {
            maxCoverM=rise;
            worstCover={id,x:round(x),z:round(z),lateral,ownerY:round(high),coverY:round(y)};
          }
        }
      }
      if (error>maxErrorM || (compareCenter && !worst)) {
        maxErrorM=error;
        worst={x:round(x),z:round(z),expectedY:round(point.y),surfaceY:round(high)};
        if (compareCenter) center.atWorstTrack = {
          x:round(point.x),z:round(point.z),lateral,trackOwner:owners[heights.indexOf(high)],
          centerOwner:centerHit?.owner ?? null,
          centerMinusGpsM:centerHit ? round(centerHit.y-point.y) : null,
          trackMinusCenterM:centerHit ? round(high-centerHit.y) : null,
        };
      }
      maxOverlapM=Math.max(maxOverlapM, high-Math.min(...heights));
    }
  }
  return {...(compareCenter ? {center} : {}),probes,missing,otherSupport,coveredBy,maxCoverM:round(maxCoverM),worstCover,firstMissing,unsupported,firstUnsupported,maxErrorM:round(maxErrorM),worst,maxOverlapM:round(maxOverlapM)};
}

// Check the actual top collider on each side, without filtering to the
// predicted winner. Probe deltas include a short stretch of road grade.
export function probeStep(world, ids, step) {
  const originY=Math.max(step.before.y,step.after.y)+1;
  function surface({probe}) {
    const ray=new RAPIER.Ray({...probe,y:originY},{x:0,y:-1,z:0});
    const hit=world.castRayAndGetNormal(ray,2,true,undefined,undefined,undefined,undefined,
      collider=>ids.includes(collider.parent().userData.id));
    const top=world.castRayAndGetNormal(ray,2,true);
    const other=top?.collider.parent().userData.id;
    const overlying=top && !ids.includes(other) ? {id:other,y:originY-top.toi} : undefined;
    return hit?.normal.y>.85 ? {id:hit.collider.parent().userData.id,y:originY-hit.toi,overlying} : null;
  }
  const before=surface(step.before), after=surface(step.after);
  return {before,after,deltaM:before && after ? after.y-before.y : null};
}

export async function review905(built=binationalRoads()) {
  await RAPIER.init();
  const {lanes}=buildDrivingMap(built.objects);
  const pavement=built.objects.filter(o=>road(o.id) && o.terrain?.traffic);
  const surfaces=new Map(pavement.map(item=>[item.id,item]));
  const world=makeWorld({objects:pavement});
  const movements=[], tracks=[];
  try {
    for (const lane of lanes) {
      const from=road(lane.road);
      if (from===connector) tracks.push({
        id:lane.road, exits:lane.next.map(i=>lanes[i].road),
        ...screenTracks(world,[lane.start,lane.end],[lane.road])
      });
      for (const next of lane.next) {
        const target=lanes[next], to=road(target.road);
        if (from!==connector && to!==connector) continue;
        const points=[lane.end,...laneTurn(lane,target)], ids=[lane.road,target.road];
        const {tracks:continuous}=reviewRampRun(ids.map(id=>surfaces.get(id)),points);
        for (const step of continuous.steps) step.rapier=probeStep(world,ids,step);
        movements.push({from:lane.road,to:target.road,continuous,...screenTracks(world,points,ids)});
      }
    }
    const grades=sections.map(id=>approachGrades(built.paths.find(p=>p.id===id)));
    const traffic=pavement.filter(o=>road(o.id)===connector).map(o=>o.terrain.traffic);
    return {basis:"generated_game_geometry",traffic,grades,tracks,movements};
  } finally {
    world.free();
  }
}

// Isolate the effect of direction on the existing ribbon. Reversing all
// vertices reverses station order AND swaps edges, preserving mesh winding.
export async function directionTrial(reverse) {
  const built=binationalRoads();
  const ribbons=built.objects.filter(o=>road(o.id)===connector && o.terrain?.traffic);
  if (ribbons.length!==1 || ribbons[0].terrain.columns!==2) throw Error("Review connector topology");
  const terrain=ribbons[0].terrain;
  terrain.traffic="one-way";
  if (reverse) terrain.points.reverse();
  const {tracks,movements}=await review905(built);
  return {basis:"synthetic_direction_only", towards:reverse ? "I-5" : "SR 905",tracks,movements};
}

if (process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const report=await review905();
  if (process.argv[2]==="--compare-directions")
    report.trials=[await directionTrial(false),await directionTrial(true)];
  console.log(JSON.stringify(report,null,2));
  if (!report.tracks.length || !report.movements.length || report.grades.some(g=>g.steep.length) ||
      report.movements.some(m=>m.continuous.gaps.length || m.continuous.maxStepM>1e-5) ||
      [...report.tracks,...report.movements].some(r=>r.missing)) process.exitCode=1;
}
