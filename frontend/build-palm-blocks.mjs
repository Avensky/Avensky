// Run offline under Node 24. Keep paint, native surface and planting
// coordinates on a single intersection schedule across rebuilds.
import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { buildPalmMedians } from "./src/worldBuilder/roads/palmMedians.ts";
import { buildPalmRainbow } from "./src/worldBuilder/roads/palmRainbow.ts";
import { buildPalmWalks } from "./src/worldBuilder/roads/palmWalks.ts";
import { buildPalmWest } from "./src/worldBuilder/roads/palmWest.ts";
import crossing from "../avenlab-server/src/world/palmCrossing.json" with {type:"json"};
import west from "../avenlab-server/src/world/palmWest.json" with {type:"json"};
import loop from "../avenlab-server/src/world/palmLoop.json" with {type:"json"};

const arg=process.argv[2]??"--check";
const check=arg==="--check";
const folder=check?fileURLToPath(new URL("../avenlab-server/src/world/",import.meta.url)):resolve(arg);
assert.deepEqual(buildPalmWest(crossing.stations[0]),west,"Rebuild the Palm junctions before baking their curbs");
const blocks={
  palmMedians:buildPalmMedians(),
  palmWalks:buildPalmWalks(west,crossing,loop),
  palmRainbow:buildPalmRainbow(),
};
if(!check) await mkdir(folder,{recursive:true});
for(const [name,data] of Object.entries(blocks)) {
  const file=resolve(folder,name+".json");
  if(check) assert.deepEqual(JSON.parse(await readFile(file,"utf8")),data,"Stale street geometry in "+name);
  else await writeFile(file,JSON.stringify(data)+"\n");
}
console.log(check?"Verified":"Built",west.junctions.length,"junctions,",blocks.palmMedians.beds.length,
  "islands and",blocks.palmWalks.rows.length,"walks plus Rainbow and the beach branch");
