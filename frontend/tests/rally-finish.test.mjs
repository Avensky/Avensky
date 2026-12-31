import assert from "node:assert/strict";
import test from "node:test";
import { BufferAttribute, BufferGeometry, Group, Mesh, MeshStandardMaterial, Texture } from "three";
import { cleanRallyFinish } from "../src/vehicles/tools/rallyFinish.ts";
import { applyTrialPaint } from "../src/vehicles/cosmetics/trialFinish.ts";

const id = "review-wrx-sti-spec-c";

// Sparse, synthetic geometry exercises both source sizes and the mixed
// painted/trim islands without packaging the private car or texture atlas.
function fixture() {
  const root = new Group();
  const stock = new MeshStandardMaterial({ name: "mat_1", map: new Texture(), normalMap: new Texture() });
  const panels = [];
  function add(name, vertices, indices, painted = indices, first = 1, u = 0, v = 0) {
    const node = new Group();
    node.name = "x0_" + name;
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array(3 * vertices), 3));
    const uv = new BufferAttribute(new Float32Array(2 * vertices), 2);
    uv.setXY(first, u / 1024, v / 1024);
    g.setAttribute("uv", uv);
    g.setIndex(new BufferAttribute(new Uint16Array(indices).fill(first, 0, painted), 1));
    const mesh = new Mesh(g, stock);
    root.add(node.add(mesh));
    panels.push({ mesh, g, painted });
  }
  add("bonnet", 585, 2436, 1440, 104);
  add("boot", 333, 1194, 996);
  panels[1].g.index.array.fill(272, 996);
  add("bumper_fl", 585, 1728, 540, 1, 960, 480);
  add("bumper_fr", 588, 1728, 540, 1, 640, 480);
  add("bumper_fm", 1214, 3690, 3288, 1, 800, 500);
  for (const side of ["l", "r"]) {
    add("door_f" + side, 313, 1170, 552, 154);
    add("wing_mirror_" + side, 168, 630, 504, 3);
  }
  add("light_rig_pod_fl", 753, 3222, 0);
  add("main_body", 2162, 9072);
  add("spoiler_b", 169, 756);
  add("wing_fl", 335, 1410);
  add("wing_fr", 336, 1410);
  const other = ["mat_0", "mat_4", "mat_5", "mat_7", "mat_9"].map(name =>
    new Mesh(undefined, new MeshStandardMaterial({ name, map: stock.map })));
  root.add(...other);
  return { root, other, panels, stock };
}

test("Spec C strips the printed paint while retaining all triangles, relief and separate lamp and trim slots", () => {
  const { root, panels, other, stock } = fixture();
  const restore = cleanRallyFinish(id, root);
  assert.equal(typeof restore, "function");
  assert.equal(cleanRallyFinish(id, root), undefined);
  const factory = panels[0].mesh.material;
  const reset = applyTrialPaint(root, id, { color: "#ac3712", finish: "Satin" });
  for (const { mesh, g, painted } of panels) {
    assert.equal(mesh.material.map, null);
    assert.equal(mesh.material.normalMap, stock.normalMap);
    if (painted) {
      assert.equal(mesh.material.color.getHexString(), "ac3712");
      assert.equal(mesh.geometry.index.count, painted);
    }
    const fixed = painted ? mesh.children[0] : mesh;
    if (painted !== g.index.count) {
      assert.equal(fixed.geometry.index.count, g.index.count - painted);
      assert.notEqual(fixed.material.color.getHexString(), "ac3712");
    }
  }
  assert.ok(other.every(m => m.material.map === stock.map));
  reset();
  assert.equal(panels[0].mesh.material, factory);
  let released = 0;
  factory.addEventListener("dispose", () => released++);
  restore();
  restore();
  assert.equal(released, 1);
  for (const { mesh, g } of panels) {
    assert.equal(mesh.material, stock);
    assert.equal(mesh.geometry, g);
    assert.equal(mesh.children.length, 0);
  }
});

test("shared or mismatched rally geometry is never partially repainted", () => {
  const { root, panels, stock } = fixture();
  assert.equal(cleanRallyFinish("review-wrx-sti-sti", root), undefined);
  panels[0].g.index.setX(1, 12);
  assert.equal(cleanRallyFinish(id, root), undefined);
  assert.ok(panels.every(({ mesh, g }) => mesh.material === stock && mesh.geometry === g));
});
