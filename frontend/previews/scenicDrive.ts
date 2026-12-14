import type { LayoutObject, V3 } from "../src/worldBuilder/document/layoutDocument.ts";
import { excavationRun } from "../src/worldBuilder/generation/excavationProfile.ts";
import { pilotCourse } from "../src/navigation/lanes/lanePilot.ts";
import type { CameraStation } from "../src/worldBuilder/generation/geographicCamera.ts";

export function scenicRoutes(objects: LayoutObject[]) {
  const routes = new Map<string, { name: string; pieces: Map<number, LayoutObject> }>();
  for (const item of objects) {
    const match = /^([a-z0-9][a-z0-9_-]*)-road-(\d+)$/.exec(item.id);
    if (!match || item.piece !== "excavated-road") continue;
    const route = routes.get(match[1]) ?? { name: item.name, pieces: new Map<number, LayoutObject>() };
    route.pieces.set(Number(match[2]), item);
    routes.set(match[1], route);
  }
  return routes;
}

export function scenicCourse(pieces: Map<number, LayoutObject>, arrival?: V3, laneOffset=1.65) {
  const points: V3[] = [];
  for (let i = 0; i < pieces.size; i++) {
    const piece = pieces.get(i);
    const deck = piece && excavationRun(piece);
    if (!deck || ![...deck.a, ...deck.b].every(Number.isFinite) ||
        Math.hypot(deck.b[0]-deck.a[0], deck.b[2]-deck.a[2]) < .01) return;
    const last = points.at(-1);
    if (last && Math.hypot(last[0]-deck.a[0], last[1]-deck.a[1], last[2]-deck.a[2]) > .15) return;
    if (!last) points.push(deck.a);
    points.push(deck.b);
  }
  if (points.length < 2) return;
  if (arrival) points.push(arrival);
  const course = pilotCourse({ points: points.map(([x,y,z]) => ({x,y,z})) });
  if (course.length <= 3) return;
  function lane(metres: number): V3 {
    const p = course.sample(metres);
    const before = course.sample(metres-2), after = course.sample(metres+2);
    const dx = after.x-before.x, dz = after.z-before.z, run = Math.hypot(dx,dz);
    const span = course.spans[course.spanIndex(metres)];
    const rightX = run > .001 ? -dz/run : (span.a.z-span.b.z)/Math.hypot(span.b.x-span.a.x,span.b.z-span.a.z);
    const rightZ = run > .001 ? dx/run : (span.b.x-span.a.x)/Math.hypot(span.b.x-span.a.x,span.b.z-span.a.z);
    return [p.x+laneOffset*rightX, p.y+1.36, p.z+laneOffset*rightZ];
  }
  // Keep some road ahead of the camera, including at the far end of a drive.
  const length = course.length-3;
  function station(metres: number): CameraStation {
    const at = Math.max(0, Math.min(length, metres));
    return { eye: lane(at), target: lane(Math.min(course.length, at+11)) };
  }
  return { length, station };
}

/** Follow the northbound Shores road to the real junction, turn west, then
 * coast into the bluff turnout. Both ordinary road courses remain selectable. */
export function torreyCoastDrive(routes: ReturnType<typeof scenicRoutes>, objects: LayoutObject[]) {
  const campus=routes.get("sd-torrey"), bluff=routes.get("sd-torrey-scenic");
  const turnout=objects.find(o=>o.id==="sd-gliderport-overlook" && o.piece==="bluff-turnout");
  const turn=bluff?.pieces.get(0), fork=turn && excavationRun(turn)?.a;
  if (!campus || !bluff || !fork || !turnout) return;
  const legs=new Map<number,LayoutObject>();
  let found=false;
  for (let i=0; i<campus.pieces.size; i++) {
    const panel=campus.pieces.get(i), lane=panel && excavationRun(panel);
    if (!panel || !lane) return;
    legs.set(legs.size,panel);
    if (Math.hypot(lane.b[0]-fork[0],lane.b[1]-fork[1],lane.b[2]-fork[2]) < .15) { found=true; break; }
  }
  if (!found) return;
  for (let i=0; i<bluff.pieces.size; i++) {
    const panel=bluff.pieces.get(i);
    if (!panel) return;
    legs.set(legs.size,panel);
  }
  const [x,y,z]=turnout.position;
  const last=excavationRun(legs.get(legs.size-1)!);
  if (!last || Math.hypot(x-last.b[0],z-last.b[2]) > 15) return;
  return scenicCourse(legs,[x,y+turnout.size[1],z]);
}
