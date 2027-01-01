// Run offline under Node 24. Keep paint, native surface and planting
// coordinates on a single intersection schedule across rebuilds.
import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { northExits } from "./src/worldBuilder/roads/lotExit.ts";
import { buildPalmMedians } from "./src/worldBuilder/roads/palmMedians.ts";
import { palmCorridor } from "./src/worldBuilder/roads/palmCorridor.ts";
import { buildPalmRainbow } from "./src/worldBuilder/roads/palmRainbow.ts";
import { buildPalmWalks } from "./src/worldBuilder/roads/palmWalks.ts";
import { buildPalmStreets } from "./src/worldBuilder/roads/palmStreets.ts";
import { buildPalmExit4 } from "./src/worldBuilder/roads/palmExit4.ts";
import { buildTrolleyStop } from "./src/worldBuilder/roads/trolleyStop.ts";
import { buildPalmWest } from "./src/worldBuilder/roads/palmWest.ts";
import crossing from "../avenlab-server/src/world/palmCrossing.json" with {type:"json"};
import loop from "../avenlab-server/src/world/palmLoop.json" with {type:"json"};

const arg=process.argv[2]??"--check";
// --trolley [recipe.json] prints one station block in the shared world.
const turnFile=new URL("../avenlab-server/tests/fixtures/palm-turns.json",import.meta.url);
if(arg==="--turns") {
  const {palmTurnGuides}=await import("./scripts/palm-turn-guides.mjs");
  const guides=palmTurnGuides();
  const rows=Object.entries(guides).map(([key,path])=>JSON.stringify(key)+":"+JSON.stringify(path));
  await writeFile(turnFile,"{\n"+rows.join(",\n")+"\n}\n");
  console.log("Built",rows.length,"native Palm turn guides");
} else if(arg==="--trolley") {
  const recipe=process.argv[3]?JSON.parse(await readFile(process.argv[3],"utf8")):{};
  console.log(JSON.stringify(buildTrolleyStop(recipe)));
} else if(arg==="--stream-grid") {
  const {measureStreetBlocks}=await import("./scripts/measure-street-blocks.mjs");
  console.log(JSON.stringify(measureStreetBlocks()));
} else if(arg==="--grid") {
  const {buildPalmGrid}=await import("./src/worldBuilder/roads/palmGrid.ts");
  const edits=process.argv[3]?JSON.parse(await readFile(process.argv[3],"utf8")):{};
  console.log(JSON.stringify(buildPalmGrid(edits),null,2));
} else if(arg==="--describe") {
  const {describeStreet}=await import("./src/worldBuilder/generation/streetDescription.ts");
  const {recipe,yaw,template:{width,length,spaces}}=describeStreet(process.argv.slice(3).join(" "));
  console.log(JSON.stringify({recipe,yaw,width,length,spaces},null,2));
} else if(arg==="--streets") {
  if(!process.argv[3] || !process.argv[4]) throw Error("Supply a street recipe JSON file and a new output directory");
  const {buildStreetBlock}=await import("./src/worldBuilder/generation/streetBlock.ts");
  const {describeStreet}=await import("./src/worldBuilder/generation/streetDescription.ts");
  const {buildDrivingMap}=await import("./src/navigation/lanes/drivingLanes.ts");
  const input=JSON.parse(await readFile(process.argv[3],"utf8"));
  const list=Array.isArray(input)?input:[input];
  if(!list.length || list.length>100) throw Error("Choose 1–100 street recipes");
  const dir=resolve(process.argv[4]);
  const plans=list.map(input=>{
    if(typeof input==="string") {
      const {recipe,yaw}=describeStreet(input);
      return {recipe,yaw};
    }
    buildStreetBlock(input);
    return {recipe:input};
  });
  await mkdir(dir);
  for(const [index,{recipe,yaw}] of plans.entries()) {
    const {name,width,length,spaces,objects}=buildStreetBlock(recipe);
    const {lanes,junctions}=buildDrivingMap(objects);
    const data={name,recipe,yaw,width,length,spaces,objects,lanes,junctions};
    await writeFile(resolve(dir,"street-"+String(index+1).padStart(3,"0")+".json"),JSON.stringify(data)+"\n",{flag:"wx"});
    console.log(index+1,name,spaces,"parking spaces",lanes.length,"directed lane segments");
  }
} else {
  const {buildPalmStation}=await import("./src/worldBuilder/roads/palmStation.ts");
  const check=arg==="--check" || arg==="--palm-lanes";
  const folder=check?fileURLToPath(new URL("../avenlab-server/src/world/",import.meta.url)):resolve(arg);
  const west=buildPalmWest(crossing.stations[0]);
  const streets=buildPalmStreets(west);
  const {paint,lamps,arrowGroups,walks,walkEnds,curbs,palmFreewayPavement,...palmExit4}=buildPalmExit4(crossing,streets);
  const blocks={
    palmStation:buildPalmStation(crossing),
    palmBenches:buildTrolleyStop().benches,
    palmStreets:streets,
    palmExit4,
    palmFreewayPavement,
    palmExit4Paint:{paint,lamps,arrowGroups,walks,walkEnds,curbs},
    palmWest:west,
    palmMedians:buildPalmMedians(west),
    palmWalks:buildPalmWalks(west,crossing,loop,streets),
    palmRainbow:buildPalmRainbow(west.sections),
  };
  const corridor=palmCorridor(west,blocks.palmStation);
  const lanes=corridor.blocks.flatMap(b=>b.lanes);
  if(!check) await mkdir(folder,{recursive:true});
  for(const [name,data] of Object.entries(blocks)) {
    const file=resolve(folder,name+".json");
    if(check) assert.deepEqual(JSON.parse(await readFile(file,"utf8")),data,"Stale street geometry in "+name);
    else {
      const json=JSON.stringify(data);
      await writeFile(file,(name==="palmWest" || name==="palmStreets"?json.replace(/([}\]]),(?=[{\[])/g,"$1,\n"):json)+"\n");
    }
  }
  if(check) {
    const {palmTurnGuides}=await import("./scripts/palm-turn-guides.mjs");
    const guides=palmTurnGuides();
    assert.deepEqual(JSON.parse(await readFile(turnFile,"utf8")),guides,
      "Refresh the native turn guides with node frontend/build-palm-blocks.mjs --turns");
    console.log("Verified",Object.keys(guides).length,"native Palm turn guides");
  }
  if(arg==="--palm-lanes") {
    console.log("Hollister to I-5 north  ·  2 east / 2 west");
    console.log("I-5 cross sections include ramp and turn lanes");
    console.table(corridor.fan);
    console.log("Saturn to 9th through lanes only");
    console.table(corridor.blocks.map(({from,to,east,west})=>({from,to,east,west})));
  }
  console.log("Hollister to 9th",corridor.west.length.toFixed(1),"m westbound,",corridor.east.length.toFixed(1),"m eastbound");
  console.log(lanes.length,"through-lane segments from Saturn to 9th,",
    lanes.reduce((sum,l)=>sum+l.length,0).toFixed(1),"lane metres on the current grades");
  console.log(check?"Verified":"Built",west.junctions.length+blocks.palmStation.junctions.length,"Palm junctions including 8th and Delaware,",
    northExits.length,"additional north approaches, one level crossing,",blocks.palmMedians.beds.length,
    "islands and",blocks.palmWalks.rows.length,"walks plus Rainbow and the beach branch");
}
