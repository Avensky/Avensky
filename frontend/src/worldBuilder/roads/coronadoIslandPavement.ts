import { islandStreets, type IslandDirection } from "./coronadoIsland.ts";
import { gradedIslandRoute } from "./coronadoIslandGrade.ts";
import { buildStreetCorridor, type CorridorLeg } from "./streetCorridor.ts";

type Leg = [name:string, profile:CorridorLeg["profile"], end:string];
const toBridge:Leg[] = [
  ["Northbound Orange Avenue","urbanCarriageway","orange-4th"],
  ["Eastbound 4th Street","oneWayArterial","fourth-pomona-north"],
  ["4th Street at Glorietta","avenue","fourth-glorietta"],
  ["Bridge approach","oneWayArterial","bridge-landing"],
];
const fromBridge:Leg[] = [
  ["Island landing","oneWayArterial","fourth-glorietta"],
  ["4th Street at Glorietta","avenue","fourth-pomona-north"],
  ["Pomona Avenue","oneWayArterial","third-pomona"],
  ["Westbound 3rd Street","oneWayArterial","orange-3rd"],
  ["Southbound Orange Avenue","urbanCarriageway","orange-del-sol"],
];

// The county polylines describe carriageway centers. A directed test lane
// is offset inside its generated pavement. It must not move the whole road.
// These are editor-only section and grade estimates, not installed surfaces.
export function buildCoronadoIslandPavement(direction:IslandDirection) {
  const {mapped,points} = gradedIslandRoute(direction);
  let first = 0;
  const legs = (direction === "toBridge" ? toBridge : fromBridge).map(([name,profile,endId]) => {
    const stop = mapped.stops.find(s => s.id === endId)!;
    const last = mapped.points.indexOf(stop.point);
    const guide = points.slice(first,last+1);
    first = last;
    return {name,profile,guide,lane:profile === "oneWayArterial" ? 1 : 0};
  });
  const pavement = buildStreetCorridor(legs);
  // Resampling and turn rounding change station distances. Map each stop to
  // its closest station on the fitted path for the local pavement inspector.
  const samples = pavement.sections.flatMap(s => {
    let distance = s.startM;
    return s.guide.map(([x,,z],i) => {
      if (i) distance += Math.hypot(x-s.guide[i-1][0],z-s.guide[i-1][2]);
      return {x,z,distance};
    });
  });
  const stops = mapped.stops.map(s => {
    const [x,z] = s.point;
    const nearest = samples.reduce((a,b) =>
      (a.x-x)**2+(a.z-z)**2 <= (b.x-x)**2+(b.z-z)**2 ? a : b);
    return {...s,pavementM:nearest.distance};
  });
  return {...pavement,centered:true,direction,stops,streets:islandStreets,mappedLengthM:mapped.lengthM};
}
