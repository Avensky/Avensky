// Match a complete run of installed GPS lanes to the two ends of an authored road.
export function portMovement(map, path, object, section, project) {
  const route = path.map(id => map.lanes[id]);
  const first = route.findIndex(lane => lane.road === object.id);
  const last = route.findLastIndex(lane => lane.road === object.id);
  if (first < 0) throw Error("Port road missing from route");
  const lanes = route.slice(first, last + 1);
  if (lanes.some((lane, i) => lane.road !== object.id || (i && lanes[i-1].to !== lane.from))) {
    throw Error("Port route is discontinuous");
  }

  const entry = map.junctions[lanes[0].from];
  const exit = map.junctions[lanes.at(-1).to];
  const from = project(...section.points[0]);
  const to = project(...section.points.at(-1));
  const gap = (a, b) => Math.hypot(a.x-b.x, a.z-b.z);
  const forward = [gap(entry, from), gap(exit, to)];
  const reverse = [gap(entry, to), gap(exit, from)];
  // Installed geometry is rounded. Require both junctions to match within 2 cm.
  const matches = errors => errors.every(error => error <= 0.02);
  if (matches(forward) === matches(reverse)) throw Error("Cannot identify both authored port endpoints");
  const reversed = matches(reverse);
  return {
    fixture: "chaparral-to-i5-port-direction",
    road: object.id,
    installedTraffic: object.terrain.traffic,
    sourceSection: section.id,
    sourceAlignment: section.alignment,
    laneBasis: section.laneBasis,
    authoredEndpoints: [section.from, section.to],
    routeEndpoints: reversed ? [section.to, section.from] : [section.from, section.to],
    endpointErrorsM: reversed ? reverse : forward,
    routeSegmentCount: lanes.length,
  };
}

// Inspect the incoming transitions of every onward lane at this port exit.
// Road identity alone is insufficient: the same I-5 object has other nodes.
export function approachTransitions(map, onwardId) {
  const onward = map.lanes[onwardId];
  const result = [];
  for (const [id, lane] of map.lanes.entries()) {
    if (lane.road !== onward.road || lane.from !== onward.from || lane.to !== onward.to) continue;
    const incomingRoads = [...new Set(map.lanes.filter(prev => prev.next.includes(id)).map(prev => prev.road))].sort();
    result.push({lane:id, incomingRoads});
  }
  return result;
}

// Screen two distinct detours with the target revision's GPS solver. Junction
// pairs identify a directed segment across all its parallel lanes.
export function portDetours(map, start, end, baseline, deckRoad, portRoad, lanePath) {
  const route = baseline.map(id => map.lanes[id]);
  const turn = route.findIndex((lane, i) => lane.road === deckRoad && route[i+1]?.road === portRoad);
  if (turn < 0) throw Error("Missing baseline deck exit");
  const entry = route[turn+1];
  const key = lane => `${lane.from}/${lane.to}`;
  const blocked = new Set(route.filter(lane => lane.road === portRoad).map(key));
  const onPortRun = lane => lane.road === portRoad && blocked.has(key(lane));
  const allowExitDetour = (from, to) => !(from.road === deckRoad && from.to === route[turn].to
    && to.road === portRoad && key(to) === key(entry));
  function solve(allowTurn) {
    const path = lanePath(map, start, end, allowTurn);
    if (!path) return null;
    const lanes = path.map(id => map.lanes[id]);
    if (lanes.some((lane, i) => i && !allowTurn(lanes[i-1],lane))) throw Error("Solver returned excluded movement");
    return {
      lanes: path,
      roads: lanes.map(lane => lane.road).filter((road,i) => !i || road !== lanes[i-1].road),
      usesReversePort: lanes.some(onPortRun),
    };
  }
  return {
    fixture: "garage-seam-to-palm-with-port-restrictions",
    startLane: start.lane, endLane: end.lane,
    excludedPortSegments: [...blocked], excludedPortLanes: map.lanes.filter(onPortRun).length,
    withoutDeckExit: solve(allowExitDetour),
    withoutReversePort: solve((_from, to) => !onPortRun(to)),
  };
}

// Test the GPS centerline against the two participating solid road meshes
// and the reported parapet only. Include every endpoint of the GPS chords.
export function sampleExitTrace(points, pavementY, parapetY) {
  let samples = 0, unsupported = 0, parapetOverlaps = 0, maxHeightErrorM = 0;
  let firstOverlap = null, firstUnsupported = null;
  function sample(x,y,z) {
    samples++;
    const surface = pavementY(x,z), parapet = parapetY(x,z);
    if (!Number.isFinite(surface)) {
      unsupported++;
      firstUnsupported ??= {x,y,z};
    } else {
      maxHeightErrorM = Math.max(maxHeightErrorM,Math.abs(y-surface));
    }
    if (Number.isFinite(parapet)) {
      parapetOverlaps++;
      firstOverlap ??= {x,y,z,parapetY:parapet};
    }
  }
  if (points.length < 2) throw Error("Missing GPS chords");
  sample(points[0].x,points[0].y,points[0].z);
  for (let i=1; i<points.length; i++) {
    const a = points[i-1], b = points[i];
    const steps = Math.max(1,Math.ceil(Math.hypot(b.x-a.x,b.z-a.z)/0.25));
    for (let j=1; j<=steps; j++) {
      const t = j/steps;
      sample(a.x+(b.x-a.x)*t,a.y+(b.y-a.y)*t,a.z+(b.z-a.z)*t);
    }
  }
  return {samples, unsupported, parapetOverlaps, firstOverlap, firstUnsupported,
    maxHeightErrorM: unsupported === samples ? null : maxHeightErrorM};
}
