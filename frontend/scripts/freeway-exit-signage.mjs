// Source-bound freeway exit-sign inventory and sign-contract audit.
// This does not create layout objects or mutate an installed world.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';

const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

export function freewayRoute(roadId) {
  if (typeof roadId !== 'string' || /ramp/i.test(roadId)) return null;
  let match = roadId.match(/^bi-i(5|805)(?:-|$)/i);
  if (match) return `I-${match[1]}`;
  match = roadId.match(/^bi-sr(54|125|905)(?:-|$)/i);
  if (match) return `SR-${match[1]}`;
  match = roadId.match(/^south-bay-i(5|805)-(?:north|south)(?:-|$)/i);
  if (match) return `I-${match[1]}`;
  match = roadId.match(/^south-bay-sr(54|125|905)-(?:east|west)(?:-|$)/i);
  return match ? `SR-${match[1]}` : null;
}

const candidateId = candidate => [candidate.sourceRoute, candidate.sourceRoad,
  `${candidate.fromNode}>${candidate.branchNode}`, candidate.rampRoad].join(':');

export const pilotSignRegistry = {
  'I-5:bi-i5-0-1:1162>1163:bi-i5-905-ramp-0': {
    access: 'public',
    gpsReveal: true,
    exitOnly: false,
  },
};

export function discoverDirectedExits(navigation) {
  assert.ok(Array.isArray(navigation?.lanes), 'navigation lanes are required');
  const candidates = new Map();
  navigation.lanes.forEach((lane, laneIndex) => {
    const sourceRoute = freewayRoute(lane.road);
    if (!sourceRoute) return;
    const successors = lane.next.map(index => [index, navigation.lanes[index]])
      .filter(([, successor]) => successor);
    for (const [rampLaneIndex, ramp] of successors.filter(([, successor]) =>
      /ramp/i.test(successor.road))) {
      assert.equal(lane.to, ramp.from, `lane ${laneIndex} does not meet ramp ${rampLaneIndex}`);
      const seed = { sourceRoute, sourceRoad: lane.road, fromNode: lane.from,
        branchNode: lane.to, rampRoad: ramp.road };
      const id = candidateId(seed);
      const candidate = candidates.get(id) ?? {...seed, id, feederLaneIndices: [],
        rampLaneIndices: new Set(), throughLaneIndices: new Set()};
      candidate.feederLaneIndices.push(laneIndex);
      candidate.rampLaneIndices.add(rampLaneIndex);
      successors.forEach(([index, successor]) => {
        if (!/ramp/i.test(successor.road) && freewayRoute(successor.road) === sourceRoute)
          candidate.throughLaneIndices.add(index);
      });
      candidates.set(id, candidate);
    }
  });
  return [...candidates.values()].map(candidate => ({...candidate,
    feederLaneIndices: candidate.feederLaneIndices.sort((a,b) => a-b),
    rampLaneIndices: [...candidate.rampLaneIndices].sort((a,b) => a-b),
    throughLaneIndices: [...candidate.throughLaneIndices].sort((a,b) => a-b),
    laneDrop: candidate.throughLaneIndices.size === 0,
  })).sort((a,b) => a.id.localeCompare(b.id));
}

const completeText = value => typeof value === 'string' && value.trim().length > 0;

export function auditSignMetadata(candidate, metadata) {
  const blockers = [];
  if (!metadata) return { access: 'unclassified', gpsReveal: false,
    blockers: ['missing-access-classification', 'missing-sign-metadata'] };
  if (!['public','restricted'].includes(metadata.access)) blockers.push('invalid-access-classification');
  if (metadata.access === 'restricted') {
    if (metadata.gpsReveal !== false) blockers.push('restricted-exit-must-not-reveal-public-gps');
    if (!completeText(metadata.localWarning)) blockers.push('restricted-exit-missing-local-warning');
    if (metadata.advanceGuide || metadata.decisionGuide || metadata.goreConfirmation)
      blockers.push('restricted-exit-has-public-guide-sign');
    return { access: metadata.access, gpsReveal: false, blockers };
  }
  if (!completeText(metadata.exitNumber)) blockers.push('missing-authoritative-exit-number');
  if (!Array.isArray(metadata.destinations) || !metadata.destinations.length ||
      metadata.destinations.some(destination => !completeText(destination)))
    blockers.push('missing-authoritative-destination');
  if (!Array.isArray(metadata.routeDirections) || !metadata.routeDirections.length ||
      metadata.routeDirections.some(direction => !completeText(direction)))
    blockers.push('missing-authoritative-route-direction');
  if (!Array.isArray(metadata.arrowLaneIndices) || !metadata.arrowLaneIndices.length)
    blockers.push('missing-lane-arrow-assignment');
  else if (metadata.arrowLaneIndices.some(index => !candidate.feederLaneIndices.includes(index)))
    blockers.push('lane-arrow-outside-directed-feeders');
  if (metadata.exitOnly === true && !candidate.laneDrop)
    blockers.push('exit-only-on-retained-through-lane');
  if (metadata.exitOnly === false && candidate.laneDrop)
    blockers.push('lane-drop-missing-exit-only');
  if (!metadata.clearanceReceipt) blockers.push('missing-placement-clearance-receipt');
  return { access: metadata.access, gpsReveal: metadata.access === 'public', blockers };
}

export function signageAudit(navigation, registry = {}) {
  const candidates = discoverDirectedExits(navigation);
  const exits = candidates.map(candidate => {
    const metadata = registry[candidate.id];
    const audit = auditSignMetadata(candidate, metadata);
    return {...candidate, metadata: metadata ?? null,
      signSequence: audit.access === 'public' ? ['advance-guide','decision-guide','gore-confirmation'] :
        audit.access === 'restricted' ? ['local-warning'] : [],
      panelColor: audit.access === 'public' ? 'green' : null,
      exitOnlyPanel: audit.access === 'public' ? candidate.laneDrop : false,
      arrowLaneIndices: metadata?.arrowLaneIndices ?? [],
      gpsReveal: audit.gpsReveal, blockers: audit.blockers,
      status: audit.blockers.length ? 'blocked-signage-regression' : 'sign-contract-ready'};
  });
  return { candidateCount: exits.length,
    forkCount: exits.filter(exit => !exit.laneDrop).length,
    laneDropCount: exits.filter(exit => exit.laneDrop).length,
    readyCount: exits.filter(exit => !exit.blockers.length).length,
    blockedCount: exits.filter(exit => exit.blockers.length).length,
    exits };
}

export function auditRevision(revision, registry = pilotSignRegistry) {
  assert.match(revision, /^[0-9a-f]{40}$/i, 'pin a full source revision');
  const bytes = execFileSync('git', ['show', `${revision}:avenlab-server/src/assets/navigation/binational_practice.json`],
    {maxBuffer: 64 * 1024 * 1024});
  const navigation = JSON.parse(bytes);
  return { fixtureId: 'binational-practice-freeway-exit-signage-audit-v1', revision,
    worldId: navigation.map_id, navigationSha256: sha256(bytes),
    evidence: 'source-only directed-lane inventory; no sign objects, installed edits, GPS publication or clearance acceptance',
    ...signageAudit(navigation, registry) };
}

if (import.meta.main) console.log(JSON.stringify(auditRevision(process.argv[2]), null, 2));
