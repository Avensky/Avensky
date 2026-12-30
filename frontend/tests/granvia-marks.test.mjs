import assert from "node:assert/strict";
import test from "node:test";
import { BufferAttribute, BufferGeometry, Group, Mesh, MeshStandardMaterial, Texture } from "three";
import { cleanGranviaMarks } from "../src/vehicles/tools/granviaMarks.ts";

const id = "review-granvia-hybrid";
function draw(root, name, material, vertices, indices, first = [0, 0, 0]) {
  const geometry = new BufferGeometry();
  const p = new BufferAttribute(new Float32Array(vertices * 3), 3);
  p.setXYZ(0, ...first);
  geometry.setAttribute("position", p).setIndex(new BufferAttribute(new Uint16Array(indices), 1));
  const mesh = new Mesh(geometry, typeof material === "string" ? new MeshStandardMaterial({name: material}) : material);
  mesh.name = name;
  root.add(mesh);
  return mesh;
}

test("Granvia wheel ovals detach visually while black caps, tires and shared chrome stay intact", () => {
  const root = new Group(), chrome = new MeshStandardMaterial({name: "chrome"});
  const marks = [], keep = [];
  for (const suffix of ["", "001", "002", "003"]) {
    const wheel = new Group();
    root.add(wheel);
    marks.push(draw(wheel, "lun_5" + suffix, chrome, 877, 4542, [-162.259964,36.764091,94.954056]));
    keep.push(draw(wheel, "lun_6" + suffix, "Black_SH", 161, 840));
    keep.push(draw(wheel, "luntaiazz" + suffix, "tire", 550, 2496));
    keep.push(draw(wheel, "lun_4" + suffix, chrome, 223, 450));
  }
  assert.equal(cleanGranviaMarks("review-fortuner-sigma4", root), undefined);
  const release = cleanGranviaMarks(id, root);
  for (const m of marks) assert.ok(!m.visible && m.material === chrome && chrome.visible);
  for (const m of keep) assert.ok(m.visible && m.material.visible);
  assert.equal(cleanGranviaMarks(id, root), undefined);
  release();
  release();
  for (const m of marks) assert.ok(m.visible);
});

function door() {
  const root = new Group();
  const panel = draw(root, "YQ_17", "CarPaint", 594, 3276);
  const chrome = draw(root, "YQ_30", "chrome", 1266, 2703, [-.980553,.998562,-.41272]);
  const blue = draw(root, "YQ_31", "Blue_Metal", 109, 240, [-.981422,1.041416,-.415977]);
  return {root, panel, chrome, blue};
}

test("both Hybrid door badges and the supported rear lettering leave the paint, trim and plates alone", () => {
  const { root, panel, chrome, blue } = door();
  const keep = [panel, draw(root, "ZQ_25", "CarPaint", 594, 3276),
    draw(root, "HBX_34", "CarPaint", 2368, 11931), draw(root, "HBX_37", "Black_SH", 156, 360),
    draw(root, "BODY_42", chrome.material, 996, 3516), draw(root, "plate", "plate", 4, 6)];
  const remove = [chrome, blue,
    draw(root, "ZQ_38", "chrome", 1277, 2703, [-96.783783,41.351425,98.055298]),
    draw(root, "ZQ_39", "Blue_Metal", 107, 240, [-92.521088,41.899048,98.141922]),
    draw(root, "HBX_35", "chrome", 1381, 3270, [258.486298,107.607925,14.123169]),
    draw(root, "HBX_36", "chrome", 1080, 3618, [258.809113,116.705429,-4.565308]),
    draw(root, "HBX_38", "chrome", 1181, 2358, [251.325836,66.127136,-63.516998]),
    draw(root, "HBX_39", "Blue_Metal", 118, 240, [249.821503,66.151505,-67.944366])];
  const undo = cleanGranviaMarks(id, root);
  for (const m of remove) assert.equal(m.visible, false, m.name);
  for (const m of keep) assert.ok(m.visible && m.material.visible);
  undo();
  for (const m of remove) assert.ok(m.visible);
});

test("both parts of a label stay when its backing, position, material or index layout has changed", () => {
  for (const change of [
    x => x.panel.removeFromParent(),
    x => x.blue.geometry.attributes.position.setX(0, .5),
    x => { x.chrome.material.map = new Texture(); },
    x => x.blue.geometry.addGroup(0, 3),
    x => x.chrome.geometry.setIndex(null),
  ]) {
    const x = door();
    change(x);
    assert.equal(cleanGranviaMarks(id, x.root), undefined);
    assert.ok(x.chrome.visible && x.blue.visible);
  }
});
