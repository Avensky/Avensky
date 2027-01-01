import grid from "./coronadoStreetGrid.json" with { type: "json" };
import { buildCaysAlignment } from "./caysNorthAlignment.ts";
import { caysNorthGradeProfile } from "./caysNorthGrade.ts";
import { buildCoastalItineraries } from "./coastalItineraries.ts";
import { buildNetworkMovements, roundRoadTrace } from "./coronadoNetworkGeometry.ts";
import gradeData from "./coronadoStreetGrades.json" with { type: "json" };
import { roadGradeBreaks, roadGradeSources, roadGradeSpans, roadNavd88At } from "./coronadoStreetGrades.ts";

export const streetGrid = grid;
export type SurveyRoad = typeof grid.roads[number];
export type SurveyNode = typeof grid.nodes[number];
const distance = (a: number[], b: number[]) => Math.hypot(b[0] - a[0], b[1] - a[1]);

function stations(points: number[][]) {
  let station = 0;
  return points.map((point, i) => i === 0 ? 0 : station += distance(points[i - 1], point));
}

// Rounding changes the distance around a bend. Register each fitted point against
// its source trace so that a LiDAR hold or grade break stays at the surveyed place.
function sourceStation(point: number[], trace: number[][], at: number[], minimum: number) {
  let nearest = Infinity, station = minimum;
  for (let i = 1; i < trace.length; i++) {
    if (at[i] < minimum) continue;
    const a = trace[i - 1], b = trace[i], dx = b[0] - a[0], dz = b[1] - a[1];
    const len = at[i] - at[i - 1];
    if (len === 0) continue;
    const fraction = Math.max(0, (minimum - at[i - 1]) / len,
      Math.min(1, ((point[0] - a[0]) * dx + (point[1] - a[1]) * dz) / (len * len)));
    const gap = Math.hypot(point[0] - a[0] - dx * fraction, point[1] - a[1] - dz * fraction);
    if (gap < nearest) {
      nearest = gap;
      station = at[i - 1] + len * fraction;
    }
  }
  return station;
}

export function buildSurveyRoad(road: SurveyRoad) {
  const traceStations = stations(road.points);
  const lengthM = traceStations.at(-1)!;
  const line = roundRoadTrace(road.points);
  let last = 0;
  const fitStations = line.map((point, i) => {
    last = i === 0 ? 0 : i === line.length - 1 ? lengthM : sourceStation(point, road.points, traceStations, last);
    return last;
  });
  const cmEnd = Math.round(lengthM * 100) / 100;
  const exactEnd = (station:number) => station === cmEnd ? lengthM : station;
  const breaks = roadGradeBreaks(road.tlid).map(exactEnd);
  const allStations = [...new Set([...fitStations, ...breaks.filter(s => s >= 0 && s <= lengthM)])].sort((a,b) => a-b);
  let next = 1;
  const samples = allStations.map(s => {
    while (next < line.length - 1 && fitStations[next] < s) next++;
    const a = line[next - 1], b = line[next];
    const span = fitStations[next] - fitStations[next - 1];
    const t = span ? (s - fitStations[next - 1]) / span : 0;
    return {s, x:a[0] + t * (b[0]-a[0]), z:a[1] + t * (b[1]-a[1]), navd88:roadNavd88At(road.tlid,s === lengthM ? cmEnd : s) ?? null};
  });
  const gradeSpans = roadGradeSpans(road.tlid).map(([a,b]) => [exactEnd(a),exactEnd(b)] as const);
  const gradeSources=roadGradeSources(road.tlid);
  return {gradeSources, county:("county" in road ? road.county : undefined), tlid:road.tlid, from:road.from, to:road.to, name:road.name, region:road.region, structure:road.structure,
    access:road.access, lengthM, samples, gradeSpans};
}

export function buildCoronadoStreetNetwork() {
  const movements=buildNetworkMovements(grid);
  const alignment=buildCaysAlignment(grid);
  const caysPassage=alignment ? {...alignment,ground:{
    points:caysNorthGradeProfile("points",alignment.points),
    innerLane:caysNorthGradeProfile("innerLane",alignment.innerLane),
    outerLane:caysNorthGradeProfile("outerLane",alignment.outerLane),
  }} : null;
  const routes=buildCoastalItineraries(movements.turns,alignment);
  const inventory=new Map(movements.laneInventory.edges.map(e=>[e.tlid,e]));
  const codes:Record<string,(string|number)[]>=grid.county.countyRows;
  const directionField=grid.county.sourceFields.indexOf("ONEWAY");
  const sectionCandidates=grid.roads.flatMap(road=>{
    const section=inventory.get(road.tlid);
    if(section?.scope!=="one-way-facility" || section.throughTotal!==3 || road.access!=="dedicated-inventory" ||
        road.structure!=="surface-candidate" || !road.county?.segments.length) return [];
    // Coronado's published one-way pair. Require agreement at every county
    // segment and with the independently matched three-lane federal inventory.
    const east=road.name==="4th St"?1:road.name==="3rd St"?-1:0;
    const dx=road.points.at(-1)![0]-road.points[0][0];
    if(!east || Math.abs(dx)<1)return [];
    const direction=(dx*east>0?1:-1) as 1|-1;
    const aligned=road.county.segments.every(id=>{
      const code=codes[Math.abs(id)]?.[directionField];
      return (code==="F"?1:code==="T"?-1:0)*Math.sign(id)===direction;
    });
    if(!aligned)return [];
    return [{tlid:road.tlid,profile:"oneWayArterial" as const,direction,
      source:`FHWA HPMS 2023 ${section.objects.join(",")}; SanGIS ROADSEGID ${road.county.segments.map(Math.abs).join(",")}; Coronado Third/Fourth one-way pair`}];
  });
  return {version:1, routes, caysPassage, sectionCandidates, sources:grid.sources, county:grid.county, elevation:{reference:gradeData.reference,source:gradeData.source,statistics:gradeData.statistics}, frame:"Avensky native X east, Z south; heights NAVD88 in metres",
    roads:grid.roads.map(buildSurveyRoad), nodes:grid.nodes, ...movements};
}

// A datum tie is an operator input. A gap separates the usable pieces even if
// both abutments have valid heights. Only measured center guides are exported.
export function makeGradeGuides(roads: ReturnType<typeof buildSurveyRoad>[], navd88AtZero: number) {
  if (!Number.isFinite(navd88AtZero)) throw Error("Enter a finite NAVD88 elevation for world zero");
  return roads.flatMap(road => road.gradeSpans.flatMap(([start,end]) => {
    const guide = road.samples.filter(p => p.s >= start && p.s <= end && p.navd88 !== null)
      .map(p => [p.x, p.navd88! - navd88AtZero, p.z]);
    return guide.length >= 2 ? [{tlid:road.tlid, start, end, guide}] : [];
  }));
}
