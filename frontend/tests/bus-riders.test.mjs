import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Group, Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { createServer } from "vite";
import { busDriverSpot, busSpot, standingSpots } from "../src/vehicles/bus/busLayout.ts";
import { createBusCrowd, defaultPassenger, practicePassengers } from "../src/vehicles/bus/busCrowd.ts";

test("Palm passengers never claim a playable seat, the aisle, or a doorway", () => {
  for (const count of [0, 4, 7, 5, 6, 0]) assert.equal(practicePassengers(count).length, count);
  assert.equal(practicePassengers(-1).length, 0);
  assert.equal(practicePassengers(30).length, 7);
  const reserved = standingSpots.map((_, i) => busSpot(i, false));
  const placed = [...reserved, ...standingSpots, ...practicePassengers(7).map(p => p.spot)];
  assert.equal(placed.length, 19);
  for (const [i, spot] of placed.entries()) {
    const [x, y, z] = spot.position;
    assert.equal(y, spot.standing ? .344 : .796);
    assert.ok(spot.eye[1] > 1.216 && spot.eye[1] < 2.215, "eyes visible in the large side pane");
    assert.ok(x > -.188 || z > -.2, "rear door clear");
    for (const other of placed.slice(i + 1)) {
      assert.ok(Math.hypot(x - other.position[0], z - other.position[2]) > .475, "distinct floor space");
    }
  }
  for (const spot of standingSpots) {
    const grip = new Vector3(...spot.position).add(new Vector3(...spot.right));
    assert.ok(Math.abs(grip.x + .365) < .001 && grip.y < 2.186 && grip.z > -.468 && grip.z < 2.548);
  }
});

test("a full bus fits inside the shell in one indexed draw and releases GPU resources", () => {
  const people = [...practicePassengers(7), ...[busDriverSpot, ...standingSpots].map((spot, i) => (
    { spot, look: defaultPassenger(i) }
  ))];
  const crowd = createBusCrowd(people);
  const { mesh } = crowd, { geometry, material } = mesh;
  const hull = new Group();
  hull.add(mesh);
  assert.equal(geometry.groups.length, 0);
  assert.equal(material.vertexColors, true);
  assert.ok(geometry.index.count / 3 < 14_000);
  geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox;
  assert.ok(min.x > -1.254 && max.x < 1.368 && min.z > -4.536 && max.z < 5.109);
  assert.ok(Math.abs(min.y - .344) < .001 && max.y < 2.68);
  for (const attr of Object.values(geometry.attributes)) assert.ok(attr.array.every(Number.isFinite));
  let released = 0;
  for (const item of [material, geometry]) item.addEventListener("dispose", () => released++);
  crowd.dispose();
  assert.equal(released, 2);
  assert.equal(hull.children.length, 0);
});

test("both leased hero rigs stay on the moving deck, grip the rail or wheel and reset between postures", async () => {
  const server = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom", logLevel: "error" });
  try {
    const { prepareBusHero } = await server.ssrLoadModule("/src/vehicles/bus/busHero.ts");
    const layout = await server.ssrLoadModule("/src/vehicles/bus/busLayout.ts");
    const hull = new Group(), spotRoot = new Group();
    hull.add(spotRoot);
    for (const sex of ["female", "male"]) {
      const data = await readFile("tests/fixtures/villager-" + sex + "-rig.json", "utf8");
      const { scene: hero } = await new GLTFLoader().parseAsync(data, "");
      const initial = hero.position.clone(), rest = new Map();
      hero.traverse(joint => rest.set(joint, joint.quaternion.clone()));
      spotRoot.add(hero);
      const at = name => spotRoot.worldToLocal(hero.getObjectByName(name).getWorldPosition(new Vector3()));
      const poses = layout.standingSpots.flatMap((standing, i) => [layout.busSpot(i, false), standing]);
      for (const spot of [...poses, layout.busDriverSpot]) {
        spotRoot.position.fromArray(spot.position);
        const ankle = at("foot_l").y;
        const rig = prepareBusHero(hero, spot);
        assert.ok(rig);
        for (let frame = 0; frame < 6; frame++) {
          hull.position.set(1200 + 5 * frame, 10 + frame, -250 - 3 * frame);
          hull.rotation.set(.03 * frame, .7 * frame, -.07 * frame);
          const hip = at("pelvis");
          if (spot.standing) assert.ok(hip.y > .90 && hip.y < 1);
          else assert.ok(Math.abs(hip.y - .10) < .001);
          assert.ok(Math.abs(spot.position[1] + at("head").y + .064 - spot.eye[1]) < .1);
          for (const side of ["l", "r"]) {
            const palm = at("hand_" + side).lerp(at("middle_01_" + side), .72);
            const grip = new Vector3(...(side === "l" ? spot.left : spot.right));
            assert.ok(grip.distanceTo(palm) < .002, sex + " palm missed by " + grip.distanceTo(palm));
            const sole = at("foot_" + side).y - ankle + spot.position[1];
            assert.ok(Math.abs(sole - spot.floor) < .009, "feet on the floor");
            const knee = at("calf_" + side);
            assert.ok(spot.standing ? knee.y > .45 : knee.z > .36, "distinct leg pose");
          }
        }
        rig.stop();
        assert.ok(hero.position.equals(initial));
        for (const [joint, q] of rest) assert.ok(joint.quaternion.equals(q), "restore " + joint.name);
      }
      spotRoot.remove(hero);
    }
  } finally { await server.close(); }
});
