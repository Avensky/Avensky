import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";
import type { Plugin } from "vite";

const pier = fileURLToPath(new URL("../../avenlab-server/src/assets/models/landing-stage-pier.json", import.meta.url)).replaceAll("\\", "/");

// The modular pier repeats entire measured meshes. Intern their JSON text
// at build time, then give each placement an independent array at runtime.
function pierModule(source: string) {
  const data = JSON.parse(source);
  const meshes: string[] = [];
  const ids = new Map<string, number>();
  const encode = (value: unknown) => JSON.stringify(value, (_, n) =>
    Object.is(n, -0) ? "__pier_negative_zero__" : n).replaceAll('"__pier_negative_zero__"', "-0");
  const assets = data.assets.map((asset: {colliders: unknown[]}) => ({
    ...asset,
    colliders: asset.colliders.map(mesh => {
      const raw = encode(mesh);
      const found = ids.get(raw);
      if (found !== undefined) return found;
      ids.set(raw, meshes.length);
      return meshes.push(raw) - 1;
    }),
  }));
  const index = encode({...data, assets});
  // Fail the build on any change in precision, shape, keys or ordering.
  const copy = JSON.parse(index);
  for (const asset of copy.assets)
    asset.colliders = asset.colliders.map((i: number) => JSON.parse(meshes[i]));
  if (!isDeepStrictEqual(data, copy)) throw Error("Pier collider packing changed measured geometry");
  return `const meshes = ${JSON.stringify(meshes)};
    const catalog = JSON.parse(${JSON.stringify(index)});
    for (const asset of catalog.assets)
      asset.colliders = asset.colliders.map(i => JSON.parse(meshes[i]));
    export default catalog;`;
}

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
      const path = id.replaceAll("\\", "/");
      if (path === pier) return {code: pierModule(readFileSync(id, "utf8")), map: { mappings: "" }};
      if (!catalogs.has(path)) return;
      const source = readFileSync(id, "utf8");
      JSON.parse(source);
      return { code: `export default JSON.parse(${JSON.stringify(source)});`, map: { mappings: "" } };
    },
  };
}
