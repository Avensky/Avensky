import { retailHalls } from "../worldBuilder/generation/retailHalls.ts";
import type { LayoutObject } from "../worldBuilder/document/layoutDocument.ts";

export const SECTOR_SIZE = 160;
export const sectorAt = (position: number) => Math.floor(position / SECTOR_SIZE);

// Keep long bridge decks, curved terrain strips and corner buildings whenever
// either end enters the view. The server keeps the whole collision world active.
export function indexCitySectors(objects: LayoutObject[]) {
  const index = new Map<string, LayoutObject[]>();
  for (const object of objects) {
    const [x,,z] = object.position, [width,,depth] = object.size;
    const angle = object.yaw * Math.PI / 180;
    const cos = Math.abs(Math.cos(angle)), sin = Math.abs(Math.sin(angle));
    const halfX = (width*cos + depth*sin)/2, halfZ = (width*sin + depth*cos)/2;
    for (let col=sectorAt(x-halfX); col<=sectorAt(x+halfX); col++) {
      for (let row=sectorAt(z-halfZ); row<=sectorAt(z+halfZ); row++) {
        const key = col+","+row;
        const bucket = index.get(key);
        if (bucket) bucket.push(object);
        else index.set(key,[object]);
      }
    }
  }
  return index;
}

export function nearbyCityObjects(index: ReturnType<typeof indexCitySectors>, col: number, row: number, distance: number) {
  const radius = Math.ceil(distance / SECTOR_SIZE);
  const result = new Set<LayoutObject>();
  for (let x=col-radius; x<=col+radius; x++) {
    for (let z=row-radius; z<=row+radius; z++) {
      for (const object of index.get(x+","+z) ?? []) result.add(object);
    }
  }
  return Array.from(result);
}

// Building and street-equipment slots are separate so a lamp beside the car
// cannot evict the storefront on the opposite curb. Repeated GLBs share a scene.
export function detailedCityPlacements(
  nearest: ReadonlyArray<{ id: string; asset: string }>,
  quality: "fast" | "balanced" | "original",
  detail: "low" | "auto" | "high",
) {
  if (detail === "low") return [];
  const buildings = detail === "high" ? 12 : quality === "fast" ? 3 : 6;
  const fixtures = detail === "high" ? 3 : quality === "fast" ? 1 : 2;
  const chosen = [];
  const designs = new Set<string>();
  let buildingCount = 0;
  let fixtureCount = 0;
  for (const item of nearest) {
    if (item.asset.includes("-prop-")) {
      if (fixtureCount >= fixtures) continue;
      fixtureCount++;
    } else {
      if (buildingCount >= buildings * 3 || (!designs.has(item.asset) && designs.size >= buildings)) continue;
      designs.add(item.asset);
      buildingCount++;
    }
    chosen.push(item.id);
    if (buildingCount === buildings * 3 && fixtureCount === fixtures) break;
  }
  return chosen;
}

export const isCityBuilding = (asset?: string) =>
  Boolean(asset?.startsWith("tricities-") && !asset.includes("-prop-"));

const nativeLandmarks = new Set<string>(retailHalls.map(hall => hall.id));
export const isCitySkyline = (item: LayoutObject) => isCityBuilding(item.model?.asset) || nativeLandmarks.has(item.piece);

// Auto extends the cheap skyline independently of sidewalks, equipment and the
// full-art budget. A player's explicit distance remains a hard upper bound.
export function threeCityRanges(local: number, auto: boolean, touch: boolean, mapId?: string, aerial=false, streamed=false) {
  const regional = mapId==="binational_practice";
  const regionalReach = touch ? (aerial ? 3200 : 2000) : (aerial ? 8800 : 5600);
  const horizon = regional ? Math.min(regionalReach,streamed ? 4300 : Infinity)
    : mapId === "mini_san_diego" ? (touch ? 2300 : 6200) : (touch ? 1600 : 4000);
  const skyline = regional && auto ? horizon : !Number.isFinite(local) ? 6400 : auto ? horizon : local;
  const middle = Math.min(skyline, touch ? 340 : 650);
  return { skyline, middle, clip: skyline + SECTOR_SIZE * 2 };
}

export function visibleCityDistrict(
  localIndex: ReturnType<typeof indexCitySectors>, buildings: LayoutObject[],
  col: number, row: number, local: number, skyline: number,
) {
  const visible = new Set(nearbyCityObjects(localIndex, col, row, local));
  // Distance from the camera's entire cell to a building's bounding circle.
  // Only the skyline gets this extended reach, and its outer edge is in fog.
  const x = (col + .5) * SECTOR_SIZE, z = (row + .5) * SECTOR_SIZE;
  for (const building of buildings) {
    const dx = Math.max(0, Math.abs(x - building.position[0]) - SECTOR_SIZE / 2);
    const dz = Math.max(0, Math.abs(z - building.position[2]) - SECTOR_SIZE / 2);
    const radius = skyline + Math.hypot(building.size[0], building.size[2]) / 2;
    if (dx * dx + dz * dz <= radius * radius) visible.add(building);
  }
  return Array.from(visible);
}
