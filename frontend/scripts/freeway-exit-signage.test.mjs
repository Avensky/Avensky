import assert from 'node:assert/strict';
import test from 'node:test';
import { auditRevision, auditSignMetadata, discoverDirectedExits } from './freeway-exit-signage.mjs';

const revision = 'f786ff72879b2acc134aae3755ae703cfd0e4f34';

test('pinned binational graph inventories every directed freeway-to-ramp branch', () => {
  const receipt = auditRevision(revision);
  assert.equal(receipt.worldId, 'binational_practice');
  assert.equal(receipt.navigationSha256,
    '361d9424ddedd0cefd751174e4da857a7dc44049a6857aa694e585ee6a32c99f');
  assert.equal(receipt.candidateCount, 27);
  assert.equal(receipt.forkCount, 24);
  assert.equal(receipt.laneDropCount, 3);
  assert.equal(receipt.readyCount, 0);
  assert.equal(receipt.blockedCount, 27);
  assert.equal(receipt.exits.filter(exit =>
    exit.blockers.includes('missing-access-classification')).length, 26);
});

test('I-5 to SR-905 pilot is a fork and must not receive EXIT ONLY', () => {
  const receipt = auditRevision(revision);
  const exit = receipt.exits.find(candidate => candidate.sourceRoad === 'bi-i5-0-1' &&
    candidate.fromNode === 1162 && candidate.rampRoad === 'bi-i5-905-ramp-0');
  assert.ok(exit);
  assert.deepEqual(exit.feederLaneIndices, [3600,3601,3602]);
  assert.deepEqual(exit.rampLaneIndices, [4290]);
  assert.deepEqual(exit.throughLaneIndices, [3606,3607,3608]);
  assert.equal(exit.laneDrop, false);
  assert.equal(exit.exitOnlyPanel, false);
  assert.equal(exit.panelColor, 'green');
  assert.deepEqual(exit.signSequence, ['advance-guide','decision-guide','gore-confirmation']);
  assert.deepEqual(exit.blockers, [
    'missing-authoritative-exit-number',
    'missing-authoritative-destination',
    'missing-authoritative-route-direction',
    'missing-lane-arrow-assignment',
    'missing-placement-clearance-receipt',
  ]);
  const bad = auditSignMetadata(exit, {access:'public', exitNumber:'3',
    destinations:['SR 905'], routeDirections:['East'], exitOnly:true,
    arrowLaneIndices:[3602],
    clearanceReceipt:'synthetic-test-only'});
  assert.ok(bad.blockers.includes('exit-only-on-retained-through-lane'));
});

test('public signs fail closed until copy and clearance are revision-bound', () => {
  const candidate = {laneDrop:false, feederLaneIndices:[7]};
  const incomplete = auditSignMetadata(candidate, {access:'public', gpsReveal:true});
  assert.deepEqual(incomplete.blockers, [
    'missing-authoritative-exit-number',
    'missing-authoritative-destination',
    'missing-authoritative-route-direction',
    'missing-lane-arrow-assignment',
    'missing-placement-clearance-receipt',
  ]);
  assert.deepEqual(auditSignMetadata(candidate, {access:'public', exitNumber:'8',
    destinations:['National City'], routeDirections:['West'], exitOnly:false,
    arrowLaneIndices:[7],
    clearanceReceipt:'synthetic-clearance-receipt'}).blockers, []);
});

test('restricted portals suppress public guides and GPS reveal', () => {
  const candidate = {laneDrop:false, feederLaneIndices:[]};
  assert.deepEqual(auditSignMetadata(candidate, {access:'restricted', gpsReveal:false,
    localWarning:'Authorized access only'}).blockers, []);
  const leaked = auditSignMetadata(candidate, {access:'restricted', gpsReveal:true,
    advanceGuide:true});
  assert.deepEqual(leaked.blockers, [
    'restricted-exit-must-not-reveal-public-gps',
    'restricted-exit-missing-local-warning',
    'restricted-exit-has-public-guide-sign',
  ]);
});

test('discovery separates opposite approaches sharing one ramp node', () => {
  const lanes = [
    {road:'bi-i5-a',from:1,to:2,next:[2,4]},
    {road:'bi-i5-b',from:3,to:2,next:[3,4]},
    {road:'bi-i5-c',from:2,to:5,next:[]},
    {road:'bi-i5-d',from:2,to:6,next:[]},
    {road:'south-bay-ramp-test',from:2,to:7,next:[]},
  ];
  const exits = discoverDirectedExits({lanes});
  assert.equal(exits.length, 2);
  assert.deepEqual(exits.map(exit => exit.feederLaneIndices), [[0],[1]]);
  assert.ok(exits.every(exit => !exit.laneDrop));
});
