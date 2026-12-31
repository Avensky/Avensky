import assert from "node:assert/strict";
import test from "node:test";
import { BufferGeometry, DoubleSide, Float32BufferAttribute, Group, Mesh, MeshPhysicalMaterial, Texture } from "three";
import { auditMirrors, fleet } from "../scripts/audit-fleet-mirrors.mjs";
import { mirrorFits } from "../src/vehicles/tools/mirrorFits.ts";
import { prepareTrialSurfaces } from "../src/vehicles/tools/trialSurfaces.ts";

function body(vertices, name) {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(new Float32Array(vertices * 3), 3));
  return new Mesh(geometry, new MeshPhysicalMaterial({ name, map: new Texture(), normalMap: new Texture() }));
}

// Recorded triangle counts and sides of each independent pane. The buffers
// below are synthetic. No stock mesh, texture or private URL is required.
for (const [id, sizes, signs] of [
  ["stage-tatra-815", [8,16,8], [1,-1,1]],
  ["stage-forklift", [2,2,4,2,2,2,2,3,3,3,3], [-1,-1,-1,-1,-1,-1,1,1,1,1,1]],
  ["stage-medium-truck", [8,8,8,8], [1,1,-1,-1]],
  ["stage-van", [9,9], [-1,1]],
  ["stage-city-bus", [8,8], [-1,1]],
  ["stage-garbage-truck", [12,12,2,2], [1,-1,1,-1]],
  ["stage-heavy-truck-01", [10,6,10,6], [1,1,-1,-1]],
  ["stage-heavy-truck-02", [8,6,8,6], [1,1,-1,-1]],
  ["stage-heavy-truck-03", [6,6], [-1,1]],
  ["stage-semi-truck-white-trailer", [72,72], [-1,1]],
]) {
  test(id + " keeps both mirrors on the original draw and leaves the body atlas untouched", () => {
    const fit = mirrorFits[id][0];
    assert.deepEqual(fit.ranges.map(([start,end]) => end - start), sizes);
    const cab = body(fit.vertices, fit.material), original = cab.geometry, paint = cab.material;
    cab.name = fit.mesh ?? "Mesh_1";
    const indices = Array(fit.count).fill(0);
    const position = original.attributes.position;
    const x = Math.abs(fit.point[0]);
    fit.ranges.forEach(([a,b], n) => {
      for (let i = 3*a; i < 3*b; i++) {
        const j = fit.vertex + 3*n + i % 3;
        indices[i] = j;
        position.setXYZ(j, signs[n]*x, i%3, 0);
      }
    });
    position.setXYZ(fit.vertex, ...fit.point);
    original.setIndex(indices);
    const root = new Group().add(cab);
    assert.deepEqual(auditMirrors(fleet.find(v => v.id === id), root), { road: "+X -X", garage: "+X -X" });
    const restore = prepareTrialSurfaces(id, root);
    assert.equal(original.attributes.mirrorPane, undefined);
    assert.equal(cab.geometry.index, original.index);
    assert.equal(cab.material.map, paint.map);
    assert.equal(cab.material.normalMap, paint.normalMap);
    const mask = cab.geometry.attributes.mirrorPane;
    assert.equal(mask.getX(0), 0);
    assert.ok(fit.ranges.every(([a,b]) => mask.getX(indices[a*3]) && mask.getX(indices[b*3-1])));
    restore();
    assert.equal(cab.geometry, original);
    assert.equal(cab.material, paint);
    original.index.setX(fit.ranges[0][0]*3, 0);
    const reset = prepareTrialSurfaces(id, root);
    assert.equal(cab.geometry.attributes.mirrorPane, undefined);
    reset();
  });
}

test("excavator glass replaces only the two exact zero-specular faces", () => {
  const id = "stage-zbl-excavator", root = new Group();
  const pair = ["A", "B"].map((suffix,i) => {
    const pane = body(264, "M_Mirror_" + suffix);
    pane.name = i ? "Rig0_M_Mirror_B_222188" : "Rig0_M_Mirror_A_222073";
    pane.material.specularIntensity = 0;
    pane.geometry.setIndex(Array.from({length:264}, (_, j) => j));
    pane.position.x = i ? -1 : 1;
    return pane;
  });
  const bracket = pair[1].clone(), saved = pair[1].material;
  bracket.name = "mount";
  root.add(...pair, bracket);
  assert.deepEqual(auditMirrors(fleet.find(v => v.id === id), root), { road: "+X -X", garage: "+X -X" });
  // A diagonal export with a long chassis should measure as installed.
  const cab = body(3, "body");
  cab.geometry.attributes.position.setXYZ(0,0,0,-5).setXYZ(1,0,0,5);
  root.add(cab);
  root.rotation.y = Math.PI / 4;
  const transform = { yaw:-45, origin:[0,0,0], size:[1,1,1], rawSize:[1,1,1] };
  assert.deepEqual(auditMirrors({id,transform},root), { road: "+X -X", garage: "+X -X" });
  assert.deepEqual(auditMirrors({id},root), { road:"unconfirmed", garage:"unconfirmed" });
  const restore = prepareTrialSurfaces(id, root);
  assert.ok(pair.every(m => m.material.userData.mirrorFace && m.material.side === DoubleSide));
  assert.equal(bracket.material, saved);
  restore();
  assert.equal(pair[1].material, saved);
});
