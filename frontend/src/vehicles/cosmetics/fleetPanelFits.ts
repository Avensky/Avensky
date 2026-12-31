import type { FleetPanelFit } from "./fleetPanelTypes.ts";
import { sportPanelFits } from "./sportPanelFits.ts";
import { suvPanelFits } from "./suvPanelFits.ts";
import { otherPanelFits } from "./otherPanelFits.ts";

const brz = "vec3(-position.x, position.y, -position.z - .0391)";
const camaro = "vec3(position.x + .0229, position.y, position.z)";

// Each binding is to a paint shell or a measured subset of that shell.
// Coordinates and masks are trusted shader source, never read from a save.
export const fleetPanelFits: Record<string, FleetPanelFit> = {
  ...sportPanelFits, ...suvPanelFits, ...otherPanelFits,
  camaro: {
    surfaces: [
      {mesh:"HOOD_2", material:"ext.001", vertices:674, indices:2292, coords:camaro, hood:true},
      // The blade and its two supports share this draw with the deck.
      // Use complete deck islands so raised spoilers keep the same boundary.
      {mesh:"TRUNK_WING", material:"ext.001", vertices:1003, indices:3336, coords:camaro,
        trunk:[[0,2],[27,132],[274,389],[457,570],[716,718],[743,802],[833,1002]]},
    ],
    hood:[1.454,.68,1.27,.80], trunk:[-2.08,.64,.55,1.022],
  },
  brz: {
    surfaces: [
      {mesh:"HOOD", material:"body", vertices:10056, indices:10062, coords:brz, hood:true},
      {mesh:"TRUNK", material:"body", vertices:4114, indices:4134, coords:brz, trunk:true},
      {mesh:"TRUNK_03", material:"body", vertices:1640, indices:2592, coords:brz, trunk:true},
      {mesh:"TRUNK_SPOILER", material:"body", vertices:2138, indices:2154, coords:brz, trunk:true},
    ],
    hood:[1.373,.61,1.10,.62], trunk:[-1.75,.54,.43,.795],
  },
  ae86: {
    surfaces: [{
      mesh:"Plane012_3", material:"Primary.002", vertices:16176, indices:88128, doorSplitIndices:77178,
      coords:"vec3(position.x + .0295, position.y, position.z)",
      hood:[[12908,14539]], trunk:[[14865,15667]],
    }],
    hood:[1.329,.60,1.12,.61], trunk:[-1.90,.56,.215,.81], rearLabel:"Hatch",
  },
};

export function panelFit(model: string): FleetPanelFit | undefined {
  return Object.hasOwn(fleetPanelFits, model) ? fleetPanelFits[model] : undefined;
}

// Keep only the measured paint meshes out of static merges which would
// reindex their vertices and move them into a different coordinate system.
export function panelMeshNames(model: string) {
  return panelFit(model)?.surfaces.map(s => s.mesh) ?? [];
}
