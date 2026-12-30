import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";
import { BufferGeometry, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial } from "three";
import { loadVehicleGeometry } from "../scripts/load-vehicle-geometry.mjs";
import { VehicleFlags } from "../src/store/input/protocol/inputMasks.ts";
import { fitTurnEdges, prepareRoadLampSurface } from "../src/vehicles/tools/roadLampSurface.ts";
import { SERVICE_BRAKE_LAMP, lensProfiles } from "../src/vehicles/tools/roadLensData.ts";
import { prepareReviewLampDraw } from "../src/vehicles/tools/reviewLampDraw.ts";
import { auditReviewLamps } from "../src/vehicles/tools/reviewLamps.ts";
import { prepareTrialSurfaces } from "../src/vehicles/tools/trialSurfaces.ts";

const a91 = "review-gr-supra-a91-cf", apex = "review-gr-supra-lb-silhouette", miata = "review-miata-mx5-mx5";

test("Dedicated Miata turn chambers keep both brake rings red and preserve shared front signals", () => {
  const g = new BufferGeometry();
  const vertices = [], roles = [];
  for (const role of [1, 4, 6, 7]) for (const side of role < 6 ? [-1, 1] : [role === 6 ? 1 : -1]) {
    for (const x of [.36, .4, .45]) {
      roles.push(role);
      vertices.push(x * side, .6, role === 1 ? 1.6 : -1.8);
    }
  }
  g.setAttribute("position", new Float32BufferAttribute(vertices, 3));
  g.setAttribute("lensRole", new Float32BufferAttribute(roles, 1));
  g.setIndex(roles.map((_, i) => i));
  const edges = fitTurnEdges(g);
  assert.equal(edges.getX(2), 1);
  assert.equal(edges.getX(5), 1);
  assert.ok(edges.array.slice(6).every(value => value === 0));
  g.dispose();
});

test("Only the GR Supra selects the shaped rear light guides among the baked profiles", () => {
  for (const id of ["supra", "charger70", "cx30"]) {
    const lamps = prepareRoadLampSurface(lensProfiles[id], 1);
    assert.equal(lamps.material.defines.GR_LENS_HEIGHT, id === "supra" ? "0.000" : undefined);
    assert.equal(lamps.material.depthWrite, false);
    lamps.dispose();
  }
});

test("GR Supra rear glass stays translucent, with no edits on a changed export or the cached material", () => {
  const root = new Group(), glass = new MeshStandardMaterial({ name: "red_glass" });
  function pane(count) {
    const g = new BufferGeometry();
    g.setAttribute("position", new Float32BufferAttribute(new Float32Array(800 * 3), 3));
    g.setIndex(new Array(count).fill(0));
    const mesh = new Mesh(g, glass);
    root.add(mesh);
    return mesh;
  }
  const correct = pane(3918), changed = pane(3915);
  const restore = prepareTrialSurfaces(a91, root);
  assert.ok(correct.material.transparent && !correct.material.depthWrite);
  assert.equal(correct.material.opacity, .52);
  assert.ok(!changed.material.userData.opticalCover);
  assert.equal(glass.opacity, 1);
  assert.equal(prepareReviewLampDraw(a91, root), undefined);
  restore();
  assert.equal(correct.material, glass);
  assert.equal(changed.material, glass);
});

test("Miata preserves the atlas without the green vertex tint on either rear cluster", () => {
  const root = new Group(), original = new MeshStandardMaterial({ name: "RLA_miata_brakelight", vertexColors: true });
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(new Float32Array(622 * 3), 3));
  g.setIndex(new Array(1644).fill(0));
  root.add(new Mesh(g, original), new Mesh(g, original));
  const restore = prepareTrialSurfaces(miata, root);
  assert.ok(original.vertexColors);
  for (const mesh of root.children) assert.equal(mesh.material.vertexColors, false);
  restore();
  for (const mesh of root.children) assert.equal(mesh.material, original);
});

// Private release GLBs stay outside the source tree. Exercise both the garage
// and road preparation order when the release directory is mounted.
for (const [id, headlights, brakes, height] of [
  [miata, 2048, 336, undefined], [a91, 1120, 1054, "0.025"], [apex, 592, 534, "-0.043"],
]) test(id + " isolates stops, reflectors and indicators on the released mesh", {
  skip: !process.env.AVENSKY_LAMP_MODELS,
}, async () => {
  const bytes = await readFile(join(process.env.AVENSKY_LAMP_MODELS, id + ".glb"));
  const { scene } = await loadVehicleGeometry(bytes);
  const expected = { ok: true, headlights, brakes };
  assert.deepEqual(auditReviewLamps(id, scene), expected);
  const restore = prepareTrialSurfaces(id, scene);
  const draw = prepareReviewLampDraw(id, scene);
  assert.deepEqual(auditReviewLamps(id, scene), expected);
  assert.equal(draw.mesh.material.defines.GR_LENS_HEIGHT, height);
  const g = draw.mesh.geometry, { lensRole, position, lampState, turnEdge } = g.attributes;
  let stop = 0, left = 0, right = 0;
  for (const i of g.index.array) {
    const role = lensRole.getX(i);
    if (role === 5) stop++;
    if (role === 6) left++;
    if (role === 7) right++;
    if (role === 4) {
      assert.ok(position.getY(i) > .53);
      assert.ok(position.getZ(i) < -1.68);
      if (id === miata) assert.equal(turnEdge.getX(i), 0);
    }
  }
  assert.equal(stop / 3, id === miata ? 24 : id === a91 ? 70 : 36);
  if (id === miata) assert.deepEqual([left / 3, right / 3], [90, 90]);
  for (const [flags, brake, time, state] of [
    [VehicleFlags.HEADLIGHTS, 0, 0, [1,0,0,0]],
    [0, SERVICE_BRAKE_LAMP, 0, [0,1,0,0]],
    [VehicleFlags.BLINKER_LEFT, 0, .2, [0,0,2,0]],
    [VehicleFlags.BLINKER_RIGHT, 0, .2, [0,0,0,2]],
    [VehicleFlags.HAZARDS, SERVICE_BRAKE_LAMP, .2, [0,1,2,2]],
    [VehicleFlags.HAZARDS, SERVICE_BRAKE_LAMP, .7, [0,1,1,1]],
    [0, 0, 0, [0,0,0,0]],
  ]) {
    draw.update(flags, brake, time);
    assert.deepEqual([...lampState.array], state);
    assert.equal(draw.mesh.visible, Boolean(flags || brake));
  }
  draw.dispose();
  restore();
});
