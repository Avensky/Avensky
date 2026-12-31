import assert from "node:assert/strict";
import test from "node:test";
import { Mesh, PerspectiveCamera, Raycaster, Vector3 } from "three";
import { GARAGE_BAY_DOORS } from "../src/game/preview/garageDoorLayout.ts";
import { garageMenuCamera } from "../src/game/preview/garageMenuCamera.ts";
import { garageResidencePanels } from "../src/game/preview/garageResidencePanels.ts";

test("residence art sits below the counter sign and above all three shutter openings", () => {
  const mesh = new Mesh(garageResidencePanels());
  const eye = new Vector3(0, 1.4, 0);
  const ray = new Raycaster();
  function hits(x, y, z) {
    ray.set(eye, new Vector3(x, y, z).sub(eye).normalize());
    return ray.intersectObject(mesh);
  }
  assert.equal(hits(0, 1.5, -6.1).length, 1);
  assert.equal(hits(0, 2.43, -6.1).length, 0, "leave 0999 visible");
  for (const { position: [x, , z], width, height } of GARAGE_BAY_DOORS) {
    assert.ok(hits(x, height + .37, z - .51).length, "inward-facing hood fascia");
    for (const offset of [-width / 2, 0, width / 2]) {
      assert.equal(hits(x + offset, height, z).length, 0, "clear opening");
    }
  }
  const uv = mesh.geometry.attributes.uv;
  assert.ok(uv.array.every(value => value >= 0 && value <= 1));
  mesh.material.dispose();
  mesh.geometry.dispose();
});

test("the residential bay fascia is in the Enter World shot on phone and desktop", () => {
  const { position: [x, , z], height } = GARAGE_BAY_DOORS[1];
  for (const [w, h] of [[390, 844], [1280, 720]]) {
    const camera = new PerspectiveCamera(55, w / h, .05, 150);
    garageMenuCamera("enter_world").frame(camera, w, h);
    camera.updateMatrixWorld();
    const center = new Vector3(x, height + .37, z - .51).project(camera);
    assert.ok(center.toArray().every(value => Math.abs(value) < 1));
  }
});
