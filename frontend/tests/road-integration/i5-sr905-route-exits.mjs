// Run with Node 24 and the path of a clean #638 candidate worktree.
import assert from 'node:assert/strict';
import test from 'node:test';
import {routeExits} from '../../scripts/i5-sr905-route-exits.mjs';

test('shared candidate has ten supported GPS exits and one bend exceeding a right angle', async () => {
  const revision = '426743255bf5d92aee11a289e466a6f7de2d6c39';
  const {exits, locatorCases, collisionSha256, navigationSha256} = await routeExits(revision,process.argv[2]);
  assert.equal(collisionSha256,'c43e89455b69690a299e218f76616e6a66553babd6a2bb89e1ccb5ff9052814c');
  assert.equal(navigationSha256,'b618a42c1f3d8bfde092cbb523826377ad1aa0f0de4410962f7c87b801bd1530');
  assert.deepEqual(exits.map(e => [e.from,e.to]), [
    [4290,4156],[4290,4157],[4290,4158],[4290,4159],
    [4291,3603],[4291,3604],[4291,3605],[4291,3606],[4291,3607],[4291,3608],
  ]);
  assert.equal(exits.reduce((sum,e) => sum+e.points.length-1,0),80);
  assert.ok(exits.every(e => e.uncoveredM === 0 && Number.isFinite(e.maxAbsPavementOffsetM)
    && e.maxAbsPavementOffsetM < 1e-6));
  const sharp = exits.flatMap(e => e.bendsDeg.flatMap((degrees,i) =>
    degrees > 90 ? [{from:e.from,to:e.to,i,degrees}] : []));
  assert.equal(sharp.length,1);
  assert.deepEqual([sharp[0].from,sharp[0].to,sharp[0].i],[4291,3608,1]);
  assert.ok(Math.abs(sharp[0].degrees-91.170620) < 1e-6);
  assert.equal(locatorCases.length,9);
  for (const fraction of [0.5,0.8,0.95]) {
    const cases = locatorCases.filter(row => row.fraction === fraction);
    assert.ok(cases.every(row => row.startLane === 4291 && row.goalLane === row.target));
    assert.deepEqual(cases.map(row => row.path), [[4291,3608],[4291,3606],[4291,3607,3613]]);
    assert.deepEqual(cases.map(row => row.containsBend), [true,false,false]);
  }
});
