import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Group, Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { createServer } from "vite";
import { advanceBusMotion, busMotionEye } from "../src/vehicles/bus/busMotion.ts";
import { busSpot, standingSpots } from "../src/vehicles/bus/busLayout.ts";

test("the rider clock reverses in place, respects reduced motion and shares the camera path", () => {
  assert.equal(advanceBusMotion(.25, true, 0), .25);
  assert.equal(advanceBusMotion(.25, false, -.1), .25);
  assert.equal(advanceBusMotion(.25, true, NaN), .25);
  assert.equal(advanceBusMotion(.25, true, 0, true), 1);
  assert.equal(advanceBusMotion(.75, false, 0, true), 0);
  for (const rate of [30, 60, 90]) {
    let p = 0;
    for (let i = 0; i < rate * .9; i++) p = advanceBusMotion(p, true, 1 / rate);
    assert.ok(Math.abs(p - .5) < 1e-8);
    assert.ok(Math.abs(advanceBusMotion(p, false, .45) - .25) < 1e-8);
  }
  for (const [index, aisle] of standingSpots.entries()) {
    const seat = busSpot(index, false);
    assert.deepEqual(busMotionEye(index, 0), seat.eye);
    assert.deepEqual(busMotionEye(index, 1), aisle.eye);
    const [x, y, z] = busMotionEye(index, .32);
    assert.equal(x, seat.position[0], "no slide along the bench");
    assert.ok(y > seat.eye[1] + .3, "rise off the cushion first");
    assert.ok(z > seat.eye[2] + (index === 0 ? .4 : .29) && (index === 0 || z < seat.eye[2] + .32),
      "rise within the free space before the next row");
  }
});

test("the same hero steps, grips and sits on a rolling bus, including reversals and late mount", async t => {
  const server = await createServer({ server: { middlewareMode: true, hmr: false, ws: false },
    appType: "custom", logLevel: "error", optimizeDeps: { noDiscovery: true, include: [] } });
  t.after(() => server.close());
  const { prepareBusHero } = await server.ssrLoadModule("/src/vehicles/bus/busHero.ts");
  const layout = await server.ssrLoadModule("/src/vehicles/bus/busLayout.ts");
  const hull = new Group(), parent = new Group();
  hull.add(parent);
  for (const body of ["female", "male"]) {
    const json = await readFile("tests/fixtures/villager-" + body + "-rig.json", "utf8");
    const { scene: hero } = await new GLTFLoader().parseAsync(json, "");
    const rest = new Map(), initial = hero.position.clone();
    hero.traverse(joint => rest.set(joint, joint.quaternion.clone()));
    parent.add(hero);
    const at = name => hull.worldToLocal(hero.getObjectByName(name).getWorldPosition(new Vector3()));
    const ankle = at("foot_l").y - parent.position.y;
    const points = () => ["pelvis", "head", "hand_l", "hand_r", "foot_l", "foot_r"].map(at);
    const matching = (a,b,tolerance) => a.every((point,i) => point.distanceTo(b[i]) < tolerance);
    for (const [index, standing] of layout.standingSpots.entries()) {
      const seat = layout.busSpot(index, false);
      hull.scale.setScalar(index % 2 ? .64 : 1);
      parent.position.fromArray(seat.position);
      let rider = prepareBusHero(hero, seat);
      assert.ok(rider);
      const seated = points();
      let previous = seated, steps = 0, lifted = false;
      const sample = (target, delta) => {
        parent.position.fromArray(target.position);
        const p = rider.update(target, delta);
        const current = points(), [, head,,, left, right] = current;
        const eye = busMotionEye(index, p);
        assert.ok(Math.abs(head.y + .064 - eye[1]) < .09 && Math.abs(head.z + .095 - eye[2]) < .075);
        const contact = Math.min(left.y, right.y) - ankle - seat.floor;
        assert.ok(Math.abs(contact) < .009, "keep one boot planted");
        const moving = Math.max(left.y, right.y) - ankle - seat.floor;
        assert.ok(moving < .065 && moving > -.009);
        if (!lifted && moving > .025) steps++;
        lifted = moving > .025;
        assert.ok(matching(previous, current, delta ? .081 : 1e-6), "a destination change must never teleport a joint");
        previous = current;
        return p;
      };
      sample(standing, 0);
      for (let frame = 0; frame < 110; frame++) {
        hull.position.set(8400 + frame * .32, 3 + frame * .06, 740 - frame * .18);
        hull.rotation.set(.12 * Math.sin(frame * .07), frame * .03, .08 * Math.cos(frame * .12));
        const p = sample(standing, 1 / 60);
        if (frame === 54) {
          const halfway = points();
          const before = steps;
          sample(seat, 0);
          for (let n = 0; n < 14; n++) sample(seat, 1 / 60);
          for (let n = 0; n < 14; n++) sample(standing, 1 / 60);
          steps = before;
          assert.ok(matching(halfway, points(), 1e-6));
          rider.stop();
          rider = prepareBusHero(hero, standing);
          assert.equal(rider.update(standing, .5, false, p), p);
          assert.ok(matching(halfway, points(), 1e-6), "a late model follows the current camera clock");
        }
      }
      assert.equal(steps, 4);
      const palm = at("hand_r").lerp(at("middle_01_r"), .72);
      assert.ok(palm.distanceTo(new Vector3(...standing.position).add(new Vector3(...standing.right))) < .002);
      for (let frame = 0; frame < 110; frame++) sample(seat, 1 / 60);
      assert.ok(matching(seated, points(), 1e-6));
      parent.position.fromArray(standing.position);
      assert.equal(rider.update(standing, 0, true), 1);
      rider.stop();
      assert.ok(hero.position.equals(initial));
      for (const [joint, q] of rest) assert.ok(joint.quaternion.equals(q), "restore " + joint.name);
    }
    parent.remove(hero);
  }
});
