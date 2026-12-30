import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { Box3, Group, Raycaster, Texture, Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { fitTrxCab } from "../src/vehicles/tools/trxCab.ts";

test("no cab repair on unrelated, miniature or incomplete vehicles", () => {
  const root = new Group(), cab = new Group(), cap = new Group();
  assert.equal(fitTrxCab(root), undefined);
  cab.name = "RAM09_Cab";
  cap.name = "RAM09_Bulkhead";
  root.add(cab.add(cap.add(new Group(), new Group(), new Group())));
  assert.equal(fitTrxCab(root), undefined);
  assert.equal(cap.children.length, 3);
});

// Run against the private staging model when mounted. Keep the source out of Git.
const file = process.env.TRX_RECOVERY_GLB;
test("W09 retained channels, closed-door seams, rear glass, rig clearance and cache lifetime", {skip: !file}, async () => {
  const bytes = await readFile(file);
  const loader = new GLTFLoader().register(() => ({
    name: "geometryOnly", loadTexture: async () => new Texture(),
  }));
  const {scene} = await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), "");
  const cap = scene.getObjectByName("RAM09_Bulkhead");
  const [shell, glass, backing] = cap.children;
  const body = scene.getObjectByName("RAM09_3_Mesh021");
  const trim = scene.getObjectByName("RAM09_6_Mesh003");
  scene.updateMatrixWorld(true);
  const originals = new Map();
  scene.traverse(o => { if (o.isMesh) originals.set(o, o.geometry); });
  const originalSkin = body.geometry.attributes.position.array.slice();
  const originalBounds = new Box3().setFromObject(scene, true);
  const ray = new Raycaster();
  function nearest(origin, direction) {
    ray.set(new Vector3(...origin), new Vector3(...direction));
    return ray.intersectObjects([shell, backing, body, trim, glass], false)[0]?.object;
  }
  for (const side of [-1,1]) {
    assert.equal(nearest([.005237 + side*.65,2.1,-.122], [0,-1,0]), shell);
    assert.equal(nearest([side*1.1,.604,.0435], [-side,0,0]), body);
  }
  const restore = fitTrxCab(scene);
  assert.ok(restore);
  assert.equal(fitTrxCab(scene), undefined);
  assert.deepEqual(body.geometry.index.array, originals.get(body).index.array);
  assert.deepEqual(originals.get(body).attributes.position.array, originalSkin);
  assert.deepEqual(new Box3().setFromObject(scene, true), originalBounds);
  for (const side of [-1,1]) {
    for (const z of [-.21,-.18,-.12,-.08,-.02,0,.2]) {
      assert.equal(nearest([.005237 + side*.65,2.1,z], [0,-1,0]), trim, "roof stripe");
    }
    assert.equal(nearest([.005237 + side*.65,2.1,-.228], [0,-1,0]), backing, "stripe return");
    for (const y of [.56,.60,.63,.66]) {
      assert.equal(nearest([side*1.1,y,.0435], [-side,0,0]), trim, "rocker");
    }
    assert.equal(nearest([side*1.1,1.46,.0254], [-side,0,0]), trim, "post");
    assert.equal(nearest([side*1.1,1.65,-.16], [-side,0,0]), shell, "pillar");
  }
  assert.equal(nearest([0,1.60,-.4],[0,0,1]), glass);
  const bed = new Box3().setFromObject(scene.getObjectByName("towtruck_LOD0"), true);
  assert.ok(new Box3().setFromObject(cap,true).min.z - bed.max.z >= .024);
  const changes = [...originals].filter(([m,g]) => m.geometry !== g).map(([m]) => m);
  assert.deepEqual(new Set(changes), new Set([body,shell,backing]));
  let disposed = 0;
  for (const m of changes) {
    assert.ok(m.geometry.attributes.position.array.every(Number.isFinite));
    assert.ok(m.geometry.attributes.normal.array.every(Number.isFinite));
    m.geometry.addEventListener("dispose", () => disposed++);
  }
  restore(); restore();
  assert.equal(disposed,3);
  for (const [m,g] of originals) assert.equal(m.geometry,g);
  const x = body.geometry.attributes.position;
  x.setZ(12412,-.19);
  assert.equal(fitTrxCab(scene), undefined, "a changed cut must be left intact");
  for (const [m,g] of originals) assert.equal(m.geometry,g);
});
