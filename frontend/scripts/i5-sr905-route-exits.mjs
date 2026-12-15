// Measure the candidate editor/GPS route builder in its own clean source tree.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {exitChord, headingChangeDeg, sharedLanding} from './i5-sr905-shared-landing.mjs';

export async function routeExits(revision, worktree) {
  const cwd = resolve(worktree);
  const git = (...args) => execFileSync('git', args, {cwd, encoding:'utf8', maxBuffer:64*1024*1024});
  assert.equal(git('rev-parse','HEAD').trim(), revision, 'route builder revision mismatch');
  assert.equal(git('status','--porcelain').trim(), '', 'use a clean candidate worktree');
  const landing = sharedLanding(revision);
  const asset = path => JSON.parse(git('show', revision+':avenlab-server/src/assets/'+path));
  const {objects} = asset('blocks/binational_practice_colliders.json').authored_layout;
  const nav = asset('navigation/binational_practice.json');
  const moduleUrl = name => pathToFileURL(resolve(cwd,'frontend/src/navigation/lanes',name)).href;
  const {buildDrivingMap} = await import(moduleUrl('drivingLanes.ts'));
  const {routePoints} = await import(moduleUrl('laneRoute.ts'));
  const map = buildDrivingMap(objects);
  const supports = landing.supports.map(({id}) => objects.find(o => o.id === id));
  const exits = [];
  for (const {laneIndex, outgoing} of landing.routes) {
    const lane = map.lanes[laneIndex];
    assert.deepEqual(lane, nav.lanes[laneIndex]);
    for (const to of outgoing) {
      const receiver = map.lanes[to];
      assert.deepEqual(receiver, nav.lanes[to]);
      const route = routePoints(map, [laneIndex,to], lane.start, receiver.end);
      // Deck projection may adjust Y at the socket. Preserve that actual Y.
      const matches = anchor => route.flatMap((p,i) =>
        Math.hypot(p.x-anchor.x,p.z-anchor.z) < 1e-8 ? [i] : []);
      const starts = matches(lane.end), ends = matches(receiver.start);
      assert.ok(starts.length === 1 && ends.length === 1 && starts[0] < ends[0],
        'route builder changed the socket on '+laneIndex+' to '+to);
      const points = route.slice(starts[0],ends[0]+1);
      const segments = points.slice(1).map((end,i) => exitChord(points[i],end,supports));
      const headings = [lane, ...segments, receiver];
      const bendsDeg = headings.slice(1).map((segment,i) => headingChangeDeg(headings[i],segment));
      const intervals = segments.flatMap(segment => segment.intervals);
      const offsets = intervals.flatMap(i => i.profiles.flatMap(p => [Math.abs(p.startOffsetM),Math.abs(p.endOffsetM)]));
      exits.push({from:laneIndex, to, junction:lane.to, points, bendsDeg,
        lengthM:segments.reduce((sum,s) => sum+s.lengthM,0),
        uncoveredM:segments.reduce((sum,s) => sum+s.uncoveredM,0),
        maxAbsPavementOffsetM:offsets.length ? Math.max(...offsets) : null});
    }
  }
  return {fixtureId:'south-bay-i5-sr905-directed-exits-v1', revision, worldId:landing.worldId,
    navigationSha256:landing.navigationSha256, collisionSha256:landing.collisionSha256,
    supports:landing.supports, exits, evidence:'offline two-lane GPS polylines on authored pavement'};
}

if (import.meta.main) console.log(JSON.stringify(await routeExits(process.argv[2],process.argv[3]),null,2));
