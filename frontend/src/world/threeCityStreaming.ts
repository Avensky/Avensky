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
  let buildingCount = 0;
  let fixtureCount = 0;
  for (const item of nearest) {
    if (item.asset.includes("-prop-")) {
      if (fixtureCount >= fixtures) continue;
      fixtureCount++;
    } else {
      if (buildingCount >= buildings) continue;
      buildingCount++;
    }
    chosen.push(item.id);
    if (buildingCount === buildings && fixtureCount === fixtures) break;
  }
  return chosen;
}
