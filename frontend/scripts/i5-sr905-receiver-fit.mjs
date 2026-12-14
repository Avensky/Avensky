// Disposable candidate on the named road release. This tool only writes stdout.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { terrainIndices, terrainPatch, validateTerrain } from '../src/worldBuilder/document/terrainGrid.ts';
import { area, intersection } from './i5-sr905-support-footprint.mjs';

const release = JSON.parse(readFileSync(new URL('../tests/fixtures/i5-sr905-road-release.json', import.meta.url)));
const ids = ['bi-i5-905-ramp-0', 'bi-sr905-west-0', 'bi-sr905-0'];
const hash = bytes => createHash('sha256').update(bytes).digest('hex');

function vertices(object) {
  assert.equal(object.yaw, 0);
  assert.equal(object.terrain.columns, 2);
  assert.equal(object.terrain.surface, 'firm');
  assert.ok(object.solid && !object.parts.length);
  return object.terrain.points.map(point => point.map((v,i) => object.position[i]+v*object.size[i]));
}

function faces(object) {
  const points = vertices(object), indices = terrainIndices(object.terrain);
  const result = [];
  for (let i=0; i<indices.length; i+=3) {
    const corners = indices.slice(i,i+3).map(index => points[index]);
    result.push({corners, plan:corners.map(([x,,z]) => [x,z])});
  }
  return result;
}

function barycentric({plan:[a,b,c]}, [x,z]) {
  const det = (b[0]-a[0])*(c[1]-a[1])-(c[0]-a[0])*(b[1]-a[1]);
  assert.ok(Math.abs(det)>1e-9);
  const u = ((x-a[0])*(c[1]-a[1])-(z-a[1])*(c[0]-a[0]))/det;
  const v = ((b[0]-a[0])*(z-a[1])-(b[1]-a[1])*(x-a[0]))/det;
  return [1-u-v,u,v];
}

function height(face, point) {
  return barycentric(face,point).reduce((y,w,i) => y+w*face.corners[i][1],0);
}

// The difference between two triangle planes is affine. Its extrema on a
// clipped convex polygon occur at vertices, including interior diagonal cuts.
function compare(a,b) {
  let overlapM2 = 0, maxHeightDifferenceM = null;
  for (const left of faces(a)) for (const right of faces(b)) {
    const polygon = intersection(left.plan,right.plan);
    const clippedArea = area(polygon);
    if (clippedArea <= 1e-10) continue;
    overlapM2 += clippedArea;
    for (const p of polygon) {
      maxHeightDifferenceM = Math.max(maxHeightDifferenceM ?? 0,Math.abs(height(left,p)-height(right,p)));
    }
  }
  return {overlapM2,maxHeightDifferenceM};
}

function rebuild(object, points) {
  const rows = [];
  for (let i=0;i<points.length;i+=2) rows.push(points.slice(i,i+2));
  const patch = terrainPatch(object.id,object.name,rows,object.color,object.piece,object.terrain.surface);
  // Retain source precision at the shared edge when re-anchoring the box.
  const normalized = points.map(point => point.map((v,i) => (v-patch.position[i])/patch.size[i]));
  const terrain = {...object.terrain,points:normalized};
  validateTerrain(terrain);
  return {...object,position:patch.position,size:patch.size,terrain};
}

function outsideReceivers(ramp,west,east) {
  let uncovered = 0;
  const westFaces = faces(west), eastFaces = faces(east);
  for (const {plan} of faces(ramp)) {
    let remaining = area(plan);
    for (const w of westFaces) remaining -= area(intersection(plan,w.plan));
    for (const e of eastFaces) {
      const onEast = intersection(plan,e.plan);
      remaining -= area(onEast);
      for (const w of westFaces) remaining += area(intersection(onEast,w.plan));
    }
    assert.ok(remaining >= -1e-8, 'review overlapping faces within a receiver');
    uncovered += Math.max(0,remaining);
  }
  return uncovered;
}

export function receiverFit(revision) {
  assert.match(revision,/^[0-9a-f]{40}$/);
  const bytes = execFileSync('git',['show',revision+':avenlab-server/src/assets/blocks/binational_practice_colliders.json'],{maxBuffer:32*1024*1024});
  assert.equal(hash(bytes),release.collisionSha256);
  const objects = JSON.parse(bytes).authored_layout.objects;
  const [ramp,west,east] = ids.map(id => {
    const matches = objects.filter(o => o.id===id);
    assert.equal(matches.length,1);
    return matches[0];
  });
  const seam = vertices(west).slice(-2);
  const eastPoints = vertices(east);
  const eastFit = rebuild(east,[...seam,...eastPoints.slice(2)]);
  const receivers = [...faces(west),...faces(eastFit)];
  const rampFit = rebuild(ramp,vertices(ramp).map(([x,,z]) => {
    const face = receivers.find(f => barycentric(f,[x,z]).every(w => w>=-1e-8));
    assert.ok(face,'ramp corner outside joined receivers');
    return [x,height(face,[x,z]),z];
  }));
  const measure = (r,e) => ({rampWest:compare(r,west),rampEast:compare(r,e),westEast:compare(west,e),
    outsideReceiversM2:outsideReceivers(r,west,e)});
  return {candidateId:'south-bay-i5-sr905-receiver-fit-v1', revision,collisionSha256:hash(bytes),
    releaseId:release.releaseId, rampAreaM2:faces(ramp).reduce((sum,f)=>sum+area(f.plan),0),
    before:measure(ramp,east), after:measure(rampFit,eastFit),
    seamEndpointErrorM:Math.max(...vertices(eastFit).slice(0,2).map((p,i)=>Math.hypot(...p.map((v,k)=>v-seam[i][k])))),
    candidateSha256:hash(JSON.stringify([rampFit,eastFit])), replacements:[rampFit,eastFit]};
}

if (import.meta.main) console.log(JSON.stringify(receiverFit(process.argv[2]),null,2));
