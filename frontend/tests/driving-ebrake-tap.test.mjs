import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import {
  clearAnalogSources, E_BRAKE_MIN_TAP_MS, handbrakeAtSend, releaseDeviceAnalog, updateDeviceAnalog,
} from "../src/store/input/deviceAnalog.ts";
import { calibratedSteering } from "../src/controls/controllerAxes.ts";
import fixture from "./fixtures/compact-snapshot.json" with { type: "json" };
import { SnapshotDecoder } from "../src/net/snapshotDecoder.ts";

const { entities } = new SnapshotDecoder().decode(fixture.compact).data;
const car = { ...entities.find(e => e.vehicle_id === "brz"), speed: 19 };
const tank = { ...entities.find(e => e.vehicle_id === "tank"), speed: 19 };
const send = (packet, now, vehicle=car) => handbrakeAtSend(packet,vehicle,now);
beforeEach(() => { clearAnalogSources(); });

for (const [source, duration] of [["keyboard", 8], ["gamepad", 1000 / 120]]) {
  test(source + " short press survives the gap before a normal input send", () => {
    // The gamepad has already sampled B down for one frame at 120 Hz.
    // A press entirely between controller polls cannot be recovered here.
    for (const hz of [30, 60]) {
      let rawMisses=0;
      for (let phase=0; phase<100; phase++) {
        clearAnalogSources();
        const now = (phase + .5) * (1000 / hz) / 100;
        const raw = updateDeviceAnalog(source, {steer:.34, handbrake:1}, 0);
        if (now >= duration) updateDeviceAnalog(source, {handbrake:0}, duration);
        rawMisses += Number(!raw.handbrake);
        assert.equal(send(raw,now),1);
        assert.equal(raw.steer,.34);
        updateDeviceAnalog(source,{handbrake:0},Math.max(now,duration));
        assert.equal(raw.handbrake,0);
        assert.equal(send(raw,E_BRAKE_MIN_TAP_MS),0);
      }
      assert.equal(rawMisses, source === "keyboard" ? (hz===60 ? 52 : 76) : (hz===60 ? 50 : 75));
    }
  });

  test(source + " polling, long pulls, cancellation and restart keep their own timing", () => {
    const packet=updateDeviceAnalog(source,{handbrake:1,throttle:.6},0);
    updateDeviceAnalog(source,{handbrake:1},40);
    updateDeviceAnalog(source,{handbrake:0},45);
    assert.equal(send(packet,59),1);
    assert.equal(send(packet,60),0);
    updateDeviceAnalog(source,{handbrake:1},100);
    assert.equal(send(packet,750),1);
    updateDeviceAnalog(source,{handbrake:0},751);
    assert.equal(send(packet,751),0);
    updateDeviceAnalog(source,{handbrake:1},800);
    updateDeviceAnalog(source,{handbrake:0},810);
    assert.equal(send(packet,815),1);
    assert.equal(packet.throttle,.6);
    assert.equal(send(releaseDeviceAnalog(source),816),0);
  });
}

test("road aliases and legacy car snapshots retain the tap", () => {
  for (const vehicle of [
    { kind: "car", speed: 19 }, { ...car, vehicle_id: "frs" },
    { ...car, vehicle_id: "scion_fr_s" }, { ...car, vehicle_id: "supra" },
    { ...car, vehicle_id: "stage-supra-1998" },
  ]) {
    clearAnalogSources();
    updateDeviceAnalog("keyboard", { handbrake: 1 }, 0);
    const raw = updateDeviceAnalog("keyboard", { handbrake: 0 }, 8);
    assert.equal(send(raw, 18, vehicle), 1);
    assert.equal(send(raw, 60, vehicle), 0);
  }
});

test("independent sources cancel on disconnect and menu reset without disturbing the lever",()=>{
  updateDeviceAnalog("keyboard",{handbrake:1},0);
  updateDeviceAnalog("keyboard",{handbrake:0},10);
  updateDeviceAnalog("gamepad",{handbrake:1},25);
  updateDeviceAnalog("gamepad",{handbrake:0},35);
  const packet=releaseDeviceAnalog("keyboard");
  assert.equal(send(packet,65),1);
  assert.equal(send(clearAnalogSources(),66),0);
  updateDeviceAnalog("ebrake-pull",{handbrake:1},70);
  assert.equal(send(packet,75),1);
  assert.equal(send(releaseDeviceAnalog("ebrake-pull"),80),0);
  updateDeviceAnalog("gamepad",{handbrake:.4},85);
  assert.equal(send(packet,86),.4);
});

test("parking, service brake, crawl speed and non-car sessions cannot replay a short tap",()=>{
  assert.equal(tank.vehicle_id, "tank");
  for (const [patch,vehicle] of [
    [{parking_brake:.25},car], [{brake:1},car], [{}, {...car, speed:5/3.6}],
    [{},{kind:"boat",speed:19}], [{}, {...car, speed:NaN}],
    [{}, {...car, parking_brake:.5}], [{}, {...car, vehicle_id:"stage-forklift"}],
    [{}, tank], [{}, {...car, vehicle_id:"hawaii-rescue"}], [{}, {...car, vehicle_id:"unknown"}],
    [{}, {...car, vehicle_id:"rescue-helicopter"}], [{}, {...car, vehicle_id:null}], [{}, {...car, kind:"drone"}],
  ]) {
    updateDeviceAnalog("keyboard",{handbrake:1},0);
    const packet=updateDeviceAnalog("keyboard",{handbrake:0},10);
    assert.equal(send({...packet,...patch},12,vehicle),0);
    assert.equal(send(packet,15),0);
  }
});

test("opposite steering inputs stay symmetric while the tap is visible",()=>{
  const prefs={controllerDeadzone:.12,steeringSensitivity:1,invertSteering:false};
  for (const source of ["gamepad","keyboard","touch-steering"]) {
    for (const sign of [-1,1]) {
      clearAnalogSources();
      const value=source==="keyboard" ? sign : source==="gamepad" ? calibratedSteering(.35*sign,prefs) : .35*sign;
      const packet=updateDeviceAnalog(source,{steer:value},0);
      updateDeviceAnalog("keyboard",{handbrake:1},1);
      updateDeviceAnalog("keyboard",{handbrake:0},10);
      assert.equal(send(packet,30),1);
      assert.equal(packet.steer,value);
      updateDeviceAnalog(source,{steer:-value},35);
      assert.equal(packet.steer,-value);
    }
  }
});
