import type { WorldLayout } from "../document/layoutDocument.ts";
import { regionalDrive, type RegionalStart } from "./regionalDrive.ts";

// SHA-256 of the released #398 layout for each start, before and after the
// editor's optional Rebuild Rails operation. Include settings, spawns, ordered
// geometry and group memberships. Only the user-facing title can vary.
const originals = new Map<string, RegionalStart>([
  ["bf7c3187fad2ffe3513347be3350872129dcb79205d5aec2640440cf0881fe6d", "downtown"],
  ["74e9f5378febc0cd46efe47ef67430cf2769324ac6cd6266bc0c668e37764a22", "downtown"],
  ["ee9a960c3cf0d3e2e8f7e9dac9f1c7a25b4f8c900c5cfe6804e4874b447f0e49", "airfield"],
  ["9351dfd284cff71933fcaf9e586bb47c648fcf281d4c9523ab6a65f8d35304fe", "airfield"],
  ["f0bb55305dbc383935939bdc262ec79ab75581be90b3a2b5e8edbe3d18675c7e", "alpine"],
  ["5ecbe0389fb2468a33e38c5335fe25e3b288d5c31fc36c81cf22bf0fca1f7be8", "alpine"],
]);

export function regionalRebuildCandidate(doc: WorldLayout) {
  return !!doc.groups?.some(group => group.id === "regional-approaches")
    && !doc.groups.some(group => group.id === "regional-trails");
}

export async function rebuildRegional(doc: WorldLayout): Promise<WorldLayout> {
  if (!regionalRebuildCandidate(doc))
    throw Error("Open a Regional Drive project from before the coastal trails upgrade.");
  // A map export or server save may put object keys in a different order.
  const canonical = JSON.stringify({ ...doc, title: undefined }, (_key, value) =>
    value && typeof value === "object" && !Array.isArray(value)
      ? Object.fromEntries(Object.keys(value).sort().map(key => [key, value[key]]))
      : value);
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonical));
  const hex = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
  const start = originals.get(hex);
  if (!start)
    throw Error("This region contains custom edits or an unrecognized layout. Create a separate project to keep your draft.");
  return { ...regionalDrive(start), title: doc.title };
}
