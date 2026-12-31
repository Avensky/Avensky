import { loopDistricts } from "../../ui/Minimap/bayLoopStops.mjs";

// Keep the same district order and 600 m search radius as the map.
// Additional survey controls keep the check on the I-5 and SR-75 bends.
const windows = loopDistricts.flatMap(d => {
  if (d.name === "I-5 South") return [d, {x:6684,z:10849,name:"I-5 through"}, {x:7092,z:14712,name:"Palm interchange"}];
  if (d.name === "Silver Strand") return [d, {x:-372,z:4812,name:"North Strand"}];
  return [d];
});
const reach = 600;

// Use runs, never a city-sized bitmap. Coalesce adjacent cells in each
// row and connect only overlapping cells in successive rows (four-way).
function roadRuns(data, step) {
  const runs = data.slice(0,-1).split(";").map(raw => {
    if (!/^-?\d{1,7},-?\d{1,7},[1-9]\d{0,6}$/.test(raw)) throw Error("Invalid road overview.");
    const [row, x, length] = raw.split(",").map(Number);
    return { z:(row+.5)*step, left:(x+.5)*step, right:(x+length-.5)*step, links:[] };
  }).sort((a,b) => a.z-b.z || a.left-b.left);
  const merged = [];
  for (const run of runs) {
    const last = merged.at(-1);
    if (last && run.z === last.z && run.left <= last.right + step) last.right = Math.max(last.right,run.right);
    else merged.push(run);
  }
  let start = 0;
  for (const run of merged) {
    const above = run.z - step;
    while (merged[start].z < above || (merged[start].z === above && merged[start].right < run.left)) start++;
    for (let i=start; merged[i].z === above && merged[i].left <= run.right; i++) {
      const other = merged[i];
      run.links.push(other);
      other.links.push(run);
    }
  }
  return merged;
}

function nearest(runs, step, point) {
  let distance = Infinity, pick;
  for (const run of runs) {
    if (Math.abs(run.z - point.z) > reach) continue;
    const x = Math.max(run.left,Math.min(run.right,(Math.floor(point.x/step)+.5)*step));
    const d = Math.hypot(x-point.x,run.z-point.z);
    if (d <= reach && d < distance) { distance = d; pick = run; }
  }
  return { ...point, run:pick };
}

// Constrain each leg separately. A break cannot be hidden by going the
// long way around the loop. Consecutive legs share the same sampled cell.
function connected(a,b) {
  const left = Math.min(a.x,b.x)-reach, right = Math.max(a.x,b.x)+reach;
  const top = Math.min(a.z,b.z)-reach, bottom = Math.max(a.z,b.z)+reach;
  const seen = new Set([a.run]);
  for (const run of seen) {
    if (run === b.run) return true;
    for (const next of run.links) {
      if (next.z >= top && next.z <= bottom && next.right >= left && next.left <= right) seen.add(next);
    }
  }
  return false;
}

export function inspectPavement(overview) {
  if (!Array.isArray(overview) || overview.length !== 2 || ![2,4,8,16,32,64].includes(overview[0]) ||
      typeof overview[1] !== "string" || overview[1].length > 512*1024 || !overview[1].endsWith(";")) {
    throw Error("The installed road overview is unavailable.");
  }
  const [step, data] = overview, runs = roadRuns(data, step);
  const samples = windows.map(point => nearest(runs, step, point));
  const missing = samples.filter(p => !p.run).map(p => p.name);
  const gaps = [];
  let joined = 0;
  for (const [i,a] of samples.entries()) {
    const b = samples[(i+1)%samples.length];
    if (!a.run || !b.run) continue;
    if (connected(a,b)) joined++;
    else gaps.push(a.name+" → "+b.name);
  }
  return { step, total:samples.length, covered:samples.length-missing.length, joined, missing, gaps };
}
