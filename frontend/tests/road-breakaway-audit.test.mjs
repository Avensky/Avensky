import assert from "node:assert/strict";
import { readFile, stat } from "node:fs/promises";
import test from "node:test";
import { Box3, BoxGeometry, BufferGeometry, Float32BufferAttribute, Mesh, Vector3 } from "three";
import { inspectPanelAsset } from "../scripts/garage-panel-audit.mjs";
import { visibleParts } from "../scripts/garage-tire-fit.mjs";
import { splitAe86DriverDoor } from "../src/game/preview/ae86DriverDoor.ts";
import { fitRoadParts, roadPartNames } from "../src/vehicles/damage/roadPartFits.ts";
import { batchStaticVehicleMeshes } from "../src/vehicles/tools/staticVehicleBatches.ts";
import {
  auditIds, auditRoadBreakaways, meshIslands, sampleBody, selectIsland,
} from "../scripts/audit-road-breakaways.mjs";
import { roadModels } from "../scripts/garage-parts.mjs";

test("mirror selection joins duplicated seams without stealing interleaved triangles", () => {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute([
    .7,0,.2, .8,0,.2, .8,.1,.2,
    0,0,.2, .1,0,.2, 0,.1,.2,
    .8,.1,.2, .7,.1,.2, .7,0,.2,
  ], 3));
  geometry.setIndex([0,1,2, 3,4,5, 6,7,8]);
  const mesh = new Mesh(geometry), before = geometry.index.array.slice();
  const parts = meshIslands(mesh);
  assert.equal(parts.length, 2);
  const left = selectIsland(parts, "left", 2);
  assert.deepEqual(left.ranges, [[0,1],[2,3]]);
  assert.throws(() => selectIsland([...parts, left], "left", 2), /ambiguous/);
  assert.throws(() => selectIsland(parts, "left", 1), /Missing/); // cabin mirror
  assert.throws(() => selectIsland(parts, "right", 2), /Missing/);
  mesh.scale.x = -1;
  mesh.updateMatrixWorld(true);
  assert.deepEqual(selectIsland(meshIslands(mesh), "right", 2).ranges, left.ranges);
  assert.deepEqual(geometry.index.array, before);
  geometry.index.setX(1, 100);
  assert.throws(() => meshIslands(mesh), /index/);
});

test("cross sections span sparse doors and exclude mirror tips from the low body band", () => {
  const door = new Mesh(new BoxGeometry(2, 1.4, 4));
  const mirror = new Mesh(new BoxGeometry(.2, .2, .2));
  mirror.position.set(1.1, .2, 0);
  mirror.updateMatrixWorld(true);
  const middle = sampleBody([door, mirror])[2];
  assert.deepEqual(middle, { z: 0, minX: -1000, maxX: 1000, topY: 700 });
  assert.equal(sampleBody([door, mirror], [.5], .85, 1)[0].maxX, 1200);
  assert.throws(() => sampleBody([door], [.5], 2, 3), /Missing/);
  assert.throws(() => sampleBody([door], [.5], .5, .2), /Invalid/);
});

async function hydrated(ids) {
  for (const [id, file] of roadModels) {
    if (!ids.includes(id) || (await stat(file)).size > 512) continue;
    if ((await readFile(file, "utf8")).startsWith("version https://git-lfs.github.com/spec/")) {
      if (process.env.REQUIRE_GARAGE_GLB === "1") assert.fail("Missing LFS model " + id);
      return false;
    }
  }
  return true;
}

