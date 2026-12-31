import type { LayoutObject, V3 } from "../document/layoutDocument.ts";
import { colliderBox } from "./excavation.ts";
import { railDamage } from "./harborPieces.ts";
import { railEdge } from "./linkCurves.ts";

// On an open end, extrapolate the last chord. A circuit may supply the
// approaching and departing points so the end miters match its neighbors.
const extend = (a: V3, b: V3): V3 => [2*a[0]-b[0], a[1], 2*a[2]-b[2]];

/** Width is measured between rail centerlines. Store a run per chord so
 * the editor and Rapier can fit independent panels up to 3.6 m long. */
export function roadEdges(path: V3[], width: number, key: (side: number, i: number) => string, neighbors?: [V3, V3]) {
  const rails: LayoutObject[] = [];
  const [before, after] = neighbors ?? [extend(path[0], path[1]), extend(path.at(-1)!, path.at(-2)!)];
  const extended = [before, ...path, after];
  for (const side of [-1, 1]) {
    const edge = path.map((_, i) => railEdge(extended, i + 1, side, width));
    for (let i = 0; i < edge.length - 1; i++) {
      rails.push(railChord(key(side,i),edge[i],edge[i+1]));
    }
  }
  return rails;
}

export function railChord(id:string, a:V3, b:V3) {
  const dx = b[0]-a[0], dz = b[2]-a[2];
  const rail = colliderBox(id, "highway-guardrail",
    [(a[0]+b[0])/2, (a[1]+b[1])/2, (a[2]+b[2])/2],
    [Math.hypot(dx,dz), 1.05, .4], "#9da9aa", -Math.atan2(dz,dx)*180/Math.PI);
  rail.parts[0].rise = (b[1]-a[1])/rail.size[1];
  rail.destruction = {...railDamage};
  return rail;
}
