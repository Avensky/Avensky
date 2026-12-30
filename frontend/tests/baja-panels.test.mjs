import assert from "node:assert/strict";
import test from "node:test";
import { BufferAttribute, BufferGeometry, Group, Mesh, MeshStandardMaterial, Vector3 } from "three";
import { fitBajaPanels } from "../src/vehicles/tools/bajaPanels.ts";
import { prepareTrialSurfaces } from "../src/vehicles/tools/trialSurfaces.ts";

const id = "review-tacoma-baja";
// Sparse synthetic buffers with one reference point per panel, no asset data.
function truck() {
  const root = new Group(), body = new Group();
  body.name = "TT27_Sprung";
  root.add(body);
  body.position.y = .27;
  root.rotation.set(.35, -.7, .5);
  root.scale.set(1.4, .75, 2);
  root.position.set(-48, 9, 72);
  function panel(name, vertices, indices, landmark, x, y, z, flare = false) {
    const part = new Group(), geometry = new BufferGeometry();
    part.name = name;
    const pos = new BufferAttribute(new Float32Array(vertices * 3), 3);
    pos.setXYZ(landmark, x, y, z);
    geometry.setAttribute("position", pos);
    geometry.setIndex(new BufferAttribute(new Uint16Array(indices), 1));
    const material = new MeshStandardMaterial({ name: flare ? "Flare | competition orange" : "Midnight blue | TRD metallic" });
    const mesh = new Mesh(geometry, material);
    body.add(part.add(mesh));
    return mesh;
  }
  const fender = panel("fenders_00", 4384, 20136, 2848, 1.071, .580, 1.248);
  const bumper = panel("bumper_front_01", 1343, 5004, 556, 1.024, .706, 2.310);
  const front = panel("fenders_01", 3455, 16356, 2934, 1.188, 1.021, 1.647, true);
  panel("trunk_43", 9851, 44664, 4253, 1.101, .613, -1.996);
  const rear = panel("trunk_42", 3036, 15108, 1220, 1.177, .795, -1.936, true);
  const g = fender.geometry, normal = new BufferAttribute(new Float32Array(4384 * 3), 3);
  const tangent = new BufferAttribute(new Float32Array(4384 * 4), 4);
  for (const i of [0, 1]) {
    g.attributes.position.setXYZ(i, 1., 1.094, 1.41 + i * .02);
    normal.setXYZ(i, .96, i ? .28 : -.28, 0);
    tangent.setXYZW(i, 0, 0, 1, -1);
  }
  g.setAttribute("normal", normal);
  g.setAttribute("tangent", tangent);
  return { root, body, fender, bumper, front, rear };
}

test("four seals follow the sprung body in one draw and restore the original paint buffers", () => {
  const { root, body, fender } = truck();
  const { geometry, material } = fender, before = geometry.attributes.position.array.slice();
  const restore = prepareTrialSurfaces(id, root);
  const trim = body.getObjectByName("TT27_ArchSeals");
  assert.equal(trim.parent, body);
  assert.equal(trim.geometry.groups.length, 0);
  assert.equal(trim.material.transparent, false);
  assert.equal(trim.material.depthWrite, true);
  assert.equal(fitBajaPanels(root), undefined);
  const points = trim.geometry.attributes.position, p = new Vector3(), sides = new Set();
  for (let i = 0; i < points.count; i++) {
    p.fromBufferAttribute(points, i);
    sides.add(Math.sign(p.x) + "/" + Math.sign(p.z));
    assert.ok(Math.abs(p.x) > .90 && Math.abs(p.x) < 1.10 && p.y > .5 && p.y < 1.16);
  }
  assert.equal(sides.size, 4);
  assert.notEqual(fender.geometry, geometry);
  assert.deepEqual(fender.geometry.attributes.position.array, before);
  assert.ok(Math.abs(fender.geometry.attributes.normal.getY(0)) < .28);
  assert.equal(fender.geometry.attributes.tangent.getW(0), -1);
  let released = 0;
  for (const object of [fender.geometry, trim.geometry, trim.material]) {
    object.addEventListener("dispose", () => released++);
  }
  restore();
  assert.equal(released, 3);
  assert.equal(trim.parent, null);
  assert.equal(fender.geometry, geometry);
  assert.equal(fender.material, material);
  assert.deepEqual(geometry.attributes.position.array, before);
  const cleanup = prepareTrialSurfaces("review-tacoma-trd-pro-2024", root);
  assert.equal(body.getObjectByName("TT27_ArchSeals"), undefined);
  cleanup();
});

test("missing, shifted, duplicated or unrecognized Baja panels skip the entire repair", () => {
  for (const alter of [
    ({ body }) => { body.name = "original"; },
    ({ bumper }) => bumper.removeFromParent(),
    ({ rear }) => { rear.position.y += .02; },
    ({ front }) => { front.material.name += " variant"; },
    ({ front }) => front.parent.add(front.clone()),
    ({ fender }) => fender.geometry.setIndex(null),
  ]) {
    const fixture = truck();
    alter(fixture);
    assert.equal(fitBajaPanels(fixture.root), undefined);
    assert.equal(fixture.body.getObjectByName("TT27_ArchSeals"), undefined);
  }
});
