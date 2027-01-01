import assert from "node:assert/strict";
import test from "node:test";
import { BufferGeometry, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial } from "three";
import { VehicleFlags } from "../src/store/input/protocol/inputMasks.ts";
import { miataBaseId, miataModifiedId } from "../src/vehicles/miataBase.ts";
import { prepareReviewLampDraw } from "../src/vehicles/tools/reviewLampDraw.ts";
import { auditReviewLamps } from "../src/vehicles/tools/reviewLamps.ts";
import { SERVICE_BRAKE_LAMP } from "../src/vehicles/tools/roadLensData.ts";

// Synthetic lamp plates and a circular clear insert inside each brake ring.
function fixture() {
  const root = new Group();
  function plate(name, count, size, a, b) {
    const g = new BufferGeometry(), p = new Float32BufferAttribute(3 * count, 3);
    for (let i = 0; i < count; i++) p.setXYZ(i, ...a);
    p.setXYZ(1, b[0], a[1], b[2]);
    p.setXYZ(2, ...b);
    g.setAttribute("position", p);
    g.setIndex(Array.from({ length: size }, (_, i) => i % 3));
    root.add(new Mesh(g, new MeshStandardMaterial({ name })));
    return g;
  }
  const halo = plate("RLA_miata_halo_L", 6144, 6144, [-.574,.603,1.632], [-.3,.747,1.642]);
  for (let i = 0; i < 3; i++) {
    halo.attributes.position.setXYZ(i+3, i ? .566 : .3, i === 2 ? .747 : .603, 1.632);
    halo.index.setX(i+3, i+3);
  }
  const rear = "RLA_miata_brakelight";
  plate(rear, 72, 72, [-.079,.703,-1.888], [.072,.733,-1.883]);
  for (const sign of [1,-1]) {
    const x = r => sign * r - (sign < 0 ? .007 : 0);
    const g = plate(rear, 622, 1644, [x(.333),.531,-1.881], [x(.663),.678,-1.690]);
    const p = g.attributes.position;
    p.setXYZ(42, x(.402), .607, -1.868);
    for (let n = 0; n < 26; n++) {
      const t = n * Math.PI / 13;
      p.setXYZ(43+n, x(.402 + .033*Math.cos(t)), .607 + .033*Math.sin(t), -1.867 + .010*Math.cos(t));
      g.index.array.set([42, 43+n, 43+(n+1)%26], 90 + n*3);
    }
    for (const [v, start, end, r] of [[121,324,594,.54], [182,594,1062,.36]]) {
      for (let i = 0; i < 3; i++) p.setXYZ(v+i, x(r + (i ? .01 : 0)), i === 2 ? .65 : .56, -1.82);
      for (let i = start; i < end; i++) g.index.setX(i, v + i%3);
    }
  }
  return root;
}

for (const id of [miataBaseId, miataModifiedId]) test(id + " isolates both reversing lamps from stops and turns", t => {
  const root = fixture();
  const draw = prepareReviewLampDraw(id, root);
  t.after(() => draw.dispose());
  const { geometry, material } = draw.mesh;
  const { position, lampState, lensRole } = geometry.attributes;
  const counts = {};
  for (let f = 0; f < geometry.index.count; f += 3) {
    const i = geometry.index.getX(f);
    const role = lensRole.getX(i);
    assert.equal(lensRole.getX(geometry.index.getX(f + 1)), role);
    assert.equal(lensRole.getX(geometry.index.getX(f + 2)), role);
    const key = role === 11 ? role * Math.sign(position.getX(i)) : role;
    counts[key] = (counts[key] ?? 0) + 1;
  }
  assert.deepEqual(counts, { 1:2048, 4:312, 5:24, 6:90, 7:90, 11:26, "-11":26 });
  draw.update(0, 0, 0, true);
  assert.equal(draw.mesh.visible, true);
  assert.equal(material.uniforms.reversePower.value, 1);
  assert.deepEqual([...lampState.array], [0,0,0,0]);
  draw.update(VehicleFlags.HAZARDS, SERVICE_BRAKE_LAMP, .2, true);
  assert.deepEqual([...lampState.array], [0,1,2,2]);
  assert.equal(material.uniforms.reversePower.value, 1);
  draw.update(0, 0, 0, false);
  assert.equal(material.uniforms.reversePower.value, 0);
  assert.equal(draw.mesh.visible, false);

  root.children.at(-1).geometry.index.setX(90, 41);
  const fallback = prepareReviewLampDraw(id, root);
  t.after(() => fallback.dispose());
  assert.equal(fallback.mesh.material.uniforms.reversePower, undefined);
  assert.deepEqual(auditReviewLamps(id, root), { ok:true, headlights:2048, brakes:336 });
  fallback.update(0, SERVICE_BRAKE_LAMP);
  assert.equal(fallback.mesh.visible, true);
});
