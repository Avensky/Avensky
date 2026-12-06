import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { districtPlaces } from "../src/navigation/lanes/districtPlaces.ts";
import { drivingDirections } from "../src/navigation/lanes/drivingDirections.ts";
import { liveDrivingMap } from "../src/navigation/lanes/liveDrivingMap.ts";
import { installedMapDefinitions } from "../src/store/selection/worldCatalogCore.ts";
import { mapExport, parseMapText } from "../src/worldBuilder/document/mapDocument.ts";
import { lakeMap } from "../src/worldBuilder/generation/lakeAster.ts";

const id = "west_ridge_waterfront";
const title = "West Ridge Waterfront";
const filename = id + "_colliders.json";
const read = path => readFile(new URL(path, import.meta.url), "utf8");
const source = "../../avenlab-server/src/assets/blocks/" + filename;

test("West Ridge Waterfront is installed in the picker with the same playable map as the server", async () => {
  const [server, served, manifest, baked] = await Promise.all([
    read(source), read("../public/world-builder/" + filename),
    read("../public/world-builder/catalog.json"), read("../src/store/selection/generated/maps.json"),
  ]);
  const catalog = JSON.parse(manifest);
  const entry = catalog.maps.find(map => map.map_id === id);
  assert.equal(entry.file, filename);
  assert.equal(entry.sha256, createHash("sha256").update(served).digest("hex"));
  assert.equal(served, server);
  const selection = installedMapDefinitions(catalog).find(row => row.id === id);
  assert.equal(selection.name, title);
  assert.deepEqual(JSON.parse(baked).find(row => row.id === id), selection);

  const doc = parseMapText(server, id);
  const layout = doc.authored_layout;
  assert.equal(layout.title, title);
  assert.equal(layout.map_id, id);
  assert.equal(layout.base, "replace");
  assert.equal(layout.objects.length, 825);
  assert.equal(layout.objects.filter(o => o.piece.startsWith("stage-tree-")).length, 225);
  assert.equal(layout.groups.length, 11);
  assert.ok(layout.groups.some(group => group.id === "west-ridge-library-square"));
  assert.equal(layout.objects.find(o => o.id === "waterfront-big-e")?.piece, "big-e-docked");
  assert.deepEqual(layout.spawns.map(spawn => spawn.team).sort(), ["blue", "red"]);
  const exported = parseMapText(mapExport(lakeMap(layout, entry.desc)), id);
  assert.deepEqual(exported.authored_layout, layout);
  assert.deepEqual(exported.team_spawns, doc.team_spawns);
  assert.ok(Buffer.byteLength(JSON.stringify({type:"social_request", action:"editor_apply", document:doc})) < 1024 * 1024);
});

test("the installed waterfront routes between the ship, civic services and both libraries, including a ridge detour", async () => {
  const world = parseMapText(await read(source), id);
  function routeToShip(closedRoad) {
    const graph = liveDrivingMap(world, closedRoad, 0, 0);
    const places = districtPlaces(graph);
    const place = id => places.find(p => p.placeId === id);
    const ship = place("waterfront-big-e");
    for (const id of ["geo-block-2-landmark", "waterfront-hospital", "waterfront-clinic", "waterfront-fire",
      "waterfront-police", "waterfront-library", "waterfront-fuel", "waterfront-gardens",
      "waterfront-harbor-tower", "west-ridge-library"]) {
      const destination = place(id);
      assert.ok(destination, id);
      assert.ok(drivingDirections(graph, ship, undefined, destination)?.length > 1, id);
      assert.ok(drivingDirections(graph, destination, undefined, ship)?.length > 1, id);
    }
    const points = drivingDirections(graph, place("west-ridge-library"), undefined, ship);
    return points.slice(1).reduce((total, p, i) =>
      total + Math.hypot(p.x - points[i].x, p.y - points[i].y, p.z - points[i].z), 0);
  }
  assert.ok(routeToShip("west-ridge-harbor-road-0") > routeToShip(""),
    "Closing Harbor Ridge Drive must select the longer usable route back to the ship");
});
