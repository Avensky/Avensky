import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import test from 'node:test';
import { receiverFit } from './i5-sr905-receiver-fit.mjs';

const revision = 'f786ff72879b2acc134aae3755ae703cfd0e4f34';
const candidateDigest = '09c56630774320a0aaeaee809fdc0ecb1e0ecf05619e0a7b4fc32d20e071c7aa';

function worldRows(object) {
  assert.equal(object.yaw, 0);
  assert.equal(object.terrain.columns, 2);
  const points = object.terrain.points.map(point =>
    point.map((value, axis) => object.position[axis] + value * object.size[axis]));
  const rows = [];
  for (let i = 0; i < points.length; i += 2) rows.push(points.slice(i, i + 2));
  return rows;
}

function station([left, right], fraction) {
  return left.map((value, axis) => value + fraction * (right[axis] - value));
}

function grade(from, to) {
  const run = Math.hypot(to[0] - from[0], to[2] - from[2]);
  assert.ok(run > 0, 'coincident plan stations');
  return 100 * (to[1] - from[1]) / run;
}

test('measure approach and departure grades across the joined SR-905 mouth', t => {
  const fit = receiverFit(revision);
  assert.equal(fit.candidateSha256, candidateDigest);
  const source = JSON.parse(execFileSync('git', ['show',
    revision + ':avenlab-server/src/assets/blocks/binational_practice_colliders.json'],
    {maxBuffer: 32 * 1024 * 1024})).authored_layout.objects;
  const east = source.find(o => o.id === 'bi-sr905-0');
  const fitted = fit.replacements.find(o => o.id === east.id);
  const [approach, westEnd] = worldRows(source.find(o => o.id === 'bi-sr905-west-0')).slice(-2);
  const [oldStart, oldNext] = worldRows(east);
  const [eastStart, departure] = worldRows(fitted);
  const profiles = [0, 0.5, 1].map(fraction => {
    const at = row => station(row, fraction);
    const gap = (a,b) => Math.hypot(...at(a).map((value,i) => value - at(b)[i]));
    assert.ok(gap(westEnd, eastStart) < 1e-8);
    assert.ok(gap(oldNext, departure) < 1e-8);
    return {fraction, oldGapM:gap(westEnd,oldStart), approachPct:grade(at(approach), at(westEnd)),
      oldDeparturePct:grade(at(oldStart), at(oldNext)), departurePct:grade(at(eastStart), at(departure))};
  });
  t.diagnostic(JSON.stringify({revision,candidateDigest,profiles}));
  // Both outer edges climbed before the fit. Pin the measured ranges separately
  // so a flattened, reversed or steepened edge cannot pass on center grade alone.
  for (const p of profiles) {
    assert.ok(p.approachPct > 2 && p.approachPct < 3);
    assert.ok(p.departurePct > 3 && p.departurePct < 4);
  }
  for (const p of [profiles[0], profiles[2]]) assert.ok(p.oldGapM > 2 && p.oldGapM < 2.5);
  assert.ok(profiles[0].departurePct - profiles[0].oldDeparturePct > .20);
  assert.ok(profiles[2].oldDeparturePct - profiles[2].departurePct > .16);
  assert.ok(Math.abs(profiles[1].departurePct - profiles[1].oldDeparturePct) < .001);
});
