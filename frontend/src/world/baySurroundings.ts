import type { LampSite } from "./bayLampInstances.ts";
import { buildBackdrop, reliefSampler } from "./regionalBackdrop.ts";
import { loganScenery } from "./loganScenery.ts";
import { bayStreetFurniture } from "./bayStreetFurniture.ts";

// Keep the same visible sector snapshot for terrain, street fixtures and
// bridge supports. The verified pavement remains owned by roadViewSurface.
export function baySurroundings(...args:[...Parameters<typeof buildBackdrop>,instances?:LampSite[],installed?:boolean]) {
  const [x,z,source,distant,_skyline,lower,instances,installed]=args;
  const sectors = [...source];
  const skyline = z < 5400 && x < 6400;
  const layers = buildBackdrop(x, z, sectors, distant, skyline, lower);
  if (skyline) layers.push(...loganScenery(x, z, sectors, distant, reliefSampler(layers[0].geometry),
    installed && instances ? {edge:()=>{},pier:()=>{}} : undefined));
  layers.push(...bayStreetFurniture(x, z, sectors, distant, instances,installed));
  return layers;
};
