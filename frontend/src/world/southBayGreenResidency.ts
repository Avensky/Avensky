import { createContext } from "react";
import type { LayoutObject } from "../worldBuilder/document/layoutDocument.ts";
import { southBayGreenBindings, southBayGreenSource } from "../worldBuilder/generation/southBayGreen.ts";
import { isRegionalLand, isRegionalWater } from "./regionalSurfaceGeometry.ts";

/** Broad survey land is drawn by MiniSanDiegoSurface, outside LayoutInstances.
 * Pass its actual nearby owners to the same vegetation layer; never a second
 * hidden terrain copy or a global field of plants. */
export const SouthBayGroundContext = createContext<LayoutObject[]>([]);
const owners = new Set(southBayGreenBindings.owners.map(owner => owner.id));
export const southBayBroadGround = (objects: LayoutObject[]) => objects.filter(item => {
  if (owners.has(item.id) && isRegionalLand(item)) return true;
  if (!isRegionalWater(item)) return false;
  const [west,north,east,south]=southBayGreenSource.bounds,[x,,z]=item.position,[w,,d]=item.size;
  return x+w/2>=west && x-w/2<=east && z+d/2>=north && z-d/2<=south;
});
