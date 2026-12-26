import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Box3, BoxGeometry, BufferAttribute, BufferGeometry, Group, Mesh, MeshStandardMaterial, Vector3 } from "three";
import sharp from "sharp";
import { createServer } from "vite";
import { parseGlb } from "../scripts/garage-parts.mjs";
import { loadVehicleGeometry } from "../scripts/load-vehicle-geometry.mjs";
import outlets from "../src/vehicles/tools/exhaustOutlets.json" with { type: "json" };
import { ae86DetailSlot } from "../src/vehicles/tools/ae86Details.ts";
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

test("installed AE86 has detailed steering, exhaust, wipers, cloth and door hardware", async t => {
  const path = process.env.AVENSKY_AE86_MODEL_PATH ??
    new URL("../public/models/vehicles/land/sports-cars/ae86/model.glb", import.meta.url);
  const bytes = await readFile(path);
  if (bytes.toString("ascii", 0, 4) !== "glTF") return t.skip("Install the original AE86 through Git LFS");
  const { scene } = await loadVehicleGeometry(bytes);
  // The geometry loader stubs image uploads. Decode the actual wheel texel
  // and supply its measured dimensions to the material repair.
  const doc = parseGlb(bytes);
  const slot = doc.materials.find(m => m.name === "SteeringWheel.002");
  const texture = doc.textures[slot.pbrMetallicRoughness.baseColorTexture.index];
  const image = doc.images[texture.extensions?.EXT_texture_webp?.source ?? texture.source];
  const view = doc.bufferViews[image.bufferView];
  const start = 28 + bytes.readUInt32LE(12) + (view.byteOffset ?? 0);
  const { data, info } = await sharp(bytes.subarray(start, start + view.byteLength)).raw().toBuffer({ resolveWithObject: true });
  assert.deepEqual([...data], [255,255,255]);
  const originalWheel = scene.getObjectByName("SteeringWheel");
  originalWheel.material.map.image = { width: 32, height: 32 };
  assert.equal(ae86DetailSlot(originalWheel, originalWheel.material), undefined, "Preserve other artwork");
  originalWheel.material.map.image = info;
  const car = prepareVehicleVisual(scene, "ae86"), other = prepareVehicleVisual(scene, "ae86");
  t.after(() => { car.dispose(); other.dispose(); });
  const part = (root, name) => root.getObjectsByProperty("isMesh", true).find(m => m.material.name === name);
  for (const name of ["Trim2.002", "Interior.002", "InteriorPlastic.002", "SteeringWheel.002"]) {
    const original = part(scene, name), changed = part(car.root, name);
    assert.equal(changed.geometry, part(other.root, name).geometry);
    assert.notEqual(changed.material, part(other.root, name).material);
    assert.equal(original.geometry.getAttribute("color"), undefined);
    assert.equal(original.geometry.index, changed.geometry.index);
    const before = original.geometry.getAttribute("position"), after = changed.geometry.getAttribute("position");
    if (name === "Trim2.002") {
      assert.notEqual(before, after);
      assert.equal(before.count, after.count);
      for (const key of ["normal", "uv"]) assert.equal(original.geometry.getAttribute(key), changed.geometry.getAttribute(key));
      original.updateWorldMatrix(true, false);
      const frame = scene.matrixWorld.clone().invert().multiply(original.matrixWorld);
      let front = 0, crown = 0, rear = 0;
      for (let i = 0; i < before.count; i++) {
        const a = new Vector3().fromBufferAttribute(before, i);
        const b = new Vector3().fromBufferAttribute(after, i);
        if (a.equals(b)) continue;
        a.applyMatrix4(frame);
        b.applyMatrix4(frame);
        const x = a.x + .02925;
        if (a.z > 0) {
          assert.ok(Math.abs(Math.abs(x) - .5275) < .0025 && Math.abs(a.z - 1.26) < .405);
          assert.ok(Math.abs(b.x - a.x + Math.sign(x) * .052) < 1e-6);
          if (a.y !== b.y || a.z !== b.z) {
            assert.ok(a.y > .36 && b.y > a.y);
            const radius = Math.hypot(b.y - .2835, b.z - 1.26);
            assert.ok(radius > Math.hypot(a.y - .2835, a.z - 1.26) && radius < .350001);
            crown++;
          }
          front++;
        } else {
          assert.ok(Math.abs(Math.abs(x) - .592) < .002 && Math.abs(a.z + 1.16) < .38);
          assert.ok(a.y > .31 && a.y < .60 && b.y > a.y && b.y - a.y < .106);
          assert.ok(Math.abs(b.x - a.x) < .009);
          assert.equal(b.z, a.z);
          rear++;
        }
      }
      assert.deepEqual([front, crown, rear], [82, 28, 242], "Only the inboard liner seams move");
    } else {
      assert.equal(before, after);
    }
    assert.ok(changed.material.vertexColors && changed.geometry.getAttribute("color").normalized);
  }
  const trim = part(car.root, "Trim2.002").geometry.getAttribute("color");
  for (const i of [2645, 5400, 11557, 12260]) assert.ok(trim.getX(i) < .01 && trim.getZ(i) < .01);
  assert.ok(trim.getX(2644) > .01 && trim.getX(12261) > .01);
  assert.ok(trim.getX(637) < trim.getX(0) && trim.getX(0) < trim.getX(1176), "Dark return, can and bright lip");
  car.root.updateMatrixWorld(true);
  const pipe = part(car.root, "Trim2.002"), lip = new Box3(), point = new Vector3();
  for (let i = 0; i < 2645; i++) {
    pipe.getVertexPosition(i, point).applyMatrix4(pipe.matrixWorld);
    if (point.z < -2.005) lip.expandByPoint(point);
  }
  assert.equal(outlets.ae86.length, 1);
  assert.ok(lip.getCenter(point).distanceTo(new Vector3(...outlets.ae86[0])) < .001);
  const wheel = part(car.root, "SteeringWheel.002"), colors = wheel.geometry.getAttribute("color");
  assert.ok(!wheel.material.transparent && wheel.material.depthWrite);
  assert.ok(colors.getX(2371) > colors.getX(0) && colors.getX(0) > colors.getX(524) &&
    colors.getX(524) > colors.getX(7984), "Spokes, horn pad, leather and boot");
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
