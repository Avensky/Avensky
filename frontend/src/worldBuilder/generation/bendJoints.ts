import type { LayoutObject, V3 } from "../document/layoutDocument.ts";
import { distance, railEdge } from "./linkCurves.ts";

/** Fit painted landscape slabs to their neighbors, including the first and
 * last sockets. The editing envelope still records the original lane run. */
export function fitBendJoints(roads: LayoutObject[], path: V3[], neighbors: [V3,V3]) {
  const extended = [neighbors[0], ...path, neighbors[1]];
  roads.forEach((road,i) => {
    const a = path[i], b = path[i+1], length = distance(a,b);
    const ux = (b[0]-a[0])/length, uz = (b[2]-a[2])/length;
    const axis = road.parts[0].rise ? 0 : 2;
    const span = road.size[axis], width = road.size[2-axis];
    // Project each miter onto this chord. Paint stops at its own miter,
    // while the rectangular floor must reach the outside of both corners.
    function shift(index: number, offset: number) {
      const edge = railEdge(extended,index+1,1,2*offset), p = path[index];
      return ux*(edge[0]-p[0]) + uz*(edge[2]-p[2]);
    }
    for (const part of road.parts) {
      const floor = part === road.parts[0];
      const offset = floor ? width/2 : part.position[2-axis]*width*(axis===0 ? -1 : 1);
      const from = shift(i,offset), to = shift(i+1,offset);
      // A small overlap covers floating-point error and the stripe width.
      const start = (floor ? -Math.abs(from) : from) - .02;
      const end = (floor ? Math.abs(to) : to) + .02;
      const center = (start+end)/2, run = length+end-start;
      part.size[axis] = run/span;
      part.position[axis] = center/span;
      if (axis === 0) {
        const grade = (b[1]-a[1])/length/road.size[1];
        part.rise = grade*run;
        part.position[1] += grade*center;
      }
    }
  });
}
