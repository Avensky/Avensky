import assert from 'node:assert/strict';
import test from 'node:test';
import {sharedLanding} from './i5-sr905-shared-landing.mjs';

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
