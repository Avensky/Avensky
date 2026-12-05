import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { BoxGeometry, Group, Mesh, Raycaster, Triangle, Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { createServer } from "vite";
import { BRZ_PEDAL_MESH, prepareBrzPedalGeometry } from "../src/vehicles/cockpit/brzPedalGeometry.ts";

test("missing or unrelated footwells do not claim pedal hardware", () => {
  const car = new Group();
  car.name = "VEHICLE_ROOT";
  assert.equal(prepareBrzPedalGeometry(car), undefined);
  const mesh = new Mesh(new BoxGeometry());
  mesh.name = BRZ_PEDAL_MESH;
  car.add(mesh);
  const original = mesh.geometry;
  assert.equal(prepareBrzPedalGeometry(car), undefined);
  assert.equal(mesh.geometry, original);
  assert.deepEqual(car.children, [mesh]);
  original.dispose(); mesh.material.dispose();
});

const file = process.env.AVENSKY_BRZ_GLB;
test("installed BRZ preserves every pedal triangle, tread contact and fixed footrest on both vehicle roots",
  { skip: !file && "Set AVENSKY_BRZ_GLB to inspect the original footwell." }, async () => {
    const { loadVehicleGeometry } = await import("../scripts/load-vehicle-geometry.mjs");
    const { scene } = await loadVehicleGeometry(new Uint8Array(await readFile(file)));
    const car = scene.getObjectByName("VEHICLE_ROOT");
    const donor = car.getObjectByName(BRZ_PEDAL_MESH);
    const socket = car.getObjectByName("pedals_a1");
    assert.equal(socket.children.length, 0);
    assert.equal(socket.geometry, undefined);
    const original = donor.geometry, material = donor.material, other = donor.clone();
    const before = original.attributes.position.array.slice(), indices = original.index.array.slice();
    const children = car.children.slice();
    let released = 0;
    const onRelease = () => released++;
    original.addEventListener("dispose", onRelease); material.addEventListener("dispose", onRelease);
    car.position.set(600, 4, -222); car.rotation.set(.1, 1.5, -.12);
    scene.updateMatrixWorld(true);
    const names = ["throttle", "brake", "clutch"];
    const centers = [
      new Vector3(.219, .216, .777759), new Vector3(.337, .275, .783869), new Vector3(.451, .275, .783613),
    ];
    const vertex = (geometry, i) => new Vector3().fromBufferAttribute(geometry.attributes.position, geometry.index.getX(i));

    // The preview owns the full scene and driving owns just VEHICLE_ROOT.
    for (const root of [scene, car]) {
      const rig = prepareBrzPedalGeometry(root);
      assert.ok(rig);
      assert.equal(prepareBrzPedalGeometry(car), undefined, "do not double-bind an active handoff");
      const owned = [...names.map(name => rig[name].geometry), donor.geometry];
      assert.deepEqual(owned.map(g => g.index.count / 3), [47, 38, 38, 64]);
      assert.equal(donor.material, material);
      assert.equal(other.geometry, original);
      const disposed = [];
      owned.forEach(g => g.addEventListener("dispose", () => disposed.push(g)));
      const stages = names.map(name => {
        const plate = rig[name];
        assert.equal(plate.parent, null);
        assert.equal(plate.material, material);
        const ray = new Raycaster(new Vector3(0, 0, -.1), new Vector3(0, 0, 1));
        const hit = ray.intersectObject(plate, false)[0];
        assert.ok(hit && hit.point.length() < .00001, name + " front tread is the origin");
        assert.ok(hit.face.normal.z < -.92 && hit.face.normal.y > .34, "inclined toward the driver's foot");
        const { attributes: { color }, index } = plate.geometry;
        assert.equal(color.count, plate.geometry.attributes.position.count);
        assert.equal(plate.geometry.groups.length, 0);
        let grips = 0;
        for (let i = 0; i < index.count; i += 3) {
          const shades = [0, 1, 2].map(j => color.getX(index.getX(i + j)));
          assert.ok(shades.every(s => s === shades[0]), "no grip triangle bleeds onto the metal");
          if (shades[0] < .03) grips++;
          else assert.ok(shades[0] > .55, "the backing is bright silver");
        }
        assert.equal(grips, name === "throttle" ? 28 : 16, name + " preserves every rubber patch");
        assert.equal(color.getX(hit.face.a) < .03, name !== "throttle", "contact hits the measured tread material");
        const hinge = new Group();
        hinge.add(plate);
        return hinge;
      });
      // Reconstruct all indexed corners and compare in vehicle coordinates.
      // No missing grip dot, second plate beneath a moving face, or moved footrest.
      const cursors = [0, 0, 0, 0];
      for (let i = 0; i < indices.length; i++) {
        const source = vertex(original, i).applyMatrix4(donor.matrix);
        const part = source.x < .28 ? 0 : source.x < .395 ? 1 : source.x < .505 ? 2 : 3;
        const point = vertex(owned[part], cursors[part]++);
        if (part === 3) point.applyMatrix4(donor.matrix);
        else point.add(centers[part]);
        assert.ok(point.distanceTo(source) < .000002);
      }
      assert.deepEqual(cursors, owned.map(g => g.index.count));
      stages[1].rotation.x = -.37;
      assert.equal(stages[0].rotation.x, 0);
      assert.equal(stages[2].rotation.x, 0);
      rig.dispose(); rig.dispose();
      assert.deepEqual(disposed, owned);
      assert.ok(stages.every(stage => !stage.children.length));
      assert.equal(donor.geometry, original); assert.equal(released, 0);
      assert.deepEqual(car.children, children);
      assert.deepEqual(original.attributes.position.array, before);
      assert.deepEqual(original.index.array, indices);
    }

    await checkSoleContacts(car);
    assert.equal(donor.geometry, original);

    // A re-export may retain counts but move a group or weld two plates.
    const changed = original.clone(); donor.geometry = changed;
    changed.index.setX(0, indices[60]);
    assert.equal(prepareBrzPedalGeometry(car), undefined);
    assert.equal(donor.geometry, changed);
    donor.geometry = original; changed.dispose();
    donor.position.x += .01;
    assert.equal(prepareBrzPedalGeometry(car), undefined);
    assert.equal(donor.geometry, original);
    assert.equal(released, 0);
  });

// Measure contact against the rendered triangle positions, independently of
// the lever targets. Both fixture skeletons use the default 12 mm shoe sole.
async function checkSoleContacts(car) {
  const vite = await createServer({ appType: "custom", logLevel: "error",
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true, include: [] } });
  try {
    const { prepareLocalHeroSeat } = await vite.ssrLoadModule("/src/vehicles/drivers/localHeroSeat.ts");
    const { bindBrzPedalSource } = await vite.ssrLoadModule("/src/vehicles/cockpit/brzPedalSource.ts");
    const sole = new Vector3(), vertex = new Vector3(), axis = new Vector3(1, 0, 0), tri = new Triangle();
    for (const sex of ["female", "male"]) {
      const json = await readFile(`tests/fixtures/villager-${sex}-rig.json`, "utf8");
      const { scene: root } = await new GLTFLoader().parseAsync(json, "");
      root.name = "garage-villager-" + sex;
      const frame = new Group(); frame.add(root);
      frame.position.set(12, 2, -8); frame.rotation.set(-.08, 1.3, .05);
      const seat = prepareLocalHeroSeat(root, "brz", undefined, sex);
      const release = bindBrzPedalSource(sex, car);
      try {
        for (const [name, travel] of [["throttle", .31], ["brake", -.37], ["clutch", -.4]]) {
          const ball = root.getObjectByName(name === "clutch" ? "ball_l" : "ball_r");
          let last = -1;
          for (const level of [0, .25, .5, .75, 1]) {
            // A light brake holds the right foot over that pedal. Crawl to
            // exercise clutch assist independently of a gear change.
            const input = { gear: 3, delta: 1 / 60, automatic: false, reducedMotion: false,
              throttle: name === "throttle" ? level : 0, brake: name === "brake" ? Math.max(.02, level) : 0,
              speedKph: name === "clutch" ? 9 - 7 * level : 45 };
            for (let i = 0; i < 40; i++) seat.update(true, 0, input);
            frame.updateMatrixWorld(true);
            const pad = frame.getObjectByName("brz-pedal-" + name);
            const amount = pad.parent.rotation.x / travel;
            assert.ok(amount > last && (level < 1 || Math.abs(amount - 1) < .00001));
            last = amount;
            const pitch = amount * (name === "throttle" ? .13 : .12);
            sole.set(0, -.012, 0).applyAxisAngle(axis, pitch).applyQuaternion(frame.quaternion);
            sole.add(ball.getWorldPosition(vertex));
            const { index, attributes: { position } } = pad.geometry;
            let distance = Infinity, bottom = Infinity;
            for (let i = 0; i < index.count; i += 3) {
              tri.setFromAttributeAndIndices(position, index.getX(i), index.getX(i + 1), index.getX(i + 2));
              for (const p of [tri.a, tri.b, tri.c]) {
                p.applyMatrix4(pad.matrixWorld);
                bottom = Math.min(bottom, frame.worldToLocal(vertex.copy(p)).y);
              }
              distance = Math.min(distance, tri.closestPointToPoint(sole, vertex).distanceTo(sole));
            }
            assert.ok(bottom > .163, name + " must clear the footwell carpet");
            assert.ok(distance < .001, `${sex} ${name} at ${level}, sole gap ${distance * 1000} mm`);
          }
        }
      } finally { seat.stop(); release(); }
    }
  } finally { await vite.close(); }
}
