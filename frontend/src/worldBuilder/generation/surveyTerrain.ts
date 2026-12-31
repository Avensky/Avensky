/** WorldCover 95 (mangroves) uses reserved nibble 15 beside the decade codes. */
export function unpackWorldCover(sample: number): number {
  const code = sample & 15;
  return code === 15 ? 95 : code * 10;
}

type Survey = {
  columns: number; rows: number; elevationMetresInt16LE: string[]; marineFractionAndCover: string[];
};
type Bounds = {west:number;east:number;north:number;south:number};

export function surveyTerrain(survey: Survey, geoBounds: Bounds, elevationScale: number) {
  const geoGrid = { columns: survey.columns, rows: survey.rows,
    dx: (geoBounds.east - geoBounds.west) / survey.columns,
    dz: (geoBounds.south - geoBounds.north) / survey.rows };

  const { columns, rows, dx, dz } = geoGrid;
  const heights = new Float32Array(columns * rows);
  const landClasses = new Uint8Array(columns * rows);
  for (let j = 0; j < rows; j++) {
    const elevations = atob(survey.elevationMetresInt16LE[j]);
    const cover = atob(survey.marineFractionAndCover[j]);
    for (let i = 0; i < columns; i++) {
      const index = j * columns + i;
      const bits = elevations.charCodeAt(2 * i) | elevations.charCodeAt(2 * i + 1) << 8;
      const signedMetres = bits >= 32768 ? bits - 65536 : bits;
      const classified = cover.charCodeAt(i);
      const waterFraction = (classified >> 4) / 15;
      landClasses[index] = unpackWorldCover(classified);
      // The survey gives topography on land. The offshore bed is an authored
      // three-metre shelf. Coastal samples taper to the zero-height water plane.
      heights[index] = waterFraction < 0.5
        ? Math.max(0.55, signedMetres * elevationScale) * (1 - 2 * waterFraction)
        : -3 * (2 * waterFraction - 1);
    }
  }

  /** Bilinear interpolation of cell-centred samples. Boundary queries clamp to the last sample. */
  function ground(x: number, z: number): number {
    const u = Math.max(0, Math.min(columns - 1, (x - geoBounds.west) / dx - 0.5));
    const v = Math.max(0, Math.min(rows - 1, (z - geoBounds.north) / dz - 0.5));
    const i = Math.floor(u), j = Math.floor(v);
    const right = Math.min(i + 1, columns - 1), bottom = Math.min(j + 1, rows - 1);
    const tu = u - i, tv = v - j;
    const a = heights[j * columns + i] * (1 - tu) + heights[j * columns + right] * tu;
    const b = heights[bottom * columns + i] * (1 - tu) + heights[bottom * columns + right] * tu;
    return a * (1 - tv) + b * tv;
  }

  function waterAt(x: number, z: number): boolean {
    return ground(x, z) < 0;
  }

  /** ESA WorldCover 2021 class code, including 50 for built-up and 80 for water. */
  function landCoverAt(x: number, z: number): number {
    const i = Math.max(0, Math.min(columns - 1, Math.floor((x - geoBounds.west) / dx)));
    const j = Math.max(0, Math.min(rows - 1, Math.floor((z - geoBounds.north) / dz)));
    return landClasses[j * columns + i];
  }
  return { geoGrid, ground, waterAt, landCoverAt };
}
