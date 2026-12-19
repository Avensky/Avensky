// Synthetic camera probes, all staged and installed trees unavailable.
// Mirror GeographicTrees selection while keeping authored order across species.
import { pathToFileURL } from "node:url";
import { geographicTreeDefinition } from "../../frontend/src/worldBuilder/generation/geographicTrees.ts";
import { nearestTrees } from "../../frontend/src/worldBuilder/scene/treeDetail.ts";
import { treeTiles } from "../../frontend/src/worldBuilder/scene/geographicTreeLod.ts";
import { portableStandCost } from "./portable_canopy_cost.mjs";
import lake from "../../avenlab-server/src/assets/blocks/lake_aster_colliders.json" with {type:"json"};
import city from "../../avenlab-server/src/assets/blocks/american_three_cities_colliders.json" with {type:"json"};

export function canopyCrossing(objects, eyes, mode, onStand) {
  if (!["desktop", "touch", "low"].includes(mode)) throw Error("Unknown detail mode");
  const low = mode === "low", touch = mode === "touch";
  const items = objects.filter(geographicTreeDefinition);
  if (!items.length) throw Error("No geographic trees");
  let near = [], middle = [], previous, last;
  return eyes.map(([x,y,z]) => {
    if (![x,y,z].every(Number.isFinite)) throw Error("Invalid camera position");
    if (!last || (last.x-x)**2 + (last.y-y)**2 + (last.z-z)**2 >= 4) {
      last = {x,y,z};
      near = low ? [] : nearestTrees(items, last, near);
      middle = nearestTrees(items, last, middle, low ? 60 : touch ? 95 : 175, 18, low ? 8 : touch ? 16 : 40);
    }
    // Near wins overlap. Retain the original middle list for the next frame.
    const tiers = items.map((_,i) => near.includes(i) ? "near" : middle.includes(i) ? "middle" : "rest");
    const counts = {near:0, middle:0, rest:0};
    const groups = new Map();
    let changed = 0;
    items.forEach((item,i) => {
      const tier = tiers[i], id = geographicTreeDefinition(item).id;
      if (previous && previous[i] !== tier) changed++;
      counts[tier]++;
      const key = id + ":" + tier;
      const batch = groups.get(key) ?? {id, tier, items:[]};
      batch.items.push(item);
      groups.set(key, batch);
    });
    previous = tiers;
    // Separate proxy components allocate independent geometry even when
    // touch maps both near and middle to the same middle canopy.
    const shapes = new Set();
    let geometryBytes = 0, repeatedGeometryBytes = 0, triangles = 0, capacity = 0, speciesTierTiles = 0;
    for (const {id, tier, items} of groups.values()) {
      const level = tier === "rest" ? "coarse" : tier === "near" && !touch ? "close" : "middle";
      const stand = portableStandCost(id, level, items.length, true);
      onStand?.({...stand, level, tier});
      const shape = id + ":" + level + ":" + stand.digest;
      if (shapes.has(shape)) repeatedGeometryBytes += stand.geometryBytes;
      shapes.add(shape);
      geometryBytes += stand.geometryBytes;
      triangles += stand.triangles;
      capacity += stand.capacity;
      speciesTierTiles += treeTiles(items).size;
    }
    return {eye:[x,y,z], counts, changed, batches:groups.size, speciesTierTiles,
      capacity, matrixBytes:capacity * 16 * Float32Array.BYTES_PER_ELEMENT,
      geometryBytes, repeatedGeometryBytes, triangles};
  });
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const report = {};
  for (const [map, boundary, y, z] of [[lake,192,6,4], [city,-480,2,-424]]) {
    const eyes = [-12,-2,2,12,2,-2,-12].map(dx => [boundary+dx,y,z]);
    report[map.map_id] = Object.fromEntries(["desktop","touch","low"].map(mode =>
      [mode, canopyCrossing(map.authored_layout.objects, eyes, mode)]));
  }
  console.log(JSON.stringify(report,null,2));
}
