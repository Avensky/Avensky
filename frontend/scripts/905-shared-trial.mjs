// Preserve generated GPS paths and vary only which collider owns the connector.
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { binationalRoads } from "../src/worldBuilder/roads/binationalRoads.ts";
import { buildDrivingMap, laneTurn } from "../src/navigation/lanes/drivingLanes.ts";
import { reviewFootprint } from "./905-footprint.mjs";
import { reviewRampRun } from "./ramp-end-seam.mjs";

export function sharedTrial({objects}=binationalRoads()) {
  const {ramp,other} = reviewFootprint(objects);
  const pavement = new Map(objects.filter(o=>o.solid && o.terrain?.traffic).map(o=>[o.id,o]));
  const {lanes} = buildDrivingMap(objects);
  const runs = [], turns = [];
  function compare(ids, points) {
    function measure(owner) {
      // A turn onto the western approach can collapse to a single owner.
      const owners = [...new Set(ids.map(id=>id===ramp ? owner : id))];
      const surfaces = owners.map(id=>{
        const item = pavement.get(id);
        if (!item) throw Error("Missing traffic collider "+id);
        return item;
      });
      const {tracks} = reviewRampRun(surfaces,points);
      const {gaps,maxStepM,steps} = tracks;
      return {owners,gapM:gaps.reduce((sum,g)=>sum+g.lengthM,0),gaps,maxStepM,steps};
    }
    return {ids,from:points[0],to:points.at(-1),installed:measure(ramp),shared:measure(other)};
  }
  for (const lane of lanes) {
    if (lane.road===ramp) runs.push(compare([ramp],[lane.start,lane.end]));
    for (const j of lane.next) {
      const target = lanes[j], ids = [lane.road,target.road];
      if (ids.includes(ramp)) turns.push(compare(ids,[lane.end,...laneTurn(lane,target)]));
    }
  }
  if (!runs.length || !turns.length) throw Error("No generated connector route");
  return {basis:"synthetic_collider_substitution",ramp,other,runs,turns};
}

if (process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const report = sharedTrial();
  console.log(JSON.stringify(report,null,2));
  if ([...report.runs,...report.turns].some(r=>r.shared.gaps.length || r.shared.steps.length))
    process.exitCode = 1;
}
