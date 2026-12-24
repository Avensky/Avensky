import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import test from 'node:test';
import {faceGradePct} from '../../scripts/i5-sr905-protected-cut-blend.mjs';
import {returnRampTie} from '../../scripts/i5-sr905-return-ramp-tie.mjs';
import {laneRectangle, returnGradeFit} from '../../scripts/i5-sr905-return-refit.mjs';
import {receiverLaneSpacing} from '../../scripts/i5-sr905-return-surface.mjs';
import {terrainOffsets} from '../../scripts/i5-sr905-return-terrain.mjs';
import {intersectionArea} from '../../scripts/i5-sr905-support-footprint.mjs';

test('quarter-lane return footprints retain the seams and bound source-ramp intrusion', () => {
  const parent = returnGradeFit();
  const read = path => JSON.parse(execFileSync('git', ['show', parent.worldRevision +
    ':avenlab-server/src/assets/' + path], {maxBuffer: 64e6}));
  const {lanes} = read('navigation/binational_practice.json');
  const neighbor = laneRectangle(lanes[3607], receiverLaneSpacing(lanes[3607], lanes[3608]) / 2);
  const {objects} = read('blocks/binational_practice_colliders.json').authored_layout;
  const supports = [objects[214], objects[193], objects[208]];
  for (const [side, name, lowerBound, peak, missingRun] of [
    [-1, 'inner', 0.096419373, 0.098058406, 3.054181],
    [1, 'outer', 0.112487407, 0.114473056, 3.688868],
  ]) {
    const fit = returnRampTie(side);
    assert.equal(fit.fixtureId, 'south-bay-i5-return-quarter-lane-' + name + '-v1');
    assert.equal(fit.status, 'inactive-blocked-ramp-intrusion');
    assert.deepEqual(fit.sourceAdjacency, [4291, 3608]);
    assert.equal(fit.triangles.length, parent.triangles.length);
    for (const [face, corner] of [[0,0], [0,1], [83,1], [83,2], [100,1]]) {
      assert.deepEqual(fit.triangles[face][corner], parent.triangles[face][corner]);
    }
    const plan = ([x,,z]) => [x,z];
    const footprints = fit.triangles.map(face => face.map(plan));
    for (const [i, face] of fit.triangles.entries()) {
      assert.ok(faceGradePct(face) <= 3);
      const [[ax,az],[bx,bz],[cx,cz]] = footprints[i];
      assert.ok((bz-az)*(cx-ax) - (bx-ax)*(cz-az) > 0, 'face lost upward winding');
      if (i < 2 || i >= 2 * (parent.wingStartRow + 1)) {
        assert.deepEqual(footprints[i], parent.triangles[i].map(plan));
      }
    }
    const neighborOverlap = footprints.reduce((sum, face) => sum +
      neighbor.reduce((area, lane) => area + intersectionArea(face, lane), 0), 0);
    assert.ok(neighborOverlap < 1e-8);
    const witness = fit.outerEdgeWitness;
    assert.ok(Math.abs(witness.shortfallM - missingRun) < 1e-6);
    assert.ok(Math.abs(witness.requiredRunM * 0.03 - (witness.sourceY - witness.exit[1])) < 1e-9);
    const offsets = terrainOffsets(fit.triangles, supports);
    const measured = id => offsets.find(row => row.id === id).highest.deltaM;
    assert.ok(Math.abs(fit.rampIntrusionLowerBoundM - lowerBound) < 1e-7);
    assert.ok(Math.abs(measured('bi-i5-905-ramp-0') - peak) < 1e-7);
    assert.ok(Math.abs(measured('bi-i5-905-ramp-0') - fit.innerPolygonOptimumM) < 1e-8);
    assert.ok(Math.abs(measured('bi-i5-1-0')) < 1e-8);
    assert.ok(Math.abs(measured('bi-sr905-west-0') - 0.285971010) < 1e-7);
  }
});
