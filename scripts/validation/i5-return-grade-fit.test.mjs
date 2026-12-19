import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { faceMetrics, worldRevision } from './i5-return-refit-review.mjs';

const controlRoad = '3c5015a03edbd1896b79751b9a1f26f2b5734f63';
const controlGeometry = '6a04336ef9ebfe37db984864d5e7ffb8f13d4cd55ace6a02d3b5cfd4ec6c7d74';
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const git = (...args) => execFileSync('git', args, {maxBuffer: 64 * 1024 * 1024});

function checkGradeFit(t, road, geometry, upward) {
  const dir = mkdtempSync(join(tmpdir(), 'i5-grade-fit-'));
  t.after(() => rmSync(dir, {recursive: true, force: true}));
  const archive = git('archive', road, '--', 'frontend/scripts', 'frontend/src/worldBuilder/document',
    'frontend/tests/fixtures/i5-sr905-road-release.json');
  execFileSync('tar', ['-xf', '-', '-C', dir], {input: archive});
  const fixture = JSON.parse(execFileSync(process.execPath,
    [join(dir, 'frontend/scripts/i5-sr905-return-refit.mjs'), '--grade-fit']));
  assert.equal(fixture.fixtureId, 'south-bay-i5-return-3d-grade-fit-v1');
  assert.equal(fixture.worldRevision, worldRevision);
  assert.equal(fixture.worldId, 'binational_practice');
  assert.deepEqual(fixture.sourceAdjacency, [4291, 3608]);
  const asset = path => git('show', worldRevision + ':avenlab-server/src/assets/' + path);
  const nav = asset('navigation/binational_practice.json');
  assert.equal(sha(nav), fixture.navigationSha256);
  assert.equal(sha(asset('blocks/binational_practice_colliders.json')), fixture.collisionSha256);
  const {lanes} = JSON.parse(nav);
  assert.equal(lanes[4291].road, 'bi-i5-905-ramp-0');
  assert.equal(lanes[3608].road, 'bi-i5-1-0');
  assert.ok(lanes[4291].next.includes(3608));
  assert.equal(sha(JSON.stringify(fixture.triangles)), geometry);
  if (upward) {
    const reversed = fixture.triangles.map(([a, b, c]) => [a, c, b]);
    assert.equal(sha(JSON.stringify(reversed)), controlGeometry, 'winding-only repair');
  }
  assert.equal(fixture.gradeLimitPct, 3);
  assert.equal(fixture.triangles.length, 101);
  assert.equal(fixture.wingTriangleCount, 17);

  const faces = fixture.triangles.map((triangle, index) => ({index, ...faceMetrics(triangle)}));
  for (const [name, region, excess, worstIndex, peak] of [
    ['strip', faces.slice(0, 84), 44, 1, 3.7581437139147353],
    ['wing', faces.slice(84), 9, 85, 3.9767966427276717],
  ]) {
    assert.equal(region.filter(face => face.upward === upward).length, region.length, name + ' winding');
    assert.equal(region.filter(face => face.gradePct > 3).length, excess, name + ' grade count');
    const worst = region.reduce((a, b) => a.gradePct >= b.gradePct ? a : b);
    // Some coplanar faces tie within floating-point precision.
    assert.ok(Math.abs(faces[worstIndex].gradePct - worst.gradePct) < 1e-10);
    assert.ok(Math.abs(worst.gradePct - peak) < 1e-10);
    t.diagnostic(name + ': ' + region.length + (upward ? ' upward faces, ' : ' downward faces, ') + excess +
      ' over 3%, peak ' + worst.gradePct.toFixed(6) + '%');
  }
}

test('4291 to 3608 grade-fit candidate retains downward faces and exceeds its whole-face limit', t => {
  checkGradeFit(t, controlRoad, controlGeometry, false);
});

test('4291 to 3608 winding repair preserves all vertices and still exceeds the whole-face limit', t => {
  checkGradeFit(t, '22e3f03fc6e2d98d200fe2af766d706cdb054a33',
    '4340827a751004655f47cbb0dfa91b5655cceb11ae99e4b6ef086597f7a682b1', true);
});
