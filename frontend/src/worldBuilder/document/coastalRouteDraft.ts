import type { MapDocument } from "./mapDocument";

/** An authored copy has no remote release: ordinary edits use the existing
 * full-document path. Keep the sealed source unchanged for verified driving. */
export function editableCoastalRoute(map: MapDocument): MapDocument {
  const draft = structuredClone(map);
  delete draft.regional_manifest;
  return draft;
}

/** A server recovery or JSON import must never put this fixed published preset
 * into mutable authoring with its old payload hashes. Other worlds keep their
 * existing source contracts. */
export function coastalRouteForAuthoring(map: MapDocument): MapDocument {
  return map.regional_manifest?.world_id === "avensky-u4-coastal-route-pilot"
    ? editableCoastalRoute(map) : map;
}
