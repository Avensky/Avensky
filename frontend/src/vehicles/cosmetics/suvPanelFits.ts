import type { FleetPanelFit } from "./fleetPanelTypes.ts";

// Inclusive vertex IDs from the full-detail, Y-up body meshes. On vertical
// hatches the illustration frames use clear painted space around the plate,
// while the base coat covers the full metal panel.
export const suvPanelFits: Record<string, FleetPanelFit> = {
  mini: {
    surfaces: [
      {
        mesh: "BODYWORK_GEO_1", material: "body", vertices: 19746, indices: 19746,
        coords: "position", hood: [[13806, 14645], [15792, 19745]], trunk: [[8982, 11321]],
      },
      {
        // Factory stripes are separate pieces of the bonnet skin. The rest
        // of this material belongs to the roof, mirrors and rear spoiler.
        mesh: "BODYWORK_GEO_2", material: "Roof", vertices: 5148, indices: 5148,
        coords: "position", hood: [[2586, 2933]],
      },
    ],
    hood: [1.39, .61, .815, -.084],
    trunk: [-.118, .51, .108, -.19],
    rearLabel: "Hatch", rearVertical: true,
  },
  cx30: {
    surfaces: [{
      mesh: "BODYWORK_MESH", material: "body", vertices: 40329, indices: 226536,
      coords: "position", hood: [[16083, 17368]], trunk: [[27829, 31447]],
    }],
    hood: [1.517, .675, .986, .003],
    trunk: [.086, .56, .16, -.20],
    rearLabel: "Hatch", rearVertical: true,
  },
  fortuner: {
    surfaces: [{
      mesh: "BODYWORK_GEO_2", material: "body", vertices: 13165, indices: 62196,
      coords: "vec3(position.x - .00155, position.y, position.z)",
      // The painted faces above and below the light bar are independent.
      hood: [[10612, 10985]], trunk: [[0, 110], [774, 974]],
    }],
    hood: [1.731, .70, 1.09, .078],
    trunk: [-.132, .575, .23, -.28],
    rearLabel: "Tailgate", rearVertical: true,
  },
  landcruiser: {
    surfaces: [{
      mesh: "BODYWORK_GEO_1", material: "body", vertices: 7451, indices: 25662,
      coords: "vec3(position.x + .00525, position.y, position.z)",
      hood: [[6459, 6839]], trunk: [[958, 1375], [1860, 2101]],
    }],
    hood: [1.787, .749, 1.09, .15],
    trunk: [-.106, .615, .25, -.25],
    rearLabel: "Tailgate", rearVertical: true,
  },
};
