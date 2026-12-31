import type { LayoutObject } from "../worldBuilder/document/layoutDocument.ts";
import { weatherAt } from "./weather.ts";
import profile from "../../../avenlab-server/src/assets/harbor-waves.json" with { type: "json" };

// Integer cycles over four minutes keep phase continuous even on long-lived servers.
export const swells = profile.map(w => ({ ...w, omega: w.cycles * 2 * Math.PI / 240 }));

export const coastalWaterSegments = (tileCount: number) => Math.max(4, Math.min(80, Math.floor(Math.sqrt(96_000 / tileCount))));

export function swellHeight(x: number, z: number, seconds: number) {
  const t = seconds % 240;
  let height = 0;
  for (const wave of swells) {
    height += wave.amplitude * Math.sin(x * wave.kx + z * wave.kz + wave.phase - t * wave.omega);
  }
  return height * weatherAt(seconds, x, z).swell;
}

/** Barycentric samples of the native Pacific mesh. Each unique water corner needs one swell
 * evaluation per frame, shared by every foam vertex or kelp blade in its triangle. */
export function coastalWaveGrid(tileCount: number) {
  const segments = coastalWaterSegments(tileCount);
  const corners: number[] = [], weights: number[] = [], knots: [number, number][] = [];
  const ids = new Map<string, number>();
  function knot(tile: LayoutObject, i: number, j: number) {
    const key = tile.id + "/" + i + "/" + j;
    const known = ids.get(key);
    if (known !== undefined) return known;
    const id = knots.length;
    knots.push([tile.position[0] + (i / segments - .5) * tile.size[0],
      tile.position[2] + (j / segments - .5) * tile.size[2]]);
    ids.set(key, id);
    return id;
  }
  function sample(tile: LayoutObject | undefined, x: number, z: number, movement = 1) {
    if (!tile) {
      corners.push(0, 0, 0);
      weights.push(0, 0, 0);
      return;
    }
    const u = ((x - tile.position[0]) / tile.size[0] + .5) * segments;
    const v = ((z - tile.position[2]) / tile.size[2] + .5) * segments;
    const i = Math.min(segments - 1, Math.floor(u)), j = Math.min(segments - 1, Math.floor(v));
    const a = u - i, b = v - j;
    if (a + b <= 1) {
      corners.push(knot(tile, i, j), knot(tile, i + 1, j), knot(tile, i, j + 1));
      weights.push((1-a-b) * movement, a * movement, b * movement);
    } else {
      corners.push(knot(tile, i + 1, j + 1), knot(tile, i + 1, j), knot(tile, i, j + 1));
      weights.push((a+b-1) * movement, (1-b) * movement, (1-a) * movement);
    }
  }
  return { sample, corners, weights, knots };
}
