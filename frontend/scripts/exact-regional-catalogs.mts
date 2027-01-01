import { deflateRawSync, inflateRawSync } from "node:zlib";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Plugin } from "vite";

const catalogs = new Set([
  "../../avenlab-server/src/assets/roads/road-colliders.json",
  "../../avenlab-server/src/assets/models/commercial-buildings.json",
].map(path => fileURLToPath(new URL(path, import.meta.url)).replaceAll("\\", "/")));

// The game and the inspection cameras share these baked surfaces with
// native collision. Pack their original JSON only for staging builds.
const palmSurfaces = new Set([
  "palmRainbow", "palmMain", "palmWalks", "palmLoop", "palmWest", "palmNorth", "palmMedians",
  "palmExit4", "palmExit4Paint",
  "palmStreets", "palmStation", "palmCrossing", "palmCycle", "bajaTrail",
].map(name => fileURLToPath(new URL(`../../avenlab-server/src/world/${name}.json`, import.meta.url)).replaceAll("\\", "/")));

// Palm Station's skyline uses both local and regional elevation grids.
// Keep the survey inputs intact, including all samples and attribution.
const reliefSurveys = new Set([
  "../src/worldBuilder/generation/miniSanDiegoSurvey.json",
  "../src/worldBuilder/generation/binationalSurvey.json",
  "../src/worldBuilder/roads/southBayRoadSections.json",
].map(path => fileURLToPath(new URL(path, import.meta.url)).replaceAll("\\", "/")));

// The model browser imports the complete pier and streetscape fit tables.
// Use the same lossless staging decoder, leaving authoring imports alone.
const modelFits = new Set([
  "../../avenlab-server/src/assets/models/times-square.json",
  "../../avenlab-server/src/assets/models/landing-stage-pier.json",
].map(path => fileURLToPath(new URL(path, import.meta.url)).replaceAll("\\", "/")));

/** Native JSON transforms can round decimal collider measurements before
 * emitting JavaScript. An exact f32 halfway value then hashes to the adjacent
 * float. Preserve the source text for the same JSON.parse used by Node and
 * network receipts; never relax the measured catalog fingerprints. */
export function exactRegionalCatalogs(): Plugin {
  let staging = false;
  return {
    configResolved(config) {
      staging = config.command === "build" && config.mode === "staging";
    },
    name: "exact-regional-catalogs",
    enforce: "post",
    transform(_code, id) {
      const path = id.replaceAll("\\", "/");
      if (!catalogs.has(path) && !(staging && (palmSurfaces.has(path) || reliefSurveys.has(path) || modelFits.has(path)))) return;
      const source = readFileSync(id, "utf8");
      JSON.parse(source);
      // Preserve every numeric token. The receiver counts uncompressed JS
      // bytes, including catalog literals, against its 512 MiB limit.
      if (staging) {
        const packed = deflateRawSync(source).toString("base64");
        if (inflateRawSync(Buffer.from(packed, "base64")).toString("utf8") !== source) {
          throw new Error("Catalog byte round trip failed");
        }
        if (packed.length < source.length) {
          return {
            code: `import { unpackCatalog } from "/src/assets/unpackCatalog.ts";
              export default unpackCatalog(${JSON.stringify(packed)});`,
            map: { mappings: "" },
          };
        }
      }
      return { code: `export default JSON.parse(${JSON.stringify(source)});`, map: { mappings: "" } };
    },
  };
}
