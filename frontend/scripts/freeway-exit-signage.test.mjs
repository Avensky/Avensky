import assert from 'node:assert/strict';
import test from 'node:test';
import { auditRevision, auditSignMetadata, discoverDirectedExits, signageAudit } from './freeway-exit-signage.mjs';

const revision = 'f786ff72879b2acc134aae3755ae703cfd0e4f34';
const fixtureClearance = (exitId, arrowLaneIndices) => ({
  exitId, arrowLaneIndices, revision, evidenceSha256: 'a'.repeat(64),
});

test('pinned binational graph inventories every directed freeway-to-ramp branch', () => {
  const receipt = auditRevision(revision);
  assert.equal(receipt.worldId, 'binational_practice');
  assert.equal(receipt.navigationSha256,
    '361d9424ddedd0cefd751174e4da857a7dc44049a6857aa694e585ee6a32c99f');
  assert.equal(receipt.candidateCount, 33);
  assert.equal(receipt.forkCount, 30);
  const hStreet = receipt.exits.find(exit => exit.id ===
    'I-5:south-bay-i5-north-1-0-24:2995>2514:south-bay-ramp-h-i5-off-n-0-78');
  assert.deepEqual(hStreet.feederLaneIndices, [7267]);
  assert.deepEqual(hStreet.throughLinks, [7264, 7265, 7266, 7267].map(sourceLane =>
    ({sourceLane, throughLane: sourceLane + 4})));
  assert.equal(hStreet.laneDrop, false);
  assert.equal(receipt.laneDropCount, 0);
  assert.equal(receipt.unresolvedLaneDropCount, 3);
  const held = receipt.exits.filter(exit => exit.laneDrop === null);
  assert.deepEqual(held.map(exit => [exit.branchNode, exit.terminalLaneIndices]), [
    [2301, [10235, 10236]], [2301, [10235, 10236]], [1947, [10574, 10575]],
  ]);
  assert.ok(held.every(exit => !exit.exitOnlyPanel &&
    exit.blockers.includes('unresolved-directed-lane-drop')));
  assert.equal(receipt.readyCount, 0);
  assert.equal(receipt.blockedCount, 33);
  assert.equal(receipt.exits.filter(exit =>
    exit.blockers.includes('missing-access-classification')).length, 32);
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
  const candidate = {id:'fixture-west', laneDrop:false, feederLaneIndices:[7],
    rampEntries:[{feederLane:7, rampLane:8, headingDegrees:15}]};
  const incomplete = auditSignMetadata(candidate, {access:'public', gpsReveal:true});
  assert.deepEqual(incomplete.blockers, [
    'missing-authoritative-exit-number',
    'missing-authoritative-destination',
    'missing-authoritative-route-direction',
    'missing-lane-arrow-assignment',
    'missing-placement-clearance-receipt',
  ]);
  const metadata = {access:'public', exitNumber:'8',
    destinations:['National City'], routeDirections:['West'], exitOnly:false,
    arrowLaneIndices:[7],
    clearanceReceipt:fixtureClearance(candidate.id, [7])};
  const review = clearanceReceipt => auditSignMetadata(candidate, {...metadata, clearanceReceipt}, revision);
  assert.deepEqual(review(metadata.clearanceReceipt).blockers, []);
  for (const invalid of ['synthetic-clearance-receipt', {}, {exitId:'fixture-east'},
    {revision:'b'.repeat(40)}, {arrowLaneIndices:[8]}, {evidenceSha256:'unknown'}]) {
    const receipt = typeof invalid === 'string' || !Object.keys(invalid).length
      ? invalid : {...metadata.clearanceReceipt, ...invalid};
    assert.deepEqual(review(receipt).blockers, ['unbound-placement-clearance-receipt']);
  }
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

test('a clearance attachment cannot cross between I-5 approaches to Palm lane 4922', () => {
  const approaches = auditRevision(revision).exits.filter(exit =>
    exit.rampRoad === 'bin-ib-palm-0' && exit.rampLaneIndices.includes(4922));
  assert.equal(approaches.length, 2);
  const receiving = approaches.find(exit => exit.feederLaneIndices.includes(3624));
  const opposite = approaches.find(exit => exit.feederLaneIndices.includes(10745));
  const synthetic = {access:'public', exitNumber:'fixture', destinations:['Fixture'],
    routeDirections:['Fixture'], arrowLaneIndices:[3624], exitOnly:false};
  const check = receipt => auditRevision(revision, {
    [receiving.id]: {...synthetic, clearanceReceipt:receipt},
  }).exits.find(exit => exit.id === receiving.id);
  assert.deepEqual(check(fixtureClearance(opposite.id, [3624])).blockers,
    ['unbound-placement-clearance-receipt']);
  assert.deepEqual(check(fixtureClearance(receiving.id, [3624])).blockers, []);
});

test('exit handoff distinguishes directed endpoint displacement from ramp heading', () => {
  const entries = auditRevision(revision).exits.flatMap(exit => exit.rampEntries);
  for (const [from, to, expected] of [
    [3624, 4922, [10.959, 13.117, -0.124]],
    [10745, 4922, [-1.954, 2.740, -0.024]],
    [3716, 4878, [9.006, 9.497, 1.134]],
  ]) {
    const { offset } = entries.find(entry => entry.feederLane === from && entry.rampLane === to);
    assert.deepEqual([offset.forwardM, offset.planarM, offset.riseM].map(m => Number(m.toFixed(3))), expected);
  }
  const lanes = [
    {road:'bi-i5-a', from:0, to:1, next:[1], start:{x:0,z:0}, end:{x:0,z:1}},
    {road:'test-ramp', from:1, to:2, next:[], start:{x:3,z:5}, end:{x:3,z:6}},
  ];
  const offset = () => discoverDirectedExits({lanes})[0].rampEntries[0].offset;
  assert.deepEqual(offset(), {forwardM:4, planarM:5, riseM:null});
  lanes[0].end = lanes[0].start;
  assert.equal(offset(), null);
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

test('a yellow panel requires an exclusive assigned lane and a continuing parallel lane', () => {
  const lanes = [
    { road: 'bi-i5-a', from: 1, to: 2, next: [2, 3] },
    { road: 'bi-i5-a', from: 1, to: 2, next: [3, 4] },
    { road: 'bi-i5-b', from: 2, to: 3, next: [] },
    { road: 'test-ramp', from: 2, to: 4, next: [] },
    { road: 'test-ramp', from: 2, to: 4, next: [] },
  ];
  for (const lane of lanes) {
    lane.start = { x: lane.from, z: 0 };
    lane.end = { x: lane.to, z: 0 };
  }
  const [exit] = discoverDirectedExits({ lanes });
  assert.deepEqual(exit.feederLaneIndices, [0, 1]);
  assert.deepEqual(exit.exitOnlyLaneIndices, [1]);
  const metadata = { access: 'public', exitNumber: 'fixture', destinations: ['Fixture'],
    routeDirections: ['West'], arrowLaneIndices: [1], exitOnly: true,
    clearanceReceipt: fixtureClearance(exit.id, [1]) };
  const review = overrides => signageAudit({ lanes }, { [exit.id]: { ...metadata, ...overrides } }, revision).exits[0];
  assert.equal(review({}).exitOnlyPanel, true);
  assert.equal(review({ arrowLaneIndices: [0, 1] }).exitOnlyPanel, false);
  assert.equal(review({ clearanceReceipt: null }).exitOnlyPanel, false);
  assert.ok(review({ exitOnly: false }).blockers.includes('lane-drop-missing-exit-only'));

  // A reverse edge and an adjacent upper deck cannot establish through travel.
  lanes[2].to = 1;
  assert.equal(review({}).laneDrop, null);
  lanes[2].to = 3;
  lanes[2].from = 9;
  assert.equal(review({}).exitOnlyPanel, false);
});

test('a terminated sibling prevents a fully populated public record from clearing a split', () => {
  const lanes = [
    { road: 'bi-sr54-a', from: 1, to: 2, next: [] },
    { road: 'bi-sr54-a', from: 1, to: 2, next: [2, 3] },
    { road: 'test-ramp-west', from: 2, to: 3, next: [] },
    { road: 'test-ramp-east', from: 2, to: 4, next: [] },
  ];
  const exits = discoverDirectedExits({ lanes });
  const registry = Object.fromEntries(exits.map(exit => [exit.id, {
    access: 'public', exitNumber: 'fixture', destinations: ['Fixture'], routeDirections: ['West'],
    arrowLaneIndices: [1], exitOnly: true, clearanceReceipt: 'synthetic-test-only',
  }]));
  const receipt = signageAudit({ lanes }, registry);
  assert.equal(receipt.unresolvedLaneDropCount, 2);
  assert.equal(receipt.readyCount, 0);
  assert.ok(receipt.exits.every(exit => !exit.exitOnlyPanel));
});

test('an exit-only lane retains the through connection from its mainline sibling', () => {
  const lane = (road, from, to, next) => ({
    road, from, to, next, start: {x: from, z: 0}, end: {x: to, z: 0},
  });
  const graph = { lanes: [
    lane('bi-i5-a', 1, 2, [2]),
    lane('bi-i5-a', 1, 2, [3]),
    lane('bi-i5-b', 2, 3, []),
    lane('test-ramp', 2, 4, []),
  ] };
  const [exit] = discoverDirectedExits(graph);
  assert.deepEqual(exit.feederLaneIndices, [1]);
  assert.deepEqual(exit.exitOnlyLaneIndices, [1]);
  assert.deepEqual(exit.throughLaneIndices, [2]);
  assert.deepEqual(exit.throughLinks, [{sourceLane: 0, throughLane: 2}]);
  const metadata = {access: 'public', exitNumber: 'fixture', destinations: ['Fixture'],
    routeDirections: ['North'], arrowLaneIndices: [1], exitOnly: true,
    clearanceReceipt: fixtureClearance(exit.id, [1])};
  const review = () => signageAudit(graph, {[exit.id]: metadata}, revision).exits[0];
  assert.equal(review().exitOnlyPanel, true);
  graph.lanes[0].next = [];
  const held = review();
  assert.deepEqual(held.throughLinks, []);
  assert.equal(held.laneDrop, null);
  assert.equal(held.exitOnlyPanel, false);
});

test('public arrows require a measurable forward or perpendicular entry on every assigned feeder', () => {
  const receipt = auditRevision(revision);
  const observed = [];
  for (const exit of receipt.exits) {
    for (const entry of exit.rampEntries) {
      if (entry.headingDegrees <= 90) continue;
      observed.push([entry.feederLane, entry.rampLane, Number(entry.headingDegrees.toFixed(2))]);
      const review = auditSignMetadata(exit, { access: 'public', exitNumber: 'fixture',
        destinations: ['Fixture'], routeDirections: ['West'], arrowLaneIndices: [entry.feederLane],
        exitOnly: false, clearanceReceipt: fixtureClearance(exit.id, [entry.feederLane]) }, revision);
      assert.deepEqual(review.blockers, ['ramp-entry-points-back-along-approach']);
    }
  }
  assert.deepEqual(observed.sort((a, b) => a[0] - b[0]), [
    [3600, 4290, 116.71], [3601, 4290, 116.71], [3602, 4290, 116.71],
    [3633, 4865, 113.89], [3634, 4865, 113.89], [3635, 4865, 113.89],
    [3723, 4878, 97.05], [3724, 4878, 97.05], [3725, 4878, 97.05],
    [4154, 4291, 179.22], [4155, 4291, 179.22],
    [10745, 4922, 113.57], [10746, 4922, 113.57], [10747, 4922, 113.57],
  ]);
  const lanes = [
    { road: 'bi-i5-test', from: 1, to: 2, next: [1, 2] },
    { road: 'bi-i5-test', from: 2, to: 3, next: [] },
    { road: 'test-ramp', from: 2, to: 4, next: [] },
  ];
  const [candidate] = discoverDirectedExits({ lanes });
  const registry = { [candidate.id]: { access: 'public', exitNumber: 'fixture',
    destinations: ['Fixture'], routeDirections: ['West'], arrowLaneIndices: [0],
    clearanceReceipt: fixtureClearance(candidate.id, [0]) } };
  assert.deepEqual(signageAudit({ lanes }, registry, revision).exits[0].blockers, ['missing-ramp-entry-heading']);
  lanes[0].start = { x: 0, z: 0 };
  lanes[0].end = lanes[2].start = { x: 1, z: 0 };
  lanes[2].end = { x: 1, z: 0 };
  assert.deepEqual(signageAudit({ lanes }, registry, revision).exits[0].blockers, ['missing-ramp-entry-heading']);
  lanes[2].end.z = 1;
  assert.equal(signageAudit({ lanes }, registry, revision).readyCount, 1);
});

test('district branches require a directed fork and retain the access review gate', () => {
  const lane = (road, from, to, next = [], mode = 'road') => ({ road, from, to, next, mode });
  const lanes = [
    lane('bi-i5-a', 0, 1, [1, 2, 3, 4, 5]),
    lane('south-bay-i5-link-south-north-0-80', 1, 2),
    lane('district-access', 1, 3),
    lane('rail-spur', 1, 4, [], 'rail'),
    lane('stacked-deck', 7, 5),
    lane('reverse-road', 1, 0),
  ];
  const report = signageAudit({ lanes });
  assert.deepEqual(report.exits.map(exit => exit.rampRoad), ['district-access']);
  const [exit] = report.exits;
  assert.deepEqual(exit.throughLaneIndices, [1]);
  assert.ok(exit.blockers.includes('missing-access-classification'));
  assert.equal(exit.gpsReveal, false);
  assert.deepEqual(exit.signSequence, []);
  lanes[0].next = [2];
  assert.equal(discoverDirectedExits({ lanes }).length, 0);
});
