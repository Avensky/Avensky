import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const route = JSON.parse(readFileSync(new URL('./silver-strand.geojson', import.meta.url), 'utf8'));
const { features } = route;
assert.deepEqual(features.map(f => f.properties.part), [23, 24]);
const lines = features.map(f => {
  assert.equal(f.geometry.type, 'LineString');
  return f.geometry.coordinates;
});
assert.deepEqual(lines.map(line => line.length), [105, 127]);
assert.deepEqual(lines[1].at(-1), [-117.174509, 32.6827694]);

// Use the local 1:1 world's east/south transform to measure horizontal distances.
function distance(a, b) {
  return Math.hypot((b[0] - a[0]) * 93660.18246, (a[1] - b[1]) * 110574);
}

function caysGap(a, b) {
  const gap = distance(a.at(-1), b[0]);
  assert(gap > 30 && gap < 33, 'Review the two Cays endpoints before changing connectivity');
  return gap;
}

assert.throws(() => caysGap(lines[0], [lines[0].at(-1)]), /Cays endpoints/);
const gap = caysGap(...lines);
const length = lines.reduce((sum, line) => sum + line.slice(1).reduce((n, p, i) => n + distance(line[i], p), 0), 0);
assert(length > 13200 && length < 13300, 'Unexpected horizontal station length');
console.log(`Strand reference: ${lines.length} line parts, ${length.toFixed(1)} m, Cays gap ${gap.toFixed(2)} m.`);
