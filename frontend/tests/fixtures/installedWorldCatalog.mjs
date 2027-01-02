import { readFile } from "node:fs/promises";

export function installedWorldCatalog() {
  return readFile(new URL("../../public/world-builder/catalog.json", import.meta.url), "utf8").catch(async error => {
    if (error.code !== "ENOENT") throw error;
    // Source-only checkouts ship the map index without the public world assets.
    // Feed the same map IDs through the live manifest parser and admission checks.
    const index = JSON.parse(await readFile(new URL("../../src/store/selection/generated/maps.json", import.meta.url), "utf8"));
    return JSON.stringify({ maps: index.map(({ id, name, desc }) => ({ map_id:id, name, desc, file:`${id}_colliders.json` })) });
  });
}
