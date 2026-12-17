import assert from 'node:assert/strict';
import test from 'node:test';
import { LinearMipmapLinearFilter, RedFormat, RepeatWrapping } from 'three';
import { cloudNoise } from '../src/world/cloudNoise.ts';

test('late joiners share a single-channel cloud tile with filtered distance detail', () => {
  const a = cloudNoise(), b = cloudNoise();
  assert.deepEqual(a.image.data, b.image.data);
  assert.equal(a.format, RedFormat);
  assert.ok(a.image.data.byteLength <= 64 * 1024);
  assert.equal(a.minFilter, LinearMipmapLinearFilter);
  assert.equal(a.generateMipmaps, true);
  a.dispose();
  b.dispose();
});

test('cloud density stays continuous across both repeated texture edges', () => {
  const tile = cloudNoise();
  const { width: n, height, data } = tile.image;
  assert.equal(n, height);
  assert.equal(tile.wrapS, RepeatWrapping);
  assert.equal(tile.wrapT, RepeatWrapping);
  let low = 255, high = 0;
  for (const sample of data) {
    low = Math.min(low, sample);
    high = Math.max(high, sample);
  }
  assert.ok(high - low > 100, 'preserve distinct banks and openings');
  for (let i = 0; i < n; i++) {
    assert.ok(Math.abs(data[i] - data[(n - 1) * n + i]) < 20);
    assert.ok(Math.abs(data[i * n] - data[(i + 1) * n - 1]) < 20);
  }
  tile.dispose();
});
