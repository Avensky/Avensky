// Run offline under Node 24. Keep paint, native surface and planting
// coordinates on a single intersection schedule across rebuilds.
import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { buildPalmMedians, palmGrade } from "./src/worldBuilder/roads/palmMedians.ts";
import { buildPalmRainbow } from "./src/worldBuilder/roads/palmRainbow.ts";
import { buildPalmWalks } from "./src/worldBuilder/roads/palmWalks.ts";
import { buildPalmStreets } from "./src/worldBuilder/roads/palmStreets.ts";
import { buildPalmStation } from "./src/worldBuilder/roads/palmStation.ts";
import { buildPalmWest } from "./src/worldBuilder/roads/palmWest.ts";
import crossing from "../avenlab-server/src/world/palmCrossing.json" with {type:"json"};
import loop from "../avenlab-server/src/world/palmLoop.json" with {type:"json"};

const arg=process.argv[2]??"--check";
// Read a single editor recipe or a list. Export reusable pieces and
// traffic paths in block-local coordinates, never another playable map.
if(arg==="--streets") {
  if(!process.argv[3] || !process.argv[4]) throw Error("Supply a street recipe JSON file and a new output directory");
  const {buildStreetBlock}=await import("./src/worldBuilder/generation/streetBlock.ts");
  const {buildDrivingMap}=await import("./src/navigation/lanes/drivingLanes.ts");
  const input=JSON.parse(await readFile(process.argv[3],"utf8"));
  const list=Array.isArray(input)?input:[input];
  if(!list.length || list.length>100) throw Error("Choose 1–100 street recipes");
  const dir=resolve(process.argv[4]);
  for(const recipe of list)buildStreetBlock(recipe);
  await mkdir(dir);
  for(const [index,recipe] of list.entries()) {
    const {name,width,length,spaces,objects}=buildStreetBlock(recipe);
    const {lanes,junctions}=buildDrivingMap(objects);
    const data={name,recipe,width,length,spaces,objects,lanes,junctions};
    await writeFile(resolve(dir,"street-"+String(index+1).padStart(3,"0")+".json"),JSON.stringify(data)+"\n",{flag:"wx"});
    console.log(index+1,name,spaces,"parking spaces",lanes.length,"directed lane segments");
  }
} else {
  const check=arg==="--check";
  const folder=check?fileURLToPath(new URL("../avenlab-server/src/world/",import.meta.url)):resolve(arg);
  const west=buildPalmWest(crossing.stations[0]);
  const streets=buildPalmStreets(west);
  const blocks={
    palmStation:buildPalmStation(crossing),
    palmStreets:streets,
    palmWest:west,
    palmMedians:buildPalmMedians(west),
    palmWalks:buildPalmWalks(west,crossing,loop,streets),
    palmRainbow:buildPalmRainbow(),
  };
  // Measure each ordinary block on both carriageways. The interchange and
  // beach split have their own directed guides and are left in place.
  const {paths}=palmGrade(west);
  const ninth=west.junctions.find(j=>j.name==="9th");
  const stops=west.junctions.filter(j=>j.x>=ninth.x);
  const lanes=stops.slice(1).flatMap((j,i)=>paths(stops[i].x,j.x));
  assert.ok(lanes.every(l=>Number.isFinite(l.length) && l.length>0));
  if(!check) await mkdir(folder,{recursive:true});
  for(const [name,data] of Object.entries(blocks)) {
    const file=resolve(folder,name+".json");
    if(check) assert.deepEqual(JSON.parse(await readFile(file,"utf8")),data,"Stale street geometry in "+name);
    else {
      const json=JSON.stringify(data);
      await writeFile(file,(name==="palmWest"?json.replace(/([}\]]),(?=[{\[])/g,"$1,\n"):json)+"\n");
    }
  }
  console.log(lanes.length,"through-lane segments from Saturn to 9th,",
    lanes.reduce((sum,l)=>sum+l.length,0).toFixed(1),"lane metres on the current grades");
  console.log(check?"Verified":"Built",west.junctions.length+blocks.palmStation.junctions.length,"Palm junctions, one level crossing,",blocks.palmMedians.beds.length,
    "islands and",blocks.palmWalks.rows.length,"walks plus Rainbow and the beach branch");
}
