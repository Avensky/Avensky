import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Plugin } from "vite";

const catalogs = new Set([
  "../../avenlab-server/src/assets/roads/road-colliders.json",
  "../../avenlab-server/src/assets/models/commercial-buildings.json",
].map(path => fileURLToPath(new URL(path, import.meta.url)).replaceAll("\\", "/")));

/** Native JSON transforms can round decimal collider measurements before
 * emitting JavaScript. An exact f32 halfway value then hashes to the adjacent
 * float. Preserve the source text for the same JSON.parse used by Node and
 * network receipts; never relax the measured catalog fingerprints. */
export function exactRegionalCatalogs(): Plugin {
  return {
    name: "exact-regional-catalogs",
    enforce: "post",
    transform(_code, id) {
      if (!catalogs.has(id.replaceAll("\\", "/"))) return;
      const source = readFileSync(id, "utf8");
      JSON.parse(source);
      return { code: `export default JSON.parse(${JSON.stringify(source)});`, map: { mappings: "" } };
    },
  };
}
