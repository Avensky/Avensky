import type { LayoutObject } from "../worldBuilder/document/layoutDocument.ts";
import { smooth } from "./weather.ts";

/** Group tiles by mean level so a swell or crossing a tile seam never
 * changes the fog range. A raised pond cannot move the larger sea. */
export function waterDatum(waters: readonly LayoutObject[]) {
  const areas = new Map<number, number>();
  let level: number | null = null, largest = 0;
  for (const { position, size } of waters) {
    const y = Math.round((position[1] + size[1]) * 100) / 100;
    const area = (areas.get(y) ?? 0) + size[0] * size[2];
    areas.set(y, area);
    if (area > largest || (area === largest && level !== null && y < level)) {
      largest = area;
      level = y;
    }
  }
  return level;
}

/** Road-level fog stays dense. Climbing through the low layer reveals distant
 * landmarks, but rain still obscures the view at the crest. Clear-day fog
 * ends at the original distance to keep finite terrain and sea edges hidden. */
export function visibilityAt(
  y: number, datum: number | null, weather: { fog: number; rain: number; cloud: number },
  clearNear: number, clearFar: number, basin = 0, mist = 0,
) {
  const height = y - (datum ?? 0);
  const ridge = smooth(12, 40, height);
  const shore = datum === null ? 0 : smooth(0, 6, height);
  const low = weather.fog * (1 - ridge * (.55 - .45 * weather.rain));
  const ambient = low + (1 - low) * basin * weather.fog * .45;
  const haze = ambient + (1 - ambient)*mist;
  const near = (clearNear + 32 * shore + 120 * ridge) * (1 - ambient) + 12 * ambient;
  const far = clearFar * (1 - ambient) + (145 - 36 * basin) * ambient;
  // Combine inverse ranges so nearby spray is visible before the distant
  // atmospheric fog begins, even on a clear day at the elevated turnout.
  return {
    haze, cloud: weather.cloud, fog: weather.fog,
    near: near / (1 + near * mist / 2),
    far: far / (1 + far * mist / 75),
    horizonBand: .065 - .018 * shore - .023 * ridge,
  };
}
