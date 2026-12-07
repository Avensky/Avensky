import assert from "node:assert/strict";
import test from "node:test";
import { makePieceObject, parseLayout, pieceById } from "../src/worldBuilder/document/layoutDocument.ts";
import { timesSquareModel } from "../src/worldBuilder/props/timesSquareSource.ts";
import { timesSquareScenery } from "../src/worldBuilder/props/stagingCityBackdrop.ts";
import { fittedCityBuildings, timesSquareFit } from "../src/worldBuilder/models/timesSquareFit.mjs";
import { timesSquareGeometry } from "../src/worldBuilder/models/timesSquareGeometry.ts";
import { nearScenery } from "../src/worldBuilder/props/sceneryDetail.ts";
import { stagingScenery } from "../src/worldBuilder/props/stagingScenery.ts";

test("the Times Square preview and saved backdrop share one credited staging asset", () => {
  const piece = pieceById(timesSquareScenery.id);
  assert.equal(piece.source, timesSquareModel.url);
  assert.equal(piece.source, timesSquareFit.source.url);
  assert.equal(piece.category, "structures");
  assert.equal(timesSquareModel.credit.author, "abhayexe");
  assert.equal(timesSquareModel.credit.license, "CC BY 4.0");
  assert.deepEqual(stagingScenery.filter(model => model.kind === "backdrop").flatMap(model => model.urls), [timesSquareModel.url]);
  const item = makePieceObject(piece, "my-city", "Times Square", [28, 12, -8], 90);
  const layout = { format: "avenlab-world-layout", version: 1, map_id: "test", title: "Backdrop", base: "overlay", objects: [item] };
  const [restored] = parseLayout(JSON.parse(JSON.stringify(layout))).objects;
  assert.deepEqual(restored, item);
  assert.equal(restored.solid, false);
  assert.equal(restored.parts.length, timesSquareFit.buildings.length);
  assert.ok(restored.parts.every(part => part.solid === false));
  timesSquareScenery.rawSize.forEach((dimension, axis) => assert.ok(Math.abs(restored.size[axis] / dimension - 8.5) < .00001));
  // After a quarter turn, the long street runs along X.
  const eye = distance => ({ x: 28 + restored.size[2] / 2 + distance, y: 25, z: -8 });
  assert.ok(nearScenery(item, eye(259), false));
  assert.equal(nearScenery(item, eye(270), false), false);
  assert.ok(nearScenery(item, eye(270), true));
  assert.equal(nearScenery(item, eye(286), true), false);
});

test("tapping structural triangles resolves a single measured building, and streets stay outside the building picker", () => {
  const { geometry, sections } = timesSquareGeometry();
  assert.equal(sections.length, timesSquareFit.placements.length);
  assert.equal(sections.at(-1).endFace * 3, geometry.getIndex().count);
  assert.equal(fittedCityBuildings.size, 19);
  assert.ok(sections.some(section => !fittedCityBuildings.has(section.id)));
  for (const [index, section] of sections.entries()) {
    const first = sections[index - 1]?.endFace ?? 0;
    assert.ok(section.endFace > first, section.id);
    const measured = fittedCityBuildings.get(section.id);
    if (!measured) continue;
    const selected = timesSquareGeometry(measured.id).geometry;
    assert.equal(selected.getIndex().count, 3 * (section.endFace - first));
    selected.computeBoundingBox();
    const bounds = selected.boundingBox;
    for (const [axis, key] of ["x", "y", "z"].entries()) {
      // Simplification can remove a decorative extremity, but no fitted wall
      // should extend beyond its source survey into another parcel or street.
      assert.ok(bounds.min[key] >= measured.min[axis] - .1 && bounds.max[key] <= measured.max[axis] + .1, measured.id);
    }
    selected.dispose();
  }
  geometry.dispose();
});
