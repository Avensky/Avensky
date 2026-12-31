import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { Box3, BufferGeometry, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial, Raycaster, Vector3 } from "three";
import { VehicleFlags } from "../src/store/input/protocol/inputMasks.ts";
import { stagingTestVehicle } from "../src/vehicles/stagingTestVehicles.ts";
import { prepareReviewLampDraw } from "../src/vehicles/tools/reviewLampDraw.ts";
import { auditReviewLamps, reviewBeamMounts } from "../src/vehicles/tools/reviewLamps.ts";
import { SERVICE_BRAKE_LAMP } from "../src/vehicles/tools/roadLensData.ts";

const sedan = "review-camry-xv70-hybrid", suv = "review-fortuner-sigma4", gtr = "stage-nissan-gt-r-black-edition";

// Match the source primitive signatures without requiring commercial models in CI.
function pane(name, count, indices, left, right, bottom, top, back, front) {
  const vertices = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const x = i % 6 < 3 ? left : right;
    vertices.set([i % 3 === 1 ? x * .9 : x, i % 3 === 2 ? top : bottom, i % 3 === 2 ? back : front], i * 3);
  }
  const geometry = new BufferGeometry().setAttribute("position", new Float32BufferAttribute(vertices, 3));
  geometry.setIndex(Array.from({length: indices}, (_, i) => i % 6));
  return new Mesh(geometry, new MeshStandardMaterial({name}));
}

function verifyLights(id, scene, head, tail, stop) {
  assert.deepEqual(auditReviewLamps(id, scene), {ok:true, headlights:head, brakes:tail + stop});
  const draw = prepareReviewLampDraw(id, scene);
  assert.ok(draw);
  const geometry = draw.mesh.geometry;
  const {lensRole, lampState, position, lensLocal} = geometry.attributes;
  const fitted = id === sedan && stop === 146;
  const counts = {};
  for (const i of geometry.index.array) {
    const role = lensRole.getX(i);
    counts[role] = (counts[role] ?? 0) + 1;
    if (fitted) {
      if (role === 6 || role === 7) assert.equal(position.getX(i) > 0, role === 6);
      else assert.equal(position.getZ(i) > 0, role === 1 || role === 3 || role === 12);
      continue;
    }
    assert.ok(role === 1 ? position.getZ(i) > 1.9 : position.getZ(i) < -1.8);
    if (role === 5) assert.ok(Math.abs(position.getX(i)) < .2);
  }
  const expected = fitted
    ? {1:head, 3:712, 5:tail + stop, 6:1645, 7:1645, 11:406, 12:52, 13:312}
    : {1:head, 4:tail, ...(stop ? {5:stop} : {})};
  assert.deepEqual(counts, Object.fromEntries(Object.entries(expected).map(([key, n]) => [key,n * 3])));
  assert.ok(lensLocal.array.every(Number.isFinite));
  for (const [mask, cluster, night, brake] of [
    [VehicleFlags.HEADLIGHTS,0,1,0], [0,SERVICE_BRAKE_LAMP,0,1], [0,8 | SERVICE_BRAKE_LAMP,2,1], [0,0,0,0],
  ]) {
    draw.update(mask, cluster);
    assert.equal(draw.mesh.visible, Boolean(night || brake));
    assert.deepEqual([...lampState.array], [night,brake,0,0]);
  }
  draw.dispose();
}

test("sedan fallback uses the trunk glass once when the individual inserts are missing", () => {
  const root = new Group();
  const projector = pane("OP_Glass",868,3564,-.770,.773,.684,.758,1.995,2.018);
  root.add(projector,
    pane("Light_Emiss",156,444,-.821,.823,.799,.924,-2.366,-1.941),
    pane("Checker_Emiss",249,564,-.723,.725,.816,.838,-2.360,-2.281),
    pane("Red_glass",2012,6942,-.627,.629,.798,.932,-2.425,-2.328),
    pane("Light_Emiss",1208,3990,-.758,.760,.847,.890,-2.337,-2.208),
    pane("Light_Emiss",96,276,-.758,.760,.382,.415,-2.396,-2.325));
  verifyLights(sedan, root, 1188, 2650, 0);
  projector.position.z += .02;
  assert.equal(prepareReviewLampDraw(sedan, root), undefined);
});

