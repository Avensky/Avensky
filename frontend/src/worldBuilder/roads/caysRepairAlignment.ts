import { buildCaysAlignment } from "./caysNorthAlignment.ts";
import survey from "./caysRepairSurvey.json" with { type: "json" };

type Grid = Parameters<typeof buildCaysAlignment>[0];
type CrossSection = {
  z: number;
  westX: number;
  dividerX: number;
  eastX: number;
  shoulderX: number | null;
  stationM: number;
};

const roundMetres = (value: number) => Math.round(value * 1000) / 1000;

function readSpan(span: (typeof survey.spans)[number]) {
  let station = span.station0M;
  const rows: CrossSection[] = [];
  for (const [z, westX, eastX, shoulderX] of span.sections) {
    if (z === null || westX === null || eastX === null || !Number.isFinite(z + westX + eastX) || eastX <= westX) {
      throw Error("Incomplete Coronado Bay Road pavement section");
    }
    if (shoulderX !== null && (!Number.isFinite(shoulderX) || shoulderX <= eastX)) {
      throw Error("Invalid measured shoulder");
    }
    const dividerX = roundMetres((westX + eastX) / 2);
    const previous = rows.at(-1);
    if (previous) {
      if (z >= previous.z) throw Error("Unordered northbound cross sections");
      station += Math.hypot(dividerX - previous.dividerX, z - previous.z);
    }
    rows.push({ z, westX, eastX, dividerX, shoulderX, stationM: roundMetres(station) });
  }

  const laneTrace = (fraction: number) => rows.map(row => [
    roundMetres(row.westX + (row.eastX - row.westX) * fraction), row.z,
  ]);
  const shoulderEdge = rows.every(row => row.shoulderX !== null)
    ? rows.map(row => [row.shoulderX!, row.z])
    : null;

  return {
    id: span.id,
    rows,
    points: laneTrace(0.5),
    innerLane: laneTrace(0.25),
    outerLane: laneTrace(0.75),
    westEdge: laneTrace(0),
    eastEdge: laneTrace(1),
    shoulderEdge,
    startM: rows[0].stationM,
    endM: rows.at(-1)!.stationM,
    p95EdgeResidualM: span.p95EdgeResidualM,
  };
}

// Distinct ribbons keep two unresolved junctions and grade-separated decks
// out of the collision bake. Only the final span has a surveyed shoulder.
export function buildCaysRepairAlignment(grid: Grid) {
  const previous = buildCaysAlignment(grid);
  if (!previous) return undefined;
  const spans = survey.spans.map(readSpan);
  for (const trace of ["points", "innerLane", "outerLane"] as const) {
    const last = previous[trace].at(-1)!;
    const next = spans[0][trace][0];
    if (Math.hypot(last[0] - next[0], last[1] - next[1]) > 0.002) return undefined;
  }
  return { version: survey.version, spans, holds: survey.holds, source: survey.source };
}
