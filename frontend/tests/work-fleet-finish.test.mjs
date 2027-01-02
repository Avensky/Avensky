import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { loadVehicleGeometry } from "../scripts/load-vehicle-geometry.mjs";
import { prepareTrialSurfaces } from "../src/vehicles/tools/trialSurfaces.ts";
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
  ["stage-heavy-truck-02", "BigTruck02", [203,606], [242,750], 4, 42],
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

test("only the measured upper-deck cable draw receives a satin finish", () => {
  const root = new Group(), original = new MeshStandardMaterial({
    name:"BigTruck02Cutout", map:new Texture(), alphaTest:.278, roughness:.09157,
  });
  const cable = wheel(original,"BigTruck01_BigTruck02Cutout_0",48,72);
  const p = cable.geometry.attributes.position;
  p.setX(0,112.45049);
  p.setY(18,548.2204);
  p.setZ(47,253.01152);
  const wrong = cable.clone();
  wrong.geometry = cable.geometry.clone();
  wrong.geometry.attributes.position.setX(0,0);
  root.add(cable,wrong);
  const restore = prepareTrialSurfaces("stage-heavy-truck-02",root);
  assert.equal(wrong.material,original);
  assert.equal(cable.material.alphaTest,original.alphaTest);
  assert.equal(cable.material.map,original.map);
  assert.equal(cable.material.transparent,false);
  assert.equal(cable.material.depthWrite,true);
  assert.equal(cable.material.roughness,.48);
  assert.equal(cable.material.metalness,.25);
  let disposed = 0;
  cable.material.addEventListener("dispose",()=>disposed++);
  restore();
  assert.equal(disposed,1);
  assert.equal(cable.material,original);
  assert.equal(original.roughness,.09157);
});

const carrier = process.env.AVENSKY_CARRIER_GLB;
if (carrier) test("carrier retains the cab glazing, mirrors, wheel masks and deck cutouts",async()=>{
  const {scene} = await loadVehicleGeometry(await readFile(carrier));
  const cab = scene.getObjectByName("BigTruck01_BigTruck02_0");
  const cables = scene.getObjectByName("BigTruck01_BigTruck02Cutout_0");
  const panes = scene.getObjectByName("BigTruck01_BigTruck02Alpha_0");
  const source = new Map();
  scene.traverse(m=>{ if (m.isMesh) source.set(m, [m.material,m.geometry]); });
  const undo = prepareTrialSurfaces("stage-heavy-truck-02",scene);
  assert.ok(cab.geometry.getAttribute("mirrorPane"));
  assert.equal(cab.material.aoMap,source.get(cab)[0].aoMap);
  assert.equal(cab.material.aoMap.channel,0);
  assert.ok(panes.material.transparent && !panes.material.depthWrite);
  assert.equal(cables.material.alphaTest,source.get(cables)[0].alphaTest);
  assert.equal(cables.material.map,source.get(cables)[0].map);
  assert.equal(cables.material.roughness,.48);
  const tires = [...source.keys()].filter(hasStockRubber);
  assert.equal(tires.length,4);
  for (const tire of tires) {
    const shader = {uniforms:{},vertexShader:ShaderLib.standard.vertexShader,fragmentShader:ShaderLib.standard.fragmentShader};
    tire.material.onBeforeCompile(shader);
    const front = tire.name.startsWith("WheelF");
    assert.ok(Math.abs(shader.uniforms.rubberAxle.value.w - (front ? 11.131 : 20.591)) < .001);
    assert.equal(shader.uniforms.rubberLayout.value[0],0);
    assert.equal(shader.uniforms.treadColor.value.repeat.y,42);
    assert.ok(shader.fragmentShader.includes("float alloyMask"));
    assert.ok(shader.fragmentShader.includes("float tireMask"));
  }
  undo();
  for (const [mesh,[material,geometry]] of source) {
    assert.equal(mesh.material,material);
    assert.equal(mesh.geometry,geometry);
  }
});
