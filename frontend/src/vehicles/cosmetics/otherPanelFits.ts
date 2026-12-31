import type { FleetPanelFit } from "./fleetPanelTypes.ts";

// These full-detail meshes use metres, +Y up and +Z towards the nose.
// Each inclusive range set keeps the original indexed triangles intact.
export const otherPanelFits: Record<string, FleetPanelFit> = {
  sierra: {
    surfaces: [{
      mesh: "BODYWORK_GEO", material: "body", vertices: 18812, indices: 72105,
      coords: "position",
      hood: [[8307, 8309], [8316, 8325], [8550, 9456], [9472, 9476], [9485, 9525]],
      // Both outer sections of the folding gate, clear of the bed and badges.
      trunk: [
        [2779, 2781], [3636, 3712], [3722, 3796], [3815, 4022], [4067, 4391], [4579, 4737],
      ],
    }],
    hood: [2.283, .7, .94, .135],
    trunk: [.002, .68, .59, -.32],
    rearLabel: "Tailgate", rearVertical: true,
  },
  enforcer: {
    surfaces: [{
      mesh: "Mesh020_12", material: "livvery", vertices: 7588, indices: 24462,
      coords: "position",
      hood: [[1932, 2158]],
      trunk: [
        [7060, 7060], [7063, 7064], [7066, 7066], [7068, 7577], [7581, 7582], [7584, 7587],
      ],
    }],
    hood: [1.692, .416, .635, -.08],
    // Centre the illustration on the continuous strip behind the engine vents.
    trunk: [-1.923, .305, .306, .25],
    rearLabel: "Rear deck",
  },
  interceptor: {
    // The hood and engine cover share the livery mesh with the fenders,
    // roof and rear wing. Their vertices are interleaved across UV seams.
    surfaces: [{
      mesh: "Mesh083_6", material: "Livery", vertices: 11352, indices: 33126,
      coords: "position",
      hood: [
        [7197, 7222], [7703, 7703], [7706, 7706], [7736, 7741], [7743, 7743], [7791, 7797],
        [8004, 8032], [8205, 8219], [8221, 8222], [8237, 8247], [8359, 8367], [8408, 8408],
        [8410, 8413], [8415, 8416], [9166, 9166], [9168, 9174], [9176, 9176], [9457, 9457],
        [9459, 9460],
      ],
      trunk: [
        [3041, 3140], [3142, 3142], [3144, 3144], [3146, 3146], [3148, 3186], [3788, 3788],
        [3816, 3816], [3952, 3952], [3955, 3959], [3987, 3989], [3992, 3993], [3998, 3998],
        [4105, 4105], [4114, 4116], [4118, 4118], [4120, 4120], [4123, 4123], [4127, 4127],
        [4130, 4180], [4183, 4183], [4185, 4185], [4190, 4190], [4194, 4197], [4381, 4383],
        [4385, 4439], [4441, 4445], [4714, 4795], [5055, 5081], [5083, 5083], [5085, 5085],
        [5089, 5089], [5091, 5091], [5093, 5121], [5382, 5385], [5387, 5388], [5403, 5403],
        [5405, 5409], [5684, 5684], [5686, 5687], [5712, 5712], [5714, 5715],
      ],
    }],
    hood: [1.763, .388, .726, -.135],
    trunk: [-.861, .43, .715, .41],
    rearLabel: "Rear deck",
  },
  timecar: {
    surfaces: [
      {
        mesh: "Mesh046_18", material: "Time:BTTF_TimeMachine1_1985Paint_Material1",
        vertices: 2019, indices: 8775, doorSplitIndices: 6534, coords: "position", hood: [[1651, 1701]],
      },
      {
        // The exposed upper lip shares vertices with the tail lamp surround.
        // A fragment cut keeps the lower fascia and plate recess untouched.
        mesh: "Mesh046_17", material: "paint_2", vertices: 486, indices: 2244,
        coords: "position", trunk: "p.z < -1.87 && p.y > .18",
      },
    ],
    hood: [1.393, .64, 1.035, .012],
    trunk: [-1.949, .23, .123, .2],
    rearLabel: "Rear deck",
  },
};
