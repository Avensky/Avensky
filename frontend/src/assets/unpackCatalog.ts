import { inflateSync } from "fflate";

// Only used for build-time literals in the two measured staging catalogs.
// Decode the original JSON once on module load, before building the indexes.
export function unpackCatalog(encoded: string): unknown {
  const raw = atob(encoded);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(inflateSync(bytes)));
}
