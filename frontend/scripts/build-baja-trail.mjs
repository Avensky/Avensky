import { readFileSync,writeFileSync } from "node:fs";
import streets from "../../avenlab-server/src/world/palmStreets.json" with {type:"json"};
import {buildBajaTrail} from "../src/worldBuilder/roads/bajaTrail.ts";

const file=new URL("../../avenlab-server/src/world/bajaTrail.json",import.meta.url);
const plan=buildBajaTrail(streets);
const json=JSON.stringify(plan).replaceAll("]],[[","]],\n[[")+"\n";
if(process.argv.includes("--check")) {
  if(readFileSync(file,"utf8")!==json) throw Error("Regenerate the shared Baja trail after editing the source");
} else writeFileSync(file,json);
console.log(plan.rows.length,"sections,",plan.fill.length,"runout triangles,",plan.markers);
