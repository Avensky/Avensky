import test from "node:test";
import assert from "node:assert/strict";
import { BufferAttribute, BufferGeometry, Group, Mesh, MeshPhysicalMaterial, Texture } from "three";
import { cleanFortunerMarks } from "../src/vehicles/tools/fortunerMarks.ts";
import { prepareTrialSurfaces } from "../src/vehicles/tools/trialSurfaces.ts";

const id = "review-fortuner-sigma4";
function fixture() {
  const body = new Group(), steering = new Group(), map = new Texture();
  const chrome = new MeshPhysicalMaterial({ name: "Ext_Chrome", map });
  const plastic = new MeshPhysicalMaterial({ name: "Ext_Plastic_S", color: 0x293039, roughness: .52, map });
  function part(group, source, suffix, vertices, indices, x, y, z) {
    const g = new BufferGeometry(), p = new BufferAttribute(new Float32Array(vertices * 3), 3);
    p.setXYZ(0, x, y, z);
    const uv = new BufferAttribute(new Float32Array(vertices * 2), 2);
    for (let i = 0; i < vertices; i++) uv.setXY(i, .248, .643);
    g.setAttribute("position", p).setAttribute("uv", uv).setIndex(new BufferAttribute(new Uint16Array(indices), 1));
    const mesh = new Mesh(g, source);
    mesh.name = "polySurface" + suffix;
    group.add(mesh);
    return mesh;
  }
  const marks = [
    part(body, chrome, 43, 1345, 4653, 3.76537, .87323, .85863),
    part(body, chrome, 51, 1345, 4653, 3.73414, .87341, -.85836),
    part(steering, chrome, 57, 1344, 4647, 1.00051, .86258, .85402),
    part(steering, chrome, 63, 1346, 4659, .99945, .86276, -.85374),
  ];
  const caps = [
    part(body, plastic, 69, 238, 1170, 3.74970, .87182, .85835),
    part(body, plastic, 70, 231, 1170, 3.74368, .86890, -.85848),
    part(steering, plastic, 71, 241, 1284, .98394, .86115, .85078),
    part(steering, plastic, 72, 244, 1284, 1.01423, .88181, -.84816),
  ];
  const ring = part(body, chrome, 44, 320, 1440, 3.72, .83, .85);
  steering.rotation.y = .3;
  return { body, steering, chrome, plastic, ring, marks, caps };
}

test("Fortuner hides four raised marks while keeping the plastic domes, wheel rings and shared maps", () => {
  const { body, steering, chrome, plastic, ring, marks, caps } = fixture();
  const old = caps.map(c => c.geometry);
  const restore = prepareTrialSurfaces(id, body, steering);
  assert.ok(marks.every(m => !m.visible));
  assert.ok(ring.visible && ring.material === chrome);
  assert.equal(plastic.map, chrome.map);
  let disposed = 0;
  for (const material of new Set(caps.map(c => c.material))) material.addEventListener("dispose", () => disposed++);
  for (const [i, cap] of caps.entries()) {
    assert.equal(cap.geometry, old[i]);
    assert.equal(cap.material.map, null);
    assert.ok(cap.visible && cap.material.color.equals(plastic.color));
    assert.equal(cap.material.roughness, plastic.roughness);
  }
  assert.equal(cleanFortunerMarks(id, body), undefined);
  restore();
  restore();
  assert.equal(disposed, 2);
  assert.ok(marks.every(m => m.visible && m.material === chrome));
  assert.ok(caps.every(c => c.material === plastic));
});

test("an unknown vehicle, changed chrome, moved cap UVs or missing backing is left alone", () => {
  for (const change of [
    ({ marks }) => { marks[0].name += "_copy"; },
    ({ marks }) => marks[0].geometry.attributes.position.setX(0, 4),
    ({ caps }) => caps[0].geometry.attributes.uv.setY(50, .7),
    ({ caps }) => caps[0].removeFromParent(),
  ]) {
    const f = fixture();
    assert.equal(cleanFortunerMarks("review-land-cruiser-lc300-vxr", f.body), undefined);
    f.marks[1].visible = false;
    change(f);
    assert.equal(cleanFortunerMarks(id, f.body), undefined);
    assert.ok(f.marks[0].visible && !f.marks[1].visible);
    assert.ok(f.caps.every(c => c.material === f.plastic));
  }
});
