import assert from 'node:assert/strict';

export function assertForwardBoxPixels({ renderers, frames, mirrors }) {
  assert.equal(renderers, 1, 'One active game renderer');
  assert.deepEqual(frames.map(frame => [frame.stage, frame.ordinal]), [
    ['pre-respawn-wreck', 6], ['pre-respawn-wreck', 15], ['confirmed-respawn', 1], ['confirmed-respawn', 3],
  ], 'The two wreck poses and first and third restored views were all sampled');
  const restored = frames.find(frame => frame.stage === 'confirmed-respawn');
  assert(mirrors.some(frame => frame.render === restored.render), 'First restored center mirror was sampled');
  for (const [group, records] of [['primary', frames], ['mirror', mirrors]]) {
    const rear = group === 'mirror';
    for (const record of records) {
      assert.equal(record.glError, 0, group + ' read and draw completed');
      for (const delta of [record.againstOriginal, record.repeat]) {
        assert(Number.isInteger(delta.pixels) && delta.pixels > 0 && delta.nonBlack > delta.pixels / 2,
          group + ' contains a rendered image');
        if (rear) assert.equal(delta.pixels, 256 * 80);
        assert.equal(delta.changed, 0, group + ' pixels are identical');
        assert.equal(delta.maxChannelDelta, 0, group + ' channels are identical');
      }
      assert(record.actual.all > 0 && record.baseline.all === record.actual.all, group + ' retains its draw count');
      assert.equal(record.actual.boxes.length, 1, group + ' uses one source draw');
      assert.equal(record.baseline.boxes.length, 1, group + ' reference is a single source draw');
      assert.equal(record.baseline.boxes[0].count, 5295, group + ' full Harbor source slots');
      const draw = record.actual.boxes[0];
      assert.equal(draw.name, rear ? 'rear-visible-boxes' : 'forward-visible-boxes');
      assert(Number.isInteger(draw.count) && draw.count > 0 && draw.count < 5295, group + ' submitted fewer original slots');
    }
  }
  return true;
}
