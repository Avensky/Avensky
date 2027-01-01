import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { BufferGeometry, Float32BufferAttribute, Group, Mesh, Vector3 } from "three";
import { loadVehicleGeometry } from "../scripts/load-vehicle-geometry.mjs";
import { bindS730Suspension } from "../src/vehicles/s730/suspension.ts";

const parts = ["FrontAxle_black", "RearAxle_black", "Driveline_black", "RearLinks_black"];
const tags = ["BR", "FL", "FR", "BL"];

function bench() {
  const root = new Group();
  for (const [i, name] of parts.entries()) {
    const z = i ? -2.195506 : 1.495016, x = i ? .54 : .96;
    const geometry = new BufferGeometry();
    const points = [x,.5,z+.1, -x,.5,z+.1, 0,.5,i > 1 ? -.2 : z];
    geometry.setAttribute("position", new Float32BufferAttribute(points,3));
    geometry.setAttribute("normal", new Float32BufferAttribute([0,1,0,0,1,0,0,1,0],3));
    const node = new Mesh(geometry);
    node.name = name;
    root.add(node);
  }
  for (const tag of tags) {
    const wheel = new Group();
    const front = tag[0] === "F";
    wheel.name = "Wheel_" + tag;
    wheel.position.set((tag[1] === "L" ? 1 : -1) * (front ? 1.03828 : .908799),
      front ? .526908 : .521049, front ? 1.495016 : -2.195506);
    root.add(wheel);
  }
  return root;
}

function exercise(root) {
  const rolling = tags.map(tag => {
    const hub = root.getObjectByName("Wheel_" + tag), pivot = new Group(), spin = new Group();
    pivot.position.copy(hub.position);
    hub.position.setScalar(0);
    spin.add(hub);
    pivot.add(spin);
    return { pivot, spin, definition: { center:pivot.position.toArray(), steers: tag[0] === "F" } };
  });
  const other = root.clone(true);
  const meshes = parts.map(name => root.getObjectByName(name));
  const original = meshes.map(m => m.geometry);
  assert.equal(bindS730Suspension(root,rolling.slice(1)),undefined);
  assert.ok(meshes.every((m,i) => m.geometry === original[i]));
  const rig = bindS730Suspension(root,rolling);
  assert.ok(rig);
  for (const [i,m] of meshes.entries()) {
    assert.notEqual(m.geometry,original[i]);
    assert.equal(other.getObjectByName(m.name).geometry,original[i]);
  }

  const point = new Vector3();
  for (const [yaw,left,right] of [[30,.05,-.095], [-30,-.095,.05], [0,.05,.05], [0,-.095,-.095], [0,0,0]]) {
    for (const { pivot, definition: { center, steers } } of rolling) {
      pivot.position.y = center[1] + (center[0] > 0 ? left : right);
      pivot.rotation.y = steers ? yaw * Math.PI / 180 : 0;
      rig.sample(pivot);
    }
    rig.update();
    for (const [i,m] of meshes.entries()) {
      const {position:p, normal:n} = m.geometry.attributes, src = original[i].attributes.position;
      const half = i === 0 ? 1.03828 : .642;
      let moving = 0, fixed = 0;
      for (let j=0;j<p.count;j++) {
        const delta = p.getY(j) - src.getY(j);
        const expected = (left+right)/2 + Math.max(-1, Math.min(1, src.getX(j)/half)) * (left-right) / 2;
        if (i < 2 || src.getZ(j) <= -2.04) {
          assert.ok(Math.abs(delta-expected)<1e-6);
          moving++;
        }
        if (i > 1 && src.getZ(j) >= (i === 2 ? -.675 : -1.83)) {
          assert.equal(delta,0);
          fixed++;
        }
        assert.ok(Math.abs(point.fromBufferAttribute(n,j).length()-1)<1e-4);
        assert.ok(m.geometry.boundingBox.containsPoint(point.fromBufferAttribute(p,j)));
      }
      assert.ok(moving && (i < 2 || fixed));
      if (i === 0) assert.equal(p.array.some((v,k) => k%3 === 0 && Math.abs(v - src.getX(k/3)) > 1e-6),Boolean(yaw));
    }
    const versions = meshes.map(m => m.geometry.attributes.position.version);
    for (const { pivot, spin } of rolling) {
      spin.rotation.x += 1.17;
      rig.sample(pivot);
    }
    rig.update();
    assert.deepEqual(meshes.map(m => m.geometry.attributes.position.version), versions);
  }
  rig.dispose();
  rig.dispose();
  assert.ok(meshes.every((m,i) => m.geometry === original[i]));
}

test("S730 beams follow split travel while the spindle collars steer independently of wheel spin",
  () => exercise(bench()));

test("fitted S730 keeps its driveshaft mounts and axle normals through full travel", {
  skip: !process.env.AVENSKY_S730_GLB && "requires private S730 model",
}, async () => {
  const {scene} = await loadVehicleGeometry(await readFile(process.env.AVENSKY_S730_GLB));
  exercise(scene);
});
