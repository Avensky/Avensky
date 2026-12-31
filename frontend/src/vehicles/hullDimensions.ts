// Dimensions in metres. The visible Hawaii hull at the waterline is narrower than its collision box.
export const HULLS: Record<string, { hp: number; length: number; beam: number; waterlineBeam: number; angularDamping: number }> = {
  "hawaii-rescue": { hp: 6500, length: 154, beam: 24, waterlineBeam: 8.1, angularDamping: 0.09 },
  louisiana: { hp: 15000, length: 188.08, beam: 36.67, waterlineBeam: 33, angularDamping: 0.12 },
};
