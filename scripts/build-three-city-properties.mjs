import {readFile, writeFile} from "node:fs/promises";
import {parseMapDocument} from "../frontend/src/worldBuilder/document/mapDocument.ts";
import {threeCityBuildings} from "../frontend/src/worldBuilder/generation/threeCityBuildings.ts";
import {installThreeCityParking, threeCityParkingAssignment} from "../frontend/src/worldBuilder/generation/threeCityParking.ts";
import {installThreeCityStreetFood, threeCityStreetFood} from "../frontend/src/worldBuilder/generation/threeCityStreetFood.ts";

import {installThreeCityViaduct} from "../frontend/src/worldBuilder/generation/threeCityViaduct.ts";
import {threeCityParkingLots} from "../frontend/src/worldBuilder/generation/threeCityParkingLots.ts";

const mapPath = new URL("../avenlab-server/src/assets/blocks/american_three_cities_colliders.json", import.meta.url);
const csvPath = new URL("../docs/three-cities-building-directory.csv", import.meta.url);
const original = await readFile(mapPath, "utf8");
// A fresh source snapshot lets a maintainer rebuild the authored facilities
// after changing their design. Normal verification reads the installed map.
const sourceArg = process.argv.find(arg => arg.startsWith("--source="));
const map = JSON.parse(sourceArg ? await readFile(sourceArg.slice("--source=".length),"utf8") : original);
const oldLayout = map.authored_layout;
const names = new Map(threeCityBuildings(oldLayout).filter(b=>b.kind==="building").map(b => [b.id,b.name]));
const titled = {...oldLayout, objects:oldLayout.objects.map(o => names.has(o.id) ? {...o,name:names.get(o.id)} : o)};
const layout = installThreeCityViaduct(installThreeCityStreetFood(installThreeCityParking(titled)));
map.authored_layout = layout;
parseMapDocument(map);

// Keep the installed map's reviewable one-row-per-object format. Reuse the
// original number spelling (e.g. 0.0) on rows whose data is unchanged.
const originalRows = new Map();
for (const line of original.split("\n")) {
  if (!line.startsWith('      {"id":')) continue;
  const raw = line.trim().replace(/,$/,"");
  originalRows.set(JSON.stringify(JSON.parse(raw)),raw);
}
function keyedRows(object, depth) {
  const indent = "  ".repeat(depth);
  return Object.entries(object).map(([key,value]) => {
    const prefix = indent+JSON.stringify(key)+": ";
    if (key==="authored_layout") return prefix+"{\n"+keyedRows(value,depth+1)+"\n"+indent+"}";
    if (key==="objects" || key==="groups") {
      const lines = value.map(item => {
        const data = JSON.stringify(item);
        return indent+"  "+(originalRows.get(data) ?? data);
      });
      return prefix+"[\n"+lines.join(",\n")+"\n"+indent+"]";
    }
    return prefix+JSON.stringify(value);
  }).join(",\n");
}
const mapText="{\n"+keyedRows(map,1)+"\n}\n";

const columns = ["Address","Name","Site type","Use","Use source","District","Block","Player property","Required parking",
  "Built public lot","Public lot marked spaces","Assigned underground garage","Assigned bay","Garage entrance X","Garage entrance Z","Site X","Site Z","Placement ID"];
const lots = threeCityParkingLots(layout);
const rows = threeCityBuildings(layout).map(b => {
  const lot = lots.get(b.parkingGroupId);
  const spot = b.playerProperty ? threeCityParkingAssignment(layout.objects,b.id) : null;
  if (b.playerProperty && !spot) throw Error("Player property has no built parking bay: "+b.id);
  return [b.address,b.name,b.kind,b.role,b.useSource,b.district,b.blockId,b.playerProperty?"Yes":"No",b.parking.join(" / "),
    lot?.name,lot?.bays,spot?.garage,spot?.bayName,spot?.entrance[0],spot?.entrance[2],b.object.position[0],b.object.position[2],b.id];
});
for (const pitch of threeCityStreetFood(layout.objects)) {
  rows.push([pitch.block,pitch.name,"street-food pitch",pitch.buildingUse,"assigned",pitch.district,pitch.block,"No",pitch.parkingRequirement,
    "", "", "", "", "", "", pitch.position[0],pitch.position[2],pitch.id]);
}
rows.sort((a,b) => String(a[0]).localeCompare(String(b[0]),"en",{numeric:true}) || String(a[1]).localeCompare(String(b[1]),"en"));
const field = value => '"'+String(value ?? "").replaceAll('"','""')+'"';
const csv = [columns,...rows].map(row=>row.map(field).join(",")).join("\n")+"\n";

const checking = process.argv.includes("--check");
for (const [path, expected, existing] of [[mapPath,mapText,original],[csvPath,csv,await readFile(csvPath,"utf8").catch(e=>{
  if(e.code==="ENOENT") return null;
  throw e;
})]]) {
  if (existing === expected) continue;
  if (checking) throw Error("Outdated Three Cities output: "+path.pathname);
  await writeFile(path,expected);
}
const structures = rows.filter(row => row[2]==="building").length;
console.log(`${checking ? "Verified" : "Installed"} ${structures} buildings and ${rows.length-structures} facilities and pitches.`);
