import assert from "node:assert/strict";
import test from "node:test";
import { PlayerFlags } from "../src/store/input/protocol/inputMasks.ts";
import { bindGarageWink, createPopupWink, garageWink, hasFleetPopups } from "../src/vehicles/tools/popupWink.ts";
import { createAe86Lighting } from "../src/vehicles/tools/ae86Lighting.ts";
import { prepareRoadLampSurface } from "../src/vehicles/tools/roadLampSurface.ts";
import { lensProfiles } from "../src/vehicles/tools/roadLensData.ts";

const horn = PlayerFlags.HONK;

test("one lid crosses full travel and returns to the live switch at different frame rates", () => {
  for (const fps of [15, 30, 60, 144]) for (const base of [0, 1]) {
    const lids = createPopupWink();
    lids.wink("left");
    let peak = false, frames = 0;
    while (lids.step(1 / fps, base)) {
      assert.equal(lids.right, base);
      assert.ok(lids.left >= 0 && lids.left <= 1);
      peak ||= lids.left === 1 - base;
      assert.ok(++frames < fps);
    }
    assert.ok(peak && Math.abs(frames / fps - .56) <= 1 / fps);
    assert.equal(lids.left, base);
    lids.wink("right");
    assert.ok(lids.step(15, base), "a long idle must not consume the wink");
    for (let i = 0; i < fps; i++) lids.step(1 / fps, 1 - base);
    assert.deepEqual([lids.left, lids.right], [1 - base, 1 - base]);
  }
});

test("the replicated horn needs two taps, alternates sides and advances only once per render", () => {
  const a = createAe86Lighting(), b = createAe86Lighting();
  let frame = 0;
  const step = (mask = 0) => {
    frame++;
    const angle = a.lift(frame, .05, false, false, mask);
    const pair = [a.lids.left, a.lids.right];
    for (let i = 0; i < 2; i++) {
      assert.equal(a.lift(frame, .05, false, false, mask), angle);
      assert.deepEqual([a.lids.left, a.lids.right], pair);
    }
    b.lift(frame, .05, false, false, 0);
    assert.deepEqual([b.lids.left, b.lids.right], [0, 0]);
    return pair;
  };
  for (let i = 0; i < 15; i++) assert.deepEqual(step(horn), [0, 0]);
  step();
  for (const side of [0, 1]) {
    assert.deepEqual(step(horn), [0, 0]);
    step();
    step(horn);
    step(); step();
    const pair = step();
    assert.equal(pair[side], -Math.PI / 3);
    assert.equal(pair[1-side], 0);
    for (let i = 0; i < 12; i++) step();
    assert.deepEqual(step(), [0, 0]);
  }
});

test("an independent right lid dirties the exact AE86 draw slot without changing other circuits", () => {
  const draw = prepareRoadLampSurface(lensProfiles.ae86, 2);
  const both = [2, 1, 2, 1, -1, 5, true];
  draw.write(0, ...both);
  draw.write(1, ...both);
  assert.equal(draw.write(0, ...both, 0), true);
  assert.equal(draw.write(0, ...both, 0), false);
  draw.upload();
  const right = draw.geometry.getAttribute("rightLift");
  assert.ok(right.version > 0);
  assert.deepEqual([...right.array], [0,-1]);
  assert.deepEqual([...draw.lift.array], [-1,-1]);
  assert.deepEqual([...draw.state.array], [2,1,2,1,2,1,2,1]);
  assert.deepEqual([...draw.reverse.array], [1,1]);
  assert.deepEqual([...draw.covers.array], [5,5]);
  assert.ok(draw.write(0, ...both));
  assert.deepEqual([...right.array], [-1,-1]);
  draw.dispose();
});

test("garage control follows the fitted car without retaining a previous mount", () => {
  assert.equal(hasFleetPopups("review-gr-supra-a91-cf"), false);
  const calls = [];
  const old = bindGarageWink("ae86", () => assert.fail("old preview"));
  const release = bindGarageWink("ae86", side => calls.push(side));
  old();
  garageWink("ae86")("right");
  release();
  assert.deepEqual(calls, ["right"]);
  assert.equal(garageWink("ae86"), undefined);
});
