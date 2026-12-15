import assert from 'node:assert/strict';
import test from 'node:test';
import {protectedCutBlend} from './i5-sr905-protected-cut-blend.mjs';

const world='f786ff72879b2acc134aae3755ae703cfd0e4f34';
const near=(actual,expected,tolerance=1e-6)=>
  assert.ok(Math.abs(actual-expected)<=tolerance,`${actual} vs ${expected}`);

test('lane-protected blend matches assigned vertex heights but rejects excessive grade',()=>{
  const result=protectedCutBlend(world);
  assert.equal(result.fixtureId,'south-bay-i5-sr905-lane-protected-blend-v1');
  assert.equal(result.sourceFixture,'south-bay-i5-sr905-lane-protected-cut-v1');
  assert.deepEqual(result.sourceAdjacency,[3602,4290]);
  assert.equal(result.protectedLaneId,4155);
  near(result.protectedHalfWidthM,1.825);
  near(result.areaM2,36.987981892);
  assert.equal(result.triangleCount,4);
  near(result.protectedEdgeErrorM,0);
  near(result.freewayBoundaryErrorM,0);
  near(result.rampOverlapM2,0);
  near(result.worstGrade.gradePct,17.714528903);
  assert.equal(result.worstGrade.index,1);
  assert.equal(result.trialGradeLimitPct,10);
  assert.equal(result.gradePass,false);
  assert.equal(result.geometrySha256,'f2bd62724421874d5b9054370eaaa9135f27a3ecea3ed922b46fceed5476dd9c');
  assert.equal(result.status,'inactive-pending-grade-and-native-review');
});
