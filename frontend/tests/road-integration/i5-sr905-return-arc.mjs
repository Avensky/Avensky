import assert from 'node:assert/strict';
import test from 'node:test';
import {returnArc,tangentArc,topHeightError} from '../../scripts/i5-sr905-return-arc.mjs';

test('left and right quarter circles fit only within their directed lanes',()=>{
  const from = {start:{x:-20,z:0},end:{x:0,z:0}};
  for (const sign of [-1,1]) {
    const to = {start:from.end,end:{x:0,z:20*sign}};
    const result = tangentArc(from,to,5);
    assert.equal(result.turnDeg,90*sign);
    for (const p of result.points)
      assert.ok(Math.abs(Math.hypot(p.x+5,p.z-5*sign)-5)<1e-10);
    assert.throws(()=>tangentArc(from,to,25),/outside/);
  }
});

test('opposing deck profiles expose a deviation inside a chord',()=>{
  assert.equal(topHeightError([{startOffsetM:0,endOffsetM:-2},{startOffsetM:-2,endOffsetM:0}]),1);
  assert.equal(topHeightError([]),null);
});

test('shared-world 4291 to 3608 arc joins both source lanes on supported pavement',()=>{
  const r = returnArc('dffbd35fe394638361ffb160074cf1df092068d4');
  assert.equal(r.mapId,'binational_practice');
  assert.equal(r.collisionSha256,'530d0b6f643b06b8f1d824f0b3f33f93ef09eba479cf7033fc6a3d7367fee80b');
  assert.equal(r.navigationSha256,'c46090fc275ec9b029fcc94e5359216a79a80167b10f7c831380b2346ab6002e');
  assert.deepEqual(r.sourceAdjacency,[4291,3608]);
  assert.ok(Math.abs(r.beforeSocketM-15.657242)<1e-6);
  assert.ok(Math.abs(r.toStation-7.238525)<1e-6);
  assert.equal(r.uncoveredM,0);
  assert.ok(r.maxTopHeightErrorM<1e-6);
  assert.ok(Math.max(Math.abs(r.entryHeightDeltaM),Math.abs(r.exitHeightDeltaM))<1e-6);
});
