import { mapExport, parseMapText } from "../document/mapDocument.ts";
import type { WorldLayout } from "../document/layoutDocument.ts";
import { sealRegionalMap, type RegionalManifestDraft } from "../../world/regionalManifest.ts";
import { regionalContractFixture, validateRegionalFixtureSeams } from "./regionalContractFixture.ts";

/** Export an opt-in editor candidate. The installed road_precision map is not
 * replaced; its identity permits this separate draft to use existing admission. */
export async function buildRegionalContractDocument(mapId = "road_precision") {
  const fixture = regionalContractFixture();
  fixture.map.map_id = mapId;
  (fixture.map.authored_layout as WorldLayout).map_id = mapId;
  // Export first: cell dimensions and authoritative team spawns are derived here.
  const map = parseMapText(mapExport(fixture.map));
  validateRegionalFixtureSeams({ ...fixture, map });
  const draft: RegionalManifestDraft = {
    world_id: "avensky-u4-pilot",
    coordinate_frame: { id: "u4-local-y-up-v1", units: "meters", up_axis: "y", horizontal_scale: 1, vertical_scale: 1, origin: [0, 0, 0] },
    sectors: fixture.sectors.map(s => {
      const borrowed = fixture.sharedFeatures.filter(f => f.sectorIds.includes(s.id) && f.ownerSectorId !== s.id).map(f => f.objectId);
      return {
        id: s.id, bounds: [s.bounds.min[0], s.bounds.min[2], s.bounds.max[0], s.bounds.max[2]],
        object_ids: s.objectIds.filter(id => !borrowed.includes(id)), dependencies: borrowed,
      };
    }),
    shared_features: fixture.sharedFeatures.map(f => ({ object_id: f.objectId, owner_sector_id: f.ownerSectorId, sector_ids: f.sectorIds })),
    anchors: [{ id: fixture.savedLocation.id, sector_id: fixture.savedLocation.sectorId,
      surface_id: fixture.savedLocation.surfaceId, deck_id: fixture.savedLocation.deckId, position: fixture.savedLocation.position }],
    protected_object_ids: fixture.protectedParcel.objectIds,
  };
  return sealRegionalMap(map, draft);
}
