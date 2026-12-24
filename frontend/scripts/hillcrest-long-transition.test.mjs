import assert from 'node:assert/strict';
import test from 'node:test';
import { longTransition } from './hillcrest-long-transition.mjs';
import { hillcrestInputs, inclinedDeck } from './hillcrest-ramp-pitch-fit.mjs';
import { faces, supportSampler } from './i5-sr905-receiver-fit.mjs';

const result = longTransition();

test('two-piece elevation fit covers the tangent footprint and all four independently pinned wheel sites', () => {
  assert.deepEqual(result.wheelResiduals.map(v => [v.axle,v.lateralM]), [
    ['front',-.84],['front',.84],['rear',-.89],['rear',.89],
  ]);
  assert.ok(result.wheelResiduals.every(v => Math.abs(v.residualM)<.001));
  assert.ok(Math.abs(result.overlapM2-40.67191555)<.00001);
  assert.ok(result.maxOverlapErrorM<.001);
  assert.ok(result.maxUncoveredM2<1e-7);
});

test('saved overlay triangles face up and join on the same mitered edge', () => {
  const patches = JSON.parse(JSON.stringify(result.patches));
  assert.deepEqual(patches.map(o => o.id), ['bin-hillcrest-approach-0','bin-hillcrest-approach-1']);
  for (const patch of patches) for (const {plan:[a,b,c]} of faces(patch)) {
    assert.ok((b[1]-a[1])*(c[0]-a[0])-(b[0]-a[0])*(c[1]-a[1])>0);
  }
  assert.ok(result.jointErrorM<1e-7);
});

test('the outgoing overlap retains its control mismatch and the steepest edge stays visible', () => {
  assert.ok(Math.abs(result.outletControl.areaM2-result.outletCandidate.areaM2)<.00001);
  assert.ok(Math.abs(result.outletControl.maxGapM-result.outletCandidate.maxGapM)<.00001);
  assert.ok(Math.abs(result.outletCandidate.maxGapM-.114767)<.00001);
  assert.ok(Math.abs(result.peakEdgeGrade-.255473)<.00001);
});

const fitted = longTransition({fitOutlet:true});

test('second approach meets the third deck at the reported step and across the full overlap', () => {
  const receiver = inclinedDeck(hillcrestInputs().downstreamDeck);
  const witness = [-170.7,-406.8];
  const target = receiver.centerY + receiver.grade*receiver.along(...witness);
  const outletHeight = fixture => supportSampler(fixture.patches[1])(witness);
  const controlStep = target - outletHeight(result);
  assert.ok(controlStep > .111 && controlStep < .112);
  assert.ok(Math.abs(outletHeight(fitted)-target)<.001);
  assert.ok(fitted.outletCandidate.maxGapM<.001);
  assert.equal(fitted.outletCandidate.areaM2,result.outletCandidate.areaM2);
  assert.deepEqual(fitted.lanes,[3716,4878,4880,4882]);
});

test('outlet profile preserves control geometry in plan, both seam edges and feeder support', () => {
  assert.equal(result.overlaySha256,'e4be15e1e7ad5aea7a598e6651c6244834372e4db278d9acc64916b76c28de4b');
  const planFaces = patch => faces(patch).map(f => f.plan);
  assert.deepEqual(fitted.patches.map(planFaces),result.patches.map(planFaces));
  assert.deepEqual(fitted.patches.map(p => p.id),result.patches.map(p => p.id));
  assert.deepEqual(fitted.wheelResiduals,result.wheelResiduals);
  assert.equal(fitted.maxOverlapErrorM,result.maxOverlapErrorM);
  assert.ok(fitted.maxUncoveredM2<1e-7 && fitted.jointErrorM<1e-7);
  assert.ok(Math.abs(fitted.minPossiblePeakEdgeGrade-.19074)<.00001);
  assert.ok(fitted.minPossiblePeakEdgeGrade <= fitted.peakEdgeGrade);
  assert.ok(fitted.peakEdgeGrade<result.peakEdgeGrade);
});

test('GPS comparison retains signed interior extrema, named support and the endpoint chord', () => {
  const {authored,fitted:overlay} = fitted.navigationOffsets;
  for (const lane of ['lane4878','lane4880']) {
    assert.ok(Math.abs(authored[lane].highest.gpsMinusPavementM)<.00001);
    assert.ok(Math.abs(authored[lane].lowest.gpsMinusPavementM)<.00001);
  }
  const {highest,lengthM} = overlay.lane4878;
  assert.ok(highest.stationM>14.48 && highest.stationM<lengthM);
  assert.equal(highest.supportId,'bin-hillcrest-approach-0');
  assert.ok(Math.abs(highest.gpsMinusPavementM-2.765363)<.00001);
  assert.ok(Math.abs(overlay.lane4880.lowest.gpsMinusPavementM+.311633)<.00001);
  const chord = overlay.endpointChord4878To4880;
  assert.ok(Math.abs(chord.lengthM-13.58528)<.00001);
  assert.equal(chord.lowest.supportId,'bin-hillcrest-approach-1');
  assert.equal(chord.highest.supportId,'bin-hillcrest-approach-0');
  assert.ok(Object.values(overlay).every(span => span.uncoveredM<.000001));
});
