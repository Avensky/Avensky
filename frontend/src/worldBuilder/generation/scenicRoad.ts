import { parseLayout, type V3, type WorldLayout } from "../document/layoutDocument.ts";
import { railCount } from "../fences/railRuns.ts";
import { excavateRoute, type RouteOptions } from "./excavation.ts";
import { paintHighway } from "./lakeAster.ts";
import { roadEdges } from "./roadEdges.ts";

export const scenicPresets = {
  sweep: { label: "Sweep", length: 120, bend: 60, grade: 4 },
  hillside: { label: "Hillside S", length: 180, bend: 60, grade: 6 },
  hairpin: { label: "Hairpin", length: 180, bend: 180, grade: 4 },
};
export type ScenicShape = keyof typeof scenicPresets;

const smooth = (t: number) => t*t*(3-2*t);
// Ease into a constant-curvature middle, then ease back out of the hairpin.
function hairpin(t: number): number {
  if (t > .5) return 1-hairpin(1-t);
  return (t < .25 ? 2*t*t : t-.125) / .75;
}

/** Integrate equal horizontal distances at sampled headings. The first and
 * last chords are level with the exact socket headings, even on a descent.
 * Normalize the ramp weights so the requested average grade fixes the rise. */
export function scenicPath(shape: ScenicShape, length: number, bend: number, origin: V3, yaw: number, grade: number) {
  const reverse = shape === "hillside";
  if (!Number.isFinite(yaw) || origin.some(n => !Number.isFinite(n))) throw Error("Use a finite entry point and heading");
  if (!Number.isFinite(length) || length < 48 || length > 384) throw Error("Use a scenic length of 48–384 m");
  if (!Number.isFinite(bend) || Math.abs(bend) > (reverse ? 90 : 180))
    throw Error(reverse ? "Use up to 90° per S bend" : "Use a turn of up to 180°");
  if (!Number.isFinite(grade) || Math.abs(grade) > 18) throw Error("Use a scenic average grade between −18% and 18%");
  // An odd count puts a chord at the S-curve's exact inflection heading.
  const samples = Math.max(12, Math.ceil(length / 5), Math.ceil(Math.abs(bend) * (reverse ? 2 : 1) / 4) + 1);
  const count = reverse && samples % 2 === 0 ? samples + 1 : samples;
  const weights = Array.from({length: count}, (_, i) => smooth(Math.min(1, 5*Math.min(i, count-1-i)/(count-1))));
  const rise = length * grade / 100 / weights.reduce((a,b) => a+b);
  // Leave a sub-micron margin for accumulated rounding at the 384 m cap.
  const step = Math.min(length, 384-1e-8) / count, points: V3[] = [[...origin]];
  for (let i = 0; i < count; i++) {
    const t = i/(count-1);
    const heading = shape === "hairpin" ? hairpin(t) : smooth(reverse ? 1-Math.abs(2*t-1) : t);
    const angle = (yaw + bend*heading) * Math.PI / 180;
    const [x,y,z] = points[i];
    points.push([x+step*Math.sin(angle), y+rise*weights[i], z+step*Math.cos(angle)]);
  }
  return points;
}

export function carveScenicRoad(doc: WorldLayout, options: RouteOptions) {
  if (!["road","tunnel","underpass"].includes(options.kind)) throw Error("Scenic bends need a driving route");
  // Fitted runs take the place of the generic straight barriers. Structural
  // walls and roof stay independent, so breaking a panel cannot open a bore.
  const result = excavateRoute(doc, {...options, rails: false});
  const old = new Set(doc.objects.map(o => o.id));
  const roads = result.doc.objects.filter(o => o.piece === "excavated-road" && !old.has(o.id));
  for (const road of roads) paintHighway(road, options.width);
  if (options.rails) {
    const width = options.width + 2*(options.shoulder ?? 0);
    const rails = roadEdges(options.points, width+.6, (side, i) => roads[i].id + (side < 0 ? "-rail-left" : "-rail-right"));
    result.doc.objects.push(...rails);
    result.shapes += railCount(rails);
  }
  // Include markings and rails in the same admission budget as the cut.
  result.doc = parseLayout(result.doc);
  return result;
}
