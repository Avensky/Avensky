// Offline fit of the Hillcrest approach top face with its downstream edge fixed.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { area, intersection } from './i5-sr905-support-footprint.mjs';
import { faces, height } from './i5-sr905-receiver-fit.mjs';

export const revision = 'f786ff72879b2acc134aae3755ae703cfd0e4f34';

function source(path, digest) {
  const bytes = execFileSync('git', ['show', revision + ':avenlab-server/src/assets/' + path + '.json'], {maxBuffer:32e6});
  assert.equal(createHash('sha256').update(bytes).digest('hex'), digest);
  return JSON.parse(bytes);
}

function measure(vertices, pitch) {
  let lowest, highest;
  for (const v of vertices) {
    const residualM = v.delta + pitch * v.run;
    if (!lowest || residualM < lowest.residualM) lowest = {...v, residualM};
    if (!highest || residualM > highest.residualM) highest = {...v, residualM};
  }
  return {pitch, maxErrorM:Math.max(-lowest.residualM, highest.residualM), lowest, highest};
}

// Each vertex imposes |delta + pitch * run| <= E. Eliminating pitch between
// each pair gives the smallest E for which all pitch intervals intersect.
export function anchoredFit(vertices, minPitch, maxPitch) {
  assert.ok(vertices.length && vertices.every(v => Number.isFinite(v.delta) && Number.isFinite(v.run) && v.run >= 0));
  assert.ok(Number.isFinite(minPitch) && Number.isFinite(maxPitch) && minPitch <= maxPitch);
  let error = 0;
  for (const [i, a] of vertices.entries()) {
    if (!a.run) error = Math.max(error, Math.abs(a.delta));
    for (let j = 0; j < i; j++) {
      const b = vertices[j];
      if (a.run + b.run > 0) {
        error = Math.max(error, Math.abs(a.delta * b.run - b.delta * a.run) / (a.run + b.run));
      }
    }
  }
  const movable = vertices.filter(v => v.run > 0);
  const pitch = movable.length ? Math.max(...movable.map(v => (-error - v.delta) / v.run)) : 0;
  const unrestricted = measure(vertices, pitch);
  assert.ok(Math.abs(unrestricted.maxErrorM - error) < 1e-8);
  // The maximum of absolute affine errors is convex. Clamping a minimizer
  // to the allowed pitch interval also minimizes this constrained objective.
  return {unrestricted, constrained:measure(vertices, Math.min(maxPitch, Math.max(minPitch, pitch)))};
}

export function hillcrestInputs() {
  const layout = source('blocks/binational_practice_colliders', 'afc3e18097244f75dbf90321e779c2a8224b108245af4cbc4e6aa9a1af5bf8a9');
  const graph = source('navigation/binational_practice', '361d9424ddedd0cefd751174e4da857a7dc44049a6857aa694e585ee6a32c99f');
  const feeder = graph.lanes[3716], ramp = graph.lanes[4878];
  assert.ok(feeder.next.includes(4878) && feeder.to === ramp.from);
  const object = id => layout.authored_layout.objects.find(o => o.id === id);
  const onward = graph.lanes[4880];
  assert.ok(ramp.next.includes(4880) && ramp.to === onward.from);
  const downstream = graph.lanes[4882];
  assert.ok(onward.next.includes(4882) && onward.to === downstream.from);
  return {downstreamDeck:object(downstream.road), feeder, ramp, onward, feederRoad:object(feeder.road), deck:object(ramp.road), onwardDeck:object(onward.road)};
}

export function inclinedDeck(deck) {
  const solidParts = deck.parts.filter(part => part.solid);
  assert.equal(solidParts.length, 1);
  const [part] = solidParts;
  assert.ok(deck.solid && part.shape === 'box');
  assert.deepEqual([part.size[0], part.size[2]], [1, 1]);
  assert.deepEqual([part.position[0], part.position[2]], [0, 0]);

  const [width, objectHeight, depth] = deck.size, [x, y, z] = deck.position;
  const angle = deck.yaw * Math.PI / 180, c = Math.cos(angle), s = Math.sin(angle);
  const plan = [[-1,-1], [1,-1], [1,1], [-1,1]].map(([u,v]) =>
    [x + c*u*width/2 + s*v*depth/2, z - s*u*width/2 + c*v*depth/2]);
  const along = (px,pz) => c*(px-x) - s*(pz-z);
  const grade = objectHeight * part.rise / width;
  const centerY = y + objectHeight * (part.position[1] + part.size[1]/2);
  return {plan, along, width, grade, centerY, objectHeight, part};
}

export function hillcrestFit() {
  const {feeder, ramp, feederRoad, deck} = hillcrestInputs();
  const {plan, along, width, grade, centerY, objectHeight, part} = inclinedDeck(deck);
  assert.ok(along(ramp.end.x,ramp.end.z) > along(ramp.start.x,ramp.start.z));
  let overlapM2 = 0;
  const vertices = [];
  for (const face of faces(feederRoad)) {
    const polygon = intersection(plan, face.plan), patchArea = area(polygon);
    if (patchArea < 1e-9) continue;
    overlapM2 += patchArea;
    // Both surfaces are affine on this clipped polygon, so its vertices
    // include both signed extremes, even at an interior terrain diagonal.
    for (const [px,pz] of polygon) {
      const localX = along(px,pz);
      vertices.push({x:px, z:pz, run:Math.max(0, width/2-localX), delta:centerY + grade*localX - height(face,[px,pz])});
    }
  }

  // The authored-layout validator bounds normalized rise to ±4 and position to ±2.
  // Tilting about +width/2 also translates the center by pitch * width/2.
  const unit = objectHeight / width;
  const minPitch = Math.max(grade - 4*unit, (-2-part.position[1])*2*unit);
  const maxPitch = Math.min(grade + 4*unit, (2-part.position[1])*2*unit);
  const fit = anchoredFit(vertices, minPitch, maxPitch);
  // Any continuous surface tying each feeder point to the downstream edge
  // must attain at least this average longitudinal grade along that station.
  assert.ok(vertices.every(v => v.run > 0), 'feeder reaches fixed edge; check endpoint compatibility');
  const gradeWitness = vertices.map(v => ({...v, requiredAverageGrade:grade + v.delta/v.run}))
    .reduce((a,b) => Math.abs(a.requiredAverageGrade) >= Math.abs(b.requiredAverageGrade) ? a : b);
  return {
    id:'hillcrest-3716-4878-fixed-end-pitch-v1', revision, feeder:feeder.road, ramp:ramp.road, overlapM2,
    original:measure(vertices, 0), originalGrade:grade, gradeWitness,
    unrestricted:fit.unrestricted, constrained:fit.constrained,
    constrainedGrade:grade-fit.constrained.pitch, constrainedRise:(grade-fit.constrained.pitch)/unit,
    constrainedCenterYNormalized:part.position[1]+fit.constrained.pitch/(2*unit)
  };
}

if (import.meta.main) console.log(JSON.stringify(hillcrestFit(), null, 2));
