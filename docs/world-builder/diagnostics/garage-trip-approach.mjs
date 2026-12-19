// Measure a reported horizontal chassis position in the frame of the incoming
// route segment. This is diagnostic arithmetic only; it does not move a vehicle.
import {readFileSync} from "node:fs";
import {resolve} from "node:path";
import {fileURLToPath} from "node:url";

export function measureApproach(waypoints, target, x, z) {
  if (!Number.isInteger(target) || target < 1 || target >= waypoints.length)
    throw Error("Select a target with a preceding route waypoint");
  const [a,b]=waypoints.slice(target-1,target+1);
  if (![x,z,a[0],a[2],b[0],b[2]].every(Number.isFinite))
    throw Error("Expected finite game X/Z coordinates");
  const dx=b[0]-a[0], dz=b[2]-a[2];
  const length=Math.hypot(dx,dz);
  if (!length) throw Error("Coincident waypoints have no horizontal approach direction");
  const ex=x-b[0], ez=z-b[2];
  return {
    target,
    horizontalDistanceM:Math.hypot(ex,ez),
    // Positive means beyond the target plane in the incoming travel direction.
    pastTargetM:(ex*dx+ez*dz)/length,
    crossTrackM:(ez*dx-ex*dz)/length,
  };
}

export function evaluateWaypoint(waypoints, target, x, z, radiusM=2) {
  if (!Number.isFinite(radiusM) || radiusM <= 0)
    throw Error("Waypoint radius must be a positive finite distance");
  if (target === 0) {
    const [point] = waypoints;
    if (!point || ![x,z,point[0],point[2]].every(Number.isFinite))
      throw Error("Expected finite game X/Z coordinates");
    const horizontalDistanceM=Math.hypot(x-point[0],z-point[2]);
    return {target,horizontalDistanceM,acquired:horizontalDistanceM < radiusM,
      reason:horizontalDistanceM < radiusM ? "radius" : null};
  }
  const approach=measureApproach(waypoints,target,x,z);
  const inRouteCorridor=Math.abs(approach.crossTrackM) < radiusM;
  const acquired=approach.horizontalDistanceM < radiusM ||
    (approach.pastTargetM >= 0 && inRouteCorridor);
  return {...approach,acquired,reason:acquired ?
    (approach.horizontalDistanceM < radiusM ? "radius" : "target-plane") : null};
}

if (process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const [file,revision,target,x,z]=process.argv.slice(2);
  if (!file || !/^[0-9a-f]{40}$/.test(revision) || [target,x,z].some(v=>!v?.trim()))
    throw Error("Supply route.json, native source SHA, target index, chassis X and chassis Z");
  const route=JSON.parse(readFileSync(file,"utf8"));
  if (route.revision!==revision) throw Error("Export the route from the native observation's revision");
  console.log(JSON.stringify({revision,mapBlob:route.mapBlob,bay:route.bay,
    ...evaluateWaypoint(route.waypoints,Number(target),Number(x),Number(z))},null,2));
}
