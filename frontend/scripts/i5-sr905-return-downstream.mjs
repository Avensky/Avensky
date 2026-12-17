// Source-only space for a longer landing on the same directed I-5 lane.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {faces, supportSampler} from './i5-sr905-receiver-fit.mjs';
import {returnRampTie} from './i5-sr905-return-ramp-tie.mjs';
import {laneRectangle} from './i5-sr905-return-refit.mjs';
import {receiverLaneSpacing} from './i5-sr905-return-surface.mjs';
import {area, intersectionArea} from './i5-sr905-support-footprint.mjs';

export function downstreamLanding() {
  const fit = returnRampTie(-1);
  const read = (path, sha) => {
    const bytes = execFileSync('git', ['show', fit.worldRevision +
      ':avenlab-server/src/assets/' + path], {maxBuffer: 64e6});
    assert.equal(createHash('sha256').update(bytes).digest('hex'), sha);
    return JSON.parse(bytes);
  };
  const {lanes} = read('navigation/binational_practice.json', fit.navigationSha256);
  const [from,to] = fit.sourceAdjacency;
  const lane = lanes[to], neighbor = lanes[to - 1];
  assert.ok(lanes[from].next.includes(to) && lanes[from].to === lane.from);
  const {objects} = read('blocks/binational_practice_colliders.json', fit.collisionSha256).authored_layout;
  const receiver = objects[193];
  assert.equal(receiver.id, lane.road);
  const receiverY = supportSampler(receiver);
  const dx = lane.end.x - lane.start.x, dz = lane.end.z - lane.start.z;
  const laneLength = Math.hypot(dx,dz);
  const along = p => ((p[0]-lane.start.x)*dx + (p[1]-lane.start.z)*dz) / laneLength;

  // Round the measured missing run up to the next whole game metre, then
  // account for the receiver's own descent at the proposed downstream seam.
  const witness = fit.outerEdgeWitness;
  const extensionM = Math.ceil(witness.shortfallM);
  const [outer,inner] = fit.triangles[83].slice(1).map(([x,,z]) => [x,z]);
  assert.deepEqual(outer, [witness.exit[0], witness.exit[2]]);
  const advance = ([x,z]) => [x + extensionM*dx/laneLength, z + extensionM*dz/laneLength];
  const farOuter = advance(outer), farInner = advance(inner);
  for (const p of [inner, outer, farInner, farOuter]) assert.ok(along(p) >= 0 && along(p) <= laneLength);

  const strip = [[inner,outer,farInner], [outer,farInner,farOuter]];
  const coverage = tiles => strip.reduce((sum, face) => sum +
    tiles.reduce((covered, tile) => covered + intersectionArea(face, tile), 0), 0);
  const halfWidth = receiverLaneSpacing(neighbor, lane)/2;
  const receiverFaces = faces(receiver).map(f => f.plan);
  const farOuterY = receiverY(farOuter), farInnerY = receiverY(farInner);
  assert.ok(Number.isFinite(farOuterY) && Number.isFinite(farInnerY));
  return {fixtureId: 'south-bay-i5-return-downstream-landing-v1', worldRevision: fit.worldRevision,
    worldId: fit.worldId, sourceAdjacency: fit.sourceAdjacency, collisionSha256: fit.collisionSha256,
    navigationSha256: fit.navigationSha256, parentMesh: fit.triangleFloat64LeSha256,
    owner: receiver.id, sourceIndex: 193, extensionM, farOuter, farInner, farOuterY, farInnerY,
    areaM2: strip.reduce((sum, face) => sum + area(face), 0), receiverAreaM2: coverage(receiverFaces),
    laneAreaM2: coverage(laneRectangle(lane, halfWidth)),
    neighborAreaM2: coverage(laneRectangle(neighbor, halfWidth)),
    descentMarginM: farOuterY + (witness.runM + extensionM)*fit.gradeLimitPct/100 - witness.sourceY,
    status: 'inactive-plan-footprint-only'};
}

if (import.meta.main) console.log(JSON.stringify(downstreamLanding(), null, 2));
