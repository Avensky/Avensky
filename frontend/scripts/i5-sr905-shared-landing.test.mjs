import assert from 'node:assert/strict';
import test from 'node:test';
import {exitChord, sharedLanding} from './i5-sr905-shared-landing.mjs';

test('three I-5 approach centerlines meet west SR-905 across their full common intervals', () => {
  const before = sharedLanding('f786ff72879b2acc134aae3755ae703cfd0e4f34');
  const after = sharedLanding('426743255bf5d92aee11a289e466a6f7de2d6c39');
  assert.equal(after.collisionSha256, 'c43e89455b69690a299e218f76616e6a66553babd6a2bb89e1ccb5ff9052814c');
  assert.equal(after.navigationSha256, 'b618a42c1f3d8bfde092cbb523826377ad1aa0f0de4410962f7c87b801bd1530');
  for (const report of [before,after]) {
    assert.deepEqual(report.entries.map(entry => entry.laneIndex), [3600,3601,3602]);
    assert.deepEqual(report.routes.map(route => route.laneIndex), [4290,4291]);
    assert.ok(report.entries.every(({plan,endPlan}) => Math.hypot(plan[0]-endPlan[0], plan[1]-endPlan[1]) > 6));
  }
  const intervals = report => report.entries.map(({plan,endPlan}) => [plan,endPlan]);
  assert.deepEqual(intervals(after), intervals(before));
  assert.deepEqual(before.entries.map(entry => Number(entry.maxOverlapStepM.toFixed(6))),
    [0.324080,0.418384,0.512688]);
  assert.ok(after.entries.every(entry => entry.maxOverlapStepM < 1e-6));
  assert.ok(after.routes.every(route => route.maxCenterlineHeightErrorM < 1e-6));
  const links = report => report.routes.map(({connectionId,incoming,outgoing}) => [connectionId,incoming,outgoing]);
  assert.deepEqual(links(after), links(before));
});

test('ten directed ramp exits have covered centerlines on the shared draft', () => {
  const {routes} = sharedLanding('426743255bf5d92aee11a289e466a6f7de2d6c39');
  const [sr905, i5] = routes.map(route => route.exitChords);
  assert.deepEqual(sr905.map(row => row.to), [4156,4157,4158,4159]);
  assert.deepEqual(i5.map(row => row.to), [3603,3604,3605,3606,3607,3608]);
  for (const row of [...sr905, ...i5]) {
    assert.equal(row.uncoveredM, 0);
    assert.ok(Math.abs(row.intervals.reduce((sum,i) => sum+i.endM-i.startM, 0)-row.lengthM) < 1e-8);
    assert.ok(row.intervals.at(-1).profiles.some(p => p.supportId === row.receivingRoad));
    for (const {profiles} of row.intervals) {
      assert.ok(profiles.length);
      assert.ok(profiles.every(p => Math.max(Math.abs(p.startOffsetM), Math.abs(p.endOffsetM)) < 1e-6));
    }
  }
  assert.deepEqual(sr905.filter(row => row.rampToReceiverDeg > 175).map(row => row.to), [4156,4157]);
  assert.deepEqual(i5.filter(row => row.rampToChordDeg > 90).map(row => row.to), [3608]);
});

test('exit chord preserves an interior gap and simultaneous support at distinct heights', () => {
  const strip = (id,x,y) => ({id, position:[x,y,0], size:[1,1,1], yaw:0, solid:true, parts:[],
    terrain:{surface:'firm', columns:2, points:[[0,0,0],[1,0,0],[0,0,1],[1,0,1]]}});
  const start = {x:0,y:0,z:0.5}, end = {x:3,y:0,z:0.5};
  for (const [a,b] of [[start,end],[end,start]]) {
    const report = exitChord(a,b,[strip('low',0,0),strip('upper',0,5),strip('far',2,0)]);
    assert.ok(Math.abs(report.uncoveredM-1) < 1e-9);
    const gap = report.intervals.filter(row => !row.profiles.length);
    assert.deepEqual(gap,[{startM:1,endM:2,profiles:[]}]);
    const overlap = report.intervals.find(row => row.profiles.some(p => p.supportId === 'upper'));
    assert.deepEqual(overlap.profiles.map(p => [p.supportId,p.startOffsetM,p.endOffsetM]),
      [['low',0,0],['upper',5,5]]);
  }
});
