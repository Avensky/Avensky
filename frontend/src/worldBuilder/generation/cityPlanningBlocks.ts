// San Diego Downtown Community Plan, §1.2 and §5.1. Dimensions describe
// Horton's typical historic plat. Broadway and Market have wider rights-of-way.
export const hortonPlat = {
  name: "Horton’s Addition",
  blockWidthFt: 200,
  blockDepthFt: 300,
  lotFrontageFt: 50,
  lotDepthFt: 100,
  rightOfWayFt: 80,
  source: "https://www.sandiego.gov/sites/default/files/2026-06/dcp-2026-clean-facing-page-version-may26.pdf#page=9",
} as const;

type PlanRect = { id: string; x: number; z: number; width: number; depth: number };
type Parcel = PlanRect & { blockId: string; frontage: "west" | "east" };
type Point = [number, number];
type Street = { id: string; from: Point; to: Point; width: number };
type PlanOptions = { columns?: number; rows?: number; blockScale?: number; streetScale?: number };

// X increases east, Z south. The sample is centred on the origin. Its outer
// footprint includes the complete perimeter right-of-way. No alleys are added.
export function hortonBlockPlan({ columns = 2, rows = 2, blockScale = 1, streetScale = 1 }: PlanOptions = {}) {
  if (![columns, rows].every(n => Number.isSafeInteger(n) && n > 0) || columns * rows > 1024) {
    throw new RangeError("Choose positive row and column counts for a study of up to 1,024 blocks.");
  }
  if (![blockScale, streetScale].every(scale => Number.isFinite(scale) && scale > 0)) {
    throw new RangeError("Block and street scales must be finite and positive.");
  }
  const metresPerFoot = 0.3048;
  const blockWidth = hortonPlat.blockWidthFt * metresPerFoot * blockScale;
  const blockDepth = hortonPlat.blockDepthFt * metresPerFoot * blockScale;
  const rightOfWay = hortonPlat.rightOfWayFt * metresPerFoot * streetScale;
  const lotFrontage = hortonPlat.lotFrontageFt * metresPerFoot * blockScale;
  const lotDepth = hortonPlat.lotDepthFt * metresPerFoot * blockScale;
  const xPitch = blockWidth + rightOfWay;
  const zPitch = blockDepth + rightOfWay;
  const blocks: PlanRect[] = [], parcels: Parcel[] = [], streets: Street[] = [];
  const corner = (col: number, row: number): Point => [(col - columns / 2) * xPitch, (row - rows / 2) * zPitch];

  for (let row = 0; row <= rows; row++) {
    for (let col = 0; col <= columns; col++) {
      const from = corner(col, row);
      if (col < columns) streets.push({ id: 'cross-' + row + '-' + col, from, to: corner(col + 1, row), width: rightOfWay });
      if (row < rows) streets.push({ id: 'avenue-' + col + '-' + row, from, to: corner(col, row + 1), width: rightOfWay });
      if (col === columns || row === rows) continue;
      const x = from[0] + xPitch / 2, z = from[1] + zPitch / 2;
      const blockId = 'block-' + row + '-' + col;
      blocks.push({ id: blockId, x, z, width: blockWidth, depth: blockDepth });
      for (const frontage of ["west", "east"] as const) {
        const parcelX = x + (frontage === "west" ? -lotDepth / 2 : lotDepth / 2);
        for (let lot = 0; lot < hortonPlat.blockDepthFt / hortonPlat.lotFrontageFt; lot++) {
          parcels.push({ id: blockId + '-' + frontage + '-' + lot, blockId, frontage, x: parcelX,
            z: z - blockDepth / 2 + (lot + 0.5) * lotFrontage, width: lotDepth, depth: lotFrontage });
        }
      }
    }
  }
  return { blocks, parcels, streets, width: columns * xPitch + rightOfWay, depth: rows * zPitch + rightOfWay };
}
