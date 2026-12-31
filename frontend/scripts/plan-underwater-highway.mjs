// A review fragment only. Do not write over an existing world, package,
// navigation catalog, private survey source or previous candidate.
import { readFileSync, writeFileSync } from "node:fs";
import { buildDrivingMap } from "../src/navigation/lanes/drivingLanes.ts";
import { colliderBox } from "../src/worldBuilder/generation/excavation.ts";
import { underwaterHighway } from "../src/worldBuilder/generation/underwaterHighway.ts";

const [source, recipe, output] = process.argv.slice(2);
if (!output) throw Error("Usage: node frontend/scripts/plan-underwater-highway.mjs world.json alignment.json fragment.json");
const world = JSON.parse(readFileSync(source,"utf8"));
const design = JSON.parse(readFileSync(recipe,"utf8"));
const layout = world.authored_layout ?? world;
const reserves = (design.reservations ?? []).map(({id,kind,position,size,yaw=0}) => {
  if (typeof id!=="string" || !id || !["water","reserved"].includes(kind) || !Number.isFinite(yaw) ||
    ![position,size].every(p=>Array.isArray(p) && p.length===3 && p.every(Number.isFinite)) ||
    size.some(v=>v<=0)) throw Error("Use named water or reserved boxes in local metres");
  const water = kind==="water";
  return colliderBox(id,water?"coastal-water-visual":"reserved",position,size,"#60878b",yaw,!water);
});
const result = underwaterHighway(layout, design, reserves);
const { lanes } = buildDrivingMap(result.objects);
const spans = result.objects.filter(o=>o.piece==="excavated-road").length;
if (lanes.length !== spans*4 || lanes.filter(l=>!l.next.length).length !== 4)
  throw Error("Road graph is disconnected");
const fragment = {map_id:layout.map_id, role:"review", ...result};
writeFileSync(output, JSON.stringify(fragment)+"\n",{flag:"wx",mode:0o600});
console.log(JSON.stringify({metres:result.length, mouths:result.mouths, spans, laneSegments:lanes.length}));
