import test from "node:test";
import assert from "node:assert/strict";
import { BufferAttribute, BufferGeometry, Group, Mesh, MeshPhysicalMaterial, Texture } from "three";
import { prepareTrialSurfaces } from "../src/vehicles/tools/trialSurfaces.ts";
import { FLEET_SURFACES, sharedFleetRoughness } from "../src/vehicles/tools/fleetMaterialLibrary.ts";

function draw(name, material, vertices, count = 2496) {
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(vertices * 3), 3));
  g.setIndex(new BufferAttribute(new Uint16Array(count), 1));
  return Object.assign(new Mesh(g, material), { name });
}

test("Mission 500 replaces the sidewall print on isolated slicks only and shares one finish", () => {
  const model = "review-camry-stock-car-nascar-2015";
  const stock = new MeshPhysicalMaterial({name:"camry:Vehicle_Exterior_mm_tyre1", map:new Texture()});
  stock.userData.avenlab = {id:"material_8"};
  const wheels = Array.from({length:4}, () => draw("slick", stock, 546));
  const mismatch = draw("changed", stock, 546, 2493);
  const rim = draw("rim", new MeshPhysicalMaterial({name:"camry:Vehicle_Exterior_mm_wheel1", map:new Texture()}),1648,5676);
  const other = draw("other",stock.clone(),546);
  other.material.userData.avenlab.id = "material_18";
  const all = [...wheels,mismatch,rim,other];
  const original = all.map(m => m.material);
  const steering = new Group().add(...all);
  const release = prepareTrialSurfaces(model, new Group(), steering);
  const finish = wheels[0].material;
  assert.equal(finish.map, null);
  assert.equal(finish.roughnessMap, sharedFleetRoughness("rubber-micrograin"));
  assert.equal(finish.color.getHexString(), FLEET_SURFACES["tire-rubber"].color.slice(1));
  assert.ok(wheels.every(mesh => mesh.material === finish));
  assert.ok(all.slice(4).every((mesh,i) => mesh.material === original[i+4]));
  let disposed = 0;
  finish.addEventListener("dispose", () => disposed++);
  release();
  assert.equal(disposed,1);
  assert.ok(all.every((mesh,i) => mesh.material === original[i]));
  assert.ok(stock.map);
  const restore = prepareTrialSurfaces("review-camry-xv70-hybrid", steering);
  assert.equal(wheels[0].material,stock);
  restore();
});

test("Granvia keeps the tire relief and diffuse detail while removing the metallic gray sheen", () => {
  const height = new Texture({width:1024,height:1024});
  const factory = new MeshPhysicalMaterial({name:"tire",transparent:true, metalness:.5, map:new Texture(),normalMap:height});
  factory.specularColor.setRGB(2,2,2);
  const tire = draw("luntaiazz003",factory,550);
  const restore = prepareTrialSurfaces("review-granvia-hybrid",new Group().add(tire));
  assert.equal(tire.material.bumpMap,height);
  assert.equal(tire.material.map,factory.map);
  assert.equal(tire.material.transparent,false);
  assert.equal(tire.material.metalness,0);
  assert.equal(tire.material.specularColor.r,1);
  assert.equal(tire.material.roughness,FLEET_SURFACES["tire-rubber"].roughness);
  assert.ok(tire.material.color.r < .1);
  restore();
  assert.equal(tire.material,factory);
  assert.equal(factory.specularColor.r,2);
});
