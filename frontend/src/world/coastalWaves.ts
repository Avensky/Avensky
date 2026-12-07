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
