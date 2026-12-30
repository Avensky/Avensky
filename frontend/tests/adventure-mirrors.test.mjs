import assert from "node:assert/strict";
import test from "node:test";
import { Box3, BufferAttribute, BufferGeometry, Group, Mesh, MeshStandardMaterial, Raycaster, Vector3 } from "three";
import { fitAdventureMirrors } from "../src/vehicles/tools/adventureMirrors.ts";

test("doorless Adventure has two fitted mirrors aimed rearward, only on its measured posts", () => {
  const car = new Group(), geometry = new BufferGeometry();
  const p = new BufferAttribute(new Float32Array(14734 * 3), 3);
  geometry.setAttribute("position", p);
  geometry.setIndex(new BufferAttribute(new Uint16Array(57444), 1));
  const post = new Mesh(geometry, new MeshStandardMaterial({ name: "vehicle_generic_smallspecmap_PRIMARY.004" }));
  post.name = "Object_354";
  car.add(post);
  const model = "review-wrangler-adventure-rubicon";
  assert.equal(fitAdventureMirrors(model, car), undefined);
  p.setXYZ(0, -.52161, 1.026808, 1.812651);
  assert.equal(fitAdventureMirrors("review-wrangler-unlimited-rubicon-2013", car), undefined);
  const release = fitAdventureMirrors(model, car);
  assert.equal(fitAdventureMirrors(model, car), undefined);
  const pair = car.getObjectByName("adventure-pillar-mirrors");
  const bounds = new Box3().setFromObject(pair, true);
  assert.ok(bounds.min.x > -.999 && bounds.max.x < .999);
  const [frame, panes] = pair.children;
  assert.equal(panes.material.userData.mirrorFace, true);
  assert.equal(panes.material.transparent, false);
  assert.ok(panes.material.roughness < .08 && panes.material.metalness > .9);
  for (const side of [-1, 1]) {
    const ray = new Raycaster(new Vector3(side * .894, 1.403, .1), new Vector3(0, 0, 1));
    const first = ray.intersectObject(pair)[0];
    assert.equal(first.object, panes);
    assert.ok(first.face.normal.z < -.85 && first.face.normal.x * side < -.25);
    const back = new Raycaster(new Vector3(side * .894, 1.403, .9), new Vector3(0, 0, -1));
    assert.equal(back.intersectObject(pair)[0].object, frame);
  }
  let released = 0;
  panes.material.addEventListener("dispose", () => released++);
  release();
  release();
  assert.equal(released, 1);
  assert.deepEqual(car.children, [post]);
});
