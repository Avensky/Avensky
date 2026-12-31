import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync, statSync } from "node:fs";
import { BoxGeometry, Group, Mesh, MeshStandardMaterial, ShaderLib, Texture } from "three";
import { BRZ_FACTORY_RIM, prepareBrzFactoryRims } from "../src/vehicles/tools/brzRimFinish.ts";
import { createVehicleMaterial } from "../src/vehicles/tools/vehicleMaterials.ts";
import { applyGarageRims } from "../src/vehicles/cosmetics/garageRims.ts";

function source() {
  return new MeshStandardMaterial({ name: BRZ_FACTORY_RIM, color: "#181b20", roughness: .8,
    metalness: .92, map: new Texture(), normalMap: new Texture(), roughnessMap: new Texture() });
}
function check(material, original) {
  assert.notEqual(material, original);
  assert.equal(material.name, original.name);
  assert.equal(material.color.getHex(), original.color.getHex());
  for (const map of ["map", "normalMap", "roughnessMap"]) assert.equal(material[map], original[map]);
  assert.equal(material.roughness, .30);
  assert.equal(material.metalness, .58);
  assert.match(material.customProgramCacheKey(), /turned-alloy/);
  const shader = { vertexShader: ShaderLib.standard.vertexShader, fragmentShader: ShaderLib.standard.fragmentShader };
  material.onBeforeCompile(shader);
  assert.match(shader.fragmentShader, /float stripe=/);
  assert.match(shader.vertexShader, /alloyPosition=position/);
}
test("BRZ preview and detached road wheels share the factory dark finish without tinting chrome or rubber", () => {
  const original = source(), chrome = new MeshStandardMaterial({name: BRZ_FACTORY_RIM+"_chrome"});
  const rubber = new MeshStandardMaterial({name:"tire"});
  const geometry = new BoxGeometry(), root = new Group(), wheels = Array.from({length:4}, () => new Group());
  const meshes = wheels.map(wheel => { const mesh = new Mesh(geometry, original); wheel.add(mesh); return mesh; });
  const cap = new Mesh(geometry, chrome), tire = new Mesh(geometry, rubber);
  const multi = new Mesh(geometry, [original, chrome]);
  root.add(cap, tire, multi);
  const preview = createVehicleMaterial(original, false, "brz");
  check(preview, original);
  const finish = prepareBrzFactoryRims([root,...wheels]);
  check(meshes[0].material, original);
  for (const mesh of meshes) {
    assert.equal(mesh.material, meshes[0].material);
    assert.equal(mesh.geometry, geometry);
  }
  assert.equal(multi.material[0], meshes[0].material);
  assert.equal(multi.material[1], chrome);
  assert.equal(cap.material, chrome);
  assert.equal(tire.material, rubber);
  assert.equal(original.roughness, .8);
  assert.equal(original.metalness, .92);
  let disposed = 0;
  meshes[0].material.addEventListener("dispose", () => disposed++);
  finish.dispose(); finish.dispose();
  assert.equal(disposed, 1);
  assert.ok(meshes.every(mesh => mesh.material === original));
  assert.equal(multi.material[0], original);
  const other = createVehicleMaterial(original, false, "supra");
  assert.doesNotMatch(other.customProgramCacheKey(), /turned-alloy/);
  [preview,other,original,chrome,rubber].forEach(m=>m.dispose()); geometry.dispose();
  [original.map,original.normalMap,original.roughnessMap].forEach(map=>map.dispose());
});
test("selected BRZ dark rim color gains highlights, returns to factory, and leaves silver unchanged", () => {
  const original = source(), root = new Group(), geometry = new BoxGeometry();
  const meshes = Array.from({length:4},()=>new Mesh(geometry,original));
  root.add(...meshes);
  const restore = applyGarageRims(root,"brz","factory","#202226");
  assert.equal(meshes[0].material.color.getHexString(),"202226");
  assert.equal(meshes[0].material.roughness,.30);
  assert.match(meshes[0].material.customProgramCacheKey(),/turned-alloy/);
  restore();
  assert.ok(meshes.every(mesh=>mesh.material===original));
  const restoreSilver = applyGarageRims(root,"brz","factory","#c7cdd7");
  assert.equal(meshes[0].material.roughness,.27);
  assert.doesNotMatch(meshes[0].material.customProgramCacheKey(),/turned-alloy/);
  restoreSilver();
  assert.ok(meshes.every(mesh=>mesh.material===original));
  original.dispose(); geometry.dispose();
  [original.map,original.normalMap,original.roughnessMap].forEach(map=>map.dispose());
});

test("the pinned BRZ export identifies exactly one authored dark face per wheel", t => {
  const path = new URL("../public/models/vehicles/land/sports-cars/brz/model.glb", import.meta.url);
  const ready = statSync(path).size > 1000;
  if (!ready && !process.env.REQUIRE_GARAGE_GLB) return t.skip("Fetch the BRZ Git LFS model.");
  assert.ok(ready, "CI requires the actual BRZ GLB");
  const bytes = readFileSync(path);
  assert.equal(bytes.toString("ascii", 0, 4), "glTF");
  const gltf = JSON.parse(bytes.toString("utf8", 20, 20 + bytes.readUInt32LE(12)));
  const wheelNames = ["WHEEL_FL", "WHEEL_FR", "WHEEL_RL", "WHEEL_RR"];
  for (const name of wheelNames) {
    const node = gltf.nodes.find(node => node.name === name && node.mesh !== undefined);
    assert.ok(node, name);
    const slots = gltf.meshes[node.mesh].primitives.map(primitive => gltf.materials[primitive.material].name);
    assert.equal(slots.filter(slot => slot === BRZ_FACTORY_RIM).length, 1);
    assert.ok(slots.includes(BRZ_FACTORY_RIM + "_chrome"));
    assert.ok(slots.some(slot => /tyre/i.test(slot)));
    assert.ok(slots.some(slot => /disc/i.test(slot)));
  }
  const source = gltf.materials.find(material => material.name === BRZ_FACTORY_RIM).pbrMetallicRoughness;
  assert.ok(Math.max(...source.baseColorFactor.slice(0,3)) < .10, "factory face is dark alloy");
});
