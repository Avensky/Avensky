import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { BoxGeometry, Group, Mesh, Raycaster, Triangle, Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshBVH } from "three-mesh-bvh";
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
  { skip: !file && "Set AVENSKY_BRZ_GLB to inspect the original footwell." }, async t => {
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

    await checkSoleContacts(car, t);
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
// the lever targets. Both boots meet the pads at their leading sole.
async function checkSoleContacts(car, t) {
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
            if (name === "clutch" && !amount) {
              const resting = frame.worldToLocal(ball.getWorldPosition(vertex));
              assert.ok(resting.x > .55 && resting.z > .70, sex + " returns to the fixed left tread");
              continue;
            }
            const pitch = name === "throttle" ? -.19 + .08 * amount : -.29 + .10 * amount;
            sole.set(0, -.038, .077).applyAxisAngle(axis, pitch).applyQuaternion(frame.quaternion);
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
    for (const { env, id, outfit, shoes, female } of [
      { env: "AVENSKY_HERO_GLB", id: "mara-vega", outfit: "shop-crew", shoes: "CLOTH_FEET_SHOES", female: true },
      { env: "AVENSKY_ROOK_GLB", id: "jules-okafor", outfit: "night-run", shoes: "Rook_Shoes", female: false },
    ]) await t.test(`${id} shoes clear the carpet and meet the footrest and all three moving treads`, {
      skip: !process.env[env] && `Set ${env} to inspect the driver's actual soles.`,
    }, async () => {
      const { loadVehicleGeometry } = await import("../scripts/load-vehicle-geometry.mjs");
      const { prepareVillager, applyVillagerLook } = await vite.ssrLoadModule("/src/game/characters/villagerModel.ts");
      const { characterLook } = await vite.ssrLoadModule("/src/game/characters/characterCatalog.ts");
      const model = await loadVehicleGeometry(new Uint8Array(await readFile(process.env[env])));
      const hero = prepareVillager(model.scene, { female, animateFace: true });
      const frame = new Group(), player = "shoe-contact-" + id;
      let seat, release;
      try {
        applyVillagerLook(hero, characterLook({ id, outfit }));
        frame.add(hero.root);
        seat = prepareLocalHeroSeat(hero.root, "brz", undefined, player);
        release = bindBrzPedalSource(player, car);
        const shoe = hero.root.getObjectByName(shoes);
        assert.ok(shoe?.isSkinnedMesh && shoe.visible, "use the installed actor and visible starter shoes");
        const rest = car.getObjectByName(BRZ_PEDAL_MESH);
        const carpet = car.getObjectByName("Mesh118_black1_0");
        const down = new Vector3(0, -1, 0).transformDirection(car.matrixWorld);
        const ray = new Raycaster(car.localToWorld(new Vector3(.55, .25, .55)), down);
        const floor = car.worldToLocal(ray.intersectObject(carpet, false)[0].point).y;
        assert.ok(Math.abs(floor - .163) < .001);
        // The carpet also wraps up the side of the footwell. A height
        // check misses the outer shoe cutting through that rising trim.
        const trim = new MeshBVH(carpet.geometry, { indirect: true });
        const toTrim = carpet.matrix.clone().invert();
        const posed = shoe.geometry.clone();
        const checkTrim = () => {
          posed.computeBoundingBox();
          assert.ok(!trim.intersectsGeometry(posed, toTrim), id + " shoes intersect the footwell trim");
        };
        const toe = new Vector3(), closest = new Vector3();
        const input = { automatic: true, reducedMotion: false, gear: 2, throttle: 0, brake: 0, speedKph: 50, delta: 1 / 60 };
        const step = () => { seat.update(true, 0, input); frame.updateMatrixWorld(true); };
        const checkSeatedSoles = phase => {
          frame.updateMatrixWorld(true);
          let lowest = Infinity;
          for (let i = 0; i < shoe.geometry.attributes.position.count; i++) {
            shoe.getVertexPosition(i, toe).applyMatrix4(shoe.matrixWorld);
            lowest = Math.min(lowest, frame.worldToLocal(toe).y);
            posed.attributes.position.setXYZ(i, toe.x, toe.y, toe.z);
          }
          checkTrim();
          assert.ok(lowest > floor, `${id} ${phase}: sole ${lowest.toFixed(4)} m, carpet ${floor.toFixed(4)} m`);
        };
        seat.update(false, 0);
        checkSeatedSoles("cold exterior");
        step();
        const clutch = frame.getObjectByName("brz-pedal-clutch");
        const gas = frame.getObjectByName("brz-pedal-throttle");
        const brake = frame.getObjectByName("brz-pedal-brake");
        // Use the skinned shoe and the triangles themselves, independently
        // of the joint offsets and solver targets used by the fixture above.
        function check(pad, contact = true) {
          const left = pad === rest || pad === clutch;
          const { attributes: { position }, index } = pad.geometry;
          const triangles = [];
          for (let i = 0; i < index.count; i += 3) {
            const face = new Triangle().setFromAttributeAndIndices(position, index.getX(i), index.getX(i+1), index.getX(i+2));
            for (const point of [face.a, face.b, face.c]) point.applyMatrix4(pad === rest ? rest.matrix : pad.matrixWorld);
            triangles.push(face);
          }
          let lowest = Infinity, gap = Infinity, forward = -Infinity, tipX;
          for (let i = 0; i < shoe.geometry.attributes.position.count; i++) {
            shoe.getVertexPosition(i, toe).applyMatrix4(shoe.matrixWorld);
            posed.attributes.position.setXYZ(i, toe.x, toe.y, toe.z);
            if ((toe.x > .41) !== left) continue;
            lowest = Math.min(lowest, toe.y);
            if (!contact || toe.z < .55) continue;
            if (toe.z > forward) { forward = toe.z; tipX = toe.x; }
            for (const face of triangles) gap = Math.min(gap, face.closestPointToPoint(toe, closest).distanceTo(toe));
          }
          checkTrim();
          assert.ok(Number.isFinite(lowest) && lowest > floor, "shoe stays above the carpet");
          if (pad === rest) assert.ok(lowest - floor < .012, "heel settles near the floor");
          if (contact) {
            assert.ok(gap < .002, pad.name + " tread gap in mm " + gap * 1000);
            // Intersection alone also reports zero gap when the shoe passes
            // through a tread. Its tip must stop at the front contact plane.
            const center = pad === rest ? new Vector3(.577, .248, .803)
              : pad.localToWorld(pad === gas ? new Vector3(0, -.040, -.0155) : new Vector3());
            assert.ok(Math.abs(forward - center.z) < .004, pad.name + " toe passes through tread");
            assert.ok(Math.abs(tipX - center.x) < .014, pad.name + " toe misses the center of the plate");
          }
        }
        check(rest);
        for (const throttle of [0, .25, .5, .75, 1, 0]) {
          input.throttle = throttle;
          step();
          check(gas);
        }
        for (const level of [.25, .5, .75, 1, 0]) {
          input.brake = level;
          for (let i = 0; i < 40; i++) step();
          check(level ? brake : gas);
        }
        check(rest);
        for (const event of [{ gear: 3 }, { brake: 1, automatic: false }]) {
          Object.assign(input, event);
          let full = false;
          for (let i = 0; i < 18; i++) {
            step();
            check(clutch, clutch.parent.rotation.x < 0);
            if (event.brake) check(brake, i >= 5);
            full ||= clutch.parent.rotation.x < -.39;
          }
          assert.ok(full, "both shifting and hard braking press the clutch");
          input.brake = 0;
          for (let i = 0; i < 45; i++) step();
          assert.equal(Math.abs(clutch.parent.rotation.x), 0);
          check(rest);
          check(gas);
        }
        input.brake = 1;
        for (let i = 0; i < 40; i++) step();
        seat.update(false, 0);
        frame.rotation.set(.97, -.48, 2.42);
        frame.position.set(-22, -6, 31);
        checkSeatedSoles("rolling wreck");
        seat.update(true, 0);
        checkSeatedSoles("returning cockpit before telemetry");
      } finally { seat?.stop(); release?.(); hero.dispose(); }
    });
  } finally { await vite.close(); }
}
