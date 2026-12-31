import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { Group, Mesh, MeshStandardMaterial, Raycaster, Vector3 } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { fitCx30Surfaces } from "../src/vehicles/tools/cx30Surfaces.ts";
import { cleanRoadMarks } from "../src/vehicles/tools/roadIdentity.ts";
import { fitWheelWells } from "../src/vehicles/tools/wheelWell.ts";
import { prepareVehicleVisual } from "../src/vehicles/tools/vehicleMaterials.ts";
import { lensProfiles } from "../src/vehicles/tools/roadLensData.ts";
import { prepareRoadLampSurface } from "../src/vehicles/tools/roadLampSurface.ts";
import { checkWheelClearance } from "../scripts/check-wheel-clearance.mjs";

async function load(t) {
  const bytes = await readFile(new URL("../public/models/vehicles/land/suvs/cx30/model.glb", import.meta.url));
  if (bytes.toString("utf8", 0, 7) === "version") {
    if (process.env.REQUIRE_GARAGE_GLB === "1") assert.fail("Missing CX-30 asset");
    return t.skip("Fetch the CX-30 Git LFS model");
  }
  return (await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), "")).scene;
}

test("CX-30 rejects an unrelated car and an unmatched export", () => {
  const body = new Mesh(undefined, new MeshStandardMaterial({ name: "body" }));
  body.name = "BODYWORK_MESH";
  const root = new Group().add(body);
  const original = body.material;
  assert.equal(fitCx30Surfaces("mini", root), undefined);
  assert.equal(fitCx30Surfaces("cx30", root), undefined);
  assert.equal(body.material, original);
});

test("CX-30 hides the rear seat and painted door returns on both sides without reducing tire clearance", async t => {
  const source = await load(t);
  if (!source) return;
  checkWheelClearance(source, "cx30");
  const preview = prepareVehicleVisual(source, "cx30");
  const { root } = preview;
  root.updateMatrixWorld(true);
  // Sample the visible arc above the tire, including the pale patches
  // that used to show through the forward side of each rear tub.
  for (const sign of [-1, 1]) {
    const ray = new Raycaster(new Vector3(), new Vector3(-sign, 0, 0), 0, 1.5);
    for (const degrees of [-50, -20, 0, 15, 30, 45, 50, 60, 75]) {
      const angle = degrees * Math.PI / 180;
      for (const r of [.36, .39, .418, .45]) {
        ray.ray.origin.set(sign * 2, -.505 + r * Math.cos(angle), -1.374 + r * Math.sin(angle));
        const hit = ray.intersectObject(root, true)[0];
        assert.equal(hit?.object.name, "bottom001", [sign, degrees, r].join("/"));
      }
    }
  }
  const trim = root.getObjectByName("bottom001"), paint = root.getObjectByName("BODYWORK_MESH");
  assert.equal(trim.material.map.name, "cx30-diamond-grille");
  assert.equal(trim.geometry.index.count, 77007);
  assert.equal(trim.geometry.attributes.uv.getX(0), trim.geometry.attributes.uv.getX(200));
  assert.notEqual(trim.geometry.attributes.uv.getX(9222), trim.geometry.attributes.uv.getX(9300));
  assert.ok(paint.material.roughnessMap?.generateMipmaps);
  assert.ok(paint.material.clearcoat > 0);
  assert.equal(paint.material.transmission, 0);
  assert.equal(source.getObjectByName(paint.name).geometry.attributes.uv, undefined);
  assert.equal(source.getObjectByName(trim.name).geometry.index.count, 80433);
  preview.dispose();
});

test("CX-30 live fit keeps the four hubs, glass, and lamp profiles independent, then restores the resource", async t => {
  const root = await load(t);
  if (!root) return;
  const originals = [];
  root.traverse(m => { if (m.isMesh) originals.push([m, m.geometry, m.material]); });
  const wheels = ["FL", "FR", "RL", "RR"].map(tag => root.getObjectByName("WHEEL_" + tag).removeFromParent());
  const wells = fitWheelWells(root, "cx30", wheels);
  const marks = cleanRoadMarks(root, "cx30", wheels);
  const release = fitCx30Surfaces("cx30", root, wheels);
  for (const wheel of wheels) {
    const [rim, original] = originals.find(([m]) => wheel.getObjectById(m.id) && m.material.name === "rim");
    assert.ok([154, 156].includes((original.index.count - rim.geometry.index.count) / 3));
    assert.equal(rim.material.transmission, 0);
    assert.equal(rim.material.metalness, .78);
  }
  for (const name of ["light_panel_part001_2", "light_panel_part001_4"]) {
    const cover = root.getObjectByName(name).material;
    assert.ok(cover.transparent && !cover.depthWrite && cover.opacity > 0 && cover.opacity < 1);
    assert.equal(cover.transmission, 0);
  }
  const draw = prepareRoadLampSurface(lensProfiles.cx30, 1);
  const { position, lensRole } = draw.geometry.attributes;
  const roles = new Set();
  for (const v of draw.geometry.index.array) {
    const role = lensRole.getX(v);
    const x = position.getX(v), z = position.getZ(v);
    roles.add([role, Math.sign(x), Math.sign(z)].join("/"));
  }
  for (const sign of [-1, 1]) {
    assert.ok(roles.has("1/" + sign + "/1"));
    assert.ok(roles.has("4/" + sign + "/-1"));
    assert.ok(roles.has("5/" + sign + "/-1"));
    for (const z of [-1, 1]) assert.ok(roles.has([sign > 0 ? 6 : 7, sign, z].join("/")));
  }
  draw.dispose();
  release();
  marks();
  wells();
  assert.ok(originals.every(([m, geometry, material]) => m.geometry === geometry && m.material === material));
});
