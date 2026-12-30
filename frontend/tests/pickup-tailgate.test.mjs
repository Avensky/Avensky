import test from "node:test";
import assert from "node:assert/strict";
import { BufferAttribute, BufferGeometry, Group, Mesh, MeshStandardMaterial, Vector3 } from "three";
import { cleanPickupTailgate } from "../src/vehicles/tools/pickupTailgate.ts";

const id = "review-tacoma-single-cab";
const blue = "Deep Ocean Blue | Metallic flake + clearcoat";

// Synthetic panel with a curved lower edge, two sides and an extra point at
// the handle. Pad the test draws to exercise the measured topology checks.
function fixture(paint = blue) {
  const root = new Group(), hinge = new Group(), gate = new Group();
  hinge.name = "OpenTailgate";
  gate.name = "trunk_41";
  root.add(hinge.add(gate));
  hinge.rotation.x = .73;
  function part(name, vertices, indices) {
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array(vertices * 3), 3));
    g.setIndex(new BufferAttribute(new Uint32Array(indices), 1));
    const mesh = new Mesh(g, new MeshStandardMaterial({ name }));
    gate.add(mesh);
    return mesh;
  }
  const shell = part(paint, 2741, 10764), trim = part("Plastic_Black_R0.6_", 8547, 26823);
  const chrome = part("Metal_Chrome_R0.0_", 775, 1671), lamp = part("Clear polycarbonate lamp cover", 136, 360);
  const g = shell.geometry, p = g.attributes.position;
  for (const [name, width] of [["normal", 3], ["tangent", 4], ["uv", 2], ["color", 4]]) {
    g.setAttribute(name, new BufferAttribute(new Float32Array(p.count * width), width));
  }
  const { normal, tangent, uv, color } = g.attributes;
  for (let i = 0; i < 13; i++) {
    const x = 1450 + (5213 - 1450) * i / 12, crown = (i - 6) ** 2;
    p.setXYZ(12 - i, x, 1531, 7898 + crown);
    p.setXYZ(15 + i + Number(i > 7), x, 2160, 7867 + crown);
  }
  p.setXYZ(13, 1450, 1760, 7910);
  p.setXYZ(14, 1450, 2000, 7900);
  p.setXYZ(23, 3700, 2170, 7868);
  p.setXYZ(29, 5213, 2000, 7900);
  p.setXYZ(30, 5213, 1760, 7910);
  for (let i = 0; i < 31; i++) {
    normal.setXYZ(i, 0, 0, -1);
    tangent.setXYZW(i, 1, 0, 0, -1);
    uv.setXY(i, p.getX(i) / 100, p.getY(i) / 100);
    color.setXYZW(i, 1, 1, 1, 1);
    g.index.setXYZ(i * 3, (i + 1) % 31, i, 2500);
  }
  for (let i = 0; i < 2234; i++) {
    p.setXYZ(31 + i, 3100, 1800, 7980);
    g.index.setXYZ(2109 + 3 * i, i % 31, (i + 1) % 31, 31 + i);
  }
  g.index.array.fill(31, 2109 + 3 * 2234);
  for (const [mesh, offset] of [[trim, 18801], [chrome, 126]]) {
    mesh.geometry.attributes.position.setXYZ(1, 1500, 1400, 7960);
    mesh.geometry.index.array.fill(1, offset);
  }
  trim.geometry.attributes.position.setXYZ(2, 3300, 2390, 7850);
  trim.geometry.index.setXYZ(18801, 2, 2, 2);
  return { root, hinge, gate, shell, trim, chrome, lamp };
}

test("tailgate keeps paint, hinge and lens while removing only the inset sheet and raised marks", () => {
  const { root, hinge, gate, shell, trim, chrome, lamp } = fixture();
  const parts = [shell, trim, chrome, lamp];
  const originals = parts.map(m => m.geometry), paint = shell.material;
  const restore = cleanPickupTailgate(root, id);
  assert.equal(cleanPickupTailgate(root, id), undefined);
  assert.deepEqual(parts.map(m => m.geometry.index.count), [2328, 18801, 126, 360]);
  assert.equal(shell.material, paint);
  assert.equal(lamp.geometry, originals[3]);
  assert.equal(gate.parent, hinge);
  assert.equal(hinge.rotation.x, .73);
  const { index, attributes: { position, normal, tangent, uv, color } } = shell.geometry;
  const edges = new Set();
  for (let k = 2109; k < index.count; k += 3) {
    const ids = [index.getX(k), index.getX(k+1), index.getX(k+2)];
    const [a, b, c] = ids.map(i => new Vector3().fromBufferAttribute(position, i));
    const face = b.sub(a).cross(c.sub(a)).normalize();
    ids.forEach((i, j) => {
      const next = ids[(j+1) % 3];
      if (!edges.delete(next + "/" + i)) edges.add(i + "/" + next);
      assert.ok(face.dot(new Vector3().fromBufferAttribute(normal, i)) > .95);
      assert.equal(tangent.getW(i), -1);
      assert.equal(color.getW(i), 1);
      assert.ok(Math.abs(uv.getX(i) - position.getX(i) / 100) < 1e-5);
    });
  }
  assert.equal(edges.size, 31);
  for (let i = 0; i < 31; i++) assert.ok(edges.has(i + "/" + ((i + 1) % 31)));
  assert.equal(originals[0].attributes.position.getZ(2264), 7980);
  let disposals = 0;
  for (const m of parts) m.geometry.addEventListener("dispose", () => disposals++);
  restore();
  restore();
  assert.equal(disposals, 3);
  parts.forEach((m, i) => assert.equal(m.geometry, originals[i]));
});

test("matching workshop and original finishes share one gate shape", () => {
  for (const [model, finish] of [["review-tacoma-trd-pro-2024", blue], ["review-tacoma-baja-sprint", blue],
    ["review-strand-rescue-08", "Strand yellow | Metallic flake + clearcoat"], ["review-tacoma-baja", "Midnight blue | TRD metallic"]]) {
    const { root, shell } = fixture(finish);
    const restore = cleanPickupTailgate(root, model);
    assert.equal(shell.geometry.index.count, 2328);
    restore();
  }
});

test("unrecognized, incomplete, joined or reversed draws leave all surfaces untouched", () => {
  for (const change of [
    ({ shell }) => { shell.material.name = "unverified"; },
    ({ chrome }) => chrome.removeFromParent(),
    ({ lamp }) => lamp.geometry.setIndex(null),
    ({ trim }) => trim.geometry.index.setX(18801, 0),
    ({ shell }) => shell.geometry.attributes.position.setY(14, 1999),
    ({ shell }) => shell.geometry.attributes.normal.setZ(6, 1),
  ]) {
    const f = fixture();
    const parts = [f.shell, f.chrome, f.trim], saved = parts.map(m => m.geometry);
    assert.equal(cleanPickupTailgate(f.root, "review-w09-wrecker"), undefined);
    change(f);
    assert.equal(cleanPickupTailgate(f.root, id), undefined);
    parts.forEach((m, i) => assert.equal(m.geometry, saved[i]));
  }
});
