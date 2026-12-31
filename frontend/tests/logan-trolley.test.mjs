import test from "node:test";
import assert from "node:assert/strict";
import fixture from "./fixtures/compact-snapshot.json" with {type:"json"};
import { decodeCompactSnapshot } from "../src/net/compactSnapshot.ts";
import { lineLength, railPoint, trolleyAt } from "../src/world/loganTrolley.ts";

test("the Logan shuttle stays on the measured full-scale alignment", () => {
  const a = railPoint(0), b = railPoint(lineLength);
  assert.ok(Math.abs(Math.hypot(a.x-b.x,a.z-b.z)-500)<.001);
  assert.ok(a.x>1419 && a.x<1425 && a.z>1898 && a.z<1903);
  assert.ok(b.x>1032 && b.x<1040 && b.z>1578 && b.z<1587);
  const side=railPoint(0,11);
  assert.ok(Math.abs(Math.hypot(a.x-side.x,a.z-side.z)-11)<.001);
});

test("late join, acceleration, braking, terminal hold and reverse share a simulation clock", () => {
  assert.equal(trolleyAt(undefined,12345).distance,0);
  for(const outbound of [true,false]) {
    const trip = {start: 730.125, outbound};
    const at = t => trolleyAt(trip, trip.start+t);
    assert.equal(at(-1).distance,outbound ? 0 : lineLength);
    assert.equal(at(25).distance,lineLength/2);
    assert.equal(at(50).speed,0);
    assert.equal(at(50).moving,false);
    assert.equal(at(50).wait,8);
    assert.equal(at(58).wait,0);
    assert.equal(at(154).distance,outbound ? lineLength : 0);
    for (let i=1; i<=3000; i++) {
      const a=at((i-1)/60), b=at(i/60);
      assert.ok(Math.abs(a.speed-b.speed)<.021 && b.speed<=12.5);
      assert.ok(Math.abs((b.distance-a.distance)*(outbound?1:-1)-(a.speed+b.speed)/120)<1e-8);
    }
  }
});

test("departure metadata is optional, validated and preserved on compact frames", () => {
  const frame = structuredClone(fixture.compact);
  const decode = trip => {
    frame.data[6].logan_trolley=trip;
    return decodeCompactSnapshot(frame);
  };
  const trip={start:0,outbound:false};
  const restored=decode(trip);
  assert.deepEqual(restored.data.logan_trolley,trip);
  assert.deepEqual(restored.data.server_timing,fixture.legacy.data.server_timing);
  for(const invalid of [null, {start:-1,outbound:true},{...trip,start:NaN},{...trip,start:frame.data[1]+1},{...trip,outbound:1}]) {
    assert.equal(decode(invalid),null);
  }
  assert.deepEqual(decodeCompactSnapshot(fixture.compact),fixture.legacy);
});
