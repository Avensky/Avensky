// Paint follows the catalog's full-detail shells. A matching name alone
// cannot authorize recoloring a replacement mesh or a traffic proxy.
export const PART_COLORS = [
  "leftDoorColor", "rightDoorColor", "frontBumperColor", "rearBumperColor", "mirrorCapsColor", "spoilerColor", "roofColor",
] as const;
export type PartColor = typeof PART_COLORS[number];
export type PartPaint = Partial<Record<PartColor, string>>;

type PartSurface = {
  color: PartColor;
  mesh: string;
  material: string;
  vertices: number;
  indices: number;
  mirrorVertices?: number;
  // Half-open vertex ranges for the roof skin within the full body shell.
  roof?: readonly [number, number][];
};

function shell(color: PartColor, mesh: string, material: string, vertices: number, indices: number,
  mirrorVertices?: number): PartSurface {
  return { color, mesh, material, vertices, indices, mirrorVertices };
}

const fits: Record<string, readonly PartSurface[]> = {
  brz: [
    { ...shell("roofColor", "Mesh75_body_0", "body", 14627, 14745),
      roof: [[50,58], [3904,3970], [5902,6614], [6707,6813], [12627,12705]] },
    shell("leftDoorColor", "Mesh140_body_0", "body", 1354, 1356),
    shell("leftDoorColor", "Mesh141_body_0", "body", 570, 582),
    shell("leftDoorColor", "Mesh149_body_0", "body", 1120, 1122),
    shell("rightDoorColor", "Mesh155_body_0", "body", 1354, 1356),
    shell("rightDoorColor", "Mesh156_body_0", "body", 754, 768),
    shell("rightDoorColor", "Mesh153_body_0", "body", 1120, 1122),
    shell("mirrorCapsColor", "Mesh143_body_0", "body", 258, 258),
    shell("mirrorCapsColor", "Mesh151_body_0", "body", 258, 258),
    shell("frontBumperColor", "Mesh191_body_0", "body", 10627, 10779),
    shell("rearBumperColor", "BUMPER_REAR", "body", 3576, 3612),
    shell("spoilerColor", "TRUNK_SPOILER", "body", 2138, 2154),
  ],
  camaro: [
    { ...shell("roofColor", "BODY", "ext.001", 3309, 10218), roof: [[627,743], [2196,2256]] },
    shell("leftDoorColor", "DOOR_LEFT", "ext.001", 682, 2172),
    shell("rightDoorColor", "DOOR_RIGHT", "ext.001", 694, 2172),
    shell("mirrorCapsColor", "MIRROR_LEFT", "ext.001", 344, 1182),
    shell("mirrorCapsColor", "MIRROR_RIGHT", "ext.001", 344, 1182),
    shell("frontBumperColor", "FRONT_BUMPER", "ext.001", 1816, 6114),
    shell("rearBumperColor", "REARBUMPER_2", "ext.001", 1181, 3672),
  ],
  "supra-1998": [
    { ...shell("roofColor", "body002_3", "wigeon", 6373, 20889), roof: [[6029,6126]] },
    // Each A80 door's first 515 vertices form a separate mirror housing.
    shell("leftDoorColor", "door_lf_ok001_3", "wigeon", 1305, 4527, 515),
    shell("rightDoorColor", "door_rf_ok001_3", "wigeon", 1305, 4527, 515),
    shell("frontBumperColor", "bumper_f0001_3", "wigeon", 1841, 7965),
    shell("rearBumperColor", "bumper_r0001_3", "wigeon", 953, 4104),
  ],
};

export function hasPartPaint(model: string) {
  return Object.hasOwn(fits, model);
}

export function partSurfaces(model: string) {
  return hasPartPaint(model) ? fits[model] : [];
}

export function partColors(model: string) {
  const surfaces = partSurfaces(model);
  return PART_COLORS.filter(key => surfaces.some(s => s.color === key || key === "mirrorCapsColor" && s.mirrorVertices));
}

export function normalizePartPaint(style?: PartPaint | null, model?: string): Required<PartPaint> {
  const allowed = model === undefined ? PART_COLORS : partColors(model);
  const result = {} as Required<PartPaint>;
  for (const key of PART_COLORS) {
    const color = style?.[key];
    result[key] = allowed.includes(key) && typeof color === "string" && /^#[\da-f]{6}$/i.test(color) ? color : "factory";
  }
  return result;
}
