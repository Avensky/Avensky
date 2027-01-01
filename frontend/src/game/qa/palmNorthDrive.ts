import junction from "../../../../avenlab-server/src/world/palmNorth.json" with { type: "json" };
import avenue from "../../../../avenlab-server/src/world/palmWest.json" with { type: "json" };

type Movement = "left" | "outsideLeft" | "straight";
const distance = (a: number[], b: number[]) => Math.hypot(a[0]-b[0], a[2]-b[2]);

// The same fixed guides supply the native grid and the hosted steering test.
// Uniform half-metre steps keep the steering lookahead and stop window in sync
// with Exit 5A. Preserve both endpoints, the elevation and each linear segment.
function sampleGuide(controls: number[][]) {
  if (controls.length < 3 || controls.some(p => p.length !== 3 || !p.every(Number.isFinite))) {
    throw Error("Invalid Palm Avenue guide.");
  }
  const stations = [0];
  for (let i=1; i<controls.length; i++) {
    const step = distance(controls[i-1], controls[i]);
    if (!(step > 0)) throw Error("Repeated point on the Palm Avenue guide.");
    stations.push(stations[i-1]+step);
  }
  const length = stations[stations.length-1], count = Math.ceil(length/.5);
  const points = [controls[0]];
  let j = 1;
  for (let i=1; i<count; i++) {
    const s = length*i/count;
    while (s > stations[j]) j++;
    const a = controls[j-1], b = controls[j];
    const t = (s-stations[j-1])/(stations[j]-stations[j-1]);
    points.push(a.map((v,k) => v+(b[k]-v)*t));
  }
  points.push(controls[controls.length-1]);
  return {points, count, length};
}

function cruiseRows(points: number[][], length: number) {
  const count = points.length - 1;
  return points.map((p,i) => {
    const runout = Math.max(0,(count-i)*length/count-6);
    return [p,null,Math.min(9,Math.max(2,Math.sqrt(3*runout)))] as const;
  });
}

export function avenueDrive(lane: "west" | "east") {
  if (lane !== "west" && lane !== "east") throw Error("Choose a Palm Avenue direction.");
  const {points, count, length} = sampleGuide(avenue.routes[lane]);
  const west = lane === "west", sign = west ? -1 : 1;
  const fork = points[west ? count : 0][0], bridge = points[west ? 0 : count][0];
  if (fork < 4150 || fork > 4350 || bridge < 7080 || bridge > 7140 ||
      points.some(([x],i) => i > 0 && (x-points[i-1][0])*sign <= 0)) {
    throw Error("Incomplete Palm Avenue guide between I-5 and the beach fork.");
  }
  const junctions = avenue.junctions.filter(({x}) => x >= fork && x <= bridge);
  if (!junctions.length) throw Error("Missing Palm Avenue intersections.");
  if (west) junctions.reverse();
  return {rows: cruiseRows(points,length), junctions, sign};
}

// The descending pair first absorbs the signal return. The left lane
// then joins I-5 and the right continues toward Main Street. Keep a
// full braking runout beyond the second taper for both staging drives.
export function flyoverDrive(lane: "flyoverLeft" | "flyoverRight") {
  if (lane !== "flyoverLeft" && lane !== "flyoverRight") throw Error("Choose a Palm flyover lane.");
  const {points, count, length} = sampleGuide(junction.routes[lane]);
  const start = points.findIndex(([, ,z]) => z <= 14440);
  const end = points.findIndex(([, ,z]) => z <= 14170);
  const crest = Math.max(...junction.span.map(([,y])=>y));
  if (points[0][0] >= 6760 || start < 1 || end <= start || count-end < 90 ||
      !points.slice(0,start).some(([x,y,z]) => x>7020 && z>14640 && Math.abs(y-crest)<.02) ||
      points.slice(start).some(([, ,z],i) => z >= points[start+i-1][2])) {
    throw Error("Incomplete climb, descent or I-5 North merge.");
  }
  return { rows: cruiseRows(points,length), signal: [start,end] as const };
}

export function northDrive(lane: Movement) {
  if (lane !== "left" && lane !== "outsideLeft" && lane !== "straight") throw Error("Choose an I-5 North movement.");
  const {points, count, length} = sampleGuide(junction.routes[lane]);

  // Bound the signal with the south curb, west turn tangent and north curb.
  // A through drive must continue beyond the intersection in the north lane.
  const straight = lane === "straight";
  const start = points.findIndex(([, ,z]) => z <= 14671.5);
  const end = points.findIndex(([x,,z],i) => i>start && (straight ? z <= 14647.5 : x <= 7143));
  if (start<40 || end-start<30 || count-end<40) throw Error("Incomplete I-5 North crossing or runout.");
  const pace = straight ? 7 : 4.5;
  const rows = points.map((p,i) => {
    const approach = Math.max(0,start-i,i-end)*length/count;
    const runout = Math.max(0,(count-i)*length/count-4);
    const speed = Math.min(9, Math.sqrt(pace**2+3*approach), Math.max(2,Math.sqrt(3*runout)));
    return [p,null,speed] as const;
  });
  return { rows, signal: [start,end] as const };
}
