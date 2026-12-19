import assert from "node:assert/strict";
import { test } from "node:test";
import {
  activeAnalogSources, clearAnalogSources, handbrakeAtSend, updateDeviceAnalog,
} from "../src/store/input/deviceAnalog.ts";
import { encodePackedInput } from "../src/net/packedInput.ts";
import { InputSendGate } from "../src/net/inputSendGate.ts";

const car = { kind: "vehicle", vehicle_id: "brz", speed: 19 };

test("a delayed packed send preserves the press and transmits its release", () => {
  for (const source of ["keyboard", "gamepad"]) {
    for (const steer of [-.34, .34]) {
      clearAnalogSources();
      const gate = new InputSendGate();
      const raw = updateDeviceAnalog(source, { steer, throttle: .32 }, 0);
      function transmit(now, expected) {
        const bytes = encodePackedInput({
          ...raw, handbrake: handbrakeAtSend(raw, car, now), seq: now, dt: 1/60, vehicleMask: 97, playerMask: 0,
        });
        assert.equal(gate.shouldSend(bytes, now), true);
        assert.equal(new DataView(bytes).getFloat32(24, true), expected);
        gate.sent(bytes, now);
      }
      transmit(0, 0);
      updateDeviceAnalog(source, { handbrake: 1 }, 1);
      updateDeviceAnalog(source, { handbrake: 0 }, 9);
      assert.equal(raw.handbrake, 0);
      transmit(34, 1); // First 60 Hz send skipped while the socket was busy.
      transmit(67, 0);
    }
  }
});

for (const source of ["keyboard", "gamepad"]) {
  test(source + " pedal stroke cancels a released e-brake even between sends", () => {
    for (const pedal of [source, "touch-pedals"]) {
      for (const sampled of [false, true]) {
        clearAnalogSources();
        const packet = updateDeviceAnalog(source, { steer: .34, handbrake: 1 }, 0);
        updateDeviceAnalog(source, { handbrake: 0 }, 6);
        updateDeviceAnalog(pedal, { brake: .5 }, 7);
        if (sampled) assert.equal(handbrakeAtSend(packet, car, 9), 0);
        updateDeviceAnalog(pedal, { brake: 0 }, 11);
        assert.equal(handbrakeAtSend(packet, car, 1000 / 60), 0);
        assert.equal(packet.steer, .34);
        assert.equal(packet.brake, 0);
      }
    }
  });

  test(source + " braking keeps the held cable and lets a fresh tap rearm", () => {
    clearAnalogSources();
    updateDeviceAnalog("touch-pedals", { brake: 1 }, 0);
    const packet = updateDeviceAnalog(source, { handbrake: 1 }, 1);
    updateDeviceAnalog("touch-pedals", { brake: 0 }, 10);
    assert.equal(handbrakeAtSend(packet, car, 11), 1);
    updateDeviceAnalog(source, { handbrake: 0 }, 12);
    assert.equal(handbrakeAtSend(packet, car, 13), 0);
    assert.deepEqual(activeAnalogSources(13), []);
    updateDeviceAnalog(source, { handbrake: 1 }, 20);
    updateDeviceAnalog(source, { handbrake: 0 }, 26);
    assert.equal(handbrakeAtSend(packet, car, 35), 1);
    assert.equal(handbrakeAtSend(packet, car, 80), 0);
  });
}

test("a pedal stroke clears both buffered buttons without releasing the touch lever", () => {
  clearAnalogSources();
  for (const source of ["keyboard", "gamepad"]) {
    updateDeviceAnalog(source, { handbrake: 1 }, 1);
    updateDeviceAnalog(source, { handbrake: 0 }, 6);
  }
  const packet = updateDeviceAnalog("ebrake-pull", { handbrake: 1 }, 7);
  updateDeviceAnalog("touch-pedals", { brake: 1 }, 8);
  updateDeviceAnalog("touch-pedals", { brake: 0 }, 10);
  assert.equal(handbrakeAtSend(packet, car, 11), 1);
  updateDeviceAnalog("ebrake-pull", { handbrake: 0 }, 12);
  assert.equal(handbrakeAtSend(packet, car, 13), 0);
  assert.deepEqual(activeAnalogSources(13), []);
});

test("a detected 100 ms tap and a 600 ms hold each send one contiguous pull", () => {
  for (const source of ["keyboard", "gamepad", "ebrake-pull"]) {
    for (const hz of [30, 60, 120]) {
      for (const duration of [100, 600]) {
        for (const direction of [-1, 1]) {
          for (let phase = 0; phase < 100; phase++) {
            clearAnalogSources();
            const steering = source === "ebrake-pull" ? "touch-steering" : source;
            const packet = updateDeviceAnalog(steering, { steer: direction * .34 }, 0);
            updateDeviceAnalog(source, { handbrake: 1 }, 0);
            let releases = 0;
            let previous = 0;
            let pulls = 0;
            const interval = 1000 / hz;
            for (let i = 0; i < 2 + duration / interval; i++) {
              const now = (i + (phase + .5) / 100) * interval;
              if (now >= duration) updateDeviceAnalog(source, { handbrake: 0 }, duration);
              const sent = handbrakeAtSend(packet, car, now);
              if (sent > previous) pulls++;
              if (sent < previous) releases++;
              previous = sent;
              assert.equal(sent, Number(now < duration));
              assert.equal(packet.steer, direction * .34);
            }
            assert.equal(pulls, 1);
            assert.equal(releases, 1);
          }
        }
      }
    }
  }
});
