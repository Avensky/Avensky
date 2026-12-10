import { laneTurn } from "../src/navigation/lanes/drivingLanes.ts";
import { projectOpenRampTurn } from "./ramp-end-seam.mjs";

// A closure can renumber every following lane. Resolve the directed pair
// anew on the supplied driving map and require exactly one legal exit.
export function projectMappedRampTurn(mouths, request, map) {
  let turn;
  for (const lane of map.lanes) {
    if (lane.road !== request.from || lane.mode !== "road") continue;
    for (const index of lane.next) {
      const next = map.lanes[index];
      if (next?.road !== request.to || next.mode !== "road") continue;
      if (turn) throw Error("Ambiguous GPS ramp turn");
      turn = [lane, next];
    }
  }
  if (!turn) throw Error("Unavailable GPS ramp turn");
  const path = [turn[0].end, ...laneTurn(...turn)];
  return projectOpenRampTurn(mouths,request,path);
}
