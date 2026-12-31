import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { BufferGeometry, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial } from "three";
import { loadVehicleGeometry } from "../scripts/load-vehicle-geometry.mjs";
import fleet from "../scripts/pending-fleet.json" with { type: "json" };
import { VehicleFlags } from "../src/store/input/protocol/inputMasks.ts";
import { prepareReviewLampDraw } from "../src/vehicles/tools/reviewLampDraw.ts";
import { auditReviewLamps, reviewBeamMounts } from "../src/vehicles/tools/reviewLamps.ts";
import { measureLampCells } from "../src/vehicles/tools/measuredLampCells.ts";
import { SERVICE_BRAKE_LAMP } from "../src/vehicles/tools/roadLensData.ts";
import { prepareTrialSurfaces } from "../src/vehicles/tools/trialSurfaces.ts";

test("only the GT hatch emblem disappears and both mirror ranges survive", () => {
  const position = new Float32BufferAttribute(24920*3,3);
  position.setXYZ(3542,.898926,.239380,-.774987);
  for(let v=4007;v<4893;v++) position.setXYZ(v,.01,-2.13,-.69);
  const first = 4040*3, end = 5354*3;
  const indices = Array.from({length:82827},(_,i)=>i>=first && i<end ? 4007+i%886 : 4+i%100);
  indices[3544*3]=3542;
  indices[first-1]=4006;
  const source = new BufferGeometry().setAttribute("position",position).setIndex(indices);
  const trim = new Mesh(source,new MeshStandardMaterial({name:"T:Toyota_SupraMKIVF1_1994Coloured_Material1"}));
  const root = new Group().add(trim);
  const gt = "review-supra-jza80-bomex";
  const restore = prepareTrialSurfaces(gt,root);
  assert.equal(trim.geometry.index.count,indices.length);
  for(let i=0;i<indices.length;i++) assert.equal(trim.geometry.index.getX(i),i>=first && i<end ? indices[0] : indices[i]);
  const panes = trim.geometry.getAttribute("mirrorPane");
  assert.equal(panes.getX(3542),1);
  assert.equal(panes.getX(4006),1);
  assert.equal(panes.getX(4007),0);
  restore();
  assert.equal(trim.geometry,source);
  assert.deepEqual([...source.index.array],indices);
  for(const id of ["review-supra-jza80-versus",gt]){
    if(id===gt) position.setY(4007,-2.011);
    const release = prepareTrialSurfaces(id,root);
    assert.equal(trim.geometry.index,source.index);
    release();
  }
  source.dispose();
  trim.material.dispose();
});

function checkSignals(draw, expected, frontTurns) {
  const { geometry, material } = draw.mesh;
  const { lensRole, position, lampState, turnEdge } = geometry.attributes;
  const counts = {}, front = [0, 0];
  for (let i = 0; i < geometry.index.count; i += 3) {
    const a = geometry.index.getX(i), role = lensRole.getX(a);
    assert.equal(lensRole.getX(geometry.index.getX(i + 1)), role);
    assert.equal(lensRole.getX(geometry.index.getX(i + 2)), role);
    counts[role] = (counts[role] ?? 0) + 1;
    if (role === 6 || role === 7) {
      assert.equal(position.getX(a) > 0, role === 6);
      if (position.getZ(a) > 0) front[role - 6]++;
    }
    if (role === 1 || role === 12) {
      assert.ok(position.getZ(a) > 1.9);
      assert.equal(Math.abs(position.getX(a)) > .48, role === 1);
    }
    if (role === 4 || role === 5 || role === 11) assert.ok(position.getZ(a) < 0);
  }
  assert.deepEqual(counts, expected);
  assert.deepEqual(front, [frontTurns, frontTurns]);
  assert.ok(turnEdge.array.every(v => v === 0), "dedicated turn cells must leave the stops red");

  const { HEADLIGHTS, BLINKER_LEFT, BLINKER_RIGHT, HAZARDS } = VehicleFlags;
  for (const [flags, cluster, time, reverse, state, visible] of [
    [HEADLIGHTS, 0, 0, false, [1,0,0,0], true],
    [0, 8, 0, false, [2,0,0,0], true],
    [BLINKER_LEFT, SERVICE_BRAKE_LAMP, .2, true, [0,1,2,0], true],
    [BLINKER_LEFT, SERVICE_BRAKE_LAMP, .7, false, [0,1,1,0], true],
    [BLINKER_RIGHT, 0, .2, false, [0,0,0,2], true],
    [BLINKER_RIGHT, 0, .7, false, [0,0,0,1], false],
    [HAZARDS, SERVICE_BRAKE_LAMP, .2, true, [0,1,2,2], true],
    [0, 0, 0, true, [0,0,0,0], true],
    [0, 0, 0, false, [0,0,0,0], false],
  ]) {
    draw.update(flags, cluster, time, reverse);
    assert.deepEqual([...lampState.array], state);
    assert.equal(material.uniforms.reversePower.value, Number(reverse));
    assert.equal(draw.mesh.visible, visible);
  }
}

