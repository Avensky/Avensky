import assert from "node:assert/strict";
import test from "node:test";
import { BufferGeometry, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial, ShaderLib, Texture } from "three";
import { prepareUtilityAlloys } from "../src/vehicles/tools/utilityAlloyFinish.ts";
import { applyStockRubber, hasStockRubber } from "../src/vehicles/tools/stockRubber.ts";

// Two shoulders around x=-.07. A cap extends past the tread on one side.
function wheel(material, name, vertices, indices) {
  const g = new BufferGeometry(), p = [];
  for (let i = 0; i < vertices; i++) {
    const a = 2 * Math.PI * (i % 64) / 64;
    if (i < 128) p.push(i < 64 ? -.34 : .2, Math.sin(a), Math.cos(a));
    else p.push(name.endsWith("R") ? .42 : -.56, .3 * Math.sin(a), .3 * Math.cos(a));
  }
  g.setAttribute("position", new Float32BufferAttribute(p, 3));
  g.setAttribute("uv", new Float32BufferAttribute(new Float32Array(vertices * 2), 2));
  g.setIndex(Array.from({length:indices}, (_,i) => i % vertices));
  const mesh = new Mesh(g, material);
  mesh.name = name;
  return mesh;
}

for (const [id, name, rear, front, count, repeats] of [
  ["stage-heavy-truck-03", "BigTruck03", [213,666], [228,714], 6, 42],
  ["stage-garbage-truck", "GarbageTruck01", [194,546], [218,624], 6, 42],
  ["stage-van", "Van01", [159,504], [159,504], 4, 66],
]) {
  test(id + " keeps the rubber centered on both shoulders and preserves the alloy", () => {
    const original = new MeshStandardMaterial({name, map:new Texture()});
    const root = new Group(), body = wheel(original, "Body", ...front);
    const wheels = Array.from({length:count}, (_,i) =>
      wheel(original, "Wheel" + (i < 2 ? "F" : "B") + (i % 2 ? "R" : "L"), ...(i < 2 ? front : rear)));
    root.add(body, ...wheels);
    const geometries = wheels.map(m => m.geometry);
    const undoAlloys = prepareUtilityAlloys(id, root);
    assert.ok(undoAlloys);
    const alloys = wheels.map(m => m.material);
    const undoRubber = applyStockRubber(root, id);
    assert.equal(body.material, original);
    assert.equal(root.children.length, count + 1);
    for (const [i, mesh] of wheels.entries()) {
      assert.ok(hasStockRubber(mesh));
      assert.equal(mesh.geometry, geometries[i]);
      assert.equal(mesh.material.map, original.map);
      const shader = {uniforms:{}, vertexShader:ShaderLib.standard.vertexShader, fragmentShader:ShaderLib.standard.fragmentShader};
      mesh.material.onBeforeCompile(shader);
      for (const token of ["float alloyMask", "float tireMask"]) assert.equal(shader.fragmentShader.split(token).length, 2);
      const u = shader.uniforms;
      assert.ok(Math.abs(u.rubberOrigin.value.x + .07) < 1e-6);
      assert.ok(Math.abs(u.rubberAxle.value.w - .27) < 1e-6);
      assert.equal(u.rubberScale.value.z, .67);
      assert.equal(u.treadColor.value.repeat.y, repeats);
    }
    undoRubber();
    wheels.forEach((m,i) => assert.equal(m.material, alloys[i]));
    undoAlloys();
    for (const m of wheels) assert.equal(m.material, original);
    const changed = wheel(original, "WheelFL", front[0], front[1] - 3);
    const undo = applyStockRubber(changed, id);
    assert.equal(changed.material, original);
    undo();
  });
}
