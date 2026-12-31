import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { BufferGeometry, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial, Raycaster, Texture, Vector3 } from "three";
import { cleanTouringIdentity } from "../src/vehicles/tools/touringIdentity.ts";

const id = "review-camry-xv70-hybrid";

test("XV70 hub cleanup requires the cap UV island and leaves the shared finish intact", () => {
  const root = new Group(), shared = new MeshStandardMaterial({name: "Ex_Platic", map: new Texture()});
  function hub(name, count) {
    const geometry = new BufferGeometry(), uv = new Float32BufferAttribute(new Float32Array(340 * count), 2);
    geometry.setAttribute("position", new Float32BufferAttribute(new Float32Array(510 * count), 3));
    geometry.setAttribute("uv", uv);
    for (let i = 0; i < uv.count; i++) uv.setXY(i, .38023, .74125);
    geometry.setIndex(new Array(924 * count).fill(0));
    const mesh = new Mesh(geometry, shared);
    mesh.name = name;
    root.add(mesh);
    return mesh;
  }
  const front = hub("polySurface29", 1), rear = hub("Mesh003_7", 2), changed = hub("polySurface61", 1);
  changed.geometry.attributes.uv.setXY(169, .9, .8);
  assert.equal(cleanTouringIdentity("other", root), undefined);
  const undo = cleanTouringIdentity(id, root);
  assert.equal(front.material.map, null);
  assert.equal(rear.material.map, null);
  assert.equal(changed.material, shared);
  assert.ok(shared.map);
  assert.equal(cleanTouringIdentity(id, root), undefined);
  undo();
  assert.equal(front.material, shared);
  assert.equal(rear.material, shared);
});

for (const [mode, file] of [["garage",process.env.AVENSKY_CAMRY_GLB], ["road",process.env.AVENSKY_CAMRY_ROAD_GLB]]) {
  if (!file) continue;
  test("installed XV70 " + mode + " seals the horn opening and preserves unmarked trim", async () => {
    const { GLTFLoader } = await import("three/addons/loaders/GLTFLoader.js");
    const loader = new GLTFLoader().register(() => ({
      name: "headless-trim", loadTexture: async () => new Texture(),
    }));
    const bytes = await readFile(file);
    const { scene } = await loader.parseAsync(bytes.byteOffset || bytes.length !== bytes.buffer.byteLength ?
      bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length) : bytes.buffer, "");
    const saved = new Map();
    scene.traverse(node => {
      if (node.isMesh) saved.set(node, [node.geometry, node.material, node.visible]);
    });
    const get = name => scene.getObjectByName(name);
    const undo = cleanTouringIdentity(id, scene);
    scene.updateMatrixWorld(true);
    assert.equal(get("Mesh002_8").geometry.index.count, 82980 - 2459 * 3);
    assert.equal(get("Mesh002_11").geometry.index.count, 291453 - 1803 * 3);
    const chrome = get("Mesh085_7"), shader = { fragmentShader: "#include <map_fragment>" };
    chrome.material.onBeforeCompile(shader);
    assert.match(shader.fragmentShader, /smoothstep/);
    assert.equal(chrome.material.map, saved.get(chrome)[1].map);
    const insert = get("XV70 horn pad");
    assert.equal(insert.parent, get("Mesh002_7"));
    const ray = new Raycaster();
    for (const y of [.896,.905,.914]) for (const x of [-.384,-.364,-.344]) {
      ray.set(new Vector3(x,y+.08,.2+(y-.905)*.5), new Vector3(0,-.5,1).normalize());
      assert.equal(ray.intersectObject(insert).length, 1);
    }
    for (const name of ["polySurface29","polySurface61","Mesh003_7"]) assert.equal(get(name).material.map, null);
    // No change to instrument, centre stop, or windscreen vertices.
    for (const [name, faces, u, v, count] of [
      ["Mesh002", [[38,40],[570,572],[705,707],[744,746],[1156,1160]], .82,.745,24],
      ["Mesh069_8", [[180,224]], .65,.9,24],
      ["Mesh085_8", [[0,44]], .65,.9,24],
    ]) {
      const mesh = get(name), {index,attributes:{uv}} = mesh.geometry, [original] = saved.get(mesh);
      if (name === "Mesh002") assert.deepEqual(index.array, original.index.array);
      const marked = new Set(faces.flatMap(([a,b]) => Array.from(index.array.slice(3*a,3*b))));
      assert.equal(marked.size,count);
      for (let i = 0; i < uv.count; ++i) {
        assert.equal(uv.getX(i), marked.has(i) ? Math.fround(u) : original.attributes.uv.getX(i));
        assert.equal(uv.getY(i), marked.has(i) ? Math.fround(v) : original.attributes.uv.getY(i));
      }
    }
    undo();
    assert.equal(get("XV70 horn pad"), undefined);
    for (const [mesh, [geometry, material, visible]] of saved) {
      assert.equal(mesh.geometry, geometry);
      assert.equal(mesh.material, material);
      assert.equal(mesh.visible, visible);
    }
  });
}
