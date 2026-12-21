import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {pavementHeight} from './i5-return-axle-heights.mjs';
import {faceMetrics, worldRevision} from './i5-return-refit-review.mjs';

const road = 'de0e5485683274493e727f929d54142d8ab2e562';
const git = (...args) => execFileSync('git', args, {maxBuffer: 64 * 1024 * 1024});
const sha = bytes => createHash('sha256').update(bytes).digest('hex');

test('grade-compliant 4291 → 3608 return still intersects the source ramp inside its footprint', t => {
  const dir = mkdtempSync(join(tmpdir(), 'return-tie-'));
  t.after(() => rmSync(dir, {recursive: true, force: true}));
  const archive = git('archive', road, '--', 'frontend/scripts', 'frontend/src/worldBuilder/document',
    'frontend/tests/fixtures/i5-sr905-road-release.json');
  execFileSync('tar', ['xf', '-', '-C', dir], {input: archive});
  const fit = JSON.parse(execFileSync(process.execPath, [join(dir, 'frontend/scripts/i5-sr905-return-ramp-tie.mjs')],
    {env: {...process.env, OPENBLAS_NUM_THREADS: '1'}}));
  assert.equal(fit.worldRevision, worldRevision);
  assert.equal(fit.worldId, 'binational_practice');
  assert.deepEqual(fit.sourceAdjacency, [4291, 3608]);
  const nav = git('show', worldRevision + ':avenlab-server/src/assets/navigation/binational_practice.json');
  assert.equal(sha(nav), '361d9424ddedd0cefd751174e4da857a7dc44049a6857aa694e585ee6a32c99f');
  const {lanes} = JSON.parse(nav);
  assert.equal(lanes[4291].road, 'bi-i5-905-ramp-0');
  assert.ok(lanes[4291].next.includes(3608));
  assert.equal(lanes[3608].road, 'bi-i5-1-0');
  const bytes = git('show', worldRevision + ':avenlab-server/src/assets/blocks/binational_practice_colliders.json');
  assert.equal(sha(bytes), 'afc3e18097244f75dbf90321e779c2a8224b108245af4cbc4e6aa9a1af5bf8a9');
  const ramp = JSON.parse(bytes).authored_layout.objects[214];
  assert.equal(ramp.id, 'bi-i5-905-ramp-0');
  assert.equal(ramp.yaw, 0);
  assert.ok(ramp.solid && ramp.terrain.surface === 'firm' && ramp.terrain.columns === 2);
  const points = ramp.terrain.points.map(p => p.map((v,i) => ramp.position[i] + v * ramp.size[i]));
  assert.equal(points.length, 4);
  const [a,b,c,d] = points;
  const source = [[a,c,b],[b,c,d]];
  assert.equal(fit.triangles.length, 101);
  const binary = Buffer.alloc(101 * 9 * 8);
  fit.triangles.flat(2).forEach((v,i) => binary.writeDoubleLE(v,i*8));
  assert.equal(sha(binary), '74555713c935b4a71e4df5d59606107e9504f8121a6bf65fcd9fa0226cfb35dd');

  let witness;
  for (const [face, triangle] of fit.triangles.entries()) {
    const {upward, gradePct} = faceMetrics(triangle);
    assert.ok(upward && gradePct <= 3, 'winding and grade on face ' + face);
    // Positive barycentric weights sample strictly inside the candidate face.
    // The largest observed separation is a lower bound on peak protrusion.
    const [p,q,r] = triangle;
    for (let i=1; i<32; i++) for (let j=1; i+j<32; j++) {
      const [x,y,z] = p.map((v,k) => v + (q[k]-v)*i/32 + (r[k]-v)*j/32);
      const sourceY = pavementHeight(source,x,z);
      if (sourceY !== null && (!witness || sourceY-y > witness.deltaM))
        witness = {face,x,z,candidateY:y,sourceY,deltaM:sourceY-y};
    }
  }
  assert.ok(witness?.deltaM > 0.10, 'expected an interior overlap exceeding 10 cm');
  t.diagnostic(JSON.stringify(witness));
});
