import { grSupraInstalled } from "../grSupraInstalled.ts";
import type { FleetPanelFit } from "./fleetPanelTypes.ts";

const factoryPaint = "Supra:Toyota_GRSupraV2TNR0_2021PaintTNR_Material1";
const supraPaint = "t:Toyota_GRSupraTNR6_2020PaintTNR_Material1";
const supraAxes = "vec3(position.x, -position.z, position.y)";
const a80Axes = "vec3(position.x - .00683, position.y, position.z)";

// Inclusive vertex ranges in the shipped full-detail meshes. Each boundary
// keeps complete triangles together, including across hard normal seams.
export const sportPanelFits: Record<string, FleetPanelFit> = {
  charger70: {
    surfaces: [{
      mesh: "Interior_Geo_lodA003_8", material: "Paint", vertices: 58184, indices: 75381,
      coords: "position", hood: [[9148, 13998]], trunk: [[2432, 8954]],
    }],
    // The blower occupies the centre of the bonnet. Keep the illustration
    // on the uninterrupted front section and above the recessed opening.
    hood: [2.246, .62, .54, .071],
    trunk: [-2.18, .62, .755, .246],
  },
  skyline34: {
    surfaces: [{
      mesh: "Object_1373001_17", material: "rNissan_SkylineGTRR34F2_1999Paint_Material1",
      vertices: 11926, indices: 40641, coords: "position",
      // The paired outer hood skins share a slot with the hinges and cowl.
      hood: [[2654, 2974]], trunk: [[6039, 6222], [11386, 11925]],
    }],
    hood: [1.553, .635, 1.20, .003],
    // The wing mounts occupy the middle of the lid. The print fits
    // between the rear window seal and the forward edge of each mount.
    trunk: [-1.758, .57, .219, .29],
  },
  // The factory donor separates both painted lids from the carbon lip,
  // glass, quarter panels and grilles. Use its original local panel axes.
  supra: grSupraInstalled ? {
    surfaces: [
      { mesh: "SupraHood0a_Paint_Geo_lodA_Hood0a_Paint_Geo_lodA_Toyot_799a048",
        material: factoryPaint, vertices: 6109, indices: 26202, coords: supraAxes, hood: true },
      { mesh: "SupraWing0a_Paint_Geo_lodA_Wing0a_Paint_Geo_lodA_Toyot_52bfe02",
        material: factoryPaint, vertices: 1174, indices: 6246, coords: supraAxes, trunk: true },
    ],
    hood: [1.312, .67, 1.27, .67],
    trunk: [-1.915, .495, .165, .88],
    rearLabel: "Hatch",
  } : {
    surfaces: [
      {
        mesh: "tHood6b_Paint_Geo_lodA_Hood6b_Paint_Geo_lodA_Toyota_GRSupraTNR6_2020PaintTNR_Material_002",
        material: supraPaint, vertices: 5622, indices: 24990, coords: supraAxes,
        hood: [[3472, 5621]],
      },
      {
        // The wing mesh also contains both rear quarters, the spoiler
        // uprights and badge. Only the welded deck and returns are painted.
        mesh: "tWing6a_Paint_Geo_lodA_Wing6a_Paint_Geo_lodA_Toyota_GRSupraTNR6_2020PaintTNR_Material_003",
        material: supraPaint, vertices: 3452, indices: 15789, coords: supraAxes,
        trunk: [[0, 211], [590, 797], [2234, 2989], [3407, 3451]],
      },
    ],
    hood: [1.322, .67, 1.27, .675],
    trunk: [-1.921, .495, .16, .91],
    rearLabel: "Hatch",
  },
  "supra-1998": {
    surfaces: [
      { mesh: "bonnet_ok001_1", material: "wigeon", vertices: 964, indices: 3222,
        coords: a80Axes, hood: [[100, 462]] },
      // The same material covers rear wiper parts and the high wing.
      // Keep the print on the sheet metal directly behind the glass.
      { mesh: "boot_ok001_2", material: "wigeon", vertices: 1935, indices: 7293,
        coords: a80Axes, trunk: [[1126, 1695]] },
    ],
    hood: [1.198, .51, .97, .49],
    trunk: [-1.451, .43, .105, .715],
    rearLabel: "Hatch",
  },
};
