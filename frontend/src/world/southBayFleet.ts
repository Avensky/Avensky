import chart from "../../../avenlab-server/src/assets/south-bay-fleet.json" with {type:"json"};

export const bayFleet = chart.fleet;
export type BayVoyage = typeof bayFleet[number];
type Course = typeof chart.courses.shipping;
const courses: Record<string, Course> = chart.courses;
const routes = new Map(bayFleet.map(voyage => [voyage.id, voyage]));

export function bayVoyage(object: {id: string; piece: string}) {
  const route = routes.get(object.id);
  return route?.piece === object.piece ? route : undefined;
}

// Local X spans the channel and +Z follows its bearing. Heading uses the
// tangent, including the tight turn as each boat rounds the end of the oval.
export function bayPose(voyage: BayVoyage, seconds: number) {
  const c = courses[voyage.course];
  const t = 2 * Math.PI * ((seconds % c.period) / c.period + voyage.phase);
  const a = c.bearing * Math.PI / 180, cos = Math.cos(a), sin = Math.sin(a);
  const u = c.radii[0] * Math.cos(t), v = c.radii[1] * Math.sin(t);
  const du = -c.radii[0] * Math.sin(t), dv = c.radii[1] * Math.cos(t);
  return {x:c.center[0] + u*cos + v*sin, z:c.center[1] - u*sin + v*cos,
    yaw:Math.atan2(du*cos + dv*sin, dv*cos - du*sin)};
}
