import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { faceSlope } from './i5-return-directional-grade.mjs';
import { pavementHeight } from './i5-return-axle-heights.mjs';

const world = 'e5538aceb9724de52be45b7444d93a65ec425bff';
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const asset = path => execFileSync('git', ['show', world + ':avenlab-server/src/assets/' + path],
  { maxBuffer: 64 * 1024 * 1024 });
const taper = JSON.parse(readFileSync(process.argv[2]));
assert.equal(taper.worldRevision, world);
assert.equal(taper.worldId, 'binational_practice');
assert.deepEqual(taper.sourceAdjacency, [4291, 3608]);
assert.equal(digest(JSON.stringify(taper.triangles)), '0a253bd7abd0edbcaf4975922f34c68d3b107595a639b229a149948613f281e1');
const collision = asset('blocks/binational_practice_colliders.json');
const navigation = asset('navigation/binational_practice.json');
assert.equal(digest(collision), taper.collisionSha256);
assert.equal(digest(navigation), taper.navigationSha256);
const receiverId = JSON.parse(navigation).lanes[3608].road;
assert.equal(receiverId, 'bi-i5-1-0');
const receiver = JSON.parse(collision).authored_layout.objects.find(o => o.id === receiverId);
assert.equal(receiver.solid, true);
assert.equal(receiver.yaw, 0);
assert.equal(receiver.terrain.columns, 2);
assert.equal(receiver.terrain.surface, 'firm');
const points = receiver.terrain.points.map(p => p.map((v,i) => receiver.position[i] + v*receiver.size[i]));
const faces = [];
for (let i=0; i+3<points.length; i+=2) {
  const [a,b,c,d] = points.slice(i,i+4);
  faces.push([a,c,b], [b,c,d]);
}

const grades = taper.triangles.map(([a,b,c], i) =>
  (i%2 ? faceSlope(b,c,a,-1) : faceSlope(a,c,b,1)).gradePct);
assert.ok(Math.max(...grades) < 3, 'taper exceeds fixture grade envelope');
const [left,right] = taper.triangles.at(-1).slice(1);
// One convex face containing both ends covers the entire straight terminal
// edge. The elevation difference is affine, so its extrema occur at the ends.
const supportingFaces = faces.filter(face => [left,right].every(([x,,z]) =>
  pavementHeight([face],x,z) !== null));
assert.equal(supportingFaces.length, 1, 'terminal edge needs piecewise receiver evaluation');
const residuals = [left,right].map(([x,y,z]) => y-pavementHeight(supportingFaces,x,z));
assert.ok(residuals.every(d => Math.abs(d)<1e-6), 'terminal edge does not meet receiver');
console.log(JSON.stringify({world,receiverId,receiverFace:faces.indexOf(supportingFaces[0]),
  terminalWidthM:Math.hypot(right[0]-left[0],right[2]-left[2]),residualsM:residuals,
  faces:grades.length,maximumGradePct:Math.max(...grades)},null,2));
