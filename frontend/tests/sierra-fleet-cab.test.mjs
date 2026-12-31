import assert from "node:assert/strict";
import test from "node:test";
import { BufferAttribute, BufferGeometry, Group, Mesh } from "three";
import { sierraFleetCab, usesSierraCab } from "../src/vehicles/tools/sierraFleetCab.ts";

function seed() {
  const scene = new Group();
  for (const [slot, vertices, count, first] of [
    ["paint",78,435,-.518], ["glass",30,87,1.411], ["trim",614,2463,-2.597],
  ]) {
    const pos = new BufferAttribute(new Float32Array(vertices * 3), 3);
    [first,-2.78,-1.703,-.87,-.84,.253,2.006].forEach((z,i) => pos.setXYZ(i,.88,1.24,z));
    const geometry = new BufferGeometry().setAttribute("position",pos);
    geometry.setIndex(new BufferAttribute(new Uint16Array(count),1));
    const mesh = new Mesh(geometry);
    mesh.name = slot;
    scene.add(mesh);
  }
  return scene;
}

test("only the selected 1500 gets the shared single-cab exterior", () => {
  assert.ok(usesSierraCab("sierra","single-cab"));
  assert.ok(!usesSierraCab("sierra","factory"));
  assert.ok(!usesSierraCab("review-sierra-2500-hd-double-cab","single-cab"));
  const source = seed();
  const truck = sierraFleetCab(source);
  assert.notEqual(truck,source);
  assert.equal(sierraFleetCab(source),truck);
  for (const part of source.children) {
    const fitted = truck.getObjectByName(part.name);
    assert.equal(fitted.material,part.material);
    assert.equal(fitted.geometry.index.count,part.geometry.index.count);
    const original = part.geometry.attributes.position, p = fitted.geometry.attributes.position;
    assert.ok(Math.abs(original.getZ(3) + .87) < 1e-6);
    assert.ok(Math.abs(p.getZ(3) + .03) < 1e-6);
    assert.ok(Math.abs(p.getZ(4)) < 1e-6);
    for (const i of [1,2,5,6]) assert.equal(p.getZ(i),original.getZ(i));
  }
});

test("a revised glass export leaves the entire stock tier intact", () => {
  const source = seed();
  source.getObjectByName("glass").geometry.attributes.position.setZ(0,0);
  assert.equal(sierraFleetCab(source),source);
});
