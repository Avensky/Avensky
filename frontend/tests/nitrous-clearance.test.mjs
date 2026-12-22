import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Box3, Ray, Triangle, Vector3 } from "three";
import { loadVehicleGeometry } from "../scripts/load-vehicle-geometry.mjs";
import { vehicleModelUrl } from "../src/vehicles/assetCatalog.ts";
import { cargoFits, interceptorRise } from "../src/vehicles/nitrousFits.ts";

// Private meshes are checked by the scoped staging survey. Bind each
// measurement to that exact object so an asset replacement requires a rescan.
const evidence = JSON.parse(await readFile(new URL("./fleet-bottle-survey.json", import.meta.url)));
const catalog = JSON.parse(await readFile(new URL("../scripts/staging-world-models.json", import.meta.url)));
for (const [id, [z, floor]] of Object.entries(cargoFits)) {
  test(id + " has a supported cargo tray and clear bottle envelope", async () => {
    if (id.startsWith("stage-") && id !== "stage-supra-1998") {
      const row = evidence.find(entry => entry.id === id);
      assert.ok(row && row.lid > .20 && row.spread < .0175);
      assert.deepEqual([row.z,row.floor],[z,floor]);
      assert.equal(catalog.find(m=>m.url.endsWith("/"+id.slice(6)+".glb"))?.sha256,row.sha256);
      return;
    }
    const url = new URL("../public" + vehicleModelUrl(id.replace(/^stage-/, "")), import.meta.url);
    const { scene } = await loadVehicleGeometry(await readFile(url));
    scene.updateMatrixWorld(true);
    const lift = id === "interceptor" ? interceptorRise : 0;
    const envelope = new Box3(new Vector3(-.25, floor + (lift ? .014 : .028), z - .095), new Vector3(.25, floor + lift + .20, z + .095));
    const samples = [-.185, 0, .185].flatMap(x => [-.06, 0, .06].map(dz => ({
      ray: new Ray(new Vector3(x, floor + .03, z + dz), new Vector3(0, -1, 0)), top: -Infinity,
    })));
    const triangle = new Triangle(), hit = new Vector3();
    scene.traverse(mesh => {
      if (!mesh.isMesh) return;
      const { index, attributes: { position } } = mesh.geometry;
      const vertex = (out, i) => out.fromBufferAttribute(position, index ? index.getX(i) : i).applyMatrix4(mesh.matrixWorld);
      for (let i = 0; i < (index?.count ?? position.count); i += 3) {
        const a = vertex(triangle.a, i), b = vertex(triangle.b, i + 1), c = vertex(triangle.c, i + 2);
        if (Math.max(a.z, b.z, c.z) < z - .095 || Math.min(a.z, b.z, c.z) > z + .095 ||
            Math.max(a.x, b.x, c.x) < -.25 || Math.min(a.x, b.x, c.x) > .25) continue;
        assert.ok(!envelope.intersectsTriangle(triangle), mesh.name + " crosses the bottle");
        for (const sample of samples) {
          if (sample.ray.intersectTriangle(a, b, c, false, hit)) sample.top = Math.max(sample.top, hit.y);
        }
      }
    });
    assert.ok(samples.every(({ top }) => Math.abs(top - floor) < .018), "unsupported tray");
  });
}

test("all FR-S nozzles sit within 11 mm of the full-detail skin",async()=>{
  const {ports}=await import("../src/vehicles/purgePorts.ts");
  const {Raycaster}=await import("three");
  const {scene}=await loadVehicleGeometry(await readFile(new URL("../public"+vehicleModelUrl("brz"),import.meta.url)));
  scene.updateMatrixWorld(true);
  for (const port of Object.values(ports)) for (const side of [-1,1]){
    const [surface]=new Raycaster(new Vector3(port.x*side,2,port.z),new Vector3(0,-1,0)).intersectObject(scene);
    assert.ok(surface && port.y>=surface.point.y && port.y-surface.point.y<.011,port.label);
  }
});
