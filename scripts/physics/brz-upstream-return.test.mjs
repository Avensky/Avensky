import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {measureReturn} from './brz-upstream-return.mjs';

test('rejects an unpinned parent before loading the stock vehicle fixture',async()=>{
  await assert.rejects(measureReturn({},{}),assert.AssertionError);
});

const {BRZ_PARENT,BRZ_EXTENSION,BRZ_SOURCE} = process.env;
test('matched stock BRZ poses at the SR-905 return and downstream strip',{
  skip:BRZ_PARENT || BRZ_EXTENSION || BRZ_SOURCE ? false : 'requires pinned road and vehicle inputs',
},async()=>{
  const read = path => JSON.parse(readFileSync(path,'utf8'));
  const {results,downstream} = await measureReturn(read(BRZ_PARENT),read(BRZ_EXTENSION),BRZ_SOURCE);
  assert.equal(results.installed.poses,42);
  assert.equal(results.installed.supportedPoses,42);
  assert.equal(results.installed.posesBeyondDroop,0);
  assert.equal(results.parent.supportedPoses,0);
  const fitted = results.extended;
  assert.equal(fitted.supportedPoses,42);
  assert.equal(fitted.posesBeyondDroop,42);
  assert.equal(fitted.minimumDroopMargin.wheel,'rearMinusX');
  assert.ok(Math.abs(fitted.minimumDroopMargin.marginM+0.071628)<0.00001);
  assert.ok(Math.abs(fitted.minimumChassis.clearanceM-0.411086)<0.00001);
  assert.equal(downstream.installed.supportedPoses,29);
  assert.equal(downstream.installed.posesBeyondDroop,9);
  const strip = downstream.isolatedStrip;
  assert.equal(strip.poses,105);
  assert.equal(strip.supportedPoses,0);
  assert.equal(strip.minimumDroopMargin,null);
  for (const owners of Object.values(strip.owners)) assert.deepEqual(owners,{missing:105});
});
