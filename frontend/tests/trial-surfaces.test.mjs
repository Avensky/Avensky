import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { BoxGeometry, Group, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, Texture } from "three";
import { prepareTrialSurfaces } from "../src/vehicles/tools/trialSurfaces.ts";
import { prepareGaragePointLights } from "../src/game/preview/garagePointLights.ts";
import { projectShowroomModel } from "../src/game/preview/showroomProjection.ts";
import { loadVehicleGeometry } from "../scripts/load-vehicle-geometry.mjs";
import { vehicleModelUrl } from "../src/vehicles/assetCatalog.ts";

test("GT-R Patrol paint and tires ignore surface alpha without removing glazing, cutouts or markings", () => {
  const body = new Group(), wheels = new Group(), geo = new BoxGeometry();
  const map = new Texture(), mask = new Texture();
  const source = new MeshPhysicalMaterial({ color: "#384356", opacity: .12, transparent: true,
    transmission: 1, depthWrite: false, map, alphaMap: mask });
  const mesh = (name, material = source) => Object.assign(new Mesh(geo, material), { name });
  const paint = mesh("Body"), tire = mesh("TireRubber"), glass = mesh("Windscreen");
  const excluded = ["WindshieldWiper", "WindowFrame", "Grille", "WheelBadge", "BodyDecal", "Red_Glass", "Headlight"].map(n => mesh(n));
  const cutout = new MeshStandardMaterial({ name: "Body", map, alphaTest: .35 });
  const slots = [cutout, new MeshStandardMaterial({ name: "R35Paint_Material1", transparent: true }),
    new MeshStandardMaterial({ name: "window", color: 0 }), new MeshStandardMaterial({ name: "badge", transparent: true })];
  const assembly = mesh("Body", slots);
  body.add(paint, glass, assembly, ...excluded);
  wheels.add(tire);
  const release = prepareTrialSurfaces("stage-nissan-gt-r-black-edition", body, wheels);
  for (const material of [paint.material, tire.material, assembly.material[1]]) {
    assert.equal(material.transparent, false);
    assert.ok(material.depthWrite && material.opacity === 1 && !material.alphaMap && !material.transmission);
  }
  assert.equal(paint.material, tire.material);
  assert.equal(paint.material.map, map);
  assert.equal(paint.material.color.getHex(), source.color.getHex());
  assert.equal(assembly.material[0], cutout);
  assert.equal(assembly.material[3], slots[3]);
  for (const part of excluded) assert.equal(part.material, source, part.name);
  for (const pane of [glass.material, assembly.material[2]]) {
    assert.ok(pane.transparent && !pane.depthWrite && pane.opacity > 0 && pane.opacity < .4);
    assert.notEqual(pane.color.getHex(), 0);
  }
  assert.ok(source.transparent && source.alphaMap === mask && source.transmission === 1);
  let releases = 0;
  for (const m of [paint.material, glass.material, ...assembly.material, source, map, mask])
    m.addEventListener("dispose", () => releases++);
  release(); release();
  assert.equal(releases, 4);
  assert.equal(assembly.material, slots);
  assert.ok([paint, tire, glass].every(m => m.material === source));
  prepareTrialSurfaces("stage-van", body, wheels)();
  assert.equal(tire.material, source);
});

test("scaled ship keeps multiple hull colors, paint maps, glazing and navigation light materials", () => {
  const root = new Group(), map = new Texture();
  const hull = new MeshStandardMaterial({ color: "#be2427", map });
  const glass = new MeshStandardMaterial({ transparent: true, opacity: .24 });
  const signal = new MeshStandardMaterial({ emissive: "#ffff99" });
  const slots = [hull, glass, signal], ship = new Mesh(new BoxGeometry(), slots);
  root.add(ship, new Mesh(ship.geometry, hull));
  const original = hull.onBeforeCompile;
  const releaseLight = prepareGaragePointLights(root, "vehicle");
  const releaseProjection = projectShowroomModel(root);
  assert.equal(ship.material, slots);
  assert.equal(hull.map, map);
  assert.equal(hull.color.getHexString(), "be2427");
  assert.equal(signal.emissive.getHexString(), "ffff99");
  assert.doesNotMatch(glass.customProgramCacheKey(), /showroom-rim/);
  const shader = { fragmentShader: "#include <lights_fragment_maps>\n#include <opaque_fragment>" };
  hull.onBeforeCompile(shader);
  assert.match(shader.fragmentShader, /vehicleNormal/);
  assert.equal(shader.fragmentShader.match(/float rim/g)?.length, 1);
  releaseProjection();
  assert.doesNotMatch(hull.customProgramCacheKey(), /showroom-rim/);
  releaseLight();
  assert.equal(hull.onBeforeCompile, original);
});

test("the installed A80 trial uses its color palette and a transparent windshield", async t => {
  const bytes = await readFile(new URL("../public" + vehicleModelUrl("supra-1998"), import.meta.url));
  if (bytes.toString("ascii", 0, 4) !== "glTF") return t.skip("Git LFS model unavailable");
  const { scene } = await loadVehicleGeometry(bytes);
  const copy = scene.clone(true);
  const release = prepareTrialSurfaces("stage-supra-1998", copy);
  const materials = new Map();
  copy.traverse(node => { if (node.isMesh) materials.set(node.material.name, node.material); });
  assert.equal(materials.get("wigeon").color.getHexString(), "c41b24");
  assert.equal(materials.get("wigeon_glass").transparent, true);
  assert.equal(materials.get("wigeon_glass").depthWrite, false);
  release();
  copy.traverse(node => { if (node.isMesh) assert.equal(node.material, scene.getObjectByName(node.name).material); });
});

test("Patrol generic and unlit slots stay solid, transparent overlays and glazing survive",async()=>{
  const {MeshBasicMaterial}=await import('three');
  const paint=new MeshBasicMaterial({name:"Texture_15",transparent:true,opacity:.2,depthWrite:false});
  const brake=new MeshStandardMaterial({name:"breaks",transparent:true});
  const glass=new MeshStandardMaterial({name:"Window",transparent:true});
  const logo=new MeshStandardMaterial({name:"PoliceDecal",transparent:true});
  const slots=[paint,brake,glass,logo],mesh=new Mesh(new BoxGeometry(),slots);
  const restore=prepareTrialSurfaces("stage-nissan-gt-r-black-edition",mesh);
  for(const m of mesh.material.slice(0,2))assert.ok(m.opacity===1 && !m.transparent && m.depthWrite);
  assert.ok(mesh.material[2].transparent);
  assert.equal(mesh.material[3],logo);
  restore();
  assert.equal(mesh.material,slots);
  assert.equal(paint.opacity,.2);
});
