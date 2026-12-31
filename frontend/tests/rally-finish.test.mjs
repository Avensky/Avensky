import assert from "node:assert/strict";
import test from "node:test";
import { BufferAttribute, BufferGeometry, Group, Mesh, MeshStandardMaterial, ShaderLib, Texture } from "three";
import { wrxRallyOptic } from "../src/vehicles/tools/wrxRallyOptics.ts";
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

test("Spec C removes printed paint and warped trunk relief while retaining panel triangles and independent trim", () => {
  const { root, panels, other, stock } = fixture();
  const restore = cleanRallyFinish(id, root);
  assert.equal(typeof restore, "function");
  assert.equal(cleanRallyFinish(id, root), undefined);
  const factory = panels[0].mesh.material;
  const reset = applyTrialPaint(root, id, { color: "#ac3712", finish: "Satin" });
  for (const { mesh, g, painted } of panels) {
    assert.equal(mesh.material.map, null);
    assert.equal(mesh.material.normalMap, mesh.parent.name === "x0_boot" ? null : stock.normalMap);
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
  const shader = { ...ShaderLib.standard };
  root.getObjectByName("x0_main_body").children[0].material.onBeforeCompile(shader);
  assert.match(shader.vertexShader, /panelZ = position.z/);
  assert.match(shader.fragmentShader, /mix\(panelNormal, normal,/);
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

test("Spec C retains both sections of the trunk lock without cutting another copy or an unknown layout", () => {
  const { root, other } = fixture();
  const g = new BufferGeometry();
  const positions = new BufferAttribute(new Float32Array(3 * 466), 3);
  const indices = [], lock = [];
  for (const [start, count, length, keep] of [
    [0,100,150,false], [100,12,24,true], [112,334,801,false], [446,20,60,true],
  ]) {
    for (let i = start; i < start + count; i++) positions.setXYZ(i, keep ? -.28 : .32, -.285, -.735);
    for (let i = 0; i < length; i++) {
      indices.push(start + i % count);
      if (keep) lock.push(start + i % count);
    }
  }
  g.setAttribute("position", positions);
  g.setIndex(indices);
  const mesh = new Mesh(g, other[0].material);
  mesh.name = "x0_boot_1";
  root.getObjectByName("x0_boot").add(mesh);
  const copy = root.clone();
  const restore = cleanRallyFinish(id, root);
  assert.deepEqual([...mesh.geometry.index.array], lock);
  assert.equal(new Set(lock).size, 32);
  assert.equal(copy.getObjectByName("x0_boot_1").geometry, g);
  assert.deepEqual([...g.index.array], indices);
  let released = 0;
  mesh.geometry.addEventListener("dispose", () => released++);
  restore();
  restore();
  assert.equal(released, 1);
  assert.equal(mesh.geometry, g);
  g.index.setX(150, 1);
  const reset = cleanRallyFinish(id, root);
  assert.equal(mesh.geometry, g);
  reset();
});

test("only the measured Spec C rear pods correct the lamp atlas and only the passive tile reflects", () => {
  const map = new Texture({ width: 512, height: 512 });
  map.flipY = false;
  const source = new MeshStandardMaterial({ name: "mat_3", map });
  for (const [part, vertices, indices] of [["pod",456,1251], ["rev_pod",135,366], ["combi_pod",94,276]]) {
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array(vertices * 3), 3));
    g.setAttribute("uv", new BufferAttribute(new Float32Array(vertices * 2), 2));
    g.setIndex(new BufferAttribute(new Uint16Array(indices),1));
    const mesh = new Mesh(g, source);
    for (const suffix of ["bl", "br"]) {
      mesh.name = "x0_light_" + part + "_" + suffix;
      const copy = wrxRallyOptic(mesh, source);
      assert.notEqual(copy, source);
      assert.equal(copy.map, map);
      assert.equal(copy.emissiveIntensity, 0);
      assert.equal(copy.transparent, false);
      const shader = { ...ShaderLib.standard };
      copy.onBeforeCompile(shader);
      assert.match(shader.vertexShader, /vMapUv.y = 1. - vMapUv.y/);
      assert.equal(shader.fragmentShader.includes("step(.795, vMapUv.y)"), part === "pod");
      copy.dispose();
    }
    mesh.name = "x0_light_" + part + "_fl";
    assert.equal(wrxRallyOptic(mesh, source), undefined);
  }
  assert.equal(map.flipY, false);
  assert.equal(source.map, map);
});
