import { pacificSunset } from "./pacificSunset.ts";

type SunObject = { id: string; piece?: string };

export type SunWorld = {
  map_id?: string;
  regional_manifest?: { world_id: string };
  authored_layout?: {
    valley?: { version: number };
    objects?: readonly SunObject[];
  };
};

const length = Math.hypot(-120, 180, -80);
export const daytimeSun = [-120 / length, 180 / length, -80 / length] as const;
const duskLength = Math.hypot(-120, 9, 15);
const duskSun = [-120 / duskLength, 9 / duskLength, 15 / duskLength] as const;
const clamp = (value: number) => Math.max(0, Math.min(1, value));
const admittedRivers = new WeakMap<readonly SunObject[], boolean>();

/** Authored scenic routes share the existing western golden hour. A map ID
 * alone never opts another road test or coastal district into that cycle. */
export function scenicSunWorld(map: SunWorld | null | undefined) {
  if (map?.map_id === "mini_san_diego") return true;
  if (map?.map_id === "coastal_district") {
    if (map.authored_layout?.valley?.version === 1) return true;
    // Admission retains generated geometry but strips the editor-only recipe.
    // Require all three River Valley families, including their actual kinds.
    const objects = map.authored_layout?.objects;
    if (!objects) return false;
    const cached = admittedRivers.get(objects);
    if (cached !== undefined) return cached;
    const river = objects.some(object => /^vale-road-\d+$/.test(object.id) && object.piece === "excavated-road")
      && objects.some(object => /^vale-water-\d+$/.test(object.id)
        && (object.piece === "excavated-water" || object.piece === "coastal-water-visual"))
      && objects.some(object => /^vale-sector-\d+$/.test(object.id) && object.piece === "terrain-grid");
    // Runtime layout snapshots are immutable; avoid scanning them every frame.
    admittedRivers.set(objects, river);
    return river;
  }
  if (map?.map_id !== "road_precision") return false;
  if (map.regional_manifest?.world_id === "avensky-u4-coastal-route-pilot") return true;
  // Editable coastal copies intentionally omit the sealed regional manifest.
  const objects = map.authored_layout?.objects;
  return !!objects?.some(object => object.id === "u4-coastal-road-bluffs")
    && objects.some(object => object.id === "u4-coastal-road-hillside");
}

/** The sun is a shared celestial direction, independent of the observer's
 * local rain. Cloud cover changes its visibility and colour, never its angle. */
export function worldSun(map: SunWorld | null | undefined, seconds: number, cloud = 0, night = 0) {
  const darkness = clamp(night), cover = clamp(cloud);
  const sunset = pacificSunset(map?.map_id, seconds, scenicSunWorld(map)) * (1 - darkness);
  const x = daytimeSun[0] + (duskSun[0] - daytimeSun[0]) * sunset;
  const y = daytimeSun[1] + (duskSun[1] - daytimeSun[1]) * sunset;
  const z = daytimeSun[2] + (duskSun[2] - daytimeSun[2]) * sunset;
  const magnitude = Math.hypot(x, y, z);
  return {
    direction: [x / magnitude, y / magnitude, z / magnitude] as [number, number, number],
    sunset,
    warmth: sunset * (1 - cover),
    visibility: (1 - darkness) * (1 - cover) ** 3,
  };
}

export type WorldSun = ReturnType<typeof worldSun>;

/** Keep lens ghosts out of the economical and reduced-motion profiles.
 * The real sun disc, sunlight and cast shadows do not depend on this effect. */
export function sunFlareStrength(sun: WorldSun, options: {
  quality: string; lowDetail: boolean; reducedMotion: boolean; submerged: boolean;
}) {
  if (options.quality === "fast" || options.lowDetail || options.reducedMotion || options.submerged) return 0;
  return sun.visibility * (.12 + .12 * sun.warmth);
}
