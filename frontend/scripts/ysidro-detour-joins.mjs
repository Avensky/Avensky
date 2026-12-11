// Check each change of road identity on a directed GPS path against its two authored meshes.
import assert from "node:assert/strict";
import {landSurvey} from "../src/worldBuilder/generation/landSurvey.ts";

export function detourJoins(map, path, byId, routePoints) {
  const joins = [];
  for (let i = 1; i < path.length; i++) {
    const pair = path.slice(i-1, i+1);
    const [from, to] = pair.map(id => map.lanes[id]);
    if (from.road === to.road) continue;
    assert.ok(from.next.includes(pair[1]), "disconnected GPS transition");
    const roads = [from.road, to.road];
    const meshes = roads.map(byId);
    if (!meshes.every(o => o?.solid && o.piece === "terrain-grid" && o.terrain)) {
      joins.push({pair, roads, status: "unmeasured shape"});
      continue;
    }
    const trace = routePoints(map, pair, from.start, to.end);
    const surveys = meshes.map(o => landSurvey([o]));
    const result = {pair, roads, samples: 0, missing: 0, heightMismatch: 0, firstMissing: null, firstHeightMismatch: null};
    function sample(x, y, z) {
      result.samples++;
      const heights = surveys.map(at => at(x,z) ?? null);
      if (heights.some(h => h !== null && Math.abs(h-y) <= 0.005)) return;
      if (heights.every(h => h === null)) {
        result.missing++;
        result.firstMissing ??= {x,y,z};
      } else {
        result.heightMismatch++;
        result.firstHeightMismatch ??= {x,y,z,heights};
      }
    }
    assert.ok(trace.length >= 2);
    sample(trace[0].x, trace[0].y, trace[0].z);
    for (let j = 1; j < trace.length; j++) {
      const a = trace[j-1], b = trace[j];
      const steps = Math.max(1, Math.ceil(Math.hypot(b.x-a.x,b.z-a.z)/0.25));
      for (let k = 1; k <= steps; k++) {
        const t = k/steps;
        sample(a.x+t*(b.x-a.x), a.y+t*(b.y-a.y), a.z+t*(b.z-a.z));
      }
    }
    joins.push(result);
  }
  return joins;
}
