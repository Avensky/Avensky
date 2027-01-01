import { readFileSync } from "node:fs";
import grid from "./src/worldBuilder/roads/coronadoStreetGrid.json" with { type: "json" };
import { buildCaysAlignment } from "./src/worldBuilder/roads/caysNorthAlignment.ts";
import { caysNorthHeightAt, caysNativeSearchDatumM } from "./src/worldBuilder/roads/caysNorthGrade.ts";

export function caysDriveGuide(lane) {
  if (lane !== "inner" && lane !== "outer") throw Error("Choose the inner or outer northbound lane");
  const alignment = buildCaysAlignment(grid);
  if (!alignment) throw Error("Registered Cays source roads have changed");
  const key = lane + "Lane";
  const points = alignment[key];
  let station = 0;
  const guide = points.map(([x, z], i) => {
    if (i) station += Math.hypot(x - points[i - 1][0], z - points[i - 1][1]);
    const height = caysNorthHeightAt(key, points, station);
    if (!Number.isFinite(height)) throw Error("Missing Cays elevation control");
    return [x, height - caysNativeSearchDatumM, z];
  });
  return { approach: "cays-nb-" + lane, sections: [{ name: "Cays northbound " + lane, guide }] };
}

// A private room's native log can contain its triangle coordinates. Return
// only the support counts and closed-set outcome for this specific public guide.
export function verifyCaysDrive(lane, log) {
  const expected = caysDriveGuide(lane);
  const summaries = log.match(/^test result: .*$/gm) ?? [];
  if (summaries.length !== 1 || !/^test result: ok\. 1 passed; 0 failed;/.test(summaries[0])) {
    throw Error("Cays native audit did not finish");
  }
  const lines = log.split(/\r?\n/).filter(s => s.startsWith("Cays lane="));
  const match = lines.length === 1 && /^Cays lane=(cays-nb-inner|cays-nb-outer) samples=(\d+) four_wheel=(\d+) reviewed_rejected=(\d+) unreviewed=(\d+) drive=(passed|held|failed)$/.exec(lines[0]);
  if (!match || match[1] !== expected.approach) throw Error("Unexpected Cays lane receipt");
  const samples = Number(match[2]);
  const supported = Number(match[3]);
  const rejected = Number(match[4]);
  const unavailable = Number(match[5]);
  const outcome = match[6];
  const guide = expected.sections[0].guide;
  // Match the native f32 half-metre subdivision used by the four-wheel probes.
  let count = 1;
  for (let i = 1; i < guide.length; i++) {
    const dx = Math.fround(guide[i][0]) - Math.fround(guide[i-1][0]);
    const dz = Math.fround(guide[i][2]) - Math.fround(guide[i-1][2]);
    count += Math.ceil(2 * Math.fround(Math.hypot(dx, dz)));
  }
  if (samples !== count || supported + rejected + unavailable !== samples || (outcome === "held") !== (samples > supported)) {
    throw Error("Inconsistent Cays contact counts");
  }
  if (outcome === "failed") throw Error("All stations support four wheels but the driven Cays lane failed");
  return lines[0];
}

if (import.meta.main) {
  const [lane, logFile] = process.argv.slice(2);
  console.log(logFile ? verifyCaysDrive(lane, readFileSync(logFile, "utf8")) : JSON.stringify(caysDriveGuide(lane)));
}
