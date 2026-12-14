import assert from 'node:assert/strict';
import test from 'node:test';
import { assertForwardBoxPixels } from '../scripts/harbor-forward-pixels.mjs';

function receipt() {
  const frame = (stage, render, ordinal, mirror = false) => {
    const pixels = mirror ? 256 * 80 : 422 * 195;
    const delta = () => ({ pixels, changed: 0, nonBlack: pixels - 10, maxChannelDelta: 0 });
    return { stage, render, ordinal, glError: 0, againstOriginal: delta(), repeat: delta(),
      actual: { all: 25, boxes: [{ name: mirror ? 'rear-visible-boxes' : 'forward-visible-boxes', count: mirror ? 69 : 3058 }] },
      baseline: { all: 25, boxes: [{ name: mirror ? 'audit-original-boxes' : '', count: 5295 }] } };
  };
  return { renderers: 1, frames: [frame('pre-respawn-wreck', 20, 6), frame('pre-respawn-wreck', 29, 15),
    frame('confirmed-respawn', 125, 1), frame('confirmed-respawn', 127, 3)],
    mirrors: [frame('confirmed-respawn', 125, 1, true)] };
}

test('qualifies a matched first mirror and compact draws at both wreck and restored poses', () => {
  assert.equal(assertForwardBoxPixels(receipt()), true);
});

test('blank reads, different images, missing first mirror and inactive or duplicate submissions fail', () => {
  for (const invalid of [
    r => { r.frames[1].againstOriginal.nonBlack = 0; },
    r => { r.frames[2].repeat.changed = 1; },
    r => { r.frames[2].actual.boxes[0].count = 5295; },
    r => { r.mirrors[0].render++; },
    r => { r.mirrors[0].actual.boxes.push(r.mirrors[0].actual.boxes[0]); },
    r => { r.mirrors[0].glError = 1282; },
  ]) {
    const r = receipt(); invalid(r);
    assert.throws(() => assertForwardBoxPixels(r));
  }
});
