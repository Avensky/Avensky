import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { BufferGeometry, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial, ShaderLib } from "three";
import { loadVehicleGeometry } from "../scripts/load-vehicle-geometry.mjs";
import { mountLifeguardKit } from "../src/vehicles/tools/lifeguardKit.ts";

// Original index boundaries measured on Strand Rescue 08. Independent of
// the runtime spatial selection. Each row contains a prefix of fixed gear,
// then board, then cans, then a suffix of fixed gear.
const draws = [
  ["Anodized | black", 3627, 2328, 2604, 4428, 8376],
  ["Powder coat | gunmetal", 3329, 8460, 8460, 8460, 8460],
  ["Alloy | satin", 2174, 2256, 3384, 3384, 4512],
  ["Vermilion polymer", 9278, 3696, 26340, 39324, 39324],
  ["Ivory composite", 7366, 720, 11652, 36084, 37212],
  ["High visibility vinyl", 2288, 0, 7896, 8616, 9180],
  ["Marine blue EVA", 2375, 0, 5436, 5436, 6000],
  ["Amber | optic", 2325, 5640, 5640, 5640, 5640],
  ["Amber | lens", 9774, 18048, 18048, 18048, 18048],
];

function fixture() {
  const root = new Group(), rack = new Group();
  root.name = "Avensky_Strand_Rescue";
  rack.name = "StrandRescue_Hardware";
  root.add(rack);
  for (const [name, count, start, split, end, length] of draws) {
    const position = new Float32BufferAttribute(new Float32Array(count * 3), 3);
    position.setXYZ(1, .28, 1.9996, 1.05);
    position.setXYZ(2, -.795, 1.68, -1.28);
    const index = Array(length).fill(0).fill(1, start, split).fill(2, split, end);
    const g = new BufferGeometry().setAttribute("position", position).setIndex(index);
    rack.add(new Mesh(g, new MeshStandardMaterial({ name })));
  }
  return root;
}

function inspectLamp(material) {
  const shader = { ...ShaderLib.standard, uniforms: {} };
  material.onBeforeCompile(shader, {});
  assert.match(shader.vertexShader, /strandRight = step/);
  assert.match(shader.fragmentShader, /totalEmissiveRadiance \*= strandPower/);
  return shader.uniforms.strandBanks.value;
}

test("the original paired amber draws share one local control and honor reduced motion", () => {
  const root = fixture(), copy = root.clone(), rack = root.children[0];
  for (const mesh of rack.children.slice(-2)) {
    mesh.material.customProgramCacheKey = () => "garage";
    mesh.material.onBeforeCompile = shader => { shader.vertexShader = "// garage\n" + shader.vertexShader; };
  }
  const kit = mountLifeguardKit(root);
  assert.ok(kit);
  assert.equal(mountLifeguardKit(root), undefined);
  assert.equal(rack.children.length, 9);
  const [optics, lens] = rack.children.slice(-2);
  assert.equal(optics.material.customProgramCacheKey(), "garage|strand-amber");
  const shader = { ...ShaderLib.standard, uniforms: {} };
  optics.material.onBeforeCompile(shader, {});
  assert.match(shader.vertexShader, /\/\/ garage/);
  const banks = inspectLamp(optics.material);
  assert.equal(inspectLamp(lens.material), banks);
  assert.deepEqual(banks.toArray(), [0, 0]);
  assert.equal(kit.update(0, true, false), true);
  assert.deepEqual(banks.toArray(), [1, 0]);
  kit.update(.7, true, false);
  assert.deepEqual(banks.toArray(), [0, 1]);
  for (const time of [0, .7, 5]) {
    assert.equal(kit.update(time, true, true), false);
    assert.deepEqual(banks.toArray(), [.72, .72]);
  }
  assert.equal(kit.update(.7, false, false), false);
  assert.deepEqual(banks.toArray(), [0, 0]);
  const other = mountLifeguardKit(copy);
  assert.notEqual(inspectLamp(copy.children[0].children.at(-1).material), banks);
  other.dispose();
  kit.dispose();
  assert.equal(lens.material, copy.children[0].children.at(-1).material);
});

function allFits(root) {
  const rack = root.getObjectByName("StrandRescue_Hardware");
  const stock = rack.children.map(m => [m.geometry, m.material, m.geometry.index.array.slice()]);
  for (const board of [true, false]) for (const cans of [true, false]) {
    const kit = mountLifeguardKit(root, { board, cans });
    assert.ok(kit);
    let disposed = 0, owned = 0;
    for (const [slot, mesh] of rack.children.entries()) {
      const [g, mat, source] = stock[slot], [name, , start, split, end] = draws[slot];
      const want = source.filter((_, i) => i < start || i >= end || (i < split ? board : cans));
      assert.deepEqual(mesh.geometry.index.array, want, name);
      assert.deepEqual(g.index.array, source, name);
      if (want.length === source.length) assert.equal(mesh.geometry, g);
      if (slot < 7) assert.equal(mesh.material, mat);
      for (const local of [mesh.geometry, mesh.material]) if (local !== g && local !== mat) {
        local.addEventListener("dispose", () => ++disposed);
        ++owned;
      }
    }
    kit.dispose();
    kit.dispose();
    assert.equal(disposed, owned);
    for (const [i, m] of rack.children.entries()) {
      assert.equal(m.geometry, stock[i][0]);
      assert.equal(m.material, stock[i][1]);
    }
  }
}

test("each stow option removes its complete load and straps, with reversible ownership", () => allFits(fixture()));

test("missing, altered and incomplete kits leave all draws intact", () => {
  assert.equal(mountLifeguardKit(new Group()), undefined);
  for (const damage of [
    meshes => meshes.at(-1).removeFromParent(),
    meshes => { meshes.at(-1).material.name = "other"; },
    meshes => meshes[6].geometry.attributes.position.setY(1, 1.45),
    meshes => meshes[4].geometry.index.setX(720, 0),
  ]) {
    const root = fixture(), meshes = root.children[0].children;
    damage(meshes);
    const original = meshes.map(m => [m.geometry, m.material]);
    assert.equal(mountLifeguardKit(root, { board: false, cans: false }), undefined);
    for (const [i, m] of meshes.entries()) {
      assert.equal(m.geometry, original[i][0]);
      assert.equal(m.material, original[i][1]);
    }
  }
});

test("the four fits exactly match the released board, can, rope and fixed index spans", {
  skip: !process.env.AVENSKY_STRAND_RESCUE_GLB,
}, async () => {
  const { scene } = await loadVehicleGeometry(await readFile(process.env.AVENSKY_STRAND_RESCUE_GLB));
  const { auditReviewLamps } = await import("../src/vehicles/tools/reviewLamps.ts");
  const { strandId } = await import("../src/vehicles/coastalEquipment.ts");
  const lamps = auditReviewLamps(strandId,scene);
  assert.ok(lamps?.ok && lamps.headlights && lamps.brakes);
  assert.deepEqual(lamps, auditReviewLamps("review-tacoma-single-cab",scene));
  allFits(scene);
});
