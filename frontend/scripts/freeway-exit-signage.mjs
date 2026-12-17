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
  if (/^south-bay-i5-link-(?:north|south)-(?:north|south)(?:-|$)/i.test(roadId)) return 'I-5';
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

function planDirection(lane) {
  const { start, end } = lane;
  if (![start?.x, start?.z, end?.x, end?.z].every(Number.isFinite)) return null;
  const dx = end.x - start.x;
  const dz = end.z - start.z;
  const length = Math.hypot(dx, dz);
  return length > 0 && Number.isFinite(length) ? [dx / length, dz / length] : null;
}

function rampEntryHeading(feeder, ramp) {
  const a = planDirection(feeder);
  const b = planDirection(ramp);
  if (!a || !b) return null;
  return Math.atan2(Math.abs(a[0] * b[1] - a[1] * b[0]), a[0] * b[0] + a[1] * b[1]) * 180 / Math.PI;
}

// Signed distances from the feeder endpoint in the feeder's travel frame.
// Coordinates describe the saved navigation centerlines, including lane offsets.
function entryOffset(feeder, ramp) {
  const direction = planDirection(feeder);
  if (!direction || ![ramp.start?.x, ramp.start?.z].every(Number.isFinite)) return null;
  const dx = ramp.start.x - feeder.end.x;
  const dz = ramp.start.z - feeder.end.z;
  const [ux, uz] = direction;
  return {
    forwardM: dx * ux + dz * uz,
    planarM: Math.hypot(dx, dz),
    riseM: [ramp.start.y, feeder.end.y].every(Number.isFinite) ? ramp.start.y - feeder.end.y : null,
  };
}

export function discoverDirectedExits(navigation) {
  assert.ok(Array.isArray(navigation?.lanes), 'navigation lanes are required');
  const approaches = new Map();
  navigation.lanes.forEach((lane, index) => {
    const sourceRoute = freewayRoute(lane.road);
    if (!sourceRoute || (lane.mode && lane.mode !== 'road')) return;
    const key = JSON.stringify([lane.road, lane.from, lane.to]);
    const approach = approaches.get(key) ?? { sourceRoute, sourceRoad: lane.road,
      fromNode: lane.from, branchNode: lane.to, lanes: [] };
    // A parallel deck or a reverse edge to the approach origin is not a continuation.
    const next = lane.next.filter(i => {
      const dest = navigation.lanes[i];
      if (dest && /ramp/i.test(dest.road) && (!dest.mode || dest.mode === 'road'))
        assert.equal(lane.to, dest.from, `lane ${index} does not meet ramp ${i}`);
      return dest && (!dest.mode || dest.mode === 'road') && dest.from === lane.to &&
        dest.to !== lane.from;
    });
    const through = next.filter(i => freewayRoute(navigation.lanes[i].road) === sourceRoute);
    approach.lanes.push({ index, next, through, allLinksValid: next.length === lane.next.length });
    approaches.set(key, approach);
  });

  const exits = [];
  const sorted = indices => [...new Set(indices)].sort((a, b) => a - b);
  for (const { lanes, ...approach } of approaches.values()) {
    const terminalLaneIndices = lanes.filter(lane => !lane.next.length).map(lane => lane.index);
    // An exclusive exit lane borrows its proof of continued mainline travel
    // from a sibling that may have no link to the ramp at all.
    const throughLinks = lanes.flatMap(lane => lane.through.map(throughLane => ({
      sourceLane: lane.index, throughLane,
    })));
    const hasContinuation = throughLinks.length > 0;
    // A district feeder can branch directly off a continuing mainline.
    // Keep named ramps at terminal splits where through travel is unresolved.
    const branchRoads = new Set(lanes.flatMap(lane => lane.next)
      .map(i => navigation.lanes[i].road)
      .filter(road => completeText(road) && (/ramp/i.test(road) ||
        (hasContinuation && freewayRoute(road) !== approach.sourceRoute))));
    for (const rampRoad of branchRoads) {
      const isRamp = i => navigation.lanes[i].road === rampRoad;
      const feeders = lanes.filter(lane => lane.next.some(isRamp));
      const candidate = { ...approach, rampRoad };
      const exclusive = feeders.filter(lane => lane.allLinksValid && lane.next.every(isRamp));
      // A missing continuation is ambiguous. Require a parallel mainline lane
      // that demonstrably continues, and no unresolved sibling lane ends.
      const exitOnlyLaneIndices = hasContinuation && !terminalLaneIndices.length &&
        lanes.every(lane => lane.allLinksValid)
        ? exclusive.map(lane => lane.index) : [];
      const unresolved = feeders.some(lane => !lane.through.length &&
        !exitOnlyLaneIndices.includes(lane.index));
      exits.push({ ...candidate, id: candidateId(candidate),
        feederLaneIndices: feeders.map(lane => lane.index),
        rampLaneIndices: sorted(feeders.flatMap(lane => lane.next.filter(isRamp))),
        throughLinks,
        throughLaneIndices: sorted(throughLinks.map(link => link.throughLane)),
        rampEntries: feeders.flatMap(lane => lane.next.filter(isRamp).map(rampLane => ({
          feederLane: lane.index, rampLane,
          headingDegrees: rampEntryHeading(navigation.lanes[lane.index], navigation.lanes[rampLane]),
          offset: entryOffset(navigation.lanes[lane.index], navigation.lanes[rampLane]),
        }))),
        exitOnlyLaneIndices, terminalLaneIndices,
        laneDrop: unresolved ? null : exitOnlyLaneIndices.length > 0 });
    }
  }
  return exits.sort((a, b) => a.id.localeCompare(b.id));
}

