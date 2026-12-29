import { buildBackdrop } from "./regionalBackdrop.ts";
import { loganScenery } from "./loganScenery.ts";
import { bayStreetFurniture } from "./bayStreetFurniture.ts";

// Keep the same visible sector snapshot for terrain, street fixtures and
// bridge supports. The verified pavement remains owned by roadViewSurface.
export const baySurroundings: typeof buildBackdrop = (x, z, source, distant) => {
  const sectors = [...source];
  const layers = buildBackdrop(x, z, sectors, distant);
  layers.push(...loganScenery(x, z, sectors, distant));
  layers.push(...bayStreetFurniture(x, z, sectors, distant));
  return layers;
};
