// Measured in millimetres on the full-detail road models. Faces use the
// model's neutral frame. Slope is dz/dy, profile is the depth correction
// from centre to either edge in evenly spaced steps (curved holders).
type Face = {
  x: number; y: number; z: number; width: number; height: number;
  slope: number; profile?: readonly number[];
  adapterDrop?: number;
  adapterDepth?: number;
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
  supra: [holder("tKit6_ManufacturerPlate_Geo_lodA_Kit6_ManufacturerPlate_Geo_lodA_Toyota_GRSupraTNR6_2020ManufacturerPlateG_Material",
    47, 192, face(0, 572, -2067, 300, 146, .144))],
  "supra-1998": [holder("bumper_r0001_3", 953, 4104, face(7, 452, -1726, 242, 120))],
  mini: [holder("TRIM_GEO_5", 600, 600,
    face(0, -.35, -1810.5, 510, 101, .172, [0, 7.8]),
    face(0, -279.45, 1935, 510, 101, -.012, [0, -7.7]))],
  cx30: [holder("bottom001_2", 83, 318,
    // Seat the taller face below the tailgate lip. Leave the original
    // artwork mask in its own recess and follow the slope on the adapter.
    { ...face(0, -78, -2063, 509, 93, .456), adapterDrop: 24 },
    // Extend the front bracket beyond the lower bumper return.
    { ...face(0, -462, 2120, 508, 104, 0, [0, -1, -4, -7, -11, -16, -22, -30, -37]), adapterDepth: 18 })],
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

export function supportsLicensePlate(model: string) {
  return model === "stage-supra-1998" || Object.hasOwn(fits, model);
}

export function plateHolders(model: string) {
  if (model === "stage-supra-1998") return fits["supra-1998"];
  return supportsLicensePlate(model) ? fits[model] : [];
}

// One rigid registration face. The vehicle-specific dimensions above describe
// the old artwork that must be covered, not a scale factor for the registration.
export const plateSizeMm = { width: 304.8, height: 152.4 } as const;
export function registrationFace(holder: Face): Face {
  const side = Math.sign(holder.z);
  const crown = Math.max(0, ...(holder.profile ?? []).map(d => side * d));
  const drop = holder.adapterDrop ?? 0;
  return face(holder.x, holder.y - drop, holder.z - holder.slope * drop + side * (crown + 3 + (holder.adapterDepth ?? 0)),
    plateSizeMm.width, plateSizeMm.height / Math.hypot(1, holder.slope), holder.slope);
}
