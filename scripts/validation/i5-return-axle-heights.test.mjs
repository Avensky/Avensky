import test from 'node:test';
import assert from 'node:assert/strict';
import {pavementHeight,axleProfile} from './i5-return-axle-heights.mjs';

const vertices = [[-4,-4],[4,-4],[4,4],[-4,4]].map(([x,z]) => [x, 2+x*.04+z*.08, z]);
const plane = [[0,1,2],[0,2,3]].map(face => face.map(i=>vertices[i]));
const near = (a,b) => assert.ok(Math.abs(a-b)<1e-6, a+' vs '+b);

test('shared edges and reversed faces give one elevation and levels stay distinct', () => {
  for (const faces of [plane,plane.map(face=>face.toReversed())]) {
    near(pavementHeight(faces,1,1),2.12);
    assert.equal(pavementHeight(faces,6,6),null);
  }
  const upper = plane[0].map(([x,y,z]) => [x,y+3,z]);
  assert.throws(()=>pavementHeight([...plane,upper],1,0), /multiple pavement levels/);
});

test('unequal axle tracks and heading resolve signed crossfall and longitudinal grade', () => {
  const pose = {position:[0,2,0], yaw:0, rowIndex:5};
  const straight = axleProfile(plane,pose);
  near(straight.frontCrossfallPct,4);
  near(straight.rearCrossfallPct,4);
  near(straight.axleGradePct,8);
  const turned = axleProfile(plane,{...pose,yaw:Math.PI/2});
  near(turned.frontCrossfallPct,-8);
  near(turned.axleGradePct,4);
  assert.throws(()=>axleProfile(plane,{...pose,position:[4,2,0]}),/row 5 wheel FR/);
});
