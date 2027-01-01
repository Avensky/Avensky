import assert from "node:assert/strict";
import test from "node:test";
import { BufferAttribute, BufferGeometry, Group, Mesh, MeshStandardMaterial, Raycaster, Vector3 } from "three";
import { fitMiataExhaust } from "../src/vehicles/tools/miataExhaust.ts";
import { prepareTrialSurfaces } from "../src/vehicles/tools/trialSurfaces.ts";

const x = .00470379, y = -.01586736;
function outlet() {
  const g = new BufferGeometry();
  const p = new BufferAttribute(new Float32Array(1158 * 3), 3);
  const index = new Uint16Array(3252);
  // Two 32-segment strips form the neck and inner wall. Model only
  // those surfaces and the inner plate, using the measured partitions.
  for (const [first, offset, near, far] of [[769, 2112, .10137, .09666], [898, 2496, .142, .10137]]) {
    for (let i = 0; i < 32; i++) {
      const angle = i * Math.PI / 16, a = first + i * 2, b = first + (i + 1) % 32 * 2;
      for (const j of [0, 1]) {
        p.setXYZ(a + j, x + .02847 * Math.cos(angle), y + .02847 * Math.sin(angle), j ? near : far);
      }
      index.set([a, b, a+1, a+1, b, b+1], offset + 6*i);
    }
  }
  for (let i = 0; i < 32; i++) {
    const angle = i * Math.PI / 16;
    p.setXYZ(1126 + i, x + .04914 * Math.cos(angle), y + .04914 * Math.sin(angle), -.09991);
    const point = n => 1126 + (10 + n) % 32;
    if (i < 30) index.set([point(0), point(i + 1), point(i + 2)], 3162 + i * 3);
  }
  g.setAttribute("position", p);
  g.setIndex(new BufferAttribute(index, 1));
  return new Mesh(g, new MeshStandardMaterial({ name: "material" }));
}

for (const id of ["review-miata-mx5-base", "review-miata-mx5-mx5"]) {
  test(id + " preserves the polished outlet and recesses the dark bore without altering its shared source", () => {
    const root = new Group(), tip = outlet(), other = tip.clone();
    root.add(tip);
    const release = prepareTrialSurfaces(id, root);
    const [steel, bore] = tip.material;
    assert.ok(steel.metalness > .8 && steel.roughness < .3 && bore.roughness > .8);
    assert.deepEqual(tip.geometry.groups.map(g => g.count), [2778, 474]);
    const hit = new Raycaster(new Vector3(x+.005, y, .18), new Vector3(0, 0, -1)).intersectObject(tip)[0];
    assert.equal(hit.face.materialIndex, 1);
    assert.ok(Math.abs(hit.point.z - .09666) < .00001);
    assert.ok(tip.geometry.attributes.color.getX(hit.face.a) < tip.geometry.attributes.color.getX(899));
    assert.ok(other.geometry.attributes.position.getZ(1136) < 0);
    let disposed = 0;
    for (const item of [tip.geometry, steel, bore]) item.addEventListener("dispose", () => disposed++);
    release();
    assert.equal(disposed, 3);
    assert.equal(tip.geometry, other.geometry);
    assert.equal(tip.material, other.material);
  });
}

test("same-size replacements with different exhaust topology are ignored", () => {
  const tip = outlet();
  tip.geometry.index.setX(2496, 904);
  assert.equal(fitMiataExhaust(tip), undefined);
  assert.equal(tip.geometry.groups.length, 0);
});
