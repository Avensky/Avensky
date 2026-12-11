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
