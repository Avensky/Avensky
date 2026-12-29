import junction from "../../../../avenlab-server/src/world/palmNorth.json" with { type: "json" };

type Movement = "left" | "outsideLeft" | "straight";
const distance = (a: number[], b: number[]) => Math.hypot(a[0]-b[0], a[2]-b[2]);

// The same fixed guides supply the native grid and the hosted steering test.
// Uniform half-metre steps keep the steering lookahead and stop window in sync
// with Exit 5A. Preserve both endpoints, the elevation and each linear segment.
export function northDrive(lane: Movement) {
  if (lane !== "left" && lane !== "outsideLeft" && lane !== "straight") throw Error("Choose an I-5 North movement.");
  const controls = junction.routes[lane];
  if (controls.length < 3 || controls.some(p => p.length !== 3 || !p.every(Number.isFinite))) {
    throw Error("Invalid I-5 North guide.");
  }
  const stations = [0];
  for (let i=1; i<controls.length; i++) {
    const step = distance(controls[i-1], controls[i]);
    if (!(step > 0)) throw Error("Repeated point on the I-5 North guide.");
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
