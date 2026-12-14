import assert from "node:assert/strict";
import test from "node:test";
import { NATIVE_IRIS_REFERENCE, tintNativeIrisPixels } from "../src/game/characters/irisPigment.ts";

const pixels = rows => new Uint8ClampedArray(rows.flat());

test("native iris color preserves the pupil, neutral highlights and per-pixel opacity", () => {
  const source = pixels([[0, 0, 0, 255], [4, 2, 1, 128], [128, 128, 128, 255], [250, 248, 246, 192], [255, 255, 255, 64]]);
  for (const color of ["#4c8db8", "#536d43", "#101014", "#ac8b43"]) {
    assert.deepEqual(tintNativeIrisPixels(source, color), source, `${color} preserves original non-pigment detail`);
  }
});

test("natural color changes retain ordered authored fibers without a brightness floor", () => {
  const source = pixels([[25, 16, 9, 255], [65, 40, 24, 180], [104, 66, 43, 90], [155, 99, 66, 0]]);
  const before = source.slice();
  const tinted = tintNativeIrisPixels(source, "#4c8db8");
  assert.deepEqual(source, before, "thumbnail generation does not modify the embedded pixels");
  assert.notDeepEqual(tinted, source);
  assert.deepEqual([...tinted.slice(8, 11)], [76, 141, 184], "the authored reference maps to the selected natural pigment");
  for (let channel = 0; channel < 3; channel++) {
    for (let offset = 4; offset < tinted.length; offset += 4) {
      assert.ok(tinted[offset + channel] > tinted[offset - 4 + channel], "dark-to-light fiber ordering survives the dye");
    }
  }
  assert.ok(tinted[2] < tinted[10] / 3, "deep fibers stay dark instead of receiving a synthetic pigment floor");
  assert.deepEqual([tinted[3], tinted[7], tinted[11], tinted[15]], [255, 180, 90, 0]);
});

test("the native reference and an invalid saved pigment leave original pixels unchanged", () => {
  const source = pixels(Array.from({ length: 256 }, (_, value) => [value, Math.floor(value * .65), Math.floor(value * .4), value]));
  assert.deepEqual(tintNativeIrisPixels(source, NATIVE_IRIS_REFERENCE), source);
  assert.deepEqual(tintNativeIrisPixels(source, "original"), source);
});
