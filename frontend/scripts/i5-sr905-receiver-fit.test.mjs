import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import test from 'node:test';
import {receiverFit} from './i5-sr905-receiver-fit.mjs';

const revision = 'f786ff72879b2acc134aae3755ae703cfd0e4f34';
const candidate = receiverFit(revision);
const source = JSON.parse(execFileSync('git',['show',revision+':avenlab-server/src/assets/blocks/binational_practice_colliders.json'],{maxBuffer:32*1024*1024}));
const points = o => o.terrain.points.map(p => p.map((v,i)=>v*o.size[i]+o.position[i]));

test('the joined receivers cover the original ramp and share both edge heights', () => {
  const {before,after} = candidate;
  assert.ok(before.westEast.overlapM2 > 13 && before.westEast.maxHeightDifferenceM > .079);
  assert.equal(after.westEast.overlapM2,0);
  assert.ok(candidate.seamEndpointErrorM < 1e-8);
  assert.ok(after.outsideReceiversM2 < 1e-8);
  assert.ok(after.rampEast.overlapM2 > .23);
  assert.ok(before.rampWest.maxHeightDifferenceM > .128 && before.rampEast.maxHeightDifferenceM > .043);
  assert.ok(after.rampWest.maxHeightDifferenceM > .015 && after.rampWest.maxHeightDifferenceM < .016);
  assert.ok(after.rampEast.maxHeightDifferenceM < .0011);
});

test('fixture round trip retains the ramp plan, downstream rows, IDs and surface properties', () => {
  const replacements = JSON.parse(JSON.stringify(candidate.replacements));
  assert.deepEqual(replacements.map(o=>o.id),['bi-i5-905-ramp-0','bi-sr905-0']);
  for (const [index,replacement] of replacements.entries()) {
    const prior = source.authored_layout.objects.find(o=>o.id===replacement.id);
    const metadata = ({position,size,terrain:{points,...terrain},...rest})=>({...rest,terrain});
    assert.deepEqual(metadata(replacement),metadata(prior));
    const before = points(prior), after = points(replacement);
    assert.equal(before.length,after.length);
    for (let i=0;i<before.length;i++) {
      if (index===1 && i<2) continue;
      const axes = index===0 ? [0,2] : [0,1,2];
      for (const axis of axes) assert.ok(Math.abs(before[i][axis]-after[i][axis]) < 1e-8);
    }
  }
});

test('navigation replacements change only fitted support heights at the receiver mouth', () => {
  assert.equal(candidate.navigationReplacements.length,10);
  const navigation = JSON.parse(execFileSync('git',['show',revision+':avenlab-server/src/assets/navigation/binational_practice.json'],{maxBuffer:32*1024*1024}));
  for (const {laneIndex,lane} of candidate.navigationReplacements) {
    const prior = navigation.lanes[laneIndex];
    assert.deepEqual({...lane,start:{...lane.start,y:prior.start.y},end:{...lane.end,y:prior.end.y}},prior);
    assert.equal(lane.start.x,prior.start.x); assert.equal(lane.start.z,prior.start.z);
    assert.equal(lane.end.x,prior.end.x); assert.equal(lane.end.z,prior.end.z);
  }
});

test('reject a revision containing the old draft map', () => {
  assert.throws(()=>receiverFit('d9003cfc659ab5a15d43e076b547c76a5a5e51a6'), {code:'ERR_ASSERTION'});
});
