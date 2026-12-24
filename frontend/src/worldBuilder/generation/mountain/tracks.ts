import type { V3 } from "../../document/layoutDocument.ts";
import { distance, railEdge } from "../linkCurves.ts";

export class TrackGeometryError extends Error {}

// Static screening lines for #542's pathProfile and crestIntrusion.
// Track width is horizontal. Elevation uses the perpendicular offset,
// not the longer distance from center to a corner's miter.
export function wheelTracks({ path, banks }: { path: readonly V3[]; banks: readonly number[] },
    trackWidthM: number) {
  if (!Number.isFinite(trackWidthM) || trackWidthM <= 0 || path.length < 2 ||
      banks.length !== path.length) throw Error("Invalid track controls");
  for (const [i, p] of path.entries()) {
    if (p.length !== 3 || !p.every(Number.isFinite) || !Number.isFinite(banks[i]) ||
        Math.abs(banks[i]) > 6 || (i && distance(path[i-1], p) < .001))
      throw Error("Invalid track station");
  }
  const extend = (p: V3, q: V3): V3 => [2*p[0]-q[0], p[1], 2*p[2]-q[2]];
  const extended = [extend(path[0], path[1]), ...path, extend(path.at(-1)!, path.at(-2)!)];
  return [-1, 1].map(side => {
    const offsetM = side * trackWidthM / 2;
    const track: V3[] = [];
    for (const [i, p] of path.entries()) {
      // railEdge's positive normal is opposite to easeProfile's.
      const q = railEdge(extended, i + 1, -side, trackWidthM);
      q[1] += offsetM * Math.tan(banks[i] * Math.PI / 180);
      if (!q.every(Number.isFinite)) throw new TrackGeometryError("Undefined track miter");
      if (i) {
        const a = path[i-1], b = track[i-1];
        const along = (p[0]-a[0])*(q[0]-b[0]) + (p[2]-a[2])*(q[2]-b[2]);
        if (along < .001 * distance(a, p)) throw new TrackGeometryError("Folded wheel track");
      }
      track.push(q);
    }
    return { offsetM, path: track };
  });
}
