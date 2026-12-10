import { mapExport, parseMapText } from "../document/mapDocument.ts";
import type { WorldLayout } from "../document/layoutDocument.ts";
import { currentRegionalAssetDependencies, regionalObjectBounds, sealRegionalMap, verifyRegionalManifest,
  type RegionalManifestDraft } from "../../world/regionalManifest.ts";
import { exportRegionalPayload, verifyRegionalPayload } from "../../world/regionalPayload.ts";
import { COASTAL_ROUTE_SECTORS, COASTAL_ROUTE_WORLD_ID, coastalRouteCourse, regionalCoastalRouteFixture, validateCoastalRouteGeometry } from "./regionalCoastalRouteGeometry.ts";

export { coastalRouteCourse, coastalRouteViews, coastalLandscapeWitnesses, regionalCoastalRouteWaypoints, validateCoastalRouteGeometry } from "./regionalCoastalRouteGeometry.ts";
export type { CoastalRouteReport } from "./regionalCoastalRouteGeometry.ts";

/** A fixed, source-safe v3 pilot. It reuses the two already verified model
 * dependencies and the existing road_precision editor admission identity. */
export async function buildCoastalRouteDocument(mapId = "road_precision") {
  const map = parseMapText(mapExport(regionalCoastalRouteFixture(mapId)));
  const objects = (map.authored_layout as WorldLayout).objects;
  const course = coastalRouteCourse(map), middle = course.centerline.reduce((a, b) => Math.abs(a.x) < Math.abs(b.x) ? a : b);
  const lookout = objects.find(object => object.id === "u4-coastal-lookout-deck")!;
  const sectors = COASTAL_ROUTE_SECTORS.map(sector => ({ ...sector, bounds: [...sector.bounds] as [number, number, number, number],
    object_ids: [] as string[], dependencies: [] as string[] }));
  const shared: RegionalManifestDraft["shared_features"] = [];
  for (const object of objects) {
    const bounds = regionalObjectBounds(object);
    const members = sectors.filter(sector => bounds[0] < sector.bounds[2] && bounds[2] > sector.bounds[0]
      && bounds[1] < sector.bounds[3] && bounds[3] > sector.bounds[1]);
    const owner = members.find(sector => object.position[0] >= sector.bounds[0] && object.position[0] < sector.bounds[2]) ?? members[0];
    if (!owner) throw Error(`Coastal object ${object.id} has no sector owner`);
    owner.object_ids.push(object.id);
    for (const member of members) if (member !== owner) member.dependencies.push(object.id);
    if (members.length > 1) shared.push({ object_id: object.id, owner_sector_id: owner.id, sector_ids: members.map(sector => sector.id) });
  }
  const sealed = await sealRegionalMap(map, {
    world_id: COASTAL_ROUTE_WORLD_ID,
    coordinate_frame: { id: "u4-local-y-up-v1", units: "meters", up_axis: "y", horizontal_scale: 1, vertical_scale: 1, origin: [0, 0, 0] },
    sectors, shared_features: shared,
    anchors: [
      { id: "u4-coastal-harbor-road-anchor", sector_id: sectors[0].id, surface_id: "u4-coastal-road-harbor", deck_id: "u4-coastal-road-harbor", position: [...course.spawns[0].position] },
      { id: "u4-coastal-bluffs-road-anchor", sector_id: sectors[1].id, surface_id: "u4-coastal-road-bluffs", deck_id: "u4-coastal-road-bluffs", position: [middle.x, middle.y, middle.z] },
      { id: "u4-coastal-hillside-road-anchor", sector_id: sectors[2].id, surface_id: "u4-coastal-road-hillside", deck_id: "u4-coastal-road-hillside", position: [...course.spawns[1].position] },
      { id: "u4-coastal-lookout-anchor", sector_id: sectors[1].id, surface_id: "u4-coastal-lookout-deck", deck_id: "u4-coastal-lookout-deck", position: [lookout.position[0], lookout.position[1] + lookout.size[1], lookout.position[2]] },
    ],
    protected_object_ids: ["u4-coastal-protected-plot"], asset_dependencies: await currentRegionalAssetDependencies(),
  }, 3);
  const report = validateCoastalRouteGeometry(sealed), manifest = sealed.regional_manifest!;
  const payloads = await Promise.all(manifest.sectors.map(sector => exportRegionalPayload(sealed, sector)));
  for (const [index, sector] of manifest.sectors.entries()) {
    const payload = payloads[index];
    sector.payload = { format: "avensky-regional-sector", version: 2, url: payload.url, sha256: payload.sha256, size: payload.size };
  }
  await verifyRegionalManifest(sealed);
  await Promise.all(manifest.sectors.map((sector, index) => verifyRegionalPayload(sealed, sector, payloads[index].bytes.buffer)));
  return { map: sealed, payloads, report };
}
