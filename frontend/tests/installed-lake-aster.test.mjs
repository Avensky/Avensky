import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFile} from "node:fs/promises";
import test from "node:test";
import {districtPlaces} from "../src/navigation/lanes/districtPlaces.ts";
import {drivingDirections} from "../src/navigation/lanes/drivingDirections.ts";
import {liveDrivingMap} from "../src/navigation/lanes/liveDrivingMap.ts";
import {parseMapText} from "../src/worldBuilder/document/mapDocument.ts";
import {lakeAster, lakeDefault} from "../src/worldBuilder/generation/lakeAster.ts";
import {checkLiveDistrict} from "../src/worldBuilder/generation/liveDistrict.ts";

const read = path => readFile(new URL(path, import.meta.url), "utf8");

test("Free Drive serves the editable default lake with a reachable parking place from both starts", async () => {
  const file = "lake_aster_colliders.json";
  const [server,client,manifest] = await Promise.all([read("../../avenlab-server/src/assets/blocks/"+file),
    read("../public/world-builder/"+file), read("../public/world-builder/catalog.json")]);
  assert.equal(client,server);
  const entry = JSON.parse(manifest).maps.find(map=>map.map_id==="lake_aster");
  assert.equal(entry.name,"Lake Aster");
  assert.equal(entry.sha256,createHash("sha256").update(server).digest("hex"));
  const doc = parseMapText(server,"lake_aster"), layout=doc.authored_layout;
  assert.deepEqual(layout,{...lakeAster(lakeDefault),map_id:"lake_aster"});
  assert.ok(checkLiveDistrict(layout,doc.metadata.description).bytes <= 1024*1024);
  const graph = liveDrivingMap(doc,"",null,null);
  const destination = districtPlaces(graph).find(place=>place.name==="Lake Aster Overlook");
  assert.ok(destination?.parkingBayId);
  assert.equal(destination.category,"Parks");
  for (const {position:[x,y,z],yaw} of layout.spawns) {
    const route = drivingDirections(graph,{x,y,z},yaw*Math.PI/180,destination);
    assert.ok(route?.length>3);
    assert.ok(Math.hypot(route.at(-1).x-destination.x,route.at(-1).z-destination.z)<.1);
  }
});