const completeText = value => typeof value === 'string' && value.trim().length > 0;

export function auditSignMetadata(candidate, metadata, revision) {
  const blockers = [];
  if (candidate.laneDrop === null && metadata?.access !== 'restricted')
    blockers.push('unresolved-directed-lane-drop');
  if (!metadata) return { access: 'unclassified', gpsReveal: false,
    blockers: [...blockers, 'missing-access-classification', 'missing-sign-metadata'] };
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
  const eligible = candidate.exitOnlyLaneIndices ?? [];
  const assigned = Array.isArray(metadata.arrowLaneIndices) ? metadata.arrowLaneIndices : [];
  const entries = candidate.rampEntries ?? [];
  const assignedFeeders = assigned.filter(index => candidate.feederLaneIndices.includes(index));
  const assignedEntries = entries.filter(entry => assignedFeeders.includes(entry.feederLane));
  if (assignedFeeders.some(index => !assignedEntries.some(entry => entry.feederLane === index)) ||
      assignedEntries.some(entry => !Number.isFinite(entry.headingDegrees)))
    blockers.push('missing-ramp-entry-heading');
  if (assignedEntries.some(entry => entry.headingDegrees > 90))
    blockers.push('ramp-entry-points-back-along-approach');
  if (metadata.exitOnly === true && candidate.laneDrop !== null &&
      assigned.some(index => !eligible.includes(index)))
    blockers.push('exit-only-on-retained-through-lane');
  if (metadata.exitOnly !== true && assigned.some(index => eligible.includes(index)))
    blockers.push('lane-drop-missing-exit-only');
  const clearance = metadata.clearanceReceipt;
  if (!clearance) blockers.push('missing-placement-clearance-receipt');
  else if (typeof revision !== 'string' || !/^[a-f0-9]{40}$/.test(revision) ||
      clearance.revision !== revision || !completeText(candidate.id) || clearance.exitId !== candidate.id ||
      !Array.isArray(clearance.arrowLaneIndices) || !assigned.length ||
      new Set(assigned).size !== assigned.length || clearance.arrowLaneIndices.length !== assigned.length ||
      !assigned.every(index => clearance.arrowLaneIndices.includes(index)) ||
      typeof clearance.evidenceSha256 !== 'string' || !/^[a-f0-9]{64}$/.test(clearance.evidenceSha256))
    blockers.push('unbound-placement-clearance-receipt');
  return { access: metadata.access, gpsReveal: metadata.access === 'public', blockers };
}

export function signageAudit(navigation, registry = {}, revision) {
  const candidates = discoverDirectedExits(navigation);
  const exits = candidates.map(candidate => {
    const metadata = registry[candidate.id];
    const audit = auditSignMetadata(candidate, metadata, revision);
    return {...candidate, metadata: metadata ?? null,
      signSequence: audit.access === 'public' ? ['advance-guide','decision-guide','gore-confirmation'] :
        audit.access === 'restricted' ? ['local-warning'] : [],
      panelColor: audit.access === 'public' ? 'green' : null,
      exitOnlyPanel: audit.access === 'public' && !audit.blockers.length && metadata.exitOnly === true,
      arrowLaneIndices: metadata?.arrowLaneIndices ?? [],
      gpsReveal: audit.gpsReveal, blockers: audit.blockers,
      status: audit.blockers.length ? 'blocked-signage-regression' : 'sign-contract-ready'};
  });
  return { candidateCount: exits.length,
    forkCount: exits.filter(exit => exit.laneDrop === false).length,
    laneDropCount: exits.filter(exit => exit.laneDrop).length,
    unresolvedLaneDropCount: exits.filter(exit => exit.laneDrop === null).length,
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
    ...signageAudit(navigation, registry, revision) };
}

if (import.meta.main) console.log(JSON.stringify(auditRevision(process.argv[2]), null, 2));
