import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { deflateRawSync } from "node:zlib";
import type { Plugin } from "vite";

const frontendImporter = fileURLToPath(new URL("../vite.config.ts", import.meta.url));
const packedInflater = "virtual:exact-regional-inflate";
const catalogs = new Set([
  "../../avenlab-server/src/assets/roads/road-colliders.json",
  "../../avenlab-server/src/assets/models/commercial-buildings.json",
].map(path => fileURLToPath(new URL(path, import.meta.url)).replaceAll("\\", "/")));

// Keep small catalogs simple. Large measured catalogs can be several MiB
// after Vite emits them as strings. The staging receiver counts uncompressed
// archive members, so encode the original UTF-8 bytes losslessly at build time.
export const EXACT_REGIONAL_PACK_THRESHOLD = 1024 * 1024;
export function packExactRegionalCatalog(source: string) {
  return deflateRawSync(Buffer.from(source, "utf8")).toString("base64");
}

/** Native JSON transforms can round decimal collider measurements before
 * emitting JavaScript. An exact f32 halfway value then hashes to the adjacent
 * float. Preserve the source text for the same JSON.parse used by Node and
 * network receipts; never relax the measured catalog fingerprints.
 * Only the large release module changes representation, not its values or
 * import path. Dev keeps the direct source text and both paths parse it once. */
export function exactRegionalCatalogs(): Plugin {
  let release = false;
  return {
    name: "exact-regional-catalogs",
    enforce: "post",
    configResolved(config) {
      release = config.command === "build";
    },
    async resolveId(id) {
      // The source JSON is in the Rust tree, outside frontend/node_modules.
      // Resolve the existing dependency from the frontend with Vite's normal
      // browser conditions instead of hard-coding a Node package entry.
      if (id === packedInflater) return this.resolve("fflate", frontendImporter, { skipSelf: true });
    },
    transform(_code, id) {
      if (!catalogs.has(id.replaceAll("\\", "/"))) return;
      const source = readFileSync(id, "utf8");
      JSON.parse(source);
      if (release && Buffer.byteLength(source, "utf8") >= EXACT_REGIONAL_PACK_THRESHOLD) {
        const packed = packExactRegionalCatalog(source);
        return { code: `import { inflateSync } from "${packedInflater}";
const encoded = atob(${JSON.stringify(packed)});
const bytes = new Uint8Array(encoded.length);
for (let i = 0; i < encoded.length; i++) bytes[i] = encoded.charCodeAt(i);
export default JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(inflateSync(bytes)));`, map: { mappings: "" } };
      }
      return { code: `export default JSON.parse(${JSON.stringify(source)});`, map: { mappings: "" } };
    },
  };
}
