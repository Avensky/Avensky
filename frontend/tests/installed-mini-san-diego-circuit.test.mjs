import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import RAPIER from "@dimforge/rapier3d-compat";
import { buildDrivingMap } from "../src/navigation/lanes/drivingLanes.ts";
import { pilotCourse } from "../src/navigation/lanes/lanePilot.ts";
import { bindCircuit, layoutCircuit } from "../src/navigation/lanes/quayCircuit.ts";
import { makeWorld } from "./fixtures/threeCityCollisionWorld.mjs";

// Stock BRZ measurements from vehicle_setup.rs, including the wider rear track.
// Its suspension rests at 0.18 + 0.12 - 0.065 m under its own weight.
const axles = [{ z: 1.38, halfTrack: .84 }, { z: -1.22, halfTrack: .89 }];
const rideHeight = .33 + .33 + .18 + .12 - .065;
const pavement = new Set(["excavated-road", "intersection", "garage-apron"]);

test("the stock BRZ footprint has continuous pavement and chassis clearance on the Bay to Canyon Circuit", async () => {
  const file = new URL("../../avenlab-server/src/assets/blocks/mini_san_diego_colliders.json", import.meta.url);
  const layout = JSON.parse(readFileSync(file)).authored_layout;
  const circuit = bindCircuit(buildDrivingMap(layout.objects), layout.objects, layoutCircuit(layout));
  assert.ok(circuit, "installed circuit must bind before probing its geometry");
  const line = pilotCourse(circuit);
  await RAPIER.init();
  const world = makeWorld(layout);
  const chassis = new RAPIER.Cuboid(.89, .35, 2.12);
  const down = { x: 0, y: -1, z: 0 };
  // Include the exact joins: a half-metre interval alone can jump over a narrow seam.
  const stations = new Set(line.spans.map(span => span.start));
  for (let m = 0; m < line.length; m += .5) stations.add(m);
  const wrapped = m => line.sample((m + line.length) % line.length);
  const failures = new Map();
  function fail(reason, m, p) {
    const first = failures.get(reason);
    if (first) first.count++;
    else failures.set(reason, { count: 1, m: +m.toFixed(2), x: +p.x.toFixed(2), z: +p.z.toFixed(2) });
  }
  try {
    for (const m of [...stations].sort((a, b) => a - b)) {
      const p = line.sample(m);
      const front = wrapped(m + axles[0].z), rear = wrapped(m + axles[1].z);
      const dx = front.x - rear.x, dz = front.z - rear.z, horizontal = Math.hypot(dx, dz);
      assert.ok(horizontal > 0, "course heading at " + m);
      const fx = dx / horizontal, fz = dz / horizontal;
      const pitch = -Math.atan2(front.y - rear.y, horizontal);
      const sinPitch = Math.sin(pitch), cosPitch = Math.cos(pitch);
      for (const axle of axles) {
        for (const side of [-axle.halfTrack, axle.halfTrack]) {
          const x = p.x + axle.z * cosPitch * fx + side * fz;
          const z = p.z + axle.z * cosPitch * fz - side * fx;
          const y = p.y - axle.z * sinPitch;
          // Cast from above typical overlapping road decks so a raised slab reports its actual top.
          const hit = world.castRayAndGetNormal(new RAPIER.Ray({ x, y: y + 2, z }, down), 3, true);
          const surface = hit?.collider.parent().userData;
          if (!surface || !pavement.has(surface.piece)) {
            fail("wheel off pavement: " + (surface?.id ?? "no surface"), m, { x, z });
          } else if (Math.abs(2 - hit.toi) > .30) {
            fail("pavement over 0.30 m from wheel path: " + surface.id, m, { x, z });
          }
        }
      }
      // Rotate the actual chassis about pitch and yaw, and translate along its local up axis.
      const halfYaw = Math.atan2(fx, fz) / 2, halfPitch = pitch / 2;
      const cy = Math.cos(halfYaw), sy = Math.sin(halfYaw), cp = Math.cos(halfPitch), sp = Math.sin(halfPitch);
      const rotation = { x: cy * sp, y: sy * cp, z: -sy * sp, w: cy * cp };
      const center = {
        x: p.x + rideHeight * sinPitch * fx,
        y: p.y + rideHeight * cosPitch,
        z: p.z + rideHeight * sinPitch * fz,
      };
      const obstacle = world.intersectionWithShape(center, rotation, chassis);
      if (obstacle) fail("chassis intersects " + obstacle.parent().userData.id, m, p);
    }
    assert.deepEqual(Object.fromEntries(failures), {}, "first station and total samples for each obstruction");
  } finally {
    world.free();
  }
});
