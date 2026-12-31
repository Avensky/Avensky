// Feed the --nocapture log of the powered corner test with AVENSKY_SKID_TRACE=1.
// One pose per received sample, with no render interpolation or network jitter.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { currentSkid, SkidTrail } from "../../frontend/src/vehicles/effects/skidTrail.ts";
import { ClusterFlags } from "../../frontend/src/store/telemetry/clusterMasks.ts";

const exits = readFileSync(0, "utf8").split("\n")
  .filter(line => line.startsWith("SKID_EXIT "))
  .map(line => JSON.parse(line.slice("SKID_EXIT ".length)));
const expected = new Set(["frs", "camaro", "supra"].flatMap(id => [id + ":true", id + ":false"]));
for (const { id, tcs, hz, frames } of exits) {
  assert.ok(expected.delete(id + ":" + tcs), "duplicate or unexpected trace");
  assert.equal(hz, 60);
  assert.equal(frames.length, 120);
  assert.equal(frames.some(([mask]) => mask & ClusterFlags.TRACTION_ACTIVE), tcs);
  for (const stride of [1, 2]) {
    for (let phase = 0; phase < stride; phase++) {
      const trails = new Map();
      let contacts = 0, segments = 0, minExcess = Infinity;
      for (let tick = phase; tick < frames.length; tick += stride) {
        const [mask, wheels] = frames[tick];
        assert.deepEqual(wheels.map(w => w.id).sort(), ["fl", "fr", "rl", "rr"]);
        for (const wheel of wheels) {
          const contact = currentSkid(mask, wheels, wheel);
          if (!contact) {
            trails.delete(wheel.id);
            continue;
          }
          // In this accelerating RWD turn, require wheelspin independently of
          // the cluster flag. Total hub travel bounds longitudinal travel on
          // this flat pad. Use adjacent physics ticks even at 30 Hz.
          assert.ok(wheel.id === "rl" || wheel.id === "rr");
          const previous = frames[tick - 1]?.[1].find(w => w.id === wheel.id);
          assert.ok(previous?.grounded);
          const travel = Math.hypot(...wheel.position.map((v, i) => v - previous.position[i]));
          const excess = wheel.wheel_speed * wheel.radius - travel * hz;
          assert.ok(excess > 4.5, `${id} ${wheel.id} tick ${tick}: ${excess} m/s`);
          minExcess = Math.min(minExcess, excess);
          contacts++;
          const trail = trails.get(wheel.id) ?? new SkidTrail();
          trails.set(wheel.id, trail);
          if (trail.rubber(contact, tick / hz, tick * 1000 / hz)) segments++;
        }
      }
      const label = `${id} TCS=${tcs} ${hz / stride}Hz phase=${phase}`;
      if (tcs) assert.equal(segments, 0, label);
      else assert.ok(segments > 0 && segments < contacts, label);
      console.log(label, { contacts, segments, minExcess: contacts ? minExcess.toFixed(2) : null });
    }
  }
}
assert.equal(expected.size, 0, "missing powered exits, check AVENSKY_SKID_TRACE and --nocapture");
