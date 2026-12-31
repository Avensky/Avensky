// Node 24, using the same generators as Garage > World Editor > Real streets.
// Exclusive output protects earlier drafts and contains no personal locations.
import { estimateStrandGrade } from "./src/worldBuilder/roads/strandGrade.ts";
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { buildRegisteredStreets, streetDefaults } from "./src/worldBuilder/roads/registeredStreets.ts";
import { checkLiveDistrict } from "./src/worldBuilder/generation/liveDistrict.ts";

const [, , directory, file] = process.argv;
if (!directory) throw Error("Pass a new output folder and optionally a recipe.json file.");
const recipe = file ? JSON.parse(readFileSync(file,"utf8")) : streetDefaults;
const {layout,sector,sections,audit,junctions} = buildRegisteredStreets(recipe);
const report = checkLiveDistrict(layout,"Barrio Logan streets and the SR-75 deck · 1:1 update");
const strand=estimateStrandGrade();
console.log("Silver Strand",strand.qa);
mkdirSync(directory);
for (const [name,value] of Object.entries({
  "strand-grade":strand, layout, recipe, sections, inventory:sector.inventory, "street-checks":audit, "road-triangles":sector.roadTriangles
})) writeFileSync(join(directory,name+".json"),JSON.stringify(value)+"\n",{flag:"wx"});
for(const [name,value] of [["paint",sector.paint],["surface",sector.surface]])
  writeFileSync(join(directory,name+".bin"),new Uint8Array(value),{flag:"wx"});
console.log({junctions, ...report});
console.table(audit);
