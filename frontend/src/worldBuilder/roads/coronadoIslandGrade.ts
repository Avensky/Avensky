import type { V3 } from "../document/layoutDocument.ts";
import { coastHeight } from "../../world/regionalRelief.ts";
import { islandBoundDeck } from "./bridgeGrade.ts";
import bridgeSurvey from "./coronadoTrace.json" with {type:"json"};
import { buildCoronadoIslandRoute, type IslandDirection } from "./coronadoIsland.ts";

// Keep the two island grade hints tied to their own Strand and bridge ends.
// These public terrain estimates locate the native audit's search window.
export function gradedIslandRoute(direction:IslandDirection) {
  const mapped = buildCoronadoIslandRoute(direction);
  const start = mapped.points[0], end = mapped.points.at(-1)!;
  const deckHeight = islandBoundDeck(bridgeSurvey.bridge).at(-1)![1];
  const startHeight = direction === "toBridge" ? 1.15 : deckHeight;
  const endHeight = direction === "toBridge" ? deckHeight : 1.4;
  const startDelta = startHeight-coastHeight(...start), endDelta = endHeight-coastHeight(...end);
  const taper = (metres:number) => Math.max(0,1-metres/320)**2;
  let m = 0;
  const stations:number[] = [];
  const points:V3[] = mapped.points.map(([x,z],i) => {
    if (i) m += Math.hypot(x-mapped.points[i-1][0], z-mapped.points[i-1][1]);
    stations.push(m);
    return [x,coastHeight(x,z)+startDelta*taper(m)+endDelta*taper(mapped.lengthM-m),z];
  });
  return {mapped,points,stations};
}
