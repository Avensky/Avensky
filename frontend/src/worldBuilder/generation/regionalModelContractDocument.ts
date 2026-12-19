import { type LayoutObject, type WorldLayout } from "../document/layoutDocument.ts";
import { mapExport, parseMapText } from "../document/mapDocument.ts";
import { terrainPatch } from "../document/terrainGrid.ts";
import { modelAsset, newModel } from "../models/modelCatalog.ts";
import { newRoad, roadAsset } from "../roads/roadCatalog.ts";
import { currentRegionalAssetDependencies, regionalObjectBounds, sealRegionalMap, verifyRegionalManifest, type RegionalManifestDraft } from "../../world/regionalManifest.ts";
import { exportRegionalPayload, verifyRegionalPayload } from "../../world/regionalPayload.ts";
import { regionalContractFixture } from "./regionalContractFixture.ts";

/** A separate finite candidate. The existing primitive fixtures and installed
 * map remain unchanged. Both measured asphalt modules are flat at y=6. */
export async function buildRegionalModelContractDocument(mapId = "road_precision") {
  const fixture = regionalContractFixture(), layout = fixture.map.authored_layout as WorldLayout;
  const roadDefinition = roadAsset("road_narrow")!, cafe = modelAsset("commercial-cafe-01-3x2")!;
  const road = (id: string, x: number): LayoutObject => ({
    id, name: "Measured regional road", piece: "glb-road_narrow", position: [x, 6, 0],
    size: [8.5 * roadDefinition.size[0] / (roadDefinition.surface.max[0] - roadDefinition.surface.min[0]),
      roadDefinition.size[1], 96 * roadDefinition.size[2] / (roadDefinition.surface.max[2] - roadDefinition.surface.min[2])],
    yaw: 90, color: "#505457", locked: false, solid: true, parts: [],
    road: { ...newRoad(roadDefinition), lod: 0, variant: { ...newRoad(roadDefinition).variant, flow: "two-way" } },
  });
  const building = (id: string, x: number): LayoutObject => ({
    id, name: "Measured regional cafe", piece: "prefab-commercial-cafe-01-3x2", position: [x, 6, -32],
    size: [...cafe.size], yaw: 0, color: "#8290a0", locked: false, solid: true, parts: [], model: newModel(cafe),
  });
  const land = (id: string, xs: number[]) => terrainPatch(id, id,
    [-64, 24].map(z => xs.map(x => [x, 5.8, z])), "#708749", "terrain-grid", "grass");
  const plot = terrainPatch("u4-protected-plot", "Protected parcel", [-40, -24].map(z =>
    [-72, -56].map(x => [x, 5.82, z])), "#87985f", "terrain-grid", "grass");
  plot.locked = true;
  // The real asphalt join is 0.1 m west of the sector line. Its small measured
  // paving overhang therefore has unambiguous cross-language membership.
  // The eastern module is explicitly borrowed by the west sector.
  layout.objects = [land("u4-land-west", [-128, 0]), road("u4-model-road-west", -48.1),
    layout.objects.find(object => object.id === "u4-water-west")!,
    land("u4-land-east", [0, 128]), road("u4-model-road-east", 47.9),
    layout.objects.find(object => object.id === "u4-water-east")!,
    layout.objects.find(object => object.id === "u4-bridge-deck")!, plot,
    building("u4-model-cafe-a", 56), building("u4-model-cafe-b", 92)];
  layout.title = "U4 measured road and cafe model fixture";
  layout.map_id = mapId;
  layout.spawns = [
    { id: "spawn-u4-model-west", team: "red", position: [-80, 6, -2], yaw: 90 },
    { id: "spawn-u4-model-east", team: "blue", position: [80, 6, 2], yaw: -90 },
  ];
  delete layout.groups;
  fixture.map.map_id = mapId;
  const map = parseMapText(mapExport(fixture.map));
  const objects = (map.authored_layout as WorldLayout).objects;
  const sectors = [
    { id: "u4-model-west", bounds: [-128, -64, 0, 64] as [number, number, number, number], object_ids: [] as string[], dependencies: [] as string[] },
    { id: "u4-model-east", bounds: [0, -64, 128, 64] as [number, number, number, number], object_ids: [] as string[], dependencies: [] as string[] },
  ];
  const shared: RegionalManifestDraft["shared_features"] = [];
  for (const object of objects) {
    const bounds = regionalObjectBounds(object);
    const members = sectors.filter(sector => bounds[0] < sector.bounds[2] && bounds[2] > sector.bounds[0]
      && bounds[1] < sector.bounds[3] && bounds[3] > sector.bounds[1]);
    const owner = object.id === "u4-bridge-deck" ? sectors[0] : object.position[0] < 0 ? sectors[0] : sectors[1];
    if (!members.includes(owner)) throw Error("Regional model fixture has no valid owner");
    owner.object_ids.push(object.id);
    for (const member of members) if (member !== owner) member.dependencies.push(object.id);
    if (members.length > 1) shared.push({ object_id: object.id, owner_sector_id: owner.id, sector_ids: members.map(sector => sector.id) });
  }
  const sealed = await sealRegionalMap(map, {
    world_id: "avensky-u4-model-pilot",
    coordinate_frame: { id: "u4-local-y-up-v1", units: "meters", up_axis: "y", horizontal_scale: 1, vertical_scale: 1, origin: [0, 0, 0] },
    sectors, shared_features: shared,
    anchors: [
      { id: "u4-model-west-road-anchor", sector_id: sectors[0].id, surface_id: "u4-model-road-west", deck_id: "u4-model-road-west", position: [-80, 6, -2] },
      { id: "u4-model-east-road-anchor", sector_id: sectors[1].id, surface_id: "u4-model-road-east", deck_id: "u4-model-road-east", position: [80, 6, 2] },
      { id: "u4-model-upper-deck-anchor", sector_id: sectors[0].id, surface_id: "u4-bridge-deck", deck_id: "u4-bridge-deck", position: [-8, 14, -8] },
    ],
    protected_object_ids: [plot.id], asset_dependencies: await currentRegionalAssetDependencies(),
  }, 3);
  const manifest = sealed.regional_manifest!;
  const payloads = await Promise.all(manifest.sectors.map(sector => exportRegionalPayload(sealed, sector)));
  for (const [index, sector] of manifest.sectors.entries()) {
    const payload = payloads[index];
    sector.payload = { format: "avensky-regional-sector", version: 2, url: payload.url, sha256: payload.sha256, size: payload.size };
  }
  await verifyRegionalManifest(sealed);
  await Promise.all(manifest.sectors.map((sector, index) => verifyRegionalPayload(sealed, sector, payloads[index].bytes.buffer)));
  return { map: sealed, payloads };
}