// Exercise both preparation orders against the private, pinned release files.
for (const [id, beam, frontTurns, counts] of [
  ["review-supra-jza80-bomex", [.532,.603,2.036], 241, {1:200, 4:384, 5:54, 6:289, 7:289, 11:96, 12:160}],
  ["review-supra-jza80-versus", [.534,.608,2.049], 312, {1:336, 4:1288, 5:74, 6:508, 7:508, 11:392, 12:160}],
]) test(id + " keeps independent lamp circuits on the released mesh before and after trim", {
  skip: !process.env.AVENSKY_LAMP_MODELS,
}, async () => {
  const bytes = await readFile(join(process.env.AVENSKY_LAMP_MODELS, id + ".glb"));
  const pin = fleet.find(row => row.id === id);
  assert.equal(bytes.length, pin.size);
  assert.equal(createHash("sha256").update(bytes).digest("hex"), pin.sha256);
  const { scene } = await loadVehicleGeometry(bytes);
  const stand = new Group().add(scene);
  stand.position.set(8, 2, -4);
  stand.rotation.y = .7;
  const mounts = reviewBeamMounts.get(id);
  assert.equal(mounts.length, 2);
  for (const sign of [-1, 1]) {
    const [x, y, z] = mounts.find(point => point[0] * sign > 0);
    assert.ok(Math.hypot(sign*x - beam[0], y - beam[1], z - beam[2]) < .002);
  }
  const originals = [];
  scene.traverse(mesh => { if (mesh.isMesh) originals.push([mesh, mesh.geometry, mesh.material]); });
  for (const trimFirst of [false, true]) {
    const restore = trimFirst ? prepareTrialSurfaces(id, scene) : undefined;
    const draw = prepareReviewLampDraw(id, scene);
    assert.ok(draw);
    let disposed = 0;
    draw.mesh.geometry.addEventListener("dispose", () => disposed++);
    draw.mesh.material.addEventListener("dispose", () => disposed++);
    try {
      assert.deepEqual(auditReviewLamps(id, scene), {
        ok: true, headlights: counts[1] + counts[12], brakes: counts[4] + counts[5],
      });
      checkSignals(draw, counts, frontTurns);
    } finally {
      draw.dispose();
      restore?.();
    }
    assert.equal(disposed, 2);
    for (const [mesh, geometry, material] of originals) {
      assert.equal(mesh.geometry, geometry);
      assert.equal(mesh.material, material);
    }
  }
  const [atlas] = originals.find(([, , material]) => material.name.endsWith("1994LightA_Material1"));
  const parent = atlas.parent;
  atlas.removeFromParent();
  assert.equal(prepareReviewLampDraw(id, scene), undefined);
  parent.add(atlas);
  const origin = atlas.position.clone();
  atlas.position.x += .02;
  assert.equal(prepareReviewLampDraw(id, scene), undefined);
  atlas.position.copy(origin);
  const duplicate = atlas.clone();
  parent.add(duplicate);
  assert.equal(prepareReviewLampDraw(id, scene), undefined);
  duplicate.removeFromParent();
  assert.ok(auditReviewLamps(id, scene).ok);
});

test("signal pairs use the original index only while a verified split is attached", () => {
  const source = new BufferGeometry().setAttribute("position", new Float32BufferAttribute([
    .4,.5,-2, .5,.5,-2, .4,.6,-2, -.4,.5,-2, -.5,.5,-2, -.4,.6,-2,
  ], 3)).setIndex([0,1,2,3,4,5]);
  const material = new MeshStandardMaterial({name:"Rear atlas"});
  const mesh = new Mesh(source,material), root = new Group().add(mesh);
  const plan = [["Rear atlas",6,6,[[6,0,3,1,[.4,.5,-2],[.5,.6,-2]]]]];
  const reordered = source.clone().setIndex([3,4,5,0,1,2]);
  reordered.addGroup(0,3,0);
  reordered.addGroup(3,3,1);
  mesh.geometry = reordered;
  mesh.material = [material,material];
  assert.equal(measureLampCells(root,plan),undefined);
  const original = node => node === mesh ? {material,geometry:source} : undefined;
  const pair = measureLampCells(root,plan,undefined,original);
  assert.deepEqual([...pair.geometry.attributes.lensRole.array],[6,6,6,7,7,7]);
  pair.geometry.dispose();
  source.attributes.position.setX(4,-.52);
  assert.equal(measureLampCells(root,plan,undefined,original),undefined);
  source.dispose();
  reordered.dispose();
  material.dispose();
});