test("pinned road models have distinct triangle runs and hold unresolved surfaces", async t => {
  if (!await hydrated(auditIds)) return t.skip("Hydrate the six road GLBs for the full source check");
  const { assets, failed } = await auditRoadBreakaways();
  assert.equal(failed, 0, JSON.stringify(Object.values(assets).filter(a => a.reason)));
  const statuses = {};
  for (const [id, asset] of Object.entries(assets)) {
    assert.equal(asset.status, "review", id);
    assert.match(asset.sha256, /^[0-9a-f]{64}$/);
    assert.equal(asset.sections.length, 5);
    assert.deepEqual(Object.keys(asset.parts), ["left", "right", "front", "rear"]);
    const claimed = new Map();
    for (const part of Object.values(asset.parts)) {
      statuses[part.status] = (statuses[part.status] ?? 0) + 1;
      if (part.status === "unresolved") {
        assert.ok(part.reason && !part.ranges);
        continue;
      }
      if (!claimed.has(part.mesh)) claimed.set(part.mesh, new Set());
      const used = claimed.get(part.mesh);
      let count = 0;
      for (const [start, end] of part.ranges) {
        assert.ok(0 <= start && start < end && end <= part.sourceTriangles, id);
        for (let i = start; i < end; i++) {
          assert.ok(!used.has(i), id + "/" + part.mesh);
          used.add(i);
          count++;
        }
      }
      assert.equal(count, part.triangles);
      assert.equal(part.status === "separate-mesh", count === part.sourceTriangles);
    }
  }
  assert.deepEqual(statuses, { "separate-mesh": 2, "needs-split": 17, unresolved: 5 });
  const a80 = assets["supra-1998"].parts;
  assert.equal(a80.rear.mesh, "bumper_r0001_3");
  assert.equal(a80.front.mesh, "bumper_f0001_3");
  assert.deepEqual(a80.left.ranges, [[0,615]]);
  assert.deepEqual(a80.right.ranges, [[0,615]]);
  assert.equal(assets.charger70.parts.right.status, "unresolved");
  assert.equal(assets.timecar.parts.rear.status, "unresolved");
});

// Neutral full-detail mesh bounds in millimetres. Shared AE86 views retain
// the source position buffer, so test only the indices they actually draw.
const pilot = {
  ae86: {
    hood: [3086, -721,630,742, 662,900,1990],
    leftDoor: [26947, 486,211,-627, 796,1252,706],
    rightDoor: [27849, -855,211,-627, -545,1252,706],
  },
  brz: {
    hood: [4619, -778,623,599, 779,844,1958],
    leftDoor: [4188, 635,193,-656, 896,1129,765],
    rightDoor: [3837, -892,193,-662, -628,1129,759],
  },
  camaro: {
    hood: [1808, -821,791,828, 775,1019,2170],
    leftDoor: [2394, 607,261,-763, 880,1266,669],
    rightDoor: [2394, -926,261,-763, -652,1266,669],
  },
};

function inspectFaces(meshes, collect = false) {
  const point = new Vector3(), box = new Box3(), faces = [];
  let count = 0;
  for (const mesh of meshes) {
    mesh.updateWorldMatrix(true, false);
    const { index } = mesh.geometry;
    for (let i = 0; i < index.count; i += 3) {
      const face = [];
      for (let k = 0; k < 3; ++k) {
        mesh.getVertexPosition(index.getX(i+k), point).applyMatrix4(mesh.matrixWorld);
        box.expandByPoint(point);
        if (collect) face.push(...point.toArray().map(x => Math.round(x * 10000)));
      }
      if (collect) faces.push(face.join(","));
      count++;
    }
  }
  return { bounds: [count, ...[...box.min, ...box.max].map(x => Math.round(x*1000))], faces: faces.sort() };
}

test("all three batched pilots retain distinct hoods and doors, including the AE86 garage split", async t => {
  if (!await hydrated(Object.keys(pilot))) return t.skip("Hydrate the three pilot GLBs");
  const files = new Map(roadModels);
  for (const [id, expected] of Object.entries(pilot)) {
    const record = await inspectPanelAsset(await readFile(files.get(id)), id, (_, scene) => {
      const garage = id === "ae86" ? scene.clone(true) : null;
      const batch = batchStaticVehicleMeshes(scene, { protectedNames: roadPartNames(id) });
      const before = visibleParts(scene), fit = fitRoadParts(scene, id);
      const all = Object.values(fit.bindings).flat();
      assert.equal(new Set(all).size, all.length, id + " duplicate ownership");
      assert.equal(visibleParts(scene).triangles, before.triangles);
      for (const [role, bounds] of Object.entries(expected))
        assert.deepEqual(inspectFaces(fit.bindings[role]).bounds, bounds, id + "/" + role);
      if (garage) {
        const release = splitAe86DriverDoor(garage);
        assert.ok(release);
        const panels = garage.getObjectsByProperty("isMesh", true).filter(m => m.name.startsWith("door_right_driver_"));
        const assembled = [...fit.bindings.rightDoor, ...fit.bindings.right];
        assert.deepEqual(inspectFaces(assembled, true).faces, inspectFaces(panels, true).faces);
        release();
      }
      fit.dispose();
      assert.deepEqual(visibleParts(scene), before);
      batch.dispose();
    });
    assert.equal(record.status, "matched", record.reason);
  }
});