test("Sigma 4 isolates front bulbs, keeps the center stop optional and rejects mixed triangles", () => {
  const root = new Group();
  const bulb = pane("TOYOTA_FORTUNER_EX_TAILLIGHTBULB_MAT",1918,10254,-.771,.771,.550,1.114,-2.196,-2.11);
  const stop = pane("Decal_Emiss",477,2310,-.125,.125,1.662,1.684,-2.201,-2.158);
  root.add(bulb, stop, pane("Glow",530,852,-.684,.684,1.139,1.224,-2.352,-2.227),
    pane("Glow",341,1302,-.854,.855,1.108,1.231,-2.236,-1.893),
    pane("Glow",52,144,-.683,.683,1.177,1.194,-2.318,-2.241));
  for (const [i, side] of [[0,-1],[3,1]]) {
    bulb.geometry.attributes.position.setXYZ(i, side*.681,.994,1.957);
    bulb.geometry.attributes.position.setXYZ(i+1, side*.749,.994,1.957);
    bulb.geometry.attributes.position.setXYZ(i+2, side*.715,1.059,1.977);
  }
  bulb.geometry.setIndex(Array.from({length:10254}, (_,i) => i % 3 + (i < 2433 ? 0 : i < 4854 ? 3 : 6)));
  verifyLights(suv, root, 1618, 718, 770);
  stop.removeFromParent();
  verifyLights(suv, root, 1618, 718, 0);
  bulb.geometry.index.setX(0, 6);
  assert.equal(prepareReviewLampDraw(suv, root), undefined);
});

for (const [id, file, head, tail, stop] of [
  [gtr, process.env.AVENSKY_PATROL_GLB, 464, 768, 52],
  [sedan, process.env.AVENSKY_CAMRY_GLB, 1188, 364, 146],
  [sedan, process.env.AVENSKY_CAMRY_ROAD_GLB, 1188, 364, 146],
  [suv, process.env.AVENSKY_SIGMA4_GLB, 1618, 718, 770],
]) {
  if (!file) continue;
  test(id + " installed projector centers agree with both driver beams", async () => {
    const { loadVehicleGeometry } = await import("../scripts/load-vehicle-geometry.mjs");
    const { scene } = await loadVehicleGeometry(await readFile(file));
    verifyLights(id, scene, head, tail, stop);
    const draw = prepareReviewLampDraw(id, scene);
    const { position, lensRole } = draw.mesh.geometry.attributes;
    const { originY, transform } = stagingTestVehicle(id);
    assert.equal(transform, undefined);
    const mounts = reviewBeamMounts.get(id);
    assert.equal(mounts.length, 2);
    for (const mount of mounts) {
      const bounds = new Box3();
      for (let i = 0; i < position.count; i++) {
        if (lensRole.getX(i) === 1 && position.getX(i) * mount[0] > 0)
          bounds.expandByPoint(new Vector3().fromBufferAttribute(position, i));
      }
      const center = bounds.getCenter(new Vector3());
      if (id === sedan) {
        const origin = new Vector3(...mount);
        const [cover] = new Raycaster(origin, new Vector3(0,0,-1)).intersectObject(scene.getObjectByName("Mesh_4"),false);
        assert.ok(cover.distance > .008 && cover.distance < .012);
        center.z = origin.z;
      }
      assert.ok(center.distanceTo(new Vector3(...mount)) < .002);
      assert.ok(Math.abs(mount[1] - originY) < .16);
    }
    draw.dispose();
  });
}
