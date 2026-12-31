import { buildBackdrop, reliefSampler } from "./regionalBackdrop.ts";
import { loganScenery } from "./loganScenery.ts";
import { bayStreetFurniture } from "./bayStreetFurniture.ts";

// Keep the same visible sector snapshot for terrain, street fixtures and
// bridge supports. The verified pavement remains owned by roadViewSurface.
export const baySurroundings: typeof buildBackdrop = (x, z, source, distant, _skyline, lower) => {
  const sectors = [...source];
  const skyline = z < 5400 && x < 6400;
  const layers = buildBackdrop(x, z, sectors, distant, skyline, lower);
  if (skyline) layers.push(...loganScenery(x, z, sectors, distant, reliefSampler(layers[0].geometry)));
  layers.push(...bayStreetFurniture(x, z, sectors, distant));
  return layers;
};
