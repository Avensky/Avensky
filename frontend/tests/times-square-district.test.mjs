import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { worldPreviewShapes } from "../src/game/preview/worldPreviewGeometry.ts";
import { installedMapDefinitions, TIMES_SQUARE_MAP, visibleMapDefinitions } from "../src/store/selection/worldCatalogCore.ts";
import { parseMapDocument, withLayoutMap } from "../src/worldBuilder/document/mapDocument.ts";
import { sourceSpawns } from "../src/worldBuilder/document/spawnDocument.ts";
import { modelAsset } from "../src/worldBuilder/models/modelCatalog.ts";

const json = async path => JSON.parse(await readFile(new URL(path, import.meta.url), "utf8"));
const map = await json("../../avenlab-server/src/assets/blocks/times_square_colliders.json");
const survey = await json("../../avenlab-server/src/assets/models/times-square.json");

test("Times Square appears in the installed Sandbox and World Builder catalog when both staging and server support it", async () => {
  const installed = installedMapDefinitions(await json("../public/world-builder/catalog.json"));
  const visible = (ids, staging) => visibleMapDefinitions(installed, ids, staging).some(map => map.id === TIMES_SQUARE_MAP);
  assert.equal(installed.filter(map => map.id === TIMES_SQUARE_MAP).length, 1);
  assert.equal(visible([TIMES_SQUARE_MAP], true), true);
  assert.equal(visible(null, true), true);
  assert.equal(visible([TIMES_SQUARE_MAP], false), false);
  assert.equal(visible(null, false), false);
  assert.equal(visible([], true), false);
  assert.deepEqual(await json("../public/world-builder/times_square_colliders.json"), map);
});

test("the district binds each editable building group to its registered, measured shell and keeps one shared visual", () => {
  parseMapDocument(map, TIMES_SQUARE_MAP);
  const layout = map.authored_layout;
  assert.equal(layout.repeat, false);
  assert.equal(layout.ground, false);
  const visuals = layout.objects.filter(o => o.piece === "stage-times-square");
  assert.equal(visuals.length, 1);
  assert.equal(visuals[0].solid, false);
  assert.deepEqual(visuals[0].position, [0, 0, 0]);
  const grouped = layout.groups.filter(group => group.kind === "building");
  assert.equal(grouped.length, survey.buildings.length);
  for (const { id, label, min, max } of survey.buildings) {
    const group = grouped.find(group => group.objectIds.includes(id));
    assert.deepEqual(group?.bounds, { min, max }, id);
    assert.equal(group.name, label);
    const object = layout.objects.find(object => object.id === id);
    const asset = modelAsset(id);
    assert.equal(object.model.source_sha256, asset.lods[0].sha256);
    assert.deepEqual(object.position, survey.placements.find(p => p.asset === id).position);
    assert.deepEqual(object.size, asset.size);
    assert.equal(object.solid && object.locked, true);
  }
  const portrait = worldPreviewShapes(map);
  assert.equal(portrait.length, layout.objects.length - 1);
  assert(!portrait.some(shape => shape.w > 300 && shape.h > 90 && shape.d > 470));
});

test("the authoritative team starts and editable start points agree on street elevation and opposing headings", () => {
  assert.deepEqual(sourceSpawns(map), map.authored_layout.spawns);
  assert.deepEqual(map.team_spawns.red, [{ chunk: [0, 0], local: [-85, 120], surface_y: 0, yaw: Math.PI }]);
  assert.deepEqual(map.team_spawns.blue, [{ chunk: [0, 0], local: [85, -120], surface_y: 0, yaw: 0 }]);
  assert.equal(map.surface.road_y, 0);
  assert.deepEqual(withLayoutMap(map, map.authored_layout), map);
  assert.equal(map.quickplay, undefined);
});

test("traffic barriers close every asphalt triangle that reaches an outside edge and leave the interior cross streets open", () => {
  const objects = map.authored_layout.objects;
  const road = objects.find(object => object.id === "times-square-surface-asphalt");
  const floor = modelAsset(road.model.asset).colliders.find(mesh => mesh.role === "floor");
  const barriers = objects.filter(object => object.piece === "barrier");
  assert.equal(barriers.length, 17);
  for (const [side, axis, line] of [["west", 0, -158], ["east", 0, 158], ["north", 2, -237.8], ["south", 2, 237.8]]) {
    const along = 2 - axis;
    const runs = barriers.filter(object => object.id.startsWith(`times-square-end-${side}-`));
    for (const run of runs) {
      assert.equal(run.position[axis], line);
      assert.equal(run.solid && run.locked, true);
      assert.equal(run.parts.filter(part => part.solid !== false).length, 1);
      assert(run.size[1] >= 1, run.id);
    }
    let cuts = 0;
    for (const triangle of floor.indices) {
      const vertices = triangle.map(i => floor.vertices[i].map((value, k) => value + road.position[k]));
      const points = [];
      vertices.forEach((a, i) => {
        const b = vertices[(i + 1) % 3];
        if ((a[axis] <= line) === (b[axis] <= line)) return;
        points.push(a[along] + (b[along] - a[along]) * (line - a[axis]) / (b[axis] - a[axis]));
      });
      if (!points.length) continue;
      cuts++;
      assert(runs.some(run => points.every(p => Math.abs(p - run.position[along]) <= run.size[0] / 2 + 0.025)),
        `Unprotected asphalt at ${side} edge from ${Math.min(...points)} to ${Math.max(...points)}`);
    }
    assert(cuts > 0, side);
  }
  assert(!barriers.some(object => Math.abs(object.position[0]) < 150 && Math.abs(object.position[2]) < 230));
});
