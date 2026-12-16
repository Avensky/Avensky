import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { BoxGeometry, BufferAttribute, BufferGeometry, Group, Mesh, MeshStandardMaterial } from "three";
import { createServer } from "vite";
import { loadVehicleGeometry } from "../scripts/load-vehicle-geometry.mjs";
import { prepareLampLenses } from "../src/vehicles/tools/lampLenses.ts";
import { prepareAe86FleetTrim } from "../src/vehicles/tools/assetMaterialRepairs.ts";
import { prepareVehicleVisual } from "../src/vehicles/tools/vehicleMaterials.ts";
import { splitAe86DriverDoor } from "../src/game/preview/ae86DriverDoor.ts";

test("the fixed AE86 covers and clear popup lenses can share a source without sharing a tint", () => {
  const root = new Group(), geometry = new BoxGeometry();
  const original = new MeshStandardMaterial({ name: "LampCovers.002" });
  const fixed = new Mesh(geometry, original), popup = new Mesh(geometry, original);
  fixed.name = "LightLenses";
  popup.name = "HeadlightLenses";
  root.add(fixed, popup);
  for (const model of ["ae86", "brz"]) {
    const release = prepareLampLenses(root, model);
    assert.equal(fixed.material !== popup.material, model === "ae86");
    assert.equal(fixed.material.onBeforeCompile !== popup.material.onBeforeCompile, model === "ae86");
    for (const { material } of [fixed, popup]) {
      assert.ok(material.transparent && !material.depthWrite && material.opacity > 0 && material.opacity < 1);
    }
    assert.equal(original.transparent, false);
    let disposed = 0;
    fixed.material.addEventListener("dispose", () => disposed++);
    release();
    assert.equal(disposed, 1);
    assert.equal(fixed.material, original);
    assert.equal(popup.material, original);
  }
  original.color.setHex(0xd29331);
  const restore = prepareLampLenses(root, "ae86");
  assert.equal(fixed.material, popup.material);
  assert.equal(fixed.material.color.getHex(), 0xd29331);
  restore();
  original.dispose();
  geometry.dispose();
});

test("simplified AE86 groups only lens faces for the garage, keeping one traffic material", async t => {
  const vite = await createServer({ configFile: false, appType: "custom", logLevel: "error",
    optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, hmr: false, ws: false } });
  t.after(() => vite.close());
  const { prepareGarageFleetVehicle } = await vite.ssrLoadModule("/src/game/preview/prepareGarageFleetVehicle.ts");
  const points = [[.45,.68,-2,204], [.1,.9,.72,255], [.66,.68,-2,204], [-.21,.95,-1.73,255],
    [.5,.48,2.07,204], [.68,.60,1.85,204], [0,.6,0,204], [.28,.68,-2,204]];
  const vertices = points.flatMap(([x,y,z]) => [x,y,z, x+.001,y,z, x,y+.001,z]);
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(vertices), 3));
  geometry.setAttribute("color", new BufferAttribute(new Uint8Array(points.flatMap(p => Array(9).fill(p[3]))), 3, true));
  geometry.setIndex(Array.from({ length: vertices.length / 3 }, (_, i) => i));
  const traffic = geometry.clone();
  prepareAe86FleetTrim(traffic);
  assert.equal(traffic.groups.length, 0);
  prepareAe86FleetTrim(geometry, true);
  assert.deepEqual(geometry.getAttribute("color").array, traffic.getAttribute("color").array);
  const rgb = geometry.getAttribute("color");
  assert.ok(rgb.getX(0) > .3 && rgb.getY(0) < .01);
  assert.ok(rgb.getX(3) < .01 && rgb.getX(9) < .01);
  for (const i of [6, 12, 15]) assert.ok(rgb.getX(i) > .5 && rgb.getY(i) > .1);
  assert.equal(rgb.getX(18), .8);
  assert.ok(rgb.getZ(21) > rgb.getX(21));
  assert.deepEqual(geometry.groups.map(g => [g.start,g.count,g.materialIndex]), [[0,9,0],[9,15,1]]);
  const index = geometry.index.array;
  assert.deepEqual([...index.slice(0,9)].sort((a,b) => a-b), [3,4,5,9,10,11,18,19,20]);
  assert.deepEqual([...index].sort((a,b) => a-b), [...traffic.index.array]);
  for (let i = 0; i < index.length; i += 3) assert.deepEqual([...index.slice(i,i+3)], [index[i],index[i]+1,index[i]+2]);
  const source = new Group(), trim = new Mesh(geometry, new MeshStandardMaterial({ name: "trim", vertexColors: true }));
  source.add(trim);
  const preview = prepareGarageFleetVehicle(source);
  const [base, glass] = preview.root.children[0].material;
  assert.equal(preview.root.children[0].geometry, geometry);
  assert.ok(!base.transparent && glass.transparent && !glass.depthWrite);
  assert.ok(!Array.isArray(trim.material) && !trim.material.transparent);
  let disposed = false;
  glass.addEventListener("dispose", () => { disposed = true; });
  preview.dispose();
  assert.equal(disposed, true);
  traffic.dispose();
  geometry.dispose();
  trim.material.dispose();
});

test("installed AE86 has black wipers, two-tone cloth and door-mounted cabin hardware", async t => {
  const path = process.env.AVENSKY_AE86_MODEL_PATH ??
    new URL("../public/models/vehicles/land/sports-cars/ae86/model.glb", import.meta.url);
  const bytes = await readFile(path);
  if (bytes.toString("ascii", 0, 4) !== "glTF") return t.skip("Install the original AE86 through Git LFS");
  const { scene } = await loadVehicleGeometry(bytes);
  const car = prepareVehicleVisual(scene, "ae86"), other = prepareVehicleVisual(scene, "ae86");
  t.after(() => { car.dispose(); other.dispose(); });
  const part = (root, name) => root.getObjectsByProperty("isMesh", true).find(m => m.material.name === name);
  for (const name of ["Trim2.002", "Interior.002", "InteriorPlastic.002"]) {
    const original = part(scene, name), changed = part(car.root, name);
    assert.equal(changed.geometry, part(other.root, name).geometry);
    assert.notEqual(changed.material, part(other.root, name).material);
    assert.equal(original.geometry.getAttribute("color"), undefined);
    assert.equal(original.geometry.index, changed.geometry.index);
    assert.equal(original.geometry.getAttribute("position"), changed.geometry.getAttribute("position"));
    assert.ok(changed.material.vertexColors && changed.geometry.getAttribute("color").normalized);
  }
  const trim = part(car.root, "Trim2.002").geometry.getAttribute("color");
  for (const i of [2645, 5400, 11557, 12260]) assert.ok(trim.getX(i) < .01 && trim.getZ(i) < .01);
  assert.ok(trim.getX(2644) > .01 && trim.getX(12261) > .01);
  const seats = part(car.root, "Interior.002").geometry.getAttribute("color");
  const reds = new Set();
  for (let i = 10906; i < 14878; i++) reds.add(seats.getX(i));
  assert.equal(reds.size, 2);
  const dispose = splitAe86DriverDoor(car.root);
  assert.equal(typeof dispose, "function");
  t.after(dispose);
  for (const [suffix, triangles] of [[6,5306],[7,1628]]) {
    const door = car.root.getObjectByName("door_right_driver_" + suffix);
    assert.equal(door.geometry.index.count, triangles * 3);
    assert.ok(door.geometry.hasAttribute("color"));
  }
});
