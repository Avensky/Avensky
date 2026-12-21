import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

const road = '9605fa81cab2ca7af567cf6d1e80abd79659839b';
const world = 'f786ff72879b2acc134aae3755ae703cfd0e4f34';

function heightAt(faces, x, z) {
  const hits = [];
  for (const [[ax, ay, az], [bx, by, bz], [cx, cy, cz]] of faces) {
    const area = (bx - ax) * (cz - az) - (bz - az) * (cx - ax);
    assert.ok(Math.abs(area) > 1e-12, 'degenerate pavement face');
    const u = ((x - ax) * (cz - az) - (z - az) * (cx - ax)) / area;
    const v = ((bx - ax) * (z - az) - (bz - az) * (x - ax)) / area;
    if (Math.min(u, v, 1 - u - v) >= -1e-9) hits.push(ay + u * (by - ay) + v * (cy - ay));
  }
  if (!hits.length) return null;
  assert.ok(Math.max(...hits) - Math.min(...hits) < 1e-6, 'ambiguous pavement height');
  return hits[0];
}

function section(strip, west, origin, along, inward) {
  const samples = [];
  for (let index = 1; index < 120; index++) {
    const station = index / 10;
    const x = origin[0] + along[0] * station;
    const z = origin[2] + along[1] * station;
    const dx = inward[0] * 0.001, dz = inward[1] * 0.001;
    const stripY = heightAt(strip, x + dx, z + dz);
    assert.ok(Number.isFinite(stripY), 'inner sample must land on replacement');
    const westY = heightAt(west, x - dx, z - dz);
    samples.push(westY === null ? null : westY - stripY);
  }
  return samples;
}

test('relocated west tie measures the extent of the lateral pavement step', t => {
  const dir = mkdtempSync(join(tmpdir(), 'west-side-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const archive = execFileSync('git', ['archive', road, 'frontend/scripts/i5-sr905-*.mjs',
    'frontend/src/worldBuilder/document', 'frontend/tests/fixtures/i5-sr905-road-release.json'],
    { maxBuffer: 32 * 1024 * 1024 });
  execFileSync('tar', ['-xf', '-', '-C', dir], { input: archive });
  const generator = join(dir, 'frontend/scripts/i5-sr905-relocated-west-tie.mjs');
  const fixture = JSON.parse(execFileSync(process.execPath, [generator, world]));
  assert.equal(fixture.worldId, 'binational_practice');
  assert.equal(fixture.revision, world);
  assert.equal(fixture.receiverId, 'bi-sr905-west-0');
  assert.deepEqual(fixture.sourceAdjacency, [3602, 4290]);
  assert.equal(fixture.collisionSha256, 'afc3e18097244f75dbf90321e779c2a8224b108245af4cbc4e6aa9a1af5bf8a9');
  assert.equal(fixture.navigationSha256, '361d9424ddedd0cefd751174e4da857a7dc44049a6857aa694e585ee6a32c99f');

  const [left, right, nextLeft] = fixture.surface[0];
  const along = [nextLeft[0] - left[0], nextLeft[2] - left[2]];
  const across = [right[0] - left[0], right[2] - left[2]];
  const width = Math.hypot(...across);
  assert.ok(Math.abs(Math.hypot(...along) - 1) < 1e-9 && Math.abs(width - 3.5) < 1e-9);
  assert.ok(Math.abs(along[0] * across[0] + along[1] * across[1]) < 1e-9);
  const sides = [
    { name: 'left', origin: left, sign: 1, first: 20, lastRaised: 73, peak: 0.577132 },
    { name: 'right', origin: right, sign: -1, first: 87, lastRaised: 0, peak: 0.181434 },
  ];
  for (const { name, origin, sign, first, lastRaised, peak } of sides) {
    const inward = across.map(component => sign * component / width);
    const samples = section(fixture.surface, fixture.retainedWest, origin, along, inward);
    for (const [i, difference] of samples.entries()) {
      const station = i + 1; // Decimetres from the freeway end.
      assert.equal(difference !== null, station >= first, name + ' coverage at dm ' + station);
      if (difference === null) continue;
      assert.equal(Math.abs(difference) > 0.25, station <= lastRaised, name + ' step at dm ' + station);
      assert.ok(difference >= 0, name + ' retained west pavement should be higher');
    }
    const supported = samples.filter(Number.isFinite);
    const maximum = Math.max(...supported);
    assert.ok(Math.abs(maximum - peak) < 1e-6);
    t.diagnostic(JSON.stringify({ side: name, stations: samples.length, paired: supported.length,
      aboveQuarterMetre: supported.filter(y => y > 0.25).length, maximumRiseM: maximum }));
  }
});
