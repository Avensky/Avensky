// Measure the authored shared landing directly from a pinned Git world.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {resolveI5Sr905} from './i5-sr905-road-release.mjs';
import {firstPavementEntry, objectHeight, pavementIntervals, supportedChord} from './i5-sr905-receiver-fit.mjs';

// A synthetic straight chord connects the authored lane endpoints. Split it at
// every support-triangle boundary so a gap or a second deck stays visible.
export function exitChord(start, end, supports) {
  const lengthM = Math.hypot(end.x-start.x, end.z-start.z);
  assert.ok([start,end].every(p => [p.x,p.y,p.z].every(Number.isFinite)), 'missing exit XYZ');
  const spans = supports.flatMap(object => pavementIntervals(object, {start,end})
    .map(span => ({...span, id:object.id})));
  const breaks = [...new Set([0, 1, ...spans.flatMap(({lo,hi}) => [lo,hi])])].sort((a,b) => a-b);
  const intervals = [];
  let uncoveredM = 0;
  for (let i=1; i<breaks.length; i++) {
    const lo = breaks[i-1], hi = breaks[i];
    if (hi-lo <= 1e-10) continue; // coincident face edges within clipping precision
    const faces = spans.filter(span => span.lo <= lo && span.hi >= hi);
    const profiles = faces.map(span => {
      const offset = t => {
        const y = span.startY + (t-span.lo)/(span.hi-span.lo)*(span.endY-span.startY);
        return y - (start.y + t*(end.y-start.y));
      };
      return {supportId:span.id, startOffsetM:offset(lo), endOffsetM:offset(hi)};
    });
    if (!profiles.length) uncoveredM += (hi-lo)*lengthM;
    intervals.push({startM:lo*lengthM, endM:hi*lengthM, profiles});
  }
  return {start,end,lengthM,uncoveredM,intervals};
}

export function headingChangeDeg(a, b) {
  const ax = a.end.x-a.start.x, az = a.end.z-a.start.z;
  const bx = b.end.x-b.start.x, bz = b.end.z-b.start.z;
  if (Math.hypot(ax,az) === 0 || Math.hypot(bx,bz) === 0) return null;
  return Math.atan2(Math.abs(ax*bz-az*bx), ax*bx+az*bz)*180/Math.PI;
}

export function sharedLanding(revision) {
  assert.match(revision, /^[0-9a-f]{40}$/);
  const read = path => execFileSync('git', ['show', revision + ':avenlab-server/src/assets/' + path],
    {maxBuffer:64 * 1024 * 1024});
  const hash = bytes => createHash('sha256').update(bytes).digest('hex');
  const collision = read('blocks/binational_practice_colliders.json');
  const navigation = read('navigation/binational_practice.json');
  const map = JSON.parse(collision), nav = JSON.parse(navigation);
  assert.equal(map.map_id, nav.map_id);
  const control = resolveI5Sr905(nav, map.authored_layout);
  const objects = new Map(map.authored_layout.objects.map(o => [o.id, o]));
  const supports = control.supports.map(({id}) => objects.get(id));
  const routes = control.movements.map(({connectionId, laneIndex, id}) => {
    const lane = nav.lanes[laneIndex];
    const incoming = nav.lanes.flatMap((source, i) => source.next.includes(laneIndex) ? [i] : []);
    const stations = supportedChord(objects.get(lane.road), lane);
    const length = Math.hypot(lane.end.x-lane.start.x, lane.end.z-lane.start.z);
    // Both profiles are affine between consecutive pavement-triangle crossings.
    const errors = stations.map(p => {
      const t = Math.hypot(p.x-lane.start.x, p.z-lane.start.z) / length;
      return Math.abs(p.y-(lane.start.y+t*(lane.end.y-lane.start.y)));
    });
    const exitChords = lane.next.map(to => {
      const next = nav.lanes[to];
      assert.ok(next.mode === 'road' && lane.to === next.from, 'disconnected successor ' + to);
      const chord = exitChord(lane.end, next.start, supports);
      return {to, junction:lane.to, receivingRoad:next.road, ...chord,
        rampToChordDeg:headingChangeDeg(lane,chord), chordToReceiverDeg:headingChangeDeg(chord,next),
        rampToReceiverDeg:headingChangeDeg(lane,next)};
    });
    return {connectionId, movementId:id, laneIndex, incoming, outgoing:lane.next, exitChords,
      supportId:lane.road, maxCenterlineHeightErrorM:Math.max(...errors)};
  });
  const freeway = objects.get('bi-i5-0-1'), west = objects.get('bi-sr905-west-0');
  const entries = routes[0].incoming.filter(i => nav.lanes[i].road === freeway.id).map(i => {
    const lane = nav.lanes[i];
    const entry = firstPavementEntry(west, lane);
    const exit = firstPavementEntry(west, {start:lane.end, end:lane.start});
    assert.ok(entry && exit, 'missing west receiver crossing on incoming lane ' + i);
    const [start,end] = [entry,exit].map(({plan:[x,z]}) => ({x,z}));
    const stations = [freeway,west].flatMap(o => supportedChord(o, {start,end}));
    // The difference of the two height profiles is linear between breaks on either ribbon.
    const maxOverlapStepM = Math.max(...stations.map(({x,z}) =>
      Math.abs(objectHeight(freeway,[x,z])-objectHeight(west,[x,z]))));
    const freewayY = objectHeight(freeway, entry.plan);
    return {laneIndex:i, plan:entry.plan, endPlan:exit.plan, freewayY,
      westY:entry.surfaceY, stepM:entry.surfaceY-freewayY, maxOverlapStepM};
  });
  assert.ok(entries.length, 'missing freeway approaches');
  return {fixtureId:'south-bay-i5-sr905-shared-landing-v1', revision, worldId:map.map_id,
    collisionSha256:hash(collision), navigationSha256:hash(navigation),
    supports:control.supports.map(({id,recordSha256}) => ({id,recordSha256})),
    routes, entries, evidence:'offline authored geometry'};
}

if (import.meta.main) console.log(JSON.stringify(sharedLanding(process.argv[2]), null, 2));
