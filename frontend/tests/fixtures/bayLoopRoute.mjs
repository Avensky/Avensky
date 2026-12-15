import assert from "node:assert/strict";

// Choose lanes by their road and travel direction, never by generated index.
const corridor = lane => lane.road.startsWith("south-bay-")
  ? lane.road.replace(/-\d+-\d+$/, "")
  : lane.road.replace(/(?:-\d+)+$/, "");

function corridorPath(lanes, start, end, corridors) {
  const order = new Map(corridors.map((name, i) => [name, i]));
  const parent = new Map([[start, null]]), queue = [start];
  for (const index of queue) {
    if (index === end) {
      const path = [];
      for (let cursor = index; cursor !== null; cursor = parent.get(cursor)) path.push(cursor);
      return path.reverse();
    }
    const lane = lanes[index], stage = order.get(corridor(lane));
    for (const next of lane.next) {
      const target = lanes[next], nextStage = order.get(corridor(target));
      if (parent.has(next) || target.mode !== "road" || lane.to !== target.from) continue;
      if (nextStage !== stage && nextStage !== stage + 1) continue;
      parent.set(next, index);
      queue.push(next);
    }
  }
  return null;
}

export function bayLoopRoutes(lanes) {
  const downtown = lanes.findIndex(l => l.road === "bin-barrio-approach-0" && l.end.z > l.start.z);
  const palm = lanes.findIndex(l => l.road === "bin-ib-palm-3" && l.end.x > l.start.x);
  assert.ok(downtown >= 0 && palm >= 0, "directed Bay Loop anchor lanes missing");
  const outbound = corridorPath(lanes, downtown, palm, [
    "bin-barrio-approach", "bay-bridge", "bay-village", "bay-strand", "bin-ib-palm",
  ]);
  const returning = corridorPath(lanes, palm, downtown, [
    "bin-ib-palm", "south-bay-i5-link-south-north",
    ...[1, 2, 3, 4].map(i => "south-bay-i5-north-" + i),
    "south-bay-i5-north-4-after-e-merge", "south-bay-i5-north-5-merge",
    "south-bay-i5-north-5-taper", "south-bay-i5-north-5",
    "south-bay-i5-link-north-north", "bin-downtown-feeder",
    "bin-horton-avenue", "bin-barrio-approach",
  ]);
  assert.ok(outbound && returning, "directed Bay Loop circuit is incomplete");
  return {outbound, returning};
}
