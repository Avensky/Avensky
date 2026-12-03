import type { WorldSkyPreset } from "../store/world/worldStore.ts";
import { smooth, weatherSchedule } from "./weather.ts";

/** A quiet interval between the second front and the offshore cyclone.
 * All observers see the same sunset, even when one is still driving in fog. */
export function nightAt(preset: WorldSkyPreset, mapId: string | undefined, seconds: number) {
  if (preset === "starry_night") return 1;
  if (mapId !== "harbor_loop") return 0;
  const t = ((seconds % weatherSchedule) + weatherSchedule) % weatherSchedule;
  return smooth(420, 455, t) * (1 - smooth(505, 540, t));
}
