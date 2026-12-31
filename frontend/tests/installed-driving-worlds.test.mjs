import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
// Keep the large regional map checks in the same CI entry point as the other installed drives.
import "./mini-san-diego-geography.test.mjs";
import "./mini-san-diego-roads.test.mjs";
import "./mini-san-diego-places.test.mjs";
import "./installed-mini-san-diego-circuit.test.mjs";
import { liveCircuit, liveDrivingMap, parkingBays } from "../src/navigation/lanes/liveDrivingMap.ts";
import { installedMapDefinitions } from "../src/store/selection/worldCatalogCore.ts";
import { parseMapText } from "../src/worldBuilder/document/mapDocument.ts";
import { railCount } from "../src/worldBuilder/fences/railRuns.ts";
import { alpineCircuit } from "../src/worldBuilder/generation/alpineCircuit.ts";
import { checkLiveDistrict } from "../src/worldBuilder/generation/liveDistrict.ts";
import { mountainPass } from "../src/worldBuilder/generation/mountainPass.ts";
import { regionalDrive } from "../src/worldBuilder/generation/regionalDrive.ts";

const read = path => readFile(new URL(path, import.meta.url), "utf8");
const mountain = {seed:41, biome:"forest", levels:2, flicker:false};
const drives = [
  {id:"summit_crossing", name:"Summit Crossing", generate:() => mountainPass({...mountain, ridgeLoop:true}),
    circuit:"Summit Ridge Loop", distance:1668, bays:64},
  {id:"alpine_circuit", name:"Alpine Circuit", generate:() => alpineCircuit({...mountain, outerRidges:true, switchbacks:true, openForest:true}),
    circuit:"Alpine Circuit", distance:2808, bays:64},
  {id:"regional_drive", name:"Regional Drive", generate:() => regionalDrive("downtown"),
    circuit:"Regional Drive", distance:7144, bays:192},
];

for (const {id, name, generate, circuit, distance, bays} of drives) {
  test(`${name} ships the rebuilt editor layout, original start pads and drivable circuit`, async () => {
    const filename = `${id}_colliders.json`;
    const [server, client, catalogText, options] = await Promise.all([
      read("../../avenlab-server/src/assets/blocks/" + filename), read("../public/world-builder/" + filename),
      read("../public/world-builder/catalog.json"), read("../src/store/selection/generated/maps.json"),
    ]);
    const catalog = JSON.parse(catalogText);
    const entry = catalog.maps.find(map => map.map_id === id);
    assert.equal(entry?.file, filename);
    assert.equal(entry.sha256, createHash("sha256").update(server).digest("hex"));
    assert.equal(client, server);
    const selection = installedMapDefinitions(catalog).find(map => map.id === id);
    assert.equal(selection.name, name);
    assert.deepEqual(JSON.parse(options).find(map => map.id === id), selection);

    const document = parseMapText(server, id);
    const layout = document.authored_layout;
    assert.deepEqual(layout, {...generate(), map_id:id});
    assert.equal(document.schema_version, 2);
    assert.equal(layout.base, "replace");
    assert.equal(layout.ground, false);
    assert.equal(layout.repeat, false);
    assert.equal(layout.spawns.length, 2);
    assert.ok(checkLiveDistrict(layout, document.metadata.description).bytes <= 1024 * 1024);
    assert.ok(railCount(layout.objects) > 500);
    const network = liveDrivingMap(document, "", 0, 0);
    assert.equal(parkingBays(network).length, bays);
    const track = liveCircuit(network).track;
    assert.equal(track.name, circuit);
    assert.equal(Math.round(track.metres), distance);
  });
}
