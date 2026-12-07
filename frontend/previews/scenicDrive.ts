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

export function scenicCourse(pieces: Map<number, LayoutObject>) {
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
  const course = pilotCourse({ points: points.map(([x,y,z]) => ({x,y,z})) });
  if (course.length <= 3) return;
  function lane(metres: number): V3 {
    const p = course.sample(metres);
    const before = course.sample(metres-2), after = course.sample(metres+2);
    const dx = after.x-before.x, dz = after.z-before.z, run = Math.hypot(dx,dz);
    const span = course.spans[course.spanIndex(metres)];
    const rightX = run > .001 ? -dz/run : (span.a.z-span.b.z)/Math.hypot(span.b.x-span.a.x,span.b.z-span.a.z);
    const rightZ = run > .001 ? dx/run : (span.b.x-span.a.x)/Math.hypot(span.b.x-span.a.x,span.b.z-span.a.z);
    return [p.x+1.65*rightX, p.y+1.36, p.z+1.65*rightZ];
  }
  // Keep some road ahead of the camera, including at the far end of a drive.
  const length = course.length-3;
  function station(metres: number): CameraStation {
    const at = Math.max(0, Math.min(length, metres));
    return { eye: lane(at), target: lane(Math.min(course.length, at+11)) };
  }
  return { length, station };
}
