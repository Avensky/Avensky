import assert from "node:assert/strict";
import test from "node:test";
import { signalApproach, signalIndication } from "../src/worldBuilder/props/trafficSignal.ts";
import { streetProp } from "../src/worldBuilder/props/streetPropCatalog.ts";
import { streetLampPower } from "../src/worldBuilder/scene/streetLampPower.ts";

test("opposing original signal heads agree and perpendicular traffic has all-red clearance", () => {
  for (const yaw of [-405, -90, -45, 0, 15, 45, 80, 135, 180, 270, 430]) {
    assert.equal(signalApproach(yaw), signalApproach(yaw + 180));
    assert.notEqual(signalApproach(yaw), signalApproach(yaw + 90));
  }
  assert.deepEqual([0, 21.999, 22, 25.999, 26, 27.999, 28, 50, 54, 56].map(t =>
    [signalIndication(0, t), signalIndication(1, t)]), [
    ["green","red"], ["green","red"], ["amber","red"], ["amber","red"], ["red","red"],
    ["red","red"], ["red","green"], ["red","amber"], ["red","red"], ["green","red"],
  ]);
  for (let t = -56; t < 112; t += .25) {
    assert.ok(signalIndication(0, t) === "red" || signalIndication(1, t) === "red");
    assert.equal(signalIndication(0,t), signalIndication(0,t + 56));
  }
});

test("signal fixture meshes resolve from the fitted roadworks kit", () => {
  for (const [id, node] of [["downtown-signal-post","Downtown_SignalPost"], ["downtown-signal-head","Downtown_SignalHead"]]) {
    assert.equal(streetProp(id).source,"/models/roads/Downtown_Roadworks.glb");
    assert.equal(streetProp(id).node, node);
  }
  assert.equal(streetProp("harbor-lamp").source, "/models/world/harbor-street-props.glb");
});

test("outdoor fixtures dim in clear daylight and light the street at dusk or in heavy weather", () => {
  assert.equal(streetLampPower(0, .2, .1), 0);
  assert.equal(streetLampPower(.5, .2, .1), .5);
  assert.equal(streetLampPower(1, .2, .1), 1);
  assert.equal(streetLampPower(0, .95, .1), 1);
  assert.equal(streetLampPower(0, .2, .8), 1);
});
