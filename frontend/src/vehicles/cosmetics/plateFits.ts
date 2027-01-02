import { grSupraInstalled } from "../grSupraInstalled.ts";
// Measured in millimetres on the full-detail road models. Faces use the
// model's neutral frame. Slope is dz/dy, profile is the depth correction
// from centre to either edge in evenly spaced steps (curved holders).
type Face = {
  x: number; y: number; z: number; width: number; height: number;
  slope: number; profile?: readonly number[]; lateralSlope?: number;
};
function face(x: number, y: number, z: number, width: number, height: number,
  slope = 0, profile?: readonly number[]): Face {
  return { x, y, z, width, height, slope, profile };
}

function holder(mesh: string, vertices: number, indices: number, ...faces: Face[]) {
  return { mesh, vertices, indices, faces };
}

// Protect the exact primitive, including when its name does not mention
// plates. The Camaro and 1998 Supra have a recess in the bumper itself.
const fits: Record<string, ReturnType<typeof holder>[]> = {
  brz: [holder("TRUNK_LISENCE_PLATE", 202, 216, face(9.65, 667, -2025, 323, 157, .188))],
  camaro: [holder("REARBUMPER_2", 1181, 3672, face(-23, 625, -2402, 305, 151, .16))],
  ae86: [holder("Plane012_8", 1134, 1374, face(-29.25, 652.6, -2000.5, 283, 133, .161))],
  charger70: [holder("Interior_Geo_lodA003_9", 1868, 1977, face(0, -98.8, -2555, 307, 149, -.27))],
  skyline34: [holder("Object_1373001_16", 25, 84, face(0, -160.8, -2217.5, 294, 132, .454))],
  supra: grSupraInstalled
    ? [holder("SupraKit0_ManufacturerPlate_Geo_lodA_Kit0_Manufacturer_9f67058",
        110, 384, face(0, 586, -2078, 301, 147, .1885))]
    : [holder("tKit6_ManufacturerPlate_Geo_lodA_Kit6_ManufacturerPlate_Geo_lodA_Toyota_GRSupraTNR6_2020ManufacturerPlateG_Material",
    47, 192, face(0, 572, -2067, 300, 146, .144))],
  "supra-1998": [holder("bumper_r0001_3", 953, 4104, face(7, 452, -1726, 242, 120))],
  mini: [holder("TRIM_GEO_5", 600, 600,
    face(0, -.35, -1810.5, 510, 101, .172, [0, 7.8]),
    face(0, -279.45, 1935, 510, 101, -.012, [0, -7.7]))],
  cx30: [holder("bottom001_2", 83, 318,
    face(0, -78, -2063, 509, 93, .456),
    face(0, -462, 2120, 508, 104, 0, [0, -1, -4, -7, -11, -16, -22, -30, -37]))],
  fortuner: [
    holder("BODYWORK_GEO_14", 381, 1038, face(9, 58, -2320, 462, 110)),
    holder("TRIM_GEO_7", 21, 66, face(0, -395, 2402.5, 462, 111)),
  ],
  landcruiser: [holder("TRIM_GEO_12", 104, 264,
    face(-5.1, 88.5, -2398, 515, 115, .166), face(-5.1, -176, 2465, 515, 109, -.012))],
  sierra: [holder("TRIM_GEO_21", 447, 1332,
    face(0, -401, -2793, 293, 146), face(0, -428, 2902, 336, 154))],
  enforcer: [holder("Mesh020_6", 229, 687,
    face(0, 74.3, -2176, 300, 147, .15), face(0, -387, 2231, 300, 146, .175))],
  interceptor: [holder("Mesh083_18", 56, 132, face(0, -6.4, -2144, 460, 115))],
  timecar: [holder("Mesh046_19", 115, 408, face(0, 99.8, -2025, 296, 142, .229))],
};

// Device-local kits use measured mounts without expanding server save support.
const kitFits: typeof fits = {
  "review-wrx-sti-sti": [holder("Trunk", 2039, 11184, face(3.465, 940, -2245, 300, 148, .23))],
  "stage-nissan-gt-r-black-edition": [holder("Ultimatelod5", 308, 864,
    face(0, 638, -2295.5, 302, 150, .232), face(0, 444, 2317, 302, 151, -.022))],
  "review-camry-xv70-hybrid": [
    holder("Mesh085_4", 9196, 40173, face(-2.5, 803, -2404, 483, 113, .221)),
    holder("Mesh069_3", 18873, 63879, face(5, 453, 2400, 525, 129)),
  ],
  "review-fortuner-sigma4": [
    holder("Mesh038_1", 5867, 32367, face(8, 1035.5, -2348, 469, 118)),
    holder("Mesh105", 1507, 8358, face(-1, 583, 2380, 469, 118)),
  ],
  "review-land-cruiser-lc300-vxr": [
    holder("polySurface207", 383, 2160, face(0, 964.5, -2550.6, 497, 127, .094, [0, .6, 2.5])),
    holder("polySurface1496", 102, 540, face(0, 532.5, 2393, 497, 127, -.006, [0, -.6, -2.5])),
  ],
  "review-bmw-m3-e46-gtr-2005": [
    holder("mSM_RearKit_0000_001_SM_RearKit_0000_001_MAT_Details_MAT_046", 5679, 28392,
      face(0, 720, -2280.5, 300, 148, .255)),
  ],
  // The off-centre holder follows the angle of the rear bumper. Its far
  // edge sits 25 mm behind the near edge even with no vertical pitch.
  "review-wrangler-unlimited-rubicon-2013": [
    holder("car_suv_jeep_wrangler_rubicondetach_bumper_B_6_license_28adcfc", 212, 396,
      { ...face(322.8, 609, -2301.8, 288, 124), lateralSlope: .08746 }),
  ],
};

export function supportsLicensePlate(model: string) {
  return Object.hasOwn(fits, model);
}

export function plateHolders(model: string) {
  return supportsLicensePlate(model) ? fits[model] : Object.hasOwn(kitFits, model) ? kitFits[model] : [];
}
